const API_ROOT = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const mediaUrl = (value) => {
  if (!value) return "";
  if (!value.startsWith("/api/uploads/")) return value;
  return new URL(value, API_ROOT).toString();
};
