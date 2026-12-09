const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const {
  listGroups,
  getStartupGroup,
  createGroup,
  addGroupMembers,
  removeGroupMember,
  leaveGroup,
  clearGroupChat,
  deleteGroupInboxItem,
  setGroupLock,
  getGroupMessages,
  sendGroupMessage,
} = require("../controllers/groupController");

const router = express.Router();
router.use(protect);
router.get("/", listGroups);
router.get("/startup/:startupId", getStartupGroup);
router.post("/", createGroup);
router.post("/:groupId/members", addGroupMembers);
router.delete("/:groupId/members/:memberId", removeGroupMember);
router.post("/:groupId/leave", leaveGroup);
router.delete("/:groupId/messages", clearGroupChat);
router.delete("/:groupId/inbox", deleteGroupInboxItem);
router.patch("/:groupId/lock", setGroupLock);
router.get("/:groupId/messages", getGroupMessages);
router.post("/:groupId/messages", sendGroupMessage);

module.exports = router;
