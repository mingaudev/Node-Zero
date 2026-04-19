const editorCanvas = document.getElementById('editor-canvas');
const ctx = editorCanvas.getContext('2d');
const spriteUpload = document.getElementById('sprite-upload');
const spriteList = document.getElementById('sprite-list');
const mapList = document.getElementById('map-list');
const btnSaveWorld = document.getElementById('btn-save-world');
const btnTestWorld = document.getElementById('btn-test-world');
const btnPublishWorld = document.getElementById('btn-publish-world');
const btnBackDashboard = document.getElementById('btn-back-dashboard');
const toolButtons = Array.from(document.querySelectorAll('.tool-btn'));
const propName = document.getElementById('prop-name');
const propX = document.getElementById('prop-x');
const propY = document.getElementById('prop-y');
const propW = document.getElementById('prop-w');
const propH = document.getElementById('prop-h');
const propColor = document.getElementById('prop-color');
const propAlpha = document.getElementById('prop-alpha');
const propCollider = document.getElementById('prop-collider');
const propPhysics = document.getElementById('prop-physics');
const btnDeleteObject = document.getElementById('btn-delete-object');
const animationList = document.getElementById('animation-list');
const btnNewSprite = document.getElementById('btn-new-sprite');
const btnAddMap = document.getElementById('btn-add-map');
const btnNewAnimation = document.getElementById('btn-new-animation');
const mapName = document.getElementById('map-name');
const mapWidth = document.getElementById('map-width');
const mapHeight = document.getElementById('map-height');
const mapBackground = document.getElementById('map-background');
const mapGravity = document.getElementById('map-gravity');
const btnUpdateMap = document.getElementById('btn-update-map');

const worldId = `world-${Date.now()}`;
const state = {
  maps: [{ id: 'hub', name: 'Hub central', background: '#0d131d', gravity: 0.6, width: 1280, height: 720 }],
  currentMap: 'hub',
  sprites: [],
  animations: [],
  selected: null,
  tool: 'select',
  clipboard: null,
  showGrid: true,
  snapToGrid: true,
};

function drawGrid() {
  if (!state.showGrid) return;
  const step = 32;
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < editorCanvas.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, editorCanvas.height);
    ctx.stroke();
  }
  for (let y = 0; y < editorCanvas.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(editorCanvas.width, y);
    ctx.stroke();
  }
}

function redrawCanvas() {
  ctx.fillStyle = state.maps.find((map) => map.id === state.currentMap)?.background || '#0b111b';
  ctx.fillRect(0, 0, editorCanvas.width, editorCanvas.height);
  drawGrid();
  state.sprites.forEach((sprite) => {
    ctx.save();
    ctx.globalAlpha = sprite.alpha;
    ctx.fillStyle = sprite.color;
    ctx.translate(sprite.x + sprite.w / 2, sprite.y + sprite.h / 2);
    ctx.rotate((sprite.rotation || 0) * Math.PI / 180);
    ctx.fillRect(-sprite.w / 2, -sprite.h / 2, sprite.w, sprite.h);
    if (sprite.collider !== 'none') {
      ctx.strokeStyle = '#ffb86c';
      ctx.lineWidth = 2;
      ctx.strokeRect(-sprite.w / 2, -sprite.h / 2, sprite.w, sprite.h);
    }
    ctx.restore();
    if (state.selected === sprite.id) {
      ctx.strokeStyle = '#4c8cff';
      ctx.lineWidth = 2;
      ctx.strokeRect(sprite.x - 2, sprite.y - 2, sprite.w + 4, sprite.h + 4);
    }
  });
}

function renderSpriteList() {
  spriteList.innerHTML = '';
  state.sprites.forEach((sprite) => {
    const card = document.createElement('div');
    card.className = 'asset-card';
    card.innerHTML = `<h3>${sprite.name}</h3><p>${sprite.type}</p>`;
    card.addEventListener('click', () => {
      state.selected = sprite.id;
      syncProperties();
      redrawCanvas();
    });
    spriteList.appendChild(card);
  });
}

function renderMapList() {
  mapList.innerHTML = '';
  state.maps.forEach((map) => {
    const card = document.createElement('div');
    card.className = 'asset-card';
    card.innerHTML = `<h3>${map.name}</h3><p>ID: ${map.id}</p><p>${map.width}x${map.height}</p>`;
    card.addEventListener('click', () => {
      state.currentMap = map.id;
      const currentMapData = state.maps.find((m) => m.id === map.id);
      editorCanvas.width = currentMapData.width;
      editorCanvas.height = currentMapData.height;
      syncMapProperties();
      redrawCanvas();
    });
    mapList.appendChild(card);
  });
}

function syncMapProperties() {
  const currentMapData = state.maps.find((map) => map.id === state.currentMap);
  if (!currentMapData) return;
  mapName.value = currentMapData.name;
  mapWidth.value = currentMapData.width;
  mapHeight.value = currentMapData.height;
  mapBackground.value = currentMapData.background;
  mapGravity.value = currentMapData.gravity;
}

function updateSelected(property, value) {
  const selected = state.sprites.find((sprite) => sprite.id === state.selected);
  if (!selected) return;
  selected[property] = value;
  redrawCanvas();
}

function setTool(tool) {
  state.tool = tool;
  toolButtons.forEach((button) => button.classList.toggle('active', button.id === `tool-${tool}`));
}

function addSprite(sprite) {
  state.sprites.push(sprite);
  state.selected = sprite.id;
  renderSpriteList();
  redrawCanvas();
}

function addMap() {
  const mapId = `map-${Date.now()}`;
  state.maps.push({ id: mapId, name: `Mapa ${state.maps.length + 1}`, background: '#0b1220', gravity: 0.55, width: 1280, height: 720 });
  renderMapList();
}

function createNewSprite() {
  addSprite({
    id: `sprite-${Date.now()}`,
    name: `Sprite ${state.sprites.length + 1}`,
    type: 'block',
    x: 120,
    y: 120,
    w: 80,
    h: 80,
    rotation: 0,
    color: '#ff6b6b',
    alpha: 1,
    collider: 'box',
    physics: 'static',
  });
}

spriteUpload.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    addSprite({
      id: `sprite-${Date.now()}`,
      name: file.name,
      type: 'image',
      x: 120,
      y: 120,
      w: 96,
      h: 96,
      rotation: 0,
      color: '#ffffff',
      alpha: 1,
      collider: 'box',
      physics: 'dynamic',
      image: reader.result,
    });
  };
  reader.readAsDataURL(file);
});

btnNewSprite.addEventListener('click', createNewSprite);
btnAddMap.addEventListener('click', addMap);
btnUpdateMap.addEventListener('click', () => {
  const currentMapData = state.maps.find((map) => map.id === state.currentMap);
  if (!currentMapData) return;
  currentMapData.name = mapName.value;
  currentMapData.width = Number(mapWidth.value);
  currentMapData.height = Number(mapHeight.value);
  currentMapData.background = mapBackground.value;
  currentMapData.gravity = Number(mapGravity.value);
  editorCanvas.width = currentMapData.width;
  editorCanvas.height = currentMapData.height;
  renderMapList();
  redrawCanvas();
});

function saveWorld() {
  const user = JSON.parse(localStorage.getItem('nodezero_user') || 'null');
  if (!user) {
    alert('Faça login primeiro.');
    return;
  }
  const world = {
    id: worldId,
    name: `Projeto ${new Date().toLocaleString()}`,
    ownerId: user.id,
    maps: state.maps,
    sprites: state.sprites,
    animations: state.animations,
    createdAt: Date.now(),
  };
  fetch('/api/save-world', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: user.id, world }),
  })
    .then((res) => res.json())
    .then((data) => {
      if (data.saved) alert('Mundo salvo com sucesso.');
    })
    .catch((error) => console.error(error));
}

btnSaveWorld.addEventListener('click', saveWorld);
btnTestWorld.addEventListener('click', () => {
  saveWorld();
  const user = JSON.parse(localStorage.getItem('nodezero_user') || 'null');
  if (!user) return alert('Faça login primeiro.');
  window.open('/game.html', '_blank');
});
btnPublishWorld.addEventListener('click', () => {
  saveWorld();
  alert('Mundo publicado. Use a lista de servidores para começar a jogar.');
});
btnBackDashboard.addEventListener('click', () => {
  window.location.href = '/';
});

toolButtons.forEach((button) => {
  button.addEventListener('click', () => {
    toolButtons.forEach((btn) => btn.classList.remove('active'));
    button.classList.add('active');
    const id = button.id.replace('tool-', '');
    setTool(id);
  });
});

const propertyMap = {
  'prop-name': ['name', String],
  'prop-x': ['x', Number],
  'prop-y': ['y', Number],
  'prop-w': ['w', Number],
  'prop-h': ['h', Number],
  'prop-color': ['color', String],
  'prop-alpha': ['alpha', Number],
  'prop-collider': ['collider', String],
  'prop-physics': ['physics', String],
};
Object.entries(propertyMap).forEach(([id, [prop, parser]]) => {
  document.getElementById(id).addEventListener('input', (event) => {
    updateSelected(prop, parser(event.target.value));
  });
});

btnDeleteObject.addEventListener('click', () => {
  state.sprites = state.sprites.filter((sprite) => sprite.id !== state.selected);
  state.selected = null;
  renderSpriteList();
  redrawCanvas();
});

editorCanvas.addEventListener('mousedown', (event) => {
  const rect = editorCanvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  if (state.tool === 'select') {
    const found = [...state.sprites].reverse().find((sprite) => x >= sprite.x && x <= sprite.x + sprite.w && y >= sprite.y && y <= sprite.y + sprite.h);
    if (found) {
      state.selected = found.id;
      syncProperties();
      redrawCanvas();
    }
  }
});

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.key.toLowerCase() === 'c') {
    const selected = state.sprites.find((sprite) => sprite.id === state.selected);
    if (selected) state.clipboard = { ...selected };
  }
  if (event.ctrlKey && event.key.toLowerCase() === 'v' && state.clipboard) {
    const copy = { ...state.clipboard, id: `sprite-${Date.now()}`, x: state.clipboard.x + 24, y: state.clipboard.y + 24, name: `${state.clipboard.name} copy` };
    state.sprites.push(copy);
    state.selected = copy.id;
    renderSpriteList();
    redrawCanvas();
  }
});

renderSpriteList();
renderMapList();
redrawCanvas();
setTool('select');
