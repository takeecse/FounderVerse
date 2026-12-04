import axios from "axios";
import { apiUrl } from "./config";
const MIME_BY_EXTENSION = {
  bmp: "image/bmp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  pdf: "application/pdf",
  png: "image/png",
  txt: "text/plain",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export const getUploadContentType = (file) => {
  if (file.type) return file.type.toLowerCase();
  const extension = file.name.split(".").pop()?.toLowerCase();
  return MIME_BY_EXTENSION[extension] || "";
};

const getUploadError = (error) =>
  (error.response?.status === 413
    ? "The file is larger than the upload limit."
    : error.response?.status === 401
      ? "Your sign-in expired. Sign in again before uploading files."
      : error.response?.data?.message) ||
  (error.code === "ERR_NETWORK"
    ? "The upload connection failed. Check your connection and try again."
    : error.code === "ECONNABORTED"
      ? "The upload took too long. Try a smaller file or check your connection."
      : error.message || "Could not upload this file.");

export const uploadUserFiles = async ({
  files = [],
  purpose,
  maxFiles,
  maxFileSize = 8 * 1024 * 1024,
  allowedTypes,
  onProgress,
}) => {
  if (!files.length) return [];
  if (files.length > maxFiles) throw new Error(`Attach up to ${maxFiles} files.`);

  const token = localStorage.getItem("token");
  if (!token) throw new Error("Sign in again before uploading files.");

  const uploads = files.map((file) => {
    const contentType = getUploadContentType(file);
    if (!allowedTypes.has(contentType)) {
      throw new Error(`${file.name} is not a supported file type.`);
    }
    if (file.size <= 0 || file.size > maxFileSize) {
      throw new Error(`${file.name} must be ${Math.round(maxFileSize / (1024 * 1024))} MB or smaller.`);
    }
    return { file, contentType };
  });

  const totalBytes = uploads.reduce((total, { file }) => total + file.size, 0);
  const transferredByFile = uploads.map(() => 0);
  const results = new Array(uploads.length);
  let nextIndex = 0;
  onProgress?.({
    phase: "uploading",
    fileName: uploads[0].file.name,
    fileIndex: 1,
    fileCount: uploads.length,
    filePercent: 0,
    percent: 0,
  });

  const sendOne = async (index) => {
    const { file, contentType } = uploads[index];
    try {
      const response = await axios.post(apiUrl("/api/uploads"), file, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
          "X-Upload-Purpose": purpose,
          "X-Upload-Name": encodeURIComponent(file.name),
          "X-Upload-Content-Type": contentType,
        },
        timeout: 120000,
        onUploadProgress: (event) => {
          transferredByFile[index] = Math.min(event.loaded || 0, file.size);
          const transferred = transferredByFile.reduce((sum, value) => sum + value, 0);
          onProgress?.({
            phase: "uploading",
            fileName: file.name,
            fileIndex: index + 1,
            fileCount: uploads.length,
            filePercent: Math.round((transferredByFile[index] / file.size) * 100),
            percent: totalBytes ? Math.min(100, Math.round((transferred / totalBytes) * 100)) : 100,
          });
        },
      });
      transferredByFile[index] = file.size;
      results[index] = response.data;
    } catch (error) {
      throw new Error(getUploadError(error));
    }
  };

  const worker = async () => {
    while (nextIndex < uploads.length) {
      const index = nextIndex;
      nextIndex += 1;
      await sendOne(index);
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(2, uploads.length) }, worker));
  } catch (error) {
    throw error;
  }

  onProgress?.({ phase: "saving", percent: 100 });
  return results;
};
