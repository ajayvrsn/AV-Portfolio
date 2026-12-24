/* Bug Hunt — clear the bugs at each landmark to travel down the portfolio. */
(function initGameMode() {
  'use strict';

  // Each entry pairs a bug's movement with a course. Positions are measured
  // from the last catch towards the target, so the route works both ways.
  const courses = {
    clear: [],
    middle: [{ at: 0.5 }],
    early: [{ at: 0.28 }],
    late: [{ at: 0.68 }],
    slide: [{ at: 0.48, slide: 0.14 }],
    pulse: [{ at: 0.55, pulse: true }],
    pair: [{ at: 0.29 }, { at: 0.68 }],
    chase: [{ at: 0.29 }, { at: 0.66, slide: 0.06 }],
    switch: [{ at: 0.31, pulse: true }, { at: 0.68 }],
    weave: [{ at: 0.3, slide: 0.06 }, { at: 0.68, pulse: true }],
    seesaw: [{ at: 0.3, pulse: true }, { at: 0.68, pulse: true, phase: Math.PI }],
    ripple: [{ at: 0.31, pulse: true, slide: 0.05 }, { at: 0.68, pulse: true, phase: Math.PI }],
    finale: [{ at: 0.3, slide: 0.05 }, { at: 0.67, slide: 0.05 }],
    opening: [{ at: 0.26, pulse: true }],
  };
  const levels = [
    ['.hero-desc', [
      ['walk', 'clear'], ['hop', 'clear'], ['fly', 'clear'],
    ]],
    ['#about .section-title', [
      ['walk', 'middle'], ['hop', 'early'], ['walk', 'late'], ['fly', 'middle'],
    ]],
    ['.skills-grid', [
      ['hop', 'pulse'], ['fly', 'early'], ['stomp', 'middle'], ['dodge', 'early'], ['hop', 'slide'],
    ]],
    ['.projects-grid', [
      ['walk', 'pair'], ['hop', 'late'], ['fly', 'slide'], ['stomp', 'pulse'], ['hop', 'seesaw'], ['fly', 'pair'],
    ]],
    ['.project-card:nth-child(3)', [
      ['dive', 'early'], ['hop', 'switch'], ['fly', 'pulse'], ['dodge', 'slide'], ['stomp', 'pair'], ['hop', 'chase'],
    ]],
    ['.project-card:nth-child(5)', [
      ['fly', 'seesaw'], ['dive', 'pair'], ['hop', 'weave'], ['stomp', 'slide'], ['dodge', 'seesaw'], ['fly', 'chase'],
    ]],
    ['.timeline', [
      ['hop', 'chase'], ['stomp', 'switch'], ['dive', 'switch'], ['fly', 'weave'],
      ['walk', 'finale'], ['dive', 'ripple'], ['fly', 'pair'],
    ]],
    ['.services-grid', [
      ['dive', 'weave'], ['fly', 'chase'], ['hop', 'finale'], ['dive', 'slide'],
      ['stomp', 'chase'], ['fly', 'ripple'], ['dodge', 'weave'],
    ]],
    ['.testimonial-quote', [
      ['fly', 'finale'], ['hop', 'switch'], ['dive', 'chase'], ['stomp', 'weave'],
      ['fly', 'weave'], ['dodge', 'ripple'], ['dive', 'finale'],
    ]],
    ['.contact-info', [
      ['stomp', 'clear'], ['stomp', 'opening'], ['dodge', 'clear'],
    ]],
  ];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const game = document.getElementById('gm-game');
  const toggle = document.getElementById('gm-toggle');
  const canvas = document.getElementById('gm-canvas');
  const ctx = canvas.getContext('2d');
  const pad = document.getElementById('gm-pad');
  const hud = document.getElementById('gm-hud');
  const score = document.getElementById('gm-score');
  const stage = document.getElementById('gm-stage');
  const goal = document.getElementById('gm-goal');
  const overlay = document.getElementById('gm-overlay');
  const resume = document.getElementById('gm-continue');
  const progress = game.querySelector('.gm-progress');
  const bars = levels.map(() => progress.appendChild(document.createElement('i')));
  const health = document.getElementById('gm-health');
  const hearts = game.querySelector('.gm-hearts');
  const lives = levels[levels.length - 1][1].map(() => hearts.appendChild(document.createElement('i')));
  const buttons = [...pad.querySelectorAll('button')];

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const smooth = t => t * t * (3 - 2 * t);

  let width, height, pixel, left, span, jumpHeight, floors, colors, outline;
  let player, bug, level, age, started, caught, particles;
  let previous, raf, returnY, destination, launchX, targetX;
  let round, motion, hazards, rewind, misses, dodgeAt, wave;
  const held = new Map();

  // Measure only when layout changes. Horizontal positions are fractions of
  // the track so rotating the phone keeps both characters in the same place.
  function layout() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pixel = height < 450 ? 2 : width < 800 || height < 650 ? 3 : 4;
    left = Math.round(width * 0.07) + 5 * pixel;
    span = width - left * 2;
    jumpHeight = clamp(height * 0.21, 55, 43 * pixel);
    const maxScroll = root.scrollHeight - height;
    floors = levels.map(([selector]) => {
      const el = document.querySelector(selector);
      const edge = el.getBoundingClientRect().top + window.scrollY - 10;
      const scroll = clamp(Math.round(edge - height * 0.64), 0, maxScroll);
      const night = !!el.closest('#work, #testimonial');
      return { scroll, y: Math.round(edge - scroll), night };
    });
    const style = getComputedStyle(root);
    const color = name => style.getPropertyValue('--' + name).trim();
    const dark = root.dataset.theme === 'dark';
    colors = {
      ink: color('ink'), paper: color('paper'), dark,
      k: dark ? color('dark-2') : color('ink'),
      s: dark ? color('ink-3') : color('ink-2'),
      w: dark ? color('ink') : color('paper'),
      r: color('gold'), d: color('gold-2'),
    };
    particles = [];
    draw();
  }

  const roundCount = () => levels[level][1].length;
  const cleared = () => caught !== null && round === roundCount() - 1;
  const bossFight = () => level === levels.length - 1;

  function updateScore() {
    const fixed = round + (caught === null ? 0 : 1);
    stage.textContent = level + 1;
    goal.textContent = roundCount();
    score.textContent = fixed;
    document.getElementById('gm-bugs').hidden = bossFight();
    document.getElementById('gm-boss').hidden = !bossFight();
    if (bossFight()) {
      const remaining = roundCount() - fixed;
      health.textContent = remaining + (remaining === 1 ? ' hit left' : ' hits left');
      lives.forEach((heart, i) => heart.classList.toggle('spent', i >= remaining));
    }
    bars.forEach((bar, i) => {
      bar.classList.toggle('fixed', i < level || (i === level && cleared()));
      bar.classList.toggle('current', i === level && !cleared());
    });
  }

  function reset() {
    release();
    level = round = 0;
    started = false;
    player = { x: 0.18, speed: 0, face: 1, jump: 0, stride: 0, land: 0 };
    particles = [];
    land();
  }

  function land() {
    age = rewind = misses = 0;
    dodgeAt = null;
    caught = null;
    player.jump = player.speed = 0;
    player.land = 0.16;
    launchX = player.x;
    player.face = launchX < 0.5 ? 1 : -1;
    targetX = player.face === 1 ? 0.895 : 0.105;
    const [movement, course] = levels[level][1][round];
    motion = movement;
    hazards = courses[course].map(spec => ({ ...spec }));
    wave = bossFight() ? { firedAt: null } : null;
    if (wave) hazards.push(wave);
    placeTargets();
    updateScore();
  }

  // The boss waits for the player to advance. Its second wave starts after
  // the opening spikes, leaving enough space to land between the two jumps.
  function placeWave() {
    const dir = Math.sign(targetX - launchX);
    const distance = (player.x - launchX) * dir;
    if (wave.firedAt === null && !bug.escaping && distance >= (round === 1 ? 0.32 : 0.08)) {
      wave.firedAt = age;
    }
    const travel = wave.firedAt === null ? 0 : (age - wave.firedAt) * waveSpeed;
    wave.x = targetX - dir * (0.13 + travel);
    wave.height = wave.firedAt !== null && wave.x > 0 && wave.x < 1 ? 1 : 0;
  }

  function placeTargets() {
    const phase = age * (1.5 + level * 0.21) + round;
    const range = motion === 'stomp' ? 0.038 : 0.034 + level * 0.005;
    const travel = reduced.matches || bossFight() ? 0 : Math.sin(phase) * range;
    let lift = 0;
    if (motion === 'hop') lift = Math.max(0, Math.sin(phase * 1.4)) * 0.68;
    if (motion === 'fly') lift = 0.78 + (reduced.matches ? 0 : Math.sin(phase * 1.4) * 0.12);
    if (motion === 'dive') lift = 0.52 + Math.sin(phase) * 0.45;
    bug = { x: targetX + travel, lift, flying: motion === 'fly' };
    if (motion === 'dodge') {
      const progress = dodgeAt === null || reduced.matches ? 1 : Math.min(1, (age - dodgeAt) / 0.9);
      bug.x = mix(launchX, targetX, smooth(progress));
      bug.lift = 4 * progress * (1 - progress);
      bug.escaping = progress < 1;
    }
    for (const h of hazards) {
      if (h === wave) {
        placeWave();
        continue;
      }
      const offset = h.slide && !reduced.matches ? h.slide * Math.sin(phase * 0.72 + h.at * 4) : 0;
      // Keep the spikes in place when a dodging bug reverses the route.
      h.x = mix(launchX, targetX, dodgeAt === null ? h.at + offset : 1 - h.at - offset);
      h.height = h.pulse ? clamp(0.85 + 2 * Math.sin(age * 2.2 + round + (h.phase || 0)), 0, 1) : 1;
    }
  }

  const trackX = position => left + position * span;
  const jumpArc = () => 4 * player.jump * (1 - player.jump);
  const finished = () => bossFight() && cleared();
  function burst(x, y, count) {
    if (reduced.matches) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (10 + Math.random() * 44) * pixel;
      particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 22 * pixel,
        size: pixel * (0.7 + Math.random()), color: [colors.r, colors.w, colors.k][i % 3],
        life: 0.28 + Math.random() * 0.32,
      });
    }
  }

  function jump() {
    if (player.jump || caught !== null || rewind) return;
    player.jump = 0.001;
    burst(trackX(player.x), floors[level].y, 6);
  }

  // The capture animation and camera descent are one short transition.
  const dropDelay = 0.36;
  const dropDuration = 0.72;
  const jumpDuration = 0.94;
  const retryDuration = 0.46;
  const retreatDuration = 0.9;
  // Keep the jump window consistent across screen sizes. A few misses
  // shrink this crossing's spikes until the player reaches the next bug.
  const runSpeed = 0.255; // fraction of the track per second
  const waveSpeed = 0.17;
  const spikeWidth = () => span * (misses >= 3 ? 0.065 : level < 3 ? 0.085 : 0.095);
  const spikeHeight = h => h.height * jumpHeight * (level < 3 || misses >= 3 ? 0.22 : 0.27);
  const bossUnit = () => Math.round(Math.min(2 * pixel, jumpHeight / 20, span / 52));

  function transitionDuration() {
    if (reduced.matches) return dropDelay;
    if (bossFight()) return retreatDuration;
    return cleared() ? dropDelay + dropDuration : dropDelay;
  }

  function step(dt) {
    if (!rewind) age += dt;
    player.land = Math.max(0, player.land - dt);
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 145 * pixel * dt;
      p.life -= dt;
    }
    particles = particles.filter(p => p.life > 0);

    if (rewind) {
      rewind = Math.max(0, rewind - dt);
      if (!rewind) {
        player.x = launchX;
        player.jump = 0;
        player.land = 0.16;
        if (bossFight()) {
          wave.firedAt = null;
          placeWave();
        }
      }
      return;
    }

    if (caught !== null) {
      caught += dt;
      if (finished()) {
        if (caught >= 0.7) showOverlay();
      } else if (caught >= transitionDuration()) {
        if (cleared()) {
          level++;
          round = 0;
        } else round++;
        player.x = targetX;
        land();
        burst(trackX(player.x), floors[level].y, 8);
      }
      return;
    }

    placeTargets();
    const direction = Number(held.has('right')) - Number(held.has('left'));
    if (destination !== null) {
      const distance = destination.x - player.x;
      player.speed = Math.sign(distance) * Math.min(runSpeed, Math.abs(distance) / dt);
      // Time a tap above the track so the jump peaks near the chosen point.
      if (destination.high && Math.abs(distance) < runSpeed * jumpDuration / 2) {
        jump();
        destination.high = false;
      }
      if (Math.abs(distance) < 0.002) destination = null;
    } else {
      player.speed = mix(player.speed, direction * runSpeed, Math.min(1, dt * 22));
      if (Math.abs(player.speed) < 0.005) player.speed = 0;
    }
    player.x = clamp(player.x + player.speed * dt, 0, 1);
    if (player.speed) {
      player.face = Math.sign(player.speed);
      player.stride += Math.abs(player.speed) * dt * 32;
    }
    if (player.jump) {
      player.jump += dt / jumpDuration;
      if (player.jump >= 1) {
        player.jump = 0;
        player.land = 0.15;
        burst(trackX(player.x), floors[level].y, 5);
      }
    }
    const air = jumpArc() * jumpHeight;
    const feet = span * 0.016;
    if (hazards.some(h => spikeHeight(h) > air + 2 &&
        Math.abs(h.x - player.x) * span < feet + spikeWidth() * 0.42)) {
      misses++;
      rewind = retryDuration;
      player.speed = 0;
      destination = null;
      burst(trackX(player.x), floors[level].y, 16);
      return;
    }
    if (motion === 'dodge' && dodgeAt === null && Math.abs(player.x - targetX) <= 0.12) {
      // The far end becomes the checkpoint, even if the return trip takes retries.
      dodgeAt = age;
      [launchX, targetX] = [targetX, launchX];
      if (bossFight()) wave.firedAt = null;
      destination = null;
      placeTargets();
      return;
    }
    if (bug.escaping) return;
    const size = bossFight() ? bossUnit() : pixel;
    const canCatch = motion === 'stomp' || bossFight()
      ? player.jump > 0.5 && air <= size * 13
      : Math.abs(bug.lift * jumpHeight - air - pixel * 3) < pixel * 14;
    const reach = bossFight() ? size * 7 + pixel * 6 : pixel * 15;
    if (canCatch && Math.abs(bug.x - player.x) * span < Math.min(reach, span * 0.115)) {
      caught = 0;
      player.speed = 0;
      destination = null;
      burst(trackX(bug.x), floors[level].y - bug.lift * jumpHeight - size * 7, bossFight() ? 46 : 28);
      updateScore();
    }
  }

  // Small, original pixel sprites. Keep the visor, feet and wings separate
  // so they can move independently of the body.
  const bot = [
    '.......kkk.......',
    '.......krk.......',
    '........k........',
    '...kkkkkkkkkkk...',
    '..kwwwwwwwwwssk..',
    '.kwwkkkkkkkkkswk.',
    '.kwkkkkkkkkkkksk.',
    'kkwkkkkkkkkkkkskk',
    'krwkkkkkkkkkkksrk',
    'krwkkkkkkkkkkksrk',
    'kkwwkkkkkkkkksskk',
    '.kswwwwwwwwwwssk.',
    '..kkkkkkkkkkkkk..',
    '....krrrrrrrk....',
    '...kkrrrwwrrkk...',
    '...kkkkkkkkkkk...',
  ];
  const beetle = [
    '..kk.......kk..',
    '....k.....k....',
    '...kkkkkkkkk...',
    '..krrrrkrrrrk..',
    '.krwwrrkrrrrrk.',
    '.krkkkkkkkkkrk.',
    'krkkkkkkkkkkkrk',
    'krkkwwkkkwwkkrk',
    'krkkwwkkkwwkkrk',
    '.krkkkkkkkkkrk.',
    '..kkkkkkkkkkk..',
  ];
  const crown = [
    '....k....',
    'k..krk..k',
    'krkrrrkrk',
    'krrrwrrrk',
    'kkkkkkkkk',
  ];

  function rect(x, y, w, h, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  }

  function sprite(rows) {
    // A light pixel border keeps dark outlines visible over the project cards.
    if (outline) {
      rows.forEach((row, y) => {
        const first = row.indexOf('k');
        rect(first - 1, y - 1, row.lastIndexOf('k') - first + 3, 3, colors.w);
      });
    }
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== '.') rect(x, y, 1, 1, colors[row[x]]);
      }
    });
  }

  function drawBot(x, y, air, t) {
    const { k, w, r } = colors;
    const run = player.speed && !air ? Math.round(Math.sin(player.stride) * 2) : 0;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(pixel * player.face, pixel);
    ctx.translate(-8, -19);
    const bounce = reduced.matches ? 0 : Math.round(Math.sin(t * 3) * 0.65);
    const squat = reduced.matches ? 0 : Math.round(player.land * 12);
    for (const side of [-1, 1]) {
      const foot = 7 + side * (3 + (air ? 2 : run));
      const lift = air ? (side === 1 ? 2 : 0) : (run * side > 0 ? 1 : 0);
      if (outline) rect(foot - 1, 15 - lift, 6, 4, w);
      rect(foot, 15 - lift, 3, 4, k);
      rect(foot, 17 - lift, 4, 2, k);
      rect(foot, 16 - lift, 2, 1, r);
      const hand = 7 + side * (6 + (air ? 2 : 0)) - run;
      const handY = air ? 10 : 13 + squat;
      if (outline) rect(hand - 1, handY - 1, 5, 5, w);
      rect(hand, handY, 3, 3, k);
      rect(hand + 1, handY, 1, 2, w);
    }
    ctx.translate(0, squat + (air ? -1 : bounce));
    sprite(bot);
    const blink = t % 3.6 > 3.42;
    for (const eye of [6, 11]) rect(eye, blink ? 8 : 7, 2, blink ? 1 : 3, w);
    ctx.restore();
  }

  function drawBug(x, y, t, airborne = false) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    const unit = bossFight() ? bossUnit() : pixel;
    ctx.scale(unit, unit);
    ctx.translate(-7, -13);
    const wing = Math.round(Math.sin(t * 28));
    const legColor = outline ? colors.w : colors.k;
    for (const side of [-1, 1]) {
      const leg = 7 + side * 4;
      rect(leg + side * wing, 10, 1, 3, legColor);
      rect(leg + side * (1 + wing), 12, 1, 1, legColor);
      if (bug.lift || airborne) {
        const flap = side === 1 ? 12 : -3;
        rect(flap, 2 + wing, 6, 3, colors.k);
        rect(flap + 1, 1 + wing, 5, 3, colors.w);
      } else {
        rect(side === 1 ? 14 : -1, 6 + wing, 2, 1, legColor);
      }
    }
    sprite(beetle);
    if (bossFight()) {
      ctx.translate(3, -4);
      sprite(crown);
    }
    ctx.restore();
  }

  // A ragged underside of falling pixels makes each ledge break up as the
  // player passes through it. The top always lines up with the page element.
  function drawTrack(y, t, drop, stage = level) {
    const { k, r, s, w, d } = colors;
    const unit = pixel;
    const length = Math.round((span / unit + 14) / 4) * 4;
    const start = Math.round((width - length * unit) / 2);
    ctx.save();
    ctx.translate(start, Math.round(y));
    ctx.scale(unit, unit);
    ctx.globalAlpha = 1 - drop;
    for (let i = 0; i < length; i += 4) {
      const seed = Math.sin(i * i + i * 74 + stage * 13);
      const dy = Math.floor(drop * drop * (38 + seed * 31));
      rect(i, dy, 4, 4, k);
      rect(i, dy, 4, 1, r);
      rect(i, dy + 1, 4, 1, d);
      if (seed > 0.1) rect(i, dy + 4, 4, 1 + Math.floor(seed * 3), k);
      if (seed > 0.82) rect(i + 1, dy + 5, 2, 1, s);
      if (seed < -0.4) {
        const fall = (t * 3 + i * 7) % 15;
        ctx.globalAlpha = (1 - fall / 15) * (1 - drop);
        rect(i, dy + 6 + Math.floor(fall), 1, 1, seed < -0.8 ? r : k);
        ctx.globalAlpha = 1 - drop;
      }
    }
    if (drop === 0) {
      for (const side of [0, 1]) {
        ctx.save();
        ctx.translate(side ? length : 0, 0);
        ctx.scale(side ? -1 : 1, 1);
        rect(0, -1, 7, 5, k);
        rect(1, 0, 5, 2, w);
        rect(2, -5, 3, 4, k);
        rect(2, -5, 3, 2, r);
        if (width >= 600) {
          rect(10, -2, 4, 2, k);
          rect(12, -4, 2, 2, k);
          rect(14, -5, 2, 2, r);
          rect(17, -1, 2, 1, s);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawSpikes(h, y) {
    if (h === wave && !h.height) return;
    const x = Math.round(trackX(h.x));
    const width = Math.round(spikeWidth());
    const rise = Math.round(spikeHeight(h));
    const edge = outline ? colors.w : colors.k;
    const left = x - Math.round(width / 2);
    rect(left - 2, y, width + 4, pixel * 2, edge);
    if (h.pulse) {
      rect(left, y + 1, width, pixel, colors.r);
    }
    // The coloured tips sink completely into the ledge when it is safe.
    const count = Math.max(2, Math.round(width / (pixel * 7)));
    const w = Math.floor(width / count);
    for (let i = 0; i < count; i++) {
      const base = left + i * w;
      for (let row = 0; row < 5; row++) {
        const inset = Math.floor(row * w / 10);
        const bottom = Math.round(row * rise / 5);
        const rowHeight = Math.round((row + 1) * rise / 5) - bottom;
        rect(base + inset, y - bottom - rowHeight, w - inset * 2, rowHeight, edge);
        if (row < 4) rect(base + inset + 1, y - bottom - rowHeight, w - 2 * inset - 2, rowHeight, colors.r);
      }
    }
  }

  // A pulsing trail points towards the next bug and recedes as you run.
  function drawTrail(y, t) {
    const dir = Math.sign(targetX - launchX);
    const distance = Math.abs(targetX - launchX) * span;
    const gap = Math.min(8 * pixel, distance / 8);
    ctx.save();
    for (let i = -1; i <= 1; i++) {
      const x = trackX((launchX + targetX) / 2) + i * gap * dir;
      const ahead = (x - trackX(player.x)) * dir;
      if (ahead < 10 * pixel || Math.abs(x - trackX(bug.x)) < 12 * pixel) continue;
      ctx.globalAlpha = reduced.matches ? 0.8 : 0.65 + Math.sin(t * 6 - i) * 0.3;
      for (let j = -2; j <= 2; j++) {
        rect(Math.round(x - Math.abs(j) * pixel * dir), y - (8 + j) * pixel, pixel * 2, pixel, colors.r);
      }
    }
    ctx.restore();
  }

  function drawSparkles(x, y, t) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const flicker = Math.sin(t * 4 + i * 2);
      const dx = Math.round(x + (i % 2 ? -1 : 1) * (12 + i) * pixel);
      const dy = Math.round(y - (4 + i * 3 + flicker) * pixel);
      ctx.globalAlpha = 0.72 + flicker * 0.28;
      const size = Math.max(1, Math.round(pixel * (0.85 + 0.3 * flicker)));
      rect(dx - size, dy, size * 3, size, colors.r);
      rect(dx, dy - size, size, size * 3, colors.r);
    }
    ctx.restore();
  }

  function label(text, x, y, accent = false) {
    ctx.save();
    ctx.font = 'bold 12px "DM Mono", monospace';
    ctx.textAlign = 'center';
    const half = Math.ceil(ctx.measureText(text).width / 2) + 12;
    x = clamp(Math.round(x), half + 4, width - half - 4);
    ctx.translate(x, Math.round(y));
    ctx.fillStyle = accent ? colors.r : colors.ink;
    ctx.beginPath();
    ctx.roundRect(-half, -32, half * 2, 26, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-5, -7);
    ctx.lineTo(5, -7);
    ctx.lineTo(0, -2);
    ctx.fill();
    ctx.fillStyle = accent ? colors.k : colors.paper;
    ctx.fillText(text, 0, -15);
    ctx.restore();
  }

  function bossHint(x, y) {
    if (bug.escaping) return;
    const approaching = wave.firedAt === null || (wave.x - player.x) * (targetX - launchX) > 0;
    let hint = 'Land on me!';
    if (motion === 'dodge' && dodgeAt === null) hint = 'I dodge once!';
    else if (approaching) hint = 'Jump the wave!';
    label(hint, x, y - bossUnit() * 18 - 8, true);
  }

  function draw() {
    const floor = floors[level];
    const next = floors[level + 1];
    const t = reduced.matches ? 0 : age;
    const drop = cleared() && next ? clamp((caught - dropDelay) / dropDuration, 0, 1) : 0;
    const scroll = drop ? mix(floor.scroll, next.scroll, smooth(drop)) : floor.scroll;
    const night = drop > 0.5 ? next.night : floor.night;
    game.classList.toggle('gm-night', night);
    outline = colors.dark || night;
    if (Math.abs(window.scrollY - scroll) >= 0.5) window.scrollTo(0, Math.round(scroll));
    ctx.clearRect(0, 0, width, height);
    const y = floor.y;
    const pickup = caught === null ? 0 : smooth(Math.min(caught / dropDelay, 1));
    const x = trackX(mix(player.x, targetX, pickup));
    const bx = trackX(bug.x);
    const by = y - bug.lift * jumpHeight;
    const air = jumpArc() * jumpHeight;
    const falling = drop ? Math.sin(Math.PI * drop) : 0;
    let py = y - air * (1 - pickup);
    if (drop) {
      py = mix(y, next.y, drop) - falling * height * 0.14;
      drawTrack(next.y + (height - next.y) * (1 - smooth(drop)), t, 0, level + 1);
    }
    if (drop < 0.55) drawTrack(y, t, drop / 0.55);

    if (caught === null) {
      if (!hazards.length || (bossFight() && wave.firedAt === null && hazards.length === 1)) drawTrail(y, t);
      for (const h of hazards) drawSpikes(h, y);
      drawSparkles(bx, by, t);
      drawBug(bx, by, t);
      if (rewind) {
        label('Try again', x, py - pixel * 21, true);
      } else if (!started) {
        label('YOU', x, y - pixel * 21);
        label('Catch me!', bx, by - pixel * 15, true);
      } else if (level === 1 && round === 0 && !air && player.x > 0.6) {
        label('Jump over', trackX(hazards[0].x), y - spikeHeight(hazards[0]) - 12, true);
      } else if (misses >= 2 && !air && hazards.some(h =>
        h.height && (h.x - player.x) * player.face > 0 &&
        (h.x - player.x) * player.face < (h === wave ? runSpeed + waveSpeed : runSpeed) * 0.56)) {
        label('Jump!', x, y - pixel * 21, true);
      } else if (bossFight()) {
        bossHint(bx, by);
      } else if (motion === 'dodge' && dodgeAt === null) {
        label('I dodge once!', bx, by - pixel * 15, true);
      } else if (dodgeAt !== null && age - dodgeAt < 2) {
        label('Back here!', bx, by - pixel * 15, true);
      } else if (motion === 'stomp' && !air) {
        label('Land on me!', bx, by - pixel * 22, true);
      } else if (bug.flying && !air) {
        label('Jump!', bx, by - pixel * 15, true);
      }
    } else if (bossFight() && !finished() && !reduced.matches) {
      const leap = caught / retreatDuration;
      drawBug(trackX(mix(targetX, launchX, smooth(leap))), y - 4 * leap * (1 - leap) * jumpHeight, t, true);
    }
    if (caught !== null && caught < dropDelay) {
      const rise = reduced.matches ? 0 : caught / dropDelay;
      py -= Math.sin(rise * Math.PI) * pixel * 4;
      label(bossFight() ? 'HIT!' : '+1 FIXED', x, y - air - pixel * (22 + rise * 7), true);
    }
    drawBot(x, py, (air && pickup < 1) || drop, t);
    for (const p of particles) {
      ctx.globalAlpha = Math.min(1, p.life * 5);
      rect(p.x, p.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = Math.max(0, (now - previous) / 1000);
    previous = now;
    if (dt > 0) step(Math.min(dt, 0.05));
    draw();
    if (overlay.hidden) raf = requestAnimationFrame(frame);
  }

  function nudge(move, from) {
    const distance = Math.min(0.08, 42 / span);
    destination = { x: clamp(from + (move === 'left' ? -distance : distance), 0, 1) };
  }

  function press(move, down) {
    if (down) {
      if (!overlay.hidden) return;
      started = true;
      if (move !== 'jump') destination = null;
      held.set(move, player.x);
      if (move === 'jump') jump();
    } else {
      // A quick tap can begin and end between two animation frames.
      const from = held.get(move);
      if (from === undefined) return;
      held.delete(move);
      if (move !== 'jump' && !rewind && caught === null && Math.abs(player.x - from) * span < 12) {
        nudge(move, from);
      }
    }
    for (const button of buttons) {
      button.classList.toggle('pressed', held.has(button.dataset.move));
    }
  }

  function release() {
    for (const move of held.keys()) press(move, false);
    destination = null;
  }

  function showOverlay() {
    const won = finished();
    cancelAnimationFrame(raf);
    release();
    overlay.hidden = false;
    pad.inert = hud.inert = true;
    document.getElementById('gm-message').innerHTML = won ? 'Boss <em>defeated!</em>' : 'Game <em>paused</em>';
    const status = bossFight() ? 'Boss · ' + health.textContent : score.textContent + '/' + roundCount() + ' bugs';
    document.getElementById('gm-result').textContent = won
      ? 'All ' + levels.length + ' stages cleared'
      : 'Stage ' + (level + 1) + ' · ' + status;
    resume.textContent = won ? 'Play again' : 'Resume';
    resume.focus();
  }

  function play() {
    overlay.hidden = true;
    pad.inert = hud.inert = false;
    canvas.focus({ preventScroll: true });
    previous = performance.now();
    raf = requestAnimationFrame(frame);
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    returnY = window.scrollY;
    root.classList.add('gm-active');
    game.showModal();
    reset();
    layout();
    play();
  });

  function exit() {
    cancelAnimationFrame(raf);
    release();
    game.close();
    root.classList.remove('gm-active');
    window.scrollTo({ top: returnY, behavior: 'instant' });
    toggle.focus({ preventScroll: true });
  }

  document.getElementById('gm-exit').addEventListener('click', exit);
  document.getElementById('gm-back').addEventListener('click', exit);
  game.addEventListener('cancel', e => { e.preventDefault(); exit(); });
  document.getElementById('gm-pause').addEventListener('click', showOverlay);
  resume.addEventListener('click', () => {
    if (finished()) reset();
    play();
  });

  const keys = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'jump', Space: 'jump', KeyW: 'jump',
  };
  game.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyP' && !e.repeat) {
      if (overlay.hidden) showOverlay();
      else if (!finished()) play();
      return;
    }
    const move = keys[e.code];
    if (!move || !overlay.hidden || (e.code === 'Space' && e.target !== canvas)) return;
    e.preventDefault();
    if (!e.repeat) press(move, true);
  });
  game.addEventListener('keyup', e => {
    if (keys[e.code]) press(keys[e.code], false);
  });

  for (const button of buttons) {
    const move = button.dataset.move;
    button.addEventListener('pointerdown', e => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      press(move, true);
    });
    button.addEventListener('lostpointercapture', () => press(move, false));
    button.addEventListener('click', e => {
      if (e.detail) return;
      if (move === 'jump') jump();
      else nudge(move, player.x);
      started = true;
    });
  }

  // A click anywhere on the stage also works as a movement target.
  canvas.addEventListener('pointerdown', e => {
    if (caught !== null || rewind) return;
    started = true;
    destination = {
      x: clamp((e.clientX - left) / span, 0, 1),
      high: e.clientY < floors[level].y - pixel * 15,
    };
  });
  window.addEventListener('resize', () => { if (game.open) layout(); });
  document.fonts.ready.then(() => { if (game.open) layout(); });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.open && overlay.hidden) showOverlay();
  });

  // Leave footer links unobstructed.
  new IntersectionObserver(([entry]) => {
    toggle.hidden = !game.open && entry.isIntersecting;
  }).observe(document.querySelector('footer'));
})();
