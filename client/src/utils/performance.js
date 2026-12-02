export const isLowPerformanceDevice = () => {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;

  const cores = Number(navigator.hardwareConcurrency || 0);
  const memory = Number(navigator.deviceMemory || 0);
  const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const compactScreen = window.matchMedia?.("(max-width: 720px)").matches;

  return Boolean(
    prefersReducedMotion ||
    compactScreen ||
    (cores > 0 && cores <= 4) ||
    (memory > 0 && memory <= 4),
  );
};
