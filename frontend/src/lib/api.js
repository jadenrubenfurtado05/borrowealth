const API = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/$/, "") + "/api";
const TOKEN_KEY = "bw.token";

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ } },
};

export class ApiError extends Error {
  constructor(message, status, field, issues) { super(message); this.status = status; this.field = field; this.issues = issues || []; }
}

export async function api(path, { method = "GET", body } = {}) {
  const token = tokenStore.get();
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the BorroWealth server. Is the backend running (cd backend, npm start)?", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) { tokenStore.set(null); window.dispatchEvent(new Event("bw:logout")); }
    throw new ApiError(data.error || res.statusText, res.status, data.field, data.issues);
  }
  return data;
}
