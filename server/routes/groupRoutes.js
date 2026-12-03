const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const {
  listGroups,
  createGroup,
  addGroupMembers,
  getGroupMessages,
  sendGroupMessage,
} = require("../controllers/groupController");

const router = express.Router();
router.use(protect);
router.get("/", listGroups);
router.post("/", createGroup);
router.post("/:groupId/members", addGroupMembers);
router.get("/:groupId/messages", getGroupMessages);
router.post("/:groupId/messages", sendGroupMessage);

module.exports = router;
