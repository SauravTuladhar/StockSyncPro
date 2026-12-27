import axios from "axios";

export const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL ?? "/api") + "/public",
});

// Most /api/public/* routes are fully anonymous and ignore this, but POST /orders reads it
// (via attachCustomerIfPresent server-side) to optionally link a logged-in customer's order -
// safe to attach everywhere since the server treats a missing/invalid token as "proceed as guest".
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("customer_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
