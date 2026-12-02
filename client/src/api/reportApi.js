import axios from "axios";
import { uploadUserFiles } from "./uploadApi";

const API = `${import.meta.env.VITE_API_URL}/api/reports`;

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const uploadAttachments = (files, onProgress) => uploadUserFiles({
  files,
  purpose: "report",
  maxFiles: 5,
  allowedTypes: ALLOWED_TYPES,
  onProgress,
});

export const submitReport = async (payload, files = [], onProgress) => {
  const attachments = await uploadAttachments(files, onProgress);
  if (!files.length) onProgress?.({ phase: "saving", percent: 100 });

  return axios.post(`${API}/`, { ...payload, attachments }, {
    timeout: 60000,
    headers: {
      Authorization: `Bearer ${localStorage.getItem("token")}`,
    },
  });
};
