// src/config.js
// Centraliza endpoints e URLs públicas vindas do backend (Django)

const DEFAULT_API = "http://127.0.0.1:8000/api";
const DEFAULT_MEDIA = "http://127.0.0.1:8000";

// Em produção, defina REACT_APP_API_BASE_URL e (opcional) REACT_APP_MEDIA_BASE_URL
export const API_BASE_URL =
  process.env.REACT_APP_API_BASE_URL?.replace(/\/$/, "") || DEFAULT_API;

export const MEDIA_BASE_URL =
  process.env.REACT_APP_MEDIA_BASE_URL?.replace(/\/$/, "") ||
  // se não definir MEDIA, tentamos deduzir a partir da API
  API_BASE_URL.replace(/\/api$/, "");

// Helpers
export const api = (path = "") =>
  `${API_BASE_URL}/${String(path).replace(/^\/+/, "")}`;

export const media = (path = "") =>
  `${MEDIA_BASE_URL}/${String(path).replace(/^\/+/, "")}`;
