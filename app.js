'use strict';

/* ------------------------------------------------------------------ *
 * Puzzle with a custom level creator.
 * Board is any rows × cols from 2×2 to 10×10; tiles are numbered
 * 1..rows*cols-1 with one empty slot.
 * ------------------------------------------------------------------ */

const MIN_SIDE = 2;
const MAX_SIDE = 10;

const state = {
  rows: 4,
  cols: 4,
  board: [], // numbers, 0 = empty slot
  blank: 0, // index of the empty slot
  moves: 0,
  seconds: 0,
  status: 'idle', // idle | playing | paused | won
  timer: null,
  invertArrows: false // arrow keys drive the gap the other way round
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
  chkReverse: document.getElementById('chk-reverse')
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
  const available = Math.min(500, document.documentElement.clientWidth - 32);
  const pad = Math.max(8, Math.round(available * 0.03));
  const gap = Math.max(4, Math.min(15, Math.round(60 / state.cols)));
  const cell = Math.floor(
    (available - pad * 2 - gap * (state.cols - 1)) / state.cols
  );

  els.board.style.setProperty('--cols', state.cols);
  els.board.style.setProperty('--gap', `${gap}px`);
  els.board.style.setProperty('--pad', `${pad}px`);
  els.board.style.setProperty('--cell', `${cell}px`);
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
  document.querySelectorAll('.chip').forEach((chip) => {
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
  state.rows = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.trunc(rows)));
  state.cols = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.trunc(cols)));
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

document.querySelectorAll('.chip').forEach((chip) => {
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
