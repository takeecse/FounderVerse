import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import PostCard from "../components/PostCard";
import { getPostById } from "../api/postApi";

function SharedPost() {
  const { postId } = useParams();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError("");
    setPost(null);

    getPostById(postId)
      .then((response) => {
        if (mounted) setPost(response.data);
      })
      .catch((requestError) => {
        if (mounted) {
          setError(requestError.response?.data?.message || "This post is unavailable.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => { mounted = false; };
  }, [postId]);

  return (
    <section className="page-shell post-share-page">
      <div className="post-share-page-heading">
        <div>
          <p className="eyebrow">FounderVerse post</p>
          <h1>From the community</h1>
        </div>
        <Link to="/" className="btn btn-secondary">Explore FounderVerse</Link>
      </div>

      {loading ? (
        <div className="glass-card post-share-state">Loading post…</div>
      ) : post ? (
        <PostCard post={post} initiallyExpanded />
      ) : (
        <div className="glass-card post-share-state" role="status">
          <h2>Post unavailable</h2>
          <p>{error}</p>
          <Link to="/" className="btn btn-primary">Go to FounderVerse</Link>
        </div>
      )}
    </section>
  );
}

export default SharedPost;
