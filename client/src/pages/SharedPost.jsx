import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import PostCard from "../components/PostCard";
import { getPostById } from "../api/postApi";

function SharedPost() {
  const { postId } = useParams();
  const [result, setResult] = useState({ postId: null, post: null, loading: true, error: "" });

  useEffect(() => {
    let mounted = true;
    getPostById(postId)
      .then((response) => {
        if (mounted) setResult({ postId, post: response.data, loading: false, error: "" });
      })
      .catch((requestError) => {
        if (mounted) {
          setResult({
            postId,
            post: null,
            loading: false,
            error: requestError.response?.data?.message || "This post is unavailable.",
          });
        }
      });

    return () => { mounted = false; };
  }, [postId]);

  const currentResult = result.postId === postId
    ? result
    : { post: null, loading: true, error: "" };

  return (
    <section className="page-shell post-share-page">
      <div className="post-share-page-heading">
        <div>
          <p className="eyebrow">FounderVerse post</p>
          <h1>From the community</h1>
        </div>
        <Link to="/" className="btn btn-secondary">Explore FounderVerse</Link>
      </div>

      {currentResult.loading ? (
        <div className="glass-card post-share-state">Loading post…</div>
      ) : currentResult.post ? (
        <PostCard post={currentResult.post} initiallyExpanded />
      ) : (
        <div className="glass-card post-share-state" role="status">
          <h2>Post unavailable</h2>
          <p>{currentResult.error}</p>
          <Link to="/" className="btn btn-primary">Go to FounderVerse</Link>
        </div>
      )}
    </section>
  );
}

export default SharedPost;
