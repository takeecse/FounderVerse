const Chat = require("../models/Chat");
const User = require("../models/User");
const mongoose = require("mongoose");
const { validateMediaAttachments } = require("../utils/mediaStorage");
const CHAT_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp", "video/mp4", "video/webm", "video/quicktime"]);

const isValidId = (id) =>
  mongoose.Types.ObjectId.isValid(id);

const serializeMessage = (chat) => ({
  _id: chat._id.toString(),
  sender: chat.sender.toString(),
  receiver: chat.receiver.toString(),
  message: chat.message,
  attachments: chat.attachments || [],
  deletedBy: chat.deletedBy?.toString() || null,
  deletedAt: chat.deletedAt || null,
  isForwarded: Boolean(chat.isForwarded),
  isRead: chat.isRead,
  reactions: (chat.reactions || []).map((reaction) => ({
    user: reaction.user.toString(),
    emoji: reaction.emoji,
  })),
  createdAt: chat.createdAt,
  updatedAt: chat.updatedAt,
});

const getPageLimit = (value) => {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 50;
  }

  return Math.min(parsed, 100);
};

const isBlockedBetween = (firstUser, secondUser) =>
  Boolean(
    firstUser?.blockedUsers?.some((id) => id.toString() === secondUser.toString()) ||
    secondUser?.blockedUsers?.some((id) => id.toString() === firstUser.toString())
  );

const rejectBlockedConversation = async (req, otherUserId) => {
  const [currentUser, otherUser] = await Promise.all([
    User.findById(req.user.id).select("blockedUsers"),
    User.findById(otherUserId).select("blockedUsers"),
  ]);

  return !currentUser || !otherUser || isBlockedBetween(currentUser, otherUser);
};

const markConversationMessagesRead = async (
  req,
  conversationUserId
) => {
  const readResult = await Chat.updateMany(
    {
      sender: conversationUserId,
      receiver: req.user.id,
      hiddenFor: { $ne: req.user.id },
      isRead: { $ne: true },
    },
    {
      isRead: true,
    }
  );

  if (readResult.modifiedCount > 0) {
    const io = req.app.get("io");

    if (io) {
      io.to(`user:${req.user.id}`).emit("messages_read", {
        conversationUserId,
      });
    }
  }

  return readResult;
};

const sendMessage = async (req, res) => {
  try {
    const {
      receiverId,
      message,
      attachments: requestedAttachments = [],
    } = req.body;

    const cleanMessage = message?.trim();

    if (!isValidId(receiverId)) {
      return res.status(400).json({
        message: "Invalid receiver",
      });
    }

    if (receiverId === req.user.id) {
      return res.status(400).json({
        message: "You cannot message yourself",
      });
    }

    if (!cleanMessage && !requestedAttachments.length) {
      return res.status(400).json({
        message: "Message cannot be empty",
      });
    }

    const [receiver, sender] = await Promise.all([
      User.findById(receiverId).select("accountStatus blockedUsers"),
      User.findById(req.user.id).select("blockedUsers"),
    ]);

    if (!receiver) {
      return res.status(404).json({
        message: "Receiver not found",
      });
    }

    if (receiver.accountStatus === "suspended") {
      return res.status(404).json({
        message: "Receiver not found",
      });
    }

    if (isBlockedBetween(sender, receiver)) {
      return res.status(403).json({
        code: "USER_BLOCKED",
        message: "Messaging is unavailable because one of you has blocked the other",
      });
    }

    const attachments = await validateMediaAttachments(requestedAttachments, {
      ownerId: req.user.id, purpose: "chat", maxCount: 4, allowedTypes: CHAT_MEDIA_TYPES,
    });
    if (!attachments) return res.status(400).json({ message: "One or more chat attachments are invalid or unavailable." });

    const chat = await Chat.create({
      sender: req.user.id,
      receiver: receiverId,
      message: cleanMessage,
      attachments,
      isRead: false,
    });

    const payload = serializeMessage(chat);
    const io = req.app.get("io");

    if (io) {
      io.to(`user:${req.user.id}`)
        .to(`user:${receiverId}`)
        .emit("receive_message", payload);
    }

    res.status(201).json(payload);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getConversation = async (req, res) => {
  try {
    if (!isValidId(req.params.userId)) {
      return res.status(400).json({
        message: "Invalid user",
      });
    }

    if (req.params.userId === req.user.id) {
      return res.status(400).json({
        message: "You cannot open a conversation with yourself",
      });
    }

    if (await rejectBlockedConversation(req, req.params.userId)) {
      return res.status(403).json({
        code: "USER_BLOCKED",
        message: "Messaging is unavailable because one of you has blocked the other",
      });
    }

    await markConversationMessagesRead(
      req,
      req.params.userId
    );

    const baseQuery = {
      hiddenFor: { $ne: req.user.id },
      $or: [
        {
          sender: req.user.id,
          receiver: req.params.userId,
        },
        {
          sender: req.params.userId,
          receiver: req.user.id,
        },
      ],
    };

    const limit = getPageLimit(req.query.limit);
    const beforeDate = req.query.before
      ? new Date(req.query.before)
      : null;

    const pagedQuery =
      beforeDate && !Number.isNaN(beforeDate.getTime())
        ? {
            ...baseQuery,
            createdAt: {
              $lt: beforeDate,
            },
          }
        : baseQuery;

    const messages = await Chat.find(pagedQuery)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = messages.length > limit;
    const pageMessages = messages
      .slice(0, limit)
      .reverse()
      .map((message) => ({
        ...message,
        _id: message._id.toString(),
        sender: message.sender.toString(),
        receiver: message.receiver.toString(),
        deletedBy: message.deletedBy?.toString() || null,
        isRead: message.isRead,
        reactions: (message.reactions || []).map((reaction) => ({
          user: reaction.user.toString(),
          emoji: reaction.emoji,
        })),
        attachments: message.attachments || [],
      }));

    res.json({
      messages: pageMessages,
      hasMore,
      nextCursor: pageMessages[0]?.createdAt || null,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const markConversationRead = async (req, res) => {
  try {
    if (!isValidId(req.params.userId)) {
      return res.status(400).json({
        message: "Invalid user",
      });
    }

    if (req.params.userId === req.user.id) {
      return res.status(400).json({
        message: "You cannot open a conversation with yourself",
      });
    }

    if (await rejectBlockedConversation(req, req.params.userId)) {
      return res.status(403).json({
        code: "USER_BLOCKED",
        message: "Messaging is unavailable because one of you has blocked the other",
      });
    }

    const readResult = await markConversationMessagesRead(
      req,
      req.params.userId
    );

    res.json({
      modifiedCount: readResult.modifiedCount,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const reactToMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;
    const allowedEmojis = ["like", "love", "haha", "angry"];

    if (!isValidId(messageId)) {
      return res.status(400).json({
        message: "Invalid message",
      });
    }

    if (!allowedEmojis.includes(emoji)) {
      return res.status(400).json({
        message: "Invalid reaction",
      });
    }

    const chat = await Chat.findOne({
      _id: messageId,
      deletedAt: null,
      $or: [
        { sender: req.user.id },
        { receiver: req.user.id },
      ],
    });

    if (!chat) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    const otherUserId =
      chat.sender.toString() === req.user.id
        ? chat.receiver.toString()
        : chat.sender.toString();

    if (await rejectBlockedConversation(req, otherUserId)) {
      return res.status(403).json({
        code: "USER_BLOCKED",
        message: "Messaging is unavailable because one of you has blocked the other",
      });
    }

    const currentReaction = chat.reactions.find(
      (reaction) => reaction.user.toString() === req.user.id
    );

    if (currentReaction?.emoji === emoji) {
      chat.reactions = chat.reactions.filter(
        (reaction) => reaction.user.toString() !== req.user.id
      );
    } else if (currentReaction) {
      currentReaction.emoji = emoji;
    } else {
      chat.reactions.push({
        user: req.user.id,
        emoji,
      });
    }

    await chat.save();

    const payload = {
      messageId: chat._id.toString(),
      reactions: chat.reactions.map((reaction) => ({
        user: reaction.user.toString(),
        emoji: reaction.emoji,
      })),
    };

    const io = req.app.get("io");

    if (io) {
      io.to(`user:${chat.sender}`)
        .to(`user:${chat.receiver}`)
        .emit("message_reaction_updated", payload);
    }

    return res.json(payload);
  } catch (error) {
    return res.status(500).json({
      message: error.message,
    });
  }
};

const deleteMessage = async (req, res) => {
  try {
    if (!isValidId(req.params.messageId)) return res.status(400).json({ message: "Invalid message." });
    const chat = await Chat.findOne({ _id: req.params.messageId, sender: req.user.id });
    if (!chat) return res.status(404).json({ message: "Only your own messages can be deleted." });
    if (chat.deletedAt) return res.json({ messageId: chat._id.toString(), deletedBy: chat.deletedBy.toString(), deletedAt: chat.deletedAt });

    chat.deletedBy = req.user.id;
    chat.deletedAt = new Date();
    chat.message = "";
    chat.attachments = [];
    chat.reactions = [];
    await chat.save();

    const payload = { messageId: chat._id.toString(), deletedBy: req.user.id, deletedAt: chat.deletedAt };
    req.app.get("io")?.to(`user:${chat.sender}`).to(`user:${chat.receiver}`).emit("message_deleted", payload);
    return res.json(payload);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const forwardMessage = async (req, res) => {
  try {
    const { messageId, receiverId } = req.body;
    if (!isValidId(messageId) || !isValidId(receiverId) || receiverId === req.user.id) {
      return res.status(400).json({ message: "Choose a valid message and recipient." });
    }
    const source = await Chat.findOne({ _id: messageId, $or: [{ sender: req.user.id }, { receiver: req.user.id }], deletedAt: null });
    if (!source) return res.status(404).json({ message: "That message is unavailable to forward." });

    const [receiver, sender] = await Promise.all([
      User.findById(receiverId).select("accountStatus blockedUsers"),
      User.findById(req.user.id).select("blockedUsers"),
    ]);
    if (!receiver || receiver.accountStatus === "suspended") return res.status(404).json({ message: "Recipient not found." });
    if (isBlockedBetween(sender, receiver)) return res.status(403).json({ code: "USER_BLOCKED", message: "You cannot forward a message to this person." });

    const forwarded = await Chat.create({
      sender: req.user.id,
      receiver: receiverId,
      message: source.message,
      attachments: source.attachments || [],
      isForwarded: true,
    });
    const payload = serializeMessage(forwarded);
    req.app.get("io")?.to(`user:${req.user.id}`).to(`user:${receiverId}`).emit("receive_message", payload);
    return res.status(201).json(payload);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getConversations = async (req, res) => {
  try {
    const userObjectId = new mongoose.Types.ObjectId(
      req.user.id
    );

    const summaries = await Chat.aggregate([
      {
        $match: {
          hiddenFor: { $ne: userObjectId },
          $or: [
            { sender: userObjectId },
            { receiver: userObjectId },
          ],
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: {
            $cond: [
              { $eq: ["$sender", userObjectId] },
              "$receiver",
              "$sender",
            ],
          },
          lastMessage: { $first: "$message" },
          lastMessageAttachments: { $first: "$attachments" },
          lastMessageDeletedBy: { $first: "$deletedBy" },
          lastMessageDeletedAt: { $first: "$deletedAt" },
          lastMessageAt: { $first: "$createdAt" },
          unreadCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$receiver", userObjectId] },
                    { $ne: ["$isRead", true] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      { $sort: { lastMessageAt: -1 } },
    ]);

    const [users, currentUser] = await Promise.all([
      User.find({
        _id: {
          $in: summaries.map((summary) => summary._id),
        },
      }).select("name email photoURL role location blockedUsers"),
      User.findById(req.user.id).select("blockedUsers"),
    ]);

    const userById = new Map(
      users.map((user) => [
        user._id.toString(),
        user,
      ])
    );

    const conversations = summaries.flatMap((summary) => {
      const user = userById.get(summary._id.toString());

      if (!user || isBlockedBetween(currentUser, user)) {
        return [];
      }

      const publicUser = user.toObject();
      delete publicUser.blockedUsers;

      return {
        ...publicUser,
        _id: user._id.toString(),
        lastMessage: summary.lastMessageDeletedAt
          ? (summary.lastMessageDeletedBy?.toString() === req.user.id ? "You deleted a message" : "The chat has been deleted")
          : summary.lastMessage || (summary.lastMessageAttachments?.some((item) => item.contentType?.startsWith("video/")) ? "🎥 Video" : summary.lastMessageAttachments?.length ? "📷 Photo" : ""),
        lastMessageAt: summary.lastMessageAt || null,
        unreadCount: summary.unreadCount || 0,
      };
    });

    res.json(conversations);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const clearConversation = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidId(userId) || userId === req.user.id) return res.status(400).json({ message: "Choose a valid conversation." });
    const currentUser = await User.findById(req.user.id).select("blockedUsers");
    const otherUser = await User.findById(userId).select("blockedUsers");
    if (!currentUser || !otherUser) return res.status(404).json({ message: "Conversation member not found." });
    const result = await Chat.updateMany(
      { $or: [{ sender: req.user.id, receiver: userId }, { sender: userId, receiver: req.user.id }], hiddenFor: { $ne: req.user.id } },
      { $addToSet: { hiddenFor: req.user.id } }
    );
    req.app.get("io")?.to(`user:${req.user.id}`).emit("conversation_cleared", { conversationUserId: userId });
    res.json({ clearedCount: result.modifiedCount });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  sendMessage,
  getConversation,
  getConversations,
  clearConversation,
  markConversationRead,
  reactToMessage,
  deleteMessage,
  forwardMessage,
};
