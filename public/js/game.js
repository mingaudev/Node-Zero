const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatLog = document.getElementById('chat-log');
const hudServerName = document.getElementById('hud-server-name');
const hudPlayersCount = document.getElementById('hud-players-count');
const playerStatus = document.getElementById('player-status');
const playerRole = document.getElementById('player-role');
const screenAlert = document.getElementById('screen-alert');
const hudTime = document.getElementById('hud-time');
const hudWeather = document.getElementById('hud-weather');
const inventorySlots = document.getElementById('inventory-slots');
const escMenu = document.getElementById('esc-menu');
const commandButtons = Array.from(document.querySelectorAll('.menu-btn'));
const commandTarget = document.getElementById('command-target');
const commandArg = document.getElementById('command-arg');

const socket = io();
let currentUser = JSON.parse(localStorage.getItem('nodezero_user') || 'null');
let currentServer = null;
let currentPlayer = null;
let roomState = null;
let keys = {};
let lastPing = 0;
let alertTimeout = null;
let inventory = [];
let selectedSlot = 0;
let animations = {};
let currentAnimation = null;
let craftingRecipes = {};
let isCraftingOpen = false;
let gameEvents = [];
let activeTriggers = new Set();
let achievements = [];
let unlockedAchievements = new Set();

function parseQuery(queryString) {
  return Object.fromEntries(new URLSearchParams(queryString));
}

function drawWeatherEffects(weather) {
  const time = Date.now() * 0.001; // Convert to seconds

  switch (weather) {
    case 'rain':
      ctx.fillStyle = 'rgba(100, 150, 255, 0.3)';
      for (let i = 0; i < 100; i++) {
        const x = (i * 37 + time * 200) % (canvas.width + 20) - 10;
        const y = (i * 23 + time * 300) % (canvas.height + 20) - 10;
        ctx.fillRect(x, y, 1, 8);
      }
      break;

    case 'snow':
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      for (let i = 0; i < 50; i++) {
        const x = (i * 47 + time * 50) % (canvas.width + 20) - 10;
        const y = (i * 31 + time * 100) % (canvas.height + 20) - 10;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;

    case 'fog':
      const gradient = ctx.createRadialGradient(
        canvas.width / 2, canvas.height / 2, 0,
        canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) / 2
      );
      gradient.addColorStop(0, 'rgba(200, 200, 220, 0)');
      gradient.addColorStop(1, 'rgba(150, 150, 180, 0.4)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      break;

    case 'storm':
      // Rain + lightning effect
      ctx.fillStyle = 'rgba(100, 150, 255, 0.4)';
      for (let i = 0; i < 150; i++) {
        const x = (i * 29 + time * 400) % (canvas.width + 20) - 10;
        const y = (i * 19 + time * 600) % (canvas.height + 20) - 10;
        ctx.fillRect(x, y, 1, 12);
      }
      // Occasional lightning flash
      if (Math.sin(time * 0.5) > 0.95) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      break;
  }
}

class Animation {
  constructor(frames, frameDuration = 200) {
    this.frames = frames;
    this.frameDuration = frameDuration;
    this.currentFrame = 0;
    this.lastFrameTime = 0;
    this.loop = true;
  }

  update(deltaTime) {
    this.lastFrameTime += deltaTime;
    if (this.lastFrameTime >= this.frameDuration) {
      this.currentFrame = (this.currentFrame + 1) % this.frames.length;
      this.lastFrameTime = 0;
    }
  }

  getCurrentFrame() {
    return this.frames[this.currentFrame];
  }

  reset() {
    this.currentFrame = 0;
    this.lastFrameTime = 0;
  }
}

function createAnimations() {
  // Idle animation - simple breathing effect
  animations.idle = new Animation([
    { scale: 1.0, rotation: 0 },
    { scale: 1.02, rotation: 0.02 },
    { scale: 1.0, rotation: 0 },
    { scale: 0.98, rotation: -0.02 },
  ], 800);

  // Walk animation - bouncing effect
  animations.walk = new Animation([
    { scale: 1.0, offsetY: 0 },
    { scale: 1.05, offsetY: -2 },
    { scale: 1.0, offsetY: 0 },
    { scale: 0.95, offsetY: 2 },
  ], 150);

  // Jump animation
  animations.jump = new Animation([
    { scale: 1.1, offsetY: -5 },
    { scale: 1.2, offsetY: -10 },
    { scale: 1.1, offsetY: -5 },
  ], 100);

  // Attack animation
  animations.attack = new Animation([
    { scale: 1.0, rotation: 0 },
    { scale: 1.1, rotation: 0.1 },
    { scale: 1.2, rotation: 0.2 },
    { scale: 1.1, rotation: 0.1 },
  ], 80);
}

function createCraftingRecipes() {
  craftingRecipes = {
    sword: {
      name: 'Espada',
      icon: '/assets/items/sword.png',
      ingredients: { wood: 2, iron: 1 },
      result: { name: 'sword', quantity: 1 }
    },
    shield: {
      name: 'Escudo',
      icon: '/assets/items/shield.png',
      ingredients: { wood: 3, iron: 2 },
      result: { name: 'shield', quantity: 1 }
    },
    potion: {
      name: 'Poção de Cura',
      icon: '/assets/items/potion.png',
      ingredients: { herb: 2, water: 1 },
      result: { name: 'potion', quantity: 1 }
    },
    bow: {
      name: 'Arco',
      icon: '/assets/items/bow.png',
      ingredients: { wood: 3, string: 1 },
      result: { name: 'bow', quantity: 1 }
    }
  };
}

function canCraft(recipe) {
  const ingredients = craftingRecipes[recipe].ingredients;
  for (const [item, required] of Object.entries(ingredients)) {
    const has = inventory.find(i => i.name === item)?.quantity || 0;
    if (has < required) return false;
  }
  return true;
}

function craftItem(recipe) {
  if (!canCraft(recipe)) return false;

  const ingredients = craftingRecipes[recipe].ingredients;
  const result = craftingRecipes[recipe].result;

  // Remove ingredients
  for (const [item, required] of Object.entries(ingredients)) {
    const index = inventory.findIndex(i => i.name === item);
    if (index !== -1) {
      inventory[index].quantity -= required;
      if (inventory[index].quantity <= 0) {
        inventory.splice(index, 1);
      }
    }
  }

  // Add result
  const existing = inventory.find(i => i.name === result.name);
  if (existing) {
    existing.quantity += result.quantity;
  } else {
    inventory.push({
      name: result.name,
      icon: craftingRecipes[recipe].icon,
      quantity: result.quantity
    });
  }

  socket.emit('inventoryUpdate', { inventory });
  renderHUD();
  return true;
}

function toggleCrafting() {
  const craftingMenu = document.getElementById('crafting-menu');
  if (!craftingMenu) return;

  isCraftingOpen = !isCraftingOpen;
  craftingMenu.classList.toggle('hidden', !isCraftingOpen);

  if (isCraftingOpen) {
    renderCraftingMenu();
  }
}

function renderCraftingMenu() {
  const craftingList = document.getElementById('crafting-list');
  if (!craftingList) return;

  craftingList.innerHTML = '';
  Object.entries(craftingRecipes).forEach(([key, recipe]) => {
    const item = document.createElement('div');
    item.className = 'crafting-item';
    item.innerHTML = `
      <img src="${recipe.icon}" alt="${recipe.name}">
      <div class="crafting-info">
        <div class="crafting-name">${recipe.name}</div>
        <div class="crafting-ingredients">
          ${Object.entries(recipe.ingredients).map(([ing, qty]) => `${ing}: ${qty}`).join(', ')}
        </div>
      </div>
      <button class="craft-btn" data-recipe="${key}" ${canCraft(key) ? '' : 'disabled'}>
        Craft
      </button>
    `;
    craftingList.appendChild(item);
  });

  // Add event listeners
  document.querySelectorAll('.craft-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const recipe = btn.dataset.recipe;
      if (craftItem(recipe)) {
        renderCraftingMenu();
        showAlert(`Criou ${craftingRecipes[recipe].name}!`, '#66ff9d');
        triggerEvent('itemCrafted', { item: recipe });
      }
    });
  });
}

function createGameEvents() {
  gameEvents = [
    {
      id: 'welcome',
      trigger: 'playerJoined',
      condition: () => true,
      action: () => showAlert('Bem-vindo ao NodeZero!', '#66ff9d', 5000)
    },
    {
      id: 'firstKill',
      trigger: 'playerKilled',
      condition: (data) => data.killer === currentPlayer?.id,
      action: () => {
        showAlert('Primeira morte! Ganhou uma recompensa!', '#ffd166');
        // Add reward item
        const reward = { name: 'gold', icon: '/assets/items/gold.png', quantity: 10 };
        const existing = inventory.find(i => i.name === reward.name);
        if (existing) {
          existing.quantity += reward.quantity;
        } else {
          inventory.push(reward);
        }
        socket.emit('inventoryUpdate', { inventory });
      }
    },
    {
      id: 'inventoryFull',
      trigger: 'itemAdded',
      condition: () => inventory.length >= 9,
      action: () => showAlert('Inventário cheio! Descarte alguns itens.', '#ff7f7f')
    },
    {
      id: 'timeBased',
      trigger: 'timeChange',
      condition: (data) => data.time === 'night',
      action: () => showAlert('A noite caiu. Cuidado com os monstros!', '#9d6cff')
    }
  ];
}

function triggerEvent(eventType, data = {}) {
  gameEvents.forEach(event => {
    if (event.trigger === eventType && event.condition(data) && !activeTriggers.has(event.id)) {
      activeTriggers.add(event.id);
      event.action(data);
      // Reset trigger after some time
      setTimeout(() => activeTriggers.delete(event.id), 10000);
    }
  });

  // Handle achievement triggers
  if (eventType === 'itemCrafted') {
    unlockAchievement('craftsman');
  }
}

function checkTriggers() {
  // Check for proximity triggers
  if (roomState?.npcs) {
    Object.values(roomState.npcs).forEach(npc => {
      if (currentPlayer) {
        const distance = Math.sqrt(
          Math.pow(npc.x - currentPlayer.x, 2) + Math.pow(npc.y - currentPlayer.y, 2)
        );
        if (distance < 100) {
          triggerEvent('nearNPC', { npc: npc.type });
        }
      }
    });
  }

  // Check for time-based triggers
  if (roomState?.time) {
    triggerEvent('timeChange', { time: roomState.time });
  }
}

function createAchievements() {
  achievements = [
    {
      id: 'firstBlood',
      name: 'Primeiro Sangue',
      description: 'Mate seu primeiro jogador',
      icon: '🩸',
      unlocked: false
    },
    {
      id: 'packRat',
      name: 'Rato de Porão',
      description: 'Encha seu inventário completamente',
      icon: '📦',
      unlocked: false
    },
    {
      id: 'craftsman',
      name: 'Artesão',
      description: 'Crie seu primeiro item',
      icon: '🔨',
      unlocked: false
    },
    {
      id: 'socialButterfly',
      name: 'Borboleta Social',
      description: 'Envie 10 mensagens no chat',
      icon: '🦋',
      unlocked: false,
      progress: 0,
      maxProgress: 10
    },
    {
      id: 'explorer',
      name: 'Explorador',
      description: 'Visite 5 servidores diferentes',
      icon: '🗺️',
      unlocked: false,
      progress: 0,
      maxProgress: 5
    }
  ];
}

function unlockAchievement(achievementId) {
  if (unlockedAchievements.has(achievementId)) return;

  const achievement = achievements.find(a => a.id === achievementId);
  if (achievement) {
    achievement.unlocked = true;
    unlockedAchievements.add(achievementId);
    showAlert(`🏆 Conquista desbloqueada: ${achievement.name}!`, '#ffd166', 8000);

    // Save to localStorage
    const saved = JSON.parse(localStorage.getItem('nodezero_achievements') || '[]');
    if (!saved.includes(achievementId)) {
      saved.push(achievementId);
      localStorage.setItem('nodezero_achievements', JSON.stringify(saved));
    }
  }
}

function loadAchievements() {
  const saved = JSON.parse(localStorage.getItem('nodezero_achievements') || '[]');
  saved.forEach(id => {
    unlockedAchievements.add(id);
    const achievement = achievements.find(a => a.id === id);
    if (achievement) achievement.unlocked = true;
  });
}

function updateAchievementProgress(achievementId, progress) {
  const achievement = achievements.find(a => a.id === achievementId);
  if (achievement && !achievement.unlocked) {
    achievement.progress = Math.min(progress, achievement.maxProgress);
    if (achievement.progress >= achievement.maxProgress) {
      unlockAchievement(achievementId);
    }
  }
}

function updateAnimation() {
  if (!currentPlayer) return;

  const isMoving = Math.abs(currentPlayer.vx) > 0 || Math.abs(currentPlayer.vy) > 0;
  const newAnimation = isMoving ? 'walk' : 'idle';

  if (currentAnimation !== newAnimation) {
    currentAnimation = newAnimation;
    if (animations[currentAnimation]) {
      animations[currentAnimation].reset();
    }
  }

  if (animations[currentAnimation]) {
    animations[currentAnimation].update(16); // ~60fps
  }
}

function drawWorld() {
  ctx.fillStyle = '#0b1118';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!roomState) return;

  // Draw weather effects
  if (roomState.weather) {
    drawWeatherEffects(roomState.weather);
  }

  // Draw NPCs
  Object.values(roomState.npcs || {}).forEach((npc) => {
    ctx.save();

    // NPC behavior based on type
    let npcColor = '#ff6b6b';
    let npcSize = 24;
    let showDialogue = false;

    switch (npc.type) {
      case 'merchant':
        npcColor = '#4ecdc4';
        if (currentPlayer) {
          const distance = Math.sqrt(
            Math.pow(npc.x - currentPlayer.x, 2) + Math.pow(npc.y - currentPlayer.y, 2)
          );
          showDialogue = distance < 80;
        }
        break;
      case 'guard':
        npcColor = '#45b7d1';
        npcSize = 28;
        break;
      case 'healer':
        npcColor = '#f7dc6f';
        break;
      case 'quest':
        npcColor = '#bb8fce';
        // Pulsing effect for quest NPCs
        const pulse = Math.sin(time * 3) * 0.1 + 0.9;
        ctx.scale(pulse, pulse);
        break;
    }

    ctx.fillStyle = npcColor;
    ctx.beginPath();
    ctx.arc(npc.x, npc.y, npcSize, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fff';
    ctx.font = '12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(npc.type, npc.x, npc.y - npcSize - 6);

    // Show dialogue bubble for nearby NPCs
    if (showDialogue && npc.dialogue) {
      ctx.fillStyle = 'rgba(25,25,30,0.94)';
      ctx.fillRect(npc.x - 80, npc.y - npcSize - 50, 160, 30);
      ctx.fillStyle = '#fff';
      ctx.font = '10px Inter, sans-serif';
      ctx.fillText(npc.dialogue, npc.x, npc.y - npcSize - 30);
    }
  });

  roomState.players.forEach((player) => {
    ctx.save();
    ctx.fillStyle = player.isAlien ? '#9d6cff' : player.color;
    ctx.globalAlpha = player.alive ? 1 : 0.35;

    // Apply animation
    let scale = 1.0;
    let offsetY = 0;
    let rotation = 0;

    if (player.id === currentPlayer?.id && animations[currentAnimation]) {
      const frame = animations[currentAnimation].getCurrentFrame();
      scale = frame.scale || 1.0;
      offsetY = frame.offsetY || 0;
      rotation = frame.rotation || 0;
    }

    ctx.translate(player.x, player.y + offsetY);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(0, 0, player.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fff';
    ctx.font = '14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(player.name, player.x, player.y - player.size - 12 + offsetY);
    if (player.chat) {
      ctx.fillStyle = 'rgba(25,25,30,0.94)';
      ctx.fillRect(player.x - 72, player.y - player.size - 44 + offsetY, 144, 28);
      ctx.fillStyle = '#fff';
      ctx.fillText(player.chat, player.x, player.y - player.size - 23 + offsetY);
    }
  });
}

function renderHUD() {
  if (!currentServer || !roomState) return;
  hudServerName.textContent = `Servidor: ${currentServer.name}`;
  hudPlayersCount.textContent = `Jogadores: ${roomState.players.length}/${currentServer.maxPlayers}`;
  if (currentPlayer) {
    playerStatus.textContent = `Status: ${currentPlayer.alive ? 'vivo' : 'morto'}`;
    playerRole.textContent = `Role: ${currentPlayer.isAlien ? 'alien' : currentPlayer.isAdmin ? 'admin' : 'jogador'}`;
  }
  // Render inventory
  inventorySlots.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const slot = document.createElement('div');
    slot.className = `inventory-slot ${i === selectedSlot ? 'selected' : ''}`;
    const item = inventory[i];
    if (item) {
      slot.innerHTML = `<img src="${item.icon}" alt="${item.name}" title="${item.name}"><span>${item.quantity || 1}</span>`;
    }
    inventorySlots.appendChild(slot);
  }
}

function movePlayer() {
  if (!currentPlayer || !currentPlayer.alive) return;
  const speed = currentPlayer.speed || 2;
  currentPlayer.vx = 0;
  currentPlayer.vy = 0;
  if (keys['w'] || keys['ArrowUp']) currentPlayer.vy = -speed;
  if (keys['s'] || keys['ArrowDown']) currentPlayer.vy = speed;
  if (keys['a'] || keys['ArrowLeft']) currentPlayer.vx = -speed;
  if (keys['d'] || keys['ArrowRight']) currentPlayer.vx = speed;
  currentPlayer.x = Math.max(currentPlayer.size, Math.min(canvas.width - currentPlayer.size, currentPlayer.x + currentPlayer.vx));
  currentPlayer.y = Math.max(currentPlayer.size, Math.min(canvas.height - currentPlayer.size, currentPlayer.y + currentPlayer.vy));
  socket.emit('playerUpdate', { x: currentPlayer.x, y: currentPlayer.y, vx: currentPlayer.vx, vy: currentPlayer.vy });
}

function renderLoop() {
  movePlayer();
  updateAnimation();
  checkTriggers();
  drawWorld();
  renderHUD();
  requestAnimationFrame(renderLoop);
}

function addChatMessage(entry) {
  const div = document.createElement('div');
  div.className = 'chat-message';
  div.textContent = entry;
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function joinServer(serverId, password = '') {
  if (!currentUser) {
    alert('Faça login em / antes de entrar no jogo.');
    return;
  }
  socket.emit('joinServer', { serverId, user: currentUser, password });
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (!message) return;
  socket.emit('chat', { text: message, scope: 'global' });
  chatInput.value = '';

  // Update social butterfly achievement
  updateAchievementProgress('socialButterfly',
    (achievements.find(a => a.id === 'socialButterfly')?.progress || 0) + 1);
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    escMenu.classList.toggle('hidden');
    event.preventDefault();
  }
  if (event.key === 'c' || event.key === 'C') {
    toggleCrafting();
    event.preventDefault();
  }
  // Inventory slot selection
  const num = parseInt(event.key);
  if (num >= 1 && num <= 9) {
    selectedSlot = num - 1;
    renderHUD();
    event.preventDefault();
  }
  keys[event.key] = true;
});
window.addEventListener('keyup', (event) => {
  keys[event.key] = false;
});

commandButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const type = button.dataset.command;
    const targetName = commandTarget.value.trim();
    const arg = commandArg.value.trim();
    if (!currentPlayer || !currentPlayer.isAdmin) {
      return showAlert('Apenas admins podem usar o menu ESC.', '#ff7f7f');
    }
    const targetPlayer = roomState?.players.find((player) => player.name.toLowerCase() === targetName.toLowerCase());
    const payload = {
      type,
      targetId: targetPlayer?.id,
      message: arg,
      coords: { x: Number(arg.split(',')[0]) || 0, y: Number(arg.split(',')[1]) || 0 },
    };
    socket.emit('devCommand', payload);
  });
});

socket.on('joinedServer', ((data) => {
  currentServer = data.server;
  currentPlayer = data.player;
  roomState = data.roomState;
  renderHUD();
  showAlert('Entrou no servidor. Boa sorte!', '#66ff9d');
  triggerEvent('playerJoined');

  // Update explorer achievement
  const visitedServers = JSON.parse(localStorage.getItem('nodezero_visited_servers') || '[]');
  if (!visitedServers.includes(currentServer.id)) {
    visitedServers.push(currentServer.id);
    localStorage.setItem('nodezero_visited_servers', JSON.stringify(visitedServers));
    updateAchievementProgress('explorer', visitedServers.length);
  }
}));

socket.on('roomState', (data) => {
  roomState = data;
  if (currentPlayer) {
    const updated = roomState.players.find((player) => player.id === currentPlayer.id);
    if (updated) currentPlayer = Object.assign(currentPlayer, updated);
  }
  renderHUD();
});

socket.on('playerChat', ((event) => {
  const sender = roomState?.players.find((player) => player.id === event.playerId);
  addChatMessage(`${sender?.name || 'Sistema'}: ${event.text}`);
  if (sender && event.type !== 'global') {
    sender.chat = event.text;
    setTimeout(() => { if (sender) sender.chat = ''; }, 5000);
  }
}));

socket.on('systemMessage', (payload) => {
  addChatMessage(`[sistema] ${payload.text}`);
});

socket.on('timeChange', (data) => {
  showAlert(`Horário alterado para ${data.time}`, '#ffd166');
});

socket.on('weatherChange', (data) => {
  showAlert(`Clima alterado para ${data.weather}`, '#82c0ff');
});

socket.on('mapChange', (data) => {
  showAlert(`Mapa alterado para ${data.mapId}`, '#76ff7b');
});

socket.on('gameModeChange', (data) => {
  showAlert(`Modo de jogo alterado para ${data.mode}`, '#ffd166');
});

socket.on('chatError', ((data) => {
  showAlert(data.error, '#ff7f7f');
}));

socket.on('inventoryUpdate', (data) => {
  inventory = data.inventory || [];
  renderHUD();
  triggerEvent('itemAdded', data);
});

socket.on('playerKilled', (data) => {
  triggerEvent('playerKilled', data);
});

const params = parseQuery(window.location.search);
const persistedJoin = JSON.parse(localStorage.getItem('nodezero_join_server') || 'null');
const serverId = params.serverId || persistedJoin?.serverId;
const password = params.password || persistedJoin?.password || '';
if (serverId) {
  joinServer(serverId, password);
} else {
  showAlert('Servidor não especificado. Abra o jogo a partir do dashboard.');
}

createAnimations();
createCraftingRecipes();
createGameEvents();
createAchievements();
loadAchievements();
renderLoop();
