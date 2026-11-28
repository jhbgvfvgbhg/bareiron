'use strict';

/* ------------------------------------------------------------------ *
 * Puzzle with a custom level creator.
 * Board is any rows × cols from 2×2 to 10×10; tiles are numbered
 * 1..rows*cols-1 with one empty slot.
 * ------------------------------------------------------------------ */

const MIN_SIDE = 2; // 1-wide boards cannot hold a gap plus a tile
const MIN_TILE = 12; // px, smaller is unreadable and unclickable
const MAX_TILE = 400;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const state = {
  rows: 4,
  cols: 4,
  board: [], // numbers, 0 = empty slot
  blank: 0, // index of the empty slot
  moves: 0,
  seconds: 0,
  status: 'idle', // idle | playing | paused | won
  timer: null,
  invertArrows: false, // arrow keys drive the gap the other way round
  picture: null, // data URL sliced across the tiles
  wallpaper: null, // data URL for the page background
  showCornerNumbers: false, // little numbers on picture tiles
  tileW: null, // pinned tile width in px, null = fit the window
  tileH: null // pinned tile height in px, null = shadow the width
};

const els = {
  board: document.getElementById('board'),
  pauseOverlay: document.getElementById('pause-overlay'),
  time: document.getElementById('stat-time'),
  moves: document.getElementById('stat-moves'),
  btnNew: document.getElementById('btn-new'),
  btnPause: document.getElementById('btn-pause'),
  btnResume: document.getElementById('btn-resume'),
  btnBuild: document.getElementById('btn-build'),
  btnAgain: document.getElementById('btn-again'),
  inRows: document.getElementById('in-rows'),
  inCols: document.getElementById('in-cols'),
  summary: document.getElementById('level-summary'),
  titleCount: document.getElementById('title-count'),
  hintMax: document.getElementById('hint-max'),
  win: document.getElementById('win'),
  winBody: document.getElementById('win-body'),
  chkReverse: document.getElementById('chk-reverse'),
  inPicture: document.getElementById('in-picture'),
  inWallpaper: document.getElementById('in-wallpaper'),
  btnClearLook: document.getElementById('btn-clear-look'),
  btnCornerNumbers: document.getElementById('btn-corner-numbers'),
  lookStatus: document.getElementById('look-status'),
  inTileW: document.getElementById('in-tile-w'),
  inTileH: document.getElementById('in-tile-h'),
  tileWVal: document.getElementById('tile-w-val'),
  tileHVal: document.getElementById('tile-h-val'),
  btnAutoSize: document.getElementById('btn-auto-size'),
  sizeStatus: document.getElementById('size-status')
};

/* ---------------- grid helpers ---------------- */

const sideTotal = () => state.rows * state.cols;

const inBounds = (row, col) =>
  row >= 0 && col >= 0 && row < state.rows && col < state.cols;

function neighbours(index) {
  const row = Math.floor(index / state.cols);
  const col = index % state.cols;
  const out = [];
  if (inBounds(row - 1, col)) out.push(index - state.cols);
  if (inBounds(row + 1, col)) out.push(index + state.cols);
  if (inBounds(row, col - 1)) out.push(index - 1);
  if (inBounds(row, col + 1)) out.push(index + 1);
  return out;
}

function solvedBoard() {
  const total = sideTotal();
  const board = [];
  for (let i = 1; i < total; i += 1) board.push(i);
  board.push(0);
  return board;
}

function isSolved(board = state.board) {
  const total = sideTotal();
  for (let i = 0; i < total - 1; i += 1) {
    if (board[i] !== i + 1) return false;
  }
  return board[total - 1] === 0;
}

/**
 * Random walk of the empty slot away from the solved state. Every
 * position reached this way is solvable by construction, for any grid
 * shape (the parity rule for 4x4 does not generalise).
 */
function scramble() {
  const total = sideTotal();
  const board = solvedBoard();
  let blank = total - 1;
  let previous = -1;
  const steps = Math.max(150, total * 25);

  for (let step = 0; step < steps; step += 1) {
    const options = neighbours(blank).filter((n) => n !== previous);
    const pick = options[Math.floor(Math.random() * options.length)];
    board[blank] = board[pick];
    board[pick] = 0;
    previous = blank;
    blank = pick;
  }

  if (isSolved(board)) return scramble();
  return { board, blank };
}

/* ---------------- layout ---------------- */

function layout() {
  const pictureMode = Boolean(state.picture);
  // A picture needs pixels to read: give it a wider board, tighter gaps and
  // slim padding, so the slices are both bigger and sit closer together.
  const baseMax = pictureMode ? 640 : 500;
  const viewport = document.documentElement.clientWidth - 16;
  const fixedW = state.tileW ? clamp(state.tileW, MIN_TILE, MAX_TILE) : null;
  const fixedH = state.tileH ? clamp(state.tileH, MIN_TILE, MAX_TILE) : null;

  let pad;
  let gap;
  let cellW;
  let cellH;

  if (fixedW || fixedH) {
    // A fixed tile size wins; a blank side falls back to the other one.
    cellW = fixedW || fixedH;
    cellH = fixedH || fixedW;
    pad = pictureMode
      ? Math.max(2, Math.round(cellW * 0.05))
      : Math.max(2, Math.min(15, Math.round(cellW * 0.14)));
    gap = pictureMode
      ? Math.max(1, Math.round(cellW * 0.026))
      : Math.max(1, Math.min(15, Math.round(cellW * 0.14)));
  } else {
    const available = Math.min(baseMax, document.documentElement.clientWidth - 32);
    // No upper limit on the grid, so gaps, padding and cells all shrink to fit.
    pad = pictureMode
      ? Math.max(2, Math.round(available * 0.012))
      : Math.max(2, Math.min(15, Math.round(available * 0.03)));
    gap = pictureMode
      ? Math.max(1, Math.min(4, Math.round(24 / state.cols)))
      : Math.max(1, Math.min(15, Math.round(60 / state.cols)));
    cellW = Math.max(
      2,
      Math.floor((available - pad * 2 - gap * (state.cols - 1)) / state.cols)
    );
    cellH = cellW;
  }

  const boardWidth = cellW * state.cols + gap * (state.cols - 1) + pad * 2;
  const app = document.querySelector('.app');
  if (app) {
    app.style.setProperty(
      '--app-max',
      `${Math.max(320, Math.min(Math.max(baseMax, boardWidth), viewport))}px`
    );
  }

  els.board.style.setProperty('--cols', state.cols);
  els.board.style.setProperty('--gap', `${gap}px`);
  els.board.style.setProperty('--pad', `${pad}px`);
  els.board.style.setProperty('--cell', `${cellW}px`);
  els.board.style.setProperty('--cell-h', `${cellH}px`);

  // Keep the sliders on whatever the board is actually using, so dragging
  // always starts from the current size.
  els.inTileW.value = String(cellW);
  els.inTileH.value = String(cellH);
  els.tileWVal.textContent = `${cellW} px`;
  els.tileHVal.textContent = `${cellH} px`;
  els.sizeStatus.textContent = fixedW || fixedH
    ? `Fixed tiles: ${cellW} \u00d7 ${cellH} px.`
    : 'Auto — tiles fit the window.';
}

/* ---------------- rendering ---------------- */

function tileClass(number, index) {
  const classes = ['tile'];
  if (number === index + 1) classes.push('correct');
  const digits = String(number).length;
  if (digits === 3) classes.push('digits-3');
  if (digits >= 4) classes.push('digits-4');
  return classes.join(' ');
}

function buildBoard() {
  const frag = document.createDocumentFragment();

  state.board.forEach((number, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';

    if (number !== 0) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = tileClass(number, index);
      tile.textContent = '';
      tile.setAttribute('aria-label', `Tile ${number}`);
      tile.dataset.index = String(index);
      applyPictureSlice(tile, number);

      const ball1 = document.createElement('span');
      ball1.className = 'ball b1';
      const ball2 = document.createElement('span');
      ball2.className = 'ball b2';
      const label = document.createElement('span');
      label.className = 'num';
      label.textContent = String(number);

      tile.append(ball1, ball2, label);
      slot.append(tile);
    }

    frag.append(slot);
  });

  els.board.replaceChildren(frag);
}

/**
 * Each tile shows the piece of the picture that belongs in its home cell,
 * so the image only lines up when the puzzle is solved.
 */
function applyPictureSlice(tile, number) {
  if (!state.picture) return;
  const home = number - 1;
  const col = home % state.cols;
  const row = Math.floor(home / state.cols);
  tile.style.backgroundImage = `url(${state.picture})`;
  tile.style.backgroundSize = `${state.cols * 100}% ${state.rows * 100}%`;
  tile.style.backgroundPosition = `${(col / (state.cols - 1)) * 100}% ${(row / (state.rows - 1)) * 100}%`;
}

function applyLook() {
  els.board.classList.toggle('picture', Boolean(state.picture));
  els.board.classList.toggle(
    'numbers',
    Boolean(state.picture) && state.showCornerNumbers
  );
  els.btnCornerNumbers.disabled = !state.picture;
  els.btnCornerNumbers.setAttribute(
    'aria-pressed',
    String(Boolean(state.picture) && state.showCornerNumbers)
  );
  document.body.style.backgroundImage = state.wallpaper
    ? `url(${state.wallpaper})`
    : '';

  if (state.picture && state.wallpaper) {
    els.lookStatus.textContent = 'Custom tiles and wallpaper loaded.';
  } else if (state.picture) {
    els.lookStatus.textContent = 'Tiles show slices of your picture — finish the puzzle to rebuild it.';
  } else if (state.wallpaper) {
    els.lookStatus.textContent = 'Wallpaper set. Tiles still show numbers.';
  } else {
    els.lookStatus.textContent = 'No custom image — tiles show numbers.';
  }
}

function syncHud() {
  const total = sideTotal();
  els.time.textContent = `${state.seconds}s`;
  els.moves.textContent = String(state.moves);
  els.summary.textContent = `${state.cols} × ${state.rows} = ${total - 1} tiles`;
  els.titleCount.textContent = String(total - 1);
  els.hintMax.textContent = String(total - 1);
  els.btnPause.disabled = state.status === 'idle' || state.status === 'won';
  els.btnPause.textContent = state.status === 'paused' ? 'Play' : 'Pause';
  els.inCols.value = String(state.cols);
  els.inRows.value = String(state.rows);
}

function highlightPreset() {
  document.querySelectorAll('.presets .chip').forEach((chip) => {
    const match =
      Number(chip.dataset.rows) === state.rows &&
      Number(chip.dataset.cols) === state.cols;
    chip.setAttribute('aria-pressed', match ? 'true' : 'false');
  });
}

/* ---------------- timer ---------------- */

function stopTimer() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

function startTimer() {
  stopTimer();
  state.timer = setInterval(() => {
    state.seconds += 1;
    els.time.textContent = `${state.seconds}s`;
  }, 1000);
}

/* ---------------- game flow ---------------- */

function newGame(rows = state.rows, cols = state.cols) {
  if (!Number.isFinite(rows) || !Number.isFinite(cols)) return;
  state.rows = Math.max(MIN_SIDE, Math.trunc(rows));
  state.cols = Math.max(MIN_SIDE, Math.trunc(cols));
  stopTimer();

  const { board, blank } = scramble();
  state.board = board;
  state.blank = blank;
  state.moves = 0;
  state.seconds = 0;
  state.status = 'idle';

  els.win.hidden = true;
  els.pauseOverlay.hidden = true;

  layout();
  buildBoard();
  syncHud();
  highlightPreset();
  applyLook();

  els.board.dataset.anim = 'on';
  window.setTimeout(() => {
    delete els.board.dataset.anim;
  }, 900);
}

function tryMove(index) {
  if (state.status === 'paused' || state.status === 'won') return false;
  const blank = state.blank;
  if (!neighbours(blank).includes(index)) return false;

  state.board[blank] = state.board[index];
  state.board[index] = 0;
  state.blank = index;
  state.moves += 1;

  if (state.status === 'idle') {
    state.status = 'playing';
    startTimer();
  }

  buildBoard();
  syncHud();

  if (isSolved()) {
    state.status = 'won';
    stopTimer();
    els.winBody.innerHTML = `It took you <b>${state.moves}</b> moves in <b>${state.seconds}s</b>.`;
    els.win.hidden = false;
    els.btnAgain.focus();
  }

  return true;
}

/** Move the empty slot one step; the tile it swaps with travels the opposite way. */
function moveBlank(rowDelta, colDelta) {
  const row = Math.floor(state.blank / state.cols) + rowDelta;
  const col = (state.blank % state.cols) + colDelta;
  if (!inBounds(row, col)) return;
  tryMove(row * state.cols + col);
}

function togglePause() {
  if (state.status === 'playing') {
    state.status = 'paused';
    stopTimer();
    els.pauseOverlay.hidden = false;
  } else if (state.status === 'paused') {
    state.status = 'playing';
    els.pauseOverlay.hidden = true;
    startTimer();
  }
  syncHud();
}

/* ---------------- events ---------------- */

els.board.addEventListener('click', (event) => {
  const tile = event.target.closest('.tile');
  if (!tile) return;
  tryMove(Number(tile.dataset.index));
});

els.btnNew.addEventListener('click', () => newGame());
els.btnAgain.addEventListener('click', () => newGame());
els.btnPause.addEventListener('click', togglePause);
els.btnResume.addEventListener('click', togglePause);

els.btnBuild.addEventListener('click', () => {
  const rows = Number(els.inRows.value);
  const cols = Number(els.inCols.value);
  if (!Number.isFinite(rows) || !Number.isFinite(cols)) return;
  newGame(rows, cols);
});

[els.inRows, els.inCols].forEach((input) => {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') els.btnBuild.click();
  });
});

// Only the size presets rebuild the board — "Reset look" is a .chip too, but
// it has no data-rows/data-cols and must not trigger a new game.
document.querySelectorAll('.presets .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    newGame(Number(chip.dataset.rows), Number(chip.dataset.cols));
  });
});

const KEY_DIRECTIONS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  w: [-1, 0],
  s: [1, 0],
  a: [0, -1],
  d: [0, 1],
  k: [-1, 0],
  j: [1, 0],
  h: [0, -1],
  l: [0, 1]
};

document.addEventListener('keydown', (event) => {
  const active = document.activeElement;
  const tag = active && active.tagName;
  // Ignore real text entry (the columns/rows boxes) so arrows still edit
  // numbers there, but keep working after ticking the reverse checkbox.
  const typing =
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (tag === 'INPUT' &&
      !['checkbox', 'radio', 'range', 'button'].includes(active.type));
  if (typing) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (event.key === 'r' || event.key === 'R') {
    newGame();
    return;
  }

  const direction =
    KEY_DIRECTIONS[event.key] || KEY_DIRECTIONS[event.key.toLowerCase()];
  if (!direction) return;
  event.preventDefault();
  if (state.status === 'paused') return;

  const [rowDelta, colDelta] = state.invertArrows
    ? [-direction[0], -direction[1]]
    : direction;
  moveBlank(rowDelta, colDelta);
});

els.chkReverse.addEventListener('change', () => {
  state.invertArrows = els.chkReverse.checked;
});

/* ---------------- tile size ---------------- */

// Dragging a slider pins that dimension; the other one keeps following the
// board (height copies width until it is dragged too).
els.inTileW.addEventListener('input', () => {
  state.tileW = clamp(Math.round(Number(els.inTileW.value)), MIN_TILE, MAX_TILE);
  layout();
});

els.inTileH.addEventListener('input', () => {
  state.tileH = clamp(Math.round(Number(els.inTileH.value)), MIN_TILE, MAX_TILE);
  layout();
});

els.btnAutoSize.addEventListener('click', () => {
  state.tileW = null;
  state.tileH = null;
  layout();
});

/* ---------------- custom picture / wallpaper ---------------- */

const MAX_IMAGE_EDGE = 2000;

/** Downscale before keeping the image, so big photos don't blow up memory. */
function loadImage(file, done) {
  if (!file || !file.type.startsWith('image/')) {
    done(null);
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();

  img.onload = () => {
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    URL.revokeObjectURL(url);
    try {
      done(canvas.toDataURL('image/jpeg', 0.93));
    } catch (error) {
      done(null);
    }
  };

  img.onerror = () => {
    URL.revokeObjectURL(url);
    done(null);
  };

  img.src = url;
}

els.inPicture.addEventListener('change', () => {
  const file = els.inPicture.files && els.inPicture.files[0];
  if (!file) return;
  loadImage(file, (dataUrl) => {
    if (!dataUrl) {
      els.lookStatus.textContent = 'That file could not be read as an image.';
      return;
    }
    state.picture = dataUrl;
    layout();
    buildBoard();
    applyLook();
  });
});

els.inWallpaper.addEventListener('change', () => {
  const file = els.inWallpaper.files && els.inWallpaper.files[0];
  if (!file) return;
  loadImage(file, (dataUrl) => {
    if (!dataUrl) {
      els.lookStatus.textContent = 'That file could not be read as an image.';
      return;
    }
    state.wallpaper = dataUrl;
    applyLook();
  });
});

els.btnCornerNumbers.addEventListener('click', () => {
  state.showCornerNumbers = !state.showCornerNumbers;
  applyLook();
});

els.btnClearLook.addEventListener('click', () => {
  state.picture = null;
  state.wallpaper = null;
  els.inPicture.value = '';
  els.inWallpaper.value = '';
  layout();
  buildBoard();
  applyLook();
});

// Swipe to slide along an axis.
let touchStart = null;
els.board.addEventListener('touchstart', (event) => {
  if (event.touches.length !== 1) return;
  touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
}, { passive: true });

els.board.addEventListener('touchend', (event) => {
  if (!touchStart || event.changedTouches.length !== 1) return;
  const dx = event.changedTouches[0].clientX - touchStart.x;
  const dy = event.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;
  if (state.status === 'paused') return;
  if (Math.abs(dx) > Math.abs(dy)) {
    moveBlank(0, dx > 0 ? -1 : 1);
  } else {
    moveBlank(dy > 0 ? -1 : 1, 0);
  }
}, { passive: true });

window.addEventListener('resize', layout);

els.chkReverse.checked = state.invertArrows;

newGame(4, 4);
