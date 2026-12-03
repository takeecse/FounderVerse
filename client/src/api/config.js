const configuredApiRoot = String(import.meta.env.VITE_API_URL || "").trim();

export const API_BASE_URL = configuredApiRoot.replace(/\/+$/, "");

export const apiUrl = (path) =>
  `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
