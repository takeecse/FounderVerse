const mongoose = require("mongoose");
const Group = require("../models/Group");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");
const Startup = require("../models/Startup");
const { ensureStartupGroup } = require("../utils/startupGroup");
const { validateMediaAttachments } = require("../utils/mediaStorage");
const CHAT_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp", "video/mp4", "video/webm", "video/quicktime"]);

const isMember = (group, userId) =>
  group.members.some((member) => member.toString() === userId);

const isAdmin = (group, userId) => group.startupId
  ? group.createdBy.toString() === userId
  : group.admins.some((admin) => admin.toString() === userId);

const populateGroup = (query) =>
  query
    .populate("createdBy", "name photoURL")
    .populate("admins", "name photoURL")
    .populate("members", "name photoURL roles")
    .populate({
      path: "startupId",
      select: "title founder teamMembers",
      populate: [
        { path: "founder", select: "name photoURL" },
        { path: "teamMembers", select: "name photoURL" },
      ],
    });

const notifyMembers = (io, group, event, payload) => {
  if (!io) return;
  group.members.forEach((memberId) => {
    io.to(`user:${memberId}`).emit(event, payload);
  });
};

const listGroups = async (req, res) => {
  try {
    const groups = await populateGroup(
      Group.find({ members: req.user.id, hiddenFor: { $ne: req.user.id } }).sort({ lastMessageAt: -1, updatedAt: -1 })
    );
    res.json(groups);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const deleteGroupInboxItem = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.groupId)) return res.status(400).json({ message: "Invalid group." });
    const group = await Group.findOne({ _id: req.params.groupId, members: req.user.id });
    if (!group) return res.status(404).json({ message: "Group not found in your inbox." });
    await Group.updateOne({ _id: group._id }, { $addToSet: { hiddenFor: req.user.id } });
    res.json({ message: "Group removed from your inbox." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getStartupGroup = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.startupId)) return res.status(400).json({ message: "Invalid startup." });
    const startup = await Startup.findById(req.params.startupId).select("title founder teamMembers moderationStatus");
    if (!startup) return res.status(404).json({ message: "Startup not found." });
    const isStartupMember = startup.founder.toString() === req.user.id || startup.teamMembers.some((member) => member.toString() === req.user.id);
    if (!isStartupMember) return res.status(403).json({ message: "Only this startup's members can open its team chat." });
    if (startup.moderationStatus === "banned") return res.status(403).json({ message: "This startup's team chat is unavailable while the startup is suspended." });

    const group = await ensureStartupGroup(startup);
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "The creator has removed you from this startup group." });
    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    res.json(await populateGroup(Group.findById(group._id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const createGroup = async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
    const memberIds = Array.isArray(req.body.memberIds) ? req.body.memberIds : [];

    if (!name) return res.status(400).json({ message: "Enter a group name." });
    if (name.length > 80) return res.status(400).json({ message: "Group names can be up to 80 characters." });
    if (memberIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: "One or more selected members are invalid." });
    }

    const members = [...new Set([req.user.id, ...memberIds.map(String)])];
    const activeUsers = await User.find({
      _id: { $in: members },
      accountStatus: { $ne: "suspended" },
    }).select("_id");
    if (activeUsers.length !== members.length) {
      return res.status(400).json({ message: "One or more selected members are unavailable." });
    }

    const group = await Group.create({
      name,
      description,
      createdBy: req.user.id,
      admins: [req.user.id],
      members,
    });
    const result = await populateGroup(Group.findById(group._id));
    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    res.status(201).json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const addGroupMembers = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.groupId)) {
      return res.status(400).json({ message: "Invalid group." });
    }
    const group = await Group.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "You are not a member of this group." });
    if (!isAdmin(group, req.user.id)) return res.status(403).json({ message: group.startupId ? "Only the startup group creator can add members." : "Only group admins can add members." });

    const memberIds = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds.map(String))] : [];
    if (!memberIds.length) return res.status(400).json({ message: "Choose at least one member to add." });
    if (memberIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: "One or more selected members are invalid." });
    }
    if (group.startupId) {
      const startup = await Startup.findById(group.startupId).select("founder teamMembers");
      const allowedMembers = new Set([startup?.founder?.toString(), ...(startup?.teamMembers || []).map(String)]);
      if (memberIds.some((id) => !allowedMembers.has(id))) {
        return res.status(400).json({ message: "Only members of this startup can join its team chat." });
      }
    }
    const newIds = memberIds.filter((id) => !isMember(group, id));
    if (newIds.length) {
      const activeUsers = await User.find({ _id: { $in: newIds }, accountStatus: { $ne: "suspended" } }).select("_id");
      if (activeUsers.length !== newIds.length) return res.status(400).json({ message: "One or more selected members are unavailable." });
      group.members.push(...newIds);
      await group.save();
    }

    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    res.json(await populateGroup(Group.findById(group._id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const removeGroupMember = async (req, res) => {
  try {
    const { groupId, memberId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(groupId) || !mongoose.Types.ObjectId.isValid(memberId)) return res.status(400).json({ message: "Invalid group or member." });
    const group = await Group.findById(groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isAdmin(group, req.user.id)) return res.status(403).json({ message: group.startupId ? "Only the startup group creator can remove members." : "Only a group admin can remove members." });
    if (group.createdBy.toString() === memberId) return res.status(400).json({ message: "The group creator cannot be removed." });
    if (!isMember(group, memberId)) return res.status(404).json({ message: "That person is not in this group." });

    group.members = group.members.filter((member) => member.toString() !== memberId);
    group.admins = group.admins.filter((admin) => admin.toString() !== memberId);
    await group.save();
    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    req.app.get("io")?.to(`user:${memberId}`).emit("group_updated", { groupId: group._id.toString() });
    res.json(await populateGroup(Group.findById(group._id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const leaveGroup = async (req, res) => {
  try {
    const group = await Group.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "You are not a member of this group." });
    if (group.createdBy.toString() === req.user.id) return res.status(400).json({ message: "The group creator must transfer ownership or delete the group before leaving." });

    if (group.startupId) {
      const startup = await Startup.findById(group.startupId);
      if (startup) {
        startup.teamMembers = startup.teamMembers.filter((member) => member.toString() !== req.user.id);
        startup.teamMemberRoles = startup.teamMemberRoles.filter((membership) => membership.user.toString() !== req.user.id);
        await startup.save();
      }
    }
    group.members = group.members.filter((member) => member.toString() !== req.user.id);
    group.admins = group.admins.filter((admin) => admin.toString() !== req.user.id);
    await group.save();
    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    req.app.get("io")?.to(`user:${req.user.id}`).emit("group_updated", { groupId: group._id.toString() });
    res.json({ message: "You left the group." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const clearGroupChat = async (req, res) => {
  try {
    const group = await Group.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "You are not a member of this group." });
    if (!isAdmin(group, req.user.id)) return res.status(403).json({ message: "Only group admins can clear this chat." });
    await GroupMessage.deleteMany({ group: group._id });
    group.lastMessage = "";
    group.lastMessageAt = new Date();
    group.lastMessageSender = null;
    await group.save();
    notifyMembers(req.app.get("io"), group, "group_chat_cleared", { groupId: group._id.toString() });
    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    res.json({ message: "Group chat cleared." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const setGroupLock = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.groupId)) return res.status(400).json({ message: "Invalid group." });
    if (typeof req.body.chatLocked !== "boolean") return res.status(400).json({ message: "Choose whether the chat should be locked." });
    const group = await Group.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isAdmin(group, req.user.id)) return res.status(403).json({ message: "Only the group creator can lock or unlock this chat." });
    group.chatLocked = req.body.chatLocked;
    await group.save();
    notifyMembers(req.app.get("io"), group, "group_updated", { groupId: group._id.toString() });
    res.json(await populateGroup(Group.findById(group._id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getGroupMessages = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.groupId)) return res.status(400).json({ message: "Invalid group." });
    const group = await Group.findById(req.params.groupId).select("members");
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "You are not a member of this group." });

    const parsedLimit = Number(req.query.limit);
    const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(parsedLimit, 100)) : 50;
    const query = { group: group._id };
    if (req.query.before && !Number.isNaN(Date.parse(req.query.before))) {
      query.createdAt = { $lt: new Date(req.query.before) };
    }
    const messages = await GroupMessage.find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .populate("sender", "name photoURL")
      .lean();
    const hasMore = messages.length > limit;
    const page = messages.slice(0, limit).reverse();
    res.json({ messages: page, hasMore, nextCursor: page[0]?.createdAt || null });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const sendGroupMessage = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.groupId)) return res.status(400).json({ message: "Invalid group." });
    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
    const requestedAttachments = req.body.attachments || [];
    if (!message && !requestedAttachments.length) return res.status(400).json({ message: "Add a message or photo/video first." });
    const group = await Group.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "You are not a member of this group." });
    if (group.chatLocked && !isAdmin(group, req.user.id)) return res.status(403).json({ code: "GROUP_CHAT_LOCKED", message: "A group admin has locked this chat. Only admins can send messages right now." });

    const attachments = await validateMediaAttachments(requestedAttachments, {
      ownerId: req.user.id, purpose: "chat", maxCount: 4, allowedTypes: CHAT_MEDIA_TYPES,
    });
    if (!attachments) return res.status(400).json({ message: "One or more chat attachments are invalid or unavailable." });

    const saved = await GroupMessage.create({ group: group._id, sender: req.user.id, message, attachments });
    await saved.populate("sender", "name photoURL");
    group.lastMessage = message || (attachments.some((item) => item.contentType.startsWith("video/")) ? "🎥 Video" : "📷 Photo");
    group.lastMessageAt = saved.createdAt;
    group.lastMessageSender = req.user.id;
    group.hiddenFor = group.hiddenFor.filter((memberId) => memberId.toString() !== req.user.id);
    await group.save();

    const payload = { ...saved.toObject(), groupId: group._id.toString() };
    notifyMembers(req.app.get("io"), group, "group_message", payload);
    res.status(201).json(payload);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { listGroups, getStartupGroup, createGroup, addGroupMembers, removeGroupMember, leaveGroup, clearGroupChat, deleteGroupInboxItem, setGroupLock, getGroupMessages, sendGroupMessage };
