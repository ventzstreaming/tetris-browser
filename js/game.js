/* ==========================================================================
   game.js — core game logic, rendering and input
   MIT License
   ========================================================================== */

"use strict";

(() => {
  // -------------------------------------------------------------------------
  // Constants & helpers
  // -------------------------------------------------------------------------
  const LOCK_DELAY = 500;
  const MAX_LOCK_RESETS = 15;
  const NEXT_COUNT = 5;
  const DAS = 145;
  const ARR = 38;
  const SOFT_DROP_INTERVAL = 40;
  const BEST_KEY = "tetris.best";

  const TIPS = [
    "Sisakan satu kolom untuk batang I. Tetris empat baris memberi skor paling besar.",
    "Gunakan hold untuk menyimpan potongan yang belum cocok dengan tumpukan.",
    "T-spin memberi poin besar. Putar T tepat di celah sempit, lalu kunci.",
    "Back-to-back Tetris memberi bonus 1,5× lipat. Rangkai terus!",
    "Bangun permukaan yang rata. Menumpuk di tengah menyulitkan semua potongan.",
    "Hard drop memberi 2 poin per sel. Pakai untuk mengejar skor.",
    "Level naik setiap 10 baris. Gravitasinya makin cepat — tetap tenang.",
    "Perhatikan 5 potongan berikutnya dan siapkan tempat untuk semuanya.",
  ];

  const $ = (id) => document.getElementById(id);
  const els = {
    board: $("board"),
    hold: $("holdCanvas"),
    next: $("nextCanvas"),
    score: $("score"),
    best: $("best"),
    level: $("level"),
    lines: $("lines"),
    levelBar: $("levelBar"),
    combo: $("comboBadge"),
    b2b: $("b2bBadge"),
    overlay: $("overlay"),
    ovEyebrow: $("ovEyebrow"),
    ovTitle: $("ovTitle"),
    ovText: $("ovText"),
    ovBtn: $("ovBtn"),
    ovHint: $("ovHint"),
    statusText: $("statusText"),
    soundBtn: $("soundBtn"),
    pauseBtn: $("pauseBtn"),
    restartBtn: $("restartBtn"),
    touch: $("touchControls"),
    tip: $("tipText"),
  };

  const bctx = els.board.getContext("2d");
  const format = (n) => n.toLocaleString("id-ID");

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (err) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      /* private mode / storage disabled — game still works */
    }
  }

  function pop(el) {
    if (typeof el.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.1)" }, { transform: "scale(1)" }],
      { duration: 220, easing: "ease-out" }
    );
  }

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  const storedBest = Number.parseInt(readStorage(BEST_KEY, "0"), 10);

  const game = {
    board: createBoard(),
    current: null,
    queue: [],
    bag: [],
    holdType: null,
    canHold: true,
    status: "ready",
    score: 0,
    lines: 0,
    level: 1,
    best: Number.isFinite(storedBest) ? storedBest : 0,
    combo: -1,
    b2b: false,
    dropTimer: 0,
    lockTimer: 0,
    lockResets: 0,
    lastRotation: false,
    lastKick: 0,
    particles: [],
    texts: [],
    flashes: [],
    shake: 0,
  };

  const input = {
    dir: 0,
    dasTimer: 0,
    arrTimer: 0,
    down: false,
    downTimer: 0,
  };

  // -------------------------------------------------------------------------
  // Board & pieces
  // -------------------------------------------------------------------------
  function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function collides(type, rot, px, py) {
    for (const [cx, cy] of PIECES[type].states[rot]) {
      const x = px + cx;
      const y = py + cy;
      if (x < 0 || x >= COLS || y >= ROWS) return true;
      if (y >= 0 && game.board[y][x]) return true;
    }
    return false;
  }

  function isGrounded() {
    const c = game.current;
    return c ? collides(c.type, c.rot, c.x, c.y + 1) : false;
  }

  function occupied(x, y) {
    if (x < 0 || x >= COLS || y >= ROWS) return true;
    if (y < 0) return false;
    return !!game.board[y][x];
  }

  function refillQueue() {
    while (game.queue.length < NEXT_COUNT + 1) {
      if (!game.bag.length) {
        game.bag = Object.keys(PIECES);
        for (let i = game.bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [game.bag[i], game.bag[j]] = [game.bag[j], game.bag[i]];
        }
      }
      game.queue.push(game.bag.pop());
    }
  }

  function spawn(type) {
    const piece = {
      type,
      rot: 0,
      x: SPAWN_X[type],
      y: 0,
    };
    game.current = piece;
    game.dropTimer = 0;
    game.lockTimer = 0;
    game.lockResets = 0;
    game.lastRotation = false;
    game.lastKick = 0;

    if (collides(type, 0, piece.x, piece.y)) {
      gameOver();
      return false;
    }
    return true;
  }

  function takeNext() {
    refillQueue();
    const type = game.queue.shift();
    refillQueue();
    game.canHold = true;
    spawn(type);
    drawNext();
  }

  // -------------------------------------------------------------------------
  // Movement
  // -------------------------------------------------------------------------
  function resetLockIfGrounded() {
    if (isGrounded() && game.lockResets < MAX_LOCK_RESETS) {
      game.lockTimer = 0;
      game.lockResets += 1;
    }
  }

  function move(dx, silent) {
    const c = game.current;
    if (!c || game.status !== "playing") return false;
    if (collides(c.type, c.rot, c.x + dx, c.y)) return false;
    c.x += dx;
    game.lastRotation = false;
    resetLockIfGrounded();
    if (!silent) Sound.move();
    return true;
  }

  function rotate(dir) {
    const c = game.current;
    if (!c || game.status !== "playing") return false;

    const to = (c.rot + dir + 4) % 4;
    const kicks = c.type === "O"
      ? [[0, 0]]
      : (c.type === "I" ? KICKS_I : KICKS_JLSTZ)[`${c.rot}>${to}`] || [[0, 0]];

    for (let i = 0; i < kicks.length; i++) {
      const nx = c.x + kicks[i][0];
      const ny = c.y - kicks[i][1]; // SRS tables use y-up
      if (!collides(c.type, to, nx, ny)) {
        c.rot = to;
        c.x = nx;
        c.y = ny;
        game.lastRotation = true;
        game.lastKick = i;
        game.dropTimer = 0;
        resetLockIfGrounded();
        Sound.rotate();
        return true;
      }
    }
    return false;
  }

  function softDrop() {
    const c = game.current;
    if (!c || game.status !== "playing") return false;
    if (collides(c.type, c.rot, c.x, c.y + 1)) return false;
    c.y += 1;
    game.score += 1;
    game.dropTimer = 0;
    game.lastRotation = false;
    game.lockTimer = 0;
    updateHud();
    return true;
  }

  function hardDrop() {
    const c = game.current;
    if (!c || game.status !== "playing") return;
    let distance = 0;
    while (!collides(c.type, c.rot, c.x, c.y + 1)) {
      c.y += 1;
      distance += 1;
    }
    game.score += distance * 2;
    game.lastRotation = false;
    Sound.hardDrop();
    game.shake = Math.max(game.shake, Math.min(9, 2.5 + distance * 0.35));
    updateHud();
    lockPiece();
  }

  function doHold() {
    if (game.status !== "playing" || !game.current || !game.canHold) return;
    const currentType = game.current.type;

    if (game.holdType) {
      const swap = game.holdType;
      game.holdType = currentType;
      game.current = null;
      spawn(swap);
    } else {
      game.holdType = currentType;
      game.current = null;
      takeNext();
    }

    game.canHold = false;
    game.dropTimer = 0;
    game.lockTimer = 0;
    game.lastRotation = false;
    Sound.hold();
    drawHold();
    updateHud();
  }

  // -------------------------------------------------------------------------
  // Locking & scoring
  // -------------------------------------------------------------------------
  function detectTSpin(piece) {
    if (piece.type !== "T" || !game.lastRotation) return null;

    let corners = 0;
    for (const [cx, cy] of T_CORNERS) {
      if (occupied(piece.x + cx, piece.y + cy)) corners += 1;
    }
    if (corners < 3) return null;

    let front = 0;
    for (const [cx, cy] of T_FRONT_CORNERS[piece.rot]) {
      if (occupied(piece.x + cx, piece.y + cy)) front += 1;
    }
    return front === 2 || game.lastKick === 4 ? "full" : "mini";
  }

  function lockPiece() {
    const piece = game.current;
    if (!piece) return;

    const tSpin = detectTSpin(piece);

    for (const [cx, cy] of PIECES[piece.type].states[piece.rot]) {
      const x = piece.x + cx;
      const y = piece.y + cy;
      if (y >= 0 && y < ROWS) game.board[y][x] = piece.type;
    }

    const fullRows = [];
    for (let y = 0; y < ROWS; y++) {
      if (game.board[y].every(Boolean)) fullRows.push(y);
    }

    if (fullRows.length) {
      const snapshot = game.board.map((row) => row.slice());
      for (const y of fullRows) {
        for (let x = 0; x < COLS; x++) {
          const type = snapshot[y][x];
          if (type && Math.random() < 0.6) spawnParticle(x, y, COLORS[type]);
        }
        game.board.splice(y, 1);
        game.board.unshift(Array(COLS).fill(null));
        game.flashes.push({ row: y, life: 280, maxLife: 280 });
      }
    }

    const result = applyScore(fullRows.length, tSpin);

    if (fullRows.length) {
      Sound.clear(fullRows.length);
      game.shake = Math.max(game.shake, 3 + fullRows.length * 2.2);
      if (result.label) addText(result.label, fullRows[0] + 0.5, result.perfect ? "#ffd93d" : "#ffffff", 0.95);
      if (result.combo > 0) addText(`COMBO ×${result.combo}`, fullRows[0] + 2.4, "#ffd93d", 0.7);
    } else {
      Sound.lock();
      if (tSpin) addText(result.label, piece.y + 0.5, "#b06bff", 0.8);
    }

    game.current = null;
    game.canHold = true;
    game.lastRotation = false;
    game.lastKick = 0;
    game.lockTimer = 0;
    game.lockResets = 0;

    drawHold();
    updateHud();

    if (game.status === "playing") takeNext();
  }

  function applyScore(n, tSpin) {
    const lvl = game.level;
    let base = 0;
    let label = "";

    if (tSpin === "full") {
      base = LINE_SCORES.tspin[n] || 0;
      label = ["T-SPIN", "T-SPIN SINGLE", "T-SPIN DOUBLE", "T-SPIN TRIPLE"][n] || "T-SPIN";
    } else if (tSpin === "mini") {
      base = LINE_SCORES.tspinMini[n] || 0;
      label = ["T-SPIN MINI", "T-SPIN MINI SINGLE", "T-SPIN MINI DOUBLE"][n] || "T-SPIN MINI";
    } else if (n > 0) {
      base = LINE_SCORES.normal[n] || 0;
      label = ["", "SINGLE", "DOUBLE", "TRIPLE", "TETRIS"][n] || "";
    }

    const difficult = n === 4 || (!!tSpin && n > 0);
    const wasB2B = game.b2b;
    let points = base * lvl;

    if (difficult && wasB2B) {
      points = Math.floor(points * 1.5);
      label = `B2B ${label}`.trim();
    }

    if (n > 0) {
      game.combo += 1;
      if (game.combo > 0) points += 50 * game.combo * lvl;
      game.b2b = difficult;
    } else if (game.combo >= 0) {
      game.combo = -1;
    }

    const perfect = n > 0 && game.board.every((row) => row.every((cell) => !cell));
    if (perfect) {
      points += ((n === 4 && wasB2B) ? 3200 : PERFECT_CLEAR_SCORES[n]) * lvl;
      label = "PERFECT CLEAR";
      addText("PERFECT CLEAR", 5.5, "#ffd93d", 1);
    }

    game.score += points;
    game.lines += n;

    const nextLevel = Math.min(20, Math.floor(game.lines / 10) + 1);
    if (nextLevel > game.level) {
      game.level = nextLevel;
      Sound.levelUp();
      addText(`LEVEL ${nextLevel}`, 8.5, "#22d3ee", 1.15);
    }

    updateHud({ pop: n > 0 });
    return { points, label, combo: game.combo, perfect };
  }

  // -------------------------------------------------------------------------
  // Effects
  // -------------------------------------------------------------------------
  function spawnParticle(x, y, color) {
    const life = 420 + Math.random() * 380;
    game.particles.push({
      x: x + Math.random(),
      y: y + Math.random(),
      vx: (Math.random() - 0.5) * 3.2,
      vy: -1.4 - Math.random() * 2.6,
      size: 0.16 + Math.random() * 0.24,
      color,
      life,
      maxLife: life,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 6,
    });
  }

  function addText(text, y, color, scale) {
    game.texts.push({
      text,
      x: COLS / 2,
      y,
      color,
      scale: scale || 1,
      life: 1150,
      maxLife: 1150,
    });
  }

  function updateEffects(dt) {
    const t = dt / 1000;

    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        game.particles.splice(i, 1);
        continue;
      }
      p.vy += 22 * t;
      p.x += p.vx * t;
      p.y += p.vy * t;
      p.rot += p.spin * t;
    }

    for (let i = game.texts.length - 1; i >= 0; i--) {
      const item = game.texts[i];
      item.life -= dt;
      if (item.life <= 0) game.texts.splice(i, 1);
    }

    for (let i = game.flashes.length - 1; i >= 0; i--) {
      const flash = game.flashes[i];
      flash.life -= dt;
      if (flash.life <= 0) game.flashes.splice(i, 1);
    }

    if (game.shake > 0) {
      game.shake = Math.max(0, game.shake - dt * 0.028);
    }
  }

  // -------------------------------------------------------------------------
  // HUD, overlay & game flow
  // -------------------------------------------------------------------------
  function updateHud(options = {}) {
    els.score.textContent = format(game.score);
    els.best.textContent = format(Math.max(game.best, game.score));
    els.level.textContent = String(game.level);
    els.lines.textContent = String(game.lines);

    const progress = game.level >= 20 ? 100 : (game.lines % 10) * 10;
    els.levelBar.style.width = `${progress}%`;

    if (game.combo > 0) {
      els.combo.textContent = `Combo ×${game.combo}`;
      els.combo.classList.add("on");
    } else {
      els.combo.textContent = "Combo";
      els.combo.classList.remove("on");
    }
    els.b2b.classList.toggle("on", game.b2b);

    if (options.pop) pop(els.score);
  }

  function setStatus(text, state) {
    els.statusText.textContent = text;
    document.body.dataset.status = state;
  }

  function setOverlayContent({ eyebrow, title, text, button, hint, record }) {
    els.ovEyebrow.textContent = eyebrow;
    els.ovTitle.textContent = title;
    els.ovText.innerHTML = text;
    els.ovBtn.textContent = button;
    els.ovHint.textContent = hint;
    els.overlay.classList.toggle("new-record", !!record);
  }

  function showOverlay(kind, isRecord) {
    if (kind === "ready") {
      setOverlayContent({
        eyebrow: "Open source edition",
        title: "TETRIS",
        text: "Susun baris dan bertahan selama mungkin. Semakin tinggi level, semakin cepat jatuhnya.",
        button: "Mulai Bermain",
        hint: "Enter / tap untuk mulai",
      });
    } else if (kind === "paused") {
      setOverlayContent({
        eyebrow: "Permainan dijeda",
        title: "JEDA",
        text: "Santai dulu. Tekan P atau tombol di bawah untuk melanjutkan.",
        button: "Lanjutkan",
        hint: "P / Esc untuk lanjut",
      });
    } else if (kind === "over") {
      setOverlayContent({
        eyebrow: isRecord ? "Rekor baru!" : "Game over",
        title: "SELESAI",
        text: `Skor <strong>${format(game.score)}</strong> &middot; ${game.lines} baris &middot; level ${game.level}`,
        button: "Main Lagi",
        hint: "Enter / R untuk mengulang",
        record: isRecord,
      });
    }
    els.overlay.dataset.kind = kind;
    els.overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    els.overlay.classList.add("hidden");
  }

  function startGame() {
    game.board = createBoard();
    game.current = null;
    game.queue = [];
    game.bag = [];
    game.holdType = null;
    game.canHold = true;
    game.status = "playing";
    game.score = 0;
    game.lines = 0;
    game.level = 1;
    game.combo = -1;
    game.b2b = false;
    game.dropTimer = 0;
    game.lockTimer = 0;
    game.lockResets = 0;
    game.lastRotation = false;
    game.lastKick = 0;
    game.particles.length = 0;
    game.texts.length = 0;
    game.flashes.length = 0;
    game.shake = 0;

    input.dir = 0;
    input.down = false;

    refillQueue();
    takeNext();
    game.canHold = true;

    hideOverlay();
    setStatus("Bermain", "playing");
    updateHud();
    drawHold();
    drawNext();
    els.pauseBtn.disabled = false;
    els.tip.textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
    els.ovBtn.blur();
    Sound.start();
    lastTime = performance.now();
  }

  function togglePause(force) {
    if (force === true && game.status !== "playing") return;

    if (game.status === "playing") {
      game.status = "paused";
      input.dir = 0;
      input.down = false;
      showOverlay("paused");
      setStatus("Dijeda", "paused");
    } else if (game.status === "paused") {
      game.status = "playing";
      hideOverlay();
      setStatus("Bermain", "playing");
      lastTime = performance.now();
    }
  }

  function gameOver() {
    const record = game.score > game.best;
    game.status = "over";
    game.current = null;
    game.canHold = false;
    input.dir = 0;
    input.down = false;

    if (record) {
      game.best = game.score;
      writeStorage(BEST_KEY, String(game.best));
    }

    updateHud();
    drawHold();
    Sound.gameOver();
    showOverlay("over", record);
    setStatus("Game over", "over");
    els.pauseBtn.disabled = true;
  }

  function toggleSound() {
    const enabled = Sound.toggle();
    document.body.classList.toggle("sound-off", !enabled);
    els.soundBtn.setAttribute("aria-label", enabled ? "Matikan suara" : "Nyalakan suara");
  }

  // -------------------------------------------------------------------------
  // Canvas rendering
  // -------------------------------------------------------------------------
  const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
  const tileCache = new Map();
  const view = { w: 300, h: 600, cw: 30, ch: 30 };
  let boardGradient = null;

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function shade(hex, amount) {
    const n = Number.parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const f = (v) => Math.round(amount > 0 ? v + (255 - v) * amount : v + v * amount);
    return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
  }

  /** Pre-render one glossy block per colour, then reuse it as a sprite. */
  function getTile(color) {
    let tile = tileCache.get(color);
    if (tile) return tile;

    const size = 96;
    tile = document.createElement("canvas");
    tile.width = size;
    tile.height = size;
    const g = tile.getContext("2d");
    const pad = 4;
    const inner = size - pad * 2;
    const radius = size * 0.17;

    const grad = g.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, shade(color, 0.34));
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, shade(color, -0.32));
    g.fillStyle = grad;
    roundRect(g, pad, pad, inner, inner, radius);
    g.fill();

    const gloss = g.createLinearGradient(0, pad, 0, size * 0.6);
    gloss.addColorStop(0, "rgba(255,255,255,0.38)");
    gloss.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gloss;
    roundRect(g, pad + 3, pad + 3, inner - 6, inner * 0.44, radius * 0.75);
    g.fill();

    g.strokeStyle = "rgba(255,255,255,0.3)";
    g.lineWidth = 2;
    roundRect(g, pad + 1, pad + 1, inner - 2, inner - 2, radius - 1);
    g.stroke();

    tileCache.set(color, tile);
    return tile;
  }

  function resizeBoard() {
    const rect = els.board.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = Math.max(1, rect.width);
    view.h = Math.max(1, rect.height);
    view.cw = view.w / COLS;
    view.ch = view.h / ROWS;

    els.board.width = Math.round(view.w * dpr);
    els.board.height = Math.round(view.h * dpr);
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    boardGradient = bctx.createLinearGradient(0, 0, 0, view.h);
    boardGradient.addColorStop(0, "#0b1324");
    boardGradient.addColorStop(0.55, "#080e1b");
    boardGradient.addColorStop(1, "#050912");
  }

  function drawTile(type, x, y, cw, ch, glow) {
    const tile = getTile(COLORS[type]);
    bctx.save();
    if (glow) {
      bctx.shadowColor = COLORS[type];
      bctx.shadowBlur = cw * 0.55;
    }
    bctx.drawImage(tile, x * cw, y * ch, cw, ch);
    bctx.restore();
  }

  function drawGhost(piece, ghostY, cw, ch) {
    const color = COLORS[piece.type];
    const pad = Math.max(1.5, cw * 0.08);
    bctx.save();
    bctx.strokeStyle = color;
    bctx.globalAlpha = 0.55;
    bctx.lineWidth = Math.max(1.2, cw * 0.055);
    bctx.setLineDash([cw * 0.16, cw * 0.13]);
    for (const [cx, cy] of PIECES[piece.type].states[piece.rot]) {
      roundRect(
        bctx,
        (piece.x + cx) * cw + pad,
        (ghostY + cy) * ch + pad,
        cw - pad * 2,
        ch - pad * 2,
        Math.max(2, cw * 0.14)
      );
      bctx.stroke();
    }
    bctx.restore();
  }

  function drawBackground(w, h) {
    bctx.fillStyle = boardGradient || "#070c17";
    bctx.fillRect(0, 0, w, h);

    const glow = bctx.createRadialGradient(w / 2, h * 0.32, 0, w / 2, h * 0.32, h * 0.72);
    glow.addColorStop(0, "rgba(34, 211, 238, 0.06)");
    glow.addColorStop(1, "rgba(34, 211, 238, 0)");
    bctx.fillStyle = glow;
    bctx.fillRect(0, 0, w, h);

    bctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
    bctx.lineWidth = 1;
    bctx.beginPath();
    for (let x = 1; x < COLS; x++) {
      const px = Math.round(x * view.cw) + 0.5;
      bctx.moveTo(px, 0);
      bctx.lineTo(px, h);
    }
    for (let y = 1; y < ROWS; y++) {
      const py = Math.round(y * view.ch) + 0.5;
      bctx.moveTo(0, py);
      bctx.lineTo(w, py);
    }
    bctx.stroke();

    let highest = ROWS;
    for (let y = 0; y < ROWS; y++) {
      if (game.board[y].some(Boolean)) {
        highest = y;
        break;
      }
    }
    if (highest < 6) {
      const alpha = ((6 - highest) / 6) * 0.18;
      const danger = bctx.createLinearGradient(0, 0, 0, h * 0.34);
      danger.addColorStop(0, `rgba(255, 92, 122, ${alpha.toFixed(3)})`);
      danger.addColorStop(1, "rgba(255, 92, 122, 0)");
      bctx.fillStyle = danger;
      bctx.fillRect(0, 0, w, h * 0.34);
    }
  }

  function drawParticles(cw, ch) {
    for (const p of game.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      const size = Math.max(1, p.size * cw);
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.translate(p.x * cw, p.y * ch);
      bctx.rotate(p.rot);
      bctx.fillStyle = p.color;
      bctx.fillRect(-size / 2, -size / 2, size, size);
      bctx.restore();
    }
  }

  function drawFloatingTexts(cw, ch) {
    bctx.textAlign = "center";
    bctx.textBaseline = "middle";
    for (const item of game.texts) {
      const progress = item.life / item.maxLife;
      const alpha = Math.min(1, progress * 2);
      const rise = (1 - progress) * ch * 1.4;
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.font = `800 ${Math.max(9, ch * 0.6 * item.scale)}px ${UI_FONT}`;
      bctx.fillStyle = item.color;
      bctx.shadowColor = item.color;
      bctx.shadowBlur = ch * 0.5;
      bctx.fillText(item.text, item.x * cw, item.y * ch - rise);
      bctx.restore();
    }
  }

  function render() {
    const { w, h, cw, ch } = view;
    bctx.clearRect(0, 0, w, h);
    drawBackground(w, h);

    bctx.save();
    if (game.shake > 0.05) {
      bctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    }

    for (let y = 0; y < ROWS; y++) {
      const row = game.board[y];
      for (let x = 0; x < COLS; x++) {
        if (row[x]) drawTile(row[x], x, y, cw, ch, false);
      }
    }

    const piece = game.current;
    if (piece && game.status !== "over") {
      let ghostY = piece.y;
      while (!collides(piece.type, piece.rot, piece.x, ghostY + 1)) ghostY += 1;
      if (ghostY > piece.y) drawGhost(piece, ghostY, cw, ch);
      for (const [cx, cy] of PIECES[piece.type].states[piece.rot]) {
        drawTile(piece.type, piece.x + cx, piece.y + cy, cw, ch, true);
      }
    }

    for (const flash of game.flashes) {
      const alpha = flash.life / flash.maxLife;
      bctx.fillStyle = `rgba(255,255,255,${(alpha * 0.8).toFixed(3)})`;
      bctx.fillRect(0, flash.row * ch, w, ch);
    }

    drawParticles(cw, ch);
    drawFloatingTexts(cw, ch);
    bctx.restore();
  }

  // -------------------------------------------------------------------------
  // Mini canvases (hold + next)
  // -------------------------------------------------------------------------
  function fitMini(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawPieceInBox(ctx, type, x, y, w, h) {
    const cells = PIECES[type].states[0];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [cx, cy] of cells) {
      minX = Math.min(minX, cx);
      maxX = Math.max(maxX, cx);
      minY = Math.min(minY, cy);
      maxY = Math.max(maxY, cy);
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const cell = Math.min(w / (bw + 0.9), h / (bh + 0.9));
    const ox = x + (w - bw * cell) / 2 - minX * cell;
    const oy = y + (h - bh * cell) / 2 - minY * cell;
    const tile = getTile(COLORS[type]);
    for (const [cx, cy] of cells) {
      ctx.drawImage(tile, ox + cx * cell, oy + cy * cell, cell, cell);
    }
  }

  function drawHold() {
    const { ctx, w, h } = fitMini(els.hold);
    ctx.clearRect(0, 0, w, h);
    if (!game.holdType) {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      roundRect(ctx, w * 0.3, h * 0.28, w * 0.4, h * 0.44, 6);
      ctx.stroke();
      return;
    }
    ctx.globalAlpha = game.canHold ? 1 : 0.3;
    drawPieceInBox(ctx, game.holdType, 0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  function drawNext() {
    const { ctx, w, h } = fitMini(els.next);
    ctx.clearRect(0, 0, w, h);
    const vertical = h > w * 1.2;
    const count = vertical ? NEXT_COUNT : Math.min(3, NEXT_COUNT);
    const total = Math.min(count, game.queue.length);
    if (!total) return;

    for (let i = 0; i < total; i++) {
      if (vertical) {
        const slot = h / NEXT_COUNT;
        if (i > 0) {
          ctx.fillStyle = "rgba(148, 163, 184, 0.08)";
          ctx.fillRect(w * 0.16, i * slot, w * 0.68, 1);
        }
        drawPieceInBox(ctx, game.queue[i], 0, i * slot, w, slot);
      } else {
        const slot = w / count;
        if (i > 0) {
          ctx.fillStyle = "rgba(148, 163, 184, 0.08)";
          ctx.fillRect(i * slot, h * 0.16, 1, h * 0.68);
        }
        drawPieceInBox(ctx, game.queue[i], i * slot, 0, slot, h);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Update loop
  // -------------------------------------------------------------------------
  function gravityMs(level) {
    return Math.max(35, 900 * Math.pow(0.855, level - 1));
  }

  function updateDAS(dt) {
    if (input.dir !== 0) {
      input.dasTimer += dt;
      if (input.dasTimer >= DAS) {
        input.arrTimer += dt;
        while (input.arrTimer >= ARR) {
          input.arrTimer -= ARR;
          if (!move(input.dir, true)) break;
        }
      }
    }

    if (input.down) {
      input.downTimer += dt;
      while (input.downTimer >= SOFT_DROP_INTERVAL) {
        input.downTimer -= SOFT_DROP_INTERVAL;
        if (!softDrop()) break;
      }
    }
  }

  function update(dt) {
    if (!game.current) return;

    if (isGrounded()) {
      game.dropTimer = 0;
      game.lockTimer += dt;
      if (game.lockTimer >= LOCK_DELAY) lockPiece();
      return;
    }

    game.lockTimer = 0;
    game.dropTimer += dt;
    const gravity = gravityMs(game.level);
    while (game.dropTimer >= gravity && game.current && !isGrounded()) {
      game.dropTimer -= gravity;
      game.current.y += 1;
      game.lastRotation = false;
    }
  }

  let lastTime = performance.now();

  function loop(now) {
    const dt = Math.min(50, now - lastTime);
    lastTime = now;

    if (game.status === "playing") {
      updateDAS(dt);
      update(dt);
    }
    if (game.status !== "paused") updateEffects(dt);
    render();
    requestAnimationFrame(loop);
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  function startMove(dir) {
    if (game.status !== "playing") return;
    input.dir = dir;
    input.dasTimer = 0;
    input.arrTimer = 0;
    move(dir);
  }

  function stopMove(dir) {
    if (input.dir === dir) input.dir = 0;
  }

  function startSoftDrop() {
    if (game.status !== "playing") return;
    input.down = true;
    input.downTimer = 0;
    softDrop();
  }

  function stopSoftDrop() {
    input.down = false;
    input.downTimer = 0;
  }

  const GAME_KEYS = new Set([
    "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp",
    "Space", "KeyX", "KeyZ", "KeyC", "KeyP", "KeyR", "KeyM",
    "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "Escape", "Enter",
  ]);

  window.addEventListener("keydown", (event) => {
    const code = event.code;
    if (GAME_KEYS.has(code)) event.preventDefault();
    if (event.metaKey || event.altKey) return;
    if ((event.ctrlKey) && code !== "ControlLeft" && code !== "ControlRight") return;

    if (code === "KeyM") {
      toggleSound();
      return;
    }

    if (game.status !== "playing") {
      if (code === "Enter" || code === "Space") {
        if (game.status === "paused") togglePause();
        else if (game.status === "ready" || game.status === "over") startGame();
      } else if (code === "KeyR") {
        startGame();
      } else if ((code === "KeyP" || code === "Escape") && game.status === "paused") {
        togglePause();
      }
      return;
    }

    if (event.repeat) return;

    switch (code) {
      case "ArrowLeft":
        startMove(-1);
        break;
      case "ArrowRight":
        startMove(1);
        break;
      case "ArrowDown":
        startSoftDrop();
        break;
      case "ArrowUp":
      case "KeyX":
        rotate(1);
        break;
      case "KeyZ":
      case "ControlLeft":
      case "ControlRight":
        rotate(-1);
        break;
      case "Space":
        hardDrop();
        break;
      case "KeyC":
      case "ShiftLeft":
      case "ShiftRight":
        doHold();
        break;
      case "KeyP":
      case "Escape":
        togglePause();
        break;
      case "KeyR":
        startGame();
        break;
      default:
        break;
    }
  });

  window.addEventListener("keyup", (event) => {
    if (event.code === "ArrowLeft") stopMove(-1);
    else if (event.code === "ArrowRight") stopMove(1);
    else if (event.code === "ArrowDown") stopSoftDrop();
  });

  window.addEventListener("blur", () => {
    input.dir = 0;
    input.down = false;
    if (game.status === "playing") togglePause(true);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && game.status === "playing") togglePause(true);
  });

  function bindTouchControls() {
    const buttons = els.touch.querySelectorAll("[data-action]");

    buttons.forEach((button) => {
      const action = button.dataset.action;

      const release = () => {
        button.classList.remove("active");
        if (action === "left") stopMove(-1);
        else if (action === "right") stopMove(1);
        else if (action === "down") stopSoftDrop();
      };

      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        button.classList.add("active");
        try {
          button.setPointerCapture(event.pointerId);
        } catch (err) {
          /* ignore */
        }

        if (action === "left") startMove(-1);
        else if (action === "right") startMove(1);
        else if (action === "down") startSoftDrop();
        else if (action === "rotate") rotate(1);
        else if (action === "drop") hardDrop();
        else if (action === "hold") doHold();
      });

      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("pointerleave", release);
    });

    els.touch.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("pointerup", () => {
      input.dir = 0;
      input.down = false;
      els.touch.querySelectorAll(".active").forEach((button) => button.classList.remove("active"));
    });
  }

  function bindUI() {
    const onClick = (element, handler) => {
      element.addEventListener("click", (event) => {
        handler();
        if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
      });
    };

    onClick(els.ovBtn, () => {
      if (game.status === "paused") togglePause();
      else startGame();
    });
    onClick(els.soundBtn, toggleSound);
    onClick(els.pauseBtn, () => togglePause());
    onClick(els.restartBtn, startGame);

    window.addEventListener("pointerdown", () => Sound.unlock(), { once: true });
    els.board.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  function handleResize() {
    resizeBoard();
    drawHold();
    drawNext();
  }

  function init() {
    document.body.dataset.status = "ready";
    document.body.classList.toggle("sound-off", !Sound.enabled);
    els.soundBtn.setAttribute("aria-label", Sound.enabled ? "Matikan suara" : "Nyalakan suara");
    els.pauseBtn.disabled = true;

    resizeBoard();
    refillQueue();
    drawNext();
    drawHold();
    updateHud();
    showOverlay("ready");
    bindUI();
    bindTouchControls();

    window.addEventListener("resize", handleResize);
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(handleResize);
      observer.observe(els.board);
      observer.observe(els.hold);
      observer.observe(els.next);
    }

    requestAnimationFrame(loop);
  }

  // Development hook: open index.html?debug to inspect or script the game
  // from the browser console. It is disabled during normal play.
  if (new URLSearchParams(window.location.search).has("debug")) {
    window.__TETRIS__ = {
      game,
      startGame,
      lockPiece,
      takeNext,
      spawn,
      updateHud,
      drawHold,
      drawNext,
    };
  }

  init();
})();
