import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  FaCircleCheck,
  FaChevronLeft,
  FaChevronRight,
  FaComment,
  FaPaperPlane,
  FaReply,
  FaFacebook,
  FaLinkedin,
  FaLink,
  FaEnvelope,
  FaShareNodes,
  FaThumbsDown,
  FaThumbsUp,
  FaWhatsapp,
  FaXTwitter,
  FaXmark,
} from "react-icons/fa6";
import {
  addPostComment,
  getPostComments,
  toggleCommentReaction,
  togglePostReaction,
} from "../api/postApi";
import { getCurrentUserId, isAuthenticated } from "../utils/session";
import { isVerifiedForRole, normalizeRoles } from "../utils/roles";
import { mediaUrl } from "../utils/media";

const timeLabel = (value) => {
  const time = new Date(value).getTime();
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d`;
  return new Date(value).toLocaleDateString();
};

const updateCommentTree = (items, commentId, updater) =>
  items.map((comment) => comment._id === commentId
    ? updater(comment)
    : { ...comment, replies: updateCommentTree(comment.replies || [], commentId, updater) })
    .filter(Boolean);

const findComment = (items, commentId) => {
  for (const comment of items) {
    if (comment._id === commentId) return comment;
    const reply = findComment(comment.replies || [], commentId);
    if (reply) return reply;
  }
  return null;
};

const dedupeCommentTree = (items, seen = new Set()) =>
  items.reduce((unique, comment) => {
    if (!comment || seen.has(comment._id)) return unique;
    seen.add(comment._id);
    unique.push({ ...comment, replies: dedupeCommentTree(comment.replies || [], seen) });
    return unique;
  }, []);

const flattenCommentTree = (items) => items.flatMap((comment) => [
  comment,
  ...flattenCommentTree(comment.replies || []),
]);

const mergeLocalCommentTree = (incoming, current) => {
  const localComments = flattenCommentTree(current)
    .filter((comment) => comment.pending || comment.localEcho);
  const incomingIds = new Set(incoming.map((comment) => String(comment._id)));
  const localRoots = localComments.filter((comment) =>
    !comment.parentComment && !incomingIds.has(String(comment._id)),
  );
  const rootsWithReplies = incoming.map((root) => {
    const existingReplyIds = new Set((root.replies || []).map((reply) => String(reply._id)));
    const localReplies = localComments.filter((comment) =>
      String(comment.parentComment || "") === String(root._id) &&
      !existingReplyIds.has(String(comment._id)),
    );
    return { ...root, replies: [...(root.replies || []), ...localReplies] };
  });
  return [...localRoots, ...rootsWithReplies];
};

function PostCard({ post, onPostChange, initiallyExpanded = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [reaction, setReaction] = useState(post.myReaction || null);
  const [likeCount, setLikeCount] = useState(post.likeCount || 0);
  const [dislikeCount, setDislikeCount] = useState(post.dislikeCount || 0);
  const [commentCount, setCommentCount] = useState(post.commentCount || 0);
  const [reactionBusy, setReactionBusy] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(null);
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [commentComposerOpen, setCommentComposerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [comments, setComments] = useState([]);
  const commentsRequestId = useRef(0);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [recentOwnComments, setRecentOwnComments] = useState([]);
  const [commentPage, setCommentPage] = useState(1);
  const [commentSort, setCommentSort] = useState("recommended");
  const [hasMoreComments, setHasMoreComments] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentMessage, setCommentMessage] = useState("");
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyMessage, setReplyMessage] = useState("");
  const [commentError, setCommentError] = useState("");
  const [commentReactionError, setCommentReactionError] = useState("");
  const [commentReactionBusy, setCommentReactionBusy] = useState(() => new Set());
  const [reactionError, setReactionError] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const commentComposerRef = useRef(null);
  const initialCommentsLoadStarted = useRef(false);

  const author = post.author;
  const startup = post.startup;
  const identityName = startup?.title || author?.name || "FounderVerse member";
  const identityPhoto = startup?.logo || author?.photoURL;
  const images = post.images || [];
  const isVerified = startup?.verificationStatus === "verified" ||
    normalizeRoles(author).some((role) => isVerifiedForRole(author, role));
  const imageViewerOpen = activeImageIndex !== null;
  const shareUrl = `${window.location.origin}/posts/${post._id}`;
  const shareText = `Check out ${identityName}'s post on FounderVerse`;
  useEffect(() => {
    if (!imageViewerOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setActiveImageIndex(null);
      }
      if (imageViewerOpen && event.key === "ArrowRight") {
        setActiveImageIndex((current) => (current + 1) % images.length);
      }
      if (imageViewerOpen && event.key === "ArrowLeft") {
        setActiveImageIndex((current) => (current - 1 + images.length) % images.length);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [imageViewerOpen, images.length]);

  useEffect(() => {
    if (!shareOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setShareOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [shareOpen]);

  const requireLogin = () => {
    if (isAuthenticated()) return true;
    navigate("/login", { state: { from: location.pathname } });
    return false;
  };

  const handleReaction = async (nextReaction) => {
    if (!requireLogin() || reactionBusy) return;
    const previousReaction = reaction;
    const previousLikeCount = likeCount;
    const previousDislikeCount = dislikeCount;
    const optimisticReaction = previousReaction === nextReaction ? null : nextReaction;
    const optimisticLikeCount = Math.max(
      0,
      previousLikeCount - Number(previousReaction === "like") + Number(optimisticReaction === "like"),
    );
    const optimisticDislikeCount = Math.max(
      0,
      previousDislikeCount - Number(previousReaction === "dislike") + Number(optimisticReaction === "dislike"),
    );

    setReactionError("");
    setReaction(optimisticReaction);
    setLikeCount(optimisticLikeCount);
    setDislikeCount(optimisticDislikeCount);
    onPostChange?.(post._id, {
      myReaction: optimisticReaction,
      likeCount: optimisticLikeCount,
      dislikeCount: optimisticDislikeCount,
    });
    setReactionBusy(true);
    try {
      const response = await togglePostReaction(post._id, nextReaction);
      setReaction(response.data.myReaction);
      setLikeCount(response.data.likeCount);
      setDislikeCount(response.data.dislikeCount);
      onPostChange?.(post._id, response.data);
    } catch (error) {
      setReaction(previousReaction);
      setLikeCount(previousLikeCount);
      setDislikeCount(previousDislikeCount);
      onPostChange?.(post._id, {
        myReaction: previousReaction,
        likeCount: previousLikeCount,
        dislikeCount: previousDislikeCount,
      });
      setReactionError(error.response?.data?.message || "Could not save your reaction.");
    } finally {
      setReactionBusy(false);
    }
  };

  const loadComments = useCallback(async (page = 1, sort = commentSort) => {
    const requestId = commentsRequestId.current + 1;
    commentsRequestId.current = requestId;
    try {
      setCommentsLoading(true);
      const response = await getPostComments(post._id, page, sort);
      if (requestId !== commentsRequestId.current) return;
      const incoming = response.data.comments || [];
      setComments((current) => page === 1
        ? mergeLocalCommentTree(incoming, current)
        : dedupeCommentTree([...current, ...incoming]));
      setCommentPage(response.data.page);
      setHasMoreComments(response.data.hasMore);
      setCommentsLoaded(true);
    } catch (error) {
      if (requestId !== commentsRequestId.current) return;
      setCommentError(error.response?.data?.message || "Could not load comments.");
    } finally {
      if (requestId === commentsRequestId.current) setCommentsLoading(false);
    }
  }, [commentSort, post._id]);

  const openExpandedPost = () => {
    setExpanded(true);
    setCommentError("");
    if (!commentsLoaded && !commentsLoading) loadComments(1, commentSort);
  };

  useEffect(() => {
    if (initiallyExpanded && !initialCommentsLoadStarted.current) {
      initialCommentsLoadStarted.current = true;
      loadComments(1, commentSort);
    }
  }, [initiallyExpanded, post._id, commentSort, loadComments]);

  const handleOpenCommentComposer = () => {
    if (!isAuthenticated()) {
      requireLogin();
      return;
    }
    setCommentComposerOpen(true);
    window.requestAnimationFrame(() => commentComposerRef.current?.focus());
  };

  const handleCardClick = (event) => {
    if (event.target.closest("a, button, input, textarea, select, form, [role='dialog'], .post-card-image-link")) return;
    if (expanded) {
      setExpanded(false);
      setCommentComposerOpen(false);
      setReplyingTo(null);
      return;
    }
    openExpandedPost();
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const copyField = document.createElement("textarea");
      copyField.value = shareUrl;
      copyField.setAttribute("readonly", "");
      copyField.style.position = "fixed";
      copyField.style.opacity = "0";
      document.body.appendChild(copyField);
      copyField.select();
      document.execCommand("copy");
      copyField.remove();
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1800);
  };

  const handleSortChange = (event) => {
    const nextSort = event.target.value;
    setCommentSort(nextSort);
    setCommentPage(1);
    setHasMoreComments(false);
    setComments([]);
    setCommentsLoaded(false);
    loadComments(1, nextSort);
  };

  const handleCommentListScroll = (event) => {
    const list = event.currentTarget;
    const distanceToBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    if (distanceToBottom < 64 && hasMoreComments && !commentsLoading) {
      loadComments(commentPage + 1);
    }
  };

  const handleCommentSubmit = async (event, parentCommentId = "") => {
    event.preventDefault();
    const message = (parentCommentId ? replyMessage : commentMessage).trim();
    if (!requireLogin() || !message) return;
    const pendingId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimisticComment = {
      _id: pendingId,
      author: { _id: getCurrentUserId(), name: "You" },
      message,
      parentComment: parentCommentId || null,
      likeCount: 0,
      myReaction: null,
      replies: [],
      createdAt: new Date().toISOString(),
      pending: true,
    };
    const optimisticCount = commentCount + 1;

    setCommentError("");
    setCommentReactionError("");
    if (!parentCommentId) {
      setRecentOwnComments((current) => [
        optimisticComment,
        ...current.filter((comment) => comment._id !== pendingId),
      ].slice(0, 2));
    }
    setComments((current) => parentCommentId
      ? updateCommentTree(current, parentCommentId, (comment) => ({
        ...comment,
        replies: [...(comment.replies || []), optimisticComment],
      }))
      : [optimisticComment, ...current]);
    setCommentCount(optimisticCount);
    onPostChange?.(post._id, { commentCount: optimisticCount });
    if (parentCommentId) {
      setReplyMessage("");
      setReplyingTo(null);
    } else {
      setCommentMessage("");
    }
    setSendingComment(true);
    try {
      const response = await addPostComment(post._id, message, parentCommentId);
      const savedComment = { ...response.data.comment, localEcho: true };
      setComments((current) => dedupeCommentTree(
        updateCommentTree(current, pendingId, () => savedComment),
      ));
      if (!parentCommentId) {
        setRecentOwnComments((current) => current
          .map((comment) => comment._id === pendingId ? savedComment : comment)
          .slice(0, 2));
      }
      setCommentCount(response.data.commentCount);
      onPostChange?.(post._id, { commentCount: response.data.commentCount });
    } catch (error) {
      const restoredCount = Math.max(0, optimisticCount - 1);
      setComments((current) => updateCommentTree(current, pendingId, () => null).filter(Boolean));
      if (!parentCommentId) {
        setRecentOwnComments((current) => current.filter((comment) => comment._id !== pendingId));
      }
      setCommentCount(restoredCount);
      onPostChange?.(post._id, { commentCount: restoredCount });
      if (parentCommentId) {
        setReplyingTo(parentCommentId);
        setReplyMessage((current) => current || message);
      } else {
        setCommentMessage((current) => current || message);
      }
      setCommentError(error.response?.data?.message || "Could not add your comment.");
    } finally {
      setSendingComment(false);
    }
  };

  const handleCommentReaction = async (commentId) => {
    if (!requireLogin() || commentReactionBusy.has(commentId)) return;
    const existing = findComment(comments, commentId);
    if (!existing || existing.pending) return;

    const previousReaction = existing.myReaction || null;
    const previousCount = Number(existing.likeCount) || 0;
    const nextReaction = previousReaction === "like" ? null : "like";
    const nextCount = Math.max(0, previousCount + (nextReaction ? 1 : -1));
    setCommentReactionError("");
    setComments((current) => updateCommentTree(current, commentId, (comment) => ({
      ...comment,
      myReaction: nextReaction,
      likeCount: nextCount,
    })));
    setCommentReactionBusy((current) => new Set(current).add(commentId));

    try {
      const response = await toggleCommentReaction(post._id, commentId);
      setComments((current) => updateCommentTree(current, commentId, (comment) => ({
        ...comment,
        myReaction: response.data.myReaction,
        likeCount: response.data.likeCount,
      })));
    } catch (error) {
      setComments((current) => updateCommentTree(current, commentId, (comment) => ({
        ...comment,
        myReaction: previousReaction,
        likeCount: previousCount,
      })));
      setCommentReactionError(error.response?.data?.message || "Could not save this comment reaction.");
    } finally {
      setCommentReactionBusy((current) => {
        const next = new Set(current);
        next.delete(commentId);
        return next;
      });
    }
  };

  const renderComment = (comment, depth = 0) => (
    <article key={comment._id} className={`post-comment-item ${depth > 0 ? "post-comment-reply" : ""} ${comment.pending ? "post-comment-pending" : ""}`}>
      <div className="post-comment-avatar">
        {comment.author?.photoURL
          ? <img src={comment.author.photoURL} alt="" />
          : (comment.author?.name || "?").slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl border border-white/8 bg-black/20 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-white">{comment.author?.name || "FounderVerse member"}</span>
            <span className="text-[11px] text-slate-500">{timeLabel(comment.createdAt)}</span>
            {comment.pending && <span className="text-[11px] text-cyan-200">Sending...</span>}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{comment.message}</p>
        </div>
        {!comment.pending && (
          <div className="post-comment-actions">
            <button
              type="button"
              aria-pressed={comment.myReaction === "like"}
              disabled={commentReactionBusy.has(comment._id)}
              onClick={() => handleCommentReaction(comment._id)}
              className={comment.myReaction === "like" ? "post-comment-liked" : ""}
            >
              <FaThumbsUp /> Like <span>{comment.likeCount || 0}</span>
            </button>
            {depth === 0 && (
              <button
                type="button"
                onClick={() => {
                  setReplyingTo(comment._id);
                  setReplyMessage("");
                }}
              >
                <FaReply /> Reply
              </button>
            )}
          </div>
        )}
        {replyingTo === comment._id && depth === 0 && (
          <form onSubmit={(event) => handleCommentSubmit(event, comment._id)} className="post-comment-reply-form">
            <textarea
              rows={1}
              maxLength={1200}
              value={replyMessage}
              onChange={(event) => setReplyMessage(event.target.value)}
              placeholder={`Reply to ${comment.author?.name || "this comment"}...`}
              className="post-comment-input"
              autoFocus
            />
            <button type="submit" disabled={sendingComment || !replyMessage.trim()} className="post-comment-send" aria-label="Send reply">
              <FaPaperPlane />
            </button>
          </form>
        )}
        {(comment.replies || []).map((reply) => renderComment(reply, depth + 1))}
      </div>
    </article>
  );

  return (
    <article className={`post-feed-card glass-card ${expanded ? "post-feed-card-expanded" : ""}`} onClick={handleCardClick}>
      <header className="post-card-header">
        <div className="post-card-avatar">
          {identityPhoto ? <img src={identityPhoto} alt="" /> : identityName.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {startup ? (
              <Link to={`/startups/${startup._id}`} className="truncate font-black text-white hover:text-cyan-100">{identityName}</Link>
            ) : author?._id ? (
              <Link to={`/founders/${author._id}`} className="truncate font-black text-white hover:text-cyan-100">{identityName}</Link>
            ) : (
              <span className="truncate font-black text-white">{identityName}</span>
            )}
            {isVerified && <FaCircleCheck className="text-sky-300" title="Verified" />}
            <span className="text-xs text-slate-500">· {timeLabel(post.createdAt)}</span>
          </div>
          <p className="mt-1 truncate text-xs text-slate-400">
            {startup ? `Posted by ${author?.name || "the founder"}` : normalizeRoles(author).join(" · ") || "FounderVerse member"}
          </p>
        </div>
      </header>

      {post.caption && (
        <p className="post-card-caption post-card-caption-open">
          {post.caption}
        </p>
      )}

      {images.length > 0 && (
        <div className={`post-card-images ${images.length === 1 ? "post-card-images-single" : ""}`}>
          {images.map((image, index) => (
            <button
              key={image.url}
              type="button"
              aria-label={`View image ${index + 1}: ${image.name || "post attachment"}`}
              onClick={() => setActiveImageIndex(index)}
              className="post-card-image-link"
            >
              <img src={mediaUrl(image.url)} alt={image.name || "Post attachment"} loading="lazy" />
            </button>
          ))}
        </div>
      )}

      <div className="post-card-stats">
        <span>{likeCount} likes</span>
        <span>{commentCount} comments</span>
      </div>

      <div className="post-card-actions">
        <button type="button" aria-label={`Like this post (${likeCount})`} aria-pressed={reaction === "like"} disabled={reactionBusy} onClick={() => handleReaction("like")} className={reaction === "like" ? "post-reaction-active" : ""}>
          <FaThumbsUp /> <span aria-hidden="true">{likeCount}</span>
        </button>
        <button type="button" aria-label={`Dislike this post (${dislikeCount})`} aria-pressed={reaction === "dislike"} disabled={reactionBusy} onClick={() => handleReaction("dislike")} className={reaction === "dislike" ? "post-reaction-active" : ""}>
          <FaThumbsDown /> <span aria-hidden="true">{dislikeCount}</span>
        </button>
        <button type="button" aria-label={`Comment on this post (${commentCount})`} onClick={handleOpenCommentComposer} aria-expanded={commentComposerOpen}>
          <FaComment />
        </button>
        <button type="button" aria-label="Share this post" onClick={() => { setShareCopied(false); setShareOpen(true); }}>
          <FaShareNodes />
        </button>
      </div>

      {reactionError && <p role="alert" className="post-reaction-error">{reactionError}</p>}

      {commentComposerOpen && <form onSubmit={(event) => handleCommentSubmit(event)} className="post-feed-comment-composer">
        <label className="sr-only" htmlFor={`comment-${post._id}`}>Write a comment</label>
        <textarea
          id={`comment-${post._id}`}
          rows={1}
          maxLength={1200}
          value={commentMessage}
          onChange={(event) => setCommentMessage(event.target.value)}
          placeholder={isAuthenticated() ? "Write a comment..." : "Sign in to comment..."}
          className="post-comment-input"
          ref={commentComposerRef}
        />
        <button type="submit" disabled={sendingComment || !commentMessage.trim()} aria-label="Send comment" className="post-comment-send">
          <FaPaperPlane />
        </button>
      </form>}
      {!expanded && commentError && <p role="alert" className="post-reaction-error">{commentError}</p>}

      {!expanded && recentOwnComments.length > 0 && (
        <div className="post-own-comment-preview-list" aria-label="Your latest comments on this post">
          {recentOwnComments.map((comment) => (
            <div key={comment._id} className="post-own-comment-preview">
              <span>{comment.message}</span>
              <small>{timeLabel(comment.createdAt)}</small>
            </div>
          ))}
        </div>
      )}

      {expanded && (
        <section className="post-expanded-comments" aria-label="All post comments">
          <div className="post-expanded-comments-heading">
            <div>
              <h2>{commentCount} comments</h2>
            </div>
            <label className="post-comment-sort">
              <span>Sort by</span>
              <select value={commentSort} onChange={handleSortChange} disabled={sendingComment}>
                <option value="recommended">Recommended</option>
                <option value="recent">Most recent</option>
                <option value="mostLiked">Most liked</option>
              </select>
            </label>
          </div>
          {commentReactionError && <p role="alert" className="post-reaction-error">{commentReactionError}</p>}
          <div
            className="post-comment-list"
            onScroll={handleCommentListScroll}
            onClick={(event) => event.stopPropagation()}
          >
            {commentsLoading && comments.length === 0 ? (
              <p className="py-4 text-sm text-slate-400">Loading comments...</p>
            ) : comments.length === 0 ? (
              <p className="py-4 text-sm text-slate-400">No comments yet. Start the conversation.</p>
            ) : comments.map((comment) => renderComment(comment))}
            {hasMoreComments && (
              <button type="button" onClick={() => loadComments(commentPage + 1)} disabled={commentsLoading} className="mt-3 text-sm font-bold text-cyan-200 hover:text-cyan-100">
                {commentsLoading ? "Loading..." : "Load earlier comments"}
              </button>
            )}
            {commentError && <p role="alert" className="mt-3 text-sm text-rose-200">{commentError}</p>}
          </div>
        </section>
      )}

      {imageViewerOpen && images[activeImageIndex] && createPortal(
        <div
          className="post-image-viewer"
          role="dialog"
          aria-modal="true"
          aria-label="Post image viewer"
          onClick={(event) => {
            event.stopPropagation();
            setActiveImageIndex(null);
          }}
        >
          <button
            type="button"
            className="post-image-viewer-close"
            aria-label="Close image viewer"
            onClick={() => setActiveImageIndex(null)}
          >
            <FaXmark />
          </button>
          {images.length > 1 && (
            <button
              type="button"
              className="post-image-viewer-nav post-image-viewer-prev"
              aria-label="Previous image"
              onClick={(event) => {
                event.stopPropagation();
                setActiveImageIndex((current) => (current - 1 + images.length) % images.length);
              }}
            >
              <FaChevronLeft />
            </button>
          )}
          <figure className="post-image-viewer-figure" onClick={(event) => event.stopPropagation()}>
            <img
              src={mediaUrl(images[activeImageIndex].url)}
              alt={images[activeImageIndex].name || "Post attachment"}
            />
          </figure>
          {images.length > 1 && (
            <button
              type="button"
              className="post-image-viewer-nav post-image-viewer-next"
              aria-label="Next image"
              onClick={(event) => {
                event.stopPropagation();
                setActiveImageIndex((current) => (current + 1) % images.length);
              }}
            >
              <FaChevronRight />
            </button>
          )}
        </div>,
        document.body,
      )}

      {shareOpen && createPortal(
        <div
          className="post-share-overlay"
          role="presentation"
          onClick={(event) => {
            event.stopPropagation();
            setShareOpen(false);
          }}
        >
          <section
            className="post-share-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`share-title-${post._id}`}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="post-share-header">
              <div>
                <p>Share this post</p>
                <h2 id={`share-title-${post._id}`}>{identityName}</h2>
              </div>
              <button type="button" onClick={() => setShareOpen(false)} aria-label="Close share dialog"><FaXmark /></button>
            </header>
            <div className="post-share-link-row">
              <input aria-label="Post link" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />
              <button type="button" onClick={handleCopyShareLink}><FaLink /> {shareCopied ? "Copied" : "Copy link"}</button>
            </div>
            <p className="post-share-label">Share with</p>
            <div className="post-share-options">
              <a href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" aria-label="Share on X"><FaXTwitter /><span>X</span></a>
              <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" aria-label="Share on LinkedIn"><FaLinkedin /><span>LinkedIn</span></a>
              <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" aria-label="Share on Facebook"><FaFacebook /><span>Facebook</span></a>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`} target="_blank" rel="noreferrer" aria-label="Share on WhatsApp"><FaWhatsapp /><span>WhatsApp</span></a>
              <a href={`mailto:?subject=${encodeURIComponent("A post on FounderVerse")}&body=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`} aria-label="Share by email"><FaEnvelope /><span>Email</span></a>
            </div>
          </section>
        </div>,
        document.body,
      )}
    </article>
  );
}

export default PostCard;
