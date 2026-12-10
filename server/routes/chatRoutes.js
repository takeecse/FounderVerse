const express = require("express");
const router = express.Router();

const {
  sendMessage,
  getConversation,
  getConversations,
  clearConversation,
  markConversationRead,
  reactToMessage,
  deleteMessage,
  forwardMessage,
} = require("../controllers/chatController");

const {
  protect,
} = require("../middleware/authMiddleware");

router.post(
  "/send",
  protect,
  sendMessage
);

router.get(
  "/conversations",
  protect,
  getConversations
);

router.delete("/:userId/clear", protect, clearConversation);

router.put(
  "/message/:messageId/reaction",
  protect,
  reactToMessage
);

router.delete("/message/:messageId", protect, deleteMessage);
router.post("/forward", protect, forwardMessage);

router.put(
  "/:userId/read",
  protect,
  markConversationRead
);

router.get(
  "/:userId",
  protect,
  getConversation
);

module.exports = router;
