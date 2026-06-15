const API_BASE = '/api/index.php';
const AUTH_PANEL_STORAGE_KEY = 'authPanelCollapsed';

const state = {
    currentUser: null,
    messages: [],
    page: 1,
    totalPages: 1,
    total: 0,
    status: 'all',
    sort: 'created_desc',
    loading: false
};

function isAdmin() {
    return state.currentUser && state.currentUser.role === 'admin';
}

async function loadMessages() {
    state.loading = true;
    renderLoading();
    renderPagination();

    const params = new URLSearchParams({
        action: 'list',
        page: String(state.page),
        sort: state.sort
    });

    if (isAdmin()) {
        params.set('status', state.status);
    }

    const res = await fetch(`${API_BASE}?${params.toString()}`);
    const payload = await res.json();

    if (!res.ok) {
        state.loading = false;
        renderLoading();
        throw new Error(payload.error || 'Не удалось загрузить сообщения');
    }

    state.messages = payload.items || [];
    state.page = payload.page || 1;
    state.totalPages = payload.totalPages || 1;
    state.total = payload.total || 0;
    state.loading = false;

    renderListSummary();
    renderMessages();
    renderPagination();
    renderLoading();
}

function renderMessages() {
    const list = document.getElementById('list');
    const emptyState = document.getElementById('emptyState');

    emptyState.classList.toggle('hidden', state.messages.length > 0 || state.loading);
    list.classList.toggle('hidden', state.messages.length === 0);

    list.innerHTML = state.messages.map(message => `
        <li class="message-card message-card--${escapeHtml(message.status)}">
            <div class="message-card-header">
                <span class="status-badge status-badge--${escapeHtml(message.status)}">${statusLabel(message.status)}</span>
                <small>${new Date(message.created_at).toLocaleString()}</small>
            </div>
            <p class="message-text">${escapeHtml(message.text)}</p>
            <div class="message-meta">
                <small>Автор: ${escapeHtml(message.created_by_username || 'Гость')}</small>
            </div>
            ${renderAdminControls(message)}
        </li>
    `).join('');

    if (isAdmin()) {
        bindStatusButtons();
        bindDeleteButtons();
    }
}

function renderAdminControls(message) {
    if (!isAdmin()) {
        return '';
    }

    const statuses = ['pending', 'approved', 'rejected'];
    const statusButtons = statuses.map(status => {
        const activeClass = message.status === status ? 'is-active' : '';
        return `<button type="button" class="status-btn status-btn--${status} ${activeClass}" data-message-id="${message.id}" data-status="${status}">${statusLabel(status)}</button>`;
    }).join('');

    return `
        <div class="message-actions">
            <div class="status-controls">${statusButtons}</div>
            <button type="button" class="delete-btn" data-message-id="${message.id}">Удалить</button>
        </div>
    `;
}

function renderPagination() {
    document.getElementById('pagination').classList.toggle('hidden', state.totalPages <= 1);
    document.getElementById('pageInfo').textContent = `Страница ${state.page} из ${state.totalPages}`;
    document.getElementById('prevPageBtn').disabled = state.page <= 1 || state.loading;
    document.getElementById('nextPageBtn').disabled = state.page >= state.totalPages || state.loading;
}

function renderListSummary() {
    const summary = document.getElementById('listSummary');
    const prefix = isAdmin() ? 'Всего' : 'Одобренных';
    summary.textContent = `${prefix}: ${state.total}`;
}

function renderLoading() {
    document.querySelector('.list-wrapper').classList.toggle('is-loading', state.loading);
}

function renderAuthState() {
    const authForm = document.getElementById('authForm');
    const authUser = document.getElementById('authUser');
    const logoutBtn = document.getElementById('logoutBtn');
    const statusFilterWrap = document.getElementById('statusFilterWrap');
    const listTools = document.getElementById('listTools');
    const msgInput = document.getElementById('msgInput');
    const sendBtn = document.getElementById('sendBtn');

    if (state.currentUser) {
        authForm.classList.add('hidden');
        authUser.classList.remove('hidden');
        logoutBtn.classList.remove('hidden');
        authUser.textContent = `Вы вошли как: ${state.currentUser.username} (${state.currentUser.role})`;
        msgInput.disabled = false;
        sendBtn.disabled = false;
        msgInput.placeholder = 'Ваше сообщение';
    } else {
        authForm.classList.remove('hidden');
        authUser.classList.add('hidden');
        logoutBtn.classList.add('hidden');
        authUser.textContent = '';
        msgInput.disabled = true;
        sendBtn.disabled = true;
        msgInput.placeholder = 'Войдите, чтобы написать сообщение';
    }

    const admin = isAdmin();
    statusFilterWrap.classList.toggle('hidden', !admin);
    listTools.classList.toggle('is-admin', admin);
    renderListSummary();
}

function bindStatusButtons() {
    document.querySelectorAll('.status-btn').forEach(button => {
        button.onclick = async () => {
            const messageId = Number(button.dataset.messageId);
            const status = button.dataset.status;

            try {
                clearAuthError();
                await setMessageStatus(messageId, status);
                await loadMessages();
            } catch (err) {
                showAuthError(err.message);
            }
        };
    });
}

function bindDeleteButtons() {
    document.querySelectorAll('.delete-btn').forEach(button => {
        button.onclick = async () => {
            const messageId = Number(button.dataset.messageId);

            if (!confirm('Удалить сообщение?')) {
                return;
            }

            try {
                clearAuthError();
                await deleteMessage(messageId);
                if (state.messages.length === 1 && state.page > 1) {
                    state.page -= 1;
                }
                await loadMessages();
            } catch (err) {
                showAuthError(err.message);
            }
        };
    });
}

async function sendMessage(text) {
    if (!text.trim()) return;

    if (!state.currentUser) {
        showAuthError('Сначала выполните вход');
        return;
    }

    const res = await fetch(`${API_BASE}?action=add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() })
    });
    const payload = await res.json();

    if (!res.ok) {
        showAuthError(payload.error || 'Не удалось отправить сообщение');
        return;
    }

    document.getElementById('msgInput').value = '';
    state.page = 1;

    if (isAdmin()) {
        state.status = 'all';
        document.getElementById('statusFilter').value = state.status;
        showMessageNotice('Сообщение добавлено');
    } else {
        showMessageNotice('Сообщение отправлено на модерацию. Оно появится в ленте после одобрения администратором.');
    }

    await loadMessages();
}

async function login(username, password) {
    const res = await fetch(`${API_BASE}?action=login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });

    const payload = await res.json();
    if (!res.ok) {
        throw new Error(payload.error || 'Не удалось войти');
    }

    return payload.user;
}

async function setMessageStatus(id, status) {
    const res = await fetch(`${API_BASE}?action=set_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status })
    });

    const payload = await res.json();
    if (!res.ok) {
        throw new Error(payload.error || 'Не удалось изменить статус');
    }
}

async function deleteMessage(id) {
    const res = await fetch(`${API_BASE}?action=delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
    });

    const payload = await res.json();
    if (!res.ok) {
        throw new Error(payload.error || 'Не удалось удалить сообщение');
    }
}

async function loadCurrentUser() {
    const res = await fetch(`${API_BASE}?action=me`);
    if (!res.ok) {
        state.currentUser = null;
        return;
    }

    const payload = await res.json();
    state.currentUser = payload.user;
}

async function logout() {
    await fetch(`${API_BASE}?action=logout`, { method: 'POST' });
    state.currentUser = null;
    state.status = 'all';
    state.page = 1;
    document.getElementById('statusFilter').value = state.status;
    renderAuthState();
    await loadMessages();
}

async function onLogin() {
    const username = document.getElementById('usernameInput').value.trim();
    const password = document.getElementById('passwordInput').value;

    try {
        clearAuthError();
        state.currentUser = await login(username, password);
        state.page = 1;
        state.status = 'all';
        document.getElementById('statusFilter').value = state.status;
        renderAuthState();
        document.getElementById('passwordInput').value = '';
        await loadMessages();
    } catch (err) {
        showAuthError(err.message);
    }
}

function applyAuthPanelState(collapsed) {
    const panel = document.getElementById('authPanel');
    const body = document.getElementById('authPanelBody');
    const button = document.getElementById('authToggleBtn');

    panel.classList.toggle('is-collapsed', collapsed);
    body.classList.toggle('hidden', collapsed);
    button.textContent = collapsed ? 'Развернуть' : 'Свернуть';
    button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

function restoreAuthPanelState() {
    applyAuthPanelState(localStorage.getItem(AUTH_PANEL_STORAGE_KEY) === 'true');
}

function toggleAuthPanel() {
    const collapsed = !document.getElementById('authPanel').classList.contains('is-collapsed');
    localStorage.setItem(AUTH_PANEL_STORAGE_KEY, String(collapsed));
    applyAuthPanelState(collapsed);
}

function showAuthError(message) {
    const errorBox = document.getElementById('authError');
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
}

function clearAuthError() {
    const errorBox = document.getElementById('authError');
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
}

function showMessageNotice(message) {
    const notice = document.getElementById('messageNotice');
    notice.textContent = message;
    notice.classList.remove('hidden');
}

function clearMessageNotice() {
    const notice = document.getElementById('messageNotice');
    notice.textContent = '';
    notice.classList.add('hidden');
}

function statusLabel(status) {
    const labels = {
        pending: 'Ожидает',
        approved: 'Одобрено',
        rejected: 'Отклонено'
    };

    return labels[status] || status;
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, function(match) {
        if (match === '&') return '&amp;';
        if (match === '<') return '&lt;';
        if (match === '>') return '&gt;';
        if (match === '"') return '&quot;';
        return match;
    });
}

document.getElementById('sendBtn').onclick = () => sendMessage(document.getElementById('msgInput').value);
document.getElementById('msgInput').onkeypress = e => { if (e.key === 'Enter') sendMessage(e.target.value); };
document.getElementById('loginBtn').onclick = onLogin;
document.getElementById('logoutBtn').onclick = logout;
document.getElementById('authToggleBtn').onclick = toggleAuthPanel;
document.getElementById('passwordInput').onkeypress = e => { if (e.key === 'Enter') onLogin(); };

document.getElementById('statusFilter').onchange = e => {
    clearMessageNotice();
    state.status = e.target.value;
    state.page = 1;
    loadMessages().catch(err => showAuthError(err.message));
};

document.getElementById('sortSelect').onchange = e => {
    clearMessageNotice();
    state.sort = e.target.value;
    state.page = 1;
    loadMessages().catch(err => showAuthError(err.message));
};

document.getElementById('prevPageBtn').onclick = () => {
    if (state.page > 1) {
        clearMessageNotice();
        state.page -= 1;
        loadMessages().catch(err => showAuthError(err.message));
    }
};

document.getElementById('nextPageBtn').onclick = () => {
    if (state.page < state.totalPages) {
        clearMessageNotice();
        state.page += 1;
        loadMessages().catch(err => showAuthError(err.message));
    }
};

restoreAuthPanelState();
renderPagination();
loadCurrentUser()
    .then(() => {
        renderAuthState();
        return loadMessages();
    })
    .catch(err => showAuthError(err.message));
