import axios from "axios";
import { apiUrl } from "./config";
import { uploadUserFiles } from "./uploadApi";

const API = apiUrl("/api/verification");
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

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

export const getMyVerificationApplications = () =>
  axios.get(`${API}/applications/me`, {
    headers: authHeaders(),
  });

const uploadAttachments = (files, onProgress) => uploadUserFiles({
  files,
  purpose: "verification",
  maxFiles: 5,
  allowedTypes: ALLOWED_TYPES,
  onProgress,
});

export const submitVerificationApplication = async (payload, files = [], onProgress) => {
  const attachments = await uploadAttachments(files, onProgress);
  if (!files.length) onProgress?.({ phase: "saving", percent: 100 });

  return axios.post(`${API}/applications`, { ...payload, attachments }, {
    timeout: 60000,
    headers: authHeaders(),
  });
};
