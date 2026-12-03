import axios from "axios";
import { apiUrl } from "./config";

const API = apiUrl("/api/dashboard");

export const getDashboardStats = async () => {
  const token = localStorage.getItem("token");

  return axios.get(API, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
};
