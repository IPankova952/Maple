/* Maple — щоденник психологічного стану. Усі дані зберігаються лише на пристрої. */
'use strict';

/* ---------- Сховище ---------- */
const STORE_KEY = 'maple.v1';
const DEFAULT_STATE = () => ({
  checkins: {},          // 'YYYY-MM-DD' -> запис
  tests: [],             // {id, testId, date, answers, score, ts, pre}
  thoughts: [],          // КПТ-записи
  joy: JOY_DEFAULT.slice(),
  joyDone: {},           // дата -> [справи]
  safety: {},
  contacts: [],          // власні контакти довіри {name, phone}
  settings: { reminderOn: false, reminderTime: '20:00', theme: 'auto', lastNotified: '' },
});

let S = load();
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return DEFAULT_STATE();
    const d = JSON.parse(raw);
    const base = DEFAULT_STATE();
    return { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
  } catch (e) {
    return DEFAULT_STATE();
  }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { toast('Не вдалося зберегти дані'); }
  syncReminderState();
}

/* ---------- Утиліти ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => keyOf(new Date());
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000);
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_N = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const WD = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const fmtDate = (k) => { const d = parseKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmtDateY = (k) => { const d = parseKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const avg = (arr) => arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null;
const bal = (x) => { const v = Math.round(Math.abs(x) * 10) / 10; return `${r1(v)} ${Number.isInteger(v) ? plural(v, 'бал', 'бали', 'балів') : 'бала'}`; };
const r1 = (x) => x == null ? '—' : (Math.round(x * 10) / 10).toString().replace('.', ',');
const moodEmoji = (v) => v == null ? '·' : v <= 2 ? '😞' : v <= 4 ? '😕' : v <= 6 ? '😐' : v <= 8 ? '🙂' : '😄';
const moodColor = (v) => `hsl(${Math.round(((v - 1) / 9) * 120)}, 55%, 58%)`;
const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
function download(name, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------- Аналітика ---------- */
const METRICS = {
  mood: { t: 'Настрій', c: 'var(--c-mood)', good: 'high' },
  energy: { t: 'Енергія', c: 'var(--c-energy)', good: 'high' },
  anxiety: { t: 'Тривога', c: 'var(--c-anx)', good: 'low' },
  stress: { t: 'Стрес', c: 'var(--c-stress)', good: 'low' },
};

function entries(days, endKey = todayKey()) {
  const res = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = addDays(endKey, -i);
    if (S.checkins[k]) res.push({ date: k, ...S.checkins[k] });
  }
  return res;
}
const mavg = (list, f) => avg(list.map((e) => e[f]).filter((x) => typeof x === 'number'));

function streak() {
  let k = todayKey();
  if (!S.checkins[k]) k = addDays(k, -1);
  let n = 0;
  while (S.checkins[k]) { n++; k = addDays(k, -1); }
  return n;
}

function pearson(xs, ys) {
  const n = xs.length;
  if (n < 5) return null;
  const mx = avg(xs), my = avg(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  if (!dx || !dy) return null;
  return num / Math.sqrt(dx * dy);
}

function activityImpact(list) {
  const res = [];
  for (const a of ACTIVITIES) {
    const withA = list.filter((e) => (e.activities || []).includes(a.id)).map((e) => e.mood);
    const without = list.filter((e) => !(e.activities || []).includes(a.id)).map((e) => e.mood);
    if (withA.length >= 3 && without.length >= 3) {
      res.push({ ...a, diff: avg(withA) - avg(without), n: withA.length });
    }
  }
  return res.sort((x, y) => y.diff - x.diff);
}

function lastTest(testId) {
  const list = S.tests.filter((t) => t.testId === testId).sort((a, b) => b.ts - a.ts);
  return list[0] || null;
}
function band(test, score) { return test.bands.find((b) => score <= b.to) || test.bands[test.bands.length - 1]; }

/* Сигнали, що варто звернути увагу */
function concerns() {
  const out = [];
  const phq = lastTest('phq9');
  if (phq && daysBetween(phq.date, todayKey()) <= 30 && phq.answers[8] > 0) {
    out.push({ level: 'danger', text: 'У останньому PHQ-9 ви зазначили думки про смерть або самоушкодження. Будь ласка, поговоріть із кимось — фахівцем або на лінії підтримки.', sos: true });
  }
  const last7 = entries(7);
  const low = last7.filter((e) => e.mood <= 3).length;
  if (low >= 4) out.push({ level: 'warn', text: `Протягом останнього тижня ${low} ${plural(low, 'день', 'дні', 'днів')} з дуже низьким настроєм. Пройдіть PHQ-9 і подумайте про розмову з фахівцем.`, test: 'phq9' });
  const anx = last7.filter((e) => e.anxiety >= 8).length;
  if (anx >= 4) out.push({ level: 'warn', text: `${anx} ${plural(anx, 'день', 'дні', 'днів')} з високою тривогою за тиждень. Спробуйте дихальні вправи та пройдіть GAD-7.`, test: 'gad7' });
  const sleepShort = last7.filter((e) => e.sleepHours != null && e.sleepHours < 5).length;
  if (sleepShort >= 4) out.push({ level: 'warn', text: `Ви спите менше 5 годин уже ${sleepShort} ${plural(sleepShort, 'ніч', 'ночі', 'ночей')} за тиждень. Хронічний недосип суттєво погіршує настрій і тривогу.`, tips: 'sleep' });
  for (const id of ['phq9', 'gad7', 'pss10', 'pcptsd5', 'who5']) {
    const t = lastTest(id);
    if (!t || daysBetween(t.date, todayKey()) > 30) continue;
    const b = band(TESTS[id], t.score);
    if (b.level >= 3) out.push({ level: 'warn', text: `${TESTS[id].name}: «${b.label}» (${fmtDate(t.date)}). Рекомендовано консультацію фахівця.`, result: t.id });
  }
  return out;
}

/* Які категорії порад найактуальніші зараз */
function recommendedCats() {
  const l = entries(7);
  const cats = [];
  const push = (c, why) => { if (!cats.find((x) => x.c === c)) cats.push({ c, why }); };
  if (l.length) {
    const sleep = mavg(l, 'sleepHours'), sq = mavg(l, 'sleepQuality');
    if ((sleep != null && sleep < 6.5) || (sq != null && sq <= 2.5)) push('sleep', `сон у середньому ${r1(sleep)} год, якість ${r1(sq)}/5`);
    if (mavg(l, 'anxiety') >= 6) push('anxiety', `середня тривога ${r1(mavg(l, 'anxiety'))}/10`);
    if (mavg(l, 'stress') >= 6) push('stress', `середній стрес ${r1(mavg(l, 'stress'))}/10`);
    if (mavg(l, 'mood') <= 4.5) push('mood', `середній настрій ${r1(mavg(l, 'mood'))}/10`);
    if (mavg(l, 'energy') <= 4) push('body', `низька енергія ${r1(mavg(l, 'energy'))}/10`);
    const social = l.filter((e) => (e.activities || []).some((a) => a === 'friends' || a === 'family')).length;
    if (l.length >= 4 && social === 0) push('social', 'цього тижня не було зустрічей з близькими');
    const neg = l.flatMap((e) => e.emotions || []).filter((x) => ['провина', 'сором', 'злість'].includes(x)).length;
    if (neg >= 3) push('mind', 'часто зустрічаються провина, сором або злість');
  }
  const map = { phq9: 'mood', gad7: 'anxiety', pss10: 'stress', who5: 'mood', pcptsd5: 'anxiety' };
  for (const id of Object.keys(map)) {
    const t = lastTest(id);
    if (t && daysBetween(t.date, todayKey()) <= 30 && band(TESTS[id], t.score).level >= 2) push(map[id], `результат ${TESTS[id].name}`);
  }
  return cats;
}

function insights(days) {
  const list = entries(days);
  const out = [];
  if (list.length < 3) return out;
  const prev = entries(days, addDays(todayKey(), -days));
  if (prev.length >= 3) {
    const d = mavg(list, 'mood') - mavg(prev, 'mood');
    if (Math.abs(d) >= 0.5) out.push(['📊', `Середній настрій ${d > 0 ? 'зріс' : 'знизився'} на ${bal(d)} порівняно з попереднім періодом.`]);
    const da = mavg(list, 'anxiety') - mavg(prev, 'anxiety');
    if (Math.abs(da) >= 0.5) out.push([da < 0 ? '🌿' : '🌊', `Тривога ${da < 0 ? 'знизилася' : 'зросла'} на ${bal(da)}.`]);
  }
  const ws = list.filter((e) => e.sleepHours != null);
  const rs = pearson(ws.map((e) => e.sleepHours), ws.map((e) => e.mood));
  if (rs != null && Math.abs(rs) >= 0.3) {
    out.push(['🌙', rs > 0 ? `Чим більше ви спите, тим кращий настрій (зв’язок ${rs >= 0.5 ? 'сильний' : 'помірний'}, r = ${r1(rs)}). Сон — ваш важливий ресурс.` : `Цікаво: довший сон у вас пов’язаний з гіршим настроєм (r = ${r1(rs)}). Надмірний сон буває ознакою виснаження.`]);
  }
  const good = ws.filter((e) => e.sleepHours >= 7).map((e) => e.mood), bad = ws.filter((e) => e.sleepHours < 6).map((e) => e.mood);
  if (good.length >= 3 && bad.length >= 3) out.push(['⏰', `Після ночей 7+ годин настрій у середньому ${r1(avg(good))}, після <6 годин — ${r1(avg(bad))}.`]);
  const ra = pearson(list.map((e) => e.anxiety), list.map((e) => e.mood));
  if (ra != null && ra <= -0.4) out.push(['🔗', 'Ваш настрій сильно залежить від рівня тривоги. Робота з тривогою, ймовірно, покращить і настрій.']);
  const imp = activityImpact(list);
  const best = imp.filter((a) => a.diff >= 0.7).slice(0, 2);
  const worst = imp.filter((a) => a.diff <= -0.7).slice(-2).reverse();
  for (const a of best) out.push(['✨', `У дні з «${a.t.replace(/^\S+\s/, '')}» настрій вищий на ${bal(a.diff)}. Плануйте це частіше.`]);
  for (const a of worst) out.push(['⚠️', `У дні з «${a.t.replace(/^\S+\s/, '')}» настрій нижчий на ${bal(a.diff)}.`]);
  const wd = weekdayAvg(list);
  const valid = wd.filter((x) => x.n >= 2);
  if (valid.length >= 4) {
    const mx = valid.reduce((a, b) => (b.v > a.v ? b : a)), mn = valid.reduce((a, b) => (b.v < a.v ? b : a));
    if (mx.v - mn.v >= 1) out.push(['📅', `Найкращий день тижня — ${mx.name.toLowerCase()} (${r1(mx.v)}), найважчий — ${mn.name.toLowerCase()} (${r1(mn.v)}).`]);
  }
  const gr = list.filter((e) => (e.gratitude || []).some(Boolean)).length;
  if (gr >= 3) {
    const wg = list.filter((e) => (e.gratitude || []).some(Boolean)).map((e) => e.mood);
    const ng = list.filter((e) => !(e.gratitude || []).some(Boolean)).map((e) => e.mood);
    if (ng.length >= 3 && avg(wg) - avg(ng) >= 0.5) out.push(['🙏', `У дні, коли ви записували вдячності, настрій вищий на ${bal(avg(wg) - avg(ng))}.`]);
  }
  return out;
}

function weekdayAvg(list) {
  const names = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', 'П’ятниця', 'Субота', 'Неділя'];
  const b = Array.from({ length: 7 }, () => []);
  for (const e of list) b[(parseKey(e.date).getDay() + 6) % 7].push(e.mood);
  return b.map((arr, i) => ({ name: names[i], short: WD[(i + 1) % 7], v: avg(arr), n: arr.length }));
}

/* ---------- Графіки (SVG) ---------- */
function lineChart(days, metrics, endKey = todayKey()) {
  const W = 340, H = 170, L = 22, R = 6, T = 8, B = 20;
  const keys = Array.from({ length: days }, (_, i) => addDays(endKey, -(days - 1 - i)));
  const x = (i) => L + (days === 1 ? 0 : (i / (days - 1)) * (W - L - R));
  const y = (v) => T + (1 - (v - 1) / 9) * (H - T - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Графік показників">`;
  for (const v of [1, 4, 7, 10]) s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`;
  const step = Math.max(1, Math.ceil(days / 6));
  keys.forEach((k, i) => {
    if ((days - 1 - i) % step === 0) { const d = parseKey(k); s += `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${d.getDate()}.${pad(d.getMonth() + 1)}</text>`; }
  });
  for (const m of metrics) {
    const c = METRICS[m].c;
    let path = '', pen = false, dots = '';
    keys.forEach((k, i) => {
      const e = S.checkins[k];
      if (e && typeof e[m] === 'number') {
        path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(e[m]).toFixed(1)} `;
        pen = true;
        if (days <= 31) dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(e[m]).toFixed(1)}" r="2.5" fill="${c}"><title>${METRICS[m].t}: ${e[m]} (${fmtDate(k)})</title></circle>`;
      } else if (days > 31) { /* на довгих періодах з’єднуємо пропуски */ } else pen = false;
    });
    s += `<path d="${path}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }
  return s + '</svg>';
}

function testChart(testId) {
  const t = TESTS[testId];
  const list = S.tests.filter((x) => x.testId === testId).sort((a, b) => a.ts - b.ts).slice(-12);
  if (list.length < 2) return '';
  const W = 340, H = 120, L = 26, R = 10, T = 8, B = 20;
  const x = (i) => L + (i / (list.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - v / t.max) * (H - T - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Динаміка ${t.name}">`;
  let prev = 0;
  for (const b of t.bands) {
    const col = `var(--l${b.level})`;
    s += `<rect x="${L}" width="${W - L - R}" y="${y(b.to)}" height="${y(prev) - y(b.to)}" fill="${col}" opacity=".13"/>`;
    prev = b.to;
  }
  s += `<text x="${L - 4}" y="${y(t.max) + 8}" text-anchor="end">${t.max}</text><text x="${L - 4}" y="${y(0)}" text-anchor="end">0</text>`;
  const pts = list.map((r, i) => `${x(i).toFixed(1)},${y(r.score).toFixed(1)}`).join(' ');
  s += `<polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2"/>`;
  list.forEach((r, i) => {
    s += `<circle cx="${x(i)}" cy="${y(r.score)}" r="3.5" fill="var(--accent)"><title>${r.score} — ${fmtDate(r.date)}</title></circle>`;
    if (i === 0 || i === list.length - 1 || list.length <= 6) { const d = parseKey(r.date); s += `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${d.getDate()}.${pad(d.getMonth() + 1)}</text>`; }
  });
  return s + '</svg>';
}

function sparkline(days = 14) {
  const keys = Array.from({ length: days }, (_, i) => addDays(todayKey(), -(days - 1 - i)));
  return `<div class="row" style="gap:3px;align-items:flex-end;height:44px">${keys.map((k) => {
    const e = S.checkins[k];
    const h = e ? 6 + (e.mood / 10) * 36 : 4;
    return `<div title="${fmtDate(k)}${e ? ': ' + e.mood + '/10' : ''}" style="flex:1;height:${h}px;border-radius:4px;background:${e ? moodColor(e.mood) : 'var(--surface-2)'}"></div>`;
  }).join('')}</div>`;
}

/* ---------- Маршрутизація ---------- */
const UI = { period: 30, metrics: ['mood', 'energy', 'anxiety', 'stress'], tipCat: 'all', calMonth: null, draft: null, test: null };

const ROUTES = {
  home: viewHome, checkin: viewCheckin, tests: viewTests, test: viewTest, result: viewResult,
  stats: viewStats, tips: viewTips, tools: viewTools, breath: viewBreath, ground: viewGround,
  thought: viewThought, thoughts: viewThoughts, joy: viewJoy, safety: viewSafety, sos: viewSos,
  settings: viewSettings, day: viewDay, history: viewHistory,
};

function go(path) { location.hash = '#/' + path; }
function route() {
  stopBreath();
  const [name = 'home', ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const fn = ROUTES[name] || viewHome;
  const tab = { checkin: 'home', day: 'home', history: 'home', settings: 'home', sos: 'tools', test: 'tests', result: 'tests',
    breath: 'tools', ground: 'tools', thought: 'tools', thoughts: 'tools', joy: 'tools', safety: 'tools' }[name] || name;
  $$('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  const v = $('#view');
  v.innerHTML = fn(...args.map(decodeURIComponent));
  if (fn.after) fn.after(...args);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (a && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](a, e); }
});

const ACTIONS = {};

/* ---------- Головна ---------- */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Доброї ночі' : h < 12 ? 'Доброго ранку' : h < 18 ? 'Доброго дня' : 'Доброго вечора';
}

function viewHome() {
  const t = todayKey();
  const e = S.checkins[t];
  const st = streak();
  const total = Object.keys(S.checkins).length;
  const tip = TIPS[Math.floor(parseKey(t) / 86400000) % TIPS.length];
  const cs = concerns();
  let h = `<h1>${greeting()} 👋</h1><p class="muted">${fmtDateY(t)}, ${['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'п’ятниця', 'субота'][new Date().getDay()]}</p>`;

  for (const c of cs) {
    h += `<div class="card ${c.level}"><p>${c.text}</p><div class="row">
      ${c.sos ? '<button class="btn primary small" data-go="sos">Контакти допомоги</button>' : ''}
      ${c.test ? `<button class="btn small" data-go="test/${c.test}">Пройти ${TESTS[c.test].name}</button>` : ''}
      ${c.tips ? `<button class="btn small" data-act="tipcat" data-c="${c.tips}">Поради</button>` : ''}
      ${c.result ? `<button class="btn small" data-go="result/${c.result}">Деталі</button>` : ''}
    </div></div>`;
  }

  if (e) {
    h += `<div class="card soft"><div class="card-head"><h2>Чек-ін виконано ✅</h2><button class="btn small" data-go="checkin/${t}">Змінити</button></div>
      <div class="grid3">
        <div class="stat"><b>${moodEmoji(e.mood)} ${e.mood}</b><small>настрій</small></div>
        <div class="stat"><b>${e.energy}</b><small>енергія</small></div>
        <div class="stat"><b>${e.anxiety}</b><small>тривога</small></div>
      </div></div>`;
  } else {
    h += `<div class="card soft"><h2>Як ви сьогодні?</h2><p>Щоденна перевірка займає 1–2 хвилини. Регулярність важливіша за ідеальність.</p>
      <button class="btn primary block" data-go="checkin/${t}">Зробити чек-ін</button></div>`;
  }

  h += `<div class="card"><div class="card-head"><h3>Останні 14 днів</h3><a href="#/stats">Аналіз →</a></div>${sparkline(14)}
    <div class="grid3" style="margin-top:10px">
      <div class="stat"><b>🔥 ${st}</b><small>${plural(st, 'день', 'дні', 'днів')} поспіль</small></div>
      <div class="stat"><b>${total}</b><small>${plural(total, 'запис', 'записи', 'записів')}</small></div>
      <div class="stat"><b>${r1(mavg(entries(7), 'mood'))}</b><small>настрій за 7 дн.</small></div>
    </div></div>`;

  const due = ['phq9', 'gad7', 'who5'].filter((id) => { const l = lastTest(id); return !l || daysBetween(l.date, t) >= TESTS[id].every; });
  if (due.length) {
    h += `<div class="card"><h3>📋 Час для регулярної оцінки</h3><p class="muted">Короткі методики раз на 2 тижні показують динаміку точніше, ніж щоденні оцінки.</p><div class="row">
      ${due.map((id) => `<button class="btn small" data-go="test/${id}">${TESTS[id].name} · ${TESTS[id].title}</button>`).join('')}</div></div>`;
  }

  h += `<div class="card"><h3>💡 Порада дня · ${TIP_CATS[tip.c].t}</h3><p><b>${tip.t}.</b> ${tip.b}</p>
    ${tip.tool ? `<button class="btn small" data-go="${tip.tool}">Спробувати</button>` : ''}</div>`;

  h += `<div class="grid2">
    <a class="card link-card" data-go="breath"><div class="big-emoji">🫁</div><b>Дихання</b><br><small>2–5 хв, щоб заспокоїтися</small></a>
    <a class="card link-card" data-go="ground"><div class="big-emoji">🖐</div><b>Заземлення</b><br><small>5-4-3-2-1 при тривозі</small></a>
  </div>
  <div class="row" style="justify-content:space-between">
    <button class="btn" data-go="history">🗂 Усі записи</button>
    <button class="btn" data-go="settings">⚙️ Нагадування та дані</button>
  </div>`;
  if (!S.settings.reminderOn) h += `<p class="muted" style="margin-top:12px">🔔 Увімкніть щоденне нагадування в налаштуваннях, щоб не пропускати чек-іни.</p>`;
  return h;
}
ACTIONS.tipcat = (el) => { UI.tipCat = el.dataset.c; go('tips'); };

/* ---------- Чек-ін ---------- */
function viewCheckin(date) {
  const k = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayKey();
  const ex = S.checkins[k];
  UI.draft = ex ? JSON.parse(JSON.stringify(ex)) : { mood: 5, energy: 5, anxiety: 3, stress: 3, sleepHours: 7, sleepQuality: 3, emotions: [], activities: [], gratitude: ['', '', ''], note: '' };
  UI.draft.date = k;
  const d = UI.draft;
  const slider = (f, t, lo, hi) => `<div class="field"><div class="field-label"><span>${t}</span><output id="o-${f}">${d[f]}</output></div>
    <input type="range" min="1" max="10" step="1" value="${d[f]}" data-f="${f}" aria-label="${t}">
    <div class="scale-ends"><span>${lo}</span><span>${hi}</span></div></div>`;
  return `<h1>${ex ? 'Редагування запису' : 'Чек-ін'}</h1>
  <div class="field"><label for="ci-date">Дата</label><input type="date" id="ci-date" value="${k}" max="${todayKey()}"></div>
  <div class="card">
    ${slider('mood', 'Настрій', '😞 дуже поганий', 'чудовий 😄')}
    ${slider('energy', 'Енергія', 'виснаження', 'багато сил')}
    ${slider('anxiety', 'Тривога', 'спокій', 'дуже сильна')}
    ${slider('stress', 'Стрес / напруга', 'немає', 'дуже сильний')}
  </div>
  <div class="card">
    <div class="field"><label for="ci-sleep">Сон минулої ночі, годин</label>
      <input type="number" id="ci-sleep" min="0" max="16" step="0.5" value="${d.sleepHours ?? ''}" inputmode="decimal"></div>
    <div class="field"><div class="field-label">Якість сну</div><div class="stars" id="sq">
      ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-act="sq" data-v="${n}" aria-pressed="${d.sleepQuality === n}">${['😫', '😕', '😐', '🙂', '😴'][n - 1]}<br><small>${n}</small></button>`).join('')}
    </div></div>
  </div>
  <div class="card"><div class="field-label">Які емоції були сьогодні?</div>
    <div class="chips">${EMOTIONS.map((x) => `<button type="button" class="chip" data-act="chip" data-g="emotions" data-v="${esc(x)}" aria-pressed="${d.emotions.includes(x)}">${esc(x)}</button>`).join('')}</div>
  </div>
  <div class="card"><div class="field-label">Що було протягом дня?</div>
    <div class="chips">${ACTIVITIES.map((a) => `<button type="button" class="chip" data-act="chip" data-g="activities" data-v="${a.id}" aria-pressed="${d.activities.includes(a.id)}">${a.t}</button>`).join('')}</div>
  </div>
  <div class="card"><div class="field-label">🙏 За що ви вдячні сьогодні? <small>(необов’язково)</small></div>
    ${[0, 1, 2].map((i) => `<input type="text" class="grat" data-i="${i}" value="${esc(d.gratitude?.[i] || '')}" placeholder="${['Щось маленьке, але приємне…', 'Людина, яка підтримала…', 'Те, що вдалося…'][i]}" style="margin-bottom:6px">`).join('')}
  </div>
  <div class="card"><div class="field"><label for="ci-note">Нотатки</label>
    <textarea id="ci-note" placeholder="Що вплинуло на ваш стан? Думки, події, тілесні відчуття…">${esc(d.note || '')}</textarea></div></div>
  <div class="row" style="justify-content:space-between">
    ${ex ? '<button class="btn danger" data-act="delcheckin">Видалити</button>' : '<span></span>'}
    <button class="btn primary" data-act="savecheckin">Зберегти</button>
  </div>`;
}
viewCheckin.after = () => {
  $$('input[type=range][data-f]').forEach((r) => r.addEventListener('input', () => {
    UI.draft[r.dataset.f] = Number(r.value);
    $('#o-' + r.dataset.f).textContent = r.value + (r.dataset.f === 'mood' ? ' ' + moodEmoji(Number(r.value)) : '');
  }));
  $('#o-mood').textContent = UI.draft.mood + ' ' + moodEmoji(UI.draft.mood);
  $('#ci-date').addEventListener('change', (e) => { if (e.target.value) go('checkin/' + e.target.value); });
};
ACTIONS.sq = (el) => { UI.draft.sleepQuality = Number(el.dataset.v); $$('#sq button').forEach((b) => b.setAttribute('aria-pressed', b === el)); };
ACTIONS.chip = (el) => {
  const arr = UI.draft[el.dataset.g];
  const v = el.dataset.v, i = arr.indexOf(v);
  if (i >= 0) arr.splice(i, 1); else arr.push(v);
  el.setAttribute('aria-pressed', i < 0);
};
ACTIONS.savecheckin = () => {
  const d = UI.draft;
  const sh = $('#ci-sleep').value;
  d.sleepHours = sh === '' ? null : Math.max(0, Math.min(16, Number(sh)));
  d.gratitude = $$('.grat').map((i) => i.value.trim());
  d.note = $('#ci-note').value.trim();
  const k = d.date;
  delete d.date;
  d.ts = Date.now();
  S.checkins[k] = d;
  save();
  toast('Збережено. Дякуємо, що дбаєте про себе 💚');
  go(k === todayKey() ? 'home' : 'day/' + k);
};
ACTIONS.delcheckin = () => {
  if (!confirm('Видалити цей запис?')) return;
  delete S.checkins[UI.draft.date];
  save();
  go('home');
};

function viewDay(k) {
  const e = S.checkins[k];
  if (!e) return `<p class="empty">Запису за ${fmtDate(k)} немає.</p><button class="btn primary" data-go="checkin/${k}">Додати</button>`;
  const acts = (e.activities || []).map((id) => ACTIVITIES.find((a) => a.id === id)?.t).filter(Boolean);
  return `<button class="btn small" data-go="history">← Усі записи</button><h1 style="margin-top:12px">${fmtDateY(k)}</h1>
  <div class="card"><div class="grid2">
    <div class="stat"><b>${moodEmoji(e.mood)} ${e.mood}/10</b><small>настрій</small></div>
    <div class="stat"><b>${e.energy}/10</b><small>енергія</small></div>
    <div class="stat"><b>${e.anxiety}/10</b><small>тривога</small></div>
    <div class="stat"><b>${e.stress}/10</b><small>стрес</small></div>
  </div><p style="margin-top:12px">🌙 Сон: <b>${e.sleepHours ?? '—'}</b> год, якість <b>${e.sleepQuality ?? '—'}</b>/5</p></div>
  ${e.emotions?.length ? `<div class="card"><h3>Емоції</h3><div class="chips">${e.emotions.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>` : ''}
  ${acts.length ? `<div class="card"><h3>Події дня</h3><div class="chips">${acts.map((x) => `<span class="chip">${x}</span>`).join('')}</div></div>` : ''}
  ${(e.gratitude || []).some(Boolean) ? `<div class="card"><h3>🙏 Вдячність</h3><ul>${e.gratitude.filter(Boolean).map((g) => `<li>${esc(g)}</li>`).join('')}</ul></div>` : ''}
  ${e.note ? `<div class="card"><h3>Нотатки</h3><p style="white-space:pre-wrap">${esc(e.note)}</p></div>` : ''}
  <button class="btn" data-go="checkin/${k}">✏️ Редагувати</button>`;
}

function viewHistory() {
  const keys = Object.keys(S.checkins).sort().reverse();
  if (!keys.length) return `<h1>Усі записи</h1><div class="empty"><div class="big-emoji">📓</div><p>Поки що записів немає.</p><button class="btn primary" data-go="checkin">Перший чек-ін</button></div>`;
  return `<h1>Усі записи</h1><div class="row" style="margin-bottom:12px"><button class="btn small" data-go="checkin/${addDays(todayKey(), -1)}">+ Заповнити пропущений день</button></div>
  <div class="card"><ul class="list">${keys.map((k) => {
    const e = S.checkins[k];
    return `<li class="link-card" data-go="day/${k}"><span>${moodEmoji(e.mood)} <b>${fmtDateY(k)}</b><br><small>${(e.note || (e.emotions || []).join(', ')).slice(0, 70) || '—'}</small></span>
      <span class="muted" style="white-space:nowrap">${e.mood} · ${e.energy} · ${e.anxiety}</span></li>`;
  }).join('')}</ul><small class="muted">Настрій · енергія · тривога</small></div>`;
}

/* ---------- Тести ---------- */
function viewTests() {
  let h = `<h1>Методики оцінки</h1><p class="muted">Валідовані скринінгові опитувальники, які використовують психологи та лікарі в усьому світі. Вони не ставлять діагноз, але допомагають помітити зміни й вчасно звернутися по допомогу.</p>`;
  for (const t of Object.values(TESTS)) {
    const l = lastTest(t.id);
    const b = l ? band(t, l.score) : null;
    const dueIn = l ? t.every - daysBetween(l.date, todayKey()) : 0;
    h += `<div class="card link-card" data-go="test/${t.id}"><div class="card-head"><h3>${t.name} · ${t.title}</h3><span class="muted">${t.items.length} пит.</span></div>
      <p class="muted" style="margin-bottom:6px">${t.about}</p>
      ${l ? `<div class="row"><span class="level lv${b.level}">${l.score}${t.unit || ''} · ${b.label}</span><small class="muted">${fmtDate(l.date)} · ${dueIn > 0 ? `наступний через ${dueIn} ${plural(dueIn, 'день', 'дні', 'днів')}` : 'час повторити'}</small></div>` : '<small class="muted">Ще не проходили</small>'}
    </div>`;
  }
  const hist = S.tests.slice().sort((a, b) => b.ts - a.ts);
  if (hist.length) {
    h += `<div class="card"><h3>Історія результатів</h3><ul class="list">${hist.slice(0, 30).map((r) => {
      const t = TESTS[r.testId]; const b = band(t, r.score);
      return `<li class="link-card" data-go="result/${r.id}"><span><b>${t.name}</b> <small class="muted">${fmtDateY(r.date)}</small></span><span class="level lv${b.level}">${r.score}${t.unit || ''}</span></li>`;
    }).join('')}</ul></div>`;
  }
  return h;
}

function viewTest(id) {
  const t = TESTS[id];
  if (!t) return '<p>Методику не знайдено.</p>';
  UI.test = { id, answers: Array(t.items.length).fill(null), pre: t.pre ? null : true };
  const inline = t.options.length <= 2;
  let h = `<button class="btn small" data-go="tests">← Методики</button><h1 style="margin-top:12px">${t.name}: ${t.title}</h1><p class="muted">${t.about}</p>
    <div class="progress"><i id="tprog" style="width:0"></i></div>`;
  if (t.pre) {
    h += `<div class="card"><p class="q-text">${t.pre}</p><div class="opts inline">
      <button class="opt" data-act="pre" data-v="1" aria-pressed="false">Так</button><button class="opt" data-act="pre" data-v="0" aria-pressed="false">Ні</button></div></div>`;
  }
  h += `<div id="tbody" ${t.pre ? 'hidden' : ''}><div class="card"><p><b>${t.period}</b></p>
    ${t.items.map((q, i) => `<div class="q"><div class="q-text"><span class="q-num">${i + 1}.</span>${q}</div>
      <div class="opts ${inline ? 'inline' : ''}">${t.options.map((o) => `<button class="opt" data-act="ans" data-i="${i}" data-v="${o.v}" aria-pressed="false">${o.t}</button>`).join('')}</div></div>`).join('')}
    </div></div>
    <button class="btn primary block" id="tsubmit" data-act="submittest" disabled>Отримати результат</button>
    <p class="muted" style="margin-top:12px"><small>Результат зберігається лише на вашому пристрої.</small></p>`;
  return h;
}
function updateTestProgress() {
  const t = TESTS[UI.test.id];
  const n = UI.test.answers.filter((x) => x !== null).length;
  $('#tprog').style.width = (n / t.items.length) * 100 + '%';
  $('#tsubmit').disabled = UI.test.pre === null || (UI.test.pre && n < t.items.length);
}
ACTIONS.pre = (el) => {
  UI.test.pre = el.dataset.v === '1';
  $$('[data-act=pre]').forEach((b) => b.setAttribute('aria-pressed', b === el));
  $('#tbody').hidden = false;
  $$('#tbody .card').forEach((c) => (c.hidden = !UI.test.pre));
  updateTestProgress();
};
ACTIONS.ans = (el) => {
  const i = Number(el.dataset.i);
  UI.test.answers[i] = Number(el.dataset.v);
  $$(`[data-act=ans][data-i="${i}"]`).forEach((b) => b.setAttribute('aria-pressed', b === el));
  updateTestProgress();
  const next = el.closest('.q').nextElementSibling;
  if (next && UI.test.answers[i + 1] === null) next.scrollIntoView({ behavior: 'smooth', block: 'center' });
};
ACTIONS.submittest = () => {
  const t = TESTS[UI.test.id];
  const answers = UI.test.pre ? UI.test.answers : Array(t.items.length).fill(0);
  const rec = { id: uid(), testId: t.id, date: todayKey(), ts: Date.now(), answers, score: t.score(answers) };
  if (t.pre) rec.pre = UI.test.pre;
  S.tests.push(rec);
  save();
  go('result/' + rec.id);
};

function viewResult(rid) {
  const r = S.tests.find((x) => x.id === rid);
  if (!r) return '<p>Результат не знайдено.</p>';
  const t = TESTS[r.testId];
  const b = band(t, r.score);
  const prev = S.tests.filter((x) => x.testId === r.testId && x.ts < r.ts).sort((a, b2) => b2.ts - a.ts)[0];
  const flag = t.flag ? t.flag(r.answers) : null;
  const pos = (r.score / t.max) * 100;
  let diffTxt = '';
  if (prev) {
    const d = r.score - prev.score;
    const better = t.higherBetter ? d > 0 : d < 0;
    diffTxt = d === 0 ? 'Без змін порівняно з попереднім результатом.' : `<span class="${better ? 'delta-up' : 'delta-down'}">${d > 0 ? '+' : ''}${d}${t.unit || ''}</span> порівняно з ${fmtDate(prev.date)} (${prev.score}${t.unit || ''}) — ${better ? 'покращення' : 'погіршення'}.`;
  }
  const catMap = { phq9: 'mood', gad7: 'anxiety', pss10: 'stress', who5: 'mood', pcptsd5: 'anxiety' };
  const tips = TIPS.filter((x) => x.c === catMap[t.id]).slice(0, 3);
  let h = `<button class="btn small" data-go="tests">← Методики</button>
  <h1 style="margin-top:12px">${t.name}: результат</h1><p class="muted">${fmtDateY(r.date)}</p>`;
  if (flag) h += `<div class="card danger"><p><b>${flag}</b></p><button class="btn primary" data-go="sos">Отримати підтримку зараз</button></div>`;
  if (t.pre && r.pre === false) {
    h += `<div class="card"><p>Ви зазначили, що не переживали травматичних подій, тому подальша оцінка не потрібна.</p></div>`;
  } else {
    h += `<div class="card"><div class="card-head"><h2>${r.score}${t.unit || ''} <small class="muted">з ${t.max}${t.unit || ''}</small></h2><span class="level lv${b.level}">${b.label}</span></div>
      <div class="gauge ${t.higherBetter ? 'rev' : ''}"><i style="left:${pos}%"></i></div>
      <p style="margin-top:12px">${b.text}</p>${diffTxt ? `<p>${diffTxt}</p>` : ''}</div>`;
  }
  const chart = testChart(t.id);
  if (chart) h += `<div class="card"><h3>Динаміка</h3>${chart}</div>`;
  if (b.level >= 2 || flag) {
    h += `<div class="card warn"><h3>Що можна зробити</h3><ul>
      <li>Зверніться до сімейного лікаря — він може надати первинну допомогу та направити до психолога чи психіатра.</li>
      <li>Перелік безкоштовних сервісів психологічної підтримки є на платформі «Ти як?» та на гарячих лініях.</li>
      <li>Покажіть фахівцю звіт із цього застосунку (Налаштування → Звіт для фахівця).</li></ul>
      <button class="btn small" data-go="sos">Контакти допомоги</button></div>`;
  }
  if (tips.length) h += `<div class="card"><h3>Корисні кроки</h3>${tips.map((x) => `<p><b>${x.t}.</b> ${x.b}</p>`).join('')}<button class="btn small" data-act="tipcat" data-c="${catMap[t.id]}">Більше порад</button></div>`;
  h += `<details class="card"><summary>Ваші відповіді</summary><ol>${t.items.map((q, i) => `<li>${q} — <b>${t.options.find((o) => o.v === r.answers[i])?.t ?? '—'}</b></li>`).join('')}</ol></details>
  <div class="row" style="justify-content:space-between"><button class="btn danger small" data-act="deltest" data-id="${r.id}">Видалити результат</button><button class="btn primary" data-go="home">Готово</button></div>
  <p class="muted" style="margin-top:12px"><small>Скринінг не є діагнозом. Остаточну оцінку може дати лише фахівець.</small></p>`;
  return h;
}
ACTIONS.deltest = (el) => {
  if (!confirm('Видалити цей результат?')) return;
  S.tests = S.tests.filter((x) => x.id !== el.dataset.id);
  save();
  go('tests');
};

/* ---------- Аналіз ---------- */
function viewStats() {
  const days = UI.period;
  const list = entries(days);
  const prev = entries(days, addDays(todayKey(), -days));
  let h = `<h1>Аналіз</h1><div class="row" style="justify-content:space-between;margin-bottom:12px">
    <div class="seg">${[7, 30, 90].map((d) => `<button data-act="period" data-v="${d}" aria-pressed="${d === days}">${d} днів</button>`).join('')}</div>
    <button class="btn small" data-act="report">🖨 Звіт</button></div>`;
  if (list.length < 2) {
    return h + `<div class="empty"><div class="big-emoji">📈</div><p>Для аналізу потрібно хоча б кілька записів за цей період. Робіть чек-іни щодня — і тут з’являться графіки, закономірності та висновки.</p><button class="btn primary" data-go="checkin">Зробити чек-ін</button></div>`;
  }
  const tile = (m) => {
    const v = mavg(list, m), p = mavg(prev, m);
    let d = '';
    if (p != null && prev.length >= 2) {
      const diff = v - p; const good = METRICS[m].good === 'high' ? diff > 0 : diff < 0;
      if (Math.abs(diff) >= 0.1) d = `<small class="${good ? 'delta-up' : 'delta-down'}">${diff > 0 ? '▲' : '▼'} ${r1(Math.abs(diff))}</small>`;
    }
    return `<div class="stat"><b>${r1(v)}</b><small>${METRICS[m].t}</small> ${d}</div>`;
  };
  h += `<div class="card"><div class="grid2" style="grid-template-columns:repeat(4,1fr);gap:6px">${Object.keys(METRICS).map(tile).join('')}</div>
    <p class="muted" style="margin:8px 0 0"><small>Середні значення за ${days} днів (${list.length} ${plural(list.length, 'запис', 'записи', 'записів')}). Стрілка — зміна порівняно з попереднім періодом.</small></p></div>`;

  h += `<div class="card"><h3>Динаміка</h3>${lineChart(days, UI.metrics)}
    <div class="legend">${Object.entries(METRICS).map(([k, m]) => `<button data-act="metric" data-v="${k}" aria-pressed="${UI.metrics.includes(k)}"><i style="background:${m.c}"></i>${m.t}</button>`).join('')}</div></div>`;

  const ins = insights(days);
  h += `<div class="card"><h3>🔎 Закономірності</h3>${ins.length ? ins.map(([i, t]) => `<div class="insight"><span>${i}</span><div>${t}</div></div>`).join('') : '<p class="muted">Поки замало даних для висновків. Зазвичай перші закономірності помітні після 10–14 записів.</p>'}</div>`;

  const ws = list.filter((e) => e.sleepHours != null);
  h += `<div class="card"><h3>🌙 Сон</h3><div class="grid3">
    <div class="stat"><b>${r1(mavg(ws, 'sleepHours'))}</b><small>год у середньому</small></div>
    <div class="stat"><b>${r1(mavg(list, 'sleepQuality'))}/5</b><small>якість</small></div>
    <div class="stat"><b>${ws.filter((e) => e.sleepHours < 6).length}</b><small>ночей &lt; 6 год</small></div></div></div>`;

  const imp = activityImpact(list);
  if (imp.length) {
    const mx = Math.max(1, ...imp.map((a) => Math.abs(a.diff)));
    h += `<div class="card"><h3>Що впливає на настрій</h3><p class="muted"><small>Різниця середнього настрою в дні з подією та без неї.</small></p><div class="bars">${imp.map((a) => {
      const w = (Math.abs(a.diff) / mx) * 50;
      return `<div class="bar-row"><span>${a.t}</span><div class="bar-track"><i style="left:${a.diff >= 0 ? 50 : 50 - w}%;width:${w}%;background:${a.diff >= 0 ? 'var(--ok)' : 'var(--danger)'}"></i><i style="left:50%;width:1px;background:var(--muted)"></i></div><b>${a.diff > 0 ? '+' : ''}${r1(a.diff)}</b></div>`;
    }).join('')}</div></div>`;
  }

  const emo = {};
  list.forEach((e) => (e.emotions || []).forEach((x) => (emo[x] = (emo[x] || 0) + 1)));
  const top = Object.entries(emo).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (top.length) {
    const pos = list.flatMap((e) => e.emotions || []).filter((x) => POSITIVE_EMOTIONS.has(x)).length;
    const all = list.flatMap((e) => e.emotions || []).length;
    h += `<div class="card"><h3>Емоції</h3><p class="muted"><small>Позитивних — ${Math.round((pos / all) * 100)}% від усіх відмічених.</small></p><div class="bars">${top.map(([k, n]) =>
      `<div class="bar-row"><span>${esc(k)}</span><div class="bar-track"><i style="left:0;width:${(n / top[0][1]) * 100}%;background:${POSITIVE_EMOTIONS.has(k) ? 'var(--c-mood)' : 'var(--c-anx)'}"></i></div><b>${n}</b></div>`).join('')}</div></div>`;
  }

  const wd = weekdayAvg(list);
  if (list.length >= 7) {
    h += `<div class="card"><h3>Настрій за днями тижня</h3><div class="bars">${wd.map((w) =>
      `<div class="bar-row"><span>${w.name}</span><div class="bar-track"><i style="left:0;width:${w.v ? (w.v / 10) * 100 : 0}%;background:${w.v ? moodColor(w.v) : 'transparent'}"></i></div><b>${r1(w.v)}</b></div>`).join('')}</div></div>`;
  }

  h += calendarCard();

  const tested = Object.keys(TESTS).filter((id) => S.tests.filter((x) => x.testId === id).length >= 2);
  for (const id of tested) h += `<div class="card"><h3>${TESTS[id].name} · ${TESTS[id].title}</h3>${testChart(id)}</div>`;
  return h;
}
ACTIONS.period = (el) => { UI.period = Number(el.dataset.v); route(); };
ACTIONS.metric = (el) => {
  const m = el.dataset.v, i = UI.metrics.indexOf(m);
  if (i >= 0) { if (UI.metrics.length > 1) UI.metrics.splice(i, 1); } else UI.metrics.push(m);
  route();
};

function calendarCard() {
  const now = new Date();
  if (!UI.calMonth) UI.calMonth = [now.getFullYear(), now.getMonth()];
  const [y, m] = UI.calMonth;
  const first = new Date(y, m, 1), daysIn = new Date(y, m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  let cells = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map((d) => `<div class="h">${d}</div>`).join('');
  for (let i = 0; i < offset; i++) cells += '<div style="background:none"></div>';
  for (let d = 1; d <= daysIn; d++) {
    const k = `${y}-${pad(m + 1)}-${pad(d)}`, e = S.checkins[k];
    cells += `<div class="${e ? 'has' : ''} ${k === todayKey() ? 'today' : ''}" ${e ? `style="background:${moodColor(e.mood)};cursor:pointer" data-go="day/${k}" title="Настрій ${e.mood}"` : ''}>${d}</div>`;
  }
  return `<div class="card"><div class="card-head"><h3>Календар настрою</h3><div class="row">
    <button class="btn small" data-act="cal" data-v="-1" aria-label="Попередній місяць">‹</button><b style="min-width:110px;text-align:center">${MONTHS_N[m]} ${y}</b>
    <button class="btn small" data-act="cal" data-v="1" aria-label="Наступний місяць">›</button></div></div><div class="cal">${cells}</div></div>`;
}
ACTIONS.cal = (el) => {
  let [y, m] = UI.calMonth; m += Number(el.dataset.v);
  if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
  UI.calMonth = [y, m];
  route();
};

/* Звіт для фахівця */
ACTIONS.report = () => {
  const days = 30, list = entries(days);
  let r = `<h2>Звіт про психологічний стан</h2><p>Період: ${fmtDateY(addDays(todayKey(), -(days - 1)))} — ${fmtDateY(todayKey())}. Записів: ${list.length}.</p>
  <h3>Середні показники (1–10)</h3><p>Настрій: ${r1(mavg(list, 'mood'))}; енергія: ${r1(mavg(list, 'energy'))}; тривога: ${r1(mavg(list, 'anxiety'))}; стрес: ${r1(mavg(list, 'stress'))}; сон: ${r1(mavg(list, 'sleepHours'))} год, якість ${r1(mavg(list, 'sleepQuality'))}/5.</p>
  <h3>Результати методик</h3><table><tr><th>Дата</th><th>Методика</th><th>Бал</th><th>Інтерпретація</th></tr>
  ${S.tests.slice().sort((a, b) => b.ts - a.ts).slice(0, 20).map((x) => { const t = TESTS[x.testId]; return `<tr><td>${fmtDateY(x.date)}</td><td>${t.name}</td><td>${x.score}${t.unit || ''}</td><td>${band(t, x.score).label}${t.flag && t.flag(x.answers) ? ' (!) п. 9 > 0' : ''}</td></tr>`; }).join('')}</table>
  <h3>Закономірності</h3><ul>${insights(days).map(([, t]) => `<li>${t}</li>`).join('') || '<li>Недостатньо даних</li>'}</ul>
  <h3>Щоденні записи</h3><table><tr><th>Дата</th><th>Настр.</th><th>Енерг.</th><th>Трив.</th><th>Стрес</th><th>Сон</th><th>Емоції</th><th>Нотатки</th></tr>
  ${list.slice().reverse().map((e) => `<tr><td>${fmtDate(e.date)}</td><td>${e.mood}</td><td>${e.energy}</td><td>${e.anxiety}</td><td>${e.stress}</td><td>${e.sleepHours ?? ''}</td><td>${esc((e.emotions || []).join(', '))}</td><td>${esc(e.note || '')}</td></tr>`).join('')}</table>
  <p><small>Сформовано застосунком Maple. Скринінгові методики не є діагнозом.</small></p>`;
  let el = $('#report');
  if (!el) { el = document.createElement('div'); el.id = 'report'; el.className = 'report'; document.body.appendChild(el); }
  el.innerHTML = r;
  window.print();
};

/* ---------- Поради ---------- */
function viewTips() {
  const rec = recommendedCats();
  let h = `<h1>Поради</h1>`;
  if (rec.length) {
    h += `<div class="card soft"><h3>✨ Для вас зараз</h3><p class="muted"><small>На основі ваших записів за тиждень та останніх тестів.</small></p>
      ${rec.slice(0, 3).map((r) => `<p><b>${TIP_CATS[r.c].icon} ${TIP_CATS[r.c].t}</b> <small class="muted">— ${r.why}</small></p>
        ${TIPS.filter((x) => x.c === r.c).slice(0, 2).map((x) => `<p>• <b>${x.t}.</b> ${x.b} ${x.tool ? `<a href="#/${x.tool}">Спробувати →</a>` : ''}</p>`).join('')}`).join('')}</div>`;
  }
  h += `<div class="chips" style="margin-bottom:12px"><button class="chip" data-act="tipf" data-c="all" aria-pressed="${UI.tipCat === 'all'}">Усі</button>
    ${Object.entries(TIP_CATS).map(([k, c]) => `<button class="chip" data-act="tipf" data-c="${k}" aria-pressed="${UI.tipCat === k}">${c.icon} ${c.t}</button>`).join('')}</div>`;
  const list = TIPS.filter((x) => UI.tipCat === 'all' || x.c === UI.tipCat);
  h += list.map((x) => `<div class="card"><small class="muted">${TIP_CATS[x.c].icon} ${TIP_CATS[x.c].t}</small><h3 style="margin-top:4px">${x.t}</h3><p style="margin:0">${x.b}</p>
    ${x.tool ? `<button class="btn small" style="margin-top:10px" data-go="${x.tool}">Спробувати</button>` : ''}</div>`).join('');
  h += `<div class="card warn"><h3>Коли варто звернутися до фахівця</h3><ul style="margin:0;padding-left:20px">
    <li>пригнічений настрій або втрата інтересу тримаються понад 2 тижні;</li><li>тривога, панічні атаки чи безсоння заважають працювати й спілкуватися;</li>
    <li>ви частіше вдаєтеся до алкоголю чи інших речовин, щоб упоратися;</li><li>з’являються думки про смерть або самоушкодження — у цьому разі <a href="#/sos">звертайтеся одразу</a>.</li></ul></div>`;
  return h;
}
ACTIONS.tipf = (el) => { UI.tipCat = el.dataset.c; route(); };

/* ---------- Інструменти ---------- */
function viewTools() {
  const tools = [
    ['breath', '🫁', 'Дихальні вправи', 'Кероване дихання з анімацією: 4-7-8, квадратне, резонансне.'],
    ['ground', '🖐', 'Заземлення 5-4-3-2-1', 'Швидко повертає в теперішній момент під час тривоги чи паніки.'],
    ['thought', '📝', 'Щоденник думок (КПТ)', 'Розберіть складну ситуацію та знайдіть збалансований погляд.'],
    ['joy', '🎈', 'Банк приємних справ', 'Поведінкова активація: маленькі дії, що повертають енергію.'],
    ['safety', '🛟', 'План безпеки', 'Ваш особистий план на випадок кризи. Заповнюйте, коли вам відносно добре.'],
    ['sos', '☎️', 'Термінова допомога', 'Гарячі лінії та що робити в гострому стані.'],
  ];
  return `<h1>Інструменти</h1>${tools.map(([r, i, t, d]) => `<div class="card link-card row" data-go="${r}" style="flex-wrap:nowrap"><div class="big-emoji">${i}</div><div><b>${t}</b><br><small class="muted">${d}</small></div></div>`).join('')}
  ${S.thoughts.length ? `<button class="btn" data-go="thoughts">🗂 Мої записи думок (${S.thoughts.length})</button>` : ''}`;
}

/* Дихання */
let BR = null;
function stopBreath() { if (BR) { clearTimeout(BR.t); clearInterval(BR.c); BR = null; } }
function viewBreath() {
  return `<button class="btn small" data-go="tools">← Інструменти</button><h1 style="margin-top:12px">Дихання</h1>
  <div class="card"><div class="field"><label for="bp">Техніка</label><select id="bp">${Object.entries(BREATH_PATTERNS).map(([k, p]) => `<option value="${k}">${p.t}</option>`).join('')}</select>
    <small class="muted" id="bpd">${BREATH_PATTERNS.box.d}</small></div>
    <div class="field"><label for="bdur">Тривалість</label><select id="bdur"><option value="1">1 хвилина</option><option value="3" selected>3 хвилини</option><option value="5">5 хвилин</option><option value="10">10 хвилин</option></select></div>
    <div class="breath-wrap"><div class="breath-circle" id="bc"><span id="bl">Готові?</span><small id="bn"></small></div></div>
    <p class="muted" id="bleft" style="text-align:center"></p>
    <button class="btn primary block" data-act="breath" id="bbtn">Почати</button></div>
  <p class="muted"><small>Дихайте через ніс, животом. Якщо паморочиться в голові — поверніться до звичайного дихання.</small></p>`;
}
viewBreath.after = () => { $('#bp').addEventListener('change', (e) => { $('#bpd').textContent = BREATH_PATTERNS[e.target.value].d; }); };
ACTIONS.breath = () => {
  if (BR) { stopBreath(); $('#bbtn').textContent = 'Почати'; $('#bl').textContent = 'Готові?'; $('#bn').textContent = ''; $('#bc').style.transitionDuration = '1s'; $('#bc').style.transform = 'scale(.6)'; $('#bleft').textContent = ''; return; }
  const p = BREATH_PATTERNS[$('#bp').value];
  const end = Date.now() + Number($('#bdur').value) * 60000;
  BR = { i: 0 };
  $('#bbtn').textContent = 'Зупинити';
  const circle = $('#bc');
  const step = () => {
    if (!BR) return;
    if (Date.now() >= end && BR.i % p.steps.length === 0) {
      stopBreath(); $('#bl').textContent = 'Чудово 💚'; $('#bn').textContent = ''; $('#bbtn').textContent = 'Ще раз'; $('#bleft').textContent = 'Помітьте, як змінився ваш стан.'; return;
    }
    const [label, sec, kind] = p.steps[BR.i % p.steps.length];
    circle.style.transitionDuration = sec + 's';
    if (kind === 'in') circle.style.transform = 'scale(1)';
    if (kind === 'out') circle.style.transform = 'scale(.6)';
    $('#bl').textContent = label;
    let n = sec; $('#bn').textContent = n;
    clearInterval(BR.c);
    BR.c = setInterval(() => { n--; if (n > 0) $('#bn').textContent = n; const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); $('#bleft').textContent = left ? `Залишилось ${Math.floor(left / 60)}:${pad(left % 60)}` : 'Завершуємо цикл…'; }, 1000);
    BR.i++;
    BR.t = setTimeout(step, sec * 1000);
  };
  step();
};

/* Заземлення */
const GROUND = [
  ['👀', '5 речей, які ви БАЧИТЕ', 'Повільно огляньтеся. Назвіть їх уголос або подумки: колір, форма, деталі.'],
  ['✋', '4 речі, яких можете ТОРКНУТИСЯ', 'Відчуйте текстуру одягу, поверхню столу, вагу тіла на стільці.'],
  ['👂', '3 звуки, які ЧУЄТЕ', 'Далекі й близькі: вентилятор, птахи, власне дихання.'],
  ['👃', '2 запахи, які ВІДЧУВАЄТЕ', 'Якщо не відчуваєте — згадайте улюблені запахи.'],
  ['👅', '1 смак', 'Ковток води, чай, або просто відчуття в роті.'],
];
function viewGround(step) {
  const i = Math.max(0, Math.min(GROUND.length, Number(step) || 0));
  if (i === GROUND.length) return `<h1>Заземлення</h1><div class="card soft" style="text-align:center"><div class="big-emoji">🌿</div><h2>Ви тут і зараз</h2><p>Зробіть повільний вдих і довгий видих. Як ви почуваєтеся порівняно з початком?</p>
    <div class="row" style="justify-content:center"><button class="btn" data-go="ground/0">Ще раз</button><button class="btn primary" data-go="tools">Готово</button></div></div>`;
  const [e, t, d] = GROUND[i];
  return `<button class="btn small" data-go="tools">← Інструменти</button><h1 style="margin-top:12px">Заземлення 5-4-3-2-1</h1>
    <div class="progress"><i style="width:${(i / GROUND.length) * 100}%"></i></div>
    <div class="card" style="text-align:center;padding:32px 16px"><div style="font-size:3rem">${e}</div><h2>${t}</h2><p class="muted">${d}</p></div>
    <button class="btn primary block" data-go="ground/${i + 1}">Далі</button>`;
}

/* Щоденник думок (КПТ) */
function viewThought() {
  return `<button class="btn small" data-go="tools">← Інструменти</button><h1 style="margin-top:12px">Щоденник думок</h1>
  <p class="muted">Метод когнітивно-поведінкової терапії. Допомагає відокремити факти від автоматичних думок.</p>
  <div class="card">
    <div class="field"><label for="t-sit">1. Ситуація</label><textarea id="t-sit" placeholder="Що сталося? Де, коли, з ким?"></textarea></div>
    <div class="field"><label for="t-th">2. Автоматична думка</label><textarea id="t-th" placeholder="Що промайнуло в голові? «Я все зіпсував(-ла)…»"></textarea></div>
    <div class="field"><label for="t-em">3. Емоція</label><input type="text" id="t-em" placeholder="тривога, сором, злість…"></div>
    <div class="field"><div class="field-label"><span>Інтенсивність емоції</span><output id="o-ib">70%</output></div><input type="range" id="t-ib" min="0" max="100" step="5" value="70"></div>
  </div>
  <div class="card"><div class="field-label">4. Чи є тут когнітивні викривлення?</div>
    <div class="chips">${DISTORTIONS.map((d) => `<button type="button" class="chip" data-act="dist" data-v="${d.id}" aria-pressed="false" title="${d.d}">${d.t}</button>`).join('')}</div>
    <details style="margin-top:8px"><summary><small>Що це означає?</small></summary>${DISTORTIONS.map((d) => `<p style="margin:4px 0"><small><b>${d.t}</b> — ${d.d}</small></p>`).join('')}</details>
  </div>
  <div class="card">
    <div class="field"><label for="t-for">5. Докази «за» цю думку</label><textarea id="t-for" placeholder="Лише факти, а не відчуття"></textarea></div>
    <div class="field"><label for="t-ag">6. Докази «проти»</label><textarea id="t-ag" placeholder="Що суперечить думці? Що б сказав друг?"></textarea></div>
    <div class="field"><label for="t-alt">7. Збалансована думка</label><textarea id="t-alt" placeholder="Більш реалістичний погляд на ситуацію"></textarea></div>
    <div class="field"><div class="field-label"><span>Інтенсивність емоції тепер</span><output id="o-ia">40%</output></div><input type="range" id="t-ia" min="0" max="100" step="5" value="40"></div>
  </div>
  <button class="btn primary block" data-act="savethought">Зберегти</button>`;
}
viewThought.after = () => {
  UI.dist = [];
  for (const id of ['ib', 'ia']) $('#t-' + id).addEventListener('input', (e) => { $('#o-' + id).textContent = e.target.value + '%'; });
};
ACTIONS.dist = (el) => {
  const i = UI.dist.indexOf(el.dataset.v);
  if (i >= 0) UI.dist.splice(i, 1); else UI.dist.push(el.dataset.v);
  el.setAttribute('aria-pressed', i < 0);
};
ACTIONS.savethought = () => {
  const v = (id) => $('#t-' + id).value.trim();
  if (!v('sit') && !v('th')) { toast('Опишіть хоча б ситуацію або думку'); return; }
  S.thoughts.unshift({ id: uid(), date: todayKey(), sit: v('sit'), th: v('th'), em: v('em'), ib: Number(v('ib')), dist: UI.dist.slice(), for: v('for'), ag: v('ag'), alt: v('alt'), ia: Number(v('ia')) });
  save();
  toast('Запис збережено');
  go('thoughts');
};
function viewThoughts() {
  if (!S.thoughts.length) return `<h1>Записи думок</h1><p class="empty">Поки порожньо.</p><button class="btn primary" data-go="thought">Новий запис</button>`;
  const freq = {};
  S.thoughts.forEach((t) => t.dist.forEach((d) => (freq[d] = (freq[d] || 0) + 1)));
  const topD = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d]) => DISTORTIONS.find((x) => x.id === d)?.t);
  const drop = avg(S.thoughts.map((t) => t.ib - t.ia));
  return `<button class="btn small" data-go="tools">← Інструменти</button><h1 style="margin-top:12px">Записи думок</h1>
  <div class="card soft"><p style="margin:0">Середнє зниження інтенсивності емоції після роботи з думкою: <b>${Math.round(drop)}%</b>.${topD.length ? ` Найчастіші викривлення: <b>${topD.join(', ')}</b>.` : ''}</p></div>
  <button class="btn primary" data-go="thought" style="margin-bottom:12px">+ Новий запис</button>
  ${S.thoughts.map((t) => `<details class="card"><summary>${fmtDate(t.date)} · ${esc((t.th || t.sit).slice(0, 60))}</summary>
    <p><b>Ситуація:</b> ${esc(t.sit)}</p><p><b>Думка:</b> ${esc(t.th)}</p><p><b>Емоція:</b> ${esc(t.em)} — ${t.ib}% → ${t.ia}%</p>
    ${t.dist.length ? `<p><b>Викривлення:</b> ${t.dist.map((d) => DISTORTIONS.find((x) => x.id === d)?.t).join(', ')}</p>` : ''}
    ${t.for ? `<p><b>За:</b> ${esc(t.for)}</p>` : ''}${t.ag ? `<p><b>Проти:</b> ${esc(t.ag)}</p>` : ''}${t.alt ? `<p><b>Збалансована думка:</b> ${esc(t.alt)}</p>` : ''}
    <button class="btn danger small" data-act="delthought" data-id="${t.id}">Видалити</button></details>`).join('')}`;
}
ACTIONS.delthought = (el) => { if (!confirm('Видалити запис?')) return; S.thoughts = S.thoughts.filter((t) => t.id !== el.dataset.id); save(); route(); };

/* Банк приємних справ */
function viewJoy() {
  const done = S.joyDone[todayKey()] || [];
  return `<button class="btn small" data-go="tools">← Інструменти</button><h1 style="margin-top:12px">Банк приємних справ</h1>
  <p class="muted">Коли настрій низький, мотивація з’являється <b>після</b> дії. Оберіть одну маленьку справу — навіть без бажання.</p>
  <div class="card soft" style="text-align:center"><p id="joypick" style="font-size:1.2rem;font-weight:700;min-height:1.5em">🎲</p><button class="btn primary" data-act="joyrand">Випадкова справа</button></div>
  <div class="card"><h3>Сьогодні зроблено: ${done.length}</h3><ul class="list">${S.joy.map((j, i) => `<li><label class="row" style="flex:1;cursor:pointer"><input type="checkbox" data-act="joydone" data-i="${i}" ${done.includes(j) ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)"> ${esc(j)}</label>
    <button class="btn small" data-act="joydel" data-i="${i}" aria-label="Видалити">✕</button></li>`).join('')}</ul>
    <div class="row" style="margin-top:10px;flex-wrap:nowrap"><input type="text" id="joynew" placeholder="Своя справа…"><button class="btn" data-act="joyadd">Додати</button></div></div>`;
}
ACTIONS.joyrand = () => { const j = S.joy[Math.floor(Math.random() * S.joy.length)]; $('#joypick').textContent = j || 'Додайте справи до списку'; };
ACTIONS.joydone = (el) => {
  const k = todayKey(), j = S.joy[Number(el.dataset.i)];
  const arr = S.joyDone[k] || (S.joyDone[k] = []);
  setTimeout(() => {
    if (el.checked) { if (!arr.includes(j)) arr.push(j); } else arr.splice(arr.indexOf(j), 1);
    save(); route();
  });
};
ACTIONS.joyadd = () => { const v = $('#joynew').value.trim(); if (v) { S.joy.push(v); save(); route(); } };
ACTIONS.joydel = (el) => { S.joy.splice(Number(el.dataset.i), 1); save(); route(); };

/* План безпеки */
const SAFETY_FIELDS = [
  ['signs', '1. Мої тривожні сигнали', 'Думки, настрої, ситуації, які показують, що мені стає гірше'],
  ['self', '2. Що я можу зробити сам(-а), щоб заспокоїтися', 'Прогулянка, душ, музика, дихання, молитва…'],
  ['places', '3. Люди та місця, які відволікають', 'Куди можна піти, з ким побути поруч'],
  ['people', '4. Кого я можу попросити про допомогу', 'Імена та телефони близьких'],
  ['pros', '5. Фахівці та служби', 'Мій психолог, лікар, гарячі лінії'],
  ['env', '6. Як зробити середовище безпечнішим', 'Що прибрати, кому віддати на зберігання'],
  ['reasons', '7. Заради чого я живу', 'Люди, мрії, цінності, тварини, справи'],
];
function viewSafety() {
  return `<button class="btn small" data-go="tools">← Інструменти</button><h1 style="margin-top:12px">План безпеки</h1>
  <p class="muted">Методика Стенлі–Браун. Заповніть, коли вам відносно спокійно — у кризі думати важко, а план підкаже наступний крок.</p>
  <div class="card">${SAFETY_FIELDS.map(([k, t, p]) => `<div class="field"><label for="sf-${k}">${t}</label><textarea id="sf-${k}" placeholder="${p}">${esc(S.safety[k] || '')}</textarea></div>`).join('')}</div>
  <div class="card"><h3>Мої контакти довіри</h3><ul class="list">${S.contacts.map((c, i) => `<li><span>${esc(c.name)}</span><span class="row"><a class="btn small" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">📞 ${esc(c.phone)}</a><button class="btn small" data-act="delcontact" data-i="${i}" aria-label="Видалити">✕</button></span></li>`).join('')}</ul>
    <div class="grid2" style="margin-top:8px"><input type="text" id="cn" placeholder="Ім’я"><input type="text" id="cp" placeholder="Телефон" inputmode="tel"></div>
    <button class="btn small" data-act="addcontact" style="margin-top:8px">+ Додати контакт</button></div>
  <button class="btn primary block" data-act="savesafety">Зберегти план</button>`;
}
ACTIONS.savesafety = () => { for (const [k] of SAFETY_FIELDS) S.safety[k] = $('#sf-' + k).value.trim(); save(); toast('План збережено'); };
ACTIONS.addcontact = () => {
  const n = $('#cn').value.trim(), p = $('#cp').value.trim();
  if (!n || !p) { toast('Вкажіть ім’я та телефон'); return; }
  ACTIONS.savesafety(); S.contacts.push({ name: n, phone: p }); save(); route();
};
ACTIONS.delcontact = (el) => { ACTIONS.savesafety(); S.contacts.splice(Number(el.dataset.i), 1); save(); route(); };

/* SOS */
function viewSos() {
  const plan = SAFETY_FIELDS.filter(([k]) => S.safety[k]);
  return `<h1>Термінова допомога</h1>
  <div class="card danger"><p style="margin:0"><b>Якщо є загроза вашому життю чи життю іншої людини — телефонуйте 112 або 103.</b> Якщо можете — не залишайтеся наодинці: попросіть когось побути поруч.</p></div>
  ${S.contacts.length ? `<div class="card"><h3>Мої контакти довіри</h3>${S.contacts.map((c) => `<div class="hotline"><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">📞 ${esc(c.phone)}</a><div>${esc(c.name)}</div></div>`).join('')}</div>` : ''}
  <div class="card"><h3>Гарячі лінії (Україна)</h3>${HOTLINES.map((x) => `<div class="hotline"><a href="tel:${x.n.split('/')[0].replace(/\s/g, '')}">${x.n}</a><div><b>${x.t}</b><br><small class="muted">${x.d}</small></div></div>`).join('')}
    <p class="muted" style="margin-top:8px"><small>Номери та графік роботи ліній можуть змінюватися — збережіть кілька контактів і перевіряйте їх на офіційних сайтах.</small></p></div>
  <div class="card"><h3>Прямо зараз</h3><ol style="margin:0;padding-left:20px">
    <li>Зробіть 5 повільних вдихів з довгим видихом. <a href="#/breath">Дихання →</a></li>
    <li>Назвіть 5 речей, які бачите навколо. <a href="#/ground">Заземлення →</a></li>
    <li>Умийтеся холодною водою або потримайте лід у руках.</li>
    <li>Напишіть або зателефонуйте комусь, кому довіряєте.</li>
    <li>Відкладіть важливі рішення: гострий стан минає, навіть якщо зараз здається інакше.</li></ol></div>
  ${plan.length ? `<div class="card soft"><h3>Мій план безпеки</h3>${plan.map(([k, t]) => `<p><b>${t}</b><br><span style="white-space:pre-wrap">${esc(S.safety[k])}</span></p>`).join('')}</div>`
    : '<button class="btn" data-go="safety">🛟 Скласти план безпеки</button>'}`;
}

/* ---------- Налаштування, нагадування, дані ---------- */
function viewSettings() {
  const s = S.settings;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const permTxt = { granted: '✅ дозволено', denied: '⛔ заборонено в налаштуваннях браузера', default: 'ще не запитано', unsupported: 'не підтримуються цим браузером' }[perm];
  return `<button class="btn small" data-go="home">← Назад</button><h1 style="margin-top:12px">Налаштування</h1>
  <div class="card"><h2>🔔 Щоденне нагадування</h2>
    <label class="toggle"><span>Нагадувати про чек-ін</span><input type="checkbox" id="rem-on" ${s.reminderOn ? 'checked' : ''}></label>
    <div class="field"><label for="rem-time">Час</label><input type="time" id="rem-time" value="${s.reminderTime}"></div>
    <p class="muted"><small>Сповіщення браузера: ${permTxt}. Нагадування спрацює, якщо застосунок відкритий або встановлений на головний екран (Chrome/Edge/Android). Найнадійніший спосіб на будь-якому пристрої, включно з iPhone, — додати щоденну подію в календар:</small></p>
    <div class="row"><button class="btn small" data-act="ics">📅 Додати в календар (.ics)</button><button class="btn small" data-act="testnotif">Перевірити сповіщення</button></div>
  </div>
  <div class="card"><h2>🎨 Тема</h2><div class="seg">${[['auto', 'Системна'], ['light', 'Світла'], ['dark', 'Темна']].map(([k, t]) => `<button data-act="theme" data-v="${k}" aria-pressed="${s.theme === k}">${t}</button>`).join('')}</div></div>
  <div class="card"><h2>📤 Дані</h2><p class="muted"><small>Усі дані зберігаються лише у цьому браузері на вашому пристрої та нікуди не надсилаються. Регулярно робіть резервну копію.</small></p>
    <div class="row"><button class="btn small" data-act="export">Резервна копія (JSON)</button><button class="btn small" data-act="csv">Таблиця (CSV)</button>
    <label class="btn small" style="cursor:pointer">Відновити з копії<input type="file" id="imp" accept="application/json,.json" hidden></label>
    <button class="btn small" data-act="report">🖨 Звіт для фахівця</button></div>
    <hr style="border:0;border-top:1px solid var(--border);margin:16px 0">
    <button class="btn danger small" data-act="wipe">Видалити всі дані</button></div>
  <div class="card"><h2>ℹ️ Про застосунок</h2><p class="muted"><small>Maple — щоденник для самоспостереження. Він не замінює консультацію психолога, психотерапевта чи лікаря. Методики PHQ-9, GAD-7, WHO-5, PSS-10, PC-PTSD-5 є скринінговими та вільно доступні для некомерційного використання.</small></p></div>`;
}
viewSettings.after = () => {
  $('#rem-on').addEventListener('change', async (e) => {
    if (e.target.checked && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    S.settings.reminderOn = e.target.checked;
    save();
    registerPeriodic();
    toast(e.target.checked ? `Нагадування о ${S.settings.reminderTime}` : 'Нагадування вимкнено');
    route();
  });
  $('#rem-time').addEventListener('change', (e) => { S.settings.reminderTime = e.target.value || '20:00'; S.settings.lastNotified = ''; save(); toast('Час збережено'); });
  $('#imp').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result);
        if (!d || typeof d.checkins !== 'object') throw new Error('bad');
        if (!confirm('Замінити поточні дані даними з копії?')) return;
        const base = DEFAULT_STATE();
        S = { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
        save(); applyTheme(); toast('Дані відновлено'); go('home');
      } catch (err) { toast('Не вдалося прочитати файл'); }
    };
    rd.readAsText(f);
  });
};
ACTIONS.theme = (el) => { S.settings.theme = el.dataset.v; save(); applyTheme(); route(); };
ACTIONS.export = () => download(`maple-backup-${todayKey()}.json`, JSON.stringify(S, null, 2));
ACTIONS.csv = () => {
  const head = ['date', 'mood', 'energy', 'anxiety', 'stress', 'sleepHours', 'sleepQuality', 'emotions', 'activities', 'gratitude', 'note'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = Object.keys(S.checkins).sort().map((k) => { const e = S.checkins[k]; return [k, e.mood, e.energy, e.anxiety, e.stress, e.sleepHours, e.sleepQuality, (e.emotions || []).join('; '), (e.activities || []).join('; '), (e.gratitude || []).filter(Boolean).join('; '), e.note].map(q).join(','); });
  download(`maple-${todayKey()}.csv`, '﻿' + [head.join(','), ...rows].join('\n'), 'text/csv');
};
ACTIONS.wipe = () => {
  if (!confirm('Видалити ВСІ записи, тести та налаштування? Це неможливо скасувати.')) return;
  if (!confirm('Ви впевнені? Рекомендуємо спершу зробити резервну копію.')) return;
  S = DEFAULT_STATE(); save(); applyTheme(); toast('Дані видалено'); go('home');
};
ACTIONS.ics = () => {
  const [hh, mm] = S.settings.reminderTime.split(':');
  const d = new Date(); const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const url = location.href.split('#')[0] + '#/checkin';
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Maple//UA', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:maple-daily-${Date.now()}@maple`, `DTSTAMP:${day}T000000Z`, `DTSTART:${day}T${hh}${mm}00`, `DTEND:${day}T${hh}${pad((Number(mm) + 5) % 60)}00`,
    'RRULE:FREQ=DAILY', 'SUMMARY:🍁 Maple: щоденний чек-ін', `DESCRIPTION:Як ви сьогодні? Відмітьте настрій\\, сон і емоції: ${url}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Час для чек-іну в Maple', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download('maple-reminder.ics', ics, 'text/calendar');
};
ACTIONS.testnotif = async () => {
  if (!('Notification' in window)) { toast('Сповіщення не підтримуються'); return; }
  if (Notification.permission !== 'granted') await Notification.requestPermission();
  if (Notification.permission === 'granted') notify('Maple 🍁', 'Так виглядатиме нагадування про чек-ін.'); else toast('Дозвіл на сповіщення не надано');
};

function applyTheme() {
  const t = S.settings.theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
}

/* ---------- Нагадування ---------- */
async function notify(title, body) {
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'maple-daily', data: { url: '#/checkin' } };
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch (e) { toast(body); }
}
function reminderDue() {
  const s = S.settings, t = todayKey();
  if (!s.reminderOn || S.checkins[t] || s.lastNotified === t) return false;
  const [h, m] = s.reminderTime.split(':').map(Number);
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
}
function checkReminder() {
  if (!reminderDue()) return;
  S.settings.lastNotified = todayKey();
  save();
  if ('Notification' in window && Notification.permission === 'granted') notify('Як ви сьогодні? 🍁', 'Знайдіть 1 хвилину для щоденного чек-іну.');
  else if (document.visibilityState === 'visible') toast('🔔 Час для щоденного чек-іну');
}
/* Передаємо service worker’у мінімальний стан для фонових нагадувань */
async function syncReminderState() {
  if (!('caches' in window)) return;
  try {
    const c = await caches.open('maple-state');
    const st = { on: S.settings.reminderOn, time: S.settings.reminderTime, done: Object.keys(S.checkins).sort().pop() || '', notified: S.settings.lastNotified };
    await c.put('state.json', new Response(JSON.stringify(st), { headers: { 'Content-Type': 'application/json' } }));
  } catch (e) { /* ігноруємо */ }
}
async function registerPeriodic() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return;
    if (S.settings.reminderOn) await reg.periodicSync.register('maple-daily', { minInterval: 60 * 60 * 1000 });
    else await reg.periodicSync.unregister('maple-daily');
  } catch (e) { /* немає дозволу або підтримки */ }
}

/* ---------- Старт ---------- */
applyTheme();
route();
syncReminderState();
setInterval(checkReminder, 30000);
setTimeout(checkReminder, 1500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkReminder(); if ((location.hash || '#/home').startsWith('#/home')) route(); } });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(() => registerPeriodic()).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'notified') { S.settings.lastNotified = e.data.date; save(); } });
}
