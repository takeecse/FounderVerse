import axios from "axios";

const API = `${import.meta.env.VITE_API_URL}/api/groups`;
const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

export const getGroups = () => axios.get(API, { headers: authHeaders() });
export const createGroup = (payload) => axios.post(API, payload, { headers: authHeaders() });
export const addGroupMembers = (groupId, memberIds) =>
  axios.post(`${API}/${groupId}/members`, { memberIds }, { headers: authHeaders() });
export const getGroupMessages = (groupId) =>
  axios.get(`${API}/${groupId}/messages`, { headers: authHeaders() });
export const sendGroupMessage = (groupId, message) =>
  axios.post(`${API}/${groupId}/messages`, { message }, { headers: authHeaders() });
