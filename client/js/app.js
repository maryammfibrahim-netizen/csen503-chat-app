// =====================================================================
// app.js - the phone app's main file: connects the pieces together.
// Owner: Adham Abdelrahman Person 2 
//
//   login screen -> api.js (log in)  -> Messenger (messenger.js) starts
//   Messenger receives a message     -> app.js files it under the right chat
//                                    -> ui.js draws it
//
// Every chat has a "key":  "u:5" = one-to-one chat with user 5,
//                          "g:2" = group 2.
// Each key has its own list of messages, so every person and every group
// has a separate chat log.
// =====================================================================
import * as api from './api.js';
import * as ui from './ui.js';
import { Messenger } from './messenger.js';

const $ = (id) => document.getElementById(id);
const PROTOCOL_KEY = 'chat.protocol';

const state = {
  session: null,              // { token, user: { id, username } }
  messenger: null,
  users: [],                  // everyone except me
  groups: [],                 // groups I am in
  chats: new Map(),           // chat key -> array of messages (oldest first)
  lastRead: {},               // chat key -> id of the last message I have seen there (saved on this device)
  openKey: null,              // the chat that is open on screen
};

// ---------------------------------------------------------------------
// Which chat does a message belong to?
// ---------------------------------------------------------------------
function chatKeyOf(m) {
  if (m.chatType === 'group') return `g:${m.targetId}`;
  const other = m.senderId === state.session.user.id ? m.targetId : m.senderId;
  return `u:${other}`;
}

function parseKey(key) {
  const [kind, id] = key.split(':');
  return { chatType: kind === 'g' ? 'group' : 'direct', targetId: Number(id) };
}

function chatName(key) {
  const { chatType, targetId } = parseKey(key);
  if (chatType === 'group') {
    const g = state.groups.find((x) => x.id === targetId);
    return g ? `${g.name} (${g.members.length})` : 'Group';
  }
  const u = state.users.find((x) => x.id === targetId);
  return u ? u.username : 'User';
}

// ---------------------------------------------------------------------
// Drawing (grouped into one redraw per animation frame, so receiving 200
// missed messages at once after reconnecting does not freeze the phone)
// ---------------------------------------------------------------------
let redrawQueued = false;
function redraw() {
  if (redrawQueued) return;
  redrawQueued = true;
  requestAnimationFrame(() => {
    redrawQueued = false;
    drawChatList();
    drawConversation();
  });
}

function drawChatList() {
  const lastTime = (key) => {
    const list = state.chats.get(key);
    return list && list.length ? list[list.length - 1].id : 0;
  };
  const items = [
    ...state.groups.map((g) => ({ key: `g:${g.id}`, name: g.name, tag: 'group' })),
    ...state.users.map((u) => ({ key: `u:${u.id}`, name: u.username, tag: u.online ? 'online' : '' })),
  ].map((item) => ({ ...item, unread: unreadCount(item.key) }));
  // Most recent conversation first, then alphabetical.
  items.sort((a, b) => lastTime(b.key) - lastTime(a.key) || a.name.localeCompare(b.name));
  ui.renderChatList(items, state.openKey, openChat);
}

function drawConversation() {
  const key = state.openKey;
  $('composer').hidden = !key;
  if (!key) return ui.renderConversation('Pick a chat', [], [], state.session.user.id, false);
  const { chatType, targetId } = parseKey(key);
  const pending = state.messenger
    .pending()
    .filter((p) => p.chatType === chatType && p.targetId === targetId)
    .map((p) => ({ ...p, senderId: state.session.user.id }));
  ui.renderConversation(chatName(key), state.chats.get(key) || [], pending, state.session.user.id, chatType === 'group');
}

// ---------------------------------------------------------------------
// Unread counts: this device remembers the id of the last message it saw in
// each chat. "Unread" = messages from OTHER people with a higher id. Because
// it is saved in localStorage, a refresh or logging in again does not count
// old messages as unread.
// ---------------------------------------------------------------------
function lastReadKey() {
  return `chat.lastRead.${state.session.user.id}`;
}

function loadLastRead() {
  try {
    return JSON.parse(localStorage.getItem(lastReadKey())) || {};
  } catch {
    return {};
  }
}

/** Marks every message in this chat as read. */
function markRead(key) {
  const list = state.chats.get(key) || [];
  const newest = list.length ? list[list.length - 1].id : 0;
  if (newest > (state.lastRead[key] || 0)) {
    state.lastRead[key] = newest;
    localStorage.setItem(lastReadKey(), JSON.stringify(state.lastRead));
  }
}

function unreadCount(key) {
  const seen = state.lastRead[key] || 0;
  const list = state.chats.get(key) || [];
  return list.filter((m) => m.id > seen && m.senderId !== state.session.user.id).length;
}

function openChat(key) {
  state.openKey = key;
  markRead(key);
  ui.showConversationPane(true);
  redraw();
  $('message-input').focus();
}

// ---------------------------------------------------------------------
// Messages coming in from the Messenger
// ---------------------------------------------------------------------
function onMessage(m) {
  const key = chatKeyOf(m);
  if (!state.chats.has(key)) state.chats.set(key, []);
  const list = state.chats.get(key);
  list.push(m);
  // Keep order by server id (sync can deliver an older message after a newer one).
  if (list.length > 1 && list[list.length - 2].id > m.id) list.sort((a, b) => a.id - b.id);

  if (key === state.openKey) markRead(key); // I am looking at this chat right now
  // A message from a user or group we don't know yet -> refresh the contact list.
  const { chatType, targetId } = parseKey(key);
  const known = chatType === 'group' ? state.groups.some((g) => g.id === targetId) : state.users.some((u) => u.id === targetId);
  if (!known) refreshContacts();
  redraw();
}

async function refreshContacts() {
  try {
    const [{ users }, { groups }] = await Promise.all([
      api.listUsers(state.session.token),
      api.listGroups(state.session.token),
    ]);
    state.users = users.filter((u) => u.id !== state.session.user.id);
    state.groups = groups;
    redraw();
  } catch (err) {
    if (err.status === 401) logout();
  }
}

// ---------------------------------------------------------------------
// Starting the chat after login
// ---------------------------------------------------------------------
function startChat(session) {
  state.session = session;
  state.lastRead = loadLastRead();
  ui.showChat(session.user.username);
  ui.setStatus('offline');

  state.messenger = new Messenger(session, {
    onMessage,
    onPendingChange: redraw,
    onStatus: (status) => {
      ui.setStatus(status);
      if (status === 'online') refreshContacts(); // also refreshes who is online
    },
    onEvent: (name) => {
      if (name === 'users_changed' || name === 'groups_changed') refreshContacts();
    },
    onSendError: (text) => ui.toast(`Not sent: ${text}`),
  });

  // The protocol chosen in the menu is remembered on this device until you log out.
  // Default (and after logging out): Protocol A, WebSocket.
  const protocol = localStorage.getItem(PROTOCOL_KEY) || 'websocket';
  $('protocol-select').value = protocol;
  state.messenger.start(protocol);
  refreshContacts();
  redraw();
}

function logout() {
  api.clearSession();
  localStorage.removeItem(PROTOCOL_KEY); // the next login starts on the default protocol (WebSocket)
  location.reload(); // simplest way to reset everything
}

// ---------------------------------------------------------------------
// Buttons and forms
// ---------------------------------------------------------------------
async function doAuth(action) {
  const username = $('login-username').value.trim();
  const password = $('login-password').value;
  try {
    const session = await (action === 'register' ? api.register(username, password) : api.login(username, password));
    api.saveSession(session);
    startChat(session);
  } catch (err) {
    ui.showLogin(err.message);
  }
}

$('login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  doAuth('login');
});
$('register-btn').addEventListener('click', () => {
  if ($('login-form').reportValidity()) doAuth('register');
});
$('logout-btn').addEventListener('click', logout);
$('back-btn').addEventListener('click', () => {
  state.openKey = null;
  ui.showConversationPane(false);
  redraw();
});

$('protocol-select').addEventListener('change', (e) => {
  localStorage.setItem(PROTOCOL_KEY, e.target.value);
  state.messenger.start(e.target.value); // switch protocol without reloading
  ui.toast(`Switched to ${e.target.selectedOptions[0].textContent}`);
});

function sendCurrent() {
  const input = $('message-input');
  const body = input.value; // sent EXACTLY as typed (no trimming), as long as it is not only spaces
  if (!state.openKey || body.trim() === '') return;
  const { chatType, targetId } = parseKey(state.openKey);
  state.messenger.send(chatType, targetId, body);
  input.value = '';
  input.focus();
}

$('composer').addEventListener('submit', (e) => {
  e.preventDefault();
  sendCurrent();
});
// On a computer, Ctrl+Enter sends. A plain Enter adds a new line (multi-line messages).
$('message-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    sendCurrent();
  }
});

$('new-group-btn').addEventListener('click', () => {
  ui.openGroupDialog(state.users, async (name, ids) => {
    const { group } = await api.createGroup(state.session.token, name, ids);
    await refreshContacts();
    openChat(`g:${group.id}`);
  });
});

// ---------------------------------------------------------------------
// Page opened: are we already logged in?
// ---------------------------------------------------------------------
(async function init() {
  const session = api.loadSession();
  if (!session) return ui.showLogin();
  try {
    await api.me(session.token); // check the saved token is still valid
    startChat(session);
  } catch (err) {
    if (err.status === 401) {
      api.clearSession();
      ui.showLogin();
    } else {
      startChat(session); // server unreachable right now: start anyway, it will reconnect
    }
  }
})();
