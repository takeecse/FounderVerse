import axios from "axios";
import { apiUrl } from "./config";

const API = axios.create({
  baseURL: apiUrl("/api/auth"),
});

export const registerUser = (userData) =>
  API.post("/register", userData);

export const loginUser = (userData) =>
  API.post("/login", userData);

export const firebaseLogin = (authData) =>
  API.post("/firebase", authData);
