(() => {
  const RELICS = [
    "🗡️", "🛡️", "🧪", "💎", "👑", "🗝️",
    "🔮", "📜", "🕯️", "💀", "🧭", "🐉"
  ];

  const DIFFICULTIES = {
    easy: { pairs: 6, className: "grid-easy" },
    medium: { pairs: 8, className: "grid-medium" },
    hard: { pairs: 12, className: "grid-hard" }
  };

  const boardEl = document.getElementById("board");
  const startOverlay = document.getElementById("start-overlay");
  const startBtn = document.getElementById("start-btn");
  const playerCard = document.getElementById("player-card");
  const playerStatusEl = document.getElementById("player-status");
  const hpFillEl = document.getElementById("hp-fill");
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
  let isUnlocked = false;
  let soundEnabled = true;
  let audioCtx = null;
  let confettiFrameId = null;
  let statusTimeout = null;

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
    playTone(440, 0.06, "triangle", 0.06);
  }

  function soundMatch() {
    playTone(523.25, 0.12, "sine", 0.08, 0);
    playTone(659.25, 0.12, "sine", 0.08, 0.07);
    playTone(783.99, 0.18, "sine", 0.09, 0.14);
  }

  function soundMismatch() {
    playTone(220, 0.12, "sawtooth", 0.04, 0);
    playTone(175, 0.16, "sawtooth", 0.04, 0.09);
  }

  function soundWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((note, i) => {
      playTone(note, 0.24, "triangle", 0.09, i * 0.09);
    });
  }

  function setPlayerMood(mood, label) {
    playerCard.classList.remove("happy", "hurt");
    playerStatusEl.textContent = label;
    if (statusTimeout) clearTimeout(statusTimeout);

    if (mood === "happy" || mood === "hurt") {
      // Force reflow so animation replays cleanly
      void playerCard.offsetWidth;
      playerCard.classList.add(mood);
      statusTimeout = setTimeout(() => {
        playerCard.classList.remove("happy", "hurt");
        playerStatusEl.textContent = gameStarted ? "Exploring" : "Ready";
      }, 650);
    }
  }

  function updateFocusBar() {
    const ratio = Math.max(25, Math.round(100 - Math.max(0, moves - totalPairs) * 6));
    hpFillEl.style.width = `${Math.min(100, ratio)}%`;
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
    return `dungeon_memory_best_${difficultyEl.value}`;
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
    updateFocusBar();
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
    btn.setAttribute("aria-label", `Carved tile ${index + 1}`);
    btn.setAttribute("role", "gridcell");

    btn.innerHTML = `
      <span class="tile-face tile-back" aria-hidden="true">✦</span>
      <span class="tile-face tile-front" aria-hidden="true">${symbol}</span>
    `;

    btn.addEventListener("click", () => handleTileClick(btn));
    return btn;
  }

  function handleTileClick(tile) {
    if (!isUnlocked) return;
    if (lockBoard) return;
    if (tile === firstTile) return;
    if (tile.classList.contains("matched")) return;

    if (!gameStarted) {
      gameStarted = true;
      startTimer();
      setPlayerMood("neutral", "Exploring");
    }

    tile.classList.add("flipped");
    tile.setAttribute("aria-label", `Relic ${tile.dataset.symbol}`);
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
      setPlayerMood("happy", "Matched!");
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
    setPlayerMood("hurt", "Missed!");

    setTimeout(() => {
      a.classList.add("mismatch");
      b.classList.add("mismatch");
    }, 280);

    setTimeout(() => {
      a.classList.remove("flipped", "mismatch");
      b.classList.remove("flipped", "mismatch");
      a.setAttribute("aria-label", `Carved tile ${Number(a.dataset.index) + 1}`);
      b.setAttribute("aria-label", `Carved tile ${Number(b.dataset.index) + 1}`);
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
    playerStatusEl.textContent = "Victorious!";
    const isNewBest = saveBestScore(moves, secondsElapsed);

    finalMovesEl.textContent = String(moves);
    finalTimeEl.textContent = formatTime(secondsElapsed);
    finalRatingEl.textContent = getStarRating(moves, totalPairs);
    winMessageEl.textContent = isNewBest
      ? "A new dungeon record has been carved in stone!"
      : "The chamber opens — dare to beat your best run?";

    winModal.classList.remove("hidden");
    launchConfetti();
  }

  function launchConfetti() {
    if (confettiFrameId) cancelAnimationFrame(confettiFrameId);
    const width = (confettiCanvas.width = window.innerWidth);
    const height = (confettiCanvas.height = window.innerHeight);
    const colors = ["#f5b942", "#ffd97d", "#ff6b2b", "#34d399", "#a78bfa"];

    const pieces = Array.from({ length: 110 }, () => ({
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

  function buildBoard() {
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

    const selectedRelics = shuffle(RELICS).slice(0, totalPairs);
    const deck = shuffle([...selectedRelics, ...selectedRelics]);

    const fragment = document.createDocumentFragment();
    deck.forEach((symbol, index) => {
      fragment.appendChild(createTile(symbol, index));
    });
    boardEl.appendChild(fragment);

    setPlayerMood("neutral", isUnlocked ? "Exploring" : "Ready");
    updateStats();
    loadBestScore();
  }

  function startGame() {
    ensureAudio();
    isUnlocked = true;
    startOverlay.classList.add("hidden");
    buildBoard();
    soundFlip();
  }

  function resetToStart() {
    isUnlocked = false;
    startOverlay.classList.remove("hidden");
    buildBoard();
  }

  startBtn.addEventListener("click", startGame);
  difficultyEl.addEventListener("change", buildBoard);
  restartBtn.addEventListener("click", resetToStart);
  playAgainBtn.addEventListener("click", startGame);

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

  // Render the dungeon grid behind the start overlay immediately
  buildBoard();
})();
