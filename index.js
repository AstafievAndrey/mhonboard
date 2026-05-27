const API_BASE = '/api/index.php';
let currentUser = null;

async function loadMessages() {
    const res = await fetch(`${API_BASE}?action=list`);
    const messages = await res.json();
    const list = document.getElementById('list');
    const isAdmin = currentUser && currentUser.role === 'admin';

    function renderStatus(message) {
        if (!isAdmin) {
            return escapeHtml(message.status);
        }

        const statuses = ['pending', 'approved', 'rejected'];
        return statuses.map(status => {
            const activeClass = message.status === status ? 'is-active' : '';
            return `<button type="button" class="status-btn ${activeClass}" data-message-id="${message.id}" data-status="${status}">${status}</button>`;
        }).join('');
    }

    list.innerHTML = messages.map(m => `
            <li>
                ${escapeHtml(m.text)}
                <br><small>Автор: ${escapeHtml(m.created_by_username || 'Гость')}</small>
                <br><small>Статус: <span class="status-controls">${renderStatus(m)}</span></small>
                <br><small>${new Date(m.created_at).toLocaleString()}</small>
            </li>
        `).join('');

    if (isAdmin) {
        bindStatusButtons();
    }
}

function bindStatusButtons() {
    const buttons = document.querySelectorAll('.status-btn');
    buttons.forEach(button => {
        button.onclick = async () => {
            const messageId = Number(button.dataset.messageId);
            const status = button.dataset.status;
            try {
                await setMessageStatus(messageId, status);
                await loadMessages();
            } catch (err) {
                showAuthError(err.message);
            }
        };
    });
}

async function sendMessage(text) {
    if (!text.trim()) return;
    if (!currentUser) {
        showAuthError('Сначала выполните вход');
        return;
    }
    await fetch(`${API_BASE}?action=add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() })
    });
    document.getElementById('msgInput').value = '';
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
        throw new Error(payload.error || 'login failed');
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
        throw new Error(payload.error || 'status update failed');
    }
}

async function loadCurrentUser() {
    const res = await fetch(`${API_BASE}?action=me`);
    if (!res.ok) {
        currentUser = null;
        return;
    }
    const payload = await res.json();
    currentUser = payload.user;
}

async function logout() {
    await fetch(`${API_BASE}?action=logout`, {
        method: 'POST'
    });
    currentUser = null;
    renderAuthState();
    await loadMessages();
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

function renderAuthState() {
    const authForm = document.getElementById('authForm');
    const authUser = document.getElementById('authUser');
    const logoutBtn = document.getElementById('logoutBtn');

    if (currentUser) {
        authForm.classList.add('hidden');
        authUser.classList.remove('hidden');
        logoutBtn.classList.remove('hidden');
        authUser.textContent = `Вы вошли как: ${currentUser.username} (${currentUser.role})`;
    } else {
        authForm.classList.remove('hidden');
        authUser.classList.add('hidden');
        logoutBtn.classList.add('hidden');
        authUser.textContent = '';
    }
}

function toggleAuthPanel() {
    const panel = document.getElementById('authPanel');
    const body = document.getElementById('authPanelBody');
    const button = document.getElementById('authToggleBtn');
    const collapsed = panel.classList.toggle('is-collapsed');

    body.classList.toggle('hidden', collapsed);
    button.textContent = collapsed ? 'Развернуть' : 'Свернуть';
    button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

async function onLogin() {
    const username = document.getElementById('usernameInput').value.trim();
    const password = document.getElementById('passwordInput').value;

    try {
        clearAuthError();
        currentUser = await login(username, password);
        renderAuthState();
        document.getElementById('passwordInput').value = '';
        await loadMessages();
    } catch (err) {
        showAuthError(err.message);
    }
}

function escapeHtml(str) {
    return str.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

document.getElementById('sendBtn').onclick = () => sendMessage(document.getElementById('msgInput').value);
document.getElementById('msgInput').onkeypress = e => { if (e.key === 'Enter') sendMessage(e.target.value); };
document.getElementById('loginBtn').onclick = onLogin;
document.getElementById('logoutBtn').onclick = logout;
document.getElementById('authToggleBtn').onclick = toggleAuthPanel;
document.getElementById('passwordInput').onkeypress = e => { if (e.key === 'Enter') onLogin(); };
loadCurrentUser().then(renderAuthState);
loadMessages();
setInterval(loadMessages, 5000);
