import { io } from "socket.io-client";
import { API_BASE_URL } from "./api/config";

const socket = io(API_BASE_URL || window.location.origin, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
  timeout: 12000,
  transports: ["websocket", "polling"],
});

export const connectSocket = () => {
  const token = localStorage.getItem("token");

  if (!token) {
    socket.disconnect();
    return socket;
  }

  socket.auth = { token };

  if (!socket.connected) {
    socket.connect();
  }

  return socket;
};

export const disconnectSocket = () => {
  socket.disconnect();
  socket.auth = {};
};

export default socket;
