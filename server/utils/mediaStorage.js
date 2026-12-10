const mongoose = require("mongoose");
const { GridFSBucket, ObjectId } = require("mongodb");

const getMediaBucket = () => {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Media storage is not ready yet");
  return new GridFSBucket(db, { bucketName: "media" });
};

const validateMediaAttachments = async (
  items,
  { ownerId, purpose, maxCount, allowedTypes }
) => {
  if (items === undefined) return [];
  if (!Array.isArray(items) || items.length > maxCount) return null;
  if (items.length === 0) return [];

  const ids = items.map((item) => {
    const value = typeof item?.assetId === "string" ? item.assetId : "";
    return ObjectId.isValid(value) ? new ObjectId(value) : null;
  });
  if (ids.some((id) => !id)) return null;
  if (new Set(ids.map((id) => id.toString())).size !== ids.length) return null;

  const files = await getMediaBucket().find({ _id: { $in: ids } }).toArray();
  if (files.length !== ids.length) return null;

  const fileById = new Map(files.map((file) => [file._id.toString(), file]));
  const attachments = [];

  for (const id of ids) {
    const file = fileById.get(id.toString());
    const metadata = file?.metadata || {};
    const contentType = String(metadata.contentType || "").toLowerCase();
    const size = Number(file?.length);
    const name = String(metadata.originalName || "");

    if (
      !file ||
      metadata.ownerId !== String(ownerId) ||
      metadata.purpose !== purpose ||
      !allowedTypes.has(contentType) ||
      !name ||
      !Number.isFinite(size) ||
      size <= 0 ||
      size > (purpose === "chat" ? 50 : 8) * 1024 * 1024
    ) {
      return null;
    }

    attachments.push({
      url: `/api/uploads/${file._id.toString()}`,
      name,
      contentType,
      size,
    });
  }

  return attachments;
};

module.exports = { getMediaBucket, validateMediaAttachments };
