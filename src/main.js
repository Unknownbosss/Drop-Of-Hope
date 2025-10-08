(() => {
  "use strict";

  // DOM elements
  const landing = document.getElementById("landing");
  const beginJourney = document.getElementById("beginJourney");
  const skipIntro = document.getElementById("skipIntro");
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: true });
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const scoreEl = document.getElementById("score");
  const levelEl = document.getElementById("level");
  const harmonyFill = document.getElementById("harmonyFill");
  const overlay = document.getElementById("overlay");
  const overlayRestart = document.getElementById("overlayRestart");
  const endTitle = document.getElementById("endTitle");
  const endText = document.getElementById("endText");
  const muteBtn = document.getElementById("muteBtn");
  const sunEl = document.getElementById("sun");
  const thrivingBadge = document.getElementById("thrivingBadge");
  const milestoneBadge = document.getElementById("milestoneBadge");
  const highScoreEl = document.getElementById("highScore");

  // logical size
  const W = (canvas.width = 1100);
  const H = (canvas.height = 460);

  // game state
  let running = false;
  let score = 0;
  let highestScore = 0;
  let level = 1;
  let harmony = 50; // 0..100
  const H_MIN = 0;
  const H_MAX = 100;

  // patches
  const PATCH_W = 140;
  const PATCH_GAP = 48;
  let patches = [];

  // particles
  const rainParticles = [];
  const birdParticles = [];
  const leaves = [];

  // drop state
  let drop = null; // {y, vy, active}
  const MARKER_RATIO = 0.24; // where the vertical marker sits
  let speed = 2.0;

  // penalties & rules
  const MISS_PENALTY_PASS = 5;
  const MISS_PENALTY_CLICK = 7;
  const OVERWATER_PENALTY = 15;

  // audio
  let audioCtx = null;
  let ambientGain = null;
  let soundOn = true;
  let ambientNodes = [];

  // badges and titles
  const titles = [
    { score: 0, name: "Seedling" },
    { score: 10, name: "Caretaker" },
    { score: 25, name: "Guardian" },
    { score: 50, name: "Harbinger of Life" },
  ];

  // helpers
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hexToRgb(hex) {
    hex = hex.replace("#", "");
    if (hex.length === 3)
      hex = hex
        .split("")
        .map((h) => h + h)
        .join("");
    const n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function lerpColor(a, b, t) {
    const ca = hexToRgb(a),
      cb = hexToRgb(b);
    const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
    const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
    const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
    return `rgb(${r},${g},${bl})`;
  }
  function easeOutCubic(t) {
    return --t * t * t + 1;
  }

  // init local storage high score
  function initGame() {
    const saved = localStorage.getItem("doh_highest");
    if (saved) highestScore = parseInt(saved, 10) || 0;
    highScoreEl.textContent = highestScore;
  }

  // audio setup
  function initAudio() {
    if (audioCtx) return;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      ambientGain = audioCtx.createGain();
      ambientGain.gain.value = 0.9;
      ambientGain.connect(audioCtx.destination);

      // soft ambient hum
      const o1 = audioCtx.createOscillator();
      o1.type = "sine";
      o1.frequency.value = 90;
      const g1 = audioCtx.createGain();
      g1.gain.value = 0.01;
      o1.connect(g1);
      g1.connect(ambientGain);
      o1.start();

      // gentle melodic loop scheduling
      const loop = createMelodicLoop(audioCtx, ambientGain);
      ambientNodes.push(o1, loop);
    } catch (e) {
      audioCtx = null;
    }
  }
  function createMelodicLoop(ctx, dest) {
    let stopped = false;
    const notes = [440, 550, 660, 880];
    function schedule() {
      if (stopped) return;
      const now = ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value =
          notes[(i + Math.floor(Math.random() * notes.length)) % notes.length];
        const g = ctx.createGain();
        g.gain.value = 0.0;
        o.connect(g);
        g.connect(dest);
        const st = now + i * 0.6;
        g.gain.setValueAtTime(0, st);
        g.gain.linearRampToValueAtTime(0.02, st + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.9);
        o.start(st);
        o.stop(st + 1.0);
      }
      setTimeout(schedule, 1600 + Math.random() * 400);
    }
    schedule();
    return {
      stop: () => {
        stopped = true;
      },
    };
  }
  function setMuted(v) {
    soundOn = !v;
    if (!audioCtx) return;
    ambientGain.gain.value = soundOn ? 0.9 : 0;
    muteBtn.textContent = soundOn ? "🔊 Mute" : "🔇 Muted";
  }
  function playDropSound() {
    if (!audioCtx || !soundOn) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    o.type = "triangle";
    o.frequency.value = 640;
    const g = audioCtx.createGain();
    g.gain.value = 0.05;
    o.connect(g);
    g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.start(t);
    o.stop(t + 0.16);
  }
  function playSplash() {
    if (!audioCtx || !soundOn) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    o.type = "sine";
    o.frequency.value = 320;
    const g = audioCtx.createGain();
    g.gain.value = 0.06;
    o.connect(g);
    g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    o.start(t);
    o.stop(t + 0.4);
  }
  function playFlood() {
    if (!audioCtx || !soundOn) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = 240;
    const g = audioCtx.createGain();
    g.gain.value = 0.06;
    o.connect(g);
    g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    o.start(t);
    o.stop(t + 0.4);
  }

  // patches generation
  function seedPatches() {
    patches = [];
    let x = 0;
    const count = Math.ceil(W / (PATCH_W + PATCH_GAP)) + 8;
    for (let i = 0; i < count; i++) {
      const type = Math.random() < 0.6 ? "dry" : "wet";
      const growth = type === "wet" ? 1 : 0;
      patches.push({
        x,
        w: PATCH_W,
        type,
        growth,
        flooded: 0,
        passed: false,
        healed: false,
      });
      x += PATCH_W + PATCH_GAP;
    }
  }
  function spawnPatch() {
    const last = patches[patches.length - 1];
    const nx = last.x + last.w + PATCH_GAP;
    const type = Math.random() < 0.62 ? "dry" : "wet";
    const growth = type === "wet" ? 1 : 0;
    patches.push({
      x: nx,
      w: PATCH_W,
      type,
      growth,
      flooded: 0,
      passed: false,
      healed: false,
    });
  }

  // HUD
  function updateHUD() {
    scoreEl.textContent = score;
    levelEl.textContent = level;
    harmonyFill.style.width = clamp(harmony, 0, 100) + "%";
    highScoreEl.textContent = highestScore;
  }

  // reset and start logic
  function resetGame() {
    running = false;
    score = 0;
    level = 1;
    harmony = 50;
    speed = 2.0;
    drop = null;
    seedPatches();
    rainParticles.length = 0;
    birdParticles.length = 0;
    leaves.length = 0;
    updateHUD();
    restartBtn.style.display = "none";
    startBtn.style.display = "inline-block";
    overlay.style.display = "none";
    updateBackground();
  }
  function startGame() {
    if (!audioCtx) initAudio();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (running) return;
    running = true;
    startBtn.style.display = "none";
    restartBtn.style.display = "inline-block";
    lastTs = performance.now();
    requestAnimationFrame(loop);
  }
  function endDrought() {
    running = false;
    overlay.style.display = "flex";
    endTitle.textContent = "The Land Withered";
    endText.textContent = `Harmony reached ${harmony}. Score: ${score}`;
    if (score > highestScore) {
      highestScore = score;
      localStorage.setItem("doh_highest", highestScore);
    }
    if (audioCtx) ambientGain.gain.value = 0;
  }

  // input - trigger drop
  function triggerDrop() {
    if (!running) startGame();
    if (drop && drop.active) return; // single drop at a time
    if (!audioCtx) initAudio();
    playDropSound();
    drop = { y: -18, vy: 0, active: true };
  }

  // return the patch under marker
  function getPatchUnderMarker() {
    const markerX = W * MARKER_RATIO;
    return patches.find((p) => markerX >= p.x && markerX <= p.x + p.w);
  }

  // resolve drop
  function resolveDrop() {
    const patch = getPatchUnderMarker();
    if (!patch) {
      harmony = clamp(harmony - MISS_PENALTY_CLICK, H_MIN, H_MAX);
      // small leaves scatter to show miss
      spawnLeaves(8);
    } else {
      if (patch.growth < 1) {
        patch.growth = Math.max(patch.growth, 0.01);
        patch.type = "recovering";
        patch.healed = true;
        score += 1;
        harmony = clamp(harmony + 10, H_MIN, H_MAX);
        if (score % 5 === 0) {
          level++;
          speed += 0.65;
        }
        playSplash();
        spawnBirds(1 + Math.floor(harmony / 60));
      } else {
        // overwater case
        patch.flooded = 1.0;
        harmony = clamp(harmony - OVERWATER_PENALTY, H_MIN, H_MAX);
        playFlood();
        spawnLeaves(6);
      }
    }
    updateHUD();
    if (harmony <= H_MIN) endDrought();
    else {
      if (harmony >= H_MAX) showThriving();
      updateBackground();
      checkMilestones();
    }
  }

  // background color according to harmony
  function updateBackground() {
    const p = harmony / 100;
    const skyColor = lerpColor("#fff6ea", "#e6fff1", p);
    document.body.style.background = `linear-gradient(180deg, ${skyColor}, #f0fff6 120%)`;
    sunEl.style.boxShadow = `0 10px 30px rgba(40,160,80,${0.08 + p * 0.08})`;
  }

  // thriving badge
  let thrivingTimer = null;
  function showThriving() {
    thrivingBadge.classList.add("show");
    thrivingBadge.setAttribute("aria-hidden", "false");
    if (thrivingTimer) clearTimeout(thrivingTimer);
    thrivingTimer = setTimeout(() => {
      thrivingBadge.classList.remove("show");
      thrivingBadge.setAttribute("aria-hidden", "true");
    }, 2200);
  }

  // milestone check
  let lastTitle = null;
  function checkMilestones() {
    let unlocked = titles[0].name;
    for (const t of titles) {
      if (score >= t.score) unlocked = t.name;
    }
    if (unlocked !== lastTitle) {
      lastTitle = unlocked;
      showMilestone(unlocked);
    }
  }
  function showMilestone(text) {
    milestoneBadge.textContent = `🏆 ${text}`;
    milestoneBadge.classList.add("show");
    milestoneBadge.setAttribute("aria-hidden", "false");
    setTimeout(() => {
      milestoneBadge.classList.remove("show");
      milestoneBadge.setAttribute("aria-hidden", "true");
    }, 2600);
  }

  // spawn simple particles: rain, birds, leaves
  function spawnRain(count) {
    for (let i = 0; i < count; i++) {
      rainParticles.push({
        x: Math.random() * W,
        y: Math.random() * -H * 0.5,
        vy: 6 + Math.random() * 6,
        len: 8 + Math.random() * 8,
        alpha: 0.2 + Math.random() * 0.4,
      });
    }
  }
  function spawnBirds(count) {
    for (let i = 0; i < count; i++) {
      birdParticles.push({
        x: -40 - Math.random() * 80,
        y: 60 + Math.random() * 120,
        vx: 1.2 + Math.random() * 1.8,
        life: 200 + Math.random() * 240,
        wobble: Math.random() * 0.8,
      });
    }
  }
  function spawnLeaves(count) {
    for (let i = 0; i < count; i++) {
      leaves.push({
        x: Math.random() * W,
        y: -10 - Math.random() * 40,
        vx: -2 + Math.random() * 4,
        vy: 0.6 + Math.random() * 1.6,
        rot: Math.random() * Math.PI * 2,
        spin: -0.03 + Math.random() * 0.06,
        life: 80 + Math.random() * 80,
      });
    }
  }

  // drawing utilities
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawSprout(ctx, x, y, g) {
    const scale = easeOutCubic(g);
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = "#2b7a52";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.quadraticCurveTo(2, 8 - 22 * scale, 0, -6 - 22 * scale);
    ctx.stroke();
    ctx.fillStyle = "#2b7a52";
    ctx.beginPath();
    ctx.ellipse(6, -2 - 12 * scale, 6 * scale, 3 * scale, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-6, -6 - 12 * scale, 6 * scale, 3 * scale, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function drawCloud(ctx, x, y, w, h, alpha) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - alpha)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.6, h * 0.6, 0, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.4, y + 6, w * 0.55, h * 0.55, 0, 0, Math.PI * 2);
    ctx.ellipse(x - w * 0.35, y + 6, w * 0.45, h * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // draw scene
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // sky gradient depends on harmony
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.8);
    skyGrad.addColorStop(0, lerpColor("#fbfbf9", "#e6fff1", harmony / 100));
    skyGrad.addColorStop(1, lerpColor("#f0fff6", "#dfffe8", harmony / 100));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // moving clouds, subtle parallax
    clouds.forEach((c, i) => {
      const cx = c.x + cloudOffset * (0.3 + i * 0.06);
      drawCloud(ctx, (cx % (W + 300)) - 300, c.y, c.w, c.h, c.alpha);
    });

    // sun (draw halo)
    const sunX = W - 120;
    const sunY = 88;
    const sgrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 70);
    sgrad.addColorStop(0, "rgba(255,244,200,0.95)");
    sgrad.addColorStop(1, "rgba(255,216,110,0.12)");
    ctx.fillStyle = sgrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 70, 0, Math.PI * 2);
    ctx.fill();

    // ground
    const groundY = Math.floor(H * 0.62);
    const groundH = H - groundY;
    ctx.fillStyle = lerpColor("#fbfaf7", "#dffce9", harmony / 100);
    ctx.fillRect(0, groundY, W, groundH);

    // patches
    patches.forEach((p) => {
      const x = Math.round(p.x);
      const y = groundY;
      const w = Math.round(p.w);
      const col = p.growth >= 1 ? "#70b290" : "#e9c27a";
      ctx.fillStyle = col;
      roundRect(ctx, x, y, w, groundH, 12);
      ctx.fill();

      // cracks for dry
      if (p.growth < 0.3) {
        ctx.strokeStyle = "rgba(120,60,20,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 10, y + 14);
        ctx.lineTo(x + w - 12, y + 34);
        ctx.stroke();
      }
      // sprout
      if (p.growth > 0) {
        const cx = x + Math.floor(w * 0.18);
        const baseY = y + 18;
        drawSprout(ctx, cx, baseY, clamp(p.growth, 0, 1));
      }
      // flood overlay
      if (p.flooded && p.flooded > 0.02) {
        ctx.fillStyle = `rgba(50,130,180,${0.08 * p.flooded})`;
        roundRect(ctx, x, y, w, groundH, 12);
        ctx.fill();
      }
      // highlight patch under marker
      const markerX = W * MARKER_RATIO;
      if (markerX >= p.x && markerX <= p.x + p.w && p.growth < 1) {
        ctx.strokeStyle = "rgba(127,195,168,0.9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.rect(x + 6, y + 8, w - 12, groundH - 16);
        ctx.stroke();
      }
    });

    // marker line
    const mx = Math.floor(W * MARKER_RATIO);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mx, 0);
    ctx.lineTo(mx, groundY + 6);
    ctx.stroke();

    // draw drop
    if (drop && drop.active) {
      ctx.fillStyle = "rgba(56,142,171,0.98)";
      ctx.beginPath();
      ctx.ellipse(mx, Math.round(drop.y), 9, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // draw rain particles
    rainParticles.forEach((r) => {
      ctx.strokeStyle = `rgba(150,200,220,${r.alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x, r.y + r.len);
      ctx.stroke();
    });

    // draw leaves
    leaves.forEach((l) => {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.rot);
      ctx.globalAlpha = clamp(l.life / 140, 0, 1);
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 3, 0.3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(90,140,70,0.95)";
      ctx.fill();
      ctx.restore();
    });

    // draw birds as simple shapes
    birdParticles.forEach((b) => {
      ctx.save();
      ctx.translate(b.x, b.y);
      const wing = Math.sin(Date.now() / 200 + b.wobble) * 8;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.quadraticCurveTo(0, -wing, 10, 0);
      ctx.quadraticCurveTo(0, wing * 0.6, -8, 0);
      ctx.fillStyle = "rgba(40,70,50,0.95)";
      ctx.fill();
      ctx.restore();
    });
  }

  // clouds data
  const clouds = [
    { x: 100, y: 72, w: 160, h: 46, alpha: 0.12 },
    { x: 320, y: 56, w: 220, h: 58, alpha: 0.14 },
    { x: 760, y: 72, w: 160, h: 50, alpha: 0.11 },
  ];
  let cloudOffset = 0;

  // physics update
  function update(delta) {
    if (!running) return;
    const deltaSec = delta / 16.666;

    // move patches
    for (let p of patches) {
      p.x -= speed * (1 + level * 0.02) * (deltaSec / 1.0);
      if (!p.passed && p.x + p.w < W * MARKER_RATIO - 8) {
        if (p.growth < 1 && !p.healed) {
          harmony = clamp(harmony - MISS_PENALTY_PASS, H_MIN, H_MAX);
        }
        p.passed = true;
      }
      if (p.growth > 0 && p.growth < 1) {
        p.growth = clamp(
          p.growth + 0.012 * (1 + level * 0.08) * (deltaSec / 1.0),
          0,
          1
        );
        if (p.growth >= 1) {
          p.growth = 1;
          p.type = "wet";
        }
      }
      if (p.flooded > 0)
        p.flooded = clamp(p.flooded - 0.02 * (deltaSec / 1.0), 0, 1);
    }
    while (patches.length && patches[0].x + patches[0].w < -160)
      patches.shift();
    const last = patches[patches.length - 1];
    if (last && last.x + last.w < W + 240) spawnPatch();

    // drop physics
    if (drop && drop.active) {
      const gravity = 0.78 + speed * 0.24;
      drop.vy += gravity * (deltaSec / 1.0);
      drop.y += drop.vy * (deltaSec / 1.0);
      const groundY = Math.floor(H * 0.62);
      if (drop.y >= groundY - 6) {
        drop.active = false;
        resolveDrop();
      }
    }

    // rain logic: spawn more rain when harmony is high
    const rainDensity = Math.max(0, Math.floor((harmony - 40) / 8));
    if (Math.random() < 0.5) spawnRain(rainDensity);

    // update rain
    for (let i = rainParticles.length - 1; i >= 0; i--) {
      const r = rainParticles[i];
      r.x += (Math.random() - 0.5) * 0.6; // slight wind
      r.y += r.vy * (deltaSec / 1.0);
      if (r.y > H) rainParticles.splice(i, 1);
    }
    // update birds
    for (let i = birdParticles.length - 1; i >= 0; i--) {
      const b = birdParticles[i];
      b.x += b.vx * (1 + harmony / 200) * (deltaSec / 1.0);
      b.y += Math.sin(Date.now() / 600 + i) * 0.2;
      b.life -= deltaSec / 1.0;
      if (b.x > W + 40 || b.life <= 0) birdParticles.splice(i, 1);
    }
    // update leaves
    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i];
      l.x += l.vx * (deltaSec / 1.0);
      l.y += l.vy * (deltaSec / 1.0);
      l.rot += l.spin * (deltaSec / 1.0);
      l.life -= deltaSec / 1.0;
      if (l.y > H + 40 || l.life <= 0) leaves.splice(i, 1);
    }

    // small dynamic cloud motion
    cloudOffset += 0.2 * (deltaSec / 1.0) * (1 + (50 - harmony) / 100);

    // drought check
    if (harmony <= H_MIN) endDrought();
    else {
      if (harmony >= H_MAX) showThriving();
      updateBackground();
    }
  }

  // main loop
  let lastTs = 0;
  function loop(ts) {
    const delta = ts - lastTs;
    lastTs = ts;
    update(delta);
    draw();
    updateHUD();
    if (running) requestAnimationFrame(loop);
  }

  // input handlers
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      triggerDrop();
    }
    if (e.key === "r" || e.key === "R") {
      resetGame();
    }
  });
  canvas.addEventListener("pointerdown", (e) => {
    triggerDrop();
  });

  // buttons
  startBtn.addEventListener("click", () => {
    startGame();
  });
  restartBtn.addEventListener("click", () => {
    resetGame();
    startGame();
  });
  overlayRestart.addEventListener("click", () => {
    overlay.style.display = "none";
    resetGame();
    startGame();
  });

  muteBtn.addEventListener("click", () => {
    initAudio();
    setMuted(!!soundOn);
  });

  // landing controls
  beginJourney.addEventListener("click", () => {
    // small animation fade
    landing.style.transition = "opacity 520ms ease";
    landing.style.opacity = "0";
    setTimeout(() => {
      landing.style.display = "none";
      landing.setAttribute("aria-hidden", "true");
      startGame();
    }, 520);
  });
  skipIntro.addEventListener("click", () => {
    landing.style.display = "none";
    landing.setAttribute("aria-hidden", "true");
    startGame();
  });

  // spawn helpers
  function spawnBirds(count) {
    // call outside too
    for (let i = 0; i < count; i++) {
      birdParticles.push({
        x: -40 - Math.random() * 120,
        y: 60 + Math.random() * 160,
        vx: 1.6 + Math.random() * 2.6,
        life: 160 + Math.random() * 240,
        wobble: Math.random() * 0.8,
      });
    }
  }

  // initial seeds
  seedPatches();
  updateBackground();
  resetGame();
  draw();
  initGame();
  // show initial milestone
  checkMilestones();

  // expose debug api for quick prototyping
  window.DOHP = {
    start: startGame,
    reset: resetGame,
    state: () => ({
      score,
      harmony,
      level,
      speed,
      patches: patches.length,
      rain: rainParticles.length,
      birds: birdParticles.length,
    }),
    spawnBirds,
    playSplash,
  };
})();
