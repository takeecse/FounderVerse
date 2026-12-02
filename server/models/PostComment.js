const mongoose = require("mongoose");

const postCommentSchema = new mongoose.Schema(
  {
    post: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      required: true,
      index: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    parentComment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PostComment",
      default: null,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1200,
    },
    likeCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

postCommentSchema.index({ post: 1, parentComment: 1, createdAt: -1 });
postCommentSchema.index({ post: 1, parentComment: 1, likeCount: -1, createdAt: -1 });

module.exports = mongoose.model("PostComment", postCommentSchema);
