const mongoose = require("mongoose");
const Group = require("../models/Group");
const GroupMessage = require("../models/GroupMessage");
const User = require("../models/User");

const isMember = (group, userId) =>
  group.members.some((member) => member.toString() === userId);

const isAdmin = (group, userId) =>
  group.admins.some((admin) => admin.toString() === userId);

const populateGroup = (query) =>
  query
    .populate("createdBy", "name photoURL")
    .populate("admins", "name photoURL")
    .populate("members", "name photoURL roles");

const notifyMembers = (io, group, event, payload) => {
  if (!io) return;
  group.members.forEach((memberId) => {
    io.to(`user:${memberId}`).emit(event, payload);
  });
};

const listGroups = async (req, res) => {
  try {
    const groups = await populateGroup(
      Group.find({ members: req.user.id }).sort({ lastMessageAt: -1, updatedAt: -1 })
    );
    res.json(groups);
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
    if (!isAdmin(group, req.user.id)) return res.status(403).json({ message: "Only group admins can add members." });

    const memberIds = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds.map(String))] : [];
    if (!memberIds.length) return res.status(400).json({ message: "Choose at least one member to add." });
    if (memberIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: "One or more selected members are invalid." });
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
    if (!message) return res.status(400).json({ message: "Message cannot be empty." });
    const group = await Group.findById(req.params.groupId);
    if (!group) return res.status(404).json({ message: "Group not found." });
    if (!isMember(group, req.user.id)) return res.status(403).json({ message: "You are not a member of this group." });

    const saved = await GroupMessage.create({ group: group._id, sender: req.user.id, message });
    await saved.populate("sender", "name photoURL");
    group.lastMessage = message;
    group.lastMessageAt = saved.createdAt;
    group.lastMessageSender = req.user.id;
    await group.save();

    const payload = { ...saved.toObject(), groupId: group._id.toString() };
    notifyMembers(req.app.get("io"), group, "group_message", payload);
    res.status(201).json(payload);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { listGroups, createGroup, addGroupMembers, getGroupMessages, sendGroupMessage };
