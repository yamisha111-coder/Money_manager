'use strict';
// Финансы: личный учёт расходов и доходов. Всё хранится в IndexedDB этого устройства.

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (self.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad = n => String(n).padStart(2, '0');
const ico = (name, size = 20, sw = 2) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS['circle-ellipsis']}</svg>`;

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_DAT = ['январю', 'февралю', 'марту', 'апрелю', 'маю', 'июню', 'июлю', 'августу', 'сентябрю', 'октябрю', 'ноябрю', 'декабрю'];
const MONTHS_PREP = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
// Цвета категорий: по мотивам рублёвых купюр. Белый значок читается на каждом.
const PALETTE = ['#3F7F47', '#B83E26', '#33649F', '#87663F', '#566F80', '#A23F6E', '#6E4F9A', '#946B19', '#286F76', '#7A5E2E', '#25704A', '#357A7A', '#B4561F', '#60636F'];
const CURRENCIES = ['₽', '$', '€', '₸', 'Br'];
const KINDS = { week: 'Неделя', month: 'Месяц', year: 'Год', all: 'Всё' };
const WALLET_ICONS = ['credit-card', 'banknote', 'wallet', 'piggy-bank', 'trending-up', 'chart-line', 'landmark', 'coins', 'bitcoin', 'briefcase', 'house', 'gem'];

// Значок по названию: для старых записей и новых категорий.
const GUESS = [['фастфуд', 'hamburger'], ['бургер', 'hamburger'], ['пицц', 'pizza'], ['кофе', 'coffee'], ['кафе', 'coffee'], ['ресторан', 'utensils-crossed'], ['еда', 'utensils'],
  ['продукт', 'shopping-cart'], ['магазин', 'shopping-bag'], ['алко', 'wine'], ['алка', 'wine'], ['пив', 'beer'], ['вин', 'wine'], ['сигар', 'cigarette'], ['табак', 'cigarette'], ['steam', 'gamepad-2'],
  ['игр', 'gamepad-2'], ['подар', 'gift'], ['такси', 'car-taxi-front'], ['транспорт', 'bus'], ['метро', 'train-front'], ['бензин', 'fuel'], ['топлив', 'fuel'], ['машин', 'car'],
  ['авто', 'car'], ['жиль', 'house'], ['дом', 'house'], ['аренд', 'key'], ['коммун', 'zap'], ['одежд', 'shirt'], ['здоров', 'heart-pulse'], ['аптек', 'pill'], ['лекарств', 'pill'],
  ['врач', 'stethoscope'], ['электрон', 'smartphone'], ['техник', 'laptop'], ['стирк', 'washing-machine'], ['образован', 'graduation-cap'], ['учеб', 'book-open'], ['курс', 'graduation-cap'],
  ['вод', 'droplet'], ['интернет', 'wifi'], ['связь', 'phone'], ['телефон', 'smartphone'], ['подписк', 'repeat'], ['путешеств', 'plane'], ['отпуск', 'plane'], ['стрижк', 'scissors'],
  ['красот', 'sparkles'], ['бильярд', 'circle-dot'], ['спорт', 'dumbbell'], ['живот', 'paw-print'], ['питом', 'paw-print'], ['кредит', 'landmark'], ['ипотек', 'landmark'],
  ['долг', 'hand-coins'], ['семь', 'users'], ['дет', 'baby'], ['досуг', 'ticket'], ['развлеч', 'ticket'], ['кино', 'film'], ['музык', 'music'], ['зп', 'briefcase'],
  ['зарплат', 'briefcase'], ['подработ', 'briefcase'], ['процент', 'percent'], ['кэшбэк', 'coins'], ['возврат', 'coins'], ['позаимств', 'hand-coins'], ['занял', 'hand-coins'],
  ['сосед', 'user'], ['инвест', 'trending-up'], ['акци', 'chart-line'], ['крипт', 'bitcoin'], ['налич', 'banknote'], ['карт', 'credit-card'], ['вклад', 'piggy-bank'],
  ['накоп', 'piggy-bank'], ['сбереж', 'piggy-bank'], ['счёт', 'wallet'], ['счет', 'wallet'], ['друг', 'circle-ellipsis'], ['прочее', 'circle-ellipsis']];
// Ключ ищется в начале слова: «соседа» не должно попасть в «еда».
const guessIcon = (name, fallback) => { const words = String(name).toLowerCase().split(/[^a-zа-яё0-9]+/); const hit = GUESS.find(([k]) => words.some(w => w.startsWith(k))); return hit ? hit[1] : fallback; };

const VERSION = 4;
const defaults = () => ({
  version: VERSION, currency: '₽', lastBackup: null, lastAcc: 'card', since: Date.now(),
  accounts: [{ id: 'card', name: 'Карта', start: 0, icon: 'credit-card', color: PALETTE[2], inTotal: true },
    { id: 'cash', name: 'Наличные', start: 0, icon: 'banknote', color: PALETTE[0], inTotal: true }],
  categories: [
    ['food', 'Продукты', 0, 'shopping-cart'], ['cafe', 'Кафе и рестораны', 1, 'utensils-crossed'], ['transport', 'Транспорт', 2, 'bus'], ['home', 'Жильё и коммуналка', 3, 'house'],
    ['phone', 'Связь и интернет', 4, 'wifi'], ['health', 'Здоровье', 5, 'heart-pulse'], ['clothes', 'Одежда', 6, 'shirt'], ['fun', 'Развлечения', 7, 'ticket'],
    ['subs', 'Подписки', 8, 'repeat'], ['gifts', 'Подарки', 9, 'gift'], ['other', 'Другое', 13, 'circle-ellipsis'],
  ].map(([id, name, c, icon]) => ({ id, name, type: 'expense', color: PALETTE[c], icon, hidden: false }))
    .concat([['salary', 'Зарплата', 10, 'briefcase'], ['side', 'Подработка', 11, 'briefcase'], ['gift-in', 'Подарки', 7, 'gift'], ['cashback', 'Возвраты и кэшбэк', 12, 'coins'], ['other-in', 'Другое', 13, 'circle-ellipsis']]
      .map(([id, name, c, icon]) => ({ id, name, type: 'income', color: PALETTE[c], icon, hidden: false }))),
});
// Версия 3 перекрасила категории и кошельки в другую палитру. Версия 4 возвращает
// прежние цвета: импортированным категориям точно (id: было+стало), остальным по ближайшему тону.
const V3_BACK = {'#DF695C': '#B83E26', '#E8894A': '#B4561F', '#EDB345': '#946B19', '#ADB33C': '#7A5E2E', '#68B460': '#3F7F47', '#42B389': '#25704A', '#43B2AC': '#357A7A', '#26A2BF': '#286F76', '#398AD6': '#33649F', '#6875D8': '#33649F', '#9B6BCE': '#6E4F9A', '#C265B0': '#A23F6E', '#D5607B': '#A23F6E', '#7F8793': '#60636F'};
const V3_CATS = {'0fcef989-8337-437a-8cd3-a292d221f5a3':'3776B0398AD6','abd67bd3-38de-4e4c-a759-932df3d772c4':'C73F68D5607B','other_income':'51803968B460','4ef963ee-1d19-491d-b740-ef6f114bb9b9':'89752BEDB345','bcc63817-51c2-4dfd-8e08-b2c3ad9a16bc':'8565A59B6BCE','7db6b78d-0439-4f6c-9c9e-d11c8cd600ae':'5C7192398AD6','DefaultPercents':'51803968B460','DefaultPresent':'C73F68D5607B','DefaultSalary':'3776B0398AD6','06995669-ce29-4532-ac4c-7f65cb2b5bb6':'89752BEDB345','0db097e1-88b6-41f6-82cd-267a7d546669':'267A9B26A2BF','85ef7e36-30af-4968-9367-e9023eb1a96e':'BB5C09E8894A','ab06bce2-ae6b-4dfe-916b-c9f89c1666d2':'4B01FF6875D8','0ff25ca7-07cd-4ccc-bd2f-e80f0ba87978':'17815442B389','9846333e-12c1-4f6e-950d-ffea534bf24c':'5E791FADB33C','c0fbbc0a-f105-49bd-97f8-65d9f1b92067':'51803968B460','a33f6ad7-26f9-4dd9-a307-2c4a50b56bdc':'7D5CD49B6BCE','DefaultHome':'3776B0398AD6','other_expense':'D43737DF695C','5289e420-fbe8-4496-a228-b0caacbe8ff9':'8565A59B6BCE','DefaultHealth':'D43737DF695C','9c868315-ef34-46b5-a510-505f3c82afe8':'5C7192398AD6','f087238f-adbb-43bd-9aec-97af75dd22dc':'467692398AD6','DefaultEducation':'C73F68D5607B','f4ba6202-05e5-44da-bb11-c3fa0dbf185b':'3776B0398AD6','DefaultTransport':'3776B0398AD6','DefaultSport':'51803968B460','DefaultFamily':'D43737DF695C','DefaultProducts':'43807C43B2AC','DefaultPresents':'65765C68B460','DefaultCafe':'89752BEDB345','DefaultLeisure':'51803968B460','7aaffc99-31f8-4557-bb24-74c4575b8395':'267A9B26A2BF','392587e1-5266-4e51-bcae-b6299dcd6643':'CC0101DF695C','3590fffb-764d-42a3-9f1a-ed59be2cd6f5':'517B3E68B460','958ae5ee-818a-4a01-b24b-cebe77fa57a2':'517B3E68B460','0523ec6b-dda9-4baa-a64a-636fbd80c510':'7D5CD49B6BCE','c61c0a74-76ae-47d9-8146-aeb596b5a2d4':'C73F68D5607B','b26c6c66-000b-46db-858b-5071060e85b2':'89752BEDB345','3e96c89e-fe6c-4f20-9139-002bf474f45f':'517B3E68B460','0c766850-a13c-4ba3-9360-f0636ad9e3e4':'7D5CD49B6BCE','7d0a3028-5922-4f57-9414-300a2e6ffddc':'CC0101DF695C'};
function undoV3(x) {
  const hit = V3_CATS[x.id];
  if (hit && x.color === '#' + hit.slice(6)) x.color = '#' + hit.slice(0, 6);
  else if (V3_BACK[x.color]) x.color = V3_BACK[x.color];
}
// Данные версии 1 получают значки, цвета кошельков и флаг «в общей сумме».
function migrate(m) {
  m.accounts = (m.accounts && m.accounts.length ? m.accounts : defaults().accounts)
    .map((a, i) => ({ icon: guessIcon(a.name, 'wallet'), color: PALETTE[[2, 0, 8, 6, 4, 12][i % 6]], inTotal: true, start: 0, ...a }));
  m.categories = (m.categories || []).map(c => ({ icon: guessIcon(c.name, c.type === 'income' ? 'banknote' : 'tag'), hidden: false, ...c }));
  if (m.version === 3) [...m.accounts, ...m.categories].forEach(undoV3);
  m.version = VERSION;
  return m;
}

// ---------- даты
const D = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const mondayOf = s => addDays(s, -((D(s).getDay() + 6) % 7));
const shiftMonth = (m, k) => { let y = +m.slice(0, 4), mo = +m.slice(5, 7) + k; while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; } return y + '-' + pad(mo); };
const daysIn = m => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
const mIdx = s => +s.slice(5, 7) - 1;
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const dayLabel = date => {
  if (date === today()) return 'Сегодня';
  if (date === addDays(today(), -1)) return 'Вчера';
  const d = D(date), y = d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear();
  return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + y + ', ' + WD[d.getDay()];
};

// ---------- периоды: неделя, месяц, год, всё время
function range(p) {
  if (p.kind === 'week') { const s = mondayOf(p.anchor); return [s, addDays(s, 6)]; }
  if (p.kind === 'month') { const m = p.anchor.slice(0, 7); return [m + '-01', m + '-' + pad(daysIn(m))]; }
  if (p.kind === 'year') { const y = p.anchor.slice(0, 4); return [y + '-01-01', y + '-12-31']; }
  return ['0000-01-01', '9999-12-31'];
}
function shiftP(p, k) {
  if (p.kind === 'week') return { kind: 'week', anchor: addDays(mondayOf(p.anchor), 7 * k) };
  if (p.kind === 'month') return { kind: 'month', anchor: shiftMonth(p.anchor.slice(0, 7), k) + '-01' };
  if (p.kind === 'year') return { kind: 'year', anchor: (+p.anchor.slice(0, 4) + k) + '-01-01' };
  return p;
}
const firstDate = () => S.tx.reduce((m, t) => (t.date < m ? t.date : m), today());
const canNext = p => p.kind !== 'all' && range(p)[1] < today();
const canPrev = p => p.kind !== 'all' && range(p)[0] > firstDate();
const isNow = p => { const [a, b] = range(p), t = today(); return t >= a && t <= b; };
function plabel(p) {
  const [a, b] = range(p), cy = today().slice(0, 4);
  if (p.kind === 'all') return 'Всё время';
  if (p.kind === 'year') return a.slice(0, 4);
  if (p.kind === 'month') return cap1(MONTHS[mIdx(a)]) + (a.slice(0, 4) === cy ? '' : ' ' + a.slice(0, 4));
  const da = D(a), db = D(b), y = String(db.getFullYear()) === cy ? '' : ' ' + db.getFullYear();
  return da.getMonth() === db.getMonth() ? `${da.getDate()}–${db.getDate()} ${MONTHS_GEN[db.getMonth()]}${y}`
    : `${da.getDate()} ${MONTHS_SHORT[da.getMonth()]} – ${db.getDate()} ${MONTHS_SHORT[db.getMonth()]}${y}`;
}
const pphrase = p => (p.kind === 'week' ? (isNow(p) ? 'за эту неделю' : 'за неделю') : p.kind === 'month' ? 'за ' + MONTHS[mIdx(p.anchor)] : p.kind === 'year' ? 'за ' + p.anchor.slice(0, 4) + ' год' : 'за всё время');
// С чем сравнивать: тот же отрезок прошлого периода, если текущий ещё идёт.
function prevRange(p) {
  if (p.kind === 'all') return null;
  const [a] = range(p), [pa, pb] = range(shiftP(p, -1));
  if (!isNow(p)) return [pa, pb];
  const cut = addDays(pa, daysBetween(a, today()));
  return [pa, cut < pb ? cut : pb];
}
const prevName = p => (p.kind === 'week' ? 'прошлой неделе' : p.kind === 'month' ? MONTHS_DAT[mIdx(shiftP(p, -1).anchor)] : (+p.anchor.slice(0, 4) - 1) + ' году');

// ---------- деньги
const NF0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }), NF2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (k, plus) => (k < 0 ? '−' : plus && k > 0 ? '+' : '') + (k % 100 ? NF2 : NF0).format(Math.abs(k) / 100) + ' ' + S.meta.currency;
const parseAmount = s => { const v = Number(String(s).replace(/[\s  ]/g, '').replace(',', '.')); return isFinite(v) && v > 0 && v < 1e10 ? Math.round(v * 100) : NaN; };
const parseSigned = s => { const t = String(s).trim().replace(/^[−–]/, '-').replace(/\s/g, ''); if (t === '' || t === '-') return 0; const neg = t.startsWith('-'); const v = parseAmount(neg ? t.slice(1) : t); return isNaN(v) ? NaN : neg ? -v : v; };
const amountText = k => (k < 0 ? '-' : '') + (Math.abs(k) / 100).toString().replace('.', ',');
const share = (part, whole) => (!(whole > 0) || !(part > 0) ? 0 : part >= whole ? 100 : Math.min(Math.max(Math.round(part / whole * 100), 1), 99));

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
  replaceAll(tx, meta, cs) {
    return new Promise((res, rej) => {
      const t = this.h.transaction(['tx', 'meta'], 'readwrite'); const s = t.objectStore('tx');
      s.clear(); tx.forEach(x => s.put(x)); const m = t.objectStore('meta'); m.put(meta, 'meta'); m.put(cs, 'cs');
      t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
};
const S = { cs: null, csView: 'items', csSpan: '0', csMix: 'type', csSort: 'value', focus: null, focusKey: '', ring: null, tx: [], meta: null, period: { kind: 'month', anchor: '' }, tab: 'home', anType: 'expense', form: null, persisted: false, updateReady: null };
const saveMeta = () => db.put('meta', S.meta, 'meta');

// ---------- выборки
const cat = id => S.meta.categories.find(c => c.id === id) || { id, name: 'Без категории', color: '#60636F', type: 'expense', icon: 'circle-help' };
const acc = id => S.meta.accounts.find(a => a.id === id) || { id, name: 'Кошелёк удалён', icon: 'wallet', color: '#60636F', inTotal: false };
const inR = (list, r) => (r ? list.filter(t => t.date >= r[0] && t.date <= r[1]) : []);
const sum = (list, type) => list.reduce((a, t) => a + (t.type === type ? t.amount : 0), 0);
const byCat = (list, type) => { const map = new Map(); list.forEach(t => { if (t.type === type) map.set(t.cat, (map.get(t.cat) || 0) + t.amount); }); return [...map].sort((a, b) => b[1] - a[1]); };
// Кошелёк «Кс» стоит столько, сколько сейчас стоит портфель в настоящих деньгах.
const balance = a => (a.id === CS_ID ? csValue() : S.tx.reduce((s, t) => {
  if (t.type === 'income' && t.acc === a.id) return s + t.amount;
  if (t.type === 'expense' && t.acc === a.id) return s - t.amount;
  if (t.type === 'transfer') return s - (t.acc === a.id ? t.amount : 0) + (t.to === a.id ? t.amount : 0);
  if (t.type === 'adjust' && t.acc === a.id) return s + t.amount * (t.sign < 0 ? -1 : 1);
  return s;
}, a.start || 0));
const totalBalance = () => S.meta.accounts.filter(a => a.inTotal !== false).reduce((s, a) => s + balance(a), 0);
// Сколько раз категорией пользовались за последние 120 дней: частые идут первыми в форме.
function usage(type) {
  const since = addDays(today(), -120), n = new Map();
  for (const t of S.tx) if (t.type === type && t.date >= since) n.set(t.cat, (n.get(t.cat) || 0) + 1);
  return n;
}

// ---------- отрисовка
function periodData() {
  const list = inR(S.tx, range(S.period));
  return { list, inc: sum(list, 'income'), exp: sum(list, 'expense') };
}

function render() {
  document.documentElement.classList.toggle('home', S.tab === 'home');
  const key = S.tab + S.period.kind + S.period.anchor;
  if (key !== S.focusKey) { S.focus = null; S.focusKey = key; }
  const period = S.tab === 'settings' || S.tab === 'cs' ? null : periodData(), skins = S.tab === 'cs' ? csAccent().segs : [];
  setAccent(skins.length ? skins : segments((period || periodData()).list));
  const header = $('#pbar');
  header.hidden = !period;
  const before = $('.orb .dial:not(.leaving)'), wasHome = before && before.dataset.key;
  header.innerHTML = period ? renderPbar(period) : '';
  scroller.style.scrollSnapType = 'none'; // вернётся, когда остановки встанут на места
  $('#main').innerHTML = { home: renderHome, ops: renderOps, stats: renderStats, settings: renderSettings, cs: renderCs }[S.tab](period);
  const cs = S.tab === 'cs', fab = S.tab === 'ops' || S.tab === 'stats' || (cs && S.cs.deals.length > 0);
  $('#addBtn').dataset.act = cs ? 'cs-add' : 'add'; $('#addBtn').classList.toggle('mini', cs);
  $('#addBtn').hidden = !fab; $('#app').classList.toggle('no-fab', !fab);
  bindFold(); bindReel(cs ? csHeld() : []);
  if (before && S.tab === 'home' && wasHome !== $('.orb .dial').dataset.key) meltDial(before);
  $('#tabs').innerHTML = [['home', 'house', 'Главная'], ['ops', 'list', 'Операции'], ['cs', 'crosshair', 'Кс'], ['stats', 'chart-column', 'Аналитика'], ['settings', 'sliders-horizontal', 'Настройки']]
    .map(([k, i, n]) => `<button type="button" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ico(i, 24, 1.8)}${n}</button>`).join('');
}

function renderPbar({ list, exp }) {
  const p = S.period;
  const year = p.anchor.slice(0, 4);
  const title = p.kind === 'month' ? `${cap1(MONTHS[mIdx(p.anchor)])} <span>${year}</span>` : plabel(p);
  const controls = `<div class="pnav"><button class="icon" type="button" data-act="prev" aria-label="Назад" ${canPrev(p) ? '' : 'disabled'}>${ico('chevron-left', 24)}</button><h1>${title}</h1><button class="icon" type="button" data-act="next" aria-label="Вперёд" ${canNext(p) ? '' : 'disabled'}>${ico('chevron-right', 24)}</button></div>`;
  const kinds = `<div class="kinds" role="group" aria-label="Период">${Object.entries(KINDS).map(([k, n]) => `<button type="button" data-act="kind" data-v="${k}" aria-pressed="${p.kind === k}">${n}</button>`).join('')}</div>`;
  if (S.tab === 'home') return controls + kinds;
  return controls + kinds + `<div class="period-strip" aria-hidden="true">${foldLayer(segments(list), exp, true)}</div>`;
}

function segments(list) {
  const cats = byCat(list, 'expense');
  const top = cats.slice(0, 7).map(([id, value]) => {
    const { color, name, icon } = cat(id);
    return { id, color, name, icon, value };
  });
  const rest = cats.slice(7).reduce((s, [, v]) => s + v, 0);
  if (rest) top.push({ id: 'rest', color: '#8A938F', value: rest, name: 'Остальное', icon: 'circle-ellipsis' });
  return top;
}
// Общие оттенки категорий и кошельков на всех вкладках.
const HOME_COLORS = [
  '#37CE99', '#FF8063', '#629CFB', '#D39A67', '#86ACC5', '#F27EB4', '#AF8BFF',
  '#F5BD51', '#34C4CC', '#C6A663', '#4EBA77', '#65D5C2', '#FF994F', '#939CAF',
];
function homeColor(color) {
  return HOME_COLORS[PALETTE.indexOf(color)] || (/^#[\da-f]{6}$/i.test(color) ? color : '#939CAF');
}

// ---------- акцент: оттенок главной категории расходов периода
// Цвет переводится в OKLCH, светлота задаётся своя для светлой и тёмной темы,
// чтобы ссылки и кнопки читались при любом оттенке категории.
const toLin = v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const toByte = v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055));
function oklch(hex) {
  const [r, g, b] = [1, 3, 5].map(i => toLin(parseInt(hex.slice(i, i + 2), 16)));
  const [l, m, q] = [.4122214708 * r + .5363325363 * g + .0514459929 * b, .2119034982 * r + .6806995451 * g + .1073969566 * b, .0883024619 * r + .2817188376 * g + .6299787005 * b].map(Math.cbrt);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * q, B = .0259040371 * l + .7827717662 * m - .808675766 * q;
  return [.2104542553 * l + .793617785 * m - .0040720468 * q, Math.hypot(A, B), Math.atan2(B, A)];
}
function fromOklch(L, C, h) {
  for (let c = C; c >= 0; c -= .005) {
    const A = c * Math.cos(h), B = c * Math.sin(h);
    const [l, m, q] = [L + .3963377774 * A + .2158037573 * B, L - .1055613458 * A - .0638541728 * B, L - .0894841775 * A - 1.291485548 * B].map(x => x ** 3);
    const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * q, -.0041960863 * l - .7034186147 * m + 1.707614701 * q];
    if (rgb.every(v => v >= -.0005 && v <= 1.0005)) return '#' + rgb.map(v => toByte(Math.min(1, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
  }
  return null;
}
function setAccent(segs) {
  const root = document.documentElement.style, lead = segs.find(x => x.id !== 'rest');
  const [, c, h] = lead ? oklch(homeColor(lead.color)) : [0, 0, 0];
  if (c < .035) { root.removeProperty('--accent-day'); root.removeProperty('--accent-night'); return; }
  root.setProperty('--accent-day', fromOklch(.5, Math.min(Math.max(c, .09), .15), h));
  root.setProperty('--accent-night', fromOklch(.8, Math.min(Math.max(c, .08), .12), h));
}

function ringGradient(segs, total, focus = null) {
  if (!total) return '';
  if (segs.length === 1) {
    const color = homeColor(segs[0].color);
    return `conic-gradient(${color}, color-mix(in srgb, ${color} 62%, white), ${color})`;
  }

  // У узких секторов уменьшаем зазор, чтобы даже мелкие траты оставались видны.
  const stops = [];
  let offset = 0;
  for (const seg of segs) {
    const angle = 360 * seg.value / total;
    const gap = Math.min(1.15, angle / 5);
    // Выбранный сектор остаётся ярким, остальные уходят в цвет дорожки, без светлого конца.
    const dim = focus && seg.id !== focus, color = dim ? `color-mix(in srgb, ${homeColor(seg.color)} 22%, var(--track))` : homeColor(seg.color);
    const start = offset + gap, end = offset + angle - gap;
    stops.push(`transparent ${start}deg`, `${color} ${start}deg`,
      `${dim ? color : `color-mix(in srgb, ${color} 68%, white)`} ${end}deg`, `transparent ${end}deg`);
    offset += angle;
  }
  return `conic-gradient(${stops.join(', ')})`;
}

// Значки расходятся от своих секторов. Оставляем промежуток даже у узких долей.
function expenseFlights(segs, total, flat, focus = null) {
  if (!total) return '';
  const cands = [];
  let offset = 0;
  for (const seg of segs) {
    const sweep = 360 * seg.value / total, on = !!focus && seg.id === focus;
    const count = on ? Math.min(8, Math.max(3, Math.round(sweep / 22))) : Math.max(1, Math.round(sweep / 45));
    for (let i = 0; i < count; i++) cands.push({ seg, on, share: seg.value / total, angle: offset + sweep * (i + .5) / count });
    offset += sweep;
  }
  // Место вокруг кольца сначала получают выбранная категория и крупные доли.
  const apart = (x, y) => { const d = Math.abs(x - y) % 360; return Math.min(d, 360 - d); };
  const kept = [];
  for (const c of cands.slice().sort((x, y) => y.on - x.on || y.share - x.share))
    if (kept.every(k => apart(k.angle, c.angle) >= (k.on && c.on ? 18 : 24))) kept.push(c);
  kept.sort((x, y) => x.angle - y.angle);
  const icons = kept.map(({ seg, on, share, angle }, n) => {
    // По бокам больше места для полёта, сверху и снизу находятся кнопки.
    const rad = angle * Math.PI / 180;
    const reach = 51 + 6 * Math.sin(rad) ** 2 + 5 * Math.sin(2 * rad) ** 2;
    // Место на линии от 0 до 1: кольцо раскрывается из нижней точки.
    const place = ((angle + 180) % 360) / 360;
    // Размер растёт с долей категории; мелкие доли вылетают реже.
    const size = (.8 + .45 * Math.sqrt(share)).toFixed(2), rare = !on && share < .08;
    const cycle = (6 + (n * 2) % 5) * (rare ? 1.8 : 1);
    const style = `--angle:${angle.toFixed(2)}deg;--reach:${reach.toFixed(2)}cqw;--along:${place.toFixed(4)};--tone:${homeColor(seg.color)};--size:${size};
      --drift:${n % 2 ? -1 : 1};--cycle:${cycle.toFixed(1)}s;--delay:-${(n * 2.7 + 1.8).toFixed(1)}s`;
    const cls = [focus && !on ? 'dim' : '', rare ? 'rare' : ''].filter(Boolean).join(' ');
    return `<span${cls ? ` class="${cls}"` : ''} data-s="${place.toFixed(4)}" style="${style}">${ico(seg.icon, 17, 1.9)}</span>`;
  });
  return `<div class="flights${flat ? ' along-line' : ''}" aria-hidden="true">${icons.join('')}</div>`;
}

function amountLabel(value, signed = false) {
  const text = money(value, signed);
  return `<b style="--length:${text.length}">${esc(text)}</b>`;
}

// Развёрнутая полоса категорий. На остальных вкладках видна целиком, на главной
// от неё берётся только широкий ореол: сами кольцо и линию рисует drawRing.
function unfoldChart(segs, total, flat) {
  let offset = 0;
  const colors = segs.map(seg => {
    const percent = 100 * seg.value / total;
    const gap = segs.length > 1 ? Math.min(.32, percent / 5) : 0;
    const length = percent - 2 * gap;
    const shift = 50 - offset - gap;
    offset += percent;
    return `<use href="#arc" stroke="${homeColor(seg.color)}" stroke-dasharray="${length} ${100 - length}" stroke-dashoffset="${shift}"/>`;
  }).join('');
  return `<svg class="unfold" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <defs>
      <path id="arc" pathLength="100" d="M3 34 H97"/>
      <filter id="lineGlow" filterUnits="userSpaceOnUse" x="-45" y="-100" width="190" height="260" color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="8 20"/>
      </filter>
      <linearGradient id="idleArc" gradientUnits="userSpaceOnUse" x1="3" x2="97">
        ${IDLE_LINE.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}
      </linearGradient>
      <g id="arcColors">${colors || '<use href="#arc" stroke="url(#idleArc)"/>'}</g>
    </defs>
    <use class="aura" href="#arcColors"/>
    ${flat ? '<use class="shine" href="#arcColors"/><use href="#arcColors"/>' : ''}
  </svg>`;
}

function easeBetween(value, start, end) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
const mix = (a, b, k) => a + (b - a) * k;

// ---------- кольцо, которое становится горизонтом
// Камера летит к верху кольца: круг растёт целиком и нигде не рвётся, низ гаснет, не доходя
// до плиток, бока уходят за края экрана, а верхняя дуга выпрямляется в линию. На гребне
// в это время разгорается свет. Всё целиком рисует canvas, поэтому слои не подменяют друг друга.
// В покое на экране обычное кольцо из CSS, оно совпадает с первым кадром canvas.
const IDLE_RING = [[0, '#9184FF'], [.18, '#769FFF'], [.33, '#51D5ED'], [.51, '#55DFBC'], [.72, '#63BCFF'], [.91, '#8472FA'], [1, '#9184FF']];
const IDLE_LINE = [[0, '#55DFBC'], [.28, '#63BCFF'], [.52, '#9184FF'], [.78, '#51D5ED'], [1, '#55DFBC']];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const blendRgb = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
const cssRgb = c => `rgb(${c.map(Math.round).join()})`;
function stopColor(stops, at) {
  const i = Math.max(1, stops.findIndex(([x]) => x >= at));
  const [x0, a] = stops[i - 1], [x1, b] = stops[i];
  return blendRgb(rgb(a), rgb(b), (at - x0) / (x1 - x0));
}

// Куски вдоль фигуры: доля длины от левого конца линии и цвета концов куска
// в кольце и в линии. Начало отсчёта внизу кольца.
function ringPieces(segs, total, focus, track) {
  const pieces = [];
  const add = (from, to, ringColor, lineColor) => {
    const n = Math.max(1, Math.ceil((to - from) * 12 - 1e-6));
    for (let i = 0; i < n; i++) {
      const [a, b] = [i, i + 1].map(j => mix(from, to, j / n));
      pieces.push({ from: a, to: b, ring: [ringColor(a), ringColor(b)], line: [lineColor(a), lineColor(b)] });
    }
  };
  if (!total) {
    add(0, 1, s => stopColor(IDLE_RING, (s + 7 / 12) % 1), s => stopColor(IDLE_LINE, s));
    return pieces;
  }
  let offset = 0;
  for (const seg of segs) {
    const part = seg.value / total, gap = segs.length > 1 ? Math.min(1.15 / 360, part / 5) : 0;
    const color = rgb(homeColor(seg.color)), dim = focus && seg.id !== focus;
    const base = dim ? blendRgb(track, color, .22) : color, start = offset + gap, end = offset + part - gap;
    const light = at => (dim ? 0 : segs.length === 1 ? .38 * (1 - Math.abs(2 * at - 1)) : .32 * (at - start) / (end - start));
    // Сектор, который проходит через низ кольца, на линии занимает оба её конца.
    for (const [a, b, turn] of [[Math.max(start, .5), end, -.5], [start, Math.min(end, .5), .5]])
      if (b - a > 1e-6) add(a + turn, b + turn, s => blendRgb(base, [255, 255, 255], light(s - turn)), () => color);
    offset += part;
  }
  return pieces.sort((x, y) => x.from - y.from);
}

// Поперечный профиль свечения в виде вложенных полос. Каждая следующая уже предыдущей,
// вместе они дают тот же плавный край, что маска и размытие кольца в CSS.
function glowBands(profile, from, to, count) {
  const step = .5, xs = [], ys = [];
  for (let d = from; d <= to; d += step) { xs.push(d); ys.push(profile(d)); }
  const max = Math.max(...ys);
  return Array.from({ length: count }, (_, i) => {
    const level = max * ((i + .5) / count) ** 1.6; // бледный край делим чаще, иначе видны кольца
    const a = ys.findIndex(y => y >= level), b = ys.length - 1 - [...ys].reverse().findIndex(y => y >= level);
    return { mid: (xs[a] + xs[b]) / 2, width: Math.max(step, xs[b] - xs[a]), alpha: max * ((i + 1) / count) ** 1.6 };
  });
}
// Тот же край одним градиентом поперёк дуги: гладко и дёшево, пока дуга остаётся окружностью.
function glowStops(profile, from, to, count = 40) {
  return { from, to, alphas: Array.from({ length: count + 1 }, (_, i) => profile(mix(from, to, i / count))) };
}
const RING_BAND = [[0, 0], [.76, 0], [.766, 1], [.79, 1], [.82, .933], [.86, .6], [.9, .267], [.95, .067], [.99, 0], [9, 0]];
const RING_RADIUS = .778; // середина яркой кромки в долях радиуса круга
function ringProfiles(size, bloom) {
  const half = size / 2;
  const band = d => {
    const r = RING_RADIUS + d / half, i = RING_BAND.findIndex(([x]) => x > r);
    if (i < 1) return 0;
    const [x0, a] = RING_BAND[i - 1], [x1, b] = RING_BAND[i];
    return mix(a, b, (r - x0) / (x1 - x0));
  };
  const line = d => Number(Math.abs(d) <= .0075 * size);
  const blur = (fn, sigma) => d => {
    let s = 0, w = 0;
    for (let x = -3; x <= 3; x += .1) { const g = Math.exp(-x * x / 2); s += g * fn(d + x * sigma); w += g; }
    return s / w;
  };
  const halo = blur(band, 7), shine = blur(line, .03 * size);
  return {
    halo: glowStops(d => bloom * halo(d), -26, .21 * half + 24),
    shine: glowBands(d => .65 * shine(d), -.1 * size, .1 * size, 9),
    tail: glowStops(band, -.02 * half, .22 * half, 60),
  };
}

// Дуга с вершиной наверху. Место на ней задаёт s: доля от левого конца линии, в кольце это
// нижняя точка по часовой стрелке. Радиус растёт до бесконечности, длина сжимается до линии.
const RING_GROWTH = 2.2;
const ringRise = p => easeBetween(p, 0, .8);
function foldShape(chart, p) {
  const { size, radius, lineY, span } = chart, x0 = size / 2, top = mix(x0 - radius, lineY, ringRise(p));
  const rho = Math.min(1e7, radius * (1 - p) ** -RING_GROWTH), full = Math.PI * rho;
  const half = p >= 1 ? span : span * (full / span) ** (1 - easeBetween(p, .08, .8)), turn = half / rho;
  const polar = (a, q) => [x0 + q * Math.sin(a), top + rho - q * Math.cos(a)];
  const angle = s => (2 * s - 1) * turn, point = (s, d = 0) => polar(angle(s), rho + d);
  const trace = (c, from, to, d = 0) => {
    const a = angle(from), b = angle(to), q = rho + d;
    if (turn > .3) { c.arc(x0, top + rho, q, a - Math.PI / 2, b - Math.PI / 2); if (to - from === 1 && turn > 3.1415) c.closePath(); return; }
    c.moveTo(...polar(a, q)); c.quadraticCurveTo(...polar((a + b) / 2, q / Math.cos((b - a) / 2)), ...polar(b, q));
  };
  return { top, rho, half, turn, point, trace };
}

// Два холста: чёткая полоса и под ней её свечение. Свечению хватает четверти точек.
const RING_PAD = 26;
const ringLayers = [.5, 1].map(detail => {
  const el = document.createElement('canvas');
  el.className = 'ring-canvas';
  return { el, detail, c: el.getContext('2d') };
});
function sizeRing(chart) {
  const top = Math.min(0, chart.lineY - RING_PAD - 4), side = Math.max(0, chart.span - chart.size / 2) + (mobileHome.matches ? RING_PAD : .1 * chart.size);
  const width = chart.size + 2 * side, height = chart.size + RING_PAD - top;
  chart.side = side; chart.wings = mobileHome.matches ? 0 : .3 * chart.size;
  chart.sky = top; chart.bottom = chart.size + RING_PAD + 4;
  for (const layer of ringLayers) {
    const ratio = Math.min(devicePixelRatio || 1, 2.5) * layer.detail, w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (layer.el.width !== w || layer.el.height !== h) { layer.el.width = w; layer.el.height = h; }
    layer.el.style.cssText = `left:${-side}px;top:${top}px;width:${width}px;height:${height}px`;
    layer.place = [ratio, 0, 0, ratio, side * ratio, -top * ratio];
  }
}

// Блик вдоль дуги: где середина (от -1 до 1 по линии), какой ширины и какой силы.
function crest(chart, p) {
  const power = easeBetween(p, .06, .3) * (1 - easeBetween(p, .42, .9));
  return power > .01 ? [[0, mix(.16, 1.3, easeBetween(p, .1, 1)), power]] : [];
}
function drawRing(chart, p, shape, lights = crest(chart, p)) {
  const { size, glow, side, radius, span } = chart, half = size / 2, { top, rho, turn, point, trace } = shape;
  const thin = easeBetween(p, 0, .46), calm = 1 - easeBetween(p, 0, .3), box = [-side, size + 2 * side];
  const [soft, sharp] = ringLayers.map(x => x.c), closed = turn > 3.1415;
  const stroke = (c, from, to, d, width) => { c.lineWidth = width; c.beginPath(); trace(c, from, to, d); c.stroke(); };
  const bands = (c, list, power, scale) => {
    if (power < .004 || scale < .02) return;
    let below = 0;
    for (const { mid, width, alpha } of list) {
      const level = alpha * power;
      c.globalAlpha = (level - below) / (1 - below); below = level;
      stroke(c, 0, 1, mid * scale, width * scale);
    }
    c.globalAlpha = 1;
  };
  const arc = (c, { from, to, alphas }, power, scale) => {
    if (power < .004 || scale < .02) return;
    const paint = c.createRadialGradient(half, top + rho, rho + from * scale, half, top + rho, rho + to * scale);
    alphas.forEach((a, i) => paint.addColorStop(i / (alphas.length - 1), `rgba(255,255,255,${(a * power).toFixed(4)})`));
    c.strokeStyle = paint; stroke(c, 0, 1, (from + to) / 2 * scale, (to - from) * scale); c.strokeStyle = '#fff';
  };
  for (const { el, c, place } of ringLayers) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, el.width, el.height);
    c.setTransform(...place); c.strokeStyle = c.fillStyle = '#fff'; c.lineJoin = 'round'; c.lineCap = 'butt';
  }
  // Цвет ложится поверх уже нарисованной формы. Куски чуть заходят друг под друга, без швов.
  // У свечения над горизонтом соседние цвета перетекают один в другой (melt).
  const lap = .003 * Math.min(1, Math.PI * radius / shape.half);
  const tones = chart.pieces.map(({ ring, line }) => [0, 1].map(k => blendRgb(ring[k], line[k], thin)));
  const colour = (c, d, width, melt = 0) => {
    c.globalCompositeOperation = 'source-atop';
    chart.pieces.forEach(({ from, to, low, high }, i, all) => {
      const paint = c.createLinearGradient(...point(from), ...point(to)), [a, b] = tones[i], n = all.length;
      paint.addColorStop(0, cssRgb(blendRgb(a, tones[(i + n - 1) % n][1], melt / 2)));
      if (melt) paint.addColorStop(.5, cssRgb(blendRgb(a, b, .5)));
      paint.addColorStop(1, cssRgb(blendRgb(b, tones[(i + 1) % n][0], melt / 2)));
      c.strokeStyle = paint;
      stroke(c, low - (i || closed ? lap : .2), high + (i < all.length - 1 || closed ? lap : .2), d, width);
    });
  };
  const light = (c, scale, power) => {
    c.globalCompositeOperation = 'source-atop';
    for (const [at, wide, level] of lights) {
      const x = half + at * span, w = 2 * wide * span * scale, paint = c.createLinearGradient(x - w, 0, x + w, 0);
      for (let k = 0; k <= 8; k++) paint.addColorStop(k / 8, `rgba(255,255,255,${(power * level * chart.glint * Math.exp(-((k / 2 - 2) ** 2))).toFixed(3)})`);
      c.fillStyle = paint; c.fillRect(x - w, top - 34, 2 * w, 68 + (turn > .6 ? .5 * size : w * w / (2 * rho)));
    }
  };

  if (!closed && turn < 1) soft.lineCap = 'round';
  arc(soft, glow.halo, 1 - easeBetween(p, .3, .78), mix(1, .5, thin));
  const air = easeBetween(p, .12, .4) * (1 - easeBetween(p, .6, 1)); // у горизонта светится и воздух
  bands(soft, glow.shine, easeBetween(p, .08, .5), 1 + .9 * air);
  soft.lineCap = 'butt';
  colour(soft, 0, .6 * size, easeBetween(p, .08, .35));
  light(soft, 1.2, .5);

  // Мягкая полоса кольца не гаснет, а постепенно сужается до толщины линии.
  arc(sharp, glow.tail, 1, 1 - thin);
  stroke(sharp, 0, 1, 0, .015 * size);
  colour(sharp, .1 * half * (1 - thin), (.3 * (1 - thin) + .06) * half);
  light(sharp, 1, 1);
  sharp.globalCompositeOperation = 'destination-out'; sharp.strokeStyle = '#000';
  const cut = 2 * Math.min(shape.half, Math.PI * radius);
  for (const { mid, part } of chart.gaps) {
    sharp.lineWidth = part * cut;
    sharp.beginPath(); sharp.moveTo(...point(mid, -.05 * half)); sharp.lineTo(...point(mid, mix(.25, .03, thin) * half)); sharp.stroke();
  }

  // Светлая кромка внутри кольца и два медленных блика, как в CSS.
  if (calm > 0) {
    sharp.globalCompositeOperation = 'source-atop';
    sharp.strokeStyle = '#fff'; sharp.globalAlpha = .13 * calm;
    for (const edge of [.773, .781, .789, .797]) stroke(sharp, 0, 1, ((edge + .76) / 2 - RING_RADIUS) * half, (edge - .76) * half);
    const spin = performance.now() / 18000;
    sharp.globalAlpha = calm;
    for (const [from, peak, to, power] of [[-65, -43, -17, .52], [94, 128, 146, .38]]) {
      const [a, z] = [from, to].map(g => (g / 360 + .5 + spin) % 1).map((g, i, all) => (i && g < all[0] ? g + 1 : g)), paint = sharp.createLinearGradient(...point(a), ...point(z));
      paint.addColorStop(0, '#fff0'); paint.addColorStop((peak - from) / (to - from), `rgba(255,255,255,${power})`); paint.addColorStop(1, '#fff0');
      sharp.strokeStyle = paint; stroke(sharp, a, z, .08 * half, .24 * half);
    }
    sharp.globalAlpha = 1;
  }

  // Низ круга гаснет раньше, чем дойдёт до плиток.
  const floor = chart.floor - p * chart.travel, dusk = easeBetween(p, 0, .07);
  if (dusk > 0 && p < 1) {
    const depth = Math.min(floor, top + mix(2.4, 1.6, easeBetween(p, .05, .2)) * radius), start = Math.max(top + 4, depth - mix(.9, 1.15, easeBetween(p, .05, .2)) * radius);
    for (const c of [soft, sharp]) {
      c.globalCompositeOperation = 'destination-out';
      const paint = c.createLinearGradient(0, start, 0, depth);
      for (let k = 0; k <= 4; k++) paint.addColorStop(k / 4, `rgba(0,0,0,${dusk * easeBetween(k / 4, 0, 1)})`);
      c.fillStyle = paint; c.fillRect(box[0], start, box[1], chart.bottom - start);
    }
  }
  soft.globalCompositeOperation = 'destination-over';
  // Под горизонтом темно до самых плиток: тело круга закрывает рассеянный свет, пока растёт.
  const body = .86 * easeBetween(p, 0, .16) * (1 - easeBetween(p, .42, .85));
  if (body > .004) {
    const paint = soft.createLinearGradient(0, Math.min(top + .8 * radius, floor - 70), 0, floor);
    paint.addColorStop(0, chart.paper); paint.addColorStop(1, `${chart.paper}00`);
    soft.globalAlpha = body; soft.fillStyle = paint; soft.beginPath(); trace(soft, 0, 1);
    if (turn < 1.5) { soft.lineTo(point(1)[0], floor); soft.lineTo(point(0)[0], floor); } // под дугой до низа, а не до хорды
    soft.fill(); soft.globalAlpha = 1;
  }
  // На широком экране бока тают, чтобы дуга не шла по списку.
  if (chart.wings) for (const c of [soft, sharp]) for (const [x, w] of [[-side, chart.wings], [size + side, -chart.wings]]) {
    const edge = c.createLinearGradient(x, 0, x + w, 0);
    edge.addColorStop(0, '#000'); edge.addColorStop(1, '#0000');
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = easeBetween(p, .02, .12) * (1 - easeBetween(p, .6, .85));
    c.fillStyle = edge; c.fillRect(Math.min(x, x + w), chart.sky, Math.abs(w), chart.bottom - chart.sky);
    c.globalAlpha = 1;
  }
  soft.globalCompositeOperation = 'destination-over';
  // На гребне свет выходит из-за горизонта: снаружи он ярче, внутри его прикрывает тело круга.
  for (const [at, wide, level] of lights) {
    const w = mix(.34, .8, Math.min(1, wide)) * size, h = Math.min(.15 * size, top - chart.sky), glow = soft.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [k, a] of [[0, .5], [.25, .28], [.55, .08], [1, 0]]) glow.addColorStop(k, `rgba(255,255,255,${(a * level * chart.glint).toFixed(3)})`);
    soft.save(); soft.translate(half + at * span, top); soft.scale(w, h);
    soft.fillStyle = glow; soft.fillRect(-1, -1, 2, 2); soft.restore();
  }
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const scroller = $('#app');
const mobileHome = matchMedia('(max-width: 859px)');
let chartMotion = null;
// Анимации кольца идут от общего часа страницы. После перерисовки (запись, смена периода)
// иконки и блики продолжают движение с того же места, а не начинают заново.
const motionClock = () => `--clock:-${(performance.now() / 1000).toFixed(2)}s`;
// После округления браузером scrollTop может не попасть в целый CSS-пиксель.
const snapTolerance = .75;

// Кольцо отзывается на палец сразу, а в линию укладывается мягко.
const foldOpen = p => 1 - (1 - p) ** 1.45;

// Слои, которые движутся вместе с прокруткой, привязаны к ней самим браузером
// (ScrollTimeline): они не отстают от пальца, даже когда страница занята.
// Где этого нет, те же кадры ставит drawFold.
const STEPS = Array.from({ length: 33 }, (_, i) => i / 32);
function follow(chart, el, frame, pseudo) {
  if (!el) return;
  if (!chart.timeline) { chart.manual.push(p => { const f = frame(p); if (pseudo) chart.header.style.setProperty('--pinned', f.opacity); else Object.assign(el.style, f); }); return; }
  chart.links.push(el.animate(STEPS.map(frame), {
    timeline: chart.timeline, fill: 'both', easing: 'linear', pseudoElement: pseudo,
    rangeStart: `${chart.start}px`, rangeEnd: `${chart.start + chart.travel}px`,
  }));
}
function linkFold(chart) {
  chart.links.forEach(a => a.cancel());
  chart.links = []; chart.manual = [];
  const { size, travel, lineY } = chart, rise = size / 2 - chart.radius - lineY;
  follow(chart, chart.dial, p => ({ transform: `translateY(${p * travel - rise * ringRise(p)}px)` }));
  // Рассеянный свет растёт вместе с кругом от той же верхней точки, тёмная середина тоже.
  chart.diffuse.style.transformOrigin = `50% ${size / 2 - chart.radius - chart.diffuse.offsetTop}px`;
  follow(chart, chart.diffuse, p => ({ transform: `scale(${Math.min(chart.wings ? 1.3 : 1.9, (1 - Math.min(p, .9)) ** -RING_GROWTH)})` }));
  follow(chart, chart.ambient, p => ({ opacity: 1 - easeBetween(p, .1, .64) }));
  follow(chart, chart.center, p => ({ transform: `translateY(${p * travel / 2}px) scale(${1 - .22 * foldOpen(p)})` }));
  follow(chart, chart.svg, p => ({ opacity: easeBetween(p, .2, .95), transform: `translateY(${lineY - .34 * size + .16 * size * (1 - foldOpen(p))}px) scaleX(${mix(.86, 1, foldOpen(p)) * chart.span / (.47 * size)})` }));
  follow(chart, chart.header, p => ({ opacity: easeBetween(p, .42, .92) }), '::before');
  // Над диаграммой может быть уведомление об обновлении: до него слой едет вместе со страницей.
  if (chart.timeline && chart.start) chart.links.push(chart.layer.animate([0, chart.start].map(y => ({ transform: `translateY(${chart.gap - y}px)` })),
    { timeline: chart.timeline, fill: 'both', easing: 'linear', rangeStart: '0px', rangeEnd: `${chart.start}px` }));
}

function drawFold() {
  if (!chartMotion) return;
  const chart = chartMotion, top = scroller.scrollTop, offset = top - chart.start;
  const progress = reduced.matches ? Number(offset >= chart.travel / 2)
    : offset <= snapTolerance ? 0 : offset >= chart.travel - snapTolerance ? 1 : offset / chart.travel;
  if (!chart.timeline || !chart.start) chart.layer.style.transform = `translateY(${chart.gap - Math.min(top, chart.start)}px)`;
  // Тёмное тело круга и свет линии лежат позади суммы. Под шапку сумма уходит, только когда листают дальше линии.
  chart.center.style.zIndex = progress > 0 && offset < chart.travel + 8 ? 3 : '';
  if (progress === chart.progress) return;
  const now = performance.now(), landed = progress === 1 && chart.progress > 0;
  if (progress < .7) chart.away = now;
  chart.progress = progress;
  if (landed && !reduced.matches && now - chart.away < 450) sweep(chart);
  chart.manual.forEach(apply => apply(progress));
  const shape = foldShape(chart, progress), drawn = progress > 0;
  if (drawn) drawRing(chart, progress, shape);
  ringLayers.forEach(({ el }) => { el.style.visibility = drawn ? 'visible' : 'hidden'; });
  chart.ring.style.visibility = chart.near.style.visibility = drawn ? 'hidden' : '';

  // Значки едут вместе со своим местом на кольце. Те, что летят от кольца,
  // тают по пути, над линией появляются свои.
  for (const [list, home, place, power] of [
    [chart.rays, chart.rest, shape.point, 1 - easeBetween(progress, .02, .38)],
    [chart.ticks, s => [chart.size / 2 + chart.span * (2 * s - 1), chart.lineY], shape.point, easeBetween(progress, .5, .95)],
  ]) {
    if (!list) continue;
    list.box.style.opacity = power;
    list.box.style.visibility = power > 0 ? '' : 'hidden';
    if (power > 0) for (const { el, s } of list.items) {
      const [x, y] = place(s), [x0, y0] = home(s);
      el.style.translate = `${(x - x0).toFixed(2)}px ${(y - y0).toFixed(2)}px`;
      // Над плитками значки гаснут, чтобы не ложиться на цифры.
      if (list !== chart.rays) continue;
      const low = y + .16 * chart.size * (y0 - chart.size / 2) / chart.radius, floor = chart.floor - progress * chart.travel;
      el.style.setProperty('--clear', (1 - easeBetween(progress, 0, .08) * easeBetween(low, floor - 60, floor - 20)).toFixed(3));
    }
  }
}

// Линия легла: от середины к краям пробегает свет.
const sweepLights = t => {
  const at = 1.25 * (1 - (1 - t) ** 1.6), power = .9 * Math.sin(Math.PI * t) ** .8;
  return power > .01 ? [[-at, .2, power], [at, .2, power]] : [];
};
function sweep(chart) {
  const start = performance.now(), shape = foldShape(chart, 1);
  const step = now => {
    if (chart !== chartMotion || chart.progress !== 1) return;
    const t = Math.min(1, Math.max(0, now - start) / 700);
    drawRing(chart, 1, shape, sweepLights(t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function bindFlights(chart) {
  const [rays, ticks] = ['.flights:not(.along-line)', '.flights.along-line'].map(q => {
    const box = $(q, chart.layer);
    return box && { box, items: [...box.children].map(el => ({ el, s: +el.dataset.s })) };
  });
  Object.assign(chart, { rays, ticks });
}

function measureFold() {
  if (!chartMotion) return;
  const chart = chartMotion, css = getComputedStyle(document.documentElement);
  scroller.style.scrollSnapType = 'none';
  const header = chart.header.offsetHeight;
  const rect = chart.orb.getBoundingClientRect();
  chart.size = chart.orb.offsetWidth;
  chart.layer.style.setProperty('--diameter', `${chart.size}px`);
  chart.layer.style.left = `${rect.left - chart.header.getBoundingClientRect().left}px`;
  chart.gap = chart.area.offsetTop - header;
  chart.start = Math.max(0, chart.gap - parseFloat(getComputedStyle(chart.area).marginTop));
  chart.travel = Math.max(1, Math.round(chart.size - 96));
  // Даже с одним кошельком оставляем ход ровно на сворачивание кольца.
  chart.main.style.minHeight = mobileHome.matches
    ? `${scroller.clientHeight - header + chart.start + chart.travel}px` : '';
  chart.stops.forEach(el => { el.style.height = '0'; el.style.top = '0'; });
  if (!mobileHome.matches) {
    const available = scroller.scrollHeight - scroller.clientHeight - chart.start;
    chart.travel = Math.min(chart.travel, Math.max(1, available));
  }
  // Остановки прокрутки: развёрнутое кольцо и готовая линия. Дальше линии список
  // листается свободно, потому что вторая остановка занимает всё до конца страницы.
  const end = chart.start + chart.travel;
  chart.stops[1].style.height = `${Math.max(0, scroller.scrollHeight - end)}px`;
  chart.stops[1].style.top = `${end}px`;
  scroller.style.scrollSnapType = '';

  chart.radius = RING_RADIUS * chart.size / 2;
  // На телефоне линия идёт почти от края до края экрана.
  chart.span = mobileHome.matches ? scroller.clientWidth / 2 - 12 : .4625 * chart.size;
  chart.layer.style.setProperty('--span', `${2 * chart.span}px`);
  chart.lineY = (chart.ticks ? 24 : 16) - (chart.gap - chart.start);
  chart.rest = foldShape(chart, 0).point;
  chart.glow = ringProfiles(chart.size, parseFloat(css.getPropertyValue('--bloom')) || .5);
  const track = css.getPropertyValue('--track').trim();
  chart.pieces = ringPieces(S.ring.segs, S.ring.exp, S.focus, rgb(/^#[\da-f]{6}$/i.test(track) ? track : '#E9EDF5'));
  // Зазоры между категориями режутся отдельно, поэтому цвет доводим до середины зазора.
  chart.gaps = [];
  chart.pieces.forEach((x, i, all) => {
    const before = i ? all[i - 1].to : all[all.length - 1].to - 1, mid = (before + x.from) / 2;
    x.low = i ? mid : 0; if (i) all[i - 1].high = mid;
    if (x.from - before > 1e-5) chart.gaps.push({ mid, part: x.from - before });
  });
  chart.pieces[chart.pieces.length - 1].high = 1;
  chart.paper = css.getPropertyValue('--paper').trim(); // в палитре он записан как #RRGGBB
  chart.glint = parseFloat(css.getPropertyValue('--glint')) || 0;
  // Плитки под кольцом: до них низ растущего круга должен погаснуть.
  const tiles = $('.mbtns'), below = tiles && tiles.getBoundingClientRect().top - rect.top;
  chart.floor = below > .8 * chart.size ? below : 1.1 * chart.size;
  if (chart.ticks) chart.ticks.box.style.transform = `translateY(${chart.lineY - .34 * chart.size}px)`;
  chart.timeline = !reduced.matches && 'ScrollTimeline' in self ? new ScrollTimeline({ source: scroller, axis: 'block' }) : null;
  sizeRing(chart);
  linkFold(chart);
  chart.progress = null;
  drawFold();
}

const foldObserver = new ResizeObserver(measureFold);
function bindFold() {
  foldObserver.disconnect();
  // Шапка переживает перерисовку, поэтому её прежнюю привязку к прокрутке снимаем.
  if (chartMotion) chartMotion.links.forEach(a => { if (a.effect.target.isConnected) a.cancel(); });
  chartMotion = null;
  const header = $('#pbar');
  header.style.removeProperty('--pinned');
  if (S.tab !== 'home') {
    $('#main').style.minHeight = scroller.style.scrollSnapType = '';
    return;
  }
  const main = $('#main'), layer = $('.fold-layer');
  main.insertAdjacentHTML('beforeend', '<i class="fold-stop"></i>'.repeat(2));
  chartMotion = {
    links: [], manual: [], main, header, layer, stops: [...main.querySelectorAll('.fold-stop')],
    area: $('.chart-area'), orb: $('.orb'), center: $('.orb .center'), svg: $('.unfold', layer),
  };
  bindDial(chartMotion, $('.dial'));
  bindFlights(chartMotion);
  chartMotion.svg.after(...ringLayers.map(x => x.el));
  header.append(layer);
  measureFold();
  foldObserver.observe(scroller);
  foldObserver.observe(header);
  foldObserver.observe(chartMotion.orb);
  foldObserver.observe($('#view'));
}
function bindDial(chart, dial) {
  Object.assign(chart, { dial, ring: $('.ring', dial), ambient: $('.ambient', dial), near: $('.halo:not(.diffuse)', dial), diffuse: $('.halo.diffuse', dial) });
}

// Доводкой до кольца или линии занимается сам браузер (scroll-snap), здесь только рисунок.
scroller.addEventListener('scroll', drawFold, { passive: true });
reduced.addEventListener('change', () => { if (S.tab === 'home') render(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.tab === 'home') measureFold(); });

function foldLayer(segs, exp, flat = false) {
  const flights = flat ? expenseFlights(segs, exp, true) : expenseFlights(segs, exp, false, S.focus) + expenseFlights(segs, exp, true, S.focus);
  return `<div class="fold-layer" style="${motionClock()}">${unfoldChart(segs, exp, flat)}${flights}</div>`;
}

// ---------- нажатие на кольцо: выбранная категория в центре, остальные гаснут
const focusSeg = () => S.ring && S.ring.segs.find(x => x.id === S.focus);
function ringCenter() {
  const f = focusSeg();
  return f ? `<span>${esc(f.name)}, ${share(f.value, S.ring.exp)}%</span>${amountLabel(f.value)}`
    : `<span>Итог ${pphrase(S.period)}</span>${amountLabel(S.ring.net, true)}`;
}
function ringLabel(label) {
  const f = focusSeg();
  return f ? `${f.name}: ${money(f.value)}, ${share(f.value, S.ring.exp)}% расходов` : label;
}
// Угол считается от верха по часовой стрелке, как рисуется кольцо. Узким секторам
// добавляем запас, чтобы в них можно было попасть пальцем.
function segmentAt(angle) {
  const { segs, exp } = S.ring;
  let offset = 0, best = null, bestOut = Infinity;
  for (const x of segs) {
    const sweep = 360 * x.value / exp, mid = offset + sweep / 2;
    const d = Math.min(Math.abs(angle - mid), 360 - Math.abs(angle - mid)), out = d - sweep / 2;
    if (out <= Math.max(0, (14 - sweep) / 2) && out < bestOut) { best = x.id; bestOut = out; }
    offset += sweep;
  }
  return best;
}
function ringTap(e, orb) {
  if (!S.ring || !S.ring.exp || (chartMotion && chartMotion.progress > .02)) return;
  const r = orb.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
  const dist = Math.hypot(dx, dy) / (r.width / 2);
  const id = dist >= .6 && dist <= 1.08 ? segmentAt((Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360) : null;
  if (!id && !S.focus) return;
  focusRing(id && id !== S.focus ? id : null);
}
// Прежнее кольцо гаснет под новым, которое в это время проявляется.
function meltDial(old) {
  if (reduced.matches) return;
  const next = $('.orb .dial');
  next.before(old);
  old.classList.add('leaving'); old.setAttribute('aria-hidden', 'true');
  old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease' }).onfinish = () => old.remove();
  next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease' });
  if (chartMotion.progress > 0) ringLayers.forEach(({ el }) => el.animate([{ opacity: .15 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }));
}
function focusRing(id) {
  S.focus = id;
  const orb = $('.orb'), old = orb && orb.querySelector('.dial:not(.leaving)');
  if (!old) return;
  const { segs, exp, net } = S.ring;
  // Новый слой кольца проявляется поверх старого, свечение меняет цвет плавно.
  const next = old.cloneNode(true);
  next.style.setProperty('--spectrum', ringGradient(segs, exp, id));
  next.setAttribute('aria-label', ringLabel(old.getAttribute('aria-label')));
  next.classList.add('entering');
  old.after(next);
  old.classList.add('leaving');
  next.offsetWidth;
  next.classList.remove('entering');
  setTimeout(() => old.remove(), 450);
  const center = orb.querySelector('.center');
  center.classList.toggle('neg', !id && net < 0);
  center.innerHTML = ringCenter();
  if (!reduced.matches) center.animate([{ opacity: .15 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  const chart = chartMotion;
  if (!chart) return;
  // Прежний слой доигрывает исчезновение на своём месте, прокрутку дальше слушает новый.
  chart.links = chart.links.filter(a => !old.contains(a.effect.target));
  bindDial(chart, next);
  chart.layer.querySelectorAll('.flights').forEach(x => x.remove());
  chart.layer.insertAdjacentHTML('beforeend', expenseFlights(segs, exp, false, id) + expenseFlights(segs, exp, true, id));
  bindFlights(chart);
  measureFold();
}


function donut(segs, exp, net) {
  const label = segs.length
    ? 'Расходы по категориям: ' + segs.map(s => `${s.name} ${share(s.value, exp)}%`).join(', ')
    : 'Расходов за период нет';
  if (!segs.some(x => x.id === S.focus)) S.focus = null;
  S.ring = { segs, exp, net };
  const gradient = ringGradient(segs, exp, S.focus);
  return `<div class="orb" style="${motionClock()}${gradient ? `;--spectrum:${gradient}` : ''}">
    <div class="dial" role="img" data-key="${S.period.kind + S.period.anchor}" aria-label="${esc(ringLabel(label))}">
      <div class="ambient">
        <div class="halo"></div>
        <div class="halo diffuse"></div>
      </div>
      <div class="ring"></div>
    </div>
    ${foldLayer(segs, exp)}
    <div class="center ${!S.focus && net < 0 ? 'neg' : ''}">${ringCenter()}</div>
  </div>`;
}

function tintedIcon({ color, icon }) {
  return `<span class="chip" style="--tone:${homeColor(color)}">${ico(icon, 21, 1.8)}</span>`;
}

function walletRow(a, settings = false) {
  const value = balance(a);
  return `<button type="button" class="item" data-act="${a.id === CS_ID && !settings ? 'cs-tab' : 'wallet'}" data-id="${esc(a.id)}">
    ${tintedIcon(a)}
    <span class="wallet-info">
      <span class="what"><b>${esc(a.name)}</b>${a.inTotal === false ? '<span>Не входит в остаток</span>' : settings ? '<span>Входит в остаток</span>' : ''}</span>
      <span class="sum ${value < 0 ? 'neg' : ''}">${esc(money(value))}</span>
    </span>
    ${ico('chevron-right', 16, 1.8)}
  </button>`;
}

function amountCards(inc, exp, signed = false) {
  const card = (type, label, value, icon) => `<button type="button" class="mbtn ${type === 'income' ? 'inc' : 'exp'}" data-act="add" data-type="${type}">
    <span><i>${ico(icon, 18)}</i>${label}</span>
    ${amountLabel(value, signed)}
  </button>`;
  const debit = signed ? -exp : exp;
  const wide = [inc, debit].some(value => money(value, signed).length > 12);
  return `<div class="mbtns${wide ? ' wide' : ''}">
    ${card('income', 'Доход', inc, 'plus')}
    ${card('expense', 'Расход', debit, 'minus')}
  </div>`;
}

const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
function dayWord(ms) {
  const d = iso(new Date(ms));
  return d === today() ? 'сегодня' : d === addDays(today(), -1) ? 'вчера' : `${D(d).getDate()} ${MONTHS_GEN[D(d).getMonth()]}`;
}
function renderHome({ list, inc, exp } = periodData()) {
  const days = Math.floor((Date.now() - (S.meta.lastBackup || S.meta.since || Date.now())) / 864e5);
  const loud = S.tx.length >= 15 && days > 7, quiet = S.tx.length >= 15 && !loud;
  return `<div id="view">
    ${S.updateReady ? `<div class="note"><span>Есть новая версия приложения.</span><button type="button" data-act="update">Обновить</button></div>` : ''}
    <div class="chart-area">${donut(segments(list), exp, inc - exp)}</div>
    <div class="home-details">
      ${amountCards(inc, exp)}
      <section class="wallets">
        <div class="panel-head">
          <div class="heading"><h2>Кошельки</h2><span>Остаток ${esc(money(totalBalance()))}</span></div>
          <button type="button" class="btn link" data-act="transfer">${ico('arrow-left-right', 16)}Перевод</button>
          <button type="button" class="icon new-wallet" data-act="wallet" data-id="" aria-label="Новый кошелёк" title="Новый кошелёк">${ico('plus', 21)}</button>
        </div>
        ${S.meta.accounts.map(a => walletRow(a)).join('')}
        ${quiet ? `<p class="backup-line">${S.meta.lastBackup ? 'Копия сохранена ' + dayWord(S.meta.lastBackup) : 'Копию ещё не сохраняли'}<button type="button" data-act="backup">Сохранить</button></p>` : ''}
      </section>
    </div>
    ${!S.updateReady && loud ? `<div class="note warn"><span>Записи хранятся только на этом телефоне. ${S.meta.lastBackup ? `Последняя копия ${days} ${plural(days, 'день', 'дня', 'дней')} назад.` : 'Копию ещё не сохраняли.'}</span><button type="button" data-act="backup">Сохранить копию</button></div>` : ''}
  </div>`;
}

function opRow(t) {
  const multi = S.meta.accounts.length > 1;
  if (t.type === 'transfer') return `<button type="button" class="item" data-act="edit" data-id="${esc(t.id)}"><span class="chip neutral">${ico('arrow-left-right')}</span><span class="what"><b>${esc(t.note || 'Перевод')}</b><span>${esc(acc(t.acc).name)} → ${esc(acc(t.to).name)}</span></span><span class="sum">${money(t.amount)}</span></button>`;
  if (t.type === 'adjust') return `<button type="button" class="item" data-act="edit" data-id="${esc(t.id)}"><span class="chip neutral">${ico('pencil')}</span><span class="what"><b>Изменение остатка</b><span>${esc(acc(t.acc).name)}</span></span><span class="sum">${money(t.amount * (t.sign < 0 ? -1 : 1), true)}</span></button>`;
  const c = cat(t.cat), sub = [t.note ? c.name : '', multi ? acc(t.acc).name : ''].filter(Boolean).join(', ');
  return `<button type="button" class="item" data-act="edit" data-id="${esc(t.id)}">${tintedIcon(c)}<span class="what"><b>${esc(t.note || c.name)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span><span class="sum ${t.type === 'income' ? 'pos' : ''}">${money(t.type === 'income' ? t.amount : -t.amount, true)}</span></button>`;
}
function timeline(list, type = 'expense') {
  list.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  const days = new Map();
  for (const t of list) {
    if (!days.has(t.date)) days.set(t.date, []);
    days.get(t.date).push(t);
  }
  return `<div class="timeline">${[...days].map(([date, ops]) => {
    const total = sum(ops, type);
    return `<section class="day">
      <div class="day-head"><h2>${dayLabel(date)}</h2><span>${total ? money(type === 'income' ? total : -total, true) : ''}</span></div>
      ${ops.map(opRow).join('')}
    </section>`;
  }).join('')}</div>`;
}

function renderOps({ list, inc, exp }) {
  if (!list.length) return `<div id="view" class="empty">
    <div class="empty-icon">${ico('receipt', 30, 1.6)}</div>
    <b>Записей ${pphrase(S.period)} нет</b>Нажмите «Добавить», чтобы записать трату или доход.
  </div>`;
  return `<div id="view" class="page ledger">
    <dl class="ledger-totals">
      <div><dt>Доходы</dt><dd class="pos">${money(inc, true)}</dd></div>
      <div><dt>Расходы</dt><dd>${money(-exp)}</dd></div>
    </dl>
    ${timeline(list)}
  </div>`;
}

// ---------- аналитика
// Столбики: число рисуется одним цветом серии, массив [[сумма, цвет], ...] складывается
// снизу вверх в порядке кольца, с тем же зазором между частями, что и между секторами.
function bars(groups, labels, keys) {
  const W = 320, H = 130, top = 6, base = H - 18, n = groups.length, cw = W / n, series = groups[0].length;
  const total = v => (Array.isArray(v) ? v.reduce((s, [x]) => s + x, 0) : v);
  const max = Math.max(1, ...groups.flat().map(total)), bw = Math.max(2, Math.min(16, cw * (series > 1 ? 0.3 : 0.62)));
  const h = v => (v / max) * (base - top);
  const rects = groups.map((g, i) => g.map((v, j) => {
    const x = (i * cw + cw / 2 + (series > 1 ? (j ? 1 : -bw - 1) : -bw / 2)).toFixed(1);
    const parts = (Array.isArray(v) ? v : [[v, keys[j]]]).filter(([q]) => q > 0);
    let y = base;
    return parts.map(([q, color], k) => {
      const last = k === parts.length - 1, hh = Math.max(last && k === 0 ? 2 : .8, h(q)), gap = last ? 0 : Math.min(1.2, hh / 3);
      y -= hh;
      return `<rect x="${x}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(hh - gap).toFixed(1)}" rx="${Math.min(last ? 4 : 1.5, bw / 2, (hh - gap) / 2).toFixed(1)}" style="fill:${color}"/>`;
    }).join('');
  }).join('')).join('');
  const every = n > 12 || String(labels[0]).length > 3 ? Math.ceil(n / 7) : 1;
  const text = labels.map((label, i) => {
    if (i !== n - 1 && (i % every || n - 1 - i < every / 2)) return '';
    const x = Math.min(W - 10, Math.max(10, (i + .5) * cw));
    return `<text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle">${label}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <path d="M0 ${top}H${W} M0 ${(top + base) / 2}H${W}" stroke="var(--line)" stroke-dasharray="3 5"/>
    <path d="M0 ${base}H${W}" stroke="var(--line)"/>${rects}${text}
  </svg>`;
}
// Расходы списка, разложенные по категориям кольца: [[сумма, цвет], ...].
function stack(list, segs) {
  const ids = new Set(segs.map(x => x.id)), by = new Map();
  for (const t of list) if (t.type === 'expense') { const k = ids.has(t.cat) ? t.cat : 'rest'; by.set(k, (by.get(k) || 0) + t.amount); }
  return segs.map(x => [by.get(x.id) || 0, homeColor(x.color)]);
}
function renderStats({ list, inc, exp }) {
  const p = S.period, r = range(p), net = inc - exp;
  const totals = `<section class="overview">
    <div class="result ${net < 0 ? 'neg' : ''}"><span>Итог ${pphrase(p)}</span>${amountLabel(net, true)}</div>
    ${amountCards(inc, exp, true)}
  </section>`;
  const IE = ['var(--mint)', 'var(--blue)'];
  let dyn = '';
  if (p.kind === 'week' || p.kind === 'month') {
    const n = daysBetween(r[0], r[1]) + 1, days = Array.from({ length: n }, () => []), segs = segments(list);
    list.forEach(t => days[daysBetween(r[0], t.date)].push(t));
    const vals = days.map(l => [stack(l, segs)]);
    const passed = isNow(p) ? daysBetween(r[0], today()) + 1 : n, avg = exp / passed;
    const labels = vals.map((_, i) => (p.kind === 'week' ? WD[D(addDays(r[0], i)).getDay()] : String(i + 1)));
    dyn = exp ? `<section class="panel"><h2>Расходы по дням</h2><p class="muted">В среднем ${money(Math.round(avg / 100) * 100)} в день.</p>${bars(vals, labels, [])}</section>` : '';
  } else {
    const rows = p.kind === 'year'
      ? Array.from({ length: 12 }, (_, i) => { const m = p.anchor.slice(0, 4) + '-' + pad(i + 1); return { key: m, name: cap1(MONTHS[i]), short: MONTHS_SHORT[i], l: list.filter(t => t.date.startsWith(m)) }; })
      : (() => { const y0 = +firstDate().slice(0, 4), y1 = +today().slice(0, 4); return Array.from({ length: y1 - y0 + 1 }, (_, i) => { const y = String(y0 + i); return { key: y, name: y, short: y, l: S.tx.filter(t => t.date.startsWith(y)) }; }); })();
    const data = rows.map(x => ({ ...x, inc: sum(x.l, 'income'), exp: sum(x.l, 'expense') }));
    const shown = data.filter(x => x.inc || x.exp).reverse();
    const segs = segments(list), mix = segs.length ? `conic-gradient(${segs.map((x, i) => `${homeColor(x.color)} 0 ${((i + 1) / segs.length * 360).toFixed(0)}deg`).join(', ')})` : 'var(--track)';
    dyn = `<section class="panel"><h2>${p.kind === 'year' ? 'По месяцам' : 'По годам'}</h2>${bars(data.map(x => [x.inc, stack(x.l, segs)]), data.map(x => x.short), IE)}
      <div class="keys"><span><span class="dot" style="background:var(--mint)"></span>доходы</span><span><span class="dot" style="background:${mix}"></span>расходы по категориям</span></div>
      <div style="margin-top:8px">${shown.map(x => `<button type="button" class="item" data-act="drill" data-v="${x.key}"><span class="what"><b>${x.name}</b><span>доходы ${money(x.inc)}</span><span>расходы ${money(x.exp)}</span></span><span class="sum ${x.inc - x.exp > 0 ? 'pos' : x.inc - x.exp < 0 ? 'neg' : ''}">${money(x.inc - x.exp, true)}</span>${ico('chevron-right', 18)}</button>`).join('') || '<p class="muted">Записей нет.</p>'}</div></section>`;
  }
  const t = S.anType, total = t === 'expense' ? exp : inc, rows = byCat(list, t), pr0 = prevRange(p), prev = new Map(byCat(inR(S.tx, pr0), t));
  const pr = prev.size ? pr0 : null; // в прошлом периоде записей нет: сравнивать не с чем
  const delta = (id, v) => { if (!pr) return ''; const q = prev.get(id) || 0; if (!q) return 'раньше не было'; const d = v - q; return Math.abs(d) < v * 0.01 ? 'без изменений' : `${money(d, true)} к ${prevName(p)}`; };
  const seg = `<div class="seg" role="group" aria-label="Что показать"><button type="button" data-act="antype" data-v="expense" aria-pressed="${t === 'expense'}">Расходы</button><button type="button" data-act="antype" data-v="income" aria-pressed="${t === 'income'}">Доходы</button></div>`;
  const cmp = pr && isNow(p) && rows.length ? `<p class="muted comparison">Сравнение за тот же период · ${pr[0] === pr[1] ? D(pr[0]).getDate() + ' ' + MONTHS_GEN[D(pr[0]).getMonth()] : `${D(pr[0]).getDate()} ${MONTHS_GEN[D(pr[0]).getMonth()]} – ${D(pr[1]).getDate()} ${MONTHS_GEN[D(pr[1]).getMonth()]}`}.</p>` : '';
  const catRows = rows.length ? rows.map(([id, v]) => {
    const c = cat(id), change = delta(id, v);
    return `<button type="button" class="item" data-act="category-ops" data-id="${esc(id)}" aria-haspopup="dialog">
      ${tintedIcon(c)}
      <span class="what"><b>${esc(c.name)}</b><span>${share(v, total)}%${change ? ' · ' + change : ''}</span>
        <span class="bar"><i style="width:${total ? (v / total * 100).toFixed(2) : 0}%;background:${homeColor(c.color)}"></i></span>
      </span>
      <span class="sum">${money(v)}${ico('chevron-right', 16, 1.8)}</span>
    </button>`;
  }).join('')
    : `<p class="muted">${t === 'expense' ? 'Расходов' : 'Доходов'} ${pphrase(p)} нет.</p>`;
  return `<div id="view" class="page analysis">
    <div class="insights">${totals}${dyn}</div>
    <section class="breakdown"><h2>По категориям</h2>${seg}${cmp}${catRows}</section>
  </div>`;
}

function renderSettings() {
  const used = new Map(); S.tx.forEach(t => used.set(t.cat, (used.get(t.cat) || 0) + 1));
  const create = (act, label, type = '') => `<button type="button" class="icon create" data-act="${act}" data-id="" data-type="${type}" aria-label="${label}" title="${label}">${ico('plus', 21)}</button>`;
  const catRow = c => `<button type="button" class="item" data-act="category" data-id="${esc(c.id)}">
      ${tintedIcon(c)}
      <span class="what"><b>${esc(c.name)}</b><span>${used.get(c.id) ? used.get(c.id) + ' зап.' : 'Пока без записей'}</span></span>
      ${ico('chevron-right', 16, 1.8)}
    </button>`;
  // Скрытые категории не мешают в общем списке: они собраны внизу и раскрываются по нажатию.
  const categoryGroup = (type, title, label) => {
    const all = S.meta.categories.filter(c => c.type === type), hidden = all.filter(c => c.hidden);
    return `<section>
    <div class="panel-head"><h2>${title}</h2>${create('category', label, type)}</div>
    ${all.filter(c => !c.hidden).map(catRow).join('')}
    ${hidden.length ? `<details class="hidden-cats"><summary>Скрытые: ${hidden.length}</summary>${hidden.map(catRow).join('')}</details>` : ''}
  </section>`;
  };
  const last = S.meta.lastBackup ? new Date(S.meta.lastBackup) : null;
  const canShare = !!(navigator.canShare && self.File && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] }));
  return `<div class="preferences">
  <h1 class="title">Настройки</h1>
  <div class="page settings">
    <div class="account-options">
      <section class="wallets">
        <div class="panel-head"><h2>Кошельки</h2>${create('wallet', 'Новый кошелёк')}</div>
        ${S.meta.accounts.map(a => walletRow(a, true)).join('')}
      </section>
      <section><h2>Валюта</h2><div class="seg" role="group" aria-label="Валюта">${CURRENCIES.map(c => `<button type="button" data-act="currency" data-v="${c}" aria-pressed="${S.meta.currency === c}">${c}</button>`).join('')}</div></section>
    </div>
    <div class="category-options">
      ${categoryGroup('expense', 'Категории расходов', 'Новая категория расходов')}
      ${categoryGroup('income', 'Категории доходов', 'Новая категория доходов')}
    </div>
    <div class="storage">
      <section class="panel"><h2>Резервная копия</h2>
        <p class="muted">Записи хранятся только на этом устройстве. Сохраните копию, чтобы восстановить их на другом телефоне или компьютере.</p>
        <p class="muted" style="margin-top:8px">${last ? `Последняя копия от ${last.getDate()} ${MONTHS_GEN[last.getMonth()]} ${last.getFullYear()}.` : 'Копию ещё не сохраняли.'} ${S.persisted ? '' : 'Браузер может очистить память при её нехватке, поэтому копия особенно важна.'}</p>
        <div class="stack">${canShare ? `<button type="button" class="btn primary" data-act="share">Отправить копию</button><button type="button" class="btn" data-act="backup">Сохранить копию в файл</button>` : `<button type="button" class="btn primary" data-act="backup">Сохранить копию в файл</button>`}
        <button type="button" class="btn" data-act="restore">Восстановить из копии</button><button type="button" class="btn" data-act="csv">Выгрузить в CSV для Excel</button>${S.cs.deals.length ? '<button type="button" class="btn" data-act="cs-csv">Выгрузить сделки кс в CSV</button>' : ''}</div></section>
      <section class="panel"><h2>Все данные</h2><p class="muted">${S.tx.length} записей. Приложение работает без интернета.</p><div class="stack"><button type="button" class="btn danger" data-act="wipe">Стереть все данные</button></div></section>
    </div>
  </div></div>`;
}

// ---------- шторка
const sheet = $('#sheet');
function openSheet(html, focus) {
  sheet.classList.remove('tall');
  $('#sheetBody').innerHTML = html;
  if (!sheet.open) sheet.showModal();
  const f = focus && $(focus, sheet); if (f) setTimeout(() => f.focus(), 30);
}
const closeSheet = () => { if (sheet.open) sheet.close(); };
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
const sheetHead = title => `<div class="sheet-top"><h2 id="sheetTitle">${title}</h2><button type="button" class="icon" data-act="close" aria-label="Закрыть">${ico('x', 22)}</button></div>`;
const walletChips = (act, sel, label) => `<div class="field"><span>${label}</span><div class="chips" role="group" aria-label="${label}">${realAccounts().map(a => `<button type="button" data-act="${act}" data-v="${esc(a.id)}" aria-pressed="${sel === a.id}" style="--sel:${homeColor(a.color)}">${ico(a.icon, 18)}${esc(a.name)}</button>`).join('')}</div></div>`;
const iconPicker = (sel, color, list) => `<div class="field"><span>Значок</span><div class="icons" role="group" aria-label="Значок" style="--sel:${homeColor(color)}">${list.map(n => `<button type="button" data-act="ficon" data-v="${n}" aria-pressed="${sel === n}" aria-label="${n}">${ico(n, 22)}</button>`).join('')}</div></div>`;
const colorPicker = sel => `<div class="field"><span>Цвет</span><div class="swatches" role="group" aria-label="Цвет">${PALETTE.map(p => `<button type="button" data-act="fcolor" data-v="${p}" aria-pressed="${sel === p}" aria-label="Цвет ${homeColor(p)}" style="background:${homeColor(p)}"></button>`).join('')}</div></div>`;
const PICK_ICONS = () => Object.keys(ICONS).filter(n => !['plus', 'minus', 'x', 'list', 'chart-column', 'sliders-horizontal', 'chevron-left', 'chevron-right', 'arrow-right', 'check', 'pencil', 'eye-off', 'circle-help', 'refresh-cw', 'search', 'external-link'].includes(n));

function categoryOps(id) {
  const type = S.anType;
  const list = inR(S.tx, range(S.period)).filter(t => t.type === type && String(t.cat ?? '') === id);
  if (!list.length) return;
  const c = cat(list[0].cat);
  const total = sum(list, type);
  openSheet(`<div class="category-ops">
    ${sheetHead(esc(c.name))}
    <div class="category-summary">
      <span>${plabel(S.period)}</span>
      <b class="${type === 'income' ? 'pos' : ''}">${money(type === 'income' ? total : -total, true)}</b>
    </div>
    ${timeline(list, type)}
  </div>`);
}

function txSheet(id, type) {
  const t = id ? S.tx.find(x => x.id === id) : null;
  if (id && !t) return;
  if (t && t.cs) return csDealSheet(t.cs); // перевод из сделки правится вместе со сделкой
  const accs = realAccounts(), first = accs.find(a => a.id === S.meta.lastAcc) || accs[0];
  const inPeriod = S.period.kind === 'all' || isNow(S.period) ? today() : range(S.period)[0];
  S.form = { id: t?.id || null, type: t?.type || type || 'expense', cat: t?.cat || null, acc: t?.acc || first?.id || null,
    to: t?.to || (accs.find(a => a.id !== (t?.acc || first?.id)) || {}).id || null,
    amount: t ? amountText(t.amount) : '', date: t?.date || inPeriod, note: t?.note || '', created: t?.created };
  if (t && t.type === 'adjust') return adjustSheet(t);
  drawTx(true);
}
function readTx() { const f = $('#txForm'); if (!f) return; S.form.amount = f.amount.value; S.form.date = f.date.value; S.form.note = f.note.value; }
function drawTx(first) {
  const F = S.form, used = usage(F.type), one = realAccounts().length < 2;
  const cats = S.meta.categories.map((c, i) => [c, i]).filter(([c]) => c.type === F.type && (!c.hidden || c.id === F.cat))
    .sort(([a, i], [b, j]) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || i - j).map(([c]) => c);
  const title = F.id ? 'Запись' : { expense: 'Новый расход', income: 'Новый доход', transfer: 'Перевод' }[F.type];
  const body = F.type === 'transfer'
    ? (one ? `<p class="muted" style="margin-bottom:14px">Для перевода нужен второй кошелёк.</p><div class="stack" style="margin:0 0 14px"><button type="button" class="btn" data-act="wallet" data-id="">Создать кошелёк</button></div>`
      : walletChips('facc', F.acc, 'Откуда') + walletChips('fto', F.to, 'Куда'))
    : `<div class="field"><span>Категория</span><div class="chips" role="group" aria-label="Категория">${cats.map(c => `<button type="button" data-act="fcat" data-v="${esc(c.id)}" aria-pressed="${F.cat === c.id}" style="--sel:${homeColor(c.color)}">${ico(c.icon, 18)}${esc(c.name)}</button>`).join('')}</div></div>
      ${one ? '' : walletChips('facc', F.acc, 'Кошелёк')}`;
  openSheet(`${sheetHead(title)}<form id="txForm" novalidate>
    <div class="seg" role="group" aria-label="Тип"><button type="button" data-act="ftype" data-v="expense" aria-pressed="${F.type === 'expense'}">Расход</button><button type="button" data-act="ftype" data-v="income" aria-pressed="${F.type === 'income'}">Доход</button><button type="button" data-act="ftype" data-v="transfer" aria-pressed="${F.type === 'transfer'}">Перевод</button></div>
    <label class="amount"><span class="sr">Сумма</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.amount)}" enterkeyhint="done"><span>${esc(S.meta.currency)}</span></label>
    ${body}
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
  if (F.type === 'transfer') {
    if (realAccounts().length < 2) { err.textContent = 'Сначала создайте второй кошелёк.'; return; }
    if (!F.acc || !F.to || F.acc === F.to) { err.textContent = 'Выберите два разных кошелька.'; return; }
  } else if (!F.cat) { err.textContent = 'Выберите категорию.'; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(F.date)) { err.textContent = 'Укажите дату.'; return; }
  const t = { id: F.id || uid(), type: F.type, amount, acc: F.acc, date: F.date, note: F.note.trim(), created: F.created || Date.now() };
  if (F.type === 'transfer') t.to = F.to; else t.cat = F.cat;
  try { await db.put('tx', t); } catch (e) { err.textContent = 'Не удалось сохранить: ' + (e?.message || 'ошибка хранилища') + '.'; return; }
  const i = S.tx.findIndex(x => x.id === t.id); if (i >= 0) S.tx[i] = t; else S.tx.push(t);
  if (t.acc && t.type !== 'transfer') S.meta.lastAcc = t.acc; await saveMeta();
  if (!S.persisted && navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { S.persisted = p; }).catch(() => {});
  closeSheet();
  const [a, b] = range(S.period); if (t.date < a || t.date > b) S.period = { kind: S.period.kind === 'all' ? 'all' : S.period.kind, anchor: t.date };
  render(); toast(F.id ? 'Изменения сохранены' : 'Запись добавлена');
}
async function deleteTx(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  await db.del('tx', t.id); S.tx = S.tx.filter(x => x.id !== t.id); closeSheet(); render();
  toast('Запись удалена', 'Вернуть', async () => { await db.put('tx', t); S.tx.push(t); render(); toast('Запись возвращена'); });
}
function adjustSheet(t) {
  S.form = { id: t.id };
  openSheet(`${sheetHead('Изменение остатка')}<p class="muted">${esc(acc(t.acc).name)}, ${dayLabel(t.date).toLowerCase()}: ${money(t.amount * (t.sign < 0 ? -1 : 1), true)}. Такие записи появляются, когда остаток кошелька задают вручную. В доходы и расходы они не входят.</p>
    <div class="actions" style="margin-top:16px"><button type="button" class="btn danger" data-act="fdelete">Удалить запись</button></div>`);
}

function walletSheet(id) {
  const a = id ? S.meta.accounts.find(x => x.id === id) : null, cs = id === CS_ID, uses = a ? (cs ? S.cs.deals.length : S.tx.filter(t => t.acc === a.id || t.to === a.id).length) : 0;
  S.form = { kind: 'wallet', id: a?.id || '', icon: a?.icon || 'wallet', color: a?.color || PALETTE[(S.meta.accounts.length * 3 + 2) % PALETTE.length], inTotal: a ? a.inTotal !== false : true };
  const canDelete = a && !uses && (cs || realAccounts().length > 1);
  const icons = WALLET_ICONS.concat(PICK_ICONS().filter(n => !WALLET_ICONS.includes(n)));
  openSheet(`${sheetHead(a ? 'Кошелёк' : 'Новый кошелёк')}<form id="walletForm" novalidate>
    <label class="field"><span>Название</span><input name="name" maxlength="40" value="${esc(a?.name || '')}" placeholder="Например, Инвестиции" autocomplete="off"></label>
    ${cs ? `<p class="muted" style="margin-bottom:14px">Сейчас ${money(balance(a))}: предметы и баланс Steam в реальных деньгах. Меняется на вкладке «Кс».</p>` : `<label class="field"><span>${a ? 'Остаток сейчас' : 'Сейчас в кошельке'}</span><input name="bal" inputmode="decimal" value="${a ? esc(amountText(balance(a))) : ''}" placeholder="0" autocomplete="off"></label>`}
    <label class="switch"><span>Учитывать в общем остатке<small>Если выключить, кошелёк останется отдельным блоком.</small></span><input type="checkbox" name="inTotal" ${S.form.inTotal ? 'checked' : ''}></label>
    ${iconPicker(S.form.icon, S.form.color, icons)}${colorPicker(S.form.color)}
    ${a && uses ? `<p class="muted">В кошельке ${uses} ${cs ? plural(uses, 'сделка', 'сделки', 'сделок') : 'зап.'}, поэтому удалить его нельзя.</p>` : ''}<p class="err" id="walletErr" role="alert"></p>
    <div class="actions ${canDelete ? 'two' : ''}">${canDelete ? '<button type="button" class="btn danger" data-act="walletdelete">Удалить</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div></form>`, a ? null : 'input[name=name]');
}
function categorySheet(id, type) {
  const c = id ? S.meta.categories.find(x => x.id === id) : null, uses = c ? S.tx.filter(t => t.cat === c.id).length : 0;
  S.form = { kind: 'category', id: c?.id || '', color: c?.color || PALETTE[S.meta.categories.length % PALETTE.length], icon: c?.icon || 'tag', type: c?.type || type || 'expense', iconTouched: !!c };
  openSheet(`${sheetHead(c ? 'Категория' : S.form.type === 'expense' ? 'Новая категория расходов' : 'Новая категория доходов')}<form id="catForm" novalidate>
    <label class="field"><span>Название</span><input name="name" maxlength="40" value="${esc(c?.name || '')}" autocomplete="off"></label>
    ${iconPicker(S.form.icon, S.form.color, PICK_ICONS())}${colorPicker(S.form.color)}
    ${c ? `<label class="switch"><span>Скрыть при добавлении записей<small>Старые записи останутся.</small></span><input type="checkbox" name="hidden" ${c.hidden ? 'checked' : ''}></label>` : ''}
    ${c && uses ? `<p class="muted">В категории ${uses} зап., поэтому её можно только скрыть.</p>` : ''}<p class="err" id="catErr" role="alert"></p>
    <div class="actions ${c && !uses ? 'two' : ''}">${c && !uses ? '<button type="button" class="btn danger" data-act="catdelete">Удалить</button>' : ''}<button type="submit" class="btn primary">Сохранить</button></div></form>`, c ? null : 'input[name=name]');
}
function pickInSheet(selector, v) { sheet.querySelectorAll(selector).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)); }

// ---------- копии
function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const backupText = () => JSON.stringify({ app: 'finance-pwa', version: VERSION, exported: new Date().toISOString(), meta: S.meta, tx: S.tx, cs: S.cs });
async function markBackup() { S.meta.lastBackup = Date.now(); await saveMeta(); render(); }
async function backup() { download(`finance-${today()}.json`, backupText(), 'application/json'); await markBackup(); toast('Копия сохранена в загрузки'); }
async function shareBackup() {
  const file = new File([backupText()], `finance-${today()}.json`, { type: 'application/json' });
  try { await navigator.share({ files: [file], title: 'Копия: Финансы' }); await markBackup(); toast('Копия отправлена'); }
  catch (e) { if (e && e.name !== 'AbortError') backup(); }
}
function csv() {
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const typeName = { income: 'Доход', expense: 'Расход', transfer: 'Перевод', adjust: 'Изменение остатка' };
  const lines = [['Дата', 'Тип', 'Категория', 'Кошелёк', 'Сумма', 'Комментарий'].join(';')].concat(S.tx.slice().sort((a, b) => a.date.localeCompare(b.date)).map(t => {
    const signed = t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : t.type === 'adjust' ? t.amount * (t.sign < 0 ? -1 : 1) : t.amount;
    const wallet = t.type === 'transfer' ? acc(t.acc).name + ' → ' + acc(t.to).name : acc(t.acc).name;
    return [t.date, typeName[t.type] || t.type, q(t.cat ? cat(t.cat).name : ''), q(wallet), (signed / 100).toFixed(2).replace('.', ','), q(t.note || '')].join(';');
  }));
  download(`finance-${today()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv');
}
async function restore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('Это не файл копии: не удалось прочитать.'); return; }
  const ok = data && data.app === 'finance-pwa' && data.meta && Array.isArray(data.tx) && Array.isArray(data.meta.categories) && Array.isArray(data.meta.accounts) && data.meta.accounts.length;
  if (!ok) { toast('Это не файл копии этого приложения.'); return; }
  const when = data.exported ? new Date(data.exported) : null, whenText = when && !isNaN(when) ? ` от ${when.getDate()} ${MONTHS_GEN[when.getMonth()]} ${when.getFullYear()}` : '';
  if (!confirm(`Заменить текущие данные копией${whenText}? В ней ${data.tx.length} записей. Текущие записи (${S.tx.length}) будут удалены${S.cs.deals.length ? `, портфель кс (${S.cs.deals.length} ${plural(S.cs.deals.length, 'сделка', 'сделки', 'сделок')}) заменится тем, что в копии` : ''}.`)) return;
  const types = ['income', 'expense', 'transfer', 'adjust'];
  const tx = data.tx.filter(t => t && t.id && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.amount > 0 && types.includes(t.type));
  const meta = migrate(Object.assign(defaults(), data.meta));
  const cs = csClean(data.cs);
  await db.replaceAll(tx, meta, cs); S.tx = tx; S.meta = meta; S.cs = cs; S.period = { kind: 'month', anchor: today() }; S.tab = 'home'; render(); toast('Данные восстановлены');
}
async function wipe() {
  if (!confirm('Стереть все записи, категории и кошельки? Это нельзя отменить. Если нужна копия, сначала сохраните её.')) return;
  const meta = defaults(); const cs = csEmpty(); await db.replaceAll([], meta, cs); S.tx = []; S.meta = meta; S.cs = cs; render(); toast('Все данные стёрты');
}

// ---------- уведомление снизу
let toastTimer;
function toast(text, actText, fn) {
  const el = $('#toast'), b = $('#toastAct');
  $('#toastText').textContent = text; b.hidden = !actText; b.textContent = actText || ''; b.onclick = fn ? () => { el.hidden = true; fn(); } : null;
  el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, actText ? 6000 : 2500);
}

// ---------- смена периода: стрелки и свайп
// Числа и список приходят с той стороны, куда листают. Кольцо не мигает: у него своя смена.
function arrive(k = 0) {
  if (reduced.matches) return;
  const parts = S.tab === 'home' ? document.querySelectorAll('.orb .center, .mbtn b') : [$('#view')];
  for (const el of parts) if (el) el.animate([{ opacity: .15, translate: `${14 * k}px` }, { opacity: 1, translate: '0px' }], { duration: 300, easing: 'cubic-bezier(.2, .7, .2, 1)' });
}
function go(k) {
  if (k > 0 ? !canNext(S.period) : !canPrev(S.period)) return;
  S.period = shiftP(S.period, k); render(); arrive(k);
}
let sw = null;
document.addEventListener('touchstart', e => {
  sw = null;
  if (sheet.open || S.tab === 'settings' || S.tab === 'cs' || S.period.kind === 'all' || e.touches.length > 1 || e.target.closest('nav.tabs, .kinds')) return;
  const t = e.touches[0]; sw = { x: t.clientX, y: t.clientY, dx: 0, lock: null };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!sw) return;
  const t = e.touches[0], dy = t.clientY - sw.y; sw.dx = t.clientX - sw.x;
  if (sw.lock === null && (Math.abs(sw.dx) > 10 || Math.abs(dy) > 10)) sw.lock = Math.abs(sw.dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
}, { passive: true });
document.addEventListener('touchend', () => {
  if (!sw) return;
  const { dx, lock } = sw; sw = null;
  if (lock === 'x' && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
});
document.addEventListener('touchcancel', () => { sw = null; });

// ---------- события
document.addEventListener('click', async e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { S.tab = tab.dataset.tab; render(); $('#app').scrollTop = 0; return; }
  const orb = e.target.closest('.orb');
  if (orb && S.tab === 'home') { ringTap(e, orb); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const v = b.dataset.v, id = b.dataset.id;
  switch (b.dataset.act) {
    case 'prev': go(-1); break;
    case 'next': go(1); break;
    case 'kind': { const old = S.period; if (old.kind === v) break; S.period = { kind: v, anchor: isNow(old) || old.kind === 'all' ? today() : range(old)[0] }; render(); arrive(); break; }
    case 'drill': S.period = v.length === 4 ? { kind: 'year', anchor: v + '-01-01' } : { kind: 'month', anchor: v + '-01' }; render(); $('#app').scrollTop = 0; break;
    case 'add': txSheet(null, b.dataset.type || 'expense'); break;
    case 'transfer': txSheet(null, 'transfer'); break;
    case 'edit': txSheet(id); break;
    case 'close': closeSheet(); break;
    case 'ftype': readTx(); if (S.form.type !== v) { S.form.type = v; S.form.cat = null; } drawTx(); break;
    case 'fcat': readTx(); S.form.cat = v; drawTx(); break;
    case 'facc': readTx(); S.form.acc = v; if (S.form.to === v) S.form.to = (realAccounts().find(a => a.id !== v) || {}).id; drawTx(); break;
    case 'fto': readTx(); S.form.to = v; if (S.form.acc === v) S.form.acc = (realAccounts().find(a => a.id !== v) || {}).id; drawTx(); break;
    case 'fdelete': deleteTx(S.form.id); break;
    case 'antype': S.anType = v; render(); break;
    case 'category-ops': categoryOps(id); break;
    case 'wallet': walletSheet(id); break;
    case 'walletdelete': { const wid = S.form.id; S.meta.accounts = S.meta.accounts.filter(a => a.id !== wid); await saveMeta(); closeSheet(); render(); break; }
    case 'category': categorySheet(id, b.dataset.type); break;
    case 'catdelete': { const cid = S.form.id; S.meta.categories = S.meta.categories.filter(c => c.id !== cid); await saveMeta(); closeSheet(); render(); break; }
    case 'ficon': S.form.icon = v; S.form.iconTouched = true; pickInSheet('.icons button', v); break;
    case 'fcolor': { S.form.color = v; pickInSheet('.swatches button', v); const ic = $('.icons', sheet); if (ic) ic.style.setProperty('--sel', homeColor(v)); break; }
    case 'currency': S.meta.currency = v; await saveMeta(); render(); break;
    case 'backup': backup(); break;
    case 'share': shareBackup(); break;
    case 'restore': $('#importFile').click(); break;
    case 'csv': csv(); break;
    case 'wipe': wipe(); break;
    default: csAct(b.dataset.act, v, id, b); break;
    case 'update': if (S.updateReady) S.updateReady.postMessage('skipWaiting'); break;
  }
});
// Значок новой категории подбирается по названию, пока его не выбрали руками.
document.addEventListener('input', e => {
  if (e.target.name !== 'name' || !S.form || S.form.iconTouched) return;
  const f = e.target.form; if (!f || (f.id !== 'catForm' && f.id !== 'walletForm')) return;
  const guess = guessIcon(e.target.value, null); if (guess) { S.form.icon = guess; pickInSheet('.icons button', guess); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'txForm') return submitTx();
  if (/^cs/.test(f.id)) return csForm(f);
  if (f.id === 'walletForm') {
    const name = f.name.value.trim(), bal = f.bal ? parseSigned(f.bal.value) : 0;
    if (!name) { $('#walletErr').textContent = 'Введите название.'; return; }
    if (isNaN(bal)) { $('#walletErr').textContent = 'Остаток: введите число, например 15000 или -2000.'; return; }
    const a = S.meta.accounts.find(x => x.id === S.form.id), props = { name, icon: S.form.icon, color: S.form.color, inTotal: f.inTotal.checked };
    if (a) {
      Object.assign(a, props);
      const diff = f.bal ? bal - balance(a) : 0;
      if (diff) { const t = { id: uid(), type: 'adjust', amount: Math.abs(diff), sign: diff < 0 ? -1 : 1, acc: a.id, date: today(), note: '', created: Date.now() }; await db.put('tx', t); S.tx.push(t); }
    } else S.meta.accounts.push({ id: uid(), start: bal, ...props });
    await saveMeta(); closeSheet(); render(); return;
  }
  if (f.id === 'catForm') {
    const name = f.name.value.trim();
    if (!name) { $('#catErr').textContent = 'Введите название.'; return; }
    const c = S.meta.categories.find(x => x.id === S.form.id);
    if (c) Object.assign(c, { name, color: S.form.color, icon: S.form.icon, hidden: !!(f.hidden && f.hidden.checked) });
    else S.meta.categories.push({ id: uid(), name, type: S.form.type, color: S.form.color, icon: S.form.icon, hidden: false });
    await saveMeta(); closeSheet(); render();
  }
});
$('#importFile').addEventListener('change', e => { const file = e.target.files[0]; e.target.value = ''; if (file) restore(file); });
$('#csFile').addEventListener('change', e => { const file = e.target.files[0]; e.target.value = ''; if (file) csImportFile(file); });
$('#addBtn').innerHTML = ico('plus', 22, 2.4) + 'Добавить'; $('#addBtn').setAttribute('aria-label', 'Добавить');

// ---------- офлайн и обновления
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    const ready = w => { if (w && navigator.serviceWorker.controller) { S.updateReady = w; if (S.tab === 'home') render(); } };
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
    S.tx = await db.all('tx');
    S.meta = migrate(meta ? Object.assign(defaults(), meta) : defaults());
    if (!meta || !meta.since) S.meta.since = Math.min(Date.now(), ...S.tx.map(t => t.created || Date.now()));
    if (!meta || !meta.since || meta.version !== VERSION) await saveMeta();
    S.cs = csClean(await db.get('meta', 'cs'));
  } catch (e) {
    $('#main').innerHTML = '<div class="empty"><b>Не удалось открыть память приложения</b>Браузер не дал доступ к хранилищу. Если это режим инкогнито, откройте приложение в обычном окне.</div>';
    return;
  }
  S.period = { kind: 'month', anchor: today() };
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(p => { S.persisted = p; }).catch(() => {});
  render();
  registerSW();
  const q = new URLSearchParams(location.search).get('add');
  if (q === 'expense' || q === 'income') { history.replaceState(null, '', location.pathname); txSheet(null, q); }
}
boot();
