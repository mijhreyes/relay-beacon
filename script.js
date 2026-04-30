const canvas = document.querySelector("#board");
const ctx = canvas.getContext("2d");

const els = {
  actionGrid: document.querySelector("#actionGrid"),
  clearQueue: document.querySelector("#clearQueue"),
  difficulty: document.querySelector("#difficulty"),
  energy: document.querySelector("#energy"),
  executeRound: document.querySelector("#executeRound"),
  log: document.querySelector("#log"),
  newMission: document.querySelector("#newMission"),
  phasePill: document.querySelector("#phasePill"),
  playerNames: document.querySelector("#playerNames"),
  queue: document.querySelector("#queue"),
  queueCount: document.querySelector("#queueCount"),
  round: document.querySelector("#round"),
  shareState: document.querySelector("#shareState"),
  signal: document.querySelector("#signal"),
  startMission: document.querySelector("#startMission"),
  timer: document.querySelector("#timer"),
  timerLength: document.querySelector("#timerLength"),
  timerToggle: document.querySelector("#timerToggle"),
  toast: document.querySelector("#toast")
};

const size = 10;
const actionDefs = [
  { id: "move", name: "Move", detail: "Advance one tile", needsDir: true, cost: 1 },
  { id: "scan", name: "Scan", detail: "Reveal nearby tiles", needsDir: false, cost: 1 },
  { id: "shield", name: "Shield", detail: "Ignore next storm hit", needsDir: false, cost: 2 },
  { id: "repair", name: "Repair", detail: "Gain two energy", needsDir: false, cost: 0 },
  { id: "boost", name: "Boost", detail: "Move two tiles", needsDir: true, cost: 2 },
  { id: "relay", name: "Relay", detail: "Build signal power", needsDir: false, cost: 1 }
];

const deltas = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 }
};

let game = {};
let selectedAction = "move";
let timerId = null;

function rng(seed) {
  let value = seed % 2147483647;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function makeMission() {
  const names = els.playerNames.value
    .split(/\n|,/)
    .map((name) => name.trim())
    .filter(Boolean);
  const difficulty = els.difficulty.value;
  const seed = Date.now() % 1000000;
  const random = rng(seed);
  const stormCount = difficulty === "hard" ? 13 : difficulty === "easy" ? 8 : 10;
  const energy = difficulty === "hard" ? 10 : difficulty === "easy" ? 15 : 12;
  const storms = uniquePoints(stormCount, random, [{ x: 0, y: 9 }, { x: 9, y: 0 }]);
  const caches = uniquePoints(6, random, storms.concat([{ x: 0, y: 9 }, { x: 9, y: 0 }]));

  game = {
    seed,
    names: names.length ? names : ["Player 1", "Player 2", "Player 3"],
    phase: "Planning",
    round: 1,
    energy,
    signal: 0,
    timer: Number(els.timerLength.value),
    timerMax: Number(els.timerLength.value),
    ship: { x: 0, y: 9 },
    beacon: { x: 9, y: 0 },
    storms,
    caches,
    revealed: new Set(["0,9", "1,9", "0,8", "9,0"]),
    queue: [],
    shield: false,
    over: false,
    log: [
      "Mission started. The beacon is live in the far corner.",
      `Crew order: ${names.join(", ") || "Player 1, Player 2, Player 3"}.`
    ]
  };
  stopTimer();
  render();
}

function uniquePoints(count, random, blocked) {
  const points = [];
  const blockedKeys = new Set(blocked.map(pointKey));
  while (points.length < count) {
    const point = { x: Math.floor(random() * size), y: Math.floor(random() * size) };
    const key = pointKey(point);
    if (!blockedKeys.has(key) && !points.some((p) => pointKey(p) === key)) points.push(point);
  }
  return points;
}

function pointKey(point) {
  return `${point.x},${point.y}`;
}

function inBounds(point) {
  return point.x >= 0 && point.x < size && point.y >= 0 && point.y < size;
}

function renderActions() {
  els.actionGrid.innerHTML = "";
  actionDefs.forEach((action) => {
    const button = document.createElement("button");
    button.className = `action ${selectedAction === action.id ? "selected" : ""}`;
    button.dataset.action = action.id;
    button.innerHTML = `<strong>${action.name}</strong><span>${action.detail}</span>`;
    button.addEventListener("click", () => {
      selectedAction = action.id;
      if (!action.needsDir) queueAction(null);
      renderActions();
    });
    els.actionGrid.append(button);
  });
}

function renderBoard() {
  const cell = canvas.width / size;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#14181b";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const key = `${x},${y}`;
      ctx.fillStyle = game.revealed.has(key) ? "#1f272c" : "#252c32";
      ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
      if (!game.revealed.has(key)) drawUnknown(x, y, cell);
    }
  }

  game.caches.forEach((point) => {
    if (game.revealed.has(pointKey(point))) drawToken(point, cell, "#8bd46d", "◆");
  });
  game.storms.forEach((point) => {
    if (game.revealed.has(pointKey(point))) drawToken(point, cell, "#f06f78", "×");
  });
  drawToken(game.beacon, cell, "#f3c15b", "◎");
  drawShip(cell);
}

function drawUnknown(x, y, cell) {
  ctx.fillStyle = "#66717a";
  ctx.font = `${cell * 0.32}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", x * cell + cell / 2, y * cell + cell / 2);
}

function drawToken(point, cell, color, glyph) {
  const cx = point.x * cell + cell / 2;
  const cy = point.y * cell + cell / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, cell * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0c0e10";
  ctx.font = `900 ${cell * 0.34}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, cx, cy + 1);
}

function drawShip(cell) {
  const cx = game.ship.x * cell + cell / 2;
  const cy = game.ship.y * cell + cell / 2;
  ctx.fillStyle = "#53d5c6";
  ctx.beginPath();
  ctx.moveTo(cx, cy - cell * 0.3);
  ctx.lineTo(cx + cell * 0.3, cy + cell * 0.24);
  ctx.lineTo(cx, cy + cell * 0.12);
  ctx.lineTo(cx - cell * 0.3, cy + cell * 0.24);
  ctx.closePath();
  ctx.fill();
}

function renderQueue() {
  els.queue.innerHTML = "";
  if (!game.queue.length) {
    const empty = document.createElement("div");
    empty.className = "queued";
    empty.innerHTML = "<span>Queue actions during planning</span><span>0</span>";
    els.queue.append(empty);
  }
  game.queue.forEach((item, index) => {
    const action = actionDefs.find((def) => def.id === item.id);
    const row = document.createElement("div");
    row.className = "queued";
    row.innerHTML = `<strong>${index + 1}. ${action.name}${item.dir ? ` ${item.dir}` : ""}</strong><span>${action.cost} energy</span>`;
    els.queue.append(row);
  });
  els.queueCount.textContent = `${game.queue.length} / 3`;
}

function renderLog() {
  els.log.innerHTML = "";
  game.log.slice(-8).reverse().forEach((entry) => {
    const p = document.createElement("p");
    p.textContent = entry;
    els.log.append(p);
  });
}

function render() {
  renderActions();
  renderBoard();
  renderQueue();
  renderLog();
  els.round.textContent = game.round;
  els.energy.textContent = game.energy;
  els.signal.textContent = `${game.signal}%`;
  els.timer.textContent = game.timer;
  els.phasePill.textContent = game.phase;
  els.executeRound.disabled = game.over || !game.queue.length;
  els.clearQueue.disabled = game.over || !game.queue.length;
  els.timerToggle.disabled = game.over;
}

function queueAction(dir) {
  if (game.over || game.queue.length >= 3) return;
  const action = actionDefs.find((def) => def.id === selectedAction);
  if (action.needsDir && !dir) {
    toast("Pick a direction for that action.");
    return;
  }
  if (!action.needsDir && dir) {
    toast("Select Move or Boost before using arrows.");
    return;
  }
  game.queue.push({ id: action.id, dir: action.needsDir ? dir : null });
  game.log.push(`${currentLead()} queued ${action.name}${dir ? ` ${dir}` : ""}.`);
  render();
}

function currentLead() {
  return game.names[(game.round - 1) % game.names.length] || "Crew";
}

function executeRound() {
  if (game.over || !game.queue.length) return;
  stopTimer();
  game.phase = "Executing";
  game.log.push(`Round ${game.round}: ${currentLead()} called the sequence.`);
  game.queue.forEach(resolveAction);
  driftStorms();
  revealAround(game.ship, 1);
  checkTile();
  if (!game.over) {
    game.round += 1;
    game.phase = "Planning";
    game.timer = game.timerMax;
    game.queue = [];
    game.log.push(`Planning opens. ${currentLead()} has final say this round.`);
  }
  render();
}

function resolveAction(item) {
  const action = actionDefs.find((def) => def.id === item.id);
  if (game.energy < action.cost) {
    game.log.push(`${action.name} skipped. Not enough energy.`);
    return;
  }
  game.energy -= action.cost;
  if (item.id === "move") moveShip(item.dir, 1);
  if (item.id === "boost") moveShip(item.dir, 2);
  if (item.id === "scan") {
    revealAround(game.ship, 2);
    game.log.push("Scan revealed the nearby sector.");
  }
  if (item.id === "shield") {
    game.shield = true;
    game.log.push("Shield armed for the next storm impact.");
  }
  if (item.id === "repair") {
    game.energy = Math.min(game.energy + 2, 18);
    game.log.push("Repair restored two energy.");
  }
  if (item.id === "relay") {
    game.signal = Math.min(game.signal + 18, 100);
    game.log.push("Relay pulse strengthened the signal.");
  }
}

function moveShip(dir, steps) {
  for (let i = 0; i < steps; i += 1) {
    const delta = deltas[dir];
    const next = { x: game.ship.x + delta.x, y: game.ship.y + delta.y };
    if (!inBounds(next)) {
      game.log.push("The ship hit the map edge and held position.");
      return;
    }
    game.ship = next;
    game.revealed.add(pointKey(next));
    checkTile();
    if (game.over) return;
  }
  game.log.push(`Ship moved ${dir}${steps > 1 ? " at boost speed" : ""}.`);
}

function checkTile() {
  const shipKey = pointKey(game.ship);
  const cacheIndex = game.caches.findIndex((point) => pointKey(point) === shipKey);
  if (cacheIndex >= 0) {
    game.caches.splice(cacheIndex, 1);
    game.energy = Math.min(game.energy + 4, 18);
    game.signal = Math.min(game.signal + 10, 100);
    game.log.push("Supply cache recovered: energy and signal improved.");
  }
  const stormHit = game.storms.some((point) => pointKey(point) === shipKey);
  if (stormHit) {
    if (game.shield) {
      game.shield = false;
      game.log.push("Shield absorbed a storm impact.");
    } else {
      game.energy -= 3;
      game.signal = Math.max(game.signal - 8, 0);
      game.log.push("Storm impact cost three energy.");
    }
  }
  if (shipKey === pointKey(game.beacon) && game.signal >= 60) endGame(true);
  if (game.energy <= 0) endGame(false);
}

function driftStorms() {
  const random = rng(game.seed + game.round * 97);
  game.storms = game.storms.map((point) => {
    if (random() > 0.42) return point;
    const dirs = Object.values(deltas);
    const delta = dirs[Math.floor(random() * dirs.length)];
    const next = { x: point.x + delta.x, y: point.y + delta.y };
    return inBounds(next) && pointKey(next) !== pointKey(game.beacon) ? next : point;
  });
  game.log.push("Storm cells shifted after execution.");
}

function revealAround(center, radius) {
  for (let y = center.y - radius; y <= center.y + radius; y += 1) {
    for (let x = center.x - radius; x <= center.x + radius; x += 1) {
      if (inBounds({ x, y })) game.revealed.add(`${x},${y}`);
    }
  }
}

function endGame(won) {
  game.over = true;
  game.phase = won ? "Complete" : "Lost";
  stopTimer();
  game.log.push(
    won
      ? `Beacon relayed. Mission complete in ${game.round} rounds.`
      : "Energy collapsed. The crew lost the relay."
  );
}

function toggleTimer() {
  if (timerId) {
    stopTimer();
    return;
  }
  game.phase = "Planning";
  els.timerToggle.textContent = "Pause planning timer";
  timerId = window.setInterval(() => {
    game.timer -= 1;
    if (game.timer <= 0) {
      stopTimer();
      game.log.push("Timer ended. Execute the queue or make one final call.");
    }
    render();
  }, 1000);
  render();
}

function stopTimer() {
  if (timerId) window.clearInterval(timerId);
  timerId = null;
  els.timerToggle.textContent = "Start planning timer";
}

async function shareState() {
  const recap = [
    `Relay Beacon recap`,
    `Round ${game.round} | Energy ${game.energy} | Signal ${game.signal}% | Phase ${game.phase}`,
    `Lead: ${currentLead()}`,
    `Ship: (${game.ship.x + 1}, ${game.ship.y + 1})`,
    `Queue: ${game.queue.map((item) => `${item.id}${item.dir ? ` ${item.dir}` : ""}`).join(", ") || "empty"}`,
    `Latest: ${game.log.slice(-3).join(" ")}`
  ].join("\n");
  try {
    await navigator.clipboard.writeText(recap);
    toast("Recap copied for team chat.");
  } catch {
    toast("Recap ready in the mission log.");
  }
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.setTimeout(() => els.toast.classList.remove("show"), 1800);
}

els.startMission.addEventListener("click", makeMission);
els.newMission.addEventListener("click", makeMission);
els.executeRound.addEventListener("click", executeRound);
els.clearQueue.addEventListener("click", () => {
  game.queue = [];
  game.log.push("Action queue cleared.");
  render();
});
els.timerToggle.addEventListener("click", toggleTimer);
els.shareState.addEventListener("click", shareState);

document.querySelectorAll("[data-dir]").forEach((button) => {
  button.addEventListener("click", () => queueAction(button.dataset.dir));
});

window.addEventListener("keydown", (event) => {
  const keyMap = { ArrowUp: "N", ArrowRight: "E", ArrowDown: "S", ArrowLeft: "W" };
  if (keyMap[event.key]) queueAction(keyMap[event.key]);
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) executeRound();
});

makeMission();
