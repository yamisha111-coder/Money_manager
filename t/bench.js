'use strict';
// Стенд: приложение с выдуманными записями в нескольких рамках, прокрутка по заданным точкам.
const Q = new URLSearchParams(location.search);
const g = (k, d) => Q.get(k) ?? d;
const W = +g('w', 360), H = +g('h', 780), SC = +g('s', .5), DARK = g('dark', '0') === '1';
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
async function app(v, x, y, sc = SC, w = W, h = H) {
  const c = document.createElement('div'); c.className = 'cell';
  c.style.cssText = `left:${x}px;top:${y}px;width:${w * sc}px;height:${h * sc}px`;
  const f = document.createElement('iframe'); f.width = w; f.height = h; f.style.transform = `scale(${sc})`;
  f.src = `../${v}/index.html`; c.append(f); document.getElementById('stage').append(c);
  await new Promise(r => { f.onload = r; });
  const win = f.contentWindow, doc = f.contentDocument;
  const st = doc.querySelector('style');
  let css = st.textContent.replace(/\(prefers-color-scheme: dark\)/g, DARK ? '(min-width: 0px)' : '(max-width: 0px)');
  st.textContent = css + '\n.app{scrollbar-width:none}.app::-webkit-scrollbar{display:none}';
  const inject = code => { const s = doc.createElement('script'); s.textContent = code; doc.body.append(s); s.remove(); };
  if (Q.has('dpr')) Object.defineProperty(win, 'devicePixelRatio', { get: () => +Q.get('dpr') });
  win.addEventListener('error', e => say(v + ' ERR ' + e.message + ' ' + e.lineno));
  inject('window.T = { S, render: () => render(), draw: () => drawFold(), chart: () => chartMotion, stop: () => typeof stopFoldSnap === "function" && chartMotion && stopFoldSnap(chartMotion) }');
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
async function grid() {
  const vs = g('v', 'v5').split(','), ps = g('p', '0,.25,.5,.75,1').split(',').map(Number), rows = [];
  const cw = W * SC, ch = H * SC, per = +g('per', Math.floor(innerWidth / cw));
  let i = 0;
  for (const v of vs) for (const p of ps) rows.push([v, p]);
  await Promise.all(rows.map(async ([v, p], i) => {
    const a = await app(v, (i % per) * cw, Math.floor(i / per) * ch);
    const [s, t] = range(a), y = Q.has('px') ? p : s + t * p;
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
const MODES = { grid, caps };
const say = t => { const o = document.getElementById('out'); o.style.display = 'block'; o.textContent += t + '\n'; };
addEventListener('error', e => say('ERR ' + e.message)); addEventListener('unhandledrejection', e => say('REJ ' + (e.reason && e.reason.stack || e.reason)));
(async () => { if (g('m') !== 'caps') await seed(); await MODES[g('m', 'grid')](); document.title = 'ГОТОВО'; const r = document.getElementById('ready'); r.hidden = false; r.textContent = 'ready'; r.style.cssText = 'position:fixed;right:0;bottom:0;font-size:8px;opacity:.01'; })();
