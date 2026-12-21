'use strict';
// Инвестиции в кс. Два кармана не смешиваются: настоящие деньги и баланс Steam.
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

const csEmpty = () => ({ version: 1, rate: .7, cur: null, unit: 'real', items: [], deals: [], files: [] });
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
  return { ...base, rate: raw.rate > 0 && raw.rate < 1000 ? raw.rate : base.rate, cur: CURRENCIES.includes(raw.cur) ? raw.cur : null, unit: raw.unit === 'steam' ? 'steam' : 'real', skipOld: !!raw.skipOld, items, deals,
    files: (Array.isArray(raw.files) ? raw.files : []).filter(f => f && f.id).map(f => ({ id: String(f.id), name: String(f.name || 'Файл'), at: day(f.at) ? f.at : today() })) };
}

// ---------- деньги двух видов
const csCur = () => S.cs.cur || S.meta.currency;
const moneyS = (v, plus) => money(Math.round(v), plus).slice(0, -S.meta.currency.length) + csCur();
const whole = v => Math.round(v / 100) * 100;
const inSteam = () => S.cs.unit === 'steam';
// Внутри всё считается в настоящих деньгах, на экран выходит в том, что выбрано сверху.
const csSum = (real, plus) => (inSteam() ? moneyS(whole(real / S.cs.rate), plus) : money(whole(real), plus));
const csUnit = real => { const v = inSteam() ? real / S.cs.rate : real, r = v >= 1e5 ? whole(v) : Math.round(v); return inSteam() ? moneyS(r) : money(r); };
const steamMark = (v, plus) => `<span class="steam">${ico('gamepad-2', 14, 2)}${esc(moneyS(v, plus))}</span>`;
const pct = v => (v < 0 ? '−' : v > 0 ? '+' : '') + (Math.abs(v) >= .1 ? NF0.format(Math.abs(v) * 100) : new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(Math.abs(v) * 100)) + '%';
const csTone = v => (v > .5 ? 'pos' : v < -.5 ? 'neg' : '');

// ---------- расчёт
const csItem = id => S.cs.items.find(x => x.id === id) || { id, name: 'Предмет удалён', type: 10, tone: CS_TONES[0], img: '', set: '', prices: [] };
const csOrder = list => list.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0));
// Себестоимость средняя: при продаже уходит доля затрат, равная доле проданных штук.
function csCalc(until = '9999-12-31', deals = csOrder(S.cs.deals), k = S.cs.rate) {
  const r = { pos: new Map(), steam: 0, paid: 0, back: 0, games: 0, start: 0, got: 0, sold: 0, swap: 0, short: null };
  for (const d of deals) {
    if (d.date > until) break;
    let p = null;
    if (d.item) { p = r.pos.get(d.item); if (!p) r.pos.set(d.item, p = { qty: 0, s: 0, r: 0, sold: 0, gain: 0, base: 0 }); }
    const sum = p ? d.price * d.qty : 0;
    if (d.kind === 'topup') { r.steam += d.steam; r.got += d.steam; r.paid += d.real; r.swap += k * d.steam - d.real; }
    else if (d.kind === 'cashout') { r.steam -= d.steam; r.back += d.real; r.swap += d.real - k * d.steam; }
    else if (d.kind === 'spend') { r.steam -= d.steam; r.games += d.steam; }
    else if (d.kind === 'fix') { r.steam += d.steam; r.start += d.steam; }
    // Давняя сделка за Steam: сегодняшний баланс она не меняет, деньги пришли и ушли в тот же день.
    else if (d.kind === 'buy') { p.qty += d.qty; if (d.pay === 'steam') { if (d.past) r.start += sum; else r.steam -= sum; p.s += sum; } else { r.paid += sum; p.r += sum; } }
    else if (d.kind === 'sell') {
      if (d.qty > p.qty) { r.short = r.short || d; continue; }
      const part = d.qty / p.qty, s = p.s * part, q = p.r * part, cost = k * s + q;
      p.s -= s; p.r -= q; p.qty -= d.qty; if (!p.qty) p.s = p.r = 0;
      if (d.pay !== 'steam') r.back += sum; else if (d.past) r.start -= sum; else r.steam += sum;
      const gain = (d.pay === 'steam' ? k * sum : sum) - cost;
      p.sold += d.qty; p.gain += gain; p.base += cost; r.sold += gain;
    }
  }
  return r;
}
// Цена предмета по дням, в настоящих деньгах: вписанные цены и цены покупок. Между ними прямая.
function csSeries(item, k = S.cs.rate) {
  if (csBuys.cs !== S.cs) { csBuys = { cs: S.cs, by: new Map() }; for (const d of csOrder(S.cs.deals)) if (d.kind === 'buy' && d.price) csBuys.by.set(d.item, (csBuys.by.get(d.item) || []).concat(d)); }
  const by = new Map();
  for (const d of csBuys.by.get(item.id) || []) by.set(d.date, { v: d.pay === 'steam' ? k * d.price : d.price, own: false });
  for (const p of item.prices) by.set(p.d, { v: p.u === 's' ? k * p.p : p.p, own: true });
  return [...by].map(([d, x]) => ({ d, ...x })).sort((a, b) => a.d.localeCompare(b.d));
}
function csPriceAt(series, date) {
  const i = series.findIndex(x => x.d > date);
  if (i === 0) return series[0].v;
  if (i < 0) return series.length ? series[series.length - 1].v : 0;
  const a = series[i - 1], b = series[i];
  return a.v + (b.v - a.v) * daysBetween(a.d, date) / daysBetween(a.d, b.d);
}
let csMemo = { cs: null }, csBuys = { cs: null };
function csPortfolio() {
  if (csMemo.cs !== S.cs) csMemo = { cs: S.cs, value: csCount() };
  return csMemo.value;
}
function csCount() {
  const k = S.cs.rate, c = csCalc(), rows = [], done = [];
  let held = 0, cost = 0;
  for (const [id, p] of c.pos) {
    const item = csItem(id), series = csSeries(item), last = series[series.length - 1], price = last ? last.v : 0;
    const row = { item, qty: p.qty, price, own: !!(last && last.own), at: last && last.d, value: price * p.qty, cost: k * p.s + p.r, sold: p.sold, gain: p.gain, base: p.base };
    row.grow = row.value - row.cost; row.rate = row.cost > 0 ? row.grow / row.cost : null;
    if (p.qty) { rows.push(row); held += row.value; cost += row.cost; }
    if (p.sold) done.push(row);
  }
  rows.sort((a, b) => b.value - a.value);
  const grow = held - cost, total = held + k * c.steam, real = !inSteam();
  // Игры за счёт Steam не потеря, а стартовый баланс не прибыль: на результат они не влияют.
  const net = grow + c.sold + (real ? c.swap : 0);
  let direct = 0; for (const d of S.cs.deals) if (d.kind === 'buy' && d.pay === 'real') direct += d.price * d.qty;
  const base = real ? c.paid + k * Math.max(0, c.start) : k * (c.got + Math.max(0, c.start)) + direct;
  return { ...c, rows, done, held, cost, grow, total, net, base };
}
const csValue = () => { const p = csPortfolio(); return whole(p.total); };
const csHeld = () => csPortfolio().rows;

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

// ---------- лента предметов: медленно едет, после обновления цен крутится, как при открытии кейса
const REEL_STEP = 116, REEL_SPEED = 15;
let reel = null, reelSpun = false;
function reelRows(rows) {
  const list = rows.slice(0, 24), best = csBest(rows);
  if (best && !list.includes(best)) list.splice(6, 1, best);
  return list;
}
function reelHtml(rows) {
  const items = rows.length ? reelRows(rows) : [[0, 5], [1, 0], [0, 3], [9, 4], [4, 2], [0, 6], [2, 0], [0, 1]].map(([type, t]) => ({ item: { id: '', name: '', type, tone: CS_TONES[t], img: '' } }));
  const loop = Array.from({ length: Math.max(1, Math.ceil(9 / items.length)) }, () => items).flat();
  const cell = ({ item, rate }) => `<button type="button" class="reel-cell" ${item.id ? `data-act="cs-item" data-id="${esc(item.id)}" aria-label="${esc(item.name)}"` : 'disabled'} tabindex="-1" style="--tone:${csColor(item)}">${csPic(item, 192)}${item.id && rate !== null ? `<i class="${csTone(rate * 100)}">${pct(rate)}</i>` : ''}</button>`;
  return `<div class="cs-reel" data-loop="${loop.length}"><div class="reel-track">${loop.concat(loop.slice(0, 9)).map(cell).join('')}</div><span class="reel-mark"></span></div>`;
}
function bindReel(rows) {
  const box = $('.cs-reel'); if (reel) cancelAnimationFrame(reel.raf);
  rows = reelRows(rows);
  if (!box) { reel = null; return; }
  const track = $('.reel-track', box), n = +box.dataset.loop, old = reel, now = performance.now();
  reel = { box, track, n, loop: n * REEL_STEP, rows, pos: old ? (old.free ? old.pos + (now - old.free) / 1000 * REEL_SPEED : old.pos) : REEL_STEP / 2, free: 0, raf: 0 };
  reelDrift();
  if (rows.length && !reelSpun) { reelSpun = true; reelSpin(rows.indexOf(csBest(rows))); }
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
const csBest = rows => rows.filter(x => x.rate !== null).sort((a, b) => b.rate - a.rate)[0];

// ---------- экран
const csSeg = (act, sel, list, label) => `<div class="kinds" role="group" aria-label="${label}">${list.map(([v, n]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${sel === v}">${n}</button>`).join('')}</div>`;
function csAccent() {
  const by = new Map(); csHeld().forEach(x => by.set(csColor(x.item), (by.get(csColor(x.item)) || 0) + x.value));
  const top = [...by].sort((a, b) => b[1] - a[1]);
  return { segs: top.map(([color, value]) => ({ id: color, color, value })), glow: top.length ? top.map(([c]) => c).slice(0, 5) : ['#8847FF', '#4B69FF', '#D32CE6', '#E4AE39'] };
}
function renderCs() {
  const p = csPortfolio(), { glow } = csAccent(), real = !inSteam(), empty = !S.cs.deals.length, best = csBest(p.rows), view = S.csView;
  const spread = glow.length > 1 ? glow : [glow[0], glow[0]];
  const head = `<div class="cs-glow" aria-hidden="true" style="${motionClock()};--glow:conic-gradient(from 215deg at 50% 60%, ${spread.concat(spread[0]).join(', ')})"></div>
    <div class="pnav cs-top"><h1>Инвестиции <span>в кс</span></h1>${empty ? '' : `<button class="icon" type="button" data-act="cs-prices" aria-label="Обновить цены" title="Обновить цены">${ico('refresh-cw', 19)}</button>`}</div>`;
  if (empty) return `<div id="view" class="cs">${head}${reelHtml([])}
    <div class="cs-empty"><b>Портфель пока пустой</b><p class="muted">Настоящие деньги и баланс Steam считаются отдельно. Начните с покупки или укажите, сколько сейчас лежит в Steam.</p>
    <div class="stack"><button type="button" class="btn primary" data-act="cs-add" data-v="buy">Записать покупку</button><button type="button" class="btn" data-act="cs-add" data-v="topup">Записать пополнение Steam</button><button type="button" class="btn" data-act="cs-balance">Указать баланс Steam</button><button type="button" class="btn link" data-act="cs-file">Загрузить сделки из файла</button></div></div>${csImportNote()}</div>`;
  const text = csSum(p.total), share = p.base > 0 ? Math.round(p.net / p.base * 1000) / 1000 : null;
  const purse = `<div class="cs-purse">
      <button type="button" class="mbtn real" data-act="cs-view" data-v="stats"><span><i>${ico('banknote', 17)}</i>Реальные</span>
        ${amountLabel(whole(Math.max(0, p.paid - p.back)))}<small>ещё в деле</small>
        <dl><div><dt>вложено</dt><dd>${money(whole(p.paid))}</dd></div><div><dt>вернулось</dt><dd>${money(whole(p.back))}</dd></div></dl></button>
      <button type="button" class="mbtn steam-side" data-act="cs-balance"><span><i>${ico('gamepad-2', 17)}</i>Steam</span>
        <b style="--length:${moneyS(p.steam).length}" class="${p.steam < 0 ? 'neg' : ''}">${esc(moneyS(p.steam))}</b><small>на балансе</small>
        <dl><div><dt>предметы</dt><dd>${moneyS(whole(p.held / S.cs.rate))}</dd></div><div><dt>всего</dt><dd>${moneyS(whole(p.total / S.cs.rate))}</dd></div></dl></button>
    </div>
    <button type="button" class="cs-rate" data-act="cs-rate"><span class="steam">${ico('gamepad-2', 14)}100 ${csCur()}</span>${ico('arrow-right', 14)}<span>${NF2.format(S.cs.rate * 100).replace(',00', '')} ${S.meta.currency} на руки</span>${ico('pencil', 13)}</button>`;
  return `<div id="view" class="cs${real ? '' : ' in-steam'}">${head}
    ${csSeg('cs-unit', S.cs.unit, [['real', 'Реальные деньги'], ['steam', 'Steam']], 'В чём считать')}
    <div class="result cs-total"><span>${real ? 'Если вывести всё сейчас' : 'Стоит в Steam'}</span><b style="--length:${text.length}">${esc(text)}</b>
      <em class="${csTone(p.net)}">${csSum(p.net, true)}${share === null ? '' : `, ${pct(share)}`}</em></div>
    ${reelHtml(p.rows)}
    <p class="cs-best">${best && best.rate > 0 ? `Лучший рост: ${esc(csName(best.item).name)}, <b class="pos">${pct(best.rate)}</b>` : p.rows.length ? 'Впишите свежие цены, и лента покажет лучший рост' : 'Сейчас в портфеле нет предметов'}</p>
    ${purse}
    ${csSeg('cs-view', view, [['items', 'Предметы'], ['stats', 'Аналитика'], ['deals', 'Сделки']], 'Раздел')}
    <div class="cs-body">${{ items: csItems, stats: csStats, deals: csDeals }[view](p)}</div>
  </div>`;
}

function csItems(p) {
  if (!p.rows.length) return `<p class="muted cs-gap">Всё продано или ещё ничего не куплено.</p>${csSold(p)}`;
  const at = p.rows.filter(x => x.own).map(x => x.at).sort(), stale = p.rows.filter(x => !x.own).length, count = p.rows.reduce((s, x) => s + x.qty, 0);
  const rows = S.csSort === 'rate' ? p.rows.slice().sort((a, b) => (b.rate ?? -9) - (a.rate ?? -9)) : p.rows;
  const fresh = !at.length ? 'пока по ценам покупки' : at[0] === at[at.length - 1] ? `цены от ${dayWord(D(at[0]))}`.replace('от сегодня', 'за сегодня').replace('от вчера', 'за вчера') : `цены с ${D(at[0]).getDate()} ${MONTHS_GEN[mIdx(at[0])]}`;
  return `<div class="panel-head cs-gap"><div class="heading"><h2>${NF0.format(count)} шт</h2><span>${fresh}${at.length && stale ? `, без цены ${stale}` : ''}</span></div>
      <button type="button" class="btn link" data-act="cs-sort">${S.csSort === 'rate' ? 'По росту' : 'По стоимости'}</button></div>
    ${csMore(rows, 'items', csItemRow)}${csSold(p)}`;
}
// Длинные списки рисуются частями, иначе сотни картинок тормозят телефон.
const CS_PAGE = 40;
const csMore = (rows, key, draw) => { const n = S.csAll === key ? rows.length : CS_PAGE; return rows.slice(0, n).map(draw).join('') + (rows.length > n ? `<button type="button" class="btn cs-all" data-act="cs-all" data-v="${key}">Показать все: ${rows.length}</button>` : ''); };
function csItemRow(x) {
  const { name, wear } = csName(x.item);
  return `<button type="button" class="item" data-act="cs-item" data-id="${esc(x.item.id)}">${csTile(x.item)}
    <span class="what"><b>${esc(name)}</b><span>${[wear, `${NF0.format(x.qty)} шт по ${csUnit(x.price)}`].filter(Boolean).join(', ')}</span></span>
    <span class="sum">${csSum(x.value)}<small class="${csTone(x.grow)}">${x.rate === null ? csSum(x.grow, true) : pct(x.rate)}</small></span></button>`;
}
function csSold(p) {
  if (!p.done.length) return '';
  const total = p.done.reduce((s, x) => s + x.gain, 0);
  return `<details class="hidden-cats"><summary>Продано: ${csSum(total, true)}</summary>${p.done.slice().sort((a, b) => b.gain - a.gain).map(x => {
    const { name, wear } = csName(x.item);
    return `<button type="button" class="item" data-act="cs-item" data-id="${esc(x.item.id)}">${csTile(x.item)}<span class="what"><b>${esc(name)}</b><span>${[wear, `${NF0.format(x.sold)} шт`].filter(Boolean).join(', ')}</span></span><span class="sum ${csTone(x.gain)}">${csSum(x.gain, true)}<small>${x.base > 0 ? pct(x.gain / x.base) : ''}</small></span></button>`;
  }).join('')}</details>`;
}

// ---------- аналитика портфеля
function csHistory(span) {
  const deals = csOrder(S.cs.deals), k = S.cs.rate, first = deals[0].date, end = today(), from = span && addDays(end, -span) > first ? addDays(end, -span) : first;
  const days = daysBetween(from, end), n = Math.min(72, days), series = new Map(S.cs.items.map(x => [x.id, csSeries(x)]));
  if (days < 1) return [];
  return Array.from({ length: n + 1 }, (_, i) => {
    const date = addDays(from, Math.round(days * i / n)), c = csCalc(date, deals);
    let value = k * c.steam; for (const [id, p] of c.pos) if (p.qty) value += p.qty * csPriceAt(series.get(id) || [], date);
    // В деньгах Steam потеря на курсе не видна, поэтому и линию вложенного считаем по пришедшему на баланс.
    const put = c.paid + k * c.start - c.back - k * c.games;
    return { date, value, put: inSteam() ? put + c.swap : put };
  });
}
function csChart(points) {
  const W = 340, H = 168, top = 12, base = H - 20, max = Math.max(...points.map(x => Math.max(x.value, x.put))), min = Math.min(0, ...points.map(x => Math.min(x.value, x.put)));
  const x = i => i / (points.length - 1) * W, y = v => base - (v - min) / (max - min || 1) * (base - top), f = v => v.toFixed(1);
  const line = key => points.map((q, i) => `${i ? 'L' : 'M'}${f(x(i))} ${f(y(q[key]))}`).join('');
  const steps = points.map((q, i) => (i ? `H${f(x(i))}V${f(y(q.put))}` : `M0 ${f(y(q.put))}`)).join('');
  const label = d => `${D(d).getDate()} ${MONTHS_SHORT[mIdx(d)]}`, last = points.length - 1;
  return `<svg class="chart cs-chart" viewBox="0 0 ${W} ${H}" data-points="${esc(JSON.stringify(points.map(q => [q.date, Math.round(q.value), Math.round(q.put), +f(y(q.value))])))}" role="img" aria-label="Стоимость портфеля по дням">
    <defs><linearGradient id="csFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--side)" stop-opacity=".42"/><stop offset="1" stop-color="var(--side)" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 ${f(y(max))}H${W} M0 ${f((y(max) + y(min)) / 2)}H${W}" stroke="var(--line)" stroke-dasharray="3 5"/>
    <path d="${line('value')}L${W} ${base}L0 ${base}Z" fill="url(#csFill)"/>
    <path d="${steps}" fill="none" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="4 4" opacity=".8"/>
    <path class="glowline" d="${line('value')}" fill="none" stroke="var(--side)" stroke-width="6" stroke-linejoin="round" opacity=".35"/>
    <path d="${line('value')}" fill="none" stroke="var(--side)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <g class="probe"><path d="M${W} ${top}V${base}" stroke="var(--ink2)" opacity=".5"/><circle cx="${W}" cy="${f(y(points[last].value))}" r="4.5" fill="var(--side)" stroke="var(--card)" stroke-width="2"/></g>
    <text x="0" y="${H - 4}">${label(points[0].date)}</text><text x="${W / 2}" y="${H - 4}" text-anchor="middle">${label(points[Math.round(last / 2)].date)}</text><text x="${W}" y="${H - 4}" text-anchor="end">${label(points[last].date)}</text>
  </svg>`;
}
const csReadout = (date, value, put) => `<b>${csSum(value)}</b><span>${date === today() ? 'сегодня' : dayLabel(date)}, вложено ${csSum(put)}, <i class="${csTone(value - put)}">${csSum(value - put, true)}</i></span>`;
function csProbe(e) {
  const svg = e.target.closest && e.target.closest('.cs-chart'); if (!svg || (e.type === 'pointermove' && e.pointerType === 'touch' && !e.isPrimary)) return;
  const pts = JSON.parse(svg.dataset.points), r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - r.left) / r.width * (pts.length - 1))));
  const x = (i / (pts.length - 1) * 340).toFixed(1), g = $('.probe', svg);
  g.firstElementChild.setAttribute('d', `M${x} 12V148`); g.lastElementChild.setAttribute('cx', x); g.lastElementChild.setAttribute('cy', pts[i][3]);
  $('#csReadout').innerHTML = csReadout(...pts[i]);
}
document.addEventListener('pointerdown', csProbe, { passive: true });
document.addEventListener('pointermove', csProbe, { passive: true });

function csStats(p) {
  const spans = [['90', '3 месяца'], ['365', 'Год'], ['0', 'Всё время']], points = csHistory(+S.csSpan), last = points[points.length - 1];
  const long = daysBetween(csOrder(S.cs.deals)[0].date, today()) > 90;
  const chart = `<section class="panel cs-side"><h2>Стоимость портфеля</h2>${last ? `<div class="cs-readout" id="csReadout">${csReadout(last.date, last.value, last.put)}</div>${csChart(points)}
      <div class="keys"><span><span class="dot" style="background:var(--side)"></span>стоимость</span><span><span class="dash"></span>вложено</span></div>${long ? csSeg('cs-span', S.csSpan, spans, 'Период графика') : ''}`
    : '<p class="muted">График начнётся завтра: пока есть только один день.</p>'}</section>`;
  const parts = [['Рост предметов', 'ещё не продано', p.grow], ['Продажи', 'уже закрыто', p.sold]].concat(inSteam() ? [] : [['Ввод и вывод', 'разница курса Steam', p.swap]]);
  const top = Math.max(1, ...parts.map(x => Math.abs(x[2])));
  const why = `<section class="panel"><h2>Откуда результат</h2>${parts.map(([n, sub, v]) => `<div class="cs-part"><span class="what"><b>${n}</b><span>${sub}</span></span><span class="sum ${csTone(v)}">${csSum(v, true)}</span>
      <span class="scale"><i class="${v < 0 ? 'minus' : 'plus'}" style="width:${(Math.abs(v) / top * 50).toFixed(1)}%"></i></span></div>`).join('')}
      <div class="cs-part total"><span class="what"><b>Итого</b></span><span class="sum ${csTone(p.net)}">${csSum(p.net, true)}</span></div>
      ${p.games ? `<p class="muted">На игры и прочее в Steam ушло ${steamMark(p.games)}, в убыток это не считается.</p>` : ''}</section>`;
  return chart + why + csMix(p);
}
function csMix(p) {
  if (!p.rows.length) return '';
  const by = new Map(), sets = S.csMix === 'set', w = { ...p };
  for (const x of w.rows) {
    const key = sets ? x.item.set || CS_TYPES[x.item.type][0] : CS_TYPES[x.item.type][0], g = by.get(key) || { key, value: 0, cost: 0, tones: new Map(), item: x.item };
    g.value += x.value; g.cost += x.cost; g.tones.set(csColor(x.item), (g.tones.get(csColor(x.item)) || 0) + x.value); by.set(key, g);
  }
  const free = S.cs.rate * p.steam; if (free > 0) by.set('Баланс Steam', { key: 'Баланс Steam', value: free, cost: 0, steam: true, tones: new Map([['#629CFB', 1]]) });
  let list = [...by.values()].sort((a, b) => b.value - a.value); const all = list.reduce((s, x) => s + x.value, 0) || 1;
  if (list.length > 13) { const rest = list.slice(12), add = k => rest.reduce((s, x) => s + x[k], 0); list = list.slice(0, 12).concat({ key: `Остальные: ${rest.length}`, value: add('value'), cost: add('cost'), item: { type: 10 }, tones: new Map([['#939CAF', 1]]) }); }
  const color = g => [...g.tones].sort((a, b) => b[1] - a[1])[0][0];
  const title = k => k.replace(/^The /, '').replace(/ Collection$/, '');
  return `<section class="breakdown cs-gap"><h2>Из чего состоит</h2>${csSeg('cs-mix', S.csMix, [['type', 'По типу'], ['set', 'По коллекции']], 'Как разбить')}
    <div class="cs-stack" aria-hidden="true">${list.map(g => `<i style="flex-grow:${(g.value / all).toFixed(4)};--tone:${color(g)}"></i>`).join('')}</div>
    ${list.map(g => `<div class="item"><span class="chip" style="--tone:${color(g)}">${ico(g.steam ? 'gamepad-2' : CS_TYPES[g.item.type][1], 21, 1.8)}</span>
      <span class="what"><b>${esc(title(g.key))}</b><span>${share(g.value, all)}%${g.cost > 0 ? `, ${g.value >= g.cost ? 'выросло' : 'просело'} на ${pct(g.value / g.cost - 1).slice(1)}` : ''}</span><span class="bar"><i style="width:${(g.value / all * 100).toFixed(2)}%;background:${color(g)}"></i></span></span>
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
  const short = csCalc(undefined, csOrder(next.deals)).short;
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
  closeSheet(); render(); toast(F.id ? 'Изменения сохранены' : 'Сделка записана');
}
async function csDelete(id) {
  const deal = S.cs.deals.find(x => x.id === id); if (!deal) return;
  const next = { ...S.cs, deals: S.cs.deals.filter(x => x.id !== id) }, short = csCalc(undefined, csOrder(next.deals)).short;
  if (short) { const e = $('#csErr'); const m = 'Сначала удалите продажи этого предмета: без покупки они не сойдутся.'; if (e) e.textContent = m; else toast(m); return; }
  await csCommit(next, [], ['cs-' + id]); closeSheet(); render();
  toast('Сделка удалена', 'Вернуть', async () => { await csSave(deal); render(); toast('Сделка возвращена'); });
}
function csDealSheet(id) {
  const d = S.cs.deals.find(x => x.id === id); if (!d) return;
  if (d.kind !== 'spend' && d.kind !== 'fix') return csSheet(d.kind, { deal: d });
  S.form = { cs: true, id };
  openSheet(`${sheetHead(CS_DEALS[d.kind])}<p class="muted">${dayLabel(d.date)}: ${steamMark(d.kind === 'spend' ? -d.steam : d.steam, true)}. ${d.kind === 'spend' ? 'Потрачено внутри Steam, в убыток портфеля не входит.' : 'Баланс Steam подогнан под настоящий, на результат не влияет.'}</p>
    <div class="actions" style="margin-top:16px"><button type="button" class="btn danger" data-act="cs-del">Удалить запись</button></div>`);
}

// ---------- карточка предмета
function csItemSheet(id) {
  const item = csItem(id), p = csPortfolio(), x = p.rows.find(r => r.item.id === id), done = p.done.find(r => r.item.id === id), series = csSeries(item);
  S.form = { cs: true, item: id, u: item.prices.length ? item.prices[item.prices.length - 1].u : 's' };
  const facts = x ? [['Цена сейчас', csUnit(x.price)], ['Куплено в среднем', csUnit(x.cost / x.qty)], ['Стоят все', csSum(x.value)], ['Результат', `<i class="${csTone(x.grow)}">${csSum(x.grow, true)}</i>`]] : [];
  if (done) facts.push(['Продано', `${NF0.format(done.sold)} шт`], ['На продажах', `<i class="${csTone(done.gain)}">${csSum(done.gain, true)}</i>`]);
  const min = Math.min(...series.map(s => s.v)), max = Math.max(...series.map(s => s.v)), W = 320, days = series.length > 1 ? daysBetween(series[0].d, series[series.length - 1].d) : 0;
  const pts = days ? series.map(s => `${(daysBetween(series[0].d, s.d) / days * W).toFixed(1)} ${(52 - (s.v - min) / (max - min || 1) * 44).toFixed(1)}`) : [];
  openSheet(`${sheetHead(esc(csName(item).name))}<div class="cs-item" style="--tone:${csColor(item)}">
    <div class="cs-big">${csPic(item, 360)}</div>
    <p class="muted">${esc([csName(item).wear, item.set.replace(/^The /, '') || CS_TYPES[item.type][0], x ? `${NF0.format(x.qty)} шт` : ''].filter(Boolean).join(', '))}</p>
    <dl class="cs-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${pts.length ? `<svg class="chart spark" viewBox="0 0 ${W} 60" aria-hidden="true"><path d="M${pts.join('L')}" fill="none" stroke="var(--tone)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${pts.map(q => `<circle cx="${q.split(' ')[0]}" cy="${q.split(' ')[1]}" r="3" fill="var(--tone)"/>`).join('')}</svg>` : ''}
    ${x ? `<form id="csPriceOne" novalidate><div class="cs-now"><label class="field"><span>Цена сегодня</span><input name="p" inputmode="decimal" placeholder="${esc(amountText(Math.round(x.price / (S.form.u === 's' ? S.cs.rate : 1))))}" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Где цена">${[['s', 'Steam'], ['r', 'Реальная']].map(([v, n]) => `<button type="button" data-act="cs-u" data-v="${v}" aria-pressed="${S.form.u === v}">${n}</button>`).join('')}</div><button type="submit" class="btn">Вписать</button></div></form>
    <div class="actions pair"><button type="button" class="btn" data-act="cs-more" data-id="${esc(id)}">Докупить</button><button type="button" class="btn primary" data-act="cs-sell" data-id="${esc(id)}">Продать</button></div>` : ''}
    ${S.cs.deals.filter(d => d.item === id && d.kind === 'buy' && d.past).length > 1 ? csChips('Все давние покупки оплачены', 'cs-payall', csSame(S.cs.deals.filter(d => d.item === id && d.kind === 'buy' && d.past)), CS_PAY) : ''}
    ${csTimeline(S.cs.deals.filter(d => d.item === id))}</div>`);
}

// ---------- цены списком
const csMarket = item => `https://steamcommunity.com/market/listings/730/${encodeURIComponent(item.name)}`;
function csPriceSheet() {
  const rows = csHeld(); if (!rows.length) { toast('В портфеле нет предметов'); return; }
  S.form = { cs: true, u: S.csPriceUnit || 's' };
  openSheet(`${sheetHead('Обновить цены')}<form id="csPrices" novalidate>
    <div class="seg" role="group" aria-label="Какие цены">${[['s', 'Цены Steam'], ['r', 'Реальные цены']].map(([v, n]) => `<button type="button" data-act="cs-u" data-v="${v}" aria-pressed="${S.form.u === v}">${n}</button>`).join('')}</div>
    <p class="muted cs-tip">Стрелка открывает предмет на площадке Steam. Пустые строки не изменятся. Если цены есть в файле, <button type="button" class="inline" data-act="cs-file">загрузите его</button>.</p>
    <div class="cs-pricelist">${rows.map(x => { const { name, wear } = csName(x.item); return `<div class="item">${csTile(x.item)}<span class="what"><b>${esc(name)}</b><span>${[wear, `было <span data-real="${x.price}">${csWas(x.price)}</span>`].filter(Boolean).join(', ')}</span></span>
      <input name="p-${esc(x.item.id)}" data-id="${esc(x.item.id)}" inputmode="decimal" autocomplete="off" enterkeyhint="next" aria-label="Цена: ${esc(x.item.name)}" placeholder="цена">
      ${x.item.type === 10 ? '' : `<a class="icon" href="${esc(csMarket(x.item))}" target="_blank" rel="noopener noreferrer" aria-label="Открыть на площадке Steam">${ico('external-link', 18)}</a>`}</div>`; }).join('')}</div>
    <p class="err" id="csErr" role="alert"></p><div class="actions"><button type="submit" class="btn primary">Сохранить цены</button></div></form>`);
}
const csWas = real => { const v = S.form.u === 's' ? real / S.cs.rate : real, r = v >= 1e5 ? whole(v) : Math.round(v); return S.form.u === 's' ? moneyS(r) : money(r); };
async function csSavePrices(list) {
  const day = today(), by = new Map(list.map(x => [x.id, x]));
  const items = S.cs.items.map(it => (by.has(it.id) ? { ...it, prices: it.prices.filter(p => p.d !== day).concat({ d: day, p: by.get(it.id).p, u: S.form.u }) } : it));
  await csCommit({ ...S.cs, items });
}

// ---------- баланс, курс, старые записи
function csBalanceSheet() {
  const c = csCalc(); S.form = { cs: true, why: 'fix', now: c.steam };
  openSheet(`${sheetHead('Баланс Steam')}<form id="csBalance" novalidate>
    <label class="amount"><span class="sr">Сейчас на балансе</span><input name="bal" inputmode="decimal" autocomplete="off" placeholder="0" value="${S.cs.deals.length ? esc(amountText(c.steam)) : ''}"><span>${esc(csCur())}</span></label>
    <p class="muted cs-tip">Впишите, сколько на балансе на самом деле.</p>
    ${S.cs.deals.length ? csChips('Откуда разница', 'cs-why', 'fix', [['fix', 'Просто сверить', 'check'], ['spend', 'Игры и прочее', 'gamepad-2']]) : ''}
    <p class="err" id="csErr" role="alert"></p><div class="actions"><button type="submit" class="btn primary">Сохранить</button></div></form>`, S.cs.deals.length ? null : 'input[name=bal]');
}
function csRateSheet() {
  const out = S.cs.deals.filter(d => d.kind === 'cashout'), s = out.reduce((a, d) => a + d.steam, 0), r = out.reduce((a, d) => a + d.real, 0), own = s ? Math.round(r / s * 1000) / 10 : 0;
  S.form = { cs: true, cur: csCur() };
  openSheet(`${sheetHead('Курс Steam')}<form id="csRate" novalidate><p class="muted cs-tip">Сколько настоящих денег остаётся на руках от 100 единиц в Steam. По этому курсу портфель пересчитывается в реальные деньги.</p>
    <label class="amount"><span class="sr">Курс</span><input name="rate" inputmode="decimal" autocomplete="off" value="${esc(String(Math.round(S.cs.rate * 1e4) / 100).replace('.', ','))}"><span>${esc(S.meta.currency)} за 100</span></label>
    ${own ? `<div class="chips" style="margin-bottom:14px"><button type="button" class="plain" data-act="cs-ownrate" data-v="${own}">По вашим выводам ${String(own).replace('.', ',')}</button></div>` : ''}
    ${csChips('Валюта кошелька Steam', 'cs-cur', S.form.cur, CURRENCIES.map(c => [c, c]))}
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
    case 'cs-unit': if (S.cs.unit === v) break; S.cs = { ...S.cs, unit: v }; await db.put('meta', S.cs, 'cs'); render(); csFlip(); break;
    case 'cs-view': { S.csView = v; S.csAll = ''; const y = scroller.scrollTop; render(); scroller.scrollTop = y; break; }
    case 'cs-span': case 'cs-mix': case 'cs-sort': { if (act === 'cs-span') S.csSpan = v; else if (act === 'cs-mix') S.csMix = v; else S.csSort = S.csSort === 'rate' ? 'value' : 'rate'; const y = scroller.scrollTop; render(); scroller.scrollTop = y; break; }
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
    case 'cs-u': F.u = v; if ($('#csPrices')) S.csPriceUnit = v; pickInSheet('[data-act=cs-u]', v); sheet.querySelectorAll('[data-real]').forEach(x => { x.textContent = csWas(+x.dataset.real); });
      { const one = $('#csPriceOne'), x = one && csHeld().find(r => r.item.id === F.item); if (x) one.p.placeholder = amountText(Math.round(x.price / (v === 's' ? S.cs.rate : 1))); } break;
    case 'cs-prices': csPriceSheet(); break;
    case 'cs-balance': csBalanceSheet(); break;
    case 'cs-why': F.why = v; pickInSheet('[data-act=cs-why]', v); break;
    case 'cs-rate': csRateSheet(); break;
    case 'cs-ownrate': $('#csRate').rate.value = v.replace('.', ','); break;
    case 'cs-cur': F.cur = v; pickInSheet('[data-act=cs-cur]', v); break;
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
  if (f.id === 'csPriceOne') {
    const p = csAmount(f.p.value); if (isNaN(p)) { f.p.focus(); return; }
    const id = S.form.item; await csSavePrices([{ id, p }]); render(); csItemSheet(id); return;
  }
  if (f.id === 'csPrices') {
    const list = [];
    for (const i of f.querySelectorAll('input[data-id]')) { if (!i.value.trim()) continue; const p = csAmount(i.value); if (isNaN(p)) { err('Не понял цену, проверьте отмеченную строку.'); i.focus(); return; } list.push({ id: i.dataset.id, p }); }
    if (!list.length) return err('Впишите хотя бы одну цену.');
    await csSavePrices(list); closeSheet(); reelSpun = false; render(); scroller.scrollTo({ top: 0, behavior: 'smooth' }); toast(`Обновлено: ${list.length}`); return;
  }
  if (f.id === 'csBalance') {
    const v = parseSigned(f.bal.value); if (isNaN(v)) return err('Введите число, например 3250.');
    const diff = v - S.form.now; if (!diff) return closeSheet();
    if (S.form.why === 'spend' && diff > 0) return err('Баланс вырос, а траты его уменьшают. Выберите «Просто сверить».');
    await csSave({ id: uid(), kind: S.form.why, date: today(), created: Date.now(), acc: null, real: 0, steam: S.form.why === 'spend' ? -diff : diff, note: '' });
    closeSheet(); render(); toast('Баланс Steam обновлён'); return;
  }
  if (f.id === 'csRate') {
    const v = Number(f.rate.value.replace(/\s/g, '').replace(',', '.')); if (!(v > 0) || v > 1e5) return err('Введите число больше нуля, например 70.');
    await csCommit({ ...S.cs, rate: v / 100, cur: S.form.cur === S.meta.currency ? null : S.form.cur }); closeSheet(); render(); csFlip(); return;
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
// Смена валюты: число перелистывается, как табло.
function csFlip() {
  if (reduced.matches) return;
  document.querySelectorAll('.cs-total b, .cs-total em').forEach((el, i) => el.animate([{ opacity: 0, translate: '0 10px', filter: 'blur(4px)' }, { opacity: 1, translate: '0 0', filter: 'blur(0)' }], { duration: 320, delay: 40 * i, fill: 'backwards', easing: 'cubic-bezier(.2, .7, .2, 1)' }));
}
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
  // Некоторые программы пишут цену сделки в копейках, а рыночную цену в рублях. Видно по тому, во сколько раз они расходятся.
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
  S.form = { cs: true, data, file: file.name.replace(/\.csv$/i, '').slice(0, 60) || 'Файл', imp: { buy: 'real', sell: 'real', now: data.rows.some(r => r.now !== null) ? '' : 'no', cents: data.split ? 'k' : 'r' } };
  $('#toast').hidden = true; csImportSheet();
}
// Что получится, если загрузить: новые сделки, предметы и цены. Ничего не сохраняет.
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
    if (r.now !== null && /^[sr]$/.test(imp.now)) item.fresh = Math.round(r.now * (data.split ? 100 : k100));
    if (have.get(key)) { have.set(key, have.get(key) - 1); seen++; return; }
    // Пометка в самой строке важнее общего выбора.
    const said = /реал/i.test(r.note) ? 'real' : /стим|steam/i.test(r.note) ? 'steam' : '';
    deals.push({ id: uid(), kind: r.kind, date: r.date, created: Date.now() - 1e6 + i + (r.kind === 'sell' ? 5e5 : 0), item: item.id, qty: r.qty, price, pay: said || imp[r.kind], acc: null, past: true, src, key, note: r.note, ...(said ? { fixed: true } : {}) });
  });
  // Продажа записана раньше, чем набралось столько штук: переносим её на ближайший день, когда хватает.
  const moved = [], short = [];
  for (let n = 0; n <= deals.length; n++) {
    const bad = csCalc(undefined, csOrder(S.cs.deals.concat(deals))).short; if (!bad) break;
    const mine = deals.find(d => d.id === bad.id) || deals.filter(d => d.item === bad.item && d.kind === 'sell').pop(); if (!mine) { short.push(bad); break; }
    const next = csOrder(S.cs.deals.concat(deals)).find(d => d.item === mine.item && d.kind === 'buy' && d.date > mine.date);
    if (next) { if (!mine.was) { mine.was = mine.date; moved.push(mine); } mine.date = next.date; } else { deals.splice(deals.indexOf(mine), 1); const m = moved.indexOf(mine); if (m >= 0) moved.splice(m, 1); short.push(mine); }
  }
  for (const d of moved) { d.note = [d.note, `в файле ${D(d.was).getDate()} ${MONTHS_GEN[mIdx(d.was)]}`].filter(Boolean).join(', '); delete d.was; }
  let prices = 0;
  for (const x of items) if (x.fresh !== undefined) { x.prices = x.prices.filter(p => p.d !== day).concat({ d: day, p: x.fresh, u: imp.now }); delete x.fresh; prices++; }
  const used = new Set(S.cs.deals.concat(deals).map(d => d.item));
  const next = { ...S.cs, items: items.filter(x => used.has(x.id)), deals: S.cs.deals.concat(deals), files: deals.length ? S.cs.files.concat({ id: src, name: file, at: day }) : S.cs.files };
  return { next, deals, seen, moved, short, lost: [...lost], prices, items, k100 };
}
function csImportSheet() {
  const F = S.form, { data, imp } = F, p = csPlan(F), sum = kind => p.deals.reduce((s, d) => s + (d.kind === kind ? d.price * d.qty : 0), 0), count = kind => p.deals.filter(d => d.kind === kind).length;
  const n = p.deals.length, sells = count('sell'), dates = p.deals.map(d => d.date).sort(), long = d => `${MONTHS_SHORT[mIdx(d)]} ${d.slice(0, 4)}`, said = p.deals.filter(d => d.fixed),
    [from, to] = [dates[0], dates[dates.length - 1]].map(d => (d ? long(d) : '')), span = from === to ? to : from.slice(-4) === to.slice(-4) ? `${from.slice(0, -5)} – ${to}` : `${from} – ${to}`;
  const top = p.deals.slice().sort((a, b) => b.price - a.price)[0], name = id => p.next.items.find(x => x.id === id)?.name || '';
  const pick = (k, label, list) => csChips(label, 'cs-ip', imp[k], list).replaceAll('data-act="cs-ip"', `data-act="cs-ip" data-k="${k}"`);
  const facts = n ? [['Покупки', `${count('buy')} на ${money(whole(sum('buy')))}`], ['Продажи', sells ? `${sells} на ${money(whole(sum('sell')))}` : 'нет'], ['Предметов', new Set(p.deals.map(d => d.item)).size], ['Даты', span]] : [];
  if (imp.now) { const old = S.cs; S.cs = p.next; const q = csCount(); S.cs = old; facts.push(['Останется', `${NF0.format(q.rows.reduce((s, x) => s + x.qty, 0))} шт`], ['Стоят на руки', money(whole(q.held))]); }
  const notes = [said.length ? `По пометкам в файле: ${[['steam', 'за Steam'], ['real', 'за реальные']].map(([k, t]) => [said.filter(d => d.pay === k).length, t]).filter(([c]) => c).map(([c, t]) => `${t} ${c}`).join(', ')}. Сами пометки останутся в комментариях.` : '', p.seen ? `Уже записаны и второй раз не добавятся: ${p.seen}.` : '',
    ...p.moved.map(d => `Продажа «${name(d.item)}» стоит раньше, чем набралось ${d.qty} шт. Запишу её на ${D(d.date).getDate()} ${MONTHS_GEN[mIdx(d.date)]}.`),
    ...p.short.map(d => `Не войдёт продажа «${csItem(d.item).name === 'Предмет удалён' ? p.items.find(x => x.id === d.item)?.name || '' : csItem(d.item).name}»: в покупках нет столько штук.`),
    data.bad.length ? `Не прочитались строки: ${data.bad.slice(0, 5).map(b => `${b.line} (${b.why})`).join(', ')}${data.bad.length > 5 ? ` и ещё ${data.bad.length - 5}` : ''}.` : '',
    p.lost.length ? `Без картинки, нет в списке предметов: ${p.lost.slice(0, 4).join(', ')}${p.lost.length > 4 ? ` и ещё ${p.lost.length - 4}` : ''}.` : ''].filter(Boolean);
  const has = data.rows.some(r => r.now !== null), y = sheet.scrollTop;
  openSheet(`${sheetHead(n ? `${n} ${plural(n, 'новая сделка', 'новые сделки', 'новых сделок')}` : 'Новых сделок нет')}<form id="csImport" novalidate>
    ${facts.length ? `<dl class="cs-facts cs-found">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    ${data.split || !n ? '' : pick('cents', `Цены в файле. Так «${esc(name(top.item))}» стоит ${money(top.price)}`, [['r', 'В рублях'], ['k', 'В копейках']])}
    ${n && count('buy') ? pick('buy', 'Чем оплачены покупки', CS_PAY) : ''}${sells ? pick('sell', 'Куда пришли деньги с продаж', CS_PAY) : ''}
    ${has ? pick('now', 'Что за текущие цены в файле', [['s', 'Цены Steam', 'gamepad-2', '#629CFB'], ['r', 'Реальные цены', 'banknote', '#37CE99'], ['no', 'Не брать']]) : ''}
    ${notes.map(t => `<p class="muted cs-tip">${esc(t)}</p>`).join('')}
    ${n ? '<p class="muted cs-tip">Кошельки и баланс Steam не изменятся: это прошлые сделки. Чем оплачено, можно поправить потом, сразу у всех или у одного предмета.</p>' : ''}
    <p class="err" id="csErr" role="alert"></p><div class="actions"><button type="submit" class="btn primary" ${n || imp.now !== 'no' ? '' : 'disabled'}>${n ? 'Загрузить' : 'Обновить цены'}</button></div></form>`);
  sheet.scrollTop = y;
}
async function csImportSave() {
  const F = S.form; if (!F.imp.now) { $('#csErr').textContent = 'Выберите, что за цены в файле: от этого зависит, сколько стоит портфель.'; return; }
  const p = csPlan(F); if (F.busy) return; F.busy = true;
  csAccount();
  try { await csCommit(p.next); } catch (e) { F.busy = false; $('#csErr').textContent = 'Не удалось сохранить: ' + (e?.message || 'ошибка хранилища') + '.'; return; }
  if (!S.persisted && navigator.storage && navigator.storage.persist) navigator.storage.persist().then(x => { S.persisted = x; }).catch(() => {});
  closeSheet(); S.csView = 'items'; reelSpun = false; render(); scroller.scrollTop = 0;
  toast(p.deals.length ? `Загружено сделок: ${p.deals.length}` : `Обновлено цен: ${p.prices}`);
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
  const old = S.cs, deals = old.deals.filter(d => d.src !== id), short = csCalc(undefined, csOrder(deals)).short;
  if (short) { $('#csErr').textContent = 'Сначала удалите продажи, которые вы записали позже: без этих покупок они не сойдутся.'; return; }
  const used = new Set(deals.map(d => d.item)); await csCommit({ ...old, deals, items: old.items.filter(x => used.has(x.id)), files: old.files.filter(f => f.id !== id) });
  closeSheet(); render(); toast('Загрузка убрана', 'Вернуть', async () => { await csCommit(old); render(); toast('Загрузка возвращена'); });
}
