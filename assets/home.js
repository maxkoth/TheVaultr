// Two looping scenes: the hero's scan and the bulk-scan tile. Every movement is a keyframed function of loop time
// (Web Animations, transform and opacity only), so nothing runs per frame and pausing is one call.
(() => {
  const hero = document.querySelector('[data-scan]');
  const bulk = document.querySelector('[data-bulk]');
  if (!hero || !hero.animate) return;
  const $ = (root, sel) => root.querySelector(sel);
  const $$ = (root, sel) => [...root.querySelectorAll(sel)];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const linearOk = CSS.supports('animation-timing-function', 'linear(0, 1)');

  // ---- Motion vocabulary. A move is { ease, d } with d in seconds.
  const move = (ease, d) => ({ ease, d });
  const spring = (response, damping) => {
    const w = (2 * Math.PI) / response, wd = w * Math.sqrt(1 - damping ** 2);
    const at = (t) => 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t));
    let end = 0;
    for (let t = 0; t < 4; t += 1 / 240) if (Math.abs(1 - at(t)) > 0.001) end = t;
    const pts = Array.from({ length: 48 }, (_, i) => at((i / 48) * end).toFixed(4));
    return move(linearOk ? `linear(${pts}, 1)` : 'cubic-bezier(.23, 1, .32, 1)', end);
  };
  const out = (d) => move('cubic-bezier(.23, 1, .32, 1)', d);
  const CUT = move('linear', 0.001);
  const TOSS = spring(0.46, 0.8), POP = spring(0.36, 0.76), SETTLE = spring(0.42, 0.8), DIGIT = spring(0.36, 0.86);
  // A press absorbed by a stiff, lightly damped spring: in by `depth`, a little past, still.
  const knock = (depth, lasts = 0.34) => {
    const w = (2 * Math.PI) / 0.2, wd = w * Math.sqrt(0.75), peak = Math.exp((-0.5 * w * Math.PI) / (2 * wd));
    return { d: lasts, draw: (t) => ({ transform: `scale(${(1 - (depth * Math.exp(-0.5 * w * t) * Math.sin(wd * t)) / peak).toFixed(4)})` }) };
  };

  // ---- A scene: animations that share one loop and one playhead.
  const scene = (loop, playhead = 0) => {
    const all = [];
    let held = playhead * 1000;
    return {
      // steps: [time, state, move]. Each state holds until the next step; the last must equal the first.
      run(el, first, steps) {
        const keys = [{ ...first, offset: 0 }];
        const put = (t, state, easing = 'linear') => keys.push({ ...state, easing, offset: Math.min(1, Math.max(t / loop, keys[keys.length - 1].offset)) });
        let state = first;
        for (const [t, next, m] of steps) {
          put(t, state, m.ease);
          if (m.draw) for (let i = 1; i < 24; i += 1) put(t + (i / 24) * m.d, m.draw((i / 24) * m.d));
          put(t + m.d, next);
          state = next;
        }
        keys.push({ ...state, offset: 1 });
        const a = el.animate(keys, { duration: loop * 1000, iterations: Infinity });
        a.pause();
        all.push(a);
      },
      play() { if (all.length && all[0].playState === 'paused') { const now = document.timeline.currentTime; for (const a of all) a.startTime = now - held; } },
      pause() { if (all.length && all[0].playState !== 'paused') { held = all[0].currentTime; for (const a of all) a.pause(); } },
      seek(s) { held = s * 1000; for (const a of all) { a.pause(); a.currentTime = held; } },
      clear() { for (const a of all) a.cancel(); all.length = 0; },
      loop,
    };
  };

  // ---- Rolling total: digits that change slide out as their replacements slide in, rightmost first.
  const money = (cents) => (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  const rollTotal = (sc, host, cents, changes, reset) => {
    const texts = cents.map(money), n = Math.max(...texts.map((s) => s.length)), rows = texts.map((s) => s.padStart(n));
    const row = document.createElement('span'), sign = document.createElement('span');
    row.className = 'roll'; sign.textContent = '$'; row.append(sign); host.append(row);
    const LOW = { transform: 'translateY(38%) scale(.94)', opacity: 0 }, HIGH = { transform: 'translateY(-38%) scale(.94)', opacity: 0 }, ON = { transform: 'translateY(0) scale(1)', opacity: 1 };
    for (let col = 0; col < n; col += 1) {
      const glyphs = rows.map((r) => r[col]);
      if (glyphs.every((g) => g === '.')) { const dot = document.createElement('span'); dot.textContent = '.'; row.append(dot); continue; }
      const cell = document.createElement('span');
      cell.className = 'roll__cell';
      if (glyphs.includes(',')) cell.style.width = '.24em';
      row.append(cell);
      const lag = (n - 1 - col) * 0.026;
      for (let k = 0; k < rows.length;) {
        let end = k + 1;
        while (end < rows.length && glyphs[end] === glyphs[k]) end += 1;
        if (glyphs[k] !== ' ') {
          const el = document.createElement('span');
          el.textContent = glyphs[k];
          cell.append(el);
          const last = end === rows.length, leave = (last ? reset : changes[end - 1]) + lag;
          if (k === 0 && last) el.style.opacity = 1;
          else if (k === 0) sc.run(el, ON, [[leave, HIGH, out(0.18)], [reset + lag, ON, DIGIT]]);
          else sc.run(el, LOW, [[changes[k - 1] + lag, ON, DIGIT], [leave, last ? LOW : HIGH, out(0.18)], ...(last ? [] : [[leave + 0.19, LOW, CUT]])]);
        }
        k = end;
      }
    }
    // Empty places on the left close up, and the row stays centred. On a reset, the sign waits for the digits to clear.
    const slim = rows[rows.length - 1];
    const empty = rows.map((r) => { const blank = r.length - r.trimStart().length, commas = [...slim.slice(0, blank)].filter((g) => g === ',').length; return [blank - commas, commas]; });
    const at = ([d, c], f) => ({ transform: `translateX(calc(${d * f} * (1ch - .06em) + ${(c * f * 0.24).toFixed(3)}em))` });
    for (const [el, f] of [[sign, 1], [row, -0.5]]) {
      const steps = [];
      for (let k = 1; k < rows.length; k += 1) if (`${empty[k]}` !== `${empty[k - 1]}`) steps.push([changes[k - 1], at(empty[k], f), POP]);
      if (steps.length) sc.run(el, at(empty[0], f), [...steps, [reset + 0.17, at(empty[0], f), SETTLE]]);
    }
  };

  // ---- Hero. Beats in seconds, from when a card starts to arrive.
  const READ = 0.62, FOUND = 1.32, LEAVE = FOUND + 3, BEAT = LEAVE + 0.1;
  const buildHero = () => {
    const cards = $$(hero, '[data-card]'), results = $$(hero, '[data-result]');
    const starts = cards.map((_, i) => i * BEAT), reset = starts[starts.length - 1] + BEAT;
    const sc = scene(reset + 0.75, READ); // First paint is card one at rest, so the loop joins there.
    const each = (steps) => starts.flatMap((s) => steps.map(([t, state, m]) => [s + t, state, m]));
    const pose = (x, y, r, k) => ({ transform: `translateX(${x}%) translateY(${y}%) rotate(${r}deg) scale(${k})` });
    const below = pose(0, 92, 3, 1.05), rest = pose(0, 0, 0, 1);
    cards.forEach((card, i) => {
      const s = starts[i], gone = s + LEAVE + 0.37;
      sc.run(card, below, [[s, rest, TOSS], [s + LEAVE, pose(0, -0.5, 0, 1.03), out(0.06)], [s + LEAVE + 0.06, pose(128, -3, 5, 1.03), move('cubic-bezier(.77, 0, .175, 1)', 0.3)], [gone, below, CUT]]);
      sc.run(card, { opacity: 0 }, [[s, { opacity: 1 }, out(0.1)], [s + FOUND + 0.02, { opacity: 0.5 }, out(0.22)], [s + LEAVE, { opacity: 1 }, out(0.12)], [gone, { opacity: 0 }, CUT]]);
    });
    sc.run($(hero, '[data-stack]'), { transform: 'scale(1)' }, each([[FOUND, { transform: 'scale(1)' }, knock(0.03)]]));

    const ambient = move('cubic-bezier(.32, .72, 0, 1)', 0.34);
    $$(hero, '[data-tint]').forEach((el, i) => sc.run(el, { opacity: 0 }, i === 0
      ? [[0, { opacity: 1 }, ambient], [BEAT - 0.05, { opacity: 0 }, ambient]]
      : [[starts[i] - 0.05, { opacity: 1 }, ambient], [starts[i] + BEAT - 0.05, { opacity: 0 }, ambient]]));
    $$(hero, '[data-glow]').forEach((el, i) => sc.run(el, { opacity: 0 }, [[starts[i] + FOUND, { opacity: 0.62 }, out(0.16)], [starts[i] + FOUND + 0.16, { opacity: 0 }, move('cubic-bezier(.33, 0, .67, 1)', 0.9)]]));

    const beam = $(hero, '[data-beam]'), top = { transform: 'translateY(-100%)' };
    sc.run(beam, top, each([[READ, { transform: 'translateY(240%)' }, move('cubic-bezier(.45, 0, .55, 1)', FOUND - READ)], [LEAVE, top, CUT]]));
    sc.run(beam, { opacity: 0 }, each([[READ, { opacity: 1 }, move('linear', 0.12)], [FOUND - 0.12, { opacity: 0 }, move('linear', 0.12)]]));

    results.forEach((result, i) => {
      const [name, price] = result.children, s = starts[i];
      for (const [el, t, from] of [[price, 0.04, 'translateY(20%) scale(.88)'], [name, 0.08, 'translateY(40%) scale(.97)']]) {
        const off = { transform: from, opacity: 0 };
        sc.run(el, off, [[s + FOUND + t, { transform: 'translateY(0) scale(1)', opacity: 1 }, POP], [s + LEAVE, { transform: 'translateY(-8%) scale(1)', opacity: 0 }, out(0.18)], [s + LEAVE + 0.2, off, CUT]]);
      }
    });
    let sum = 0;
    rollTotal(sc, $(hero, '[data-total]'), [0, ...results.map((r) => (sum += +r.dataset.cents))], starts.map((s) => s + FOUND + 0.6), reset);
    return sc;
  };

  // ---- Bulk tile: one pass of light down the spread, a price on every card it reads.
  const buildBulk = () => {
    const cards = $$(bulk, '[data-cents]'), END = 5.4, sc = scene(6.1), read = (i) => 0.95 + Math.floor(i / 3) * 0.36 + (i % 3) * 0.07;
    const beam = $(bulk, '[data-beam]');
    sc.run(beam, { transform: 'translateY(-60%)' }, [[0.6, { transform: 'translateY(330%)' }, move('cubic-bezier(.4, 0, .6, 1)', 1.7)], [3, { transform: 'translateY(-60%)' }, CUT]]);
    sc.run(beam, { opacity: 0 }, [[0.6, { opacity: 1 }, move('linear', 0.2)], [2, { opacity: 0 }, move('linear', 0.3)]]);
    cards.forEach((card, i) => {
      const [, shade, price] = card.children, t = read(i);
      sc.run(card, { transform: 'scale(1)' }, [[t, { transform: 'scale(1)' }, knock(0.06)]]);
      sc.run(shade, { opacity: 0 }, [[t, { opacity: 0.42 }, out(0.2)], [END, { opacity: 0 }, out(0.3)]]);
      const off = { transform: 'translateY(30%) scale(.8)', opacity: 0 };
      sc.run(price, off, [[t + 0.03, { transform: 'translateY(0) scale(1)', opacity: 1 }, POP], [END, { transform: 'translateY(-10%) scale(1)', opacity: 0 }, out(0.18)], [END + 0.2, off, CUT]]);
    });
    let sum = 0;
    const rows = cards.map((c) => (sum += +c.dataset.cents)).filter((_, i) => i % 3 === 2);
    rollTotal(sc, $(bulk, '[data-total]'), [0, ...rows], rows.map((_, i) => read(i * 3 + 2) + 0.2), END);
    return sc;
  };

  // ---- Playback: only while visible, and never against the reader's wishes.
  const toggle = document.querySelector('[data-toggle]');
  const stage = [{ root: hero, build: buildHero }, { root: bulk, build: buildBulk }].filter((s) => s.root);
  let stopped = false;
  const sync = () => stage.forEach((s) => s.scene && (s.seen && !document.hidden && !stopped ? s.scene.play() : s.scene.pause()));
  const flip = () => { stopped = !stopped; toggle.textContent = stopped ? 'Play demo' : 'Pause demo'; toggle.classList.toggle('is-shown', stopped); sync(); };
  const setUp = () => stage.forEach((s) => {
    if (still.matches) { s.scene?.clear(); s.scene = null; s.root.classList.remove('is-live'); $(s.root, '.roll')?.remove(); return; }
    if (s.scene) return;
    s.root.classList.add('is-live');
    s.scene = s.build();
    sync();
  });
  const watch = new IntersectionObserver((es) => { for (const e of es) stage.find((s) => s.root === e.target).seen = e.isIntersecting; sync(); });
  stage.forEach((s) => watch.observe(s.root));
  document.addEventListener('visibilitychange', sync);
  hero.addEventListener('click', flip);
  toggle.addEventListener('click', flip);
  still.addEventListener('change', setUp);
  window.vaultrDemo = { seek: (i, t) => stage[i].scene?.seek(t), loop: (i) => stage[i].scene?.loop };

  Promise.all([...$$(hero, '[data-card] img').map((img) => img.decode().catch(() => {})), document.fonts.load('400 24px Geist', '$0.'), document.fonts.load('600 64px Geist', '$0.')]).then(setUp);
})();
