import axios from "axios";
import { apiUrl } from "./config";
import { uploadUserFiles } from "./uploadApi";

const API = apiUrl("/api/posts");
const MAX_IMAGES = 4;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
]);

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

const uploadImages = (files, onProgress) => uploadUserFiles({
  files,
  purpose: "post",
  maxFiles: MAX_IMAGES,
  allowedTypes: ALLOWED_IMAGE_TYPES,
  onProgress,
});

const excludeParams = (exclude = []) => ({
  exclude: exclude.slice(0, 160).join(","),
});

export const getFeedPosts = (exclude = [], {
  includePromotion = true,
  excludePromotion = "",
} = {}) =>
  axios.get(`${API}/feed`, {
    params: {
      limit: 12,
      includePromotion,
      ...(excludePromotion ? { excludePromotion } : {}),
      ...excludeParams(exclude),
    },
    headers: localStorage.getItem("token") ? authHeaders() : {},
  });

export const getPostById = (postId) =>
  axios.get(`${API}/${postId}`, {
    headers: localStorage.getItem("token") ? authHeaders() : {},
  });

export const getUserPosts = (userId, exclude = []) =>
  axios.get(`${API}/user/${userId}`, {
    params: { limit: 10, ...excludeParams(exclude) },
    headers: localStorage.getItem("token") ? authHeaders() : {},
  });

export const getStartupPosts = (startupId, exclude = []) =>
  axios.get(`${API}/startup/${startupId}`, {
    params: { limit: 10, ...excludeParams(exclude) },
    headers: localStorage.getItem("token") ? authHeaders() : {},
  });

export const createPost = async (payload, files = [], onProgress) => {
  const images = await uploadImages(files, onProgress);
  if (!files.length) onProgress?.({ phase: "saving", percent: 100 });
  return axios.post(`${API}/`, { ...payload, images }, { headers: authHeaders(), timeout: 60000 });
};

export const togglePostReaction = (postId, reaction) =>
  axios.put(`${API}/${postId}/reaction`, { reaction }, { headers: authHeaders() });

export const getPostComments = (postId, page = 1, sort = "recommended") =>
  axios.get(`${API}/${postId}/comments`, {
    params: { page, limit: 5, sort },
    headers: localStorage.getItem("token") ? authHeaders() : {},
  });

export const addPostComment = (postId, message, parentCommentId = "") =>
  axios.post(`${API}/${postId}/comments`, { message, parentCommentId }, { headers: authHeaders() });

export const toggleCommentReaction = (postId, commentId) =>
  axios.put(`${API}/${postId}/comments/${commentId}/reaction`, {}, { headers: authHeaders() });
