import { useEffect, useState } from "react";
import axios from "axios";
import { mediaUrl } from "../utils/media";

function AttachmentLink({
  attachment,
  children,
  className = "btn btn-secondary text-sm",
  showImage = false,
  imageClassName = "max-h-40 max-w-full rounded object-contain",
}) {
  const [href, setHref] = useState("");
  const [loadError, setLoadError] = useState(false);
  const isPrivateMedia = attachment?.url?.startsWith("/api/uploads/");

  useEffect(() => {
    setHref("");
    setLoadError(false);
    if (!attachment?.url) return undefined;
    if (!isPrivateMedia) {
      setHref(attachment.url);
      return undefined;
    }

    let active = true;
    let objectUrl = "";
    const token = localStorage.getItem("token");
    axios.get(mediaUrl(attachment.url), {
      responseType: "blob",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then((response) => {
      objectUrl = URL.createObjectURL(response.data);
      if (active) setHref(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => {
      if (active) setLoadError(true);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment?.url, isPrivateMedia]);

  if (loadError) {
    return <span className="text-xs text-rose-200">Could not load {attachment?.name || "attachment"}.</span>;
  }

  if (showImage && attachment?.contentType?.startsWith("image/")) {
    return href ? (
      <a href={href} target="_blank" rel="noreferrer" className={className}>
        <img src={href} alt={attachment.name || "Attached evidence"} className={imageClassName} />
        <span className="mt-1 block truncate text-xs text-cyan-100">{attachment.name}</span>
      </a>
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
