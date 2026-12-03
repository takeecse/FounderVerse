const mongoose = require("mongoose");
const Post = require("../models/Post");
const PostReaction = require("../models/PostReaction");
const PostComment = require("../models/PostComment");
const PostCommentReaction = require("../models/PostCommentReaction");
const Startup = require("../models/Startup");
const User = require("../models/User");
const { canManageStartup } = require("../utils/startupAccess");
const { validateMediaAttachments } = require("../utils/mediaStorage");

const MAX_IMAGES = 4;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
]);

const promotions = [
  {
    _id: "founderverse-promo-founders",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Your next great collaborator is already building.",
    body: "Meet founders, investors, mentors, and makers who are ready to turn momentum into something real.",
    actionLabel: "Meet the community",
    actionUrl: "/founders",
    accent: "cyan",
  },
  {
    _id: "founderverse-promo-startups",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Give your startup a place to grow.",
    body: "Share what you are building, find teammates, and make your next milestone easier to reach.",
    actionLabel: "Explore startups",
    actionUrl: "/startups",
    accent: "mint",
  },
  {
    _id: "founderverse-promo-profile",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Make your next introduction count.",
    body: "Show the community what you care about and find people who can help move your idea forward.",
    actionLabel: "Build your profile",
    actionUrl: "/register",
    accent: "violet",
  },
  {
    _id: "founderverse-promo-cofounder",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Find the person who makes your idea possible.",
    body: "Meet builders with the skills, curiosity, and commitment your next chapter needs.",
    actionLabel: "Meet founders",
    actionUrl: "/founders",
    accent: "cyan",
  },
  {
    _id: "founderverse-promo-early-teammates",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Your first teammates are out there.",
    body: "Explore startups looking for designers, engineers, marketers, and early believers.",
    actionLabel: "Explore startups",
    actionUrl: "/startups",
    accent: "mint",
  },
  {
    _id: "founderverse-promo-build-in-public",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Small progress deserves to be seen.",
    body: "Share a lesson, a launch, or the messy middle with people who understand building.",
    actionLabel: "Share your story",
    actionUrl: "/",
    accent: "violet",
  },
  {
    _id: "founderverse-promo-mentors",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "A fresh perspective can change everything.",
    body: "Connect with founders and experienced builders who can help you think through the next move.",
    actionLabel: "Meet the community",
    actionUrl: "/founders",
    accent: "cyan",
  },
  {
    _id: "founderverse-promo-launch",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Make your next launch easier to find.",
    body: "Put your startup in front of people looking for ideas, teammates, and new opportunities.",
    actionLabel: "Browse startups",
    actionUrl: "/startups",
    accent: "mint",
  },
  {
    _id: "founderverse-promo-profile-story",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Let your profile open the conversation.",
    body: "Show your skills, interests, and goals so the right people know how to reach you.",
    actionLabel: "Build your profile",
    actionUrl: "/profile",
    accent: "violet",
  },
  {
    _id: "founderverse-promo-feedback",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Get thoughtful feedback from fellow builders.",
    body: "Share what you are working on and learn from people who have been in the building seat.",
    actionLabel: "Join FounderVerse",
    actionUrl: "/register",
    accent: "cyan",
  },
  {
    _id: "founderverse-promo-ideas",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Turn an idea into a team effort.",
    body: "Find collaborators who want to turn a promising first step into something people can use.",
    actionLabel: "Find collaborators",
    actionUrl: "/founders",
    accent: "mint",
  },
  {
    _id: "founderverse-promo-community",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "Build alongside a community that gets it.",
    body: "Ask questions, celebrate milestones, and meet people making progress in their own way.",
    actionLabel: "Explore the community",
    actionUrl: "/founders",
    accent: "violet",
  },
  {
    _id: "founderverse-promo-next-step",
    kind: "promotion",
    brand: "FounderVerse",
    label: "Sponsored · FounderVerse",
    title: "What could you build with the right people?",
    body: "Discover startups and founders looking for their next teammate, idea, or opportunity.",
    actionLabel: "See opportunities",
    actionUrl: "/startups",
    accent: "cyan",
  },
];

const cleanText = (value, maxLength = 1200) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

const parseLimit = (value, fallback = 12) =>
  Math.min(Math.max(Number(value) || fallback, 1), 20);

const parseExcludedIds = (value) => {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .slice(0, 160)
    .map((id) => new mongoose.Types.ObjectId(id));
};

const cleanImages = (items, ownerId) => validateMediaAttachments(items, {
  ownerId,
  purpose: "post",
  maxCount: MAX_IMAGES,
  allowedTypes: ALLOWED_IMAGE_TYPES,
});

const loadPostCards = async (ids, req) => {
  if (!ids.length) return [];

  const posts = await Post.find({ _id: { $in: ids } })
    .populate("author", "name photoURL role roles verification")
    .populate("startup", "title logo verificationStatus founder")
    .lean();
  const postById = new Map(posts.map((post) => [post._id.toString(), post]));
  const postIds = ids.map((id) => new mongoose.Types.ObjectId(id));

  const [reactionCounts, commentCounts, viewerReactions] = await Promise.all([
    PostReaction.aggregate([
      { $match: { post: { $in: postIds } } },
      {
        $group: {
          _id: { post: "$post", reaction: "$reaction" },
          count: { $sum: 1 },
        },
      },
    ]),
    PostComment.aggregate([
      { $match: { post: { $in: postIds } } },
      { $group: { _id: "$post", count: { $sum: 1 } } },
    ]),
    req.user
      ? PostReaction.find({ post: { $in: postIds }, user: req.user.id }).lean()
      : [],
  ]);

  const countsByPost = new Map();
  reactionCounts.forEach((item) => {
    const id = item._id.post.toString();
    const counts = countsByPost.get(id) || { like: 0, dislike: 0 };
    counts[item._id.reaction] = item.count;
    countsByPost.set(id, counts);
  });
  const commentsByPost = new Map(commentCounts.map((item) => [item._id.toString(), item.count]));
  const viewerReactionByPost = new Map(viewerReactions.map((item) => [item.post.toString(), item.reaction]));
  return ids
    .map((id) => postById.get(id.toString()))
    .filter(Boolean)
    .map((post) => {
      const postId = post._id.toString();
      return {
        ...post,
        kind: "post",
        likeCount: countsByPost.get(postId)?.like || 0,
        dislikeCount: countsByPost.get(postId)?.dislike || 0,
        commentCount: commentsByPost.get(postId) || 0,
        myReaction: viewerReactionByPost.get(postId) || null,
      };
    });
};

const insertPromotion = (posts, excludedPromotionId = "") => {
  const availablePromotions = promotions.filter((item) => item._id !== excludedPromotionId);
  const promotionPool = availablePromotions.length ? availablePromotions : promotions;
  const promotion = promotionPool[Math.floor(Math.random() * promotionPool.length)];
  const items = [...posts];
  const index = Math.floor(Math.random() * (items.length + 1));
  items.splice(index, 0, promotion);
  return items;
};

const getFeed = async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit);
    const excludedIds = parseExcludedIds(req.query.exclude);
    const [activeUsers, visibleStartups] = await Promise.all([
      User.find({ accountStatus: { $ne: "suspended" } }).distinct("_id"),
      Startup.find({
        $or: [{ moderationStatus: "published" }, { moderationStatus: { $exists: false } }],
      }).distinct("_id"),
    ]);

    const query = {
      author: { $in: activeUsers },
      _id: { $nin: excludedIds },
      $or: [
        { startup: null },
        ...(visibleStartups.length ? [{ startup: { $in: visibleStartups } }] : []),
      ],
    };
    const [sample, totalRemaining] = await Promise.all([
      Post.aggregate([{ $match: query }, { $sample: { size: limit } }]),
      Post.countDocuments(query),
    ]);
    const posts = await loadPostCards(sample.map((post) => post._id), req);

    res.json({
      items: req.query.includePromotion === "false"
        ? posts
        : insertPromotion(posts, String(req.query.excludePromotion || "")),
      hasMore: totalRemaining > posts.length,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getPostById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid post" });
    }

    const post = await Post.findById(id).select("_id author startup").lean();
    if (!post) return res.status(404).json({ message: "Post not found" });

    const [activeAuthor, visibleStartup] = await Promise.all([
      User.exists({ _id: post.author, accountStatus: { $ne: "suspended" } }),
      post.startup
        ? Startup.exists({
          _id: post.startup,
          $or: [
            { moderationStatus: "published" },
            { moderationStatus: "banned" },
            { moderationStatus: { $exists: false } },
          ],
        })
        : Promise.resolve(true),
    ]);
    if (!activeAuthor || !visibleStartup) {
      return res.status(404).json({ message: "Post not found" });
    }

    const [card] = await loadPostCards([post._id], req);
    if (!card) return res.status(404).json({ message: "Post not found" });
    return res.json(card);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getTimeline = async (req, res, subjectType) => {
  try {
    const subjectId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(subjectId)) {
      return res.status(400).json({ message: "Invalid timeline" });
    }

    if (subjectType === "user") {
      const user = await User.findOne({ _id: subjectId, accountStatus: { $ne: "suspended" } }).select("_id");
      if (!user) return res.status(404).json({ message: "Profile not found" });
    } else {
      const startup = await Startup.findOne({
        _id: subjectId,
        $or: [
          { moderationStatus: "published" },
          { moderationStatus: "banned" },
          { moderationStatus: { $exists: false } },
        ],
      }).select("_id");
      if (!startup) return res.status(404).json({ message: "Startup not found" });
    }

    const limit = parseLimit(req.query.limit, 10);
    const excludedIds = parseExcludedIds(req.query.exclude);
    const query = {
      [subjectType === "user" ? "author" : "startup"]: subjectId,
      _id: { $nin: excludedIds },
    };
    const [posts, totalRemaining] = await Promise.all([
      Post.find(query).sort({ createdAt: -1 }).limit(limit).select("_id").lean(),
      Post.countDocuments(query),
    ]);
    const loadedPosts = await loadPostCards(posts.map((post) => post._id), req);

    res.json({ posts: loadedPosts, hasMore: totalRemaining > loadedPosts.length });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getUserPosts = (req, res) => getTimeline(req, res, "user");
const getStartupPosts = (req, res) => getTimeline(req, res, "startup");

const createPost = async (req, res) => {
  try {
    const author = await User.findById(req.user.id);
    if (!author) return res.status(404).json({ message: "Account not found" });

    const caption = cleanText(req.body.caption, 2800);
    const images = await cleanImages(req.body.images, req.user.id);
    if (!images) {
      return res.status(400).json({ message: "Attach up to 4 supported images from FounderVerse storage (8 MB each)" });
    }
    if (!caption && images.length === 0) {
      return res.status(400).json({ message: "Write a caption or attach a photo" });
    }

    let startup = null;
    if (req.body.startupId) {
      if (!mongoose.Types.ObjectId.isValid(req.body.startupId)) {
        return res.status(400).json({ message: "Choose a valid startup" });
      }
      startup = await Startup.findById(req.body.startupId);
      if (!startup) {
        return res.status(404).json({ message: "Startup not found" });
      }
      if (!canManageStartup(startup, req.user.id)) {
        return res.status(403).json({ message: "Only the startup founder or a startup admin can post for this startup." });
      }
      if (startup.moderationStatus === "banned") {
        return res.status(403).json({ message: "A temporarily banned startup cannot publish posts" });
      }
    }

    const post = await Post.create({
      author: req.user.id,
      startup: startup?._id || null,
      caption,
      images,
    });
    const [created] = await loadPostCards([post._id], req);
    res.status(201).json(created);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const toggleReaction = async (req, res) => {
  try {
    const { id } = req.params;
    const reaction = cleanText(req.body.reaction, 16).toLowerCase();
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid post" });
    }
    if (!["like", "dislike"].includes(reaction)) {
      return res.status(400).json({ message: "Choose like or dislike" });
    }
    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const existing = await PostReaction.findOne({ post: id, user: req.user.id });
    let myReaction = reaction;

    if (existing?.reaction === reaction) {
      await PostReaction.deleteOne({ _id: existing._id });
      myReaction = null;
    } else if (existing) {
      existing.reaction = reaction;
      await existing.save();
    } else {
      try {
        await PostReaction.create({ post: id, user: req.user.id, reaction });
      } catch (error) {
        if (error.code !== 11000) throw error;
        await PostReaction.updateOne({ post: id, user: req.user.id }, { $set: { reaction } });
      }
    }

    const counts = await PostReaction.aggregate([
      { $match: { post: post._id } },
      { $group: { _id: "$reaction", count: { $sum: 1 } } },
    ]);
    const countsByReaction = Object.fromEntries(counts.map((item) => [item._id, item.count]));
    res.json({
      likeCount: countsByReaction.like || 0,
      dislikeCount: countsByReaction.dislike || 0,
      myReaction,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getComments = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid post" });
    }
    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 40);
    const sortBy = ["recent", "mostLiked", "recommended"].includes(req.query.sort)
      ? req.query.sort
      : "recommended";
    const rootFilter = {
      $and: [
        { post: new mongoose.Types.ObjectId(id) },
        { $or: [{ parentComment: null }, { parentComment: { $exists: false } }] },
      ],
    };
    const skip = (page - 1) * limit;
    const pipeline = [{ $match: rootFilter }];

    if (sortBy === "recommended") {
      const now = new Date();
      pipeline.push(
        {
          $addFields: {
            recommendationScore: {
              $add: [
                { $multiply: [{ $ifNull: ["$likeCount", 0] }, 2] },
                {
                  $divide: [
                    1,
                    {
                      $add: [
                        { $divide: [{ $subtract: [now, { $ifNull: ["$createdAt", now] }] }, 3600000] },
                        1,
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
        { $sort: { recommendationScore: -1, createdAt: -1 } },
      );
    } else {
      pipeline.push({
        $sort: sortBy === "mostLiked"
          ? { likeCount: -1, createdAt: -1 }
          : { createdAt: -1 },
      });
    }
    pipeline.push({ $skip: skip }, { $limit: limit });

    const [orderedParents, totalRoots] = await Promise.all([
      PostComment.aggregate(pipeline),
      PostComment.countDocuments({
        post: id,
        $or: [{ parentComment: null }, { parentComment: { $exists: false } }],
      }),
    ]);
    const parentIds = orderedParents.map((comment) => comment._id);
    const [populatedParents, replies] = parentIds.length
      ? await Promise.all([
        PostComment.find({ _id: { $in: parentIds } })
          .populate("author", "name photoURL role roles verification")
          .lean(),
        PostComment.find({ parentComment: { $in: parentIds } })
          .sort({ createdAt: 1 })
          .populate("author", "name photoURL role roles verification")
          .lean(),
      ])
      : [[], []];
    const orderedIds = new Map(orderedParents.map((comment, index) => [comment._id.toString(), index]));
    populatedParents.sort((first, second) =>
      orderedIds.get(first._id.toString()) - orderedIds.get(second._id.toString()),
    );

    const allComments = [...populatedParents, ...replies];
    const viewerReactions = req.user && allComments.length
      ? await PostCommentReaction.find({
        comment: { $in: allComments.map((comment) => comment._id) },
        user: req.user.id,
      }).lean()
      : [];
    const reactionByComment = new Map(
      viewerReactions.map((reaction) => [reaction.comment.toString(), "like"]),
    );
    const repliesByParent = new Map();
    replies.forEach((reply) => {
      const parentId = reply.parentComment.toString();
      const children = repliesByParent.get(parentId) || [];
      children.push({
        ...reply,
        likeCount: Number(reply.likeCount) || 0,
        myReaction: reactionByComment.get(reply._id.toString()) || null,
        replies: [],
      });
      repliesByParent.set(parentId, children);
    });
    const comments = populatedParents.map((comment) => ({
      ...comment,
      likeCount: Number(comment.likeCount) || 0,
      myReaction: reactionByComment.get(comment._id.toString()) || null,
      replies: repliesByParent.get(comment._id.toString()) || [],
    }));

    res.json({ comments, page, sortBy, hasMore: page * limit < totalRoots });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const addComment = async (req, res) => {
  try {
    const { id } = req.params;
    const message = cleanText(req.body.message, 1200);
    const parentCommentId = cleanText(req.body.parentCommentId, 32);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid post" });
    }
    if (!message) return res.status(400).json({ message: "Write a comment first" });
    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    let parentComment = null;
    if (parentCommentId) {
      if (!mongoose.Types.ObjectId.isValid(parentCommentId)) {
        return res.status(400).json({ message: "Invalid reply target" });
      }
      parentComment = await PostComment.findOne({
        _id: parentCommentId,
        post: id,
        $or: [{ parentComment: null }, { parentComment: { $exists: false } }],
      }).select("_id");
      if (!parentComment) {
        return res.status(400).json({ message: "Replies must be attached to a comment on this post" });
      }
    }

    const comment = await PostComment.create({
      post: id,
      author: req.user.id,
      parentComment: parentComment?._id || null,
      message,
    });
    await comment.populate("author", "name photoURL role roles verification");
    res.status(201).json({
      comment: { ...comment.toObject(), likeCount: 0, myReaction: null, replies: [] },
      commentCount: await PostComment.countDocuments({ post: id }),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const toggleCommentReaction = async (req, res) => {
  try {
    const { id, commentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ message: "Invalid comment" });
    }

    const comment = await PostComment.findOne({ _id: commentId, post: id }).select("_id likeCount");
    if (!comment) return res.status(404).json({ message: "Comment not found" });

    const existing = await PostCommentReaction.findOne({ comment: commentId, user: req.user.id }).select("_id");
    let myReaction = "like";
    if (existing) {
      await PostCommentReaction.deleteOne({ _id: existing._id });
      await PostComment.updateOne({ _id: commentId, likeCount: { $gt: 0 } }, { $inc: { likeCount: -1 } });
      myReaction = null;
    } else {
      try {
        await PostCommentReaction.create({ comment: commentId, user: req.user.id });
        await PostComment.updateOne({ _id: commentId }, { $inc: { likeCount: 1 } });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }

    const updatedComment = await PostComment.findById(commentId).select("likeCount").lean();
    res.json({
      myReaction,
      likeCount: Number(updatedComment?.likeCount) || 0,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getFeed,
  getPostById,
  getUserPosts,
  getStartupPosts,
  createPost,
  toggleReaction,
  getComments,
  addComment,
  toggleCommentReaction,
};
