// =====================================================================
// api.js - small helpers for the account/group HTTP routes.   Owner: Dina (Person 4)
//
// These are NOT the messaging protocols. They are used to log in, list
// users and groups, and create groups. Chat messages go through
// transports/wsTransport.js (Protocol A) or transports/sseTransport.js (B).
// =====================================================================

const SESSION_KEY = 'chat.session';

/** The saved login ({ token, user }) or null. Kept so closing the app does not log you out. */
export function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

/** Calls the server and returns the JSON reply, or throws an Error with the server's message. */
async function request(method, url, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const register = (username, password) => request('POST', '/api/register', { username, password });
export const login = (username, password) => request('POST', '/api/login', { username, password });
export const me = (token) => request('GET', '/api/me', null, token);
export const listUsers = (token) => request('GET', '/api/users', null, token);
export const listGroups = (token) => request('GET', '/api/groups', null, token);
export const createGroup = (token, name, memberIds) => request('POST', '/api/groups', { name, memberIds }, token);
