import { API_BASE_URL } from "../api/config";

export const mediaUrl = (value) => {
  if (!value) return "";
  if (!value.startsWith("/api/uploads/")) return value;
  return new URL(value, API_BASE_URL || window.location.origin).toString();
};
