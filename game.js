(() => {
  const SYMBOLS = [
    "🚀", "🎧", "🌟", "🎮", "🔥", "💎",
    "🦊", "🍀", "⚡", "🎯", "🎨", "🪐"
  ];

  const DIFFICULTIES = {
    easy: { pairs: 6, className: "grid-easy" },
    medium: { pairs: 8, className: "grid-medium" },
    hard: { pairs: 12, className: "grid-hard" }
  };

  const boardEl = document.getElementById("board");
  const movesEl = document.getElementById("moves");
  const timerEl = document.getElementById("timer");
  const pairsEl = document.getElementById("pairs");
  const bestEl = document.getElementById("best");
  const difficultyEl = document.getElementById("difficulty");
  const restartBtn = document.getElementById("restart-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const winModal = document.getElementById("win-modal");
  const winMessageEl = document.getElementById("win-message");
  const finalMovesEl = document.getElementById("final-moves");
  const finalTimeEl = document.getElementById("final-time");
  const finalRatingEl = document.getElementById("final-rating");
  const playAgainBtn = document.getElementById("play-again-btn");
  const confettiCanvas = document.getElementById("confetti-canvas");
  const confettiCtx = confettiCanvas.getContext("2d");

  let firstTile = null;
  let secondTile = null;
  let lockBoard = false;
  let moves = 0;
  let matchedPairs = 0;
  let totalPairs = 8;
  let secondsElapsed = 0;
  let timerId = null;
  let gameStarted = false;
  let soundEnabled = true;
  let audioCtx = null;
  let confettiFrameId = null;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration = 0.09, type = "sine", volume = 0.08, delay = 0) {
    if (!soundEnabled) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function soundFlip() {
    playTone(520, 0.06, "triangle", 0.06);
  }

  function soundMatch() {
    playTone(523.25, 0.12, "sine", 0.08, 0);
    playTone(659.25, 0.12, "sine", 0.08, 0.07);
    playTone(783.99, 0.18, "sine", 0.09, 0.14);
  }

  function soundMismatch() {
    playTone(260, 0.12, "sawtooth", 0.04, 0);
    playTone(200, 0.16, "sawtooth", 0.04, 0.09);
  }

  function soundWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((note, i) => {
      playTone(note, 0.22, "triangle", 0.09, i * 0.09);
    });
  }

  function shuffle(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatTime(totalSeconds) {
    const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
    const secs = String(totalSeconds % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function getBestKey() {
    return `tile_memory_best_${difficultyEl.value}`;
  }

  function loadBestScore() {
    try {
      const raw = localStorage.getItem(getBestKey());
      if (!raw) {
        bestEl.textContent = "—";
        return null;
      }
      const best = JSON.parse(raw);
      bestEl.textContent = `${best.moves}m · ${formatTime(best.time)}`;
      return best;
    } catch {
      bestEl.textContent = "—";
      return null;
    }
  }

  function saveBestScore(currentMoves, currentTime) {
    const existing = loadBestScore();
    const isBetter =
      !existing ||
      currentMoves < existing.moves ||
      (currentMoves === existing.moves && currentTime < existing.time);

    if (isBetter) {
      try {
        localStorage.setItem(
          getBestKey(),
          JSON.stringify({ moves: currentMoves, time: currentTime })
        );
      } catch {
        // Ignore storage errors
      }
      loadBestScore();
      return true;
    }
    return false;
  }

  function startTimer() {
    if (timerId !== null) return;
    timerId = setInterval(() => {
      secondsElapsed += 1;
      timerEl.textContent = formatTime(secondsElapsed);
    }, 1000);
  }

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateStats() {
    movesEl.textContent = String(moves);
    timerEl.textContent = formatTime(secondsElapsed);
    pairsEl.textContent = `${matchedPairs} / ${totalPairs}`;
  }

  function getStarRating(currentMoves, pairs) {
    if (currentMoves <= pairs + Math.ceil(pairs * 0.4)) return "★★★";
    if (currentMoves <= pairs * 2) return "★★☆";
    return "★☆☆";
  }

  function createTile(symbol, index) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tile";
    btn.dataset.symbol = symbol;
    btn.dataset.index = String(index);
    btn.setAttribute("aria-label", `Hidden tile ${index + 1}`);
    btn.setAttribute("role", "gridcell");

    btn.innerHTML = `
      <span class="tile-face tile-back" aria-hidden="true">?</span>
      <span class="tile-face tile-front" aria-hidden="true">${symbol}</span>
    `;

    btn.addEventListener("click", () => handleTileClick(btn));
    return btn;
  }

  function handleTileClick(tile) {
    if (lockBoard) return;
    if (tile === firstTile) return;
    if (tile.classList.contains("matched")) return;

    if (!gameStarted) {
      gameStarted = true;
      startTimer();
    }

    tile.classList.add("flipped");
    tile.setAttribute("aria-label", `Tile ${tile.dataset.symbol}`);
    soundFlip();

    if (!firstTile) {
      firstTile = tile;
      return;
    }

    secondTile = tile;
    moves += 1;
    updateStats();
    checkForMatch();
  }

  function checkForMatch() {
    const isMatch = firstTile.dataset.symbol === secondTile.dataset.symbol;

    if (isMatch) {
      firstTile.classList.add("matched");
      secondTile.classList.add("matched");
      firstTile.setAttribute("aria-label", `Matched ${firstTile.dataset.symbol}`);
      secondTile.setAttribute("aria-label", `Matched ${secondTile.dataset.symbol}`);
      firstTile.disabled = true;
      secondTile.disabled = true;

      matchedPairs += 1;
      soundMatch();
      updateStats();
      resetTurn();

      if (matchedPairs === totalPairs) {
        handleWin();
      }
      return;
    }

    lockBoard = true;
    const a = firstTile;
    const b = secondTile;
    soundMismatch();

    setTimeout(() => {
      a.classList.add("mismatch");
      b.classList.add("mismatch");
    }, 280);

    setTimeout(() => {
      a.classList.remove("flipped", "mismatch");
      b.classList.remove("flipped", "mismatch");
      a.setAttribute("aria-label", `Hidden tile ${Number(a.dataset.index) + 1}`);
      b.setAttribute("aria-label", `Hidden tile ${Number(b.dataset.index) + 1}`);
      resetTurn();
    }, 780);
  }

  function resetTurn() {
    firstTile = null;
    secondTile = null;
    lockBoard = false;
  }

  function handleWin() {
    stopTimer();
    soundWin();
    const isNewBest = saveBestScore(moves, secondsElapsed);

    finalMovesEl.textContent = String(moves);
    finalTimeEl.textContent = formatTime(secondsElapsed);
    finalRatingEl.textContent = getStarRating(moves, totalPairs);
    winMessageEl.textContent = isNewBest
      ? "New best score for this difficulty!"
      : "Awesome focus — want to beat your best?";

    winModal.classList.remove("hidden");
    launchConfetti();
  }

  function launchConfetti() {
    if (confettiFrameId) cancelAnimationFrame(confettiFrameId);
    const width = (confettiCanvas.width = window.innerWidth);
    const height = (confettiCanvas.height = window.innerHeight);
    const colors = ["#6366f1", "#10b981", "#f59e0b", "#f43f5e", "#38bdf8", "#a78bfa"];

    const pieces = Array.from({ length: 120 }, () => ({
      x: width / 2 + (Math.random() - 0.5) * 180,
      y: height * 0.35,
      vx: (Math.random() - 0.5) * 11,
      vy: Math.random() * -10 - 3,
      size: Math.random() * 8 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.25,
      life: 140 + Math.random() * 60
    }));

    function frame() {
      confettiCtx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of pieces) {
        if (p.life <= 0) continue;
        alive += 1;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.rotation += p.vr;
        p.life -= 1;

        confettiCtx.save();
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate(p.rotation);
        confettiCtx.globalAlpha = Math.max(0, p.life / 80);
        confettiCtx.fillStyle = p.color;
        confettiCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        confettiCtx.restore();
      }

      if (alive > 0) {
        confettiFrameId = requestAnimationFrame(frame);
      } else {
        confettiCtx.clearRect(0, 0, width, height);
        confettiFrameId = null;
      }
    }

    frame();
  }

  function clearConfetti() {
    if (confettiFrameId) {
      cancelAnimationFrame(confettiFrameId);
      confettiFrameId = null;
    }
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }

  function initGame() {
    stopTimer();
    clearConfetti();
    winModal.classList.add("hidden");

    const config = DIFFICULTIES[difficultyEl.value] || DIFFICULTIES.medium;
    totalPairs = config.pairs;
    moves = 0;
    matchedPairs = 0;
    secondsElapsed = 0;
    gameStarted = false;
    resetTurn();

    boardEl.className = `board ${config.className}`;
    boardEl.innerHTML = "";

    const selectedSymbols = shuffle(SYMBOLS).slice(0, totalPairs);
    const deck = shuffle([...selectedSymbols, ...selectedSymbols]);

    const fragment = document.createDocumentFragment();
    deck.forEach((symbol, index) => {
      fragment.appendChild(createTile(symbol, index));
    });
    boardEl.appendChild(fragment);

    updateStats();
    loadBestScore();
  }

  difficultyEl.addEventListener("change", initGame);
  restartBtn.addEventListener("click", initGame);
  playAgainBtn.addEventListener("click", initGame);

  soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.textContent = soundEnabled ? "🔊" : "🔇";
    soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !winModal.classList.contains("hidden")) {
      winModal.classList.add("hidden");
    }
  });

  initGame();
})();
