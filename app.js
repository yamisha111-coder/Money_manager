'use strict';
// Финансы: личный учёт расходов и доходов. Всё хранится в IndexedDB этого устройства.

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (self.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad = n => String(n).padStart(2, '0');

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_DAT = ['январю', 'февралю', 'марту', 'апрелю', 'маю', 'июню', 'июлю', 'августу', 'сентябрю', 'октябрю', 'ноябрю', 'декабрю'];
const MONTHS_PREP = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
// Цвета категорий: по мотивам рублёвых купюр. Белый текст читается на каждом.
const PALETTE = ['#3F7F47', '#B83E26', '#33649F', '#87663F', '#566F80', '#A23F6E', '#6E4F9A', '#946B19', '#286F76', '#7A5E2E', '#25704A', '#357A7A', '#B4561F', '#60636F'];
const CURRENCIES = ['₽', '$', '€', '₸', 'Br'];

const defaults = () => ({
  version: 1, currency: '₽', totalLimit: 0, limits: {}, lastBackup: null, lastAcc: 'card', since: Date.now(),
  accounts: [{ id: 'card', name: 'Карта', start: 0 }, { id: 'cash', name: 'Наличные', start: 0 }],
  categories: [
    ['food', 'Продукты', 0], ['cafe', 'Кафе и рестораны', 1], ['transport', 'Транспорт', 2], ['home', 'Жильё и коммуналка', 3],
    ['phone', 'Связь и интернет', 4], ['health', 'Здоровье', 5], ['clothes', 'Одежда', 6], ['fun', 'Развлечения', 7],
    ['subs', 'Подписки', 8], ['gifts', 'Подарки', 9], ['other', 'Другое', 13],
  ].map(([id, name, c]) => ({ id, name, type: 'expense', color: PALETTE[c], hidden: false }))
    .concat([['salary', 'Зарплата', 10], ['side', 'Подработка', 11], ['gift-in', 'Подарки', 7], ['cashback', 'Возвраты и кэшбэк', 12], ['other-in', 'Другое', 13]]
      .map(([id, name, c]) => ({ id, name, type: 'income', color: PALETTE[c], hidden: false }))),
});

// ---------- даты и деньги
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const monthKey = d => d.slice(0, 7);
const shiftMonth = (m, k) => { let y = +m.slice(0, 4), mo = +m.slice(5, 7) + k; while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; } return y + '-' + pad(mo); };
const daysIn = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const mIdx = m => +m.slice(5, 7) - 1;
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const monthTitle = m => cap1(MONTHS[mIdx(m)]) + ' ' + m.slice(0, 4);
const dayLabel = date => {
  const t = new Date(); const y = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1);
  const yd = y.getFullYear() + '-' + pad(y.getMonth() + 1) + '-' + pad(y.getDate());
  if (date === today()) return 'Сегодня';
  if (date === yd) return 'Вчера';
  const d = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
  return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ', ' + WD[d.getDay()];
};
const NF0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }), NF2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (k, plus) => (k < 0 ? '−' : plus && k > 0 ? '+' : '') + (k % 100 ? NF2 : NF0).format(Math.abs(k) / 100) + ' ' + S.meta.currency;
const parseAmount = s => { const v = Number(String(s).replace(/[\s  ]/g, '').replace(',', '.')); return isFinite(v) && v > 0 && v < 1e10 ? Math.round(v * 100) : NaN; };
const parseSigned = s => { const t = String(s).trim().replace(/^[−–]/, '-'); if (t === '' || t === '-') return 0; const neg = t.startsWith('-'); const v = parseAmount(neg ? t.slice(1) : t); return isNaN(v) ? NaN : neg ? -v : v; };
const amountText = k => (k / 100).toString().replace('.', ',');

// ---------- хранилище
const db = {
  h: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('finance', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('tx', { keyPath: 'id' }); d.createObjectStore('meta'); };
      r.onsuccess = () => { this.h = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  run(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.h.transaction(store, mode); const r = fn(t.objectStore(store));
      t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  all(store) { return this.run(store, 'readonly', s => s.getAll()); },
  get(store, key) { return this.run(store, 'readonly', s => s.get(key)); },
  put(store, val, key) { return this.run(store, 'readwrite', s => (key === undefined ? s.put(val) : s.put(val, key))); },
  del(store, key) { return this.run(store, 'readwrite', s => s.delete(key)); },
  replaceAll(tx, meta) {
    return new Promise((res, rej) => {
      const t = this.h.transaction(['tx', 'meta'], 'readwrite'); const s = t.objectStore('tx');
      s.clear(); tx.forEach(x => s.put(x)); t.objectStore('meta').put(meta, 'meta');
      t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
};
const S = { tx: [], meta: null, month: '', tab: 'ops', anType: 'expense', form: null, persisted: false, updateReady: null };
const saveMeta = () => db.put('meta', S.meta, 'meta');

// ---------- выборки
const cat = id => S.meta.categories.find(c => c.id === id) || { id, name: 'Без категории', color: '#60636F', type: 'expense' };
const acc = id => S.meta.accounts.find(a => a.id === id) || { id, name: 'Счёт удалён' };
const inMonth = m => S.tx.filter(t => t.date.startsWith(m));
const sum = (list, type) => list.reduce((a, t) => a + (t.type === type ? t.amount : 0), 0);
const byCat = (list, type) => { const map = new Map(); list.forEach(t => { if (t.type === type) map.set(t.cat, (map.get(t.cat) || 0) + t.amount); }); return [...map].sort((a, b) => b[1] - a[1]); };
const balance = a => S.tx.reduce((s, t) => s + (t.acc === a.id ? (t.type === 'income' ? t.amount : -t.amount) : 0), a.start || 0);
const share = (part, whole) => (!(whole > 0) || !(part > 0) ? 0 : part >= whole ? 100 : Math.min(Math.max(Math.round(part / whole * 100), 1), 99));

// ---------- отрисовка
function render() {
  renderHero();
  const tabs = { ops: renderOps, stats: renderStats, limits: renderLimits, settings: renderSettings };
  $('#main').innerHTML = tabs[S.tab]();
  document.querySelectorAll('nav.tabs button').forEach(b => (b.dataset.tab === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}

function renderHero() {
  const m = S.month, cur = monthKey(today()), list = inMonth(m), exp = sum(list, 'expense'), inc = sum(list, 'income');
  const limit = S.meta.totalLimit || 0, scale = Math.max(exp, limit), cats = byCat(list, 'expense');
  const yearNote = m.slice(0, 4) === cur.slice(0, 4) ? '' : ' ' + m.slice(0, 4);
  const strip = exp > 0 ? cats.map(([id, v]) => `<i style="width:${(v / scale * 100).toFixed(2)}%;background:${cat(id).color}"></i>`).join('') : '';
  const over = limit > 0 && exp > limit;
  const legend = cats.slice(0, 3).map(([id, v]) => `<li><span class="dot" style="background:${cat(id).color}"></span>${esc(cat(id).name)} ${share(v, exp)}%</li>`).join('')
    + (cats.length > 3 ? `<li>ещё ${cats.length - 3}</li>` : '');
  const diff = inc - exp;
  const limitLine = limit > 0 ? `<span>Лимит <b>${money(limit)}</b></span><span>${over ? 'Перерасход' : 'Осталось'} <b class="${over ? 'neg' : ''}">${money(Math.abs(limit - exp))}</b></span>` : '';
  const stale = S.tx.length >= 15 && Date.now() - (S.meta.lastBackup || S.meta.since || Date.now()) > 30 * 864e5;
  $('#hero').innerHTML = `
    <div class="month">
      <button class="icon" type="button" data-act="prev" aria-label="Предыдущий месяц"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
      <h1>${monthTitle(m)}</h1>
      <button class="icon" type="button" data-act="next" aria-label="Следующий месяц" ${m >= cur ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
    </div>
    <p class="label">Расходы за ${MONTHS[mIdx(m)]}${yearNote}</p>
    <p class="big">${money(exp)}</p>
    <div class="strip-wrap" role="img" aria-label="Расходы по категориям">
      <div class="strip">${strip}</div>
      ${over ? `<span style="position:absolute;left:calc(${(limit / scale * 100).toFixed(2)}% - 1px);top:0;bottom:0;width:2px;background:var(--ink);border-radius:1px" title="Лимит"></span>` : ''}
    </div>
    ${exp > 0 ? `<ul class="legend">${legend}</ul>` : ''}
    <div class="stats"><span>Доходы <b>${money(inc)}</b></span><span>Разница <b class="${diff > 0 ? 'pos' : diff < 0 ? 'neg' : ''}">${money(diff, true)}</b></span>${limitLine}</div>
    ${S.updateReady ? `<div class="note"><span>Есть новая версия приложения.</span><button type="button" data-act="update">Обновить</button></div>` : ''}
    ${!S.updateReady && stale ? `<div class="note warn"><span>Записи хранятся только на этом телефоне. ${S.meta.lastBackup ? 'Последней копии больше месяца.' : 'Копию ещё не сохраняли.'}</span><button type="button" data-act="backup">Сохранить копию</button></div>` : ''}`;
}

function renderOps() {
  const list = inMonth(S.month).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  if (!list.length) return `<div class="empty"><b>В ${MONTHS_PREP[mIdx(S.month)]} пока нет записей</b>Нажмите «Добавить», чтобы записать трату или доход.</div>`;
  const multi = S.meta.accounts.length > 1, days = new Map();
  list.forEach(t => { if (!days.has(t.date)) days.set(t.date, []); days.get(t.date).push(t); });
  return [...days].map(([date, ops]) => {
    const spent = sum(ops, 'expense');
    return `<section class="day"><div class="day-head"><span>${dayLabel(date)}</span><span>${spent ? money(-spent) : ''}</span></div>${ops.map(t => {
      const c = cat(t.cat), sub = [t.note ? c.name : '', multi ? acc(t.acc).name : ''].filter(Boolean).join(', ');
      return `<button type="button" class="op" data-act="edit" data-id="${esc(t.id)}"><span class="chip" style="background:${c.color}" aria-hidden="true">${esc(c.name.charAt(0))}</span><span class="what"><b>${esc(t.note || c.name)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span><span class="sum ${t.type === 'income' ? 'pos' : ''}">${money(t.type === 'income' ? t.amount : -t.amount, true)}</span></button>`;
    }).join('')}</section>`;
  }).join('');
}

function renderStats() {
  // Текущий месяц сравниваем с теми же днями прошлого, иначе неполный месяц всегда «меньше».
  const m = S.month, t = S.anType, list = inMonth(m), pm = shiftMonth(m, -1), isCur = m === monthKey(today()), dayNow = +today().slice(8, 10);
  const prev = new Map(byCat(inMonth(pm).filter(x => !isCur || +x.date.slice(8, 10) <= dayNow), t));
  const cmp = isCur ? `<p class="muted" style="margin:-4px 0 6px">Изменения посчитаны к ${dayNow === 1 ? '1' : '1–' + dayNow} ${MONTHS_GEN[mIdx(pm)]}.</p>` : '';
  const total = sum(list, t), rows = byCat(list, t), word = t === 'expense' ? 'расходов' : 'доходов';
  const seg = `<div class="seg" role="group" aria-label="Что показать"><button type="button" data-act="antype" data-v="expense" aria-pressed="${t === 'expense'}">Расходы</button><button type="button" data-act="antype" data-v="income" aria-pressed="${t === 'income'}">Доходы</button></div>`;
  const delta = (id, v) => {
    const p = prev.get(id) || 0;
    if (!p) return `в ${MONTHS_PREP[mIdx(pm)]} не было`;
    const d = v - p;
    return Math.abs(d) < v * 0.01 ? `как в ${MONTHS_PREP[mIdx(pm)]}` : `${money(d, true)} к ${MONTHS_DAT[mIdx(pm)]}`;
  };
  const cats = rows.length ? rows.map(([id, v]) => {
    const c = cat(id);
    return `<div class="row"><span class="name"><span class="dot" style="background:${c.color}"></span><span>${esc(c.name)}</span></span><span class="val">${money(v)}</span><span class="bar"><i style="width:${(v / rows[0][1] * 100).toFixed(1)}%;background:${c.color}"></i></span><span class="meta">${share(v, total)}% ${word}</span><span class="meta r">${delta(id, v)}</span></div>`;
  }).join('') : `<p class="muted">В ${MONTHS_PREP[mIdx(m)]} ${word} нет.</p>`;
  return `<section class="panel"><h2>По категориям</h2>${seg}${rows.length ? cmp : ''}${cats}</section>${daysPanel(m)}${monthsPanel(m)}`;
}

function daysPanel(m) {
  const n = daysIn(m), list = inMonth(m).filter(t => t.type === 'expense'), vals = Array(n).fill(0);
  list.forEach(t => { vals[+t.date.slice(8, 10) - 1] += t.amount; });
  const total = vals.reduce((a, b) => a + b, 0);
  if (!total) return '';
  const isCur = m === monthKey(today()), passed = isCur ? new Date().getDate() : n, avg = total / passed, max = Math.max(...vals, avg);
  const W = 320, H = 110, step = W / n, bw = Math.max(2, step * 0.66), top = 6, base = H - 18;
  const y = v => base - (v / max) * (base - top);
  const bars = vals.map((v, i) => {
    const h = Math.max(v > 0 ? 2 : 0, base - y(v)), lit = isCur && i === passed - 1;
    return h ? `<rect x="${(i * step + (step - bw) / 2).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(2, bw / 2)}" style="fill:${lit ? 'var(--accent)' : 'var(--ink2)'}"/>` : '';
  }).join('');
  const marks = [1, 10, 20, n].map(d => `<text x="${((d - 0.5) * step).toFixed(1)}" y="${H - 4}" text-anchor="middle">${d}</text>`).join('');
  const peak = vals.indexOf(Math.max(...vals));
  return `<section class="panel"><h2>Расходы по дням</h2><p class="muted">В среднем ${money(Math.round(avg / 100) * 100)} в день. Больше всего ${peak + 1} ${MONTHS_GEN[mIdx(m)]}: ${money(vals[peak])}.</p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Расходы по дням месяца">${bars}<line x1="0" x2="${W}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}" style="stroke:var(--accent)" stroke-width="1.5" stroke-dasharray="4 4"/><line x1="0" x2="${W}" y1="${base}" y2="${base}" style="stroke:var(--line)"/>${marks}</svg>
    <div class="keys"><span><svg width="18" height="4" aria-hidden="true"><line x1="0" x2="18" y1="2" y2="2" style="stroke:var(--accent)" stroke-width="1.5" stroke-dasharray="4 3"/></svg>среднее за день</span></div></section>`;
}

function monthsPanel(m) {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(m, i - 5));
  const data = months.map(k => { const l = inMonth(k); return { k, inc: sum(l, 'income'), exp: sum(l, 'expense') }; });
  if (data.filter(d => d.inc || d.exp).length < 2) return '';
  const W = 320, H = 140, top = 8, base = H - 20, max = Math.max(...data.map(d => Math.max(d.inc, d.exp)), 1), cw = W / 6, bw = Math.min(16, cw * 0.28);
  const h = v => (v / max) * (base - top);
  const bars = data.map((d, i) => {
    const x = i * cw + cw / 2;
    return `<rect x="${(x - bw - 1).toFixed(1)}" y="${(base - h(d.inc)).toFixed(1)}" width="${bw}" height="${h(d.inc).toFixed(1)}" rx="3" style="fill:var(--income)"/><rect x="${(x + 1).toFixed(1)}" y="${(base - h(d.exp)).toFixed(1)}" width="${bw}" height="${h(d.exp).toFixed(1)}" rx="3" style="fill:var(--ink)"/><text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle" style="${d.k === m ? 'fill:var(--ink);font-weight:600' : ''}">${MONTHS_SHORT[mIdx(d.k)]}</text>`;
  }).join('');
  const last = data[5], saved = last.inc - last.exp;
  return `<section class="panel"><h2>Полгода</h2><p class="muted">В ${MONTHS_PREP[mIdx(m)]} ${saved >= 0 ? 'отложено' : 'потрачено сверх доходов'} ${money(Math.abs(saved))}.</p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Доходы и расходы за полгода">${bars}<line x1="0" x2="${W}" y1="${base}" y2="${base}" style="stroke:var(--line)"/></svg>
    <div class="keys"><span><span class="dot" style="background:var(--income)"></span>доходы</span><span><span class="dot" style="background:var(--ink)"></span>расходы</span></div></section>`;
}

function renderLimits() {
  const m = S.month, list = inMonth(m), exp = sum(list, 'expense'), spent = new Map(byCat(list, 'expense'));
  const isCur = m === monthKey(today()), day = new Date().getDate(), n = daysIn(m), L = S.meta.totalLimit || 0;
  const row = (name, color, v, lim, act, id) => {
    const over = v > lim, left = lim - v;
    return `<button type="button" class="row" data-act="${act}" data-id="${esc(id)}"><span class="name">${color ? `<span class="dot" style="background:${color}"></span>` : ''}<span>${esc(name)}</span></span><span class="val">${money(v)} <span class="meta">из ${money(lim)}</span></span><span class="bar"><i style="width:${Math.min(100, lim ? v / lim * 100 : 0).toFixed(1)}%;background:${over ? 'var(--danger)' : color || 'var(--accent)'}"></i></span><span class="meta ${over ? 'neg' : ''}">${over ? 'Перерасход ' + money(-left).replace('−', '') : 'Осталось ' + money(left)}</span><span class="meta r">${lim ? Math.round(v / lim * 100) : 0}%</span></button>`;
  };
  let forecast = '';
  if (isCur && day >= 3 && exp > 0) {
    const proj = Math.round(exp / day * n / 100) * 100;
    forecast = `<p class="muted" style="margin-top:12px">Если тратить в том же темпе, к концу месяца выйдет около ${money(proj)}${L && proj > L ? `, это на ${money(proj - L)} больше лимита` : ''}.</p>`;
  }
  const total = `<section class="panel"><h2>Общий лимит на месяц</h2>${L ? row('Все расходы', '', exp, L, 'limit', 'total') : `<p class="muted">Не задан. Можно ограничить все траты за месяц одной суммой.</p><div class="stack"><button type="button" class="btn" data-act="limit" data-id="total">Задать общий лимит</button></div>`}${forecast}</section>`;
  const cats = S.meta.categories.filter(c => c.type === 'expense' && (!c.hidden || spent.has(c.id)));
  const withL = cats.filter(c => S.meta.limits[c.id] > 0), without = cats.filter(c => !(S.meta.limits[c.id] > 0));
  const limited = withL.length ? withL.map(c => row(c.name, c.color, spent.get(c.id) || 0, S.meta.limits[c.id], 'limit', c.id)).join('') : `<p class="muted">Нажмите на категорию ниже, чтобы задать лимит.</p>`;
  const free = without.map(c => `<button type="button" class="row" data-act="limit" data-id="${esc(c.id)}"><span class="name"><span class="dot" style="background:${c.color}"></span><span>${esc(c.name)}</span></span><span class="val" style="font-weight:500">${money(spent.get(c.id) || 0)}</span></button>`).join('');
  return `${total}<section class="panel"><h2>Лимиты по категориям</h2>${limited}</section>${free ? `<section class="panel"><h2>Без лимита</h2>${free}</section>` : ''}`;
}

function renderSettings() {
  const used = new Map(); S.tx.forEach(t => used.set(t.cat, (used.get(t.cat) || 0) + 1));
  const accounts = S.meta.accounts.map(a => `<button type="button" class="row" data-act="account" data-id="${esc(a.id)}"><span class="name"><span>${esc(a.name)}</span></span><span class="val ${balance(a) < 0 ? 'neg' : ''}">${money(balance(a))}</span></button>`).join('');
  const catList = type => S.meta.categories.filter(c => c.type === type).map(c => `<button type="button" class="row" data-act="category" data-id="${esc(c.id)}"><span class="name"><span class="dot" style="background:${c.color}"></span><span>${esc(c.name)}</span></span><span class="meta r">${c.hidden ? 'скрыта' : used.get(c.id) ? used.get(c.id) + ' зап.' : ''}</span></button>`).join('');
  const last = S.meta.lastBackup ? new Date(S.meta.lastBackup) : null;
  const canShare = !!(navigator.canShare && self.File && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] }));
  return `<section class="panel"><h2>Счета</h2>${accounts}<div class="stack"><button type="button" class="btn link" data-act="account" data-id="">Добавить счёт</button></div></section>
  <section class="panel"><h2>Категории расходов</h2>${catList('expense')}<div class="stack"><button type="button" class="btn link" data-act="category" data-id="" data-type="expense">Добавить категорию расходов</button></div></section>
  <section class="panel"><h2>Категории доходов</h2>${catList('income')}<div class="stack"><button type="button" class="btn link" data-act="category" data-id="" data-type="income">Добавить категорию доходов</button></div></section>
  <section class="panel"><h2>Валюта</h2><div class="chips plain" role="group" aria-label="Валюта">${CURRENCIES.map(c => `<button type="button" data-act="currency" data-v="${c}" aria-pressed="${S.meta.currency === c}">${c}</button>`).join('')}</div></section>
  <section class="panel"><h2>Резервная копия</h2>
    <p class="muted">Все записи хранятся только на этом устройстве. Сохраняйте копию время от времени: из неё всё можно восстановить на любом телефоне или компьютере.</p>
    <p class="muted" style="margin-top:8px">${last ? `Последняя копия: ${last.getDate()} ${MONTHS_GEN[last.getMonth()]} ${last.getFullYear()}.` : 'Копию ещё не сохраняли.'} ${S.persisted ? '' : 'Браузер может очистить память при её нехватке, поэтому копия особенно важна.'}</p>
    <div class="stack">${canShare ? `<button type="button" class="btn primary" data-act="share">Отправить копию</button><button type="button" class="btn" data-act="backup">Сохранить копию в файл</button>` : `<button type="button" class="btn primary" data-act="backup">Сохранить копию в файл</button>`}
    <button type="button" class="btn" data-act="restore">Восстановить из копии</button><button type="button" class="btn" data-act="csv">Выгрузить в CSV для Excel</button></div></section>
  <section class="panel"><h2>Все данные</h2><p class="muted">${S.tx.length} записей. Приложение работает без интернета.</p><div class="stack"><button type="button" class="btn danger" data-act="wipe">Стереть все данные</button></div></section>`;
}

// ---------- шторка
const sheet = $('#sheet');
function openSheet(html, focus) {
  $('#sheetBody').innerHTML = html;
  if (!sheet.open) sheet.showModal();
  const f = focus && $(focus, sheet); if (f) setTimeout(() => f.focus(), 30);
}
const closeSheet = () => { if (sheet.open) sheet.close(); };
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
const sheetHead = title => `<div class="sheet-top"><h2 id="sheetTitle">${title}</h2><button type="button" class="icon" data-act="close" aria-label="Закрыть"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;

function txSheet(id, type) {
  const t = id ? S.tx.find(x => x.id === id) : null;
  if (id && !t) return;
  const firstAcc = S.meta.accounts.find(a => a.id === S.meta.lastAcc) || S.meta.accounts[0];
  S.form = { id: t?.id || null, type: t?.type || type || 'expense', cat: t?.cat || null, acc: t?.acc || firstAcc?.id || null,
    amount: t ? amountText(t.amount) : '', date: t?.date || (S.month === monthKey(today()) ? today() : S.month + '-01'), note: t?.note || '', created: t?.created };
  drawTx(true);
}
function readTx() { const f = $('#txForm'); if (!f) return; S.form.amount = f.amount.value; S.form.date = f.date.value; S.form.note = f.note.value; }
function drawTx(first) {
  const F = S.form, cats = S.meta.categories.filter(c => c.type === F.type && (!c.hidden || c.id === F.cat));
  openSheet(`${sheetHead(F.id ? 'Запись' : F.type === 'expense' ? 'Новый расход' : 'Новый доход')}
  <form id="txForm" novalidate>
    <div class="seg" role="group" aria-label="Тип"><button type="button" data-act="ftype" data-v="expense" aria-pressed="${F.type === 'expense'}">Расход</button><button type="button" data-act="ftype" data-v="income" aria-pressed="${F.type === 'income'}">Доход</button></div>
    <label class="amount"><span class="sr">Сумма</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.amount)}" enterkeyhint="done"><span>${esc(S.meta.currency)}</span></label>
    <div class="field"><span>Категория</span><div class="chips" role="group" aria-label="Категория">${cats.map(c => `<button type="button" data-act="fcat" data-v="${esc(c.id)}" aria-pressed="${F.cat === c.id}" style="--sel:${c.color}"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</button>`).join('')}</div></div>
    ${S.meta.accounts.length > 1 ? `<div class="field"><span>Счёт</span><div class="chips plain" role="group" aria-label="Счёт">${S.meta.accounts.map(a => `<button type="button" data-act="facc" data-v="${esc(a.id)}" aria-pressed="${F.acc === a.id}">${esc(a.name)}</button>`).join('')}</div></div>` : ''}
    <label class="field"><span>Дата</span><input type="date" name="date" value="${esc(F.date)}" required></label>
    <label class="field"><span>Комментарий</span><input name="note" maxlength="120" placeholder="Необязательно" value="${esc(F.note)}" autocomplete="off"></label>
    <p class="err" id="txErr" role="alert"></p>
    <div class="actions ${F.id ? 'two' : ''}">${F.id ? '<button type="button" class="btn danger" data-act="fdelete">Удалить</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div>
  </form>`, first && !F.id ? 'input[name=amount]' : null);
}
async function submitTx() {
  readTx();
  const F = S.form, amount = parseAmount(F.amount), err = $('#txErr');
  if (isNaN(amount)) { err.textContent = 'Введите сумму больше нуля.'; $('#txForm').amount.focus(); return; }
  if (!F.cat) { err.textContent = 'Выберите категорию.'; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(F.date)) { err.textContent = 'Укажите дату.'; return; }
  const t = { id: F.id || uid(), type: F.type, amount, cat: F.cat, acc: F.acc, date: F.date, note: F.note.trim(), created: F.created || Date.now() };
  try { await db.put('tx', t); } catch (e) { err.textContent = 'Не удалось сохранить: ' + (e?.message || 'ошибка хранилища') + '.'; return; }
  const i = S.tx.findIndex(x => x.id === t.id); if (i >= 0) S.tx[i] = t; else S.tx.push(t);
  if (t.acc) S.meta.lastAcc = t.acc; await saveMeta();
  if (!S.persisted && navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { S.persisted = p; }).catch(() => {});
  closeSheet(); S.month = monthKey(t.date); render(); toast(F.id ? 'Изменения сохранены' : 'Запись добавлена');
}
async function deleteTx() {
  const t = S.tx.find(x => x.id === S.form.id); if (!t) return;
  await db.del('tx', t.id); S.tx = S.tx.filter(x => x.id !== t.id); closeSheet(); render();
  toast('Запись удалена', 'Вернуть', async () => { await db.put('tx', t); S.tx.push(t); render(); toast('Запись возвращена'); });
}

function limitSheet(id) {
  const isTotal = id === 'total', c = isTotal ? null : cat(id), cur = isTotal ? S.meta.totalLimit : S.meta.limits[id];
  openSheet(`${sheetHead(isTotal ? 'Общий лимит на месяц' : 'Лимит: ' + esc(c.name))}<form id="limitForm" data-id="${esc(id)}" novalidate>
    <label class="amount"><span class="sr">Сумма лимита</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${cur ? esc(amountText(cur)) : ''}"><span>${esc(S.meta.currency)}</span></label>
    <p class="muted">Лимит действует каждый месяц.</p><p class="err" id="limErr" role="alert"></p>
    <div class="actions ${cur ? 'two' : ''}">${cur ? '<button type="button" class="btn danger" data-act="limitoff">Убрать</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div></form>`, 'input[name=amount]');
}
async function setLimit(id, v) { if (id === 'total') S.meta.totalLimit = v; else if (v) S.meta.limits[id] = v; else delete S.meta.limits[id]; await saveMeta(); closeSheet(); render(); }

function accountSheet(id) {
  const a = id ? S.meta.accounts.find(x => x.id === id) : null, uses = a ? S.tx.filter(t => t.acc === a.id).length : 0;
  openSheet(`${sheetHead(a ? 'Счёт' : 'Новый счёт')}<form id="accForm" data-id="${esc(id || '')}" novalidate>
    <label class="field"><span>Название</span><input name="name" maxlength="40" value="${esc(a?.name || '')}" placeholder="Например, Накопительный" autocomplete="off"></label>
    <label class="field"><span>Остаток на начало учёта</span><input name="start" inputmode="decimal" value="${a?.start ? esc((a.start < 0 ? '-' : '') + amountText(Math.abs(a.start))) : ''}" placeholder="0" autocomplete="off"></label>
    ${a && uses ? `<p class="muted">На счёте ${uses} зап., поэтому удалить его нельзя.</p>` : ''}<p class="err" id="accErr" role="alert"></p>
    <div class="actions ${a && !uses && S.meta.accounts.length > 1 ? 'two' : ''}">${a && !uses && S.meta.accounts.length > 1 ? '<button type="button" class="btn danger" data-act="accdelete">Удалить</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div></form>`, a ? null : 'input[name=name]');
}

function categorySheet(id, type) {
  const c = id ? S.meta.categories.find(x => x.id === id) : null, uses = c ? S.tx.filter(t => t.cat === c.id).length : 0;
  S.form = { color: c?.color || PALETTE[S.meta.categories.length % PALETTE.length], type: c?.type || type || 'expense' };
  openSheet(`${sheetHead(c ? 'Категория' : S.form.type === 'expense' ? 'Новая категория расходов' : 'Новая категория доходов')}<form id="catForm" data-id="${esc(id || '')}" novalidate>
    <label class="field"><span>Название</span><input name="name" maxlength="40" value="${esc(c?.name || '')}" autocomplete="off"></label>
    <div class="field"><span>Цвет</span><div class="swatches" role="group" aria-label="Цвет">${PALETTE.map(p => `<button type="button" data-act="fcolor" data-v="${p}" aria-pressed="${S.form.color === p}" aria-label="Цвет ${p}" style="background:${p}"></button>`).join('')}</div></div>
    ${c ? `<label class="field" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="hidden" ${c.hidden ? 'checked' : ''} style="width:22px;height:22px;min-height:0"><span style="margin:0;color:var(--ink)">Скрыть при добавлении записей</span></label>` : ''}
    ${c && uses ? `<p class="muted">В категории ${uses} зап., поэтому её можно только скрыть.</p>` : ''}<p class="err" id="catErr" role="alert"></p>
    <div class="actions ${c && !uses ? 'two' : ''}">${c && !uses ? '<button type="button" class="btn danger" data-act="catdelete">Удалить</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div></form>`, c ? null : 'input[name=name]');
}

// ---------- копии
function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const backupText = () => JSON.stringify({ app: 'finance-pwa', version: 1, exported: new Date().toISOString(), meta: S.meta, tx: S.tx });
async function markBackup() { S.meta.lastBackup = Date.now(); await saveMeta(); render(); }
async function backup() { download(`finance-${today()}.json`, backupText(), 'application/json'); await markBackup(); toast('Копия сохранена в загрузки'); }
async function shareBackup() {
  const file = new File([backupText()], `finance-${today()}.json`, { type: 'application/json' });
  try { await navigator.share({ files: [file], title: 'Копия: Финансы' }); await markBackup(); toast('Копия отправлена'); }
  catch (e) { if (e && e.name !== 'AbortError') backup(); }
}
function csv() {
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const lines = [['Дата', 'Тип', 'Категория', 'Счёт', 'Сумма', 'Комментарий'].join(';')].concat(S.tx.slice().sort((a, b) => a.date.localeCompare(b.date))
    .map(t => [t.date, t.type === 'income' ? 'Доход' : 'Расход', q(cat(t.cat).name), q(acc(t.acc).name), ((t.type === 'income' ? 1 : -1) * t.amount / 100).toFixed(2).replace('.', ','), q(t.note || '')].join(';')));
  download(`finance-${today()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv');
}
async function restore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('Это не файл копии: не удалось прочитать.'); return; }
  const ok = data && data.app === 'finance-pwa' && data.meta && Array.isArray(data.tx) && Array.isArray(data.meta.categories) && Array.isArray(data.meta.accounts) && data.meta.accounts.length;
  if (!ok) { toast('Это не файл копии этого приложения.'); return; }
  const when = data.exported ? new Date(data.exported) : null, whenText = when && !isNaN(when) ? ` от ${when.getDate()} ${MONTHS_GEN[when.getMonth()]} ${when.getFullYear()}` : '';
  if (!confirm(`Заменить текущие данные копией${whenText}? В ней ${data.tx.length} записей. Текущие записи (${S.tx.length}) будут удалены.`)) return;
  const tx = data.tx.filter(t => t && t.id && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.amount > 0 && (t.type === 'income' || t.type === 'expense'));
  const meta = Object.assign(defaults(), data.meta);
  await db.replaceAll(tx, meta); S.tx = tx; S.meta = meta; S.month = monthKey(today()); render(); toast('Данные восстановлены');
}
async function wipe() {
  if (!confirm('Стереть все записи, категории и счета? Это нельзя отменить. Если нужна копия, сначала сохраните её.')) return;
  const meta = defaults(); await db.replaceAll([], meta); S.tx = []; S.meta = meta; render(); toast('Все данные стёрты');
}

// ---------- уведомление снизу
let toastTimer;
function toast(text, actText, fn) {
  const el = $('#toast'), b = $('#toastAct');
  $('#toastText').textContent = text; b.hidden = !actText; b.textContent = actText || ''; b.onclick = fn ? () => { el.hidden = true; fn(); } : null;
  el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, actText ? 6000 : 2500);
}

// ---------- события
document.addEventListener('click', async e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { S.tab = tab.dataset.tab; render(); scrollTo(0, 0); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const v = b.dataset.v, id = b.dataset.id;
  switch (b.dataset.act) {
    case 'prev': S.month = shiftMonth(S.month, -1); render(); break;
    case 'next': if (S.month < monthKey(today())) { S.month = shiftMonth(S.month, 1); render(); } break;
    case 'add': txSheet(null, 'expense'); break;
    case 'edit': txSheet(id); break;
    case 'close': closeSheet(); break;
    case 'ftype': readTx(); if (S.form.type !== v) { S.form.type = v; S.form.cat = null; } drawTx(); break;
    case 'fcat': readTx(); S.form.cat = v; drawTx(); break;
    case 'facc': readTx(); S.form.acc = v; drawTx(); break;
    case 'fdelete': deleteTx(); break;
    case 'antype': S.anType = v; render(); break;
    case 'limit': limitSheet(id); break;
    case 'limitoff': setLimit($('#limitForm').dataset.id, 0); break;
    case 'account': accountSheet(id); break;
    case 'accdelete': { const aid = $('#accForm').dataset.id; S.meta.accounts = S.meta.accounts.filter(a => a.id !== aid); await saveMeta(); closeSheet(); render(); break; }
    case 'category': categorySheet(id, b.dataset.type); break;
    case 'fcolor': S.form.color = v; document.querySelectorAll('.swatches button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)); break;
    case 'catdelete': { const cid = $('#catForm').dataset.id; S.meta.categories = S.meta.categories.filter(c => c.id !== cid); delete S.meta.limits[cid]; await saveMeta(); closeSheet(); render(); break; }
    case 'currency': S.meta.currency = v; await saveMeta(); render(); break;
    case 'backup': backup(); break;
    case 'share': shareBackup(); break;
    case 'restore': $('#importFile').click(); break;
    case 'csv': csv(); break;
    case 'wipe': wipe(); break;
    case 'update': if (S.updateReady) S.updateReady.postMessage('skipWaiting'); break;
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'txForm') return submitTx();
  if (f.id === 'limitForm') {
    const v = f.amount.value.trim() === '' ? 0 : parseAmount(f.amount.value);
    if (isNaN(v)) { $('#limErr').textContent = 'Введите сумму больше нуля.'; return; }
    return setLimit(f.dataset.id, v);
  }
  if (f.id === 'accForm') {
    const name = f.name.value.trim(), start = parseSigned(f.start.value);
    if (!name) { $('#accErr').textContent = 'Введите название.'; return; }
    if (isNaN(start)) { $('#accErr').textContent = 'Остаток: введите число, например 15000 или -2000.'; return; }
    const a = S.meta.accounts.find(x => x.id === f.dataset.id);
    if (a) Object.assign(a, { name, start }); else S.meta.accounts.push({ id: uid(), name, start });
    await saveMeta(); closeSheet(); render(); return;
  }
  if (f.id === 'catForm') {
    const name = f.name.value.trim();
    if (!name) { $('#catErr').textContent = 'Введите название.'; return; }
    const c = S.meta.categories.find(x => x.id === f.dataset.id);
    if (c) Object.assign(c, { name, color: S.form.color, hidden: !!(f.hidden && f.hidden.checked) });
    else S.meta.categories.push({ id: uid(), name, type: S.form.type, color: S.form.color, hidden: false });
    await saveMeta(); closeSheet(); render();
  }
});
$('#importFile').addEventListener('change', e => { const file = e.target.files[0]; e.target.value = ''; if (file) restore(file); });

// ---------- офлайн и обновления
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    const ready = w => { if (w && navigator.serviceWorker.controller) { S.updateReady = w; renderHero(); } };
    ready(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed') ready(w); }); });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (S.updateReady && !reloading) { reloading = true; location.reload(); } });
}

async function boot() {
  try {
    await db.open();
    const meta = await db.get('meta', 'meta');
    S.meta = meta ? Object.assign(defaults(), meta) : defaults();
    S.tx = await db.all('tx');
    if (!meta || !meta.since) { S.meta.since = Math.min(Date.now(), ...S.tx.map(t => t.created || Date.now())); await saveMeta(); }
  } catch (e) {
    $('#main').innerHTML = '<div class="empty"><b>Не удалось открыть память приложения</b>Браузер не дал доступ к хранилищу. Если это режим инкогнито, откройте приложение в обычном окне.</div>';
    return;
  }
  S.month = monthKey(today());
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(p => { S.persisted = p; }).catch(() => {});
  render();
  registerSW();
  const q = new URLSearchParams(location.search).get('add');
  if (q === 'expense' || q === 'income') { history.replaceState(null, '', location.pathname); txSheet(null, q); }
}
boot();
