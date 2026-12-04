const mongoose = require("mongoose");

const groupMessageSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: "Group", required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    message: { type: String, trim: true, maxlength: 5000, default: "" },
    attachments: [{ url: String, name: String, contentType: String, size: Number }],
  },
  { timestamps: true }
);

groupMessageSchema.index({ group: 1, createdAt: -1 });

module.exports = mongoose.model("GroupMessage", groupMessageSchema);
