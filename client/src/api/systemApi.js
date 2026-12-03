import axios from "axios";
import { apiUrl } from "./config";

const API = apiUrl("/api/system");

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

export const getSystemOverview = () =>
  axios.get(`${API}/overview`, { headers: authHeaders() });

export const getSystemAccounts = () =>
  axios.get(`${API}/accounts`, { headers: authHeaders() });

export const updateSystemOperatorAccess = (id, systemRole) =>
  axios.patch(
    `${API}/operators/${id}`,
    { systemRole },
    { headers: authHeaders() }
  );
