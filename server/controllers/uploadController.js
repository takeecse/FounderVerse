const { ObjectId } = require("mongodb");
const { getMediaBucket } = require("../utils/mediaStorage");
const Chat = require("../models/Chat");
const GroupMessage = require("../models/GroupMessage");
const Group = require("../models/Group");

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const MAX_CHAT_FILE_SIZE = 50 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
]);
const CHAT_TYPES = new Set([
  ...IMAGE_TYPES,
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);
const EVIDENCE_TYPES = new Set([
  ...IMAGE_TYPES,
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const ALLOWED_TYPES_BY_PURPOSE = {
  post: IMAGE_TYPES,
  chat: CHAT_TYPES,
  report: EVIDENCE_TYPES,
  verification: EVIDENCE_TYPES,
};

const safeOriginalName = (value) => {
  try {
    return decodeURIComponent(String(value || ""))
      .replace(/[\\/\u0000-\u001f]/g, "_")
      .trim()
      .slice(0, 200);
  } catch {
    return "";
  }
};

const uploadMedia = (req, res) => {
  try {
    const purpose = String(req.get("x-upload-purpose") || "").toLowerCase();
    const contentType = String(req.get("x-upload-content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const originalName = safeOriginalName(req.get("x-upload-name"));
    const allowedTypes = ALLOWED_TYPES_BY_PURPOSE[purpose];
    const file = req.body;

    if (!allowedTypes) {
      return res.status(400).json({ message: "Choose a supported upload purpose." });
    }
    if (!allowedTypes.has(contentType)) {
      return res.status(400).json({ message: "This file type is not supported." });
    }
    if (!originalName) {
      return res.status(400).json({ message: "The file needs a valid name." });
    }
    const maxFileSize = purpose === "chat" ? MAX_CHAT_FILE_SIZE : MAX_FILE_SIZE;
    if (!Buffer.isBuffer(file) || file.length === 0 || file.length > maxFileSize) {
      return res.status(400).json({ message: `Files must be between 1 byte and ${purpose === "chat" ? "50" : "8"} MB.` });
    }

    const id = new ObjectId();
    const safeFilename = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const stream = getMediaBucket().openUploadStream(safeFilename, {
      id,
      metadata: {
        ownerId: req.user.id,
        purpose,
        originalName,
        contentType,
      },
    });

    stream.once("error", (error) => {
      console.error("Media upload failed:", error.message);
      if (!res.headersSent) {
        res.status(500).json({ message: "The file could not be saved to FounderVerse storage. Please try again." });
      }
    });
    stream.once("finish", () => {
      res.status(201).json({
        assetId: id.toString(),
        url: `/api/uploads/${id.toString()}`,
        name: originalName,
        contentType,
        size: file.length,
      });
    });
    stream.end(file);
  } catch (error) {
    console.error("Media upload setup failed:", error.message);
    res.status(503).json({ message: "FounderVerse storage is unavailable. Please try again shortly." });
  }
};

const getMedia = async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "File not found" });
    }

    const id = new ObjectId(req.params.id);
    const bucket = getMediaBucket();
    const file = await bucket.find({ _id: id }).limit(1).next();
    if (!file) return res.status(404).json({ message: "File not found" });

    const metadata = file.metadata || {};
    const isPublicPostImage = metadata.purpose === "post";
    const isOwner = req.user?.id === metadata.ownerId;
    const isModerator = ["admin", "system"].includes(req.user?.profile?.systemRole) &&
      req.user?.authMethod === "firebase";
    let isSharedWithUser = false;
    if (req.user?.id && metadata.purpose === "chat") {
      const url = `/api/uploads/${id.toString()}`;
      const [directMessage, groupMessage] = await Promise.all([
        Chat.exists({ "attachments.url": url, $or: [{ sender: req.user.id }, { receiver: req.user.id }] }),
        GroupMessage.findOne({ "attachments.url": url }).select("group").lean(),
      ]);
      isSharedWithUser = Boolean(directMessage);
      if (!isSharedWithUser && groupMessage) {
        isSharedWithUser = Boolean(await Group.exists({ _id: groupMessage.group, members: req.user.id }));
      }
    }
    if (!isPublicPostImage && !isOwner && !isModerator && !isSharedWithUser) {
      return res.status(403).json({ message: "You do not have access to this file." });
    }

    res.setHeader("Content-Type", metadata.contentType || "application/octet-stream");
    res.setHeader("Content-Length", String(file.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(metadata.originalName || file.filename)}`);
    res.setHeader("Cache-Control", isPublicPostImage ? "public, max-age=31536000, immutable" : "private, no-store");

    const stream = bucket.openDownloadStream(id);
    stream.once("error", (error) => {
      console.error("Media download failed:", error.message);
      if (!res.headersSent) res.status(404).json({ message: "File not found" });
      else res.destroy(error);
    });
    stream.pipe(res);
  } catch (error) {
    console.error("Media read failed:", error.message);
    res.status(500).json({ message: "Could not read this file." });
  }
};

module.exports = { getMedia, uploadMedia };
