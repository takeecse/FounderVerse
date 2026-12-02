function UploadProgress({ progress, subject = "files" }) {
  if (!progress) return null;

  const isSaving = progress.phase === "saving";
  const label = isSaving
    ? `Saving ${subject} to FounderVerse...`
    : `Uploading ${progress.fileIndex} of ${progress.fileCount}: ${progress.fileName}`;

  return (
    <div role="status" aria-live="polite" className="rounded-xl border border-cyan-300/20 bg-cyan-300/5 p-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs">
        <span className="min-w-0 truncate font-semibold text-cyan-50">{label}</span>
        <span className="shrink-0 text-cyan-100">{isSaving ? "Almost done" : `${progress.percent || 0}%`}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={isSaving ? 100 : progress.percent || 0}
        className="h-2 overflow-hidden rounded-full bg-white/10"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-emerald-300 transition-[width] duration-150"
          style={{ width: `${isSaving ? 100 : progress.percent || 0}%` }}
        />
      </div>
    </div>
  );
}

export default UploadProgress;
