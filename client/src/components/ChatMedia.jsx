import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { FaDownload, FaXmark } from "react-icons/fa6";
import { mediaUrl } from "../utils/media";

function ChatMedia({ attachment }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    const token = localStorage.getItem("token");
    axios.get(mediaUrl(attachment.url), {
      responseType: "blob",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then((response) => {
      objectUrl = URL.createObjectURL(response.data);
      if (active) setSrc(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => {
      if (active) setFailed(true);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.url]);

  useEffect(() => {
    if (!previewOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setPreviewOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [previewOpen]);

  if (failed) return <p className="mt-2 text-xs text-rose-200">Could not load {attachment.name || "attachment"}.</p>;
  if (!src) return <p className="mt-2 text-xs text-slate-400">Loading {attachment.name || "attachment"}…</p>;

  const isVideo = attachment.contentType?.startsWith("video/");
  return (
    <div className="mt-2">
      {isVideo ? (
        <video className="max-h-72 max-w-full rounded-lg" src={src} controls preload="metadata" />
      ) : (
        <button type="button" className="block cursor-zoom-in p-0" onClick={() => setPreviewOpen(true)} aria-label="Open photo at full size">
          <img className="max-h-72 max-w-full rounded-lg object-contain" src={src} alt={attachment.name || "Shared photo"} />
        </button>
      )}
      {isVideo && (
        <a href={src} download={attachment.name || "shared-video"} className="mt-1 inline-flex items-center gap-1 text-xs text-cyan-200 hover:text-cyan-100">
          <FaDownload /> Download video
        </a>
      )}
      {!isVideo && previewOpen && createPortal(
        <div className="admin-evidence-viewer" role="presentation" onClick={() => setPreviewOpen(false)}>
          <section className="admin-evidence-viewer-card" role="dialog" aria-modal="true" aria-label={`Photo: ${attachment.name || "shared photo"}`} onClick={(event) => event.stopPropagation()}>
            <header>
              <p title={attachment.name}>{attachment.name || "Shared photo"}</p>
              <div className="flex shrink-0 items-center gap-2">
                <a href={src} download={attachment.name || "shared-photo"} className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full border border-white/20 text-cyan-100 hover:bg-white/10" title="Download photo" aria-label="Download photo"><FaDownload /></a>
                <button type="button" onClick={() => setPreviewOpen(false)} aria-label="Close photo preview"><FaXmark /></button>
              </div>
            </header>
            <div className="admin-evidence-viewer-image-wrap">
              <img src={src} alt={attachment.name || "Shared photo"} />
            </div>
          </section>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default ChatMedia;
