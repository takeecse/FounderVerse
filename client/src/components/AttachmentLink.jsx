import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { FaXmark } from "react-icons/fa6";
import { mediaUrl } from "../utils/media";

function AttachmentLink({
  attachment,
  children,
  className = "btn btn-secondary text-sm",
  showImage = false,
  imageClassName = "max-h-40 max-w-full rounded object-contain",
}) {
  const [privateMedia, setPrivateMedia] = useState({ url: "", href: "", error: false });
  const href = isPrivateMedia
    ? privateMedia.url === attachment?.url ? privateMedia.href : ""
    : attachment?.url || "";
  const loadError = isPrivateMedia && privateMedia.url === attachment?.url && privateMedia.error;
  const [previewOpen, setPreviewOpen] = useState(false);
  const isPrivateMedia = attachment?.url?.startsWith("/api/uploads/");
  const isImage = attachment?.contentType?.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|bmp)$/i.test(attachment?.name || attachment?.url || "");

  useEffect(() => {
    if (!attachment?.url) return undefined;
    if (!isPrivateMedia) return undefined;

    let active = true;
    let objectUrl = "";
    const token = localStorage.getItem("token");
    axios.get(mediaUrl(attachment.url), {
      responseType: "blob",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then((response) => {
      objectUrl = URL.createObjectURL(response.data);
      if (active) setPrivateMedia({ url: attachment.url, href: objectUrl, error: false });
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => {
      if (active) setPrivateMedia({ url: attachment.url, href: "", error: true });
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment?.url, isPrivateMedia]);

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

  if (loadError) {
    return <span className="text-xs text-rose-200">Could not load {attachment?.name || "attachment"}.</span>;
  }

  if (showImage && isImage) {
    return href ? (
      <>
        <button
          type="button"
          className={`${className} admin-evidence-thumbnail`}
          onClick={() => setPreviewOpen(true)}
          aria-label={`View attached image: ${attachment.name || "evidence"}`}
        >
        <img src={href} alt={attachment.name || "Attached evidence"} className={imageClassName} />
        <span className="mt-1 block truncate text-xs text-cyan-100">{attachment.name}</span>
        </button>
        {previewOpen && createPortal(
          <div
            className="admin-evidence-viewer"
            role="presentation"
            onClick={() => setPreviewOpen(false)}
          >
            <section
              className="admin-evidence-viewer-card"
              role="dialog"
              aria-modal="true"
              aria-label={`Evidence image: ${attachment.name || "attached image"}`}
              onClick={(event) => event.stopPropagation()}
            >
              <header>
                <p title={attachment.name}>{attachment.name || "Attached evidence"}</p>
                <button type="button" onClick={() => setPreviewOpen(false)} aria-label="Close image preview">
                  <FaXmark />
                </button>
              </header>
              <div className="admin-evidence-viewer-image-wrap">
                <img src={href} alt={attachment.name || "Attached evidence"} />
              </div>
            </section>
          </div>,
          document.body,
        )}
      </>
    ) : (
      <span className="inline-flex min-h-20 items-center rounded-lg border border-white/10 px-3 text-xs text-slate-400">Loading {attachment?.name || "image"}…</span>
    );
  }

  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children || attachment?.name || "Open attachment"}
    </a>
  ) : (
    <span className="text-xs text-slate-400">Loading {attachment?.name || "attachment"}…</span>
  );
}

export default AttachmentLink;
