// =====================================================================
// ui.js - drawing things on the screen.   Owner: Maryam Fouad (network + interface)
//
// Only DISPLAY code lives here; app.js decides WHAT to show.
//
// Safety rule: message text is always put on the page with .textContent,
// never .innerHTML. textContent shows the text exactly as typed (quotes,
// <tags>, backslashes, \n typed as characters, Arabic...) and can never be
// run as code.
// =====================================================================

const $ = (id) => document.getElementById(id);

export function showLogin(errorText = '') {
  $('chat-screen').hidden = true;
  $('login-screen').hidden = false;
  $('login-error').textContent = errorText;
}

export function showChat(username) {
  $('login-screen').hidden = true;
  $('chat-screen').hidden = false;
  $('me-name').textContent = username;
}

export function setStatus(status) {
  $('status-dot').className = `dot ${status}`;
  $('status-dot').title = status === 'online' ? 'Connected' : 'Offline - reconnecting...';
}

/** On a phone: show the conversation (true) or the chat list (false). */
export function showConversationPane(show) {
  document.querySelector('.layout').classList.toggle('show-conversation', show);
}

/**
 * items: [{ key, name, tag, unread }]  (one per person and per group)
 * onPick(key) is called when the user taps a chat.
 */
export function renderChatList(items, openKey, onPick) {
  const list = $('chat-list');
  list.replaceChildren();
  for (const item of items) {
    const li = document.createElement('li');
    if (item.key === openKey) li.classList.add('active');

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = item.name;
    name.dir = 'auto';
    li.append(name);

    if (item.tag) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = item.tag;
      li.append(tag);
    }
    if (item.unread > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = item.unread;
      li.append(badge);
    }
    li.addEventListener('click', () => onPick(item.key));
    list.append(li);
  }
}

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Draws the open conversation.
 * messages: confirmed messages (from the server), oldest first
 * pending:  messages typed here but not confirmed yet (shown faded, "sending...")
 */
export function renderConversation(title, messages, pending, myId, isGroup) {
  $('conversation-title').textContent = title;
  const box = $('messages');
  // Stay scrolled to the bottom if the user was already at the bottom.
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.replaceChildren();

  const add = (m, isPending) => {
    const mine = m.senderId === myId || isPending;
    const li = document.createElement('li');
    li.className = `msg${mine ? ' mine' : ''}${isPending ? ' pending' : ''}`;

    if (isGroup && !mine) {
      const from = document.createElement('div');
      from.className = 'from';
      from.textContent = m.senderName;
      li.append(from);
    }
    const body = document.createElement('div');
    body.className = 'body';
    body.dir = 'auto';            // right-to-left for Arabic, left-to-right for English
    body.textContent = m.body;    // exactly as typed, never interpreted as HTML
    li.append(body);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = isPending ? 'sending...' : formatTime(m.createdAt);
    li.append(meta);
    box.append(li);
  };

  for (const m of messages) add(m, false);
  for (const p of pending) add(p, true);
  if (atBottom || pending.length) box.scrollTop = box.scrollHeight;
}

let toastTimer;
export function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3000);
}

/** Shows the "New group" dialog. onCreate(name, memberIds) must return a Promise. */
export function openGroupDialog(users, onCreate) {
  const dialog = $('group-dialog');
  $('group-name').value = '';
  $('group-error').textContent = '';
  const box = $('group-members');
  box.replaceChildren();
  for (const u of users) {
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = u.id;
    label.append(check, document.createTextNode(u.username));
    box.append(label);
  }

  $('group-cancel-btn').onclick = () => dialog.close();
  $('group-form').onsubmit = async (event) => {
    event.preventDefault();
    const ids = [...box.querySelectorAll('input:checked')].map((c) => Number(c.value));
    try {
      await onCreate($('group-name').value, ids);
      dialog.close();
    } catch (err) {
      $('group-error').textContent = err.message;
    }
  };
  dialog.showModal();
}
