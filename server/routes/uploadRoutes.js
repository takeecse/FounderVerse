const express = require("express");
const router = express.Router();
const { getMedia, uploadMedia } = require("../controllers/uploadController");
const { optionalProtect, protect } = require("../middleware/authMiddleware");

router.post(
  "/",
  protect,
  express.raw({ type: "application/octet-stream", limit: "50mb" }),
  uploadMedia
);
router.get("/:id", optionalProtect, getMedia);

module.exports = router;
