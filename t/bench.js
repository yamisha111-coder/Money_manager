'use strict';
// Стенд: приложение с выдуманными записями в нескольких рамках, прокрутка по заданным точкам.
const Q = new URLSearchParams(location.search);
const g = (k, d) => Q.get(k) ?? d;
const W = +g('w', 360), H = +g('h', 780), SC = +g('s', .5), DARK = g('dark', '0') === '1';
const MODE = g('m', 'grid');
const STAGE = document.createElement('div');
{ const host = document.getElementById('stage'), root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = '<style>.cell{position:absolute;overflow:hidden;background:#fff}iframe{border:0;transform-origin:0 0;display:block}.stage{position:relative;width:100vw;height:100vh;overflow:hidden}</style>';
  STAGE.className = 'stage'; root.append(STAGE); }
const wait = ms => new Promise(r => setTimeout(r, ms));
const raf = () => new Promise(r => requestAnimationFrame(r));

function demo() {
  const pad = n => String(n).padStart(2, '0'), now = new Date();
  const day = (m, d) => { const x = new Date(now.getFullYear(), now.getMonth() + m, d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
  const tx = []; let n = 0;
  const put = (type, cat, amount, date, acc = 'card') => tx.push({ id: 'demo' + (++n), type, cat, amount: amount * 100, acc, date, note: '', created: 1e12 + n });
  const months = { 0: { food: 21400, home: 15200, cafe: 9800, transport: 5600, clothes: 7300, fun: 4100, subs: 1500 },
    '-1': { food: 18900, home: 15200, cafe: 14300, transport: 4900, health: 6200, gifts: 3000, phone: 900 } };
  for (const m of [0, -1]) {
    for (const [c, v] of Object.entries(months[m])) { put('expense', c, Math.round(v * .6), day(m, 3)); put('expense', c, v - Math.round(v * .6), day(m, 12), c === 'food' ? 'cash' : 'card'); }
    put('income', 'salary', 95000, day(m, 5)); put('income', 'cashback', 1240, day(m, 10));
  }
  return tx;
}
const WALLETS = +g('wallets', 6);
async function seed() {
  const d = await new Promise((res, rej) => { const r = indexedDB.open('finance', 1);
    r.onupgradeneeded = () => { const x = r.result; x.createObjectStore('tx', { keyPath: 'id' }); x.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const C = [['food', 'Продукты', '#3F7F47', 'shopping-cart'], ['cafe', 'Кафе и рестораны', '#B83E26', 'utensils-crossed'], ['transport', 'Транспорт', '#33649F', 'bus'], ['home', 'Жильё и коммуналка', '#87663F', 'house'],
    ['phone', 'Связь и интернет', '#566F80', 'wifi'], ['health', 'Здоровье', '#A23F6E', 'heart-pulse'], ['clothes', 'Одежда', '#6E4F9A', 'shirt'], ['fun', 'Развлечения', '#946B19', 'ticket'], ['subs', 'Подписки', '#286F76', 'repeat'], ['gifts', 'Подарки', '#7A5E2E', 'gift'], ['other', 'Другое', '#60636F', 'circle-ellipsis']]
    .map(([id, name, color, icon]) => ({ id, name, color, icon, type: 'expense', hidden: false }))
    .concat([['salary', 'Зарплата', '#25704A', 'briefcase'], ['cashback', 'Возвраты и кэшбэк', '#B4561F', 'coins']].map(([id, name, color, icon]) => ({ id, name, color, icon, type: 'income', hidden: false })));
  const A = [['card', 'Карта', '#33649F', 'credit-card', 12000], ['cash', 'Наличные', '#3F7F47', 'banknote', 14000], ['save', 'Накопления', '#6E4F9A', 'piggy-bank', 150000], ['trip', 'Отпуск', '#286F76', 'plane', 42000], ['fund', 'Подушка', '#946B19', 'landmark', 90000], ['coins', 'Копилка', '#A23F6E', 'coins', 3100]]
    .slice(0, WALLETS).map(([id, name, color, icon, s]) => ({ id, name, color, icon, start: s * 100, inTotal: true }));
  const meta = { version: 4, currency: '₽', lastBackup: Date.now(), lastAcc: 'card', since: Date.now(), accounts: A, categories: C };
  await new Promise((res, rej) => { const t = d.transaction(['tx', 'meta'], 'readwrite'), s = t.objectStore('tx'); s.clear(); if (g('empty', '0') !== '1') demo().forEach(x => s.put(x)); t.objectStore('meta').put(meta, 'meta'); t.oncomplete = res; t.onerror = () => rej(t.error); });
  d.close();
}
// Рамка с приложением. inject выполняет код в общей области видимости скриптов приложения.
async function app(v, x, y, sc = SC, w = W, h = H, dark = DARK) {
  const c = document.createElement('div'); c.className = 'cell';
  c.style.cssText = `left:${x}px;top:${y}px;width:${w * sc}px;height:${h * sc}px`;
  const f = document.createElement('iframe'); f.width = w; f.height = h; f.style.transform = `scale(${sc})`;
  f.src = `../${v}/index.html`; c.append(f); STAGE.append(c);
  await new Promise(r => { f.onload = r; });
  const win = f.contentWindow, doc = f.contentDocument;
  const st = doc.querySelector('style');
  let css = st.textContent.replace(/\(prefers-color-scheme: dark\)/g, dark ? '(min-width: 0px)' : '(max-width: 0px)');
  st.textContent = css + (MODE === 'live' || MODE === 'nums' ? '' : '\n.app{scroll-snap-type:none!important}') + '\n.app{scrollbar-width:none}.app::-webkit-scrollbar{display:none}';
  const inject = code => { const s = doc.createElement('script'); s.textContent = code; doc.body.append(s); s.remove(); };
  if (Q.has('dpr')) Object.defineProperty(win, 'devicePixelRatio', { get: () => +Q.get('dpr') });
  win.addEventListener('error', e => say(v + ' ERR ' + e.message + ' ' + e.lineno));
  inject('window.T = { S, render: () => render(), draw: () => drawFold(), wave: w => typeof sweep === "function" && drawRing(chartMotion, 1, foldShape(chartMotion, 1), sweepLights(w)), calm: () => { if (typeof sweep === "function") sweep = () => {}; }, chart: () => chartMotion, stop: () => typeof stopFoldSnap === "function" && chartMotion && stopFoldSnap(chartMotion) }');
  const X = g('x', '').split(','); // отключить часть слоёв, чтобы найти дорогую
  if (X.includes('nodiff')) inject('{ const l = linkFold; linkFold = c => { l(c); c.links.forEach(a => { if (a.effect.target === c.diffuse) a.cancel(); }); }; }');
  if (X.includes('nosweep')) inject('sweep = () => {};');
  if (X.includes('noring')) inject('drawRing = () => {};');
  for (let i = 0; i < 200 && !(win.T.S.tab && doc.querySelector('#view, .orb')); i++) await wait(25);
  await doc.fonts.ready; win.T.render(); await raf();
  return { f, win, doc, inject, sc: doc.querySelector('#app') };
}
function range(a) { const c = a.win.T.chart(); return [c.start, c.travel]; }
// Ставит прокрутку в долю сворачивания и замораживает бесконечные анимации в момент ms.
function pose(a, y, ms) {
  a.sc.style.scrollSnapType = 'none';
  a.sc.scrollTop = y; a.win.T.stop(); a.win.T.draw(); a.win.T.stop();
  for (const an of a.doc.getAnimations()) {
    if (an.timeline && an.timeline !== a.doc.timeline) continue;
    an.pause(); if (an.effect.getTiming().iterations === Infinity) an.currentTime = ms; else an.finish && an.finish();
  }
}
const PREP = {
  sweep: a => { a.inject('T.stop = () => { if (chartMotion.progress === 1) drawRing(chartMotion, 1, foldShape(chartMotion, 1), sweepLights(.35)); }'); },
  focus: a => { a.inject('focusRing("home")'); },
  note: a => { a.win.T.S.updateReady = { postMessage() {} }; a.win.T.render(); },
  single: a => { a.win.T.S.tx = a.win.T.S.tx.filter(t => t.type !== 'expense' || t.cat === 'food'); a.win.T.render(); },
  empty: a => { a.win.T.S.tx = []; a.win.T.render(); },
  calm: a => { a.inject("Object.defineProperty(reduced, 'matches', { get: () => true }); render()"); },
  old: a => { a.inject("delete window.ScrollTimeline; Object.defineProperty(window, 'ScrollTimeline', { value: undefined, configurable: true }); delete window.ScrollTimeline; render()"); },
  ops: a => { a.win.T.S.tab = 'ops'; a.win.T.render(); },
};
async function grid() {
  const vs = g('v', 'v5').split(','), ps = g('p', '0,.25,.5,.75,1').split(',').map(Number), rows = [];
  const cw = W * SC, ch = H * SC, per = +g('per', Math.floor(innerWidth / cw));
  let i = 0;
  for (const v of vs) for (const p of ps) rows.push([v, p]);
  await Promise.all(rows.map(async ([v, p], i) => {
    const a = await app(v, (i % per) * cw, Math.floor(i / per) * ch);
    for (const k of (g('prep') || '').split(',')) if (PREP[k]) { PREP[k](a); await wait(520); }
    const [s, t] = a.win.T.chart() ? range(a) : [0, 0], y = Q.has('px') ? p : s + t * p;
    const ms = +g('t0', 4000) + i * +g('dt', 0);
    pose(a, y, ms); await wait(400); pose(a, y, ms); await raf(); await raf();
    a.win.T.stop();
  }));
  await wait(+g('settle', 600));
}
async function caps() {
  const c = document.createElement('canvas'), gl = c.getContext('webgl', { alpha: true }) || c.getContext('experimental-webgl');
  const o = { ua: navigator.userAgent, gl: !!gl, dpr: devicePixelRatio, cores: navigator.hardwareConcurrency, scrollTimeline: 'ScrollTimeline' in window, conic: 'createConicGradient' in CanvasRenderingContext2D.prototype, scrollend: 'onscrollend' in window, snap: CSS.supports('scroll-snap-type: y mandatory'), tl: CSS.supports('animation-timeline: scroll()'), linear: CSS.supports('animation-timing-function: linear(0,1)') };
  if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); o.r = e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL); }
  const ts = []; for (let i = 0; i < 60; i++) { ts.push(await new Promise(r => requestAnimationFrame(r))); }
  o.frame = ((ts[59] - ts[0]) / 59).toFixed(2);
  say(JSON.stringify(o, null, 1));
}
// ---- жесты: палец и инерция задаются по времени, как их двигал бы телефон
const ease = t => t * t * (3 - 2 * t), clamp = t => Math.max(0, Math.min(1, t));
// Доводка браузера: каждые 16 мс остаток пути сокращается до 0,9 прежнего.
const nativeSnap = (from, to) => { const D = to - from, n = Math.log(1 + Math.abs(D) / 9) / -Math.log(.9); return { ms: n * 16, y: t => from + D * (1 - .9 ** (t / 16)) / (1 - .9 ** n) }; };
const glide = (from, to, ms) => ({ ms, y: t => from + (to - from) * ease(clamp(t / ms)) });
const fling = (from, dist, tau = 130) => ({ ms: tau * Math.log(Math.abs(dist) / .5), y: t => from + dist * (1 - Math.exp(-t / tau)) });
const linear = pts => ({ ms: pts[pts.length - 1][0], y: t => { let i = pts.findIndex(p => p[0] >= t); if (i < 1) i = i ? pts.length - 1 : 1; const [a, b] = [pts[i - 1], pts[i]]; return a[1] + (b[1] - a[1]) * clamp((t - a[0]) / (b[0] - a[0])); } });
function gestures(T, isNew) {
  return {
    'медленно вниз': { drag: glide(0, T, 1200), after: null },
    'смахнул вниз': { drag: linear([[0, 0], [30, .03 * T], [110, .24 * T]]), after: isNew ? nativeSnap(.24 * T, T) : fling(.24 * T, .34 * T) },
    'бросил на середине': { drag: linear([[0, 0], [450, .56 * T], [650, .56 * T]]), after: isNew ? glide(.56 * T, T, 320) : null },
    'туда и обратно': { drag: linear([[0, 0], [350, .7 * T], [420, .7 * T], [700, .3 * T], [760, .3 * T]]), after: isNew ? glide(.3 * T, 0, 300) : null },
    'назад к кольцу': { start: T, drag: linear([[0, T], [30, .97 * T], [110, .74 * T]]), after: isNew ? nativeSnap(.74 * T, 0) : fling(.74 * T, -.32 * T) },
  };
}
async function runGesture(a, S0, gest, tail = 900) {
  const { win, sc } = a, doc = a.doc, el = doc.querySelector('.orb');
  let mute = false, scrollAt = 0;
  const stop = e => { if (mute) e.stopImmediatePropagation(); };
  const mark = () => { scrollAt = win.performance.now(); };
  win.addEventListener('scrollend', stop, true); win.addEventListener('scroll', mark, true);
  const touch = (type, y) => { const t = new win.Touch({ identifier: 1, target: el, clientX: 180, clientY: 400 - y }); el.dispatchEvent(new win.TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
  sc.scrollTop = S0 + (gest.start || 0); await wait(500);
  const rows = [], ch = new MessageChannel(); let open = null;
  ch.port1.onmessage = () => { if (open) { open.work = win.performance.now() - open.t0; open = null; } };
  let phase = 'drag', from = null, last = null; mute = true;
  await new Promise(done => {
    const tick = now => {
      if (from === null) { from = now; touch('touchstart', gest.start || 0); }
      const t0 = scrollAt && win.performance.now() - scrollAt < 30 ? scrollAt : win.performance.now(); scrollAt = 0;
      let t = now - from;
      const row = { t: now, dt: last === null ? 0 : now - last, y: sc.scrollTop - S0, t0 }; last = now; rows.push(row); open = row; ch.port2.postMessage(0);
      if (phase === 'drag') {
        sc.scrollTop = S0 + gest.drag.y(Math.min(t, gest.drag.ms)); touch('touchmove', sc.scrollTop);
        if (t >= gest.drag.ms) { touch('touchend', sc.scrollTop); phase = gest.after ? 'after' : 'free'; from = now; if (!gest.after) mute = false; }
      } else if (phase === 'after') {
        sc.scrollTop = S0 + gest.after.y(Math.min(t, gest.after.ms));
        if (t >= gest.after.ms) { phase = 'free'; from = now; mute = false; sc.dispatchEvent(new win.Event('scrollend')); }
      } else if (t > tail) return done();
      win.requestAnimationFrame(tick);
    };
    win.requestAnimationFrame(tick);
  });
  win.removeEventListener('scrollend', stop, true); win.removeEventListener('scroll', mark, true);
  return rows;
}
const stat = list => { const s = [...list].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { avg: s.reduce((a, b) => a + b, 0) / s.length, p50: q(.5), p95: q(.95), max: s[s.length - 1] }; };
async function perf() {
  const out = {}, reps = +g('reps', 3), f1 = x => +x.toFixed(1), only = g('only');
  for (const v of g('v', 'v5,new').split(',')) {
    STAGE.innerHTML = '';
    const a = await app(v, 0, 0), [S0, T] = range(a); let drawMs = [], realDraw = a.win.CanvasRenderingContext2D; a.sc.style.scrollSnapType = 'none'; await wait(900);
    out[v] = {};
    for (const [name, gest] of Object.entries(gestures(T, v !== 'v5'))) {
      if (only && !name.includes(only)) continue;
      const moving = [], dts = []; let trace = null, freeze = 0;
      for (let k = 0; k < reps; k++) {
        const rows = await runGesture(a, S0, gest);
        rows.forEach((r, i) => { if (i > 1 && Math.abs(r.y - rows[i - 1].y) > .05) { dts.push(r.dt); if (r.work) moving.push(r.work); } });
        const t0 = rows[0].t; if (!k) trace = rows.map(r => [Math.round(r.t - t0), +(r.y / T).toFixed(3)]);
      }
      const w = stat(moving), d = stat(dts);
      out[v][name] = { frames: dts.length, dt: [f1(d.avg), f1(d.p95), f1(d.max)], late: dts.filter(x => x > 20).length, work: [f1(w.avg), f1(w.p95), f1(w.max)], trace: Q.has('trace') && name.includes(g('trace')) ? trace.filter((r, i) => !i || r[1] !== trace[i - 1][1]) : undefined };
    }
  }
  STAGE.innerHTML = '';
  say(JSON.stringify(out));
}
// Кадры для видео: обе версии в одних и тех же жестах, 30 кадров в секунду.
// Для v5 взята запись настоящего прогона (время, доля), вместе с её пропущенными кадрами.
const REC = {
  v5: {
    flick: [[0,0],[33,.016],[67,.038],[83,.124],[133,.168],[167,.238],[217,.319],[250,.4],[283,.443],[300,.47],[350,.486],[367,.514],[383,.524],[400,.53],[417,.535],[433,.541],[450,.546],[467,.551],[500,.557],[533,.562],[567,.568],[617,.573],[733,.578],[767,.584],[783,.595],[800,.616],[817,.643],[867,.676],[883,.789],[900,.827],[933,.865],[950,.93],[967,.957],[983,.978],[1000,.995],[1017,1]],
    back: [[0,1],[33,.984],[50,.962],[67,.914],[83,.865],[100,.816],[133,.768],[150,.741],[167,.703],[183,.67],[200,.638],[217,.611],[233,.589],[250,.568],[267,.551],[283,.535],[300,.519],[350,.508],[367,.481],[383,.476],[433,.465],[450,.454],[467,.449],[483,.443],[517,.438],[550,.432],[617,.427],[717,.422],[800,.416],[833,.384],[867,.324],[883,.292],[917,.211],[1000,.043],[1033,.005],[1050,0]],
    slow: [[0,0],[67,.005],[83,.011],[117,.016],[150,.027],[167,.043],[200,.054],[233,.076],[267,.097],[283,.124],[300,.141],[317,.157],[400,.173],[433,.259],[483,.297],[517,.357],[567,.395],[617,.459],[650,.519],[683,.562],[700,.605],[717,.622],[750,.643],[767,.681],[783,.703],[800,.724],[817,.741],[833,.757],[850,.778],[867,.795],[883,.811],[900,.827],[917,.843],[933,.859],[950,.876],[967,.886],[983,.903],[1000,.914],[1017,.924],[1033,.935],[1050,.946],[1067,.957],[1083,.968],[1100,.973],[1117,.978],[1133,.984],[1150,.989],[1167,.995],[1183,1]],
  },
};
function filmAt(v, t) {
  const plan = [['flick', 400, 0], ['back', 1900, 1], ['slow', 3400, 0]];
  let p = 0;
  for (const [name, start, from] of plan) {
    if (t < start) return p;
    const dt = t - start;
    if (v === 'v5') p = REC.v5[name].reduce((q, [x, y]) => (x <= dt ? y : q), from);
    else {
      const { drag, after } = gestures(1, true)[{ flick: 'смахнул вниз', back: 'назад к кольцу', slow: 'медленно вниз' }[name]];
      p = dt <= drag.ms ? drag.y(dt) : after ? after.y(Math.min(after.ms, dt - drag.ms)) : 1;
    }
    p = clamp(p);
  }
  return p;
}
// Кадры по долям сворачивания (гуще у краёв) и несколько фаз покоя, чтобы значки летали.
const FILM = [];
for (const v of ['v5', 'new']) {
  for (let i = 0; i < 48; i++) { const x = i / 47; FILM.push([v, +(.5 - .5 * Math.sin(Math.PI * (.5 - x)) * .55 - (.5 - x) * .45).toFixed(4), 6000]); }
  for (const p of [0, 1]) for (let k = 1; k <= 7; k++) FILM.push([v, p, p ? 6000 + 250 * k : 6000 - 250 * k]);
}
async function film() {
  const crop = +g('crop', 440), per = 5, N = per * 2, hold = +g('hold', 7000), cells = [];
  for (let i = 0; i < N; i++) {
    const pair = [];
    for (const v of ['v5', 'new']) {
      const a = await app(v, (i % per) * W, Math.floor(i / per) * crop, 1);
      a.f.parentElement.style.height = crop + 'px'; a.f.parentElement.style.visibility = 'hidden';
      a.win.performance.now = () => 0; a.win.T.render(); await wait(120); a.win.T.render(); pair.push(a);
    }
    cells.push(pair);
  }
  const label = document.createElement('p'); label.style.cssText = `position:fixed;left:4px;top:${crop * 2 + 2}px;margin:0;font:13px monospace;background:#fff;padding:1px 4px`; document.body.append(label);
  for (let b = +g('b', 0); b < Math.ceil(FILM.length / N); b++) {
    label.textContent = 'wait';
    for (let k = 0; k < 2; k++) {
      cells.forEach((pair, i) => {
        const [v, p, ms] = FILM[Math.min(FILM.length - 1, b * N + i)], a = pair[v === 'v5' ? 0 : 1], [s, tr] = range(a);
        pair.forEach(x => { x.f.parentElement.style.visibility = x === a ? 'visible' : 'hidden'; });
        a.win.performance.now = () => ms;
        pose(a, s + tr * p, ms);
      });
      const halt = () => cells.forEach(pair => pair[0].win.T.stop());
      await raf(); halt(); await raf(); halt(); await raf(); halt(); await wait(60); halt();
    }
    label.textContent = `пачка ${b} из ${Math.ceil(FILM.length / N)}`;
    await wait(hold);
  }
  label.textContent = 'конец';
}
// Кадры одной версии крупно: доли сворачивания, покой на обоих концах и волна на линии.
const CLIP = [];
for (let i = 0; i < 48; i++) { const x = i / 47; CLIP.push([+(.5 - .5 * Math.sin(Math.PI * (.5 - x)) * .55 - (.5 - x) * .45).toFixed(4), 6000]); }
for (const p of [0, 1]) for (let k = 1; k <= 7; k++) CLIP.push([p, p ? 6000 + 250 * k : 6000 - 250 * k]);
for (let i = 0; i < 10; i++) CLIP.push([1, 6000, i / 9]);
async function clip() {
  const sc = 1.125, crop = 440, N = +g('n', 8), hold = +g('hold', 5000), v = g('v', 'new');
  const cells = await Promise.all(Array.from({ length: N }, async (_, i) => {
    const a = await app(v, (i % 4) * W * sc, Math.floor(i / 4) * crop * sc, sc, W, H, !!g('dark'));
    a.f.parentElement.style.height = crop * sc + 'px'; a.win.T.calm();
    a.win.performance.now = () => 0; a.win.T.render(); await wait(150); a.win.T.render(); return a;
  }));
  const label = document.createElement('p'); label.style.cssText = 'position:fixed;left:0;bottom:0;margin:0;font:6px monospace;opacity:.02'; document.body.append(label);
  for (let b = +g('b', 0); b * N < CLIP.length; b++) {
    const jobs = cells.map((a, i) => [a, ...CLIP[Math.min(CLIP.length - 1, b * N + i)]]);
    for (let k = 0; k < 2; k++) {
      for (const [a, p, ms, w] of jobs) { const [s, tr] = range(a); a.win.performance.now = () => ms; pose(a, s + tr * p, ms); }
      for (let n = 0; n < 3; n++) { await raf(); cells.forEach(a => a.win.T.stop()); }
      await wait(80);
      for (const [a, , , w] of jobs) if (w !== undefined && w > 0 && w < 1) a.win.T.wave(w);
    }
    await wait(150); label.textContent = `пачка ${b}.`; await wait(hold);
  }
}
// Настоящая прокрутка браузера: клавиши и плавный scrollTo с работающим scroll-snap.
async function live() {
  const v = g('v', 'new'), a = await app(v, 0, 0), [S0, T] = range(a), sc = a.sc, log = [];
  window.A = a; sc.tabIndex = -1; await wait(400);
  const top = () => +(sc.scrollTop - S0).toFixed(1), settle = async () => { let p = -1, n = 0; for (let i = 0; i < 200 && n < 12; i++) { await raf(); const y = sc.scrollTop; n = Math.abs(y - p) < .1 ? n + 1 : 0; p = y; } return top(); };
  log.push(['ход', T, 'макс', sc.scrollHeight - sc.clientHeight - S0]);
  for (const y of [.2 * T, .45 * T, .6 * T, T - 10, T + 40, T + 90]) { sc.scrollTo({ top: S0 + y, behavior: 'instant' }); log.push(['scrollTo', Math.round(y), '→', await settle()]); }
  sc.scrollTo({ top: 0, behavior: 'instant' }); await settle();
  for (const d of [30, 60, 120, 60, -40, -60, -200]) { sc.scrollBy({ top: d, behavior: 'smooth' }); log.push(['scrollBy', d, '→', await settle()]); }
  const an = a.doc.getAnimations().filter(x => x.timeline && x.timeline !== a.doc.timeline);
  log.push(['привязок к прокрутке', an.length, an.map(x => x.playState).join()]);
  sc.scrollTo({ top: 0, behavior: 'instant' }); await settle();
  // нажатие на сектор, смена периода, вкладки
  const orb = a.doc.querySelector('.orb'), r = orb.getBoundingClientRect(), mid = r.width / 2;
  const tap = deg => orb.dispatchEvent(new a.win.MouseEvent('click', { bubbles: true, clientX: r.left + mid + .8 * mid * Math.sin(deg * Math.PI / 180), clientY: r.top + mid - .8 * mid * Math.cos(deg * Math.PI / 180) }));
  tap(60); await wait(700); log.push(['сектор 60°', a.doc.querySelector('.orb .center').innerText.replace(/\n+/g, ' '), 'колец', a.doc.querySelectorAll('.dial').length]);
  tap(60); await wait(700); log.push(['ещё раз', a.doc.querySelector('.orb .center').innerText.replace(/\n+/g, ' '), 'колец', a.doc.querySelectorAll('.dial').length]);
  const click = q => a.doc.querySelector(q).click();
  click('[data-act=prev]'); await wait(1600); log.push(['назад', a.doc.querySelector('h1').innerText, a.doc.querySelector('.orb .center b').innerText, 'колец', a.doc.querySelectorAll('.dial').length, 'привязок', a.doc.getAnimations().filter(x => x.timeline !== a.doc.timeline).length]);
  sc.scrollTo({ top: S0 + T, behavior: 'smooth' }); await settle(); click('[data-act=next]'); await wait(700); log.push(['вперёд на линии', a.doc.querySelector('h1').innerText, top(), a.win.T.chart().progress]);
  click('[data-tab=ops]'); await wait(300); log.push(['операции', sc.scrollTop, getComputedStyle(sc).scrollSnapType]);
  click('[data-tab=home]'); await wait(500); log.push(['главная', sc.scrollTop, a.win.T.chart().progress, 'привязок', a.doc.getAnimations().filter(x => x.timeline !== a.doc.timeline).length]);
  STAGE.innerHTML = ''; say(log.map(x => x.join(' ')).join('\n'));
}
async function mixed() {
  let x = 0, y = 0, line = 0; const jobs = [];
  for (const [v, p, prep = '', dark = 0, w = W, h = H, sc = SC] of JSON.parse(g('at'))) {
    if (x + w * sc > innerWidth) { x = 0; y += line; line = 0; }
    const at = [x, y]; x += w * sc; line = Math.max(line, h * sc);
    jobs.push((async () => {
      const a = await app(v, at[0], at[1], sc, w, h, !!dark);
      for (const k of prep.split(',')) if (PREP[k]) { PREP[k](a); await wait(520); }
      await wait(400); const at2 = () => { const [s, t] = a.win.T.chart() ? range(a) : [0, 0]; return s + t * p; };
      pose(a, at2(), 4000); await wait(500); pose(a, at2(), 4000); await raf(); await raf(); a.win.T.stop();
    })());
  }
  await Promise.all(jobs); await wait(600);
}
async function nums() {
  const out = [];
  for (const [v, w, h, prep = ''] of JSON.parse(g('at'))) {
    const a = await app(v, 0, 0, .5, w, h); for (const k of prep.split(',')) if (PREP[k]) PREP[k](a);
    await wait(500); const [s, t] = range(a), sc = a.sc; sc.scrollTo({ top: s + t, behavior: 'instant' }); await wait(300);
    out.push([v, w, h, prep, 'start', s, 'travel', t, 'max', sc.scrollHeight - sc.clientHeight, 'sh', sc.scrollHeight, 'top', sc.scrollTop, 'p', a.win.T.chart().progress].join(' '));
  }
  STAGE.innerHTML = ''; say(out.join('\n'));
}
const MODES = { clip, grid, caps, perf, film, live, mixed, nums };
const say = t => { const o = document.getElementById('out'); o.style.display = 'block'; o.textContent += t + '\n'; };
addEventListener('error', e => say('ERR ' + e.message)); addEventListener('unhandledrejection', e => say('REJ ' + (e.reason && e.reason.stack || e.reason)));
(async () => { if (g('m') !== 'caps') await seed(); await MODES[g('m', 'grid')](); document.title = 'ГОТОВО'; const r = document.getElementById('ready'); r.hidden = false; r.textContent = 'ready'; r.style.cssText = 'position:fixed;right:0;bottom:0;font-size:8px;opacity:.01'; })();
