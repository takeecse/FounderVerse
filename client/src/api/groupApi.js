import axios from "axios";

const API = `${import.meta.env.VITE_API_URL}/api/groups`;
const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

export const getGroups = () => axios.get(API, { headers: authHeaders() });
export const getStartupGroup = (startupId) => axios.get(`${API}/startup/${startupId}`, { headers: authHeaders() });
export const createGroup = (payload) => axios.post(API, payload, { headers: authHeaders() });
export const addGroupMembers = (groupId, memberIds) =>
  axios.post(`${API}/${groupId}/members`, { memberIds }, { headers: authHeaders() });
export const removeGroupMember = (groupId, memberId) =>
  axios.delete(`${API}/${groupId}/members/${memberId}`, { headers: authHeaders() });
export const setGroupLock = (groupId, chatLocked) =>
  axios.patch(`${API}/${groupId}/lock`, { chatLocked }, { headers: authHeaders() });
export const leaveGroup = (groupId) => axios.post(`${API}/${groupId}/leave`, {}, { headers: authHeaders() });
export const clearGroupChat = (groupId) => axios.delete(`${API}/${groupId}/messages`, { headers: authHeaders() });
export const deleteGroupInboxItem = (groupId) => axios.delete(`${API}/${groupId}/inbox`, { headers: authHeaders() });
export const getGroupMessages = (groupId) =>
  axios.get(`${API}/${groupId}/messages`, { headers: authHeaders() });
export const sendGroupMessage = (groupId, message, attachments = []) =>
  axios.post(`${API}/${groupId}/messages`, { message, attachments }, { headers: authHeaders() });
