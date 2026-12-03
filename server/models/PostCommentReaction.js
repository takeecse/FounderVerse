const mongoose = require("mongoose");

const postCommentReactionSchema = new mongoose.Schema(
  {
    comment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PostComment",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

postCommentReactionSchema.index({ comment: 1, user: 1 }, { unique: true });

module.exports = mongoose.model("PostCommentReaction", postCommentReactionSchema);
