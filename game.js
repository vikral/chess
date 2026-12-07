import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const PIECES = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};
const PIECE_VALUES = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 0 };
const FILES = "abcdefgh";

const $ = (selector) => document.querySelector(selector);
const boardElement = $("#board");
const game = new Chess();
let mode = "computer";
let difficulty = 2;
let flipped = false;
let selectedSquare = null;
let legalTargets = [];
let thinking = false;
let soundEnabled = true;
let audioContext;
let pendingPromotion = null;
let aiTimer = null;
let pointerDragStart = null;

function currentPlayerColor() {
  return mode === "computer" ? "w" : game.turn();
}

function squareNames() {
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [...FILES].reverse() : [...FILES];
  return ranks.flatMap((rank) => files.map((file) => `${file}${rank}`));
}

function renderBoard() {
  const names = squareNames();
  const legalMoves = selectedSquare ? game.moves({ square: selectedSquare, verbose: true }) : [];
  legalTargets = legalMoves.map((move) => move.to);
  const lastMove = game.history({ verbose: true }).at(-1);
  const checkedKing = game.isCheck()
    ? game.board().flat().find((piece) => piece?.type === "k" && piece.color === game.turn())
    : null;
  const checkedSquare = checkedKing ? findSquareForPiece(checkedKing) : null;

  boardElement.replaceChildren();
  boardElement.setAttribute("aria-rowcount", "8");
  boardElement.setAttribute("aria-colcount", "8");

  names.forEach((name, index) => {
    const piece = game.get(name);
    const row = Math.floor(index / 8);
    const column = index % 8;
    const isLight = (FILES.indexOf(name[0]) + Number(name[1])) % 2 === 0;
    const square = document.createElement("button");
    square.type = "button";
    square.className = `square ${isLight ? "light" : "dark"}`;
    square.dataset.square = name;
    square.setAttribute("role", "gridcell");
    square.setAttribute(
      "aria-label",
      `${name}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${pieceName(piece.type)}` : ""}${legalTargets.includes(name) ? ", legal move" : ""}`,
    );
    square.setAttribute("aria-rowindex", String(row + 1));
    square.setAttribute("aria-colindex", String(column + 1));
    if (name === selectedSquare) square.classList.add("selected");
    if (lastMove && (name === lastMove.from || name === lastMove.to)) square.classList.add("last-move");
    if (name === checkedSquare) square.classList.add("in-check");
    if (legalTargets.includes(name)) {
      square.classList.add(piece ? "legal-capture" : "legal-empty");
    }

    if (piece) {
      const pieceElement = document.createElement("span");
      pieceElement.className = `piece ${piece.color === "w" ? "white" : "black"}`;
      pieceElement.textContent = PIECES[`${piece.color}${piece.type}`];
      square.append(pieceElement);
    }
    if (column === (flipped ? 7 : 0)) {
      const coordinate = document.createElement("span");
      coordinate.className = "square-coordinate";
      coordinate.textContent = name[1];
      square.append(coordinate);
    } else if (row === (flipped ? 7 : 0)) {
      const coordinate = document.createElement("span");
      coordinate.className = "square-coordinate";
      coordinate.textContent = name[0];
      square.append(coordinate);
    }
    square.addEventListener("click", () => handleSquareClick(name));
    square.addEventListener("pointerdown", (event) => {
      if (piece && canHumanMove() && piece.color === game.turn()) {
        pointerDragStart = { from: name, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      }
    });
    boardElement.append(square);
  });

  const rankLabels = $("#rank-labels");
  const fileLabels = $("#file-labels");
  rankLabels.replaceChildren(...(flipped ? ["1", "2", "3", "4", "5", "6", "7", "8"] : ["8", "7", "6", "5", "4", "3", "2", "1"]).map(textNode));
  fileLabels.replaceChildren(...(flipped ? [...FILES].reverse() : [...FILES]).map(textNode));
}

function textNode(text) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

function findSquareForPiece(target) {
  const position = game.board();
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = position[rank][file];
      if (piece?.type === target.type && piece.color === target.color) return `${FILES[file]}${8 - rank}`;
    }
  }
  return null;
}

function pieceName(type) {
  return { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }[type];
}

function canHumanMove() {
  return !thinking && !game.isGameOver() && (mode === "friend" || game.turn() === "w");
}

function handleSquareClick(square) {
  if (!canHumanMove()) return;
  const piece = game.get(square);
  if (selectedSquare && legalTargets.includes(square)) {
    attemptMove(selectedSquare, square);
    return;
  }
  if (piece && piece.color === game.turn()) {
    selectedSquare = selectedSquare === square ? null : square;
  } else {
    selectedSquare = null;
  }
  renderBoard();
}

function attemptMove(from, to) {
  const candidates = game.moves({ square: from, verbose: true }).filter((move) => move.to === to);
  if (!candidates.length) {
    selectedSquare = null;
    renderBoard();
    return;
  }
  if (candidates.some((move) => move.promotion)) {
    pendingPromotion = { from, to };
    showPromotionOptions();
    return;
  }
  playMove({ from, to });
}

function showPromotionOptions() {
  const backdrop = $("#promotion-dialog");
  const options = $("#promotion-options");
  options.replaceChildren();
  for (const type of ["q", "r", "b", "n"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "promotion-choice";
    button.textContent = PIECES[`${game.turn()}${type}`];
    button.setAttribute("aria-label", `Promote to ${pieceName(type)}`);
    button.addEventListener("click", () => {
      if (pendingPromotion) playMove({ ...pendingPromotion, promotion: type });
      pendingPromotion = null;
      backdrop.hidden = true;
    });
    options.append(button);
  }
  backdrop.hidden = false;
  options.querySelector("button")?.focus();
}

function playMove(move) {
  try {
    const result = game.move(move);
    selectedSquare = null;
    render();
    playSound(result);
    if (!game.isGameOver() && mode === "computer" && game.turn() === "b") {
      thinking = true;
      renderStatus();
      renderBoard();
      aiTimer = window.setTimeout(makeComputerMove, 220);
    }
  } catch (error) {
    console.error("Could not make chess move:", error);
    selectedSquare = null;
    renderBoard();
  }
}

function makeComputerMove() {
  aiTimer = null;
  if (mode !== "computer" || game.turn() !== "b" || game.isGameOver()) {
    thinking = false;
    render();
    return;
  }
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) {
    thinking = false;
    render();
    return;
  }
  let chosenMove;
  if (difficulty === 1) {
    chosenMove = moves[Math.floor(Math.random() * moves.length)];
  } else {
    chosenMove = chooseComputerMove(difficulty);
  }
  try {
    const result = game.move({
      from: chosenMove.from,
      to: chosenMove.to,
      promotion: chosenMove.promotion || "q",
    });
    thinking = false;
    render();
    playSound(result);
  } catch (error) {
    thinking = false;
    console.error("Computer failed to make a legal move:", error);
    render();
  }
}

function chooseComputerMove(depth) {
  const moves = orderMoves(game.moves({ verbose: true }));
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const move of moves) {
    game.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
    const score = -search(depth - 1, -Infinity, Infinity, "w");
    game.undo();
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function search(depth, alpha, beta, color) {
  if (depth === 0 || game.isGameOver()) return evaluatePosition(color);
  const moves = orderMoves(game.moves({ verbose: true }));
  if (!moves.length) return evaluatePosition(color);
  let best = -Infinity;
  for (const move of moves) {
    game.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
    const score = -search(depth - 1, -beta, -alpha, color === "w" ? "b" : "w");
    game.undo();
    best = Math.max(best, score);
    alpha = Math.max(alpha, score);
    if (alpha >= beta) break;
  }
  return best;
}

function orderMoves(moves) {
  return moves.sort((a, b) => movePriority(b) - movePriority(a));
}

function movePriority(move) {
  let score = move.captured ? 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece] : 0;
  if (move.promotion) score += PIECE_VALUES[move.promotion] + 800;
  if (move.san?.includes("+")) score += 40;
  return score;
}

function evaluatePosition(color) {
  if (game.isCheckmate()) return game.turn() === color ? -100000 : 100000;
  if (game.isDraw()) return 0;
  const board = game.board();
  let score = 0;
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = board[rank][file];
      if (!piece) continue;
      const direction = piece.color === color ? 1 : -1;
      const advance = piece.color === "w" ? 6 - rank : rank - 1;
      const centerDistance = Math.abs(3.5 - file) + Math.abs(3.5 - rank);
      let positional = 0;
      if (piece.type === "p") positional = Math.max(0, advance) * 7 + (3.5 - Math.abs(3.5 - file)) * 2;
      if (piece.type === "n" || piece.type === "b") positional = (7 - centerDistance) * 4;
      if (piece.type === "q") positional = (7 - centerDistance) * 1.5;
      score += direction * (PIECE_VALUES[piece.type] + positional);
    }
  }
  return score;
}

function render() {
  renderBoard();
  renderStatus();
  renderMoves();
  renderCaptures();
  updateControls();
}

function renderStatus() {
  const title = $("#status-title");
  const caption = $("#status-caption");
  const orb = $("#status-orb");
  const isComputerTurn = mode === "computer" && game.turn() === "b" && !game.isGameOver();
  orb.classList.toggle("thinking", thinking);
  orb.classList.toggle("check", game.isCheck() || game.isCheckmate());

  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "Black wins" : "White wins";
    title.textContent = `${winner} · checkmate`;
    caption.textContent = mode === "computer" ? (game.turn() === "b" ? "The computer wins this one." : "A lovely game. You did it.") : "The king has nowhere left to go.";
  } else if (game.isStalemate()) {
    title.textContent = "Draw · stalemate";
    caption.textContent = "No legal moves, but the king is safe.";
  } else if (game.isDraw()) {
    title.textContent = "The game is a draw";
    caption.textContent = game.isThreefoldRepetition() ? "The position repeated three times." : game.isInsufficientMaterial() ? "Neither side has enough material." : "The game has ended evenly.";
  } else if (thinking) {
    title.textContent = "The Warden is thinking";
    caption.textContent = "Considering its next move…";
  } else if (game.isCheck()) {
    title.textContent = `${game.turn() === "w" ? "White" : "Black"} is in check`;
    caption.textContent = isComputerTurn ? "The computer must answer." : "Your king needs a safe square.";
  } else if (mode === "computer") {
    title.textContent = game.turn() === "w" ? "Your move" : "The Warden to move";
    caption.textContent = game.history().length === 0 ? "Make the opening move" : game.turn() === "w" ? "Take your time." : "The computer is considering its move.";
  } else {
    title.textContent = `${game.turn() === "w" ? "White" : "Black"} to move`;
    caption.textContent = game.history().length === 0 ? "White makes the opening move" : "Pass the board to the next player.";
  }

  $("#opponent-indicator").classList.toggle("active", game.turn() === "b" && !game.isGameOver());
  $("#self-indicator").classList.toggle("active", game.turn() === "w" && !game.isGameOver());
  $("#self-subtitle").textContent = mode === "computer"
    ? `White · ${game.turn() === "w" && !game.isGameOver() ? "playing now" : "your side"}`
    : `White · ${game.turn() === "w" ? "playing now" : "waiting"}`;
  $("#opponent-subtitle").textContent = mode === "computer"
    ? (thinking ? "Considering the position…" : "An old and patient rival")
    : `Black · ${game.turn() === "b" ? "playing now" : "waiting"}`;
}

function renderMoves() {
  const history = game.history();
  const list = $("#move-list");
  list.replaceChildren();
  $("#move-count").textContent = `${history.length} ${history.length === 1 ? "move" : "moves"}`;
  if (!history.length) {
    const empty = document.createElement("div");
    empty.className = "empty-moves";
    empty.innerHTML = '<span aria-hidden="true">✧</span><p>Your story starts<br />with a single move.</p>';
    list.append(empty);
    return;
  }

  for (let index = 0; index < history.length; index += 2) {
    const row = document.createElement("div");
    row.className = "move-row";
    const number = document.createElement("span");
    number.className = "move-number";
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    row.append(number);
    for (let offset = 0; offset < 2; offset += 1) {
      const san = history[index + offset];
      if (!san) continue;
      const move = document.createElement("span");
      move.className = `move-san${index + offset === history.length - 1 ? " last" : ""}`;
      move.textContent = san;
      row.append(move);
    }
    list.append(row);
  }
  list.scrollTop = list.scrollHeight;
}

function renderCaptures() {
  const history = game.history({ verbose: true });
  const whiteCaptured = history.filter((move) => move.color === "w" && move.captured).map((move) => PIECES[`b${move.captured}`]);
  const blackCaptured = history.filter((move) => move.color === "b" && move.captured).map((move) => PIECES[`w${move.captured}`]);
  $("#self-captures").replaceChildren(...whiteCaptured.map((glyph) => captureNode(glyph, "captured-light")));
  $("#opponent-captures").replaceChildren(...blackCaptured.map((glyph) => captureNode(glyph, "captured-light")));
}

function captureNode(glyph, style) {
  const span = document.createElement("span");
  span.className = style;
  span.textContent = glyph;
  return span;
}

function updateControls() {
  $("#undo-move").disabled = game.history().length === 0 || thinking || Boolean(pendingPromotion);
  $("#difficulty-control").hidden = mode !== "computer";
  $("#computer-mode").classList.toggle("active", mode === "computer");
  $("#computer-mode").setAttribute("aria-pressed", String(mode === "computer"));
  $("#player-mode").classList.toggle("active", mode === "friend");
  $("#player-mode").setAttribute("aria-pressed", String(mode === "friend"));
}

function playSound(move) {
  if (!soundEnabled) return;
  try {
    audioContext = audioContext || new window.AudioContext();
    if (audioContext.state === "suspended") void audioContext.resume();
    const now = audioContext.currentTime;
    const notes = move.san.includes("#") ? [660, 880] : move.captured ? [290, 420] : [440];
    notes.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.09);
      gain.gain.setValueAtTime(0.0001, now + index * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.12, now + index * 0.09 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.09 + 0.16);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now + index * 0.09);
      oscillator.stop(now + index * 0.09 + 0.17);
    });
  } catch (error) {
    console.error("Could not play the move sound:", error);
  }
}

function startNewGame() {
  window.clearTimeout(aiTimer);
  aiTimer = null;
  game.reset();
  selectedSquare = null;
  pendingPromotion = null;
  thinking = false;
  $("#promotion-dialog").hidden = true;
  render();
}

function undoMove() {
  if (thinking || !game.history().length) return;
  game.undo();
  if (mode === "computer" && game.history().length && game.turn() === "b") game.undo();
  selectedSquare = null;
  render();
}

$("#computer-mode").addEventListener("click", () => {
  if (mode === "computer") return;
  mode = "computer";
  startNewGame();
});
$("#player-mode").addEventListener("click", () => {
  if (mode === "friend") return;
  mode = "friend";
  startNewGame();
});
$("#difficulty").addEventListener("change", (event) => {
  difficulty = Number(event.target.value);
});
$("#new-game").addEventListener("click", startNewGame);
$("#undo-move").addEventListener("click", undoMove);
$("#flip-board").addEventListener("click", () => {
  flipped = !flipped;
  renderBoard();
});
$("#sound-toggle").addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  $("#sound-icon").textContent = soundEnabled ? "♫" : "♪";
  $("#sound-state").textContent = soundEnabled ? "SOUND ON" : "SOUND OFF";
  $("#sound-toggle").setAttribute("aria-label", soundEnabled ? "Mute sounds" : "Enable sounds");
  $("#sound-toggle").title = soundEnabled ? "Mute sounds" : "Enable sounds";
});
$("#promotion-dialog").addEventListener("click", (event) => {
  if (event.target === $("#promotion-dialog")) {
    pendingPromotion = null;
    $("#promotion-dialog").hidden = true;
    selectedSquare = null;
    renderBoard();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && pendingPromotion) {
    pendingPromotion = null;
    $("#promotion-dialog").hidden = true;
    selectedSquare = null;
    renderBoard();
  }
});
document.addEventListener("pointerup", (event) => {
  const start = pointerDragStart;
  pointerDragStart = null;
  if (!start || start.pointerId !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".square");
  const destination = target?.dataset.square;
  if (destination && destination !== start.from && canHumanMove()) attemptMove(start.from, destination);
});
document.addEventListener("pointercancel", () => {
  pointerDragStart = null;
});

render();
