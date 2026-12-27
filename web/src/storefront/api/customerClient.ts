import axios from "axios";

// Deliberately a separate axios instance + localStorage keys from both the storefront's
// public client (api/client.ts, anonymous /api/public/*) and the admin app's client
// (web/src/admin/api/client.ts, "token"/"user" keys) - a customer token must never be sent
// to an admin-only route or vice versa, and the two apps share this origin's localStorage.
export const customerApi = axios.create({
  baseURL: (import.meta.env.VITE_API_URL ?? "/api") + "/customers",
});

customerApi.interceptors.request.use((config) => {
  const token = localStorage.getItem("customer_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

customerApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem("customer_token");
      localStorage.removeItem("customer");
    }
    return Promise.reject(err);
  }
);
