const loginForm = document.getElementById('login-form');
const pageLogin = document.getElementById('page-login');
const landingPage = document.getElementById('landing-page');
const pageDashboard = document.getElementById('page-dashboard');
const serverList = document.getElementById('server-list');
const createServerForm = document.getElementById('create-server-form');
const btnOpenEditor = document.getElementById('btn-open-editor');
const btnLogout = document.getElementById('btn-logout');
const profileNameDisplay = document.getElementById('profile-name-display');
const profileIdDisplay = document.getElementById('profile-id-display');
const updateUsernameForm = document.getElementById('update-username-form');
const newUsernameInput = document.getElementById('new-username');

const storageKey = 'nodezero_user';
const favoritesKey = 'nodezero_favorites';

function getUser() {
  return JSON.parse(localStorage.getItem(storageKey) || 'null');
}

function setUser(user) {
  localStorage.setItem(storageKey, JSON.stringify(user));
}

function getFavorites() {
  return JSON.parse(localStorage.getItem(favoritesKey) || '[]');
}

function setFavorites(favorites) {
  localStorage.setItem(favoritesKey, JSON.stringify(favorites));
}

function toggleFavorite(serverId) {
  const favorites = getFavorites();
  const index = favorites.indexOf(serverId);
  if (index === -1) {
    favorites.push(serverId);
  } else {
    favorites.splice(index, 1);
  }
  setFavorites(favorites);
  loadServers();
}

function isFavorite(serverId) {
  return getFavorites().includes(serverId);
}

function showDashboard() {
  if (landingPage) landingPage.classList.add('hidden');
  pageLogin.classList.add('hidden');
  pageDashboard.classList.remove('hidden');
  loadServers();
  renderUserProfile();
}

function showLogin() {
  if (landingPage) landingPage.classList.remove('hidden');
  pageDashboard.classList.add('hidden');
  pageLogin.classList.remove('hidden');
}

async function login(name, password) {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, password }),
  });
  if (!res.ok) {
    const data = await res.json();
    alert(data.error || 'Falha no login');
    throw new Error('Login failed');
  }
  return res.json();
}

async function loadServers(filter = 'all') {
  try {
    const res = await fetch('/api/servers');
    const data = await res.json();
    const favorites = getFavorites();

    let serversToShow = data.servers;
    if (filter === 'favorites') {
      serversToShow = data.servers.filter(server => favorites.includes(server.id));
    }

    serverList.innerHTML = '';
    serversToShow.forEach((server) => {
      const card = document.createElement('div');
      card.className = 'server-card';
      const isFav = isFavorite(server.id);
      card.innerHTML = `
        <div class="server-header">
          <h3>${server.name}</h3>
          <button class="favorite-btn ${isFav ? 'favorited' : ''}" data-server-id="${server.id}">
            ${isFav ? '★' : '☆'}
          </button>
        </div>
        <p>${server.description || 'Servidor público de NodeZero.'}</p>
        <p><strong>Jogadores:</strong> ${server.playerCount}/${server.maxPlayers}</p>
        <button class="btn btn-primary">Entrar</button>
      `;
      card.querySelector('.btn').addEventListener('click', () => {
        const password = server.password ? prompt('Senha do servidor:') : '';
        const user = getUser();
        if (!user) return showLogin();
        localStorage.setItem('nodezero_join_server', JSON.stringify({ serverId: server.id, password }));
        window.location.href = `/game.html?serverId=${server.id}`;
      });
      card.querySelector('.favorite-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(server.id);
      });
      serverList.appendChild(card);
    });
  } catch (error) {
    console.error(error);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = document.getElementById('login-name').value.trim();
  const password = document.getElementById('login-password').value;
  if (!name || !password) return;
  const data = await login(name, password);
  setUser(data.user);
  showDashboard();
});

createServerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const user = getUser();
  if (!user) return showLogin();

  const server = {
    userId: user.id,
    name: document.getElementById('server-name').value.trim(),
    description: document.getElementById('server-description').value.trim(),
    maxPlayers: Number(document.getElementById('server-max').value),
    isPublic: document.getElementById('server-public').value === 'true',
    password: document.getElementById('server-password').value.trim(),
  };

  const res = await fetch('/api/create-server', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(server),
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || 'Falha ao criar servidor');
    return;
  }
  loadServers();
  alert('Servidor criado com sucesso. Use o nome em sua dashboard para entrar.');
});

btnOpenEditor.addEventListener('click', () => {
  window.location.href = '/editor.html';
});

btnLogout.addEventListener('click', () => {
  localStorage.removeItem(storageKey);
  showLogin();
});

updateUsernameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const newName = newUsernameInput.value.trim();
  if (!newName) return;
  const user = getUser();
  if (!user) return showLogin();

  const res = await fetch('/api/update-username', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: user.id, newName }),
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || 'Falha ao atualizar nome.');
    return;
  }

  setUser(data.user);
  renderUserProfile();
  alert('Nome atualizado com sucesso.');
});

function renderUserProfile() {
  const user = getUser();
  if (!user) return;
  profileNameDisplay.textContent = user.name;
  profileIdDisplay.textContent = user.id;
  newUsernameInput.value = '';
}

// Server browser tabs
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    loadServers(btn.dataset.tab);
  });
});

const currentUser = getUser();
if (currentUser) {
  showDashboard();
} else {
  showLogin();
}
