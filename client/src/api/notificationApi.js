import axios from "axios";
import { apiUrl } from "./config";

const API = apiUrl("/api/notifications");

export const getNotifications = () => {
  const token = localStorage.getItem("token");

  return axios.get(API, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
};

export const markAllNotificationsRead = () => {
  const token = localStorage.getItem("token");

  return axios.put(
    `${API}/read-all`,
    {},
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
};
