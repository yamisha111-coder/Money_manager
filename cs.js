'use strict';
// Инвестиции в кс. Считаются только сами сделки: сколько потрачено, сколько выведено и сколько заработано на проданном.
// Профита два: грязный вместе с продажами в Steam и чистый, который дошёл до настоящих денег. Текущих цен нет, prices в старых записях остались от версий 8 и 9.
// Запись в памяти: ключ 'cs' в хранилище meta. Всё, что трогает настоящие кошельки, дублируется
// обычным переводом между кошельком и «Кс», поэтому их остатки сходятся, а в расходы и доходы это не попадает.

const CS_ID = 'cs';
const CS_TYPES = [['Скины', 'crosshair'], ['Кейсы', 'package'], ['Капсулы', 'package'], ['Сувенирные наборы', 'gift'], ['Агенты', 'user'], ['Брелоки', 'key'],
  ['Нашивки', 'star'], ['Музыка', 'music'], ['Значки', 'trophy'], ['Наклейки', 'sparkles'], ['Другое', 'gem']];
// У скинов и наклеек цвет редкости из игры. Кейсы и капсулы в игре все серые, им даём свой цвет по типу.
const CS_TONES = ['#B0C3D9', '#5E98D9', '#4B69FF', '#8847FF', '#D32CE6', '#EB4B4B', '#E4AE39'];
const CS_BOX = { 1: '#F5BD51', 2: '#34C4CC', 3: '#65D5C2' };
const CS_WEARS = [['FN', 'Factory New'], ['MW', 'Minimal Wear'], ['FT', 'Field-Tested'], ['WW', 'Well-Worn'], ['BS', 'Battle-Scarred']];
const CS_DEALS = { buy: 'Покупка', sell: 'Продажа', topup: 'Пополнение', cashout: 'Вывод', spend: 'Траты в Steam', fix: 'Сверка баланса' };
const CS_IMG = 'https://community.akamai.steamstatic.com/economy/image/';
const CS_PRE = 'i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocG';
const STEAM_FEE = 1.15; // 5% Steam и 10% игра, сверх того, что получает продавец

const csEmpty = () => ({ version: 1, rate: .7, cur: null, items: [], deals: [], files: [] });
// Копия приходит из файла, поэтому берём только то, что похоже на наши записи.
function csClean(raw) {
  const base = csEmpty(), num = v => (Number.isFinite(v) ? Math.round(v) : 0), day = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (!raw || !Array.isArray(raw.items) || !Array.isArray(raw.deals)) return base;
  const items = raw.items.filter(x => x && x.id && x.name).map(x => ({ id: String(x.id), name: String(x.name), type: CS_TYPES[x.type] ? x.type : 10,
    tone: /^#[\da-f]{6}$/i.test(x.tone) ? x.tone : CS_TONES[0], img: /^[~\w:/.-]*$/.test(x.img || '') ? x.img || '' : '', set: x.set ? String(x.set) : '',
    prices: (x.prices || []).filter(p => p && day(p.d) && p.p >= 0).map(p => ({ d: p.d, p: num(p.p), u: p.u === 'r' ? 'r' : 's' })) }));
  const known = new Set(items.map(x => x.id));
  const deals = raw.deals.filter(d => d && d.id && CS_DEALS[d.kind] && day(d.date) && (!d.item || known.has(d.item)) && (!/buy|sell/.test(d.kind) || (d.item && d.qty > 0 && d.price >= 0)))
    .map(d => ({ ...d, id: String(d.id), ...(d.item ? { qty: num(d.qty), price: num(d.price), pay: d.pay === 'real' ? 'real' : 'steam' } : { real: num(d.real), steam: num(d.steam) }), note: String(d.note || '') }));
  return { ...base, rate: raw.rate > 0 && raw.rate < 1000 ? raw.rate : base.rate, cur: CURRENCIES.includes(raw.cur) ? raw.cur : null, skipOld: !!raw.skipOld, items, deals,
    files: (Array.isArray(raw.files) ? raw.files : []).filter(f => f && f.id).map(f => ({ id: String(f.id), name: String(f.name || 'Файл'), at: day(f.at) ? f.at : today() })) };
}

// ---------- деньги двух видов
const csCur = () => S.cs.cur || S.meta.currency;
const moneyS = (v, plus) => money(Math.round(v), plus).slice(0, -S.meta.currency.length) + csCur();
const whole = v => Math.round(v / 100) * 100;
const csSum = (v, plus) => money(whole(v), plus);
const csBoth = (real, steam, plus) => [real || !steam ? money(whole(real), plus) : '', steam ? steamMark(whole(steam), plus) : ''].filter(Boolean).join(' ');
const steamMark = (v, plus) => `<span class="steam">${ico('gamepad-2', 14, 2)}${esc(moneyS(v, plus))}</span>`;
const pct = v => (v < 0 ? '−' : v > 0 ? '+' : '') + (Math.abs(v) >= .1 ? NF0.format(Math.abs(v) * 100) : new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(Math.abs(v) * 100)) + '%';
const csTone = v => (v > .5 ? 'pos' : v < -.5 ? 'neg' : '');

// ---------- расчёт
const csItem = id => S.cs.items.find(x => x.id === id) || { id, name: 'Предмет удалён', type: 10, tone: CS_TONES[0], img: '', set: '', prices: [] };
const csOrder = list => list.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0));
const csTwo = () => ({ real: 0, steam: 0 });
// Рубль на балансе Steam считается рублём. Курс нужен, только если кошелёк Steam в другой валюте.
const csFace = () => (csCur() === S.meta.currency ? 1 : S.cs.rate);
// Оба профита считаются здесь и только по проданному.
// Грязный: за сколько продано минус средняя цена покупки, за реальные и в Steam вместе.
// Чистый: сколько пришло настоящих денег минус сколько настоящих денег за это отдано. Для этого баланс Steam помнит,
// во что он обошёлся: проданный в Steam предмет или пополнение. Эта цена переходит в то, что на него куплено, и
// списывается, когда деньги выходят в реальные. Если откуда баланс, не записано, он обошёлся по номиналу.
function csCalc(deals = csOrder(S.cs.deals)) {
  const face = csFace(), pool = { sum: 0, cost: 0 };
  const r = { pos: new Map(), gains: new Map(), days: [], pool, steam: 0, games: 0, out: 0, got: 0, dirty: 0, clean: 0, exit: 0, base: 0, sales: csTwo(), short: null };
  const take = v => {
    const own = Math.min(v, pool.sum), cost = own ? pool.cost * own / pool.sum : 0;
    pool.sum -= own; pool.cost = pool.sum ? pool.cost - cost : 0; return cost + face * (v - own);
  };
  for (const d of deals) {
    const pay = d.pay === 'steam' ? 'steam' : 'real', steam = pay === 'steam', sum = d.item ? d.price * d.qty : 0, worth = steam ? face * sum : sum;
    let p = null; if (d.item) { p = r.pos.get(d.item); if (!p) r.pos.set(d.item, p = { qty: 0, left: csTwo(), face: 0, real: 0, out: csTwo(), got: csTwo(), sold: 0, base: 0, dirty: 0, clean: 0, last: '' }); }
    if (d.kind === 'topup') { r.steam += d.steam; pool.sum += d.steam; pool.cost += d.real; r.out += d.real; }
    else if (d.kind === 'cashout') { const gain = d.real - take(d.steam); r.steam -= d.steam; r.got += d.real; r.clean += gain; r.exit += gain; }
    else if (d.kind === 'spend') { take(d.steam); r.steam -= d.steam; r.games += d.steam; }
    else if (d.kind === 'fix') {
      r.steam += d.steam; const now = Math.max(0, r.steam);
      if (pool.sum > now) take(pool.sum - now); else { pool.cost += face * (now - pool.sum); pool.sum = now; }
    } else if (d.kind === 'buy') {
      p.real += steam ? take(sum) : sum; p.face += worth; p.qty += d.qty; p.left[pay] += sum; p.out[pay] += sum; p.last = d.date;
      if (!steam) r.out += sum;
    } else if (d.qty > p.qty) { r.short = r.short || d; continue; }
    else {
      const part = d.qty / p.qty, cost = p.face * part, real = p.real * part, gain = worth - cost;
      p.qty -= d.qty; p.face -= cost; p.real -= real; for (const k of ['real', 'steam']) p.left[k] -= p.left[k] * part;
      if (!p.qty) { p.face = p.real = 0; p.left = csTwo(); }
      p.got[pay] += sum; p.sold += d.qty; p.base += cost; p.dirty += gain; r.sales[pay] += sum; r.base += cost; r.dirty += gain; r.gains.set(d.id, gain);
      if (steam) { pool.sum += sum; pool.cost += real; } else { r.got += sum; p.clean += sum - real; r.clean += sum - real; }
    }
    // Давняя сделка за Steam сегодняшний баланс не меняет: деньги пришли и ушли в тот же день.
    if (p && steam && !d.past) r.steam += d.kind === 'buy' ? -sum : sum;
    const now = { date: d.date, out: r.out, got: r.got, dirty: r.dirty, clean: r.clean }, was = r.days[r.days.length - 1];
    if (was && was.date === d.date) r.days[r.days.length - 1] = now;
    else if (['out', 'got', 'dirty', 'clean'].some(k => now[k] !== (was ? was[k] : 0))) r.days.push(now);
  }
  return r;
}
let csMemo = { cs: null };
function csPortfolio() {
  if (csMemo.cs !== S.cs) csMemo = { cs: S.cs, value: csCount() };
  return csMemo.value;
}
function csCount() {
  const c = csCalc(), rows = [], done = [];
  for (const [id, p] of c.pos) {
    const row = { item: csItem(id), qty: p.qty, left: p.left, cost: p.face, last: p.last, sold: p.sold, got: p.got, base: p.base, dirty: p.dirty, clean: p.clean };
    if (p.qty) rows.push(row);
    if (p.sold) done.push(row);
  }
  rows.sort((a, b) => b.cost - a.cost); done.sort((a, b) => b.dirty - a.dirty);
  return { ...c, rows, done, left: rows.reduce((s, x) => s + x.qty, 0), sold: done.reduce((s, x) => s + x.sold, 0) };
}
// Кошелёк «Кс»: сколько настоящих денег вложено и ещё не вернулось.
const csValue = () => { const p = csPortfolio(); return whole(Math.max(0, p.out - p.got)); };
const csHeld = () => csPortfolio().rows;
// Нарастающим итогом по дням, когда что-то менялось. С датой: только то, что набралось начиная с неё.
function csFlow(from = '') {
  const days = csPortfolio().days, i = days.findIndex(x => x.date >= from), was = i > 0 ? days[i - 1] : { out: 0, got: 0, dirty: 0, clean: 0 };
  return i < 0 ? [] : days.slice(i).map(x => ({ date: x.date, out: x.out - was.out, got: x.got - was.got, dirty: x.dirty - was.dirty, clean: x.clean - was.clean }));
}

// ---------- картинки
const csColor = item => CS_BOX[item.type] || item.tone;
const csSrc = (img, size) => (!img ? '' : img.startsWith('https://cdn.steamstatic.com/') ? img : CS_IMG + img.replace('~', CS_PRE) + `/${size}fx${size}f`);
const csPic = (item, size = 128) => `<span class="pic">${ico(CS_TYPES[item.type][1], 24, 1.6)}${item.img ? `<img alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(csSrc(item.img, size))}" onload="this.parentNode.classList.add('seen')" onerror="this.remove()">` : ''}</span>`;
const csTile = item => `<span class="cs-tile" style="--tone:${csColor(item)}">${csPic(item)}</span>`;
// «AK-47 | Redline (Field-Tested)» читается быстрее как «AK-47 | Redline» и «FT».
function csName(item) {
  const wear = CS_WEARS.find(([, w]) => item.name.endsWith(` (${w})`));
  return { name: wear ? item.name.slice(0, -wear[1].length - 3) : item.name, wear: wear ? wear[0] : '' };
}

// ---------- лента предметов: медленно едет, при открытии вкладки крутится, как при открытии кейса
const REEL_STEP = 116, REEL_SPEED = 15;
let reel = null, reelSpun = false;
// Останавливается на самой удачной продаже, а пока продаж нет, на самой крупной покупке.
const csStar = p => (p.done.length && p.done[0].dirty > 0 ? p.done[0] : p.rows[0]);
function csReel() {
  const p = csPortfolio(), all = p.rows.concat(p.done.filter(x => !x.qty)), list = all.slice(0, 24), star = csStar(p), at = star ? all.findIndex(x => x.item.id === star.item.id) : -1;
  if (at >= 24) list.splice(6, 1, all[at]);
  return list;
}
function reelHtml(rows) {
  const items = rows.length ? rows : [[0, 5], [1, 0], [0, 3], [9, 4], [4, 2], [0, 6], [2, 0], [0, 1]].map(([type, t]) => ({ item: { id: '', name: '', type, tone: CS_TONES[t], img: '' } }));
  const loop = Array.from({ length: Math.max(1, Math.ceil(9 / items.length)) }, () => items).flat();
  const cell = ({ item, qty }) => `<button type="button" class="reel-cell" ${item.id ? `data-act="cs-item" data-id="${esc(item.id)}" aria-label="${esc(item.name)}"` : 'disabled'} tabindex="-1" style="--tone:${csColor(item)}">${csPic(item, 192)}${qty > 1 ? `<i>${NF0.format(qty)} шт</i>` : ''}</button>`;
  return `<div class="cs-reel" data-loop="${loop.length}"><div class="reel-track">${loop.concat(loop.slice(0, 9)).map(cell).join('')}</div><span class="reel-mark"></span></div>`;
}
function bindReel(rows) {
  const box = $('.cs-reel'); if (reel) cancelAnimationFrame(reel.raf);
  if (!box) { reel = null; return; }
  const track = $('.reel-track', box), n = +box.dataset.loop, old = reel, now = performance.now();
  reel = { box, track, n, loop: n * REEL_STEP, rows, pos: old ? (old.free ? old.pos + (now - old.free) / 1000 * REEL_SPEED : old.pos) : REEL_STEP / 2, free: 0, raf: 0 };
  reelDrift();
  if (rows.length && !reelSpun) { reelSpun = true; const star = csStar(csPortfolio()); reelSpin(rows.findIndex(x => star && x.item.id === star.item.id)); }
}
function reelDrift() {
  reel.pos %= reel.loop; reel.free = performance.now();
  reel.track.style.transform = `translateX(${-reel.pos}px)`;
  if (reduced.matches) { reel.free = 0; return; }
  const ms = reel.loop / REEL_SPEED * 1000;
  reel.anim = reel.track.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-reel.loop}px)` }], { duration: ms, iterations: Infinity });
  reel.anim.currentTime = reel.pos / reel.loop * ms;
}
function reelSpin(i, laps = 3) {
  if (!reel || i < 0 || i >= reel.n || reduced.matches) return;
  const r = reel, from = r.free ? r.pos + (performance.now() - r.free) / 1000 * REEL_SPEED : r.pos;
  const goal = i * REEL_STEP + REEL_STEP / 2 - r.box.clientWidth / 2, far = ((goal - from) % r.loop + r.loop) % r.loop + r.loop * Math.max(1, Math.round(laps * 14 / r.n));
  if (r.anim) r.anim.cancel(); cancelAnimationFrame(r.raf); r.free = 0;
  r.box.querySelectorAll('.win').forEach(x => x.classList.remove('win'));
  const start = performance.now(), ms = 3400;
  const step = now => {
    if (reel !== r) return;
    const t = Math.min(1, Math.max(0, now - start) / ms);
    r.pos = from + far * (1 - (1 - t) ** 4);
    r.track.style.transform = `translateX(${-(((r.pos % r.loop) + r.loop) % r.loop)}px)`;
    if (t < 1) { r.raf = requestAnimationFrame(step); return; }
    r.pos = ((r.pos % r.loop) + r.loop) % r.loop;
    const at = Math.floor((r.pos + r.box.clientWidth / 2) / REEL_STEP), cell = r.track.children[at];
    if (cell) cell.classList.add('win');
    setTimeout(() => { if (reel === r && !r.free) { if (cell) cell.classList.remove('win'); reelDrift(); } }, 2600);
  };
  r.raf = requestAnimationFrame(step);
}

// ---------- экран
const csSeg = (act, sel, list, label) => `<div class="kinds" role="group" aria-label="${label}">${list.map(([v, n]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${sel === v}">${n}</button>`).join('')}</div>`;
function csAccent() {
  const by = new Map(); csHeld().forEach(x => by.set(csColor(x.item), (by.get(csColor(x.item)) || 0) + x.cost));
  const top = [...by].sort((a, b) => b[1] - a[1]);
  return { segs: top.map(([color, value]) => ({ id: color, color, value })), glow: top.length ? top.map(([c]) => c).slice(0, 5) : ['#8847FF', '#4B69FF', '#D32CE6', '#E4AE39'] };
}
function renderCs() {
  const p = csPortfolio(), { glow } = csAccent(), empty = !S.cs.deals.length, view = S.csView;
  const spread = glow.length > 1 ? glow : [glow[0], glow[0]];
  const head = `<div class="cs-glow" aria-hidden="true" style="${motionClock()};--glow:conic-gradient(from 215deg at 50% 60%, ${spread.concat(spread[0]).join(', ')})"></div>
    <div class="pnav cs-top"><h1>Инвестиции <span>в кс</span></h1></div>`;
  if (empty) return `<div id="view" class="cs">${head}${reelHtml([])}
    <div class="cs-empty"><b>Сделок пока нет</b><p class="muted">Запишите покупку или загрузите сделки из файла. Профит посчитается сам: отдельно вместе со Steam и отдельно реальными деньгами.</p>
    <div class="stack"><button type="button" class="btn primary" data-act="cs-add" data-v="buy">Записать покупку</button><button type="button" class="btn" data-act="cs-file">Загрузить сделки из файла</button><button type="button" class="btn" data-act="cs-add" data-v="topup">Записать пополнение Steam</button><button type="button" class="btn link" data-act="cs-balance">Указать баланс Steam</button></div></div>${csImportNote()}</div>`;
  const star = csStar(p), long = Math.max(csSum(p.dirty, true).length, csSum(p.clean, true).length);
  const win = (k, name, sub) => `<div style="--line-tone:${CS_TONE[k]}"><span>${name}</span><b class="${csTone(p[k])}">${csSum(p[k], true)}</b><small>${sub}</small></div>`;
  return `<div id="view" class="cs">${head}
    <div class="cs-wins" style="--length:${long}">${win('dirty', 'Грязный профит', 'вместе со Steam')}${win('clean', 'Чистый профит', 'реальными деньгами')}</div>
    <p class="cs-count">${p.sold ? `Продано ${NF0.format(p.sold)} шт${p.left ? `, лежит ещё ${NF0.format(p.left)} шт` : ''}` : 'Профит появится после первой продажи'}</p>
    ${S.cs.deals.some(d => !d.item || d.pay === 'steam') ? `<button type="button" class="cs-pill" data-act="cs-balance">На балансе Steam ${steamMark(p.steam)}${ico('pencil', 13)}</button>` : ''}
    ${reelHtml(csReel())}
    <p class="cs-best">${!star ? '' : star.dirty > 0 && star === p.done[0] ? `Лучшая продажа: ${esc(csName(star.item).name)}, <b class="pos">${csSum(star.dirty, true)}</b>` : `Больше всего потрачено: ${esc(csName(star.item).name)}, <b>${csBoth(star.left.real, star.left.steam)}</b>`}</p>
    ${csChartPanel()}
    ${csSeg('cs-view', view, [['items', 'Предметы'], ['stats', 'Аналитика'], ['deals', 'Сделки']], 'Раздел')}
    <div class="cs-body">${{ items: csItems, stats: csStats, deals: csDeals }[view](p)}</div>
  </div>`;
}

function csItems(p) {
  if (!p.rows.length) return `<p class="muted cs-gap">Всё продано или ещё ничего не куплено.</p>${csSold(p)}`;
  const rows = S.csSort === 'new' ? p.rows.slice().sort((a, b) => b.last.localeCompare(a.last)) : p.rows;
  return `<div class="panel-head cs-gap"><div class="heading"><h2>${NF0.format(p.left)} шт</h2><span>куплено и не продано</span></div>
      <button type="button" class="btn link" data-act="cs-sort">${S.csSort === 'new' ? 'Сначала новые' : 'По сумме'}</button></div>
    ${csMore(rows, 'items', csItemRow)}${csSold(p)}`;
}
// Длинные списки рисуются частями, иначе сотни картинок тормозят телефон.
const CS_PAGE = 40;
const csMore = (rows, key, draw) => { const n = S.csAll === key ? rows.length : CS_PAGE; return rows.slice(0, n).map(draw).join('') + (rows.length > n ? `<button type="button" class="btn cs-all" data-act="cs-all" data-v="${key}">Показать все: ${rows.length}</button>` : ''); };
// Средняя цена покупки того, что осталось. Если платили и так и так, одной цены нет.
function csEach(x) {
  const { real, steam } = x.left; if (!x.qty || (real && steam)) return '';
  const v = (real || steam) / x.qty, r = v >= 1e5 ? whole(v) : Math.round(v); return steam ? moneyS(r) : money(r);
}
function csItemRow(x) {
  const { name, wear } = csName(x.item), each = csEach(x);
  return `<button type="button" class="item" data-act="cs-item" data-id="${esc(x.item.id)}">${csTile(x.item)}
    <span class="what"><b>${esc(name)}</b><span>${[wear, `${NF0.format(x.qty)} шт${x.qty > 1 && each ? ` по ${each}` : ''}`].filter(Boolean).join(', ')}</span></span>
    <span class="sum">${csBoth(x.left.real, x.left.steam)}</span></button>`;
}
function csSold(p) {
  if (!p.done.length) return '';
  return `<details class="hidden-cats"><summary>Продано: ${csSum(p.dirty, true)}</summary>${p.done.map(x => {
    const { name, wear } = csName(x.item);
    return `<button type="button" class="item" data-act="cs-item" data-id="${esc(x.item.id)}">${csTile(x.item)}<span class="what"><b>${esc(name)}</b><span>${[wear, `${NF0.format(x.sold)} шт за ${csBoth(x.got.real, x.got.steam)}`].filter(Boolean).join(', ')}</span></span><span class="sum ${csTone(x.dirty)}">${csSum(x.dirty, true)}<small>${x.base > 0 ? pct(x.dirty / x.base) : ''}</small></span></button>`;
  }).join('')}</details>`;
}

// ---------- график: сверху профит, под ним потрачено и выведено. Шкалы разные: покупок на сотни тысяч, а профит
// с одной продажи бывает в сотню рублей, и на общей шкале его не видно.
const CS_TONE = { dirty: '#F5BD51', clean: 'var(--mint)', out: 'var(--negative)', got: '#A593FF' };
const CS_PLOTS = [[['dirty', 'Грязный профит'], ['clean', 'Чистый профит']], [['out', 'Потрачено'], ['got', 'Выведено']]];
const CS_SPANS = [['90', '3 месяца', 'За 3 месяца'], ['365', 'Год', 'За год'], ['0', 'Всё время', 'За всё время']];
let csDrawn = { key: '', at: 0 };
const csReadout = (i, v) => CS_PLOTS[i].map(([k, n]) => `<span style="--line-tone:${CS_TONE[k]}"><i>${n}</i><b>${csSum(v[k], !i)}</b></span>`).join('');
function csChartPanel() {
  const first = csOrder(S.cs.deals)[0].date, long = daysBetween(first, today()) > 90, span = long ? S.csSpan : '0', from = +span ? addDays(today(), -span) : first, end = today();
  const points = csFlow(+span ? from : ''), last = points[points.length - 1] || { out: 0, got: 0, dirty: 0, clean: 0 }, days = Math.max(1, daysBetween(from, end));
  const label = d => (days > 330 ? `${MONTHS_SHORT[mIdx(d)]} ${d.slice(0, 4)}` : `${D(d).getDate()} ${MONTHS_SHORT[mIdx(d)]}`);
  const key = [from, S.cs.deals.length].join(), now = performance.now(); if (csDrawn.key !== key) csDrawn = { key, at: now };
  const late = Math.round(now - csDrawn.at), live = CS_PLOTS.map(l => points.some(q => l.some(([k]) => Math.abs(q[k]) > .5)));
  return `<section class="panel cs-side"><div class="cs-plots${late < 1200 ? ' draw' : ''}" style="--late:-${late}ms" data-points="${esc(JSON.stringify(points.map(q => [daysBetween(from, q.date), q.dirty, q.clean, q.out, q.got])))}" data-from="${from}" data-days="${days}">
      <small id="csWhen">${CS_SPANS.find(x => x[0] === span)[2]}</small>
      ${CS_PLOTS.map((l, i) => `<div class="cs-readout">${csReadout(i, last)}</div>${live[i] ? csPlot(i, points, from, days) : i ? '' : `<p class="muted cs-none">${+span ? 'За этот период ничего не продано.' : 'Линии появятся после первой продажи.'}</p>`}`).join('')}
      ${live.some(Boolean) ? `<div class="cs-axis">${from < end ? `<span>${label(from)}</span>` : ''}${days > 20 ? `<span>${label(addDays(from, Math.round(days / 2)))}</span>` : ''}<span>${label(end)}</span></div>` : ''}</div>
    ${long ? csSeg('cs-span', span, CS_SPANS, 'Период графика') : ''}</section>`;
}
// Ступеньки: между сделками суммы не меняются.
// Справа от сегодняшнего дня оставлена полоска, чтобы сегодняшняя продажа не сливалась с краем.
const CS_W = 340, CS_TODAY = 322, CS_TOP = 16;
function csPlot(i, points, from, days) {
  const lines = CS_PLOTS[i], keys = lines.map(l => l[0]), H = i ? 92 : 158, base = H - 6, f = v => v.toFixed(1);
  const max = Math.max(0, ...points.flatMap(q => keys.map(k => q[k]))), min = Math.min(0, ...points.flatMap(q => keys.map(k => q[k])));
  const x = d => daysBetween(from, d) / days * CS_TODAY, y = v => base - (v - min) / (max - min || 1) * (base - CS_TOP);
  const path = k => `M0 ${f(y(0))}${points.map(q => `H${f(x(q.date))}V${f(y(q[k]))}`).join('')}H${CS_W}`, last = points[points.length - 1];
  const edge = v => `<path d="M0 ${f(y(v))}H${CS_W}" stroke="var(--line)" stroke-dasharray="3 5"/><text x="0" y="${f(v < 0 ? y(v) - 4 : y(v) - 5)}">${csSum(v, !i)}</text>`;
  const sales = i ? [] : points.filter((q, n) => Math.abs(q.dirty - (n ? points[n - 1].dirty : 0)) > .5);
  return `<svg class="chart cs-chart" viewBox="0 0 ${CS_W} ${H}" data-min="${min}" data-max="${max}" role="img" aria-label="${lines.map(([k, n]) => `${n}: ${csSum(last[k], !i)}`).join(', ')}">
    <defs>${keys.map(k => `<linearGradient id="csFill-${k}" gradientUnits="userSpaceOnUse" x1="0" y1="${f(y(max > 0 ? max : min))}" x2="0" y2="${f(y(0))}"><stop offset="0" stop-color="${CS_TONE[k]}" stop-opacity=".24"/><stop offset="1" stop-color="${CS_TONE[k]}" stop-opacity="0"/></linearGradient>`).join('')}</defs>
    ${max > 0 ? edge(max) : ''}${min < 0 ? edge(min) : ''}
    ${keys.map(k => `<path class="area" d="${path(k)}V${f(y(0))}H0Z" fill="url(#csFill-${k})"/>`).join('')}
    <path d="M0 ${f(y(0))}H${CS_W}" stroke="var(--ink2)" opacity=".45"/>
    ${keys.map(k => `<path class="glowline" pathLength="1" d="${path(k)}" fill="none" stroke="${CS_TONE[k]}" stroke-width="7" stroke-linejoin="round" opacity=".3"/>`).join('')}
    ${keys.map(k => `<path class="wire" pathLength="1" d="${path(k)}" fill="none" stroke="${CS_TONE[k]}" stroke-width="${k === 'dirty' ? 5.2 : 2.2}" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
    ${sales.length <= 40 ? `<g class="area">${sales.map(q => `<circle cx="${f(x(q.date))}" cy="${f(y(q.dirty))}" r="3" fill="${CS_TONE.dirty}" stroke="var(--card)" stroke-width="1.4"/>`).join('')}</g>` : ''}
    <g class="probe"><path d="M${CS_W} 0V${H}" stroke="var(--ink2)" opacity=".5"/>${keys.map(k => `<circle cx="${CS_W}" cy="${f(y(last[k]))}" r="4.2" fill="${CS_TONE[k]}" stroke="var(--card)" stroke-width="2"/>`).join('')}</g>
  </svg>`;
}
function csProbe(e) {
  const svg = e.target.closest && e.target.closest('.cs-chart'); if (!svg || (e.type === 'pointermove' && e.pointerType === 'touch' && !e.isPrimary)) return;
  const box = svg.closest('.cs-plots'), pts = JSON.parse(box.dataset.points), r = svg.getBoundingClientRect(), days = +box.dataset.days, day = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width * CS_W / CS_TODAY)) * days);
  const q = pts.reduce((a, x) => (x[0] <= day ? x : a), [0, 0, 0, 0, 0]), at = { dirty: q[1], clean: q[2], out: q[3], got: q[4] }, date = addDays(box.dataset.from, day), x = day < days ? (day / days * CS_TODAY).toFixed(1) : CS_W;
  box.querySelectorAll('.cs-readout').forEach((el, i) => { el.innerHTML = csReadout(i, at); });
  box.querySelectorAll('.cs-chart').forEach(s => {
    const H = s.viewBox.baseVal.height, min = +s.dataset.min, max = +s.dataset.max, [line, ...dots] = $('.probe', s).children, i = H > 100 ? 0 : 1;
    line.setAttribute('d', `M${x} 0V${H}`);
    dots.forEach((c, n) => { c.setAttribute('cx', x); c.setAttribute('cy', (H - 6 - (at[CS_PLOTS[i][n][0]] - min) / (max - min || 1) * (H - 6 - CS_TOP)).toFixed(1)); });
  });
  $('#csWhen').textContent = `На ${D(date).getDate()} ${MONTHS_GEN[mIdx(date)]} ${date.slice(0, 4)}`;
}
document.addEventListener('pointerdown', csProbe, { passive: true });
document.addEventListener('pointermove', csProbe, { passive: true });

// ---------- аналитика
function csStats(p) {
  const part = (n, sub, v, plus, last) => `<div class="cs-part${last ? ' total' : ''}"><span class="what"><b>${n}</b>${sub ? `<span>${sub}</span>` : ''}</span><span class="sum ${plus ? csTone(v) : ''}">${csSum(v, plus)}</span></div>`;
  const sold = p.done.length || p.exit ? `<section class="panel"><h2>Откуда профит</h2>${p.sales.real || !p.sales.steam ? part('Продано за реальные', '', p.sales.real) : ''}${p.sales.steam ? part('Продано в Steam', '', csFace() * p.sales.steam) : ''}${part('Стоило при покупке', 'по средней цене', p.base)}
      ${part('Грязный профит', p.base > 0 ? pct(p.dirty / p.base) : '', p.dirty, true, true)}${part('Чистый профит', p.exit ? `из него вывод из Steam ${csSum(p.exit, true)}` : 'дошло до реальных денег', p.clean, true, true)}
      ${p.sales.steam || p.exit ? '<p class="muted">Деньги из Steam попадают в чистый, когда они выведены или когда за реальные продано то, что на них куплено.</p>' : ''}</section>` : '';
  return sold + csMix() + (p.games ? `<p class="muted cs-gap">На игры и прочее в Steam ушло ${steamMark(p.games)}, в профит это не входит.</p>` : '');
}
function csMix() {
  const by = new Map(), sets = S.csMix === 'set', face = csFace();
  for (const d of S.cs.deals) {
    if (d.kind !== 'buy' || !d.price) continue;
    const item = csItem(d.item), v = d.price * d.qty * (d.pay === 'steam' ? face : 1), key = sets ? item.set || CS_TYPES[item.type][0] : CS_TYPES[item.type][0], tone = csColor(item);
    const g = by.get(key) || { key, value: 0, qty: 0, tones: new Map(), icon: CS_TYPES[item.type][1] };
    g.value += v; g.qty += d.qty; g.tones.set(tone, (g.tones.get(tone) || 0) + v); by.set(key, g);
  }
  if (!by.size) return '';
  let list = [...by.values()].sort((a, b) => b.value - a.value); const all = list.reduce((s, x) => s + x.value, 0) || 1;
  if (list.length > 13) { const rest = list.slice(12), add = k => rest.reduce((s, x) => s + x[k], 0); list = list.slice(0, 12).concat({ key: `Остальные: ${rest.length}`, value: add('value'), qty: add('qty'), icon: CS_TYPES[10][1], tones: new Map([['#939CAF', 1]]) }); }
  const color = g => [...g.tones].sort((a, b) => b[1] - a[1])[0][0];
  const title = k => k.replace(/^The /, '').replace(/ Collection$/, '');
  return `<section class="breakdown cs-gap"><h2>Что куплено</h2>${csSeg('cs-mix', S.csMix, [['type', 'По типу'], ['set', 'По коллекции']], 'Как разбить')}
    <div class="cs-stack" aria-hidden="true">${list.map(g => `<i style="flex-grow:${(g.value / all).toFixed(4)};--tone:${color(g)}"></i>`).join('')}</div>
    ${list.map(g => `<div class="item"><span class="chip" style="--tone:${color(g)}">${ico(g.icon, 21, 1.8)}</span>
      <span class="what"><b>${esc(title(g.key))}</b><span>${share(g.value, all)}%${g.qty ? `, ${NF0.format(g.qty)} шт` : ''}</span><span class="bar"><i style="width:${(g.value / all * 100).toFixed(2)}%;background:${color(g)}"></i></span></span>
      <span class="sum">${csSum(g.value)}</span></div>`).join('')}</section>`;
}

// ---------- сделки
function csDealRow(d) {
  const item = d.item && csItem(d.item), sum = item ? d.price * d.qty : 0, wallet = d.acc ? acc(d.acc).name : d.link ? 'записано расходом' : '';
  const icon = (name, tone) => `<span class="chip" style="--tone:${tone}">${ico(name, 21, 1.8)}</span>`;
  let title = CS_DEALS[d.kind], sub = wallet, right = '', pic;
  if (item) {
    const { name, wear } = csName(item), out = d.kind === 'buy';
    title = name; pic = csTile(item); sub = [CS_DEALS[d.kind].toLowerCase(), wear, `${NF0.format(d.qty)} шт`, wallet].filter(Boolean).join(', ');
    right = !sum ? 'бесплатно' : d.pay === 'steam' ? steamMark(out ? -sum : sum, true) : `<span class="${out ? '' : 'pos'}">${money(out ? -sum : sum, true)}</span>`;
    const gain = csPortfolio().gains.get(d.id); if (gain !== undefined) right += `<small class="${csTone(gain)}">профит ${csSum(gain, true)}</small>`;
  } else if (d.kind === 'topup') { pic = icon('plus', '#629CFB'); right = steamMark(d.steam, true) + `<small>за ${money(d.real)}</small>`; }
  else if (d.kind === 'cashout') { pic = icon('banknote', '#37CE99'); right = `<span class="pos">${money(d.real, true)}</span><small>${steamMark(-d.steam, true)}</small>`; }
  else { pic = icon(d.kind === 'spend' ? 'gamepad-2' : 'pencil', '#86ACC5'); right = steamMark(d.kind === 'spend' ? -d.steam : d.steam, true); }
  return `<button type="button" class="item" data-act="cs-deal" data-id="${esc(d.id)}">${pic}<span class="what"><b>${esc(title)}</b><span>${esc([sub, d.note].filter(Boolean).join(', '))}</span></span><span class="sum">${right}</span></button>`;
}
function csTimeline(list) {
  const days = new Map(); csOrder(list).reverse().forEach(d => days.set(d.date, (days.get(d.date) || []).concat(d)));
  return `<div class="timeline cs-deals">${[...days].map(([date, l]) => `<section class="day"><div class="day-head"><h2>${dayLabel(date)}</h2></div>${l.map(csDealRow).join('')}</section>`).join('')}</div>`;
}
const csDeals = () => {
  const list = csOrder(S.cs.deals).reverse(), cut = S.csAll === 'deals' ? list : list.slice(0, CS_PAGE);
  return `${csImportNote()}<div class="cs-files">${S.cs.files.map(f => { const n = S.cs.deals.filter(d => d.src === f.id).length; return `<button type="button" class="item" data-act="cs-batch" data-id="${esc(f.id)}"><span class="chip neutral">${ico('list')}</span><span class="what"><b>${esc(f.name)}</b><span>${n} ${plural(n, 'сделка', 'сделки', 'сделок')}, загружено ${dayWord(D(f.at))}</span></span>${ico('chevron-right', 16, 1.8)}</button>`; }).join('')}
    <button type="button" class="btn cs-all" data-act="cs-file">Загрузить сделки из файла</button></div>
    ${csTimeline(cut)}${cut.length < list.length ? `<button type="button" class="btn cs-all" data-act="cs-all" data-v="deals">Показать все: ${list.length}</button>` : ''}`;
};

// ---------- справочник предметов
const csBook = { items: null, sets: [], stickers: null, wait: null };
async function csLoad(file) {
  const cache = self.caches ? await caches.open('cs-book-v1').catch(() => null) : null;
  let hit = file === './cs-stickers.json' && cache ? await cache.match(file) : null;
  if (!hit) { hit = await fetch(file); if (!hit.ok) throw new Error(hit.status); if (file === './cs-stickers.json' && cache) cache.put(file, hit.clone()).catch(() => {}); }
  return hit.json();
}
const squash = s => s.toLowerCase().replace(/[^a-zа-яё0-9★]+/g, '');
const csIndex = rows => rows.map(row => ({ row, key: squash(row[0]), set: row[4] >= 0 && csBook.sets[row[4]] ? squash(csBook.sets[row[4]]) : '' }));
const loadItems = () => csBook.wait || (csBook.wait = csLoad('./cs-items.json').then(d => { csBook.sets = d.sets; csBook.items = csIndex(d.items); }).catch(() => { csBook.wait = null; }));
let stickersWait = null;
const loadStickers = () => stickersWait || (stickersWait = csLoad('./cs-stickers.json').then(d => { csBook.stickers = csIndex(d.items); }).catch(() => { stickersWait = null; }));
const CS_WORDS = [['кейс', 'case'], ['терминал', 'terminal'], ['капсул', 'capsule'], ['наклейк', 'sticker'], ['стикер', 'sticker'], ['сувенир', 'souvenir'], ['брелок', 'charm'], ['брелк', 'charm'], ['нашивк', 'patch'],
  ['нож', '★'], ['перчатк', 'gloves'], ['музык', 'musickit'], ['авп', 'awp'], ['калаш', 'ak47'], ['ак47', 'ak47'], ['дигл', 'deserteagle'], ['юсп', 'usps'], ['глок', 'glock18'], ['эмк', 'm4a'], ['голо', 'holo'], ['голд', 'gold'], ['коллекци', 'collection']];
const csTokens = q => q.toLowerCase().split(/\s+/).map(squash).filter(Boolean).map(w => { const t = CS_WORDS.find(([k]) => w.startsWith(k)); return t ? t[1] : w; });
function csFind(q) {
  const words = csTokens(q); if (!words.length || !csBook.items) return [];
  const look = list => {
    const out = [];
    for (const x of list) {
      if (!words.every(w => x.key.includes(w) || x.set.includes(w))) continue;
      const own = words.filter(w => x.key.includes(w)).length;
      out.push([(own < words.length ? 40 : 0) + (x.key.startsWith(words[0]) ? 0 : 10) + (x.row[1] === 1 ? 0 : 3) + x.key.length / 100, x.row]);
    }
    return out;
  };
  let hits = look(csBook.items);
  if (csBook.stickers && (hits.length < 8 || words.includes('sticker'))) hits = hits.concat(look(csBook.stickers));
  return hits.sort((a, b) => a[0] - b[0]).slice(0, 8).map(x => x[1]);
}
const rowItem = r => ({ name: r[0], type: r[1], tone: CS_TONES[r[2]], img: r[3], set: r[4] >= 0 ? csBook.sets[r[4]] : '' });
function csHits() {
  const box = $('#csHits'), F = S.form; if (!box || !F) return;
  const q = F.q.trim(), hits = csFind(q);
  const line = (item, attrs, sub) => `<button type="button" class="item" ${attrs}>${csTile(item)}<span class="what"><b>${esc(item.name)}</b><span>${esc(sub)}</span></span></button>`;
  F.hits = hits;
  if (!q) {
    const own = csHeld().slice(0, 5);
    box.innerHTML = own.length ? `<p class="muted">Уже в портфеле</p>${own.map(x => line(x.item, `data-act="cs-own" data-id="${esc(x.item.id)}"`, `${NF0.format(x.qty)} шт`)).join('')}` : '';
    return;
  }
  const waiting = !csBook.items ? '<p class="muted">Загружаю список предметов.</p>' : '';
  box.innerHTML = waiting + hits.map((r, i) => { const it = rowItem(r); return line(it, `data-act="cs-pick" data-v="${i}"`, it.set ? it.set.replace(/^The /, '') : CS_TYPES[it.type][0]); }).join('')
    + `<button type="button" class="btn link" data-act="cs-pick" data-v="own">Добавить как «${esc(q)}»</button>`;
  if (!csBook.items) loadItems().then(() => { if (csBook.items && S.form === F && $('#csHits')) csHits(); });
  else if (!csBook.stickers && q.length > 2 && (csTokens(q).includes('sticker') || hits.length < 3)) loadStickers().then(() => { if (csBook.stickers && S.form === F) csHits(); });
}

// ---------- форма сделки
const CS_PAY = [['steam', 'Баланс Steam', 'gamepad-2', '#629CFB'], ['real', 'Реальные деньги', 'banknote', '#37CE99']];
const csSame = list => (list.every(d => d.pay === list[0]?.pay) ? list[0]?.pay : null);
const realAccounts = () => S.meta.accounts.filter(a => a.id !== CS_ID);
function csSheet(kind = 'buy', { deal, item } = {}) {
  const wallets = realAccounts(), base = wallets.find(a => a.id === S.meta.lastAcc) || wallets[0];
  const it = deal ? deal.item : item;
  S.form = { cs: true, id: deal?.id || null, created: deal?.created, link: deal?.link || null, type: deal?.kind || kind, q: '', item: it || null, pick: null, wear: '', extra: '',
    qty: deal?.qty ? String(deal.qty) : '1', price: deal?.item ? amountText(deal.price) : '', pay: deal?.pay || S.csPay || 'steam', fee: false, past: !!deal?.past, src: deal?.src, key: deal?.key,
    acc: deal ? deal.acc || '' : base ? base.id : '', real: deal && !deal.item ? amountText(deal.real || 0) : '', steam: deal && !deal.item ? amountText(deal.steam || 0) : '', date: deal?.date || today(), note: deal?.note || '' };
  if (!deal && kind === 'sell' && !it) { const held = csHeld(); if (held.length === 1) S.form.item = held[0].item.id; }
  loadItems(); csDraw(true);
}
function csRead() { const f = $('#csForm'), F = S.form; if (!f) return; for (const k of ['q', 'qty', 'price', 'real', 'steam', 'date', 'note']) if (f[k]) F[k] = f[k].value; if (f.fee) F.fee = f.fee.checked; if (f.past) F.past = f.past.checked; }
function csFull(F) {
  if (!F.pick) return null;
  let name = F.pick.name; if (F.extra === 'st') name = name.startsWith('★') ? '★ StatTrak™' + name.slice(1) : 'StatTrak™ ' + name; if (F.extra === 'sv') name = 'Souvenir ' + name;
  return name + (F.wear ? ` (${CS_WEARS.find(w => w[0] === F.wear)[1]})` : '');
}
const csChips = (label, act, sel, list) => `<div class="field"><span>${label}</span><div class="chips" role="group" aria-label="${label}">${list.map(([v, n, icon, color]) => `<button type="button" class="${icon ? '' : 'plain'}" data-act="${act}" data-v="${esc(v)}" aria-pressed="${sel === v}" style="--sel:${color || 'var(--accent)'}">${icon ? ico(icon, 18) : ''}${esc(n)}</button>`).join('')}</div></div>`;
const csWallets = (label, sel) => csChips(label, 'cs-acc', sel, realAccounts().map(a => [a.id, a.name, a.icon, homeColor(a.color)]).concat([['', 'Не менять кошельки', 'eye-off', '#939CAF']]));
function csTotalLine() {
  const el = $('#csSumLine'), F = S.form; if (!el) return;
  const qty = csQty(F.qty), price = csAmount(F.price), net = F.fee ? Math.floor(price / STEAM_FEE) : price;
  const show = F.pay === 'steam' ? moneyS : money;
  el.textContent = isNaN(price) || isNaN(qty) || (qty === 1 && !F.fee) ? '' : F.fee ? `На баланс придёт ${show(net * qty)}` : `Всего ${show(price * qty)}`;
}
const csAmount = s => { const t = String(s).replace(/(руб\.?|pуб\.?|р\.?|[₽$€₸]|Br)\s*$/i, '').trim(); return /^0+([.,]0*)?$/.test(t) ? 0 : parseAmount(t); };
const csQty = s => { const v = Number(String(s).replace(/\s/g, '')); return Number.isInteger(v) && v > 0 && v < 1e6 ? v : NaN; };
function csDraw(first) {
  const F = S.form, trade = F.type === 'buy' || F.type === 'sell', buy = F.type === 'buy', held = csHeld();
  const edit = !!F.id, chosen = F.item ? csItem(F.item) : F.pick, m = S.meta.currency;
  const seg = edit ? '' : `<div class="seg fit" role="group" aria-label="Что записать">${['buy', 'sell', 'topup', 'cashout'].map(k => `<button type="button" data-act="cs-type" data-v="${k}" aria-pressed="${F.type === k}">${CS_DEALS[k]}</button>`).join('')}</div>`;
  let body = '';
  if (trade) {
    const card = chosen && `<div class="cs-chosen" style="--tone:${csColor(chosen)}">${csPic(chosen, 256)}<div><b>${esc(chosen.name)}</b>${edit || F.lock ? '' : '<button type="button" class="btn link" data-act="cs-drop">Выбрать другой</button>'}</div></div>`;
    const sellList = `<div class="cs-hits">${held.length ? held.map(x => `<button type="button" class="item" data-act="cs-own" data-id="${esc(x.item.id)}">${csTile(x.item)}<span class="what"><b>${esc(x.item.name)}</b><span>есть ${NF0.format(x.qty)} шт</span></span></button>`).join('') : '<p class="muted">Продавать пока нечего: сначала запишите покупку.</p>'}</div>`;
    if (!chosen) body = buy ? `<label class="field"><span>Предмет</span><input name="q" value="${esc(F.q)}" placeholder="Fracture Case, АВП, Overpass 2024" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="cs-hits" id="csHits"></div>` : sellList;
    else {
      const row = F.row, wears = row && row[5] ? CS_WEARS.filter((_, i) => row[5] & 1 << i).map(([w]) => [w, w]) : [];
      const extras = row && row[6] ? [['', 'Обычный']].concat(row[6] & 1 ? [['st', 'StatTrak™']] : [], row[6] & 2 ? [['sv', 'Souvenir']] : []) : [];
      const have = !buy && held.find(x => x.item.id === F.item);
      body = card + (wears.length ? csChips('Износ', 'cs-wear', F.wear, wears) : '') + (extras.length > 1 ? csChips('Вариант', 'cs-extra', F.extra, extras) : '')
        + csChips(buy ? 'Чем заплачено' : 'Куда пришли деньги', 'cs-pay', F.pay, CS_PAY)
        + `<div class="cs-pair"><label class="field"><span>${buy ? 'Цена за штуку' : 'Получено за штуку'}, ${F.pay === 'steam' ? csCur() : m}</span><input name="price" inputmode="decimal" value="${esc(F.price)}" placeholder="0" autocomplete="off"></label>
        <label class="field"><span>Сколько${have ? ` из ${NF0.format(have.qty)}` : ''}</span><input name="qty" inputmode="numeric" value="${esc(F.qty)}" autocomplete="off"></label></div>
        ${!buy && F.pay === 'steam' ? `<label class="switch"><span>Вычесть комиссию Steam<small>Если вписана цена, которую платит покупатель.</small></span><input type="checkbox" name="fee" ${F.fee ? 'checked' : ''}></label>` : ''}
        <p class="cs-sumline" id="csSumLine"></p>${F.pay === 'steam' ? `<label class="switch"><span>Не менять баланс Steam<small>Для давних сделок: сегодняшний баланс останется как есть.</small></span><input type="checkbox" name="past" ${F.past ? 'checked' : ''}></label>` : ''}${F.pay === 'real' ? csWallets(buy ? 'Списать с' : 'Зачислить на', F.acc) : ''}`;
    }
  } else {
    const top = F.type === 'topup', real = `<label class="field"><span>${top ? 'Заплачено' : 'Пришло на руки'}, ${m}</span><input name="real" inputmode="decimal" value="${esc(F.real)}" placeholder="0" autocomplete="off"></label>`;
    const steam = `<label class="field"><span>${top ? 'Пришло в Steam' : 'Ушло из Steam'}, ${csCur()}</span><input name="steam" inputmode="decimal" value="${esc(F.steam)}" placeholder="0" autocomplete="off"></label>`;
    body = `<div class="cs-pair arrow">${top ? real + ico('arrow-right', 18) + steam : steam + ico('arrow-right', 18) + real}</div>
      ${top ? '' : '<p class="muted cs-tip">Для прямого обмена баланса на деньги. Если вывод идёт через предмет, запишите покупку за Steam и продажу за реальные.</p>'}
      ${F.link ? '<p class="muted cs-tip">Уже записано расходом, кошелёк второй раз не меняется.</p>' : csWallets(top ? 'Списать с' : 'Зачислить на', F.acc)}`;
  }
  const ready = !trade || chosen;
  openSheet(`${sheetHead(edit ? CS_DEALS[F.type] : 'Новая сделка')}<form id="csForm" novalidate>${seg}${body}
    ${ready ? `<label class="field"><span>Дата</span><input type="date" name="date" value="${esc(F.date)}" required></label>
    <label class="field"><span>Комментарий</span><input name="note" maxlength="120" placeholder="Необязательно" value="${esc(F.note)}" autocomplete="off"></label>
    <p class="err" id="csErr" role="alert"></p><div class="actions ${edit ? 'two' : ''}">${edit ? '<button type="button" class="btn danger" data-act="cs-del">Удалить</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div>` : ''}</form>`,
  first && !edit ? (trade ? (chosen ? 'input[name=price]' : 'input[name=q]') : `input[name=${F.type === 'topup' ? 'real' : 'steam'}]`) : null);
  sheet.classList.toggle('tall', buy && !chosen); csHits(); csTotalLine();
}

// Запись и её зеркальный перевод сохраняются одной операцией: либо обе, либо ни одной.
function csCommit(cs, puts = [], dels = []) {
  return new Promise((res, rej) => {
    const t = db.h.transaction(['tx', 'meta'], 'readwrite'), s = t.objectStore('tx'), m = t.objectStore('meta');
    puts.forEach(x => s.put(x)); dels.forEach(id => s.delete(id)); m.put(cs, 'cs'); m.put(S.meta, 'meta');
    t.oncomplete = () => { S.cs = cs; const gone = new Set(dels.concat(puts.map(x => x.id))); S.tx = S.tx.filter(x => !gone.has(x.id)).concat(puts); res(); };
    t.onerror = t.onabort = () => rej(t.error);
  });
}
function csAccount() {
  if (S.meta.accounts.some(a => a.id === CS_ID)) return;
  S.meta.accounts.push({ id: CS_ID, name: 'Кс', start: 0, icon: 'crosshair', color: PALETTE[6], inTotal: false });
}
function csMirror(d) {
  const amount = d.kind === 'topup' || d.kind === 'cashout' ? d.real : d.pay === 'real' ? d.price * d.qty : 0;
  if (!d.acc || d.link || !amount) return null;
  const out = d.kind === 'topup' || d.kind === 'buy', what = d.item ? csItem(d.item).name + (d.qty > 1 ? `, ${d.qty} шт` : '') : d.kind === 'topup' ? 'Пополнение Steam' : 'Вывод из Steam';
  return { id: 'cs-' + d.id, type: 'transfer', amount, acc: out ? d.acc : CS_ID, to: out ? CS_ID : d.acc, date: d.date, note: what, created: d.created, cs: d.id };
}
async function csSave(deal, items = S.cs.items) {
  const next = { ...S.cs, items, deals: S.cs.deals.filter(x => x.id !== deal.id).concat(deal) };
  const short = csCalc(csOrder(next.deals)).short;
  if (short) throw new Error(short.id === deal.id ? 'Столько штук на эту дату ещё не куплено.' : `Тогда не сойдётся продажа от ${dayWord(D(short.date))}: штук не хватит.`);
  csAccount(); const old = S.cs; S.cs = next; const mirror = csMirror(deal); S.cs = old;
  await csCommit(next, mirror ? [mirror] : [], mirror ? [] : ['cs-' + deal.id]);
}
async function csSubmit() {
  csRead(); const F = S.form, err = m => { $('#csErr').textContent = m; }, trade = F.type === 'buy' || F.type === 'sell';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(F.date)) return err('Укажите дату.');
  if (F.date > today()) return err('Дата ещё не наступила.');
  const d = { id: F.id || uid(), kind: F.type, date: F.date, note: F.note.trim(), created: F.created || Date.now(), acc: F.acc || null };
  if (F.link) d.link = F.link;
  let items = S.cs.items;
  if (trade) {
    if (F.row && F.row[5] && !F.wear) return err('Выберите износ.');
    const price = csAmount(F.price), qty = csQty(F.qty);
    if (isNaN(price)) return err('Введите цену. Если предмет выпал бесплатно, поставьте 0.');
    if (isNaN(qty)) return err('Количество: целое число больше нуля.');
    let id = F.item;
    if (!id) {
      const name = csFull(F), same = items.find(x => x.name.toLowerCase() === name.toLowerCase());
      id = same ? same.id : uid();
      if (!same) items = items.concat({ id, name, type: F.pick.type, tone: F.pick.tone, img: F.pick.img, set: F.pick.set || '', prices: [] });
    }
    Object.assign(d, { item: id, qty, price: F.fee && F.type === 'sell' && F.pay === 'steam' ? Math.floor(price / STEAM_FEE) : price, pay: F.pay });
    if (F.pay === 'steam') d.acc = null;
    if (F.pay === 'steam' ? F.past : !d.acc) d.past = true;
    // Сделка из файла помнит свою строку: повторная загрузка её не удвоит, даже после правки.
    if (F.src) Object.assign(d, { src: F.src, key: F.key, fixed: true });
    if (!F.id) S.csPay = F.pay;
  } else {
    const real = csAmount(F.real), steam = csAmount(F.steam);
    if (isNaN(real) || (!real && F.type === 'cashout')) return err(F.type === 'topup' ? 'Введите, сколько заплачено.' : 'Введите, сколько пришло на руки.');
    if (!(steam > 0)) return err('Введите сумму в Steam.');
    Object.assign(d, { real, steam });
  }
  try { await csSave(d, items); } catch (e) { return err(e?.message || 'Не удалось сохранить.'); }
  if (d.acc && S.meta.lastAcc !== d.acc) { S.meta.lastAcc = d.acc; await saveMeta(); }
  closeSheet(); render(); const gain = csPortfolio().gains.get(d.id);
  toast(F.id ? 'Изменения сохранены' : gain === undefined ? 'Сделка записана' : `Продажа записана, профит ${csSum(gain, true)}`);
}
async function csDelete(id) {
  const deal = S.cs.deals.find(x => x.id === id); if (!deal) return;
  const next = { ...S.cs, deals: S.cs.deals.filter(x => x.id !== id) }, short = csCalc(csOrder(next.deals)).short;
  if (short) { const e = $('#csErr'); const m = 'Сначала удалите продажи этого предмета: без покупки они не сойдутся.'; if (e) e.textContent = m; else toast(m); return; }
  await csCommit(next, [], ['cs-' + id]); closeSheet(); render();
  toast('Сделка удалена', 'Вернуть', async () => { await csSave(deal); render(); toast('Сделка возвращена'); });
}
function csDealSheet(id) {
  const d = S.cs.deals.find(x => x.id === id); if (!d) return;
  if (d.kind !== 'spend' && d.kind !== 'fix') return csSheet(d.kind, { deal: d });
  S.form = { cs: true, id };
  openSheet(`${sheetHead(CS_DEALS[d.kind])}<p class="muted">${dayLabel(d.date)}: ${steamMark(d.kind === 'spend' ? -d.steam : d.steam, true)}. ${d.kind === 'spend' ? 'Потрачено внутри Steam, в профит не входит.' : 'Баланс Steam подогнан под настоящий, на профит не влияет.'}</p>
    <div class="actions" style="margin-top:16px"><button type="button" class="btn danger" data-act="cs-del">Удалить запись</button></div>`);
}

// ---------- карточка предмета
function csItemSheet(id) {
  const item = csItem(id), p = csPortfolio(), x = p.rows.find(r => r.item.id === id), flow = p.pos.get(id); if (!flow) return closeSheet();
  S.form = { cs: true, item: id };
  const { out, got, sold, dirty, clean } = flow, each = x ? csEach(x) : '', win = v => `<i class="${csTone(v)}">${csSum(v, true)}</i>`;
  const facts = [['Потрачено', csBoth(out.real, out.steam)]];
  if (sold) facts.push([`Продано ${NF0.format(sold)} шт за`, csBoth(got.real, got.steam)], ['Грязный профит', win(dirty)], ['Чистый профит', win(clean)]);
  if (x) facts.push(['Осталось', `${NF0.format(x.qty)} шт`]);
  if (each) facts.push(['Средняя покупка', each]);
  openSheet(`${sheetHead(esc(csName(item).name))}<div class="cs-item" style="--tone:${csColor(item)}">
    <div class="cs-big">${csPic(item, 360)}</div>
    <p class="muted">${esc([csName(item).wear, item.set.replace(/^The /, '') || CS_TYPES[item.type][0]].filter(Boolean).join(', '))}</p>
    <dl class="cs-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${x ? `<div class="actions pair"><button type="button" class="btn" data-act="cs-more" data-id="${esc(id)}">Докупить</button><button type="button" class="btn primary" data-act="cs-sell" data-id="${esc(id)}">Продать</button></div>` : ''}
    ${S.cs.deals.filter(d => d.item === id && d.kind === 'buy' && d.past).length > 1 ? csChips('Все давние покупки оплачены', 'cs-payall', csSame(S.cs.deals.filter(d => d.item === id && d.kind === 'buy' && d.past)), CS_PAY) : ''}
    ${csTimeline(S.cs.deals.filter(d => d.item === id))}</div>`);
}

// ---------- баланс, курс, старые записи
function csBalanceSheet() {
  const c = csCalc(); S.form = { cs: true, why: 'fix', now: c.steam };
  openSheet(`${sheetHead('Баланс Steam')}<form id="csBalance" novalidate>
    <label class="amount"><span class="sr">Сейчас на балансе</span><input name="bal" inputmode="decimal" autocomplete="off" placeholder="0" value="${S.cs.deals.length ? esc(amountText(c.steam)) : ''}"><span>${esc(csCur())}</span></label>
    <p class="muted cs-tip">Впишите, сколько на балансе на самом деле.</p>
    ${S.cs.deals.length ? csChips('Откуда разница', 'cs-why', 'fix', [['fix', 'Просто сверить', 'check'], ['spend', 'Игры и прочее', 'gamepad-2']]) : ''}
    <p class="err" id="csErr" role="alert"></p><div class="actions"><button type="submit" class="btn primary">Сохранить</button></div>${S.cs.deals.length ? '<button type="button" class="btn link cs-all" data-act="cs-rate">Валюта Steam</button>' : ''}</form>`, S.cs.deals.length ? null : 'input[name=bal]');
}
function csRateSheet() {
  const out = S.cs.deals.filter(d => d.kind === 'cashout'), s = out.reduce((a, d) => a + d.steam, 0), r = out.reduce((a, d) => a + d.real, 0), own = s ? Math.round(r / s * 1000) / 10 : 0;
  S.form = { cs: true, cur: csCur() };
  openSheet(`${sheetHead('Валюта Steam')}<form id="csRate" novalidate>${csChips('В чём кошелёк Steam', 'cs-cur', S.form.cur, CURRENCIES.map(c => [c, c]))}
    <div id="csRateBox" ${S.form.cur === S.meta.currency ? 'hidden' : ''}><p class="muted cs-tip">Сколько стоят 100 единиц этой валюты в ваших деньгах. По этому курсу продажи в Steam входят в грязный профит.</p>
    <label class="amount"><span class="sr">Курс</span><input name="rate" inputmode="decimal" autocomplete="off" value="${esc(String(Math.round(S.cs.rate * 1e4) / 100).replace('.', ','))}"><span>${esc(S.meta.currency)} за 100</span></label>
    ${own ? `<div class="chips" style="margin-bottom:14px"><button type="button" class="plain" data-act="cs-ownrate" data-v="${own}">По вашим выводам ${String(own).replace('.', ',')}</button></div>` : ''}</div>
    <p class="err" id="csErr" role="alert"></p><div class="actions"><button type="submit" class="btn primary">Сохранить</button></div></form>`);
}
// Старые расходы с категорией Steam можно отметить как пополнения. Сами записи не меняются.
function csOldTopups() {
  const cats = new Set(S.meta.categories.filter(c => c.type === 'expense' && /steam|стим/i.test(c.name)).map(c => c.id)), used = new Set(S.cs.deals.map(d => d.link).filter(Boolean));
  return S.tx.filter(t => t.type === 'expense' && cats.has(t.cat) && !used.has(t.id)).sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
}
function csImportNote() {
  const old = csOldTopups(); if (!old.length || S.cs.skipOld) return '';
  return `<div class="note cs-old"><span>В расходах есть «Steam»: ${old.length} ${plural(old.length, 'запись', 'записи', 'записей')} на ${money(old.reduce((s, t) => s + t.amount, 0))}. Что из этого пополнения для кс?</span><button type="button" data-act="cs-old">Выбрать</button></div>`;
}
function csOldSheet() {
  const old = csOldTopups(); S.form = { cs: true };
  openSheet(`${sheetHead('Прошлые пополнения')}<form id="csOld" novalidate><p class="muted cs-tip">Отметьте траты, которые шли на инвестиции. Сами записи останутся расходами, кошельки не изменятся. Сумма в Steam ставится такой же, поправить её можно в сделке.</p>
    <div class="cs-pricelist">${old.map(t => `<label class="item"><input type="checkbox" name="t" value="${esc(t.id)}"><span class="what"><b>${esc(t.note || 'Steam')}</b><span>${dayLabel(t.date)}</span></span><span class="sum">${money(t.amount)}</span></label>`).join('')}</div>
    <div class="actions two"><button type="button" class="btn" data-act="cs-skip">Больше не предлагать</button><button type="submit" class="btn primary">Добавить</button></div></form>`);
}

// ---------- события вкладки
async function csAct(act, v, id, b) {
  const F = S.form;
  switch (act) {
    case 'cs-tab': S.tab = 'cs'; render(); scroller.scrollTop = 0; break;
    case 'cs-view': { S.csView = v; S.csAll = ''; const y = scroller.scrollTop; render(); scroller.scrollTop = y; break; }
    case 'cs-span': case 'cs-mix': case 'cs-sort': { if (act === 'cs-span') S.csSpan = v; else if (act === 'cs-mix') S.csMix = v; else S.csSort = S.csSort === 'new' ? 'value' : 'new'; const y = scroller.scrollTop; render(); scroller.scrollTop = y; break; }
    case 'cs-add': csSheet(v || 'buy'); break;
    case 'cs-more': csSheet('buy', { item: id }); break;
    case 'cs-sell': csSheet('sell', { item: id }); break;
    case 'cs-item': csItemSheet(id); break;
    case 'cs-deal': csDealSheet(id); break;
    case 'cs-del': csDelete(F.id); break;
    case 'cs-type': { csRead(); const was = F.type; F.type = v; if ((v === 'sell') !== (was === 'sell')) { F.item = F.pick = F.row = null; F.wear = F.extra = ''; const held = csHeld(); if (v === 'sell' && held.length === 1) F.item = held[0].item.id; } csDraw(); break; }
    case 'cs-pick': { csRead(); const r = v === 'own' ? null : F.hits[+v]; F.row = r; F.pick = r ? rowItem(r) : { name: F.q.trim(), type: 10, tone: CS_TONES[3], img: '', set: '' }; const w = r && r[5] ? CS_WEARS.filter((_, i) => r[5] & 1 << i) : []; F.wear = w.length === 1 ? w[0][0] : ''; F.extra = ''; csDraw(true); break; }
    case 'cs-own': csRead(); F.item = id; csDraw(true); break;
    case 'cs-drop': csRead(); F.item = F.pick = F.row = null; F.wear = F.extra = ''; csDraw(true); break;
    case 'cs-wear': csRead(); F.wear = v; csDraw(); break;
    case 'cs-extra': csRead(); F.extra = v; csDraw(); break;
    case 'cs-pay': csRead(); F.pay = v; F.fee = false; csDraw(); break;
    case 'cs-acc': csRead(); F.acc = v; csDraw(); break;
    case 'cs-balance': csBalanceSheet(); break;
    case 'cs-why': F.why = v; pickInSheet('[data-act=cs-why]', v); break;
    case 'cs-rate': csRateSheet(); break;
    case 'cs-ownrate': $('#csRate').rate.value = v.replace('.', ','); break;
    case 'cs-cur': F.cur = v; pickInSheet('[data-act=cs-cur]', v); $('#csRateBox').hidden = v === S.meta.currency; break;
    case 'cs-old': csOldSheet(); break;
    case 'cs-skip': S.cs = { ...S.cs, skipOld: true }; await db.put('meta', S.cs, 'cs'); closeSheet(); render(); break;
    case 'cs-csv': csCsv(); break;
    case 'cs-all': { S.csAll = v; const y = scroller.scrollTop; render(); scroller.scrollTop = y; break; }
    case 'cs-file': $('#csFile').click(); break;
    case 'cs-ip': F.imp[id || b.dataset.k] = v; csImportSheet(); break;
    case 'cs-batch': csBatchSheet(id); break;
    case 'cs-bpay': await csRepay(d => d.src === F.src && d.kind === b.dataset.k && !d.fixed, v); csBatchSheet(F.src); break;
    case 'cs-bdel': csBatchDelete(F.src); break;
    case 'cs-payall': { const it = F.item; await csRepay(d => d.item === it && d.kind === 'buy' && d.past, v, true); csItemSheet(it); break; }
  }
}
async function csForm(f) {
  const err = m => { const e = $('#csErr'); if (e) e.textContent = m; };
  if (f.id === 'csForm') return csSubmit();
  if (f.id === 'csImport') return csImportSave();
  if (f.id === 'csBalance') {
    const v = parseSigned(f.bal.value); if (isNaN(v)) return err('Введите число, например 3250.');
    const diff = v - S.form.now; if (!diff) return closeSheet();
    if (S.form.why === 'spend' && diff > 0) return err('Баланс вырос, а траты его уменьшают. Выберите «Просто сверить».');
    await csSave({ id: uid(), kind: S.form.why, date: today(), created: Date.now(), acc: null, real: 0, steam: S.form.why === 'spend' ? -diff : diff, note: '' });
    closeSheet(); render(); toast('Баланс Steam обновлён'); return;
  }
  if (f.id === 'csRate') {
    const same = S.form.cur === S.meta.currency, v = same ? S.cs.rate * 100 : Number(f.rate.value.replace(/\s/g, '').replace(',', '.')); if (!(v > 0) || v > 1e5) return err('Введите число больше нуля, например 70.');
    await csCommit({ ...S.cs, rate: v / 100, cur: same ? null : S.form.cur }); closeSheet(); render(); return;
  }
  if (f.id === 'csOld') {
    const ids = new Set([...f.querySelectorAll('input[name=t]:checked')].map(x => x.value)); if (!ids.size) return closeSheet();
    const add = S.tx.filter(t => ids.has(t.id)).map(t => ({ id: uid(), kind: 'topup', date: t.date, created: t.created || Date.now(), acc: null, link: t.id, real: t.amount, steam: t.amount, note: t.note || '' }));
    csAccount(); await csCommit({ ...S.cs, deals: S.cs.deals.concat(add) }); closeSheet(); render(); toast(`Добавлено пополнений: ${add.length}`);
  }
}
document.addEventListener('input', e => {
  const f = e.target.form; if (!f || f.id !== 'csForm') return;
  csRead(); if (e.target.name === 'q') csHits(); else csTotalLine();
});
// Смахнуть ленту: она крутится и останавливается на случайном предмете.
let flick = null;
document.addEventListener('touchstart', e => { const r = e.target.closest('.cs-reel'); flick = r ? e.touches[0].clientX : null; }, { passive: true });
document.addEventListener('touchend', e => {
  if (flick === null) return;
  const dx = e.changedTouches[0].clientX - flick; flick = null;
  if (Math.abs(dx) > 40 && reel && reel.rows.length > 1) reelSpin(Math.floor(Math.random() * Math.min(reel.n, reel.rows.length)), 2);
});

function csCsv() {
  const q = s => '"' + String(s).replace(/"/g, '""') + '"', n = v => (v / 100).toFixed(2).replace('.', ',');
  const lines = [['Дата', 'Сделка', 'Предмет', 'Штук', 'Цена за штуку', 'Реальные деньги', 'Баланс Steam', 'Кошелёк', 'Комментарий'].join(';')].concat(csOrder(S.cs.deals).map(d => {
    const sum = d.item ? d.price * d.qty * (d.kind === 'buy' ? -1 : 1) : 0;
    const real = d.item ? (d.pay === 'real' ? sum : 0) : d.kind === 'topup' ? -d.real : d.kind === 'cashout' ? d.real : 0;
    const steam = d.item ? (d.pay === 'steam' ? sum : 0) : d.kind === 'topup' || d.kind === 'fix' ? d.steam : -d.steam;
    return [d.date, CS_DEALS[d.kind], q(d.item ? csItem(d.item).name : ''), d.qty || '', d.item ? n(d.price) : '', n(real), n(steam), q(d.acc ? acc(d.acc).name : ''), q(d.note || '')].join(';');
  }));
  download(`finance-cs-${today()}.csv`, '\ufeff' + lines.join('\r\n'), 'text/csv');
}

// ---------- загрузка сделок из файла CSV
// Файл читается прямо на устройстве. Одинаковые строки в нём считаются разными сделками, а при повторной
// загрузке добавляется только то, чего ещё нет: сравнивается, сколько таких строк в файле и сколько уже записано.
const CSV_COLS = { name: ['name', 'item', 'item name', 'market hash name'], type: ['type'], qty: ['quantity', 'qty'], unit: ['unit price', 'price'], fee: ['fee amount'], date: ['date'],
  note: ['note', 'notes'], float: ['float value'], cur: ['currency'], now: ['current market price'] };
const CSV_CUR = { RUB: '₽', USD: '$', EUR: '€', KZT: '₸', BYN: 'Br' };
function csvRows(text) {
  text = text.replace(/^\ufeff/, '');
  const head = text.slice(0, (text + '\n').indexOf('\n')), sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const csvNum = s => { const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return t === '' || !isFinite(+t) ? NaN : +t; };
const csvText = s => { const t = String(s ?? '').trim(); return /^(n\/?a|null|-)$/i.test(t) ? '' : t; };
function csvDate(s) {
  const t = csvText(s), a = t.match(/^(\d{4})-(\d\d)-(\d\d)/), b = t.match(/^(\d\d)\.(\d\d)\.(\d{4})/), d = a ? a[0] : b ? `${b[3]}-${b[2]}-${b[1]}` : '';
  return d && iso(D(d)) === d ? d : '';
}
function csParse(text) {
  const all = csvRows(text), head = (all[0] || []).map(x => x.trim().toLowerCase()), at = {};
  for (const [k, names] of Object.entries(CSV_COLS)) at[k] = head.findIndex(h => names.includes(h));
  if (['name', 'type', 'qty', 'unit', 'date'].some(k => at[k] < 0)) return null;
  const rows = [], bad = [], get = (r, k) => (at[k] < 0 ? '' : r[at[k]]);
  all.slice(1).forEach((r, i) => {
    const line = i + 2, name = csvText(get(r, 'name')), type = csvText(get(r, 'type')).toLowerCase(), qty = csvNum(get(r, 'qty')), unit = csvNum(get(r, 'unit')), date = csvDate(get(r, 'date')), cur = csvText(get(r, 'cur')).toUpperCase();
    const kind = /^(buy|покупка)$/.test(type) ? 'buy' : /^(sell|продажа)$/.test(type) ? 'sell' : '';
    const why = !name ? 'нет названия' : !kind ? 'непонятно, покупка это или продажа' : !(Number.isInteger(qty) && qty > 0) ? 'не читается количество' : !(unit >= 0) ? 'не читается цена' : !date ? 'не читается дата' : date > today() ? 'дата ещё не наступила'
      : cur && (CSV_CUR[cur] || cur) !== S.meta.currency ? `валюта ${cur}, а в приложении ${S.meta.currency}` : '';
    if (why) { bad.push({ line, name, why }); return; }
    const float = csvNum(get(r, 'float')), fee = csvNum(get(r, 'fee')) || 0, now = csvNum(get(r, 'now'));
    rows.push({ line, name, kind, qty, unit, fee, date, note: [csvText(get(r, 'note')), float > 0 ? `флоат ${String(+float.toFixed(6)).replace('.', ',')}` : ''].filter(Boolean).join(', ').slice(0, 120), now: now >= 0 ? now : null });
  });
  // Некоторые программы пишут цену сделки в копейках, а рыночную цену в рублях. Рыночная нужна только здесь:
  // по тому, во сколько раз они расходятся, видно, в чём записаны сделки.
  const ratio = rows.filter(r => r.unit > 0 && r.now > 0).map(r => r.unit / r.now).sort((a, b) => a - b), mid = ratio[ratio.length >> 1];
  return { rows, bad, split: mid > 20 && rows.every(r => Number.isInteger(r.unit)) };
}
// Названия в файле такие же, как на площадке Steam. Износ, StatTrak и Souvenir в справочнике отдельно.
function csLookup() {
  const by = new Map(); for (const x of (csBook.items || []).concat(csBook.stickers || [])) if (!by.has(x.row[0])) by.set(x.row[0], x.row);
  const kinds = [['Sticker |', 9], ['Charm |', 5], ['Patch |', 6], ['Music Kit', 7]];
  return name => {
    const base = name.replace(/ \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/, ''), row = by.get(name) || by.get(base) || by.get(base.replace(/^★ StatTrak™ /, '★ ').replace(/^(StatTrak™|Souvenir) /, ''));
    if (row) return { ...rowItem(row), name };
    const guess = kinds.find(([k]) => name.includes(k));
    return { name, type: guess ? guess[1] : 10, tone: CS_TONES[3], img: '', set: '', lost: true };
  };
}
async function csImportFile(file) {
  let data; try { data = csParse(await file.text()); } catch { data = null; }
  if (!data || !data.rows.length) { toast(data ? 'В файле нет сделок, которые можно прочитать.' : 'Не похоже на список сделок: нужны столбцы Name, Type, Quantity, Unit Price и Date.'); return; }
  toast('Читаю файл');
  await Promise.all([loadItems(), data.rows.some(r => /^Sticker \|/.test(r.name)) ? loadStickers() : null]);
  if (!csBook.items) { toast('Не загрузился список предметов. Попробуйте ещё раз с интернетом.'); return; }
  S.form = { cs: true, data, file: file.name.replace(/\.csv$/i, '').slice(0, 60) || 'Файл', imp: { buy: 'real', sell: 'real', cents: data.split ? 'k' : 'r' } };
  $('#toast').hidden = true; csImportSheet();
}
// Что получится, если загрузить: новые сделки и предметы. Ничего не сохраняет.
function csPlan({ data, imp, file }) {
  const find = csLookup(), day = today(), src = uid(), k100 = imp.cents === 'k' ? 1 : 100;
  const items = S.cs.items.map(x => ({ ...x })), byName = new Map(items.map(x => [x.name.toLowerCase(), x])), lost = new Set();
  const have = new Map(), bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  const sign = (name, kind, qty, price, date) => [name.toLowerCase(), kind, qty, price, date].join('|');
  for (const d of S.cs.deals) if (d.item) bump(have, d.key || sign(csItem(d.item).name, d.kind, d.qty, d.price, d.date));
  const deals = []; let seen = 0;
  data.rows.forEach((r, i) => {
    let item = byName.get(r.name.toLowerCase());
    if (!item) { const { lost: no, ...x } = find(r.name); item = { id: uid(), ...x, prices: [] }; items.push(item); byName.set(r.name.toLowerCase(), item); if (no) lost.add(r.name); }
    const gross = Math.round(r.unit * k100), fee = Math.round(r.fee * k100), price = Math.max(0, fee ? Math.round((gross * r.qty + (r.kind === 'buy' ? fee : -fee)) / r.qty) : gross), key = sign(r.name, r.kind, r.qty, price, r.date);
    if (have.get(key)) { have.set(key, have.get(key) - 1); seen++; return; }
    // Пометка в самой строке важнее общего выбора.
    const said = /реал/i.test(r.note) ? 'real' : /стим|steam/i.test(r.note) ? 'steam' : '';
    deals.push({ id: uid(), kind: r.kind, date: r.date, created: Date.now() - 1e6 + i + (r.kind === 'sell' ? 5e5 : 0), item: item.id, qty: r.qty, price, pay: said || imp[r.kind], acc: null, past: true, src, key, note: r.note, ...(said ? { fixed: true } : {}) });
  });
  // Продажа записана раньше, чем набралось столько штук: переносим её на ближайший день, когда хватает.
  const moved = [], short = [];
  for (let n = 0; n <= deals.length; n++) {
    const bad = csCalc(csOrder(S.cs.deals.concat(deals))).short; if (!bad) break;
    const mine = deals.find(d => d.id === bad.id) || deals.filter(d => d.item === bad.item && d.kind === 'sell').pop(); if (!mine) { short.push(bad); break; }
    const next = csOrder(S.cs.deals.concat(deals)).find(d => d.item === mine.item && d.kind === 'buy' && d.date > mine.date);
    if (next) { if (!mine.was) { mine.was = mine.date; moved.push(mine); } mine.date = next.date; } else { deals.splice(deals.indexOf(mine), 1); const m = moved.indexOf(mine); if (m >= 0) moved.splice(m, 1); short.push(mine); }
  }
  for (const d of moved) { d.note = [d.note, `в файле ${D(d.was).getDate()} ${MONTHS_GEN[mIdx(d.was)]}`].filter(Boolean).join(', '); delete d.was; }
  const used = new Set(S.cs.deals.concat(deals).map(d => d.item));
  const next = { ...S.cs, items: items.filter(x => used.has(x.id)), deals: S.cs.deals.concat(deals), files: deals.length ? S.cs.files.concat({ id: src, name: file, at: day }) : S.cs.files };
  return { next, deals, seen, moved, short, lost: [...lost], items };
}
function csImportSheet() {
  const F = S.form, { data, imp } = F, p = csPlan(F), sum = kind => p.deals.reduce((s, d) => s + (d.kind === kind ? d.price * d.qty : 0), 0), count = kind => p.deals.filter(d => d.kind === kind).length;
  const n = p.deals.length, sells = count('sell'), dates = p.deals.map(d => d.date).sort(), long = d => `${MONTHS_SHORT[mIdx(d)]} ${d.slice(0, 4)}`, said = p.deals.filter(d => d.fixed),
    [from, to] = [dates[0], dates[dates.length - 1]].map(d => (d ? long(d) : '')), span = from === to ? to : from.slice(-4) === to.slice(-4) ? `${from.slice(0, -5)} – ${to}` : `${from} – ${to}`;
  const top = p.deals.slice().sort((a, b) => b.price - a.price)[0], name = id => p.next.items.find(x => x.id === id)?.name || '';
  const pick = (k, label, list) => csChips(label, 'cs-ip', imp[k], list).replaceAll('data-act="cs-ip"', `data-act="cs-ip" data-k="${k}"`);
  const facts = n ? [['Покупки', `${count('buy')} на ${money(whole(sum('buy')))}`], ['Продажи', sells ? `${sells} на ${money(whole(sum('sell')))}` : 'нет'], ['Предметов', new Set(p.deals.map(d => d.item)).size], ['Даты', span]] : [];
  const notes = [said.length ? `По пометкам в файле: ${[['steam', 'за Steam'], ['real', 'за реальные']].map(([k, t]) => [said.filter(d => d.pay === k).length, t]).filter(([c]) => c).map(([c, t]) => `${t} ${c}`).join(', ')}. Сами пометки останутся в комментариях.` : '', p.seen ? `Уже записаны и второй раз не добавятся: ${p.seen}.` : '',
    ...p.moved.map(d => `Продажа «${name(d.item)}» стоит раньше, чем набралось ${d.qty} шт. Запишу её на ${D(d.date).getDate()} ${MONTHS_GEN[mIdx(d.date)]}.`),
    ...p.short.map(d => `Не войдёт продажа «${csItem(d.item).name === 'Предмет удалён' ? p.items.find(x => x.id === d.item)?.name || '' : csItem(d.item).name}»: в покупках нет столько штук.`),
    data.bad.length ? `Не прочитались строки: ${data.bad.slice(0, 5).map(b => `${b.line} (${b.why})`).join(', ')}${data.bad.length > 5 ? ` и ещё ${data.bad.length - 5}` : ''}.` : '',
    p.lost.length ? `Без картинки, нет в списке предметов: ${p.lost.slice(0, 4).join(', ')}${p.lost.length > 4 ? ` и ещё ${p.lost.length - 4}` : ''}.` : ''].filter(Boolean);
  const y = sheet.scrollTop;
  openSheet(`${sheetHead(n ? `${n} ${plural(n, 'новая сделка', 'новые сделки', 'новых сделок')}` : 'Новых сделок нет')}<form id="csImport" novalidate>
    ${facts.length ? `<dl class="cs-facts cs-found">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    ${data.split || !n ? '' : pick('cents', `Цены в файле. Так «${esc(name(top.item))}» стоит ${money(top.price)}`, [['r', 'В рублях'], ['k', 'В копейках']])}
    ${n && count('buy') ? pick('buy', 'Чем оплачены покупки', CS_PAY) : ''}${sells ? pick('sell', 'Куда пришли деньги с продаж', CS_PAY) : ''}
    ${notes.map(t => `<p class="muted cs-tip">${esc(t)}</p>`).join('')}
    ${n ? '<p class="muted cs-tip">Кошельки и баланс Steam не изменятся: это прошлые сделки. Чем оплачено, можно поправить потом, сразу у всех или у одного предмета.</p>' : ''}
    <p class="err" id="csErr" role="alert"></p><div class="actions">${n ? '<button type="submit" class="btn primary">Загрузить</button>' : '<button type="button" class="btn primary" data-act="close">Понятно</button>'}</div></form>`);
  sheet.scrollTop = y;
}
async function csImportSave() {
  const F = S.form; if (F.busy) return; const p = csPlan(F); if (!p.deals.length) return closeSheet(); F.busy = true;
  csAccount();
  try { await csCommit(p.next); } catch (e) { F.busy = false; $('#csErr').textContent = 'Не удалось сохранить: ' + (e?.message || 'ошибка хранилища') + '.'; return; }
  if (!S.persisted && navigator.storage && navigator.storage.persist) navigator.storage.persist().then(x => { S.persisted = x; }).catch(() => {});
  closeSheet(); S.csView = 'items'; reelSpun = false; render(); scroller.scrollTop = 0;
  toast(`Загружено сделок: ${p.deals.length}`);
}
// Чем оплачено, можно поменять сразу у всей загрузки или у всех давних покупок предмета.
async function csRepay(match, pay, fixed) {
  await csCommit({ ...S.cs, deals: S.cs.deals.map(d => (match(d) ? { ...d, pay, ...(fixed ? { fixed: true } : {}) } : d)) }); render();
}
function csBatchSheet(id) {
  const f = S.cs.files.find(x => x.id === id), list = S.cs.deals.filter(d => d.src === id); if (!f) return closeSheet();
  S.form = { cs: true, src: id };
  const free = kind => list.filter(d => d.kind === kind && !d.fixed), own = list.filter(d => d.fixed).length;
  const pick = (kind, label) => (free(kind).length ? csChips(`${label}, ${free(kind).length}`, 'cs-bpay', csSame(free(kind)), CS_PAY).replaceAll('data-act="cs-bpay"', `data-act="cs-bpay" data-k="${kind}"`) : '');
  openSheet(`${sheetHead(esc(f.name))}<p class="muted cs-tip">${list.length} ${plural(list.length, 'сделка', 'сделки', 'сделок')}, загружено ${dayWord(D(f.at))}.</p>
    ${pick('buy', 'Чем оплачены покупки')}${pick('sell', 'Куда пришли деньги с продаж')}
    ${own ? `<p class="muted cs-tip">Ещё ${own} ${plural(own, 'сделка отмечена', 'сделки отмечены', 'сделок отмечены')} отдельно, их это не меняет.</p>` : ''}
    <p class="err" id="csErr" role="alert"></p><div class="actions"><button type="button" class="btn danger" data-act="cs-bdel">Убрать всю загрузку</button></div>`);
}
async function csBatchDelete(id) {
  const old = S.cs, deals = old.deals.filter(d => d.src !== id), short = csCalc(csOrder(deals)).short;
  if (short) { $('#csErr').textContent = 'Сначала удалите продажи, которые вы записали позже: без этих покупок они не сойдутся.'; return; }
  const used = new Set(deals.map(d => d.item)); await csCommit({ ...old, deals, items: old.items.filter(x => used.has(x.id)), files: old.files.filter(f => f.id !== id) });
  closeSheet(); render(); toast('Загрузка убрана', 'Вернуть', async () => { await csCommit(old); render(); toast('Загрузка возвращена'); });
}
