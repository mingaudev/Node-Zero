const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');
const admin = require('firebase-admin');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

const PORT = process.env.PORT || 3000;
const ADMIN_USERNAME = 'Mingau';
const DEFAULT_MINGAU_PASSWORD = process.env.MINGAU_PASSWORD || null;

function loadFirebase() {
  try {
    const credentials = process.env.FIREBASE_SERVICE_ACCOUNT
      ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
      : require('./serviceAccountKey.json');

    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(credentials),
      });
    }
    return admin.firestore();
  } catch (error) {
    console.warn('Firebase disabled: no credentials found', error.message);
    return null;
  }
}

const db = loadFirebase();

const state = {
  users: {},
  servers: {},
  worlds: {},
  activeRooms: {},
  commands: [],
};

let saveTimeout = null;

async function loadState() {
  if (!db) return;
  try {
    const doc = await db.collection('nodezero').doc('state').get();
    if (doc.exists) {
      const data = doc.data();
      Object.assign(state, data);
      console.log('Loaded persisted NodeZero state from Firebase.');
    }
  } catch (error) {
    console.error('Failed to load state from Firebase:', error);
  }
}

async function saveState() {
  if (!db) return;
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    try {
      await db.collection('nodezero').doc('state').set(state);
      console.log('Saved NodeZero state to Firebase.');
    } catch (error) {
      console.error('Failed to save state to Firebase:', error);
    }
  }, 250);
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(password || '').digest('hex');
}

function sanitize(text) {
  return String(text || '').replace(/[<>]/g, '');
}

function getUserByName(name) {
  return Object.values(state.users).find((user) => user.name.toLowerCase() === String(name || '').toLowerCase());
}

function createDefaultUser(name, password, isAdmin = false) {
  if (getUserByName(name)) return null;
  const userId = uuidv4();
  state.users[userId] = {
    id: userId,
    name,
    password: hashPassword(password),
    avatar: '',
    isAdmin,
    createdAt: Date.now(),
    joinedServers: [],
    settings: { theme: 'dark' },
  };
  return userId;
}

function generateStrongPassword() {
  return crypto.randomBytes(16).toString('base64').replace(/[^A-Za-z0-9]/g, 'A');
}

function ensureMingauAdmin() {
  const mingau = getUserByName(ADMIN_USERNAME);
  const password = DEFAULT_MINGAU_PASSWORD || generateStrongPassword();
  if (mingau) {
    mingau.isAdmin = true;
    mingau.isGhost = true;
    mingau.password = hashPassword(password);
    return mingau.id;
  }
  return createDefaultUser(ADMIN_USERNAME, password, true);
}

async function persistUser(userId) {
  if (!db || !state.users[userId]) return;
  try {
    await db.collection('nodezero').doc(`user_${userId}`).set(state.users[userId]);
  } catch (error) {
    console.error('Failed to persist user', userId, error);
  }
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', async (req, res) => {
  const name = sanitize(req.body.name).trim();
  const password = String(req.body.password || '');
  if (!name || !password) {
    return res.status(400).json({ error: 'Nome e senha são obrigatórios.' });
  }

  let userEntry = getUserByName(name);
  if (!userEntry) {
    const userId = uuidv4();
    const hashed = hashPassword(password);
    userEntry = {
      id: userId,
      name,
      password: hashed,
      avatar: '',
      isAdmin: name === ADMIN_USERNAME,
      createdAt: Date.now(),
      joinedServers: [],
      settings: { theme: 'dark' },
    };
    state.users[userId] = userEntry;
    saveState();
    persistUser(userId);
  } else {
    if (userEntry.password !== hashPassword(password)) {
      return res.status(409).json({ error: 'Nome já está em uso ou senha incorreta.' });
    }
  }

  if (userEntry.name === ADMIN_USERNAME) {
    userEntry.isAdmin = true;
    userEntry.isGhost = true;
    if (DEFAULT_MINGAU_PASSWORD) {
      userEntry.password = hashPassword(DEFAULT_MINGAU_PASSWORD);
    }
    saveState();
    persistUser(userEntry.id);
  }

  res.json({ user: { id: userEntry.id, name: userEntry.name, avatar: userEntry.avatar, isAdmin: userEntry.isAdmin } });
});

app.get('/api/servers', (req, res) => {
  const publicServers = Object.values(state.servers).filter((server) => server.isPublic);
  res.json({ servers: publicServers });
});

app.post('/api/create-server', (req, res) => {
  const { userId, name, description, maxPlayers, isPublic, password } = req.body;
  if (!userId || !name) return res.status(400).json({ error: 'Servidor e nome são obrigatórios.' });

  const serverId = uuidv4();
  const server = {
    id: serverId,
    ownerId: userId,
    name: sanitize(name),
    description: sanitize(description || ''),
    maxPlayers: Number(maxPlayers) || 16,
    isPublic: Boolean(isPublic),
    password: String(password || ''),
    createdAt: Date.now(),
    mapId: 'hub',
    playerCount: 0,
    players: {},
    settings: {
      gameMode: 'sandbox',
      weather: 'sun',
      time: 'day',
      allowSpectate: true,
    },
    maps: ['hub'],
  };
  state.servers[serverId] = server;
  saveState();
  res.json({ server });
});

app.get('/api/world/:worldId', (req, res) => {
  const world = state.worlds[req.params.worldId];
  if (!world) return res.status(404).json({ error: 'Mundo não encontrado.' });
  res.json({ world });
});

app.post('/api/save-world', (req, res) => {
  const { userId, world } = req.body;
  if (!userId || !world || !world.id) return res.status(400).json({ error: 'Dados do mundo inválidos.' });

  state.worlds[world.id] = world;
  saveState();
  res.json({ saved: true, worldId: world.id });
});

function updateActiveName(userId, newName) {
  Object.values(state.servers).forEach((server) => {
    if (server.players && server.players[userId]) {
      server.players[userId].name = newName;
    }
  });
  Object.values(state.activeRooms).forEach((room) => {
    if (room.players && room.players[userId]) {
      room.players[userId].name = newName;
    }
  });
}

app.post('/api/update-username', (req, res) => {
  const { userId, newName } = req.body;
  const cleaned = sanitize(newName).trim();
  if (!userId || !cleaned) return res.status(400).json({ error: 'ID do usuário e novo nome são obrigatórios.' });
  const existing = getUserByName(cleaned);
  if (existing && existing.id !== userId) {
    return res.status(409).json({ error: 'Nome já está em uso.' });
  }
  const user = state.users[userId];
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

  user.name = cleaned;
  updateActiveName(userId, cleaned);
  saveState();
  persistUser(userId);
  res.json({ user: { id: user.id, name: user.name, avatar: user.avatar, isAdmin: user.isAdmin } });
});

app.get('/api/user/:userId', (req, res) => {
  const user = state.users[req.params.userId];
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json({ user: { id: user.id, name: user.name, avatar: user.avatar, isAdmin: user.isAdmin } });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function createPlayerState({ id, name, mapId }) {
  return {
    id,
    name,
    mapId,
    x: 120 + Math.random() * 160,
    y: 120 + Math.random() * 160,
    vx: 0,
    vy: 0,
    speed: 2,
    color: '#e04d50',
    size: 28,
    health: 100,
    alive: true,
    isAlien: false,
    isGhost: false,
    isAdmin: false,
    isImmortal: false,
    frozen: false,
    muted: false,
    banned: false,
    kicked: false,
    inventory: [],
    chat: '',
    lastChatAt: 0,
    isTyping: false,
    isMoving: false,
    role: 'player',
    createdAt: Date.now(),
  };
}

function broadcastRoomState(roomId) {
  const room = state.activeRooms[roomId];
  if (!room) return;
  io.to(roomId).emit('roomState', {
    players: Object.values(room.players),
    npcs: room.npcs || {},
    mapId: room.mapId,
    gamePhase: room.gamePhase,
    time: room.time || 'day',
    weather: room.weather || 'sun',
    gameMode: room.gameMode || 'sandbox',
    spawnPoint: room.spawnPoint,
  });
}

function applyCommand(actor, payload) {
  const { type, targetId, value, message } = payload;
  const room = state.activeRooms[actor.roomId];
  if (!room) return;
  const target = room.players[targetId] || null;
  const showGlobal = (text, color = '#fff') => {
    io.to(actor.roomId).emit('systemMessage', { text, color });
  };

  switch (type) {
    case 'kill':
      if (target && !target.isImmortal) {
        target.alive = false;
        showGlobal(`${target.name} foi eliminado por ${actor.name}.`, '#ff5b5b');
      }
      break;
    case 'revive':
      if (target) {
        target.alive = true;
        target.health = 100;
        showGlobal(`${target.name} foi revivido por ${actor.name}.`, '#7bf37b');
      }
      break;
    case 'makeAlien':
      if (target) {
        target.isAlien = true;
        showGlobal(`${target.name} agora é um alien.`, '#9d6cff');
      }
      break;
    case 'removeAlien':
      if (target) {
        target.isAlien = false;
        showGlobal(`${target.name} não é mais alien.`, '#ffffff');
      }
      break;
    case 'god':
      if (target) {
        target.isImmortal = true;
        showGlobal(`${target.name} entrou em modo deus.`, '#ffd166');
      }
      break;
    case 'ungod':
      if (target) {
        target.isImmortal = false;
        showGlobal(`${target.name} saiu do modo deus.`, '#ffffff');
      }
      break;
    case 'admin':
      if (target) {
        target.isAdmin = true;
        showGlobal(`${target.name} ganhou poderes admin.`, '#82c0ff');
      }
      break;
    case 'unadmin':
      if (target) {
        target.isAdmin = false;
        showGlobal(`${target.name} perdeu poderes admin.`, '#ffffff');
      }
      break;
    case 'teleport':
      if (target && payload.coords) {
        target.x = payload.coords.x;
        target.y = payload.coords.y;
        showGlobal(`${target.name} foi teleportado.`, '#76ff7b');
      }
      break;
    case 'alert':
      if (message) {
        io.to(actor.roomId).emit('screenAlert', { text: message, color: value || '#ffeb3b' });
      }
      break;
    case 'tp':
      if (target && payload.coords) {
        target.x = payload.coords.x;
        target.y = payload.coords.y;
        showGlobal(`${target.name} foi teleportado.`, '#76ff7b');
      }
      break;
    case 'killall':
      Object.values(room.players).forEach((p) => {
        if (!p.isImmortal) p.alive = false;
      });
      showGlobal('Todos os jogadores foram eliminados.', '#ff5b5b');
      break;
    case 'heal':
      if (target) {
        target.health = 100;
        showGlobal(`${target.name} foi curado.`, '#7bf37b');
      }
      break;
    case 'healall':
      Object.values(room.players).forEach((p) => p.health = 100);
      showGlobal('Todos os jogadores foram curados.', '#7bf37b');
      break;
    case 'speed':
      if (target && value) {
        target.speed = Number(value) || 2;
        showGlobal(`${target.name} teve velocidade alterada.`, '#b3e5ff');
      }
      break;
    case 'size':
      if (target && value) {
        target.size = Number(value) || 28;
        showGlobal(`${target.name} teve tamanho alterado.`, '#b3e5ff');
      }
      break;
    case 'freeze':
      if (target) {
        target.frozen = true;
        showGlobal(`${target.name} foi congelado.`, '#b3e5ff');
      }
      break;
    case 'unfreeze':
      if (target) {
        target.frozen = false;
        showGlobal(`${target.name} foi descongelado.`, '#b3e5ff');
      }
      break;
    case 'ban':
      if (target) {
        target.banned = true;
        showGlobal(`${target.name} foi banido.`, '#ff7f7f');
      }
      break;
    case 'kick':
      if (target) {
        target.kicked = true;
        showGlobal(`${target.name} foi expulso.`, '#ff7f7f');
      }
      break;
    case 'mute':
      if (target) {
        target.muted = true;
        showGlobal(`${target.name} foi silenciado.`, '#ff7f7f');
      }
      break;
    case 'unmute':
      if (target) {
        target.muted = false;
        showGlobal(`${target.name} foi dessilenciado.`, '#7bf37b');
      }
      break;
    case 'give':
      if (target && value) {
        if (!target.inventory) target.inventory = [];
        target.inventory.push({ id: uuidv4(), name: value, quantity: Number(payload.quantity) || 1 });
        showGlobal(`${target.name} recebeu ${value}.`, '#ffd166');
      }
      break;
    case 'clear-inv':
      if (target) {
        target.inventory = [];
        showGlobal(`Inventário de ${target.name} foi limpo.`, '#ffffff');
      }
      break;
    case 'spawn':
      if (value && payload.coords) {
        const npc = {
          id: uuidv4(),
          type: value,
          x: payload.coords.x,
          y: payload.coords.y,
          health: 100,
          createdAt: Date.now(),
        };
        if (!room.npcs) room.npcs = {};
        room.npcs[npc.id] = npc;
        showGlobal(`NPC ${value} foi spawnado.`, '#9d6cff');
      }
      break;
    case 'time':
      if (value) {
        room.time = value;
        io.to(actor.roomId).emit('timeChange', { time: value });
        showGlobal(`Horário alterado para ${value}.`, '#ffd166');
      }
      break;
    case 'weather':
      if (value) {
        room.weather = value;
        io.to(actor.roomId).emit('weatherChange', { weather: value });
        showGlobal(`Clima alterado para ${value}.`, '#82c0ff');
      }
      break;
    case 'map':
      if (value) {
        room.mapId = value;
        io.to(actor.roomId).emit('mapChange', { mapId: value });
        showGlobal(`Mapa alterado para ${value}.`, '#76ff7b');
      }
      break;
    case 'setspawn':
      if (payload.coords) {
        room.spawnPoint = { x: payload.coords.x, y: payload.coords.y };
        showGlobal('Ponto de spawn definido.', '#7bf37b');
      }
      break;
    case 'gamemode':
      if (value) {
        room.gameMode = value;
        io.to(actor.roomId).emit('gameModeChange', { mode: value });
        showGlobal(`Modo de jogo alterado para ${value}.`, '#ffd166');
      }
      break;
    default:
      break;
  }

  broadcastRoomState(actor.roomId);
}

function getOrCreateRoom(serverId, server) {
  if (!state.activeRooms[serverId]) {
    state.activeRooms[serverId] = {
      server,
      mapId: server.mapId || 'hub',
      players: {},
      npcs: {},
      gamePhase: 'waiting',
      time: 'day',
      weather: 'sun',
      gameMode: 'sandbox',
      ticks: 0,
      createdAt: Date.now(),
    };
  }
  return state.activeRooms[serverId];
}

io.on('connection', (socket) => {
  socket.on('joinServer', ({ serverId, user, password }) => {
    const server = state.servers[serverId];
    if (!server) return socket.emit('joinError', { error: 'Servidor não encontrado.' });
    if (server.password && server.password !== password) return socket.emit('joinError', { error: 'Senha incorreta do servidor.' });
    if (Object.keys(server.players).length >= server.maxPlayers) return socket.emit('joinError', { error: 'Servidor cheio.' });

    const room = getOrCreateRoom(serverId, server);
    socket.join(serverId);
    socket.serverId = serverId;
    socket.userId = user.id;

    const player = createPlayerState({ id: user.id, name: user.name, mapId: room.mapId });
    if (user.isAdmin || user.name === ADMIN_USERNAME) {
      player.isAdmin = true;
      player.isGhost = true;
      user.isAdmin = true;
    }

    server.players[user.id] = player;
    room.players[user.id] = player;
    server.playerCount = Object.keys(server.players).length;
    state.users[user.id] = { ...state.users[user.id], avatar: user.avatar || '', name: user.name, isAdmin: user.isAdmin };
    saveState();

    socket.emit('joinedServer', { server, player, roomState: { players: Object.values(room.players), mapId: room.mapId } });
    broadcastRoomState(serverId);
  });

  socket.on('playerUpdate', (update) => {
    const serverId = socket.serverId;
    const room = state.activeRooms[serverId];
    if (!room) return;
    const player = room.players[socket.userId];
    if (!player) return;
    if (player.frozen) return;
    Object.assign(player, update);
    player.isMoving = !!(update.vx || update.vy);
    broadcastRoomState(serverId);
  });

  socket.on('chat', ({ text, scope }) => {
    const serverId = socket.serverId;
    const room = state.activeRooms[serverId];
    if (!room) return;
    const player = room.players[socket.userId];
    if (!player) return;
    const now = Date.now();
    if (player.lastChatAt && now - player.lastChatAt < 800) {
      return socket.emit('chatError', { error: 'Spam detectado. Aguarde antes de enviar outra mensagem.' });
    }
    if (player.muted) {
      return socket.emit('chatError', { error: 'Você está silenciado.' });
    }
    player.lastChatAt = now;
    const message = sanitize(text).trim();
    if (!message) return;

    if (message.startsWith('/')) {
      const parts = message.slice(1).split(' ');
      const command = parts.shift().toLowerCase();
      const args = parts;
      if (command === 'me') {
        io.to(serverId).emit('playerChat', { playerId: player.id, text: `* ${player.name} ${args.join(' ')}`, type: 'action', color: '#a0d8f1' });
      } else if (command === 'all') {
        io.to(serverId).emit('playerChat', { playerId: player.id, text: args.join(' '), type: 'global', color: '#ffffff' });
      } else if (command === 'local') {
        io.to(serverId).emit('playerChat', { playerId: player.id, text: args.join(' '), type: 'local', color: '#ceceff' });
      } else if (command === 'help') {
        socket.emit('systemMessage', { text: 'Comandos: /me, /all, /local, /players, /ping, /help', color: '#9eff87' });
      } else if (command === 'players') {
        const names = Object.values(room.players).map((p) => p.name).join(', ');
        socket.emit('systemMessage', { text: `Jogadores: ${names}`, color: '#b3e5ff' });
      } else if (['kill', 'revive', 'god', 'ungod', 'admin', 'unadmin', 'alert', 'tp', 'killall', 'heal', 'healall', 'speed', 'size', 'freeze', 'unfreeze', 'ban', 'kick', 'mute', 'unmute', 'give', 'clear-inv', 'spawn', 'time', 'weather', 'map', 'setspawn', 'gamemode'].includes(command)) {
        if (player.isAdmin || player.isGhost) {
          const targetName = args[0] || '';
          const target = Object.values(room.players).find((p) => p.name.toLowerCase() === targetName.toLowerCase());
          const commandPayload = { type: command, targetId: target?.id, value: args[1], message: args.slice(1).join(' '), coords: { x: Number(args[2]) || 0, y: Number(args[3]) || 0 }, quantity: Number(args[2]) || 1 };
          applyCommand(player, commandPayload);
        } else {
          socket.emit('systemMessage', { text: 'Apenas admins podem usar comandos de poder.', color: '#ff7f7f' });
        }
      }
      return;
    }

    const chatEvent = {
      playerId: player.id,
      text: message,
      type: scope || 'global',
      color: '#ffffff',
    };
    io.to(serverId).emit('playerChat', chatEvent);
  });

  socket.on('devCommand', (payload) => {
    const serverId = socket.serverId;
    const room = state.activeRooms[serverId];
    if (!room) return;
    const player = room.players[socket.userId];
    if (!player || !(player.isAdmin || player.isGhost)) return;
    applyCommand(player, payload);
  });

  socket.on('disconnect', () => {
    const serverId = socket.serverId;
    const userId = socket.userId;
    if (!serverId || !userId) return;
    const room = state.activeRooms[serverId];
    const server = state.servers[serverId];
    if (room && room.players[userId]) {
      delete room.players[userId];
      if (server && server.players[userId]) delete server.players[userId];
      server.playerCount = Object.keys(server.players).length;
      broadcastRoomState(serverId);
      saveState();
    }
  });
});

server.listen(PORT, async () => {
  await loadState();
  const mingauId = ensureMingauAdmin();
  if (mingauId) {
    await persistUser(mingauId);
    saveState();
  }
  console.log(`NodeZero server running on http://localhost:${PORT}`);
});
