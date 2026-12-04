const Group = require("../models/Group");

const startupIdOf = (startup) => String(startup?._id || startup || "");

const ensureStartupGroup = async (startup) => {
  const startupId = startupIdOf(startup);
  if (!startupId) throw new Error("A startup is required to create its team group.");

  let group = await Group.findOne({ startupId });
  if (group) return group;

  const founderId = String(startup.founder);
  const members = [...new Set([founderId, ...(startup.teamMembers || []).map(String)])];
  try {
    return await Group.create({
      name: `${startup.title} team`.slice(0, 80),
      description: `Private team chat for ${startup.title} members.`,
      createdBy: founderId,
      admins: [founderId],
      members,
      startupId,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    group = await Group.findOne({ startupId });
    if (!group) throw error;
    return group;
  }
};

const addStartupMemberToGroup = async (startup, memberId, io) => {
  const group = await ensureStartupGroup(startup);
  if (!group.members.some((member) => member.toString() === String(memberId))) {
    group.members.addToSet(memberId);
    await group.save();
  }
  const payload = { groupId: group._id.toString() };
  io?.to(`user:${memberId}`).emit("group_updated", payload);
  group.members.forEach((id) => {
    if (id.toString() !== String(memberId)) io?.to(`user:${id}`).emit("group_updated", payload);
  });
  return group;
};

const removeStartupMemberFromGroup = async (startupId, memberId, io) => {
  const group = await Group.findOne({ startupId });
  if (!group) return null;
  group.members = group.members.filter((member) => member.toString() !== String(memberId));
  group.admins = group.admins.filter((admin) => admin.toString() !== String(memberId));
  await group.save();
  const payload = { groupId: group._id.toString() };
  io?.to(`user:${memberId}`).emit("group_updated", payload);
  group.members.forEach((id) => io?.to(`user:${id}`).emit("group_updated", payload));
  return group;
};

const removeStartupGroups = async (startupIds) => {
  if (!startupIds?.length) return;
  const groups = await Group.find({ startupId: { $in: startupIds } }).select("_id").lean();
  if (!groups.length) return;
  const groupIds = groups.map((group) => group._id);
  const GroupMessage = require("../models/GroupMessage");
  await Promise.all([
    GroupMessage.deleteMany({ group: { $in: groupIds } }),
    Group.deleteMany({ _id: { $in: groupIds } }),
  ]);
};

module.exports = { ensureStartupGroup, addStartupMemberToGroup, removeStartupMemberFromGroup, removeStartupGroups };
