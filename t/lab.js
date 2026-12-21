// Наброски перехода кольца в линию. Строка: идея, столбец: доля сворачивания.
const Q = new URLSearchParams(location.search), g = (k, d) => Q.get(k) ?? d;
const cv = document.getElementById('c'), D = +g('dpr', 1), S = +g('s', .72), ideas = g('i', 'wings,unroll,beads,dome,flow,wave').split(','), ps = g('p', '0,.12,.24,.36,.5,.64,.8,1').split(',').map(Number);
const CW = 360, CH = +g('h', 330), Y0 = +g('y0', 92), CY = 249, R = 109, LY = 124, SPAN = 168, TAU = Math.PI * 2, PI = Math.PI;
const mix = (a, b, k) => a + (b - a) * k, clamp = x => Math.max(0, Math.min(1, x)), ss = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const soft = t => 1 - (1 - t) ** 2.2, inout = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
// доли категорий по часовой стрелке от верха
const CAT = [[.33, '#4FD6A5'], [.235, '#E3A877'], [.15, '#FF8B78'], [.105, '#B79BFF'], [.08, '#7FA6FF'], [.06, '#F8C76A'], [.04, '#58D0E0']];
const parts = []; { let a = 0; for (const [v, c] of CAT) { parts.push({ v, c, a, b: a + v }); a += v; } }
// Разрез по границе, ближайшей к низу: ни одна категория не рвётся пополам.
const cut = parts.map(x => x.a).filter(x => x > 0).sort((x, y) => Math.abs(x - .5) - Math.abs(y - .5))[0];
const list = parts.map(x => { const off = x.a >= cut - 1e-9 ? -1 : 0; return { ...x, a: x.a + off, b: x.b + off }; }).sort((x, y) => x.a - y.a);
const low = list[0].a; // линия: место s = угол - low
const GAP = .0032;
for (const x of list) { x.a += GAP; x.b -= GAP; x.m = (x.a + x.b) / 2; x.h = (x.b - x.a) / 2; x.lx = (x.m - low - .5) * 2 * SPAN; x.lh = x.h * 2 * SPAN; }
// То же, но нижняя категория делится по нижней точке, как в приложении сейчас.
const halves = parts.flatMap(x => x.a < .5 && x.b > .5 ? [{ ...x, b: .5 }, { ...x, a: -.5, b: x.b - 1 }] : x.a >= .5 ? [{ ...x, a: x.a - 1, b: x.b - 1 }] : [x])
  .map(x => { const a = x.a > -.5 ? x.a + GAP : x.a, b = x.b < .5 ? x.b - GAP : x.b; return { ...x, a, b, m: (a + b) / 2, h: (b - a) / 2 }; });
const top = p => mix(CY - R, LY, ss(p, 0, .8));
// Дуга с центром в точке, поворотом, полудлиной и кривизной: точка на расстоянии q от середины.
function bend(cx, cy, turn, half, k, u) { const q = half * u, a = k * q; const x = Math.abs(k) < 1e-5 ? q : Math.sin(a) / k, y = Math.abs(k) < 1e-5 ? 0 : (1 - Math.cos(a)) / k; const c = Math.cos(turn), s = Math.sin(turn); return [cx + x * c - y * s, cy + x * s + y * c]; }
// Горизонт: камера летит к кольцу, круг растёт целиком, низ растворяется, верх становится линией.
const horizon = (pow, hold, gone) => Object.assign((x, u, p) => {
  const s = mix(x.a, x.b, (u + 1) / 2) * 2, q = (1 - p) ** pow, rho = R / Math.max(1e-4, q);
  const alpha = mix(PI, Math.min(PI, SPAN / rho), p >= 1 ? 1 : ss(p, hold, .62)), ph = s * alpha, flat = q < .002;
  const X = flat ? s * SPAN : rho * Math.sin(ph), y = flat ? 0 : rho * (1 - Math.cos(ph));
  const melt = ss(p, 0, gone), low = 1 - melt * ss(y, mix(1.5, .55, melt) * R, mix(2.05, 1.5, melt) * R);
  const tip = ss(p, hold * .7, hold + .04) * (1 - ss(p, .5, .8)), ends = 1 - tip * ss(Math.abs(s), .62, .98);
  return [X, top(p) + y, low * ends, 1 - q, 1, Math.exp(-((X / mix(26, 240, ss(p, .1, 1))) ** 2)) * ss(p, .06, .3) * (1 - ss(p, .55, 1))];
}, { halves: true });
const I = {
  hz22: horizon(2.2, .13, .2), hz18: horizon(1.8, .16, .24), hz26: horizon(2.6, .1, .18),
  // Каждая категория сама летит на своё место и распрямляется; верхние первыми, нижние следом, в обход суммы.
  wings(x, u, p) {
    const far = Math.abs(x.m) / .6, t = clamp((p - .3 * far) / (1 - .3)), e = inout(t) * .35 + soft(t) * .65, th = x.m * TAU;
    const r = R * (1 + .55 * Math.sin(PI * e) * Math.min(1, far * 1.2)), ph = th * (1 - e);
    const px = mix(r * Math.sin(th * (1 - .55 * e)), x.lx, ss(e, .15, 1)), py = mix(top(p) + r - r * Math.cos(th * (1 - .55 * e)) - (r - R), LY, ss(e, .05, 1));
    const [X, Y] = bend(px, py, ph, mix(x.h * TAU * R, x.lh, ss(e, 0, .85)), (1 - e) / R, u);
    return [X, Y, 1, e];
  },
  // Кольцо раскатывается в обе стороны: верх уже прямой, края ещё закруглены.
  unroll(x, u, p) {
    const e = inout(p) * .5 + p * .5, th = mix(x.a, x.b, (u + 1) / 2) * TAU, s = th / PI, L = mix(PI * R, SPAN, ss(e, 0, 1)), q = s * L * (mix(1, (s < 0 ? .5 : .5), 0));
    const rr = mix(R, 30, ss(e, .3, 1)), flat = L * ss(e, 0, .92), aq = Math.abs(q);
    let X, Y; if (aq <= flat) { X = aq; Y = 0; } else { const a = (aq - flat) / mix(R, rr, 1) * 1; X = flat + rr * Math.sin(a) * 1; Y = rr * (1 - Math.cos(a)); }
    const sx = e < 1 ? 1 : 1;
    return [Math.sign(q) * X * sx, top(p) + Y, 1, e];
  },
  // Категории собираются в капсулы света, дугой поднимаются над суммой и растягиваются в линию.
  beads(x, u, p) {
    const far = Math.abs(x.m) / .6, small = ss(p, 0, .34) * (1 - ss(p, .52 + .12 * far, .86 + .12 * far)), t = clamp((p - .1 - .12 * far) / .72), e = ss(t, 0, 1), th = x.m * TAU;
    const rho = R / Math.max(.02, 1 - e), ph = th * (1 - e) * mix(1, SPAN / (PI * R), 0), k = mix(1, x.lx / (th * R || 1), ss(e, .2, 1));
    const r = Math.min(rho, 6000), px = r * Math.sin(ph) * (e > .98 ? 1 : 1) * k, py = top(p) + r * (1 - Math.cos(ph));
    const half = mix(mix(x.h * TAU * R, x.lh, e), 6 + 10 * x.h, small);
    const [X, Y] = bend(e > .999 ? x.lx : px, py, ph, half, (1 - e) / R, u);
    return [X, Y, 1, e, mix(1, 1.9, small)];
  },
  // Кольцо раздвигается за край экрана и превращается в горизонт.
  dome(x, u, p) {
    const e = soft(p), rho = R / Math.max(1e-3, (1 - e) ** 1.35), s = mix(x.a, x.b, (u + 1) / 2) * 2;
    const L = mix(PI * R, SPAN, ss(p, .1, 1)), ph = Math.max(-PI, Math.min(PI, s * L / rho * 1)), full = L / rho;
    const y = rho * (1 - Math.cos(ph)), fade = p <= 0 || p >= 1 ? 1 : 1 - ss(Math.abs(s), 1 - .75 * Math.sin(PI * p) ** .6, 1) * Math.min(1, 1.25 * Math.sin(PI * Math.min(1, p * 1.05)) ** .5);
    return [rho * Math.sin(ph), top(p) + y, fade, e];
  },
  // Форма кольца не меняется: свет перетекает из него вверх и растекается линией.
  flow(x, u, p) {
    const s = mix(x.a, x.b, (u + 1) / 2) * 2, e = ss(p, 0, 1), half = PI * R;
    const q0 = Math.abs(s) * half, target = Math.abs(s) * SPAN; // путь: низ -> верх -> по линии
    const inside = 1 - e * 1.0, pos = Math.abs(s) * half; // длина от верха
    const move = e * (half + SPAN), go = pos - move; // <0 уже на линии
    const line = -go; if (go >= 0) { const a = go / R; return [Math.sign(s) * R * Math.sin(a), top(p) + R * (1 - Math.cos(a)), 1, e]; }
    return [Math.sign(s) * Math.min(line, SPAN), top(p), 1, e];
  },
  // Кольцо расходится волной и гаснет, а линия загорается от середины.
  wave(x, u, p, layer) {
    const s = mix(x.a, x.b, (u + 1) / 2);
    if (layer) { const X = (s - low - .5) * 2 * SPAN, k = ss(p, .12, .8), e = clamp((k * 1.35 - Math.abs(X) / SPAN) / .35); return [X, top(p), e, 1]; }
    const rho = R * (1 + 1.1 * ss(p, 0, .9)), th = s * TAU, y = rho * (1 - Math.cos(th)); return [rho * Math.sin(th), top(p) + y, (1 - ss(p, .08, .75)) * mix(1, 1 - ss(y, 0, 2 * rho), ss(p, 0, .3)), p * .8];
  },
};
const ctx = cv.getContext('2d'); let W, H;
const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
function cell(c, idea, p, ox, oy) {
  c.save(); c.translate(ox, oy); c.scale(S, S); c.beginPath(); c.rect(0, 0, CW, CH); c.clip(); c.translate(0, -Y0);
  c.fillStyle = '#0D111B'; c.fillRect(0, 0, CW, 900);
  // окружение
  const dim = 1 - .55 * p; for (const [x, y, col, r] of [[300, 200, '#2FA57C', 230], [260, 350, '#A8683A', 190], [80, 340, '#9A4A3C', 190], [40, 210, '#5A4B9A', 190]]) {
    const yy = mix(y, 130 + (y - 130) * .25, p), gr = c.createRadialGradient(x, yy, 0, x, yy, r); gr.addColorStop(0, rgba(col, .5 * dim)); gr.addColorStop(1, rgba(col, 0)); c.fillStyle = gr; c.fillRect(0, 0, CW, 700); }
  const dark = c.createRadialGradient(180, mix(CY, 157, p), 0, 180, mix(CY, 157, p), 105); dark.addColorStop(0, 'rgba(13,17,27,.95)'); dark.addColorStop(.75, 'rgba(13,17,27,.8)'); dark.addColorStop(1, 'rgba(13,17,27,0)'); c.fillStyle = dark; c.globalAlpha = 1 - .55 * p; c.fillRect(0, 60, CW, 340); c.globalAlpha = 1;
  const layers = idea === 'wave' ? [0, 1] : [0], N = 40;
  c.lineCap = 'butt'; c.globalCompositeOperation = 'lighter';
  for (const layer of layers) for (const x of I[idea].halves ? halves : list) {
    const pts = []; for (let i = 0; i <= N; i++) { const q = I[idea](x, 2 * i / N - 1, p, layer); q[0] += 180; pts.push(q); }
    const e = pts[N >> 1][3] ?? p, fat = pts[N >> 1][4] || 1;
    const draw = (w, a, off = 0) => { for (let i = 0; i < N; i++) { const A = pts[i], B = pts[i + 1], al = a * (A[2] + B[2]) / 2; if (al < .004) continue; const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = dy / l * off, ny = -dx / l * off, o = i < N - 1 ? .35 / l : 0; c.strokeStyle = rgba(x.c, al); c.lineWidth = w; if (off === 'x') continue; c.beginPath(); c.moveTo(A[0] + nx, A[1] + ny); c.lineTo(B[0] + nx + dx * o, B[1] + ny + dy * o); c.stroke(); } };
    const ring = 1 - ss(e, 0, .6);
    for (const w of [40, 32, 24, 17, 11]) draw(w, .05 * (1 + .3 * ring));
    if (ring > .02) for (let k = 0; k < 7; k++) draw(15 - 2 * k, .14 * ring, (15 - 2 * k) / 2);
    c.globalCompositeOperation = 'source-over';
    if (fat > 1.02 || Q.has('round')) { c.lineCap = 'round'; c.strokeStyle = x.c; c.lineWidth = 4.2 * fat; c.globalAlpha = pts[N >> 1][2]; c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke(); c.globalAlpha = 1; c.lineCap = 'butt'; } else draw(4.2, 1);
    c.globalCompositeOperation = 'lighter';
    if (pts[0][5] !== undefined) for (let i = 0; i < N; i++) { const A = pts[i], B = pts[i + 1], k = (A[5] + B[5]) / 2 * A[2]; if (k < .01) continue; for (const [w, a] of [[4.2, .75], [9, .16], [18, .09], [34, .05]]) { c.strokeStyle = `rgba(255,255,255,${k * a})`; c.lineWidth = w; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke(); } }
  }
  c.globalCompositeOperation = 'source-over';
  const ty = mix(247, 157, p), ts = 1 - .22 * p; c.textAlign = 'center'; c.fillStyle = '#A2ACC3'; c.font = `600 ${14 * ts}px Onest`; c.fillText('Итог за декабрь', 180, ty - 14 * ts); c.fillStyle = '#F2F5FD'; c.font = `600 ${31 * ts}px Onest`; c.fillText('+31 340 ₽', 180, ty + 22 * ts);
  c.fillStyle = '#0D111B'; c.fillRect(0, 60, CW, 40); c.fillStyle = '#1B2233'; c.beginPath(); c.roundRect(18, 58, 324, 42, 14); c.fill();
  const tl = mix(403, 218, p); c.fillStyle = '#131927'; c.strokeStyle = '#242D40'; for (const x of [18, 186]) { c.beginPath(); c.roundRect(x, tl, 156, 82, 18); c.fill(); c.stroke(); }
  c.fillStyle = '#0D111B'; c.fillRect(0, tl + 92, CW, 400); c.fillStyle = '#5b6680'; c.font = '600 11px monospace'; c.textAlign = 'left'; c.fillText(`${idea} ${p}`, 6, Y0 + CH - 6);
  c.restore();
}
function sheet() {
  W = CW * S * ps.length; H = CH * S * ideas.length; cv.width = W * D; cv.height = H * D; cv.style.width = W + 'px'; cv.style.height = H + 'px'; ctx.scale(D, D);
  ideas.forEach((idea, j) => ps.forEach((p, i) => cell(ctx, idea, p, i * CW * S, j * CH * S)));
  document.title = 'ГОТОВО';
}
document.fonts.load('600 20px Onest', 'И₽0').then(() => document.fonts.ready).then(sheet);
