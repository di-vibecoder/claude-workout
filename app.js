(function () {
  'use strict';

  const { EXERCISES, GROUPS, EQUIP } = window.WORKOUT_DATA;
  const BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
  const START_IDS = ['foot-ball', 'chest-ball'];
  const ROTATING = ['upper', 'middle', 'lower'];
  const POOLS = Object.fromEntries(ROTATING.map((g) => [g, EXERCISES.filter((e) => e.group === g).map((e) => e.id)]));

  const WORK = 60, REST = 15, PREP = 5, SIDE_AT = 30;
  const $ = (id) => document.getElementById(id);

  // ======================= Сховище =======================
  const KEY = 'rozminka.v1';
  const store = (() => {
    let data;
    try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { data = {}; }
    data.done = data.done || {};
    data.settings = Object.assign({ voice: true, sound: true }, data.settings);
    return {
      data,
      save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) { /* приватний режим */ } },
    };
  })();

  // ======================= Дати =======================
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return r; };
  const dayIndex = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 1)) / 864e5) + 600;

  // ======================= Комбінація вправ на день =======================
  // Для кожної групи вправи йдуть по черзі з перемішаного «кола»; нове коло перемішується заново,
  // і його початок не збігається з кінцем попереднього — тож вправи не повторюються кілька днів поспіль.
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function baseRound(g, r) {
    const arr = POOLS[g].slice();
    const rand = rng(hash(`${g}:${r}`));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  // Перші GAP вправ нового кола не можуть бути серед останніх GAP попереднього,
  // тож одна вправа повторюється щонайменше через GAP+1 позицію (≈ 3 дні).
  const GAP = 8;
  const rounds = {};
  function round(g, r) {
    const list = rounds[g] || (rounds[g] = []);
    for (let i = list.length; i <= r; i++) {
      const arr = baseRound(g, i);
      if (i === 0) { list.push(arr); continue; }
      const tail = new Set(list[i - 1].slice(-GAP));
      const fresh = arr.filter((x) => !tail.has(x));
      const head = fresh.slice(0, GAP);
      const headSet = new Set(head);
      list.push(head.concat(arr.filter((x) => !headSet.has(x))));
    }
    return list[r];
  }
  const itemAt = (g, pos) => { const N = POOLS[g].length; return round(g, Math.floor(pos / N))[pos % N]; };
  const countFor = (gi, D) => (gi === D % 3 ? 2 : 3);
  function consumed(gi, D) {
    let n = Math.floor(D / 3) * 8;
    for (let k = 0; k < D % 3; k++) n += countFor(gi, k);
    return n;
  }
  function planFor(date) {
    const D = dayIndex(date);
    const z = D % 3;
    let others = [0, 1, 2].filter((i) => i !== z);
    if (Math.floor(D / 3) % 2) others = others.reverse();
    const seq = [others[0], others[1], z, others[0], others[1], z, others[0], others[1]];
    const pos = [0, 1, 2].map((gi) => consumed(gi, D));
    const ids = seq.map((gi) => itemAt(ROTATING[gi], pos[gi]++));
    return START_IDS.concat(ids).map((id) => BY_ID[id]);
  }

  // Власний порядок вправ на сьогодні (перші дві, з м'ячиком, завжди на місці)
  const FIXED = START_IDS.length;
  function todayPlan(date) {
    const plan = planFor(date);
    const saved = store.data.order;
    if (!saved || saved.date !== keyOf(date)) return plan;
    const rest = plan.slice(FIXED);
    const ids = rest.map((e) => e.id);
    if (saved.ids.length !== ids.length || !saved.ids.every((id) => ids.includes(id))) return plan;
    return plan.slice(0, FIXED).concat(saved.ids.map((id) => BY_ID[id]));
  }
  function moveExercise(date, from, to) {
    const plan = todayPlan(date);
    if (from < FIXED || to < FIXED || to >= plan.length) return;
    const [ex] = plan.splice(from, 1);
    plan.splice(to, 0, ex);
    store.data.order = { date: keyOf(date), ids: plan.slice(FIXED).map((e) => e.id) };
    store.save();
  }
  function resetOrder() {
    delete store.data.order;
    store.save();
  }

  // ======================= Стрік =======================
  const isDone = (d) => !!store.data.done[keyOf(d)];
  function currentStreak(today = new Date()) {
    let d = isDone(today) ? today : addDays(today, -1);
    let n = 0;
    while (isDone(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  function bestStreak() {
    const keys = Object.keys(store.data.done).sort();
    let best = 0, run = 0, prev = null;
    for (const k of keys) {
      const [y, m, d] = k.split('-').map(Number);
      const cur = new Date(y, m - 1, d);
      run = prev && keyOf(addDays(prev, 1)) === k ? run + 1 : 1;
      best = Math.max(best, run);
      prev = cur;
    }
    return best;
  }
  function markDone(date) {
    const k = keyOf(date);
    if (!store.data.done[k]) { store.data.done[k] = true; store.save(); }
  }
  function plural(n, forms) {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return forms[0];
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return forms[1];
    return forms[2];
  }
  const daysWord = (n) => plural(n, ['день', 'дні', 'днів']);

  // ======================= Звук і голос =======================
  let audioCtx = null;
  function unlockAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (_) { audioCtx = null; }
  }
  function beep(freq = 880, dur = 0.12, vol = 0.25) {
    if (!store.data.settings.sound || !audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  const synth = window.speechSynthesis;
  let ukVoice = null;
  function pickVoice() {
    if (!synth) return;
    const voices = synth.getVoices();
    ukVoice = voices.find((v) => /^uk/i.test(v.lang)) || null;
  }
  if (synth) {
    pickVoice();
    if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', pickVoice);
  }
  function speak(text, force) {
    if (!synth || (!store.data.settings.voice && !force)) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'uk-UA';
    if (ukVoice) u.voice = ukVoice;
    u.rate = 1;
    synth.speak(u);
  }

  // ======================= Утримання екрана =======================
  let wakeLock = null;
  async function lockScreen() {
    try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { wakeLock = null; }
  }
  function unlockScreen() { try { wakeLock && wakeLock.release(); } catch (_) { /* */ } wakeLock = null; }

  // ======================= Допоміжне =======================
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${pad(Math.max(0, s % 60))}`;
  function tagsFor(ex) {
    const wrap = el('div', 'tags');
    wrap.appendChild(el('span', `tag g-${ex.group}`, GROUPS[ex.group].name));
    if (ex.equip) wrap.appendChild(el('span', 'tag', EQUIP[ex.equip]));
    wrap.appendChild(el('span', 'tag', ex.level));
    if (ex.sides) wrap.appendChild(el('span', 'tag', '2 сторони'));
    return wrap;
  }
  function stepsList(ex) {
    const ol = el('ol', 'steps');
    for (const s of ex.steps) ol.appendChild(el('li', null, s));
    return ol;
  }
  function exItem(ex, idx, noOpen) {
    const b = el(noOpen ? 'div' : 'button', 'item');
    if (idx != null) b.appendChild(el('div', 'idx', String(idx)));
    const th = el('div', 'thumb');
    th.appendChild(Figure.create(ex));
    b.appendChild(th);
    const meta = el('div', 'meta');
    meta.appendChild(el('div', 'name', ex.name));
    meta.appendChild(tagsFor(ex));
    b.appendChild(meta);
    if (!noOpen) b.addEventListener('click', () => openExercise(ex));
    return b;
  }

  // ======================= Шторка =======================
  const sheet = $('sheet'), backdrop = $('sheet-backdrop');
  function openSheet(build) {
    sheet.innerHTML = '';
    sheet.appendChild(el('div', 'grab'));
    build(sheet);
    const close = el('button', 'close', 'Закрити');
    close.addEventListener('click', closeSheet);
    sheet.appendChild(close);
    sheet.classList.remove('hidden');
    backdrop.classList.remove('hidden');
    sheet.scrollTop = 0;
    requestAnimationFrame(() => { sheet.classList.add('show'); backdrop.classList.add('show'); });
  }
  function closeSheet() {
    sheet.classList.remove('show');
    backdrop.classList.remove('show');
    setTimeout(() => { sheet.classList.add('hidden'); backdrop.classList.add('hidden'); sheet.innerHTML = ''; }, 250);
  }
  backdrop.addEventListener('click', closeSheet);

  function openExercise(ex) {
    openSheet((s) => {
      const fw = el('div', 'fig-wrap');
      fw.appendChild(Figure.animate(ex));
      s.appendChild(fw);
      s.appendChild(el('h2', null, ex.name));
      s.appendChild(tagsFor(ex));
      s.appendChild(stepsList(ex));
      if (ex.tip) s.appendChild(el('div', 'tip', '💡 ' + ex.tip));
    });
  }

  function toggleRow(title, hint, key, onChange) {
    const row = el('label', 'setting');
    const txt = el('div');
    txt.appendChild(el('div', null, title));
    if (hint) txt.appendChild(el('small', null, hint));
    row.appendChild(txt);
    const sw = el('span', 'switch');
    const inp = document.createElement('input');
    inp.type = 'checkbox';
    inp.checked = !!store.data.settings[key];
    inp.addEventListener('change', () => { store.data.settings[key] = inp.checked; store.save(); onChange && onChange(inp.checked); });
    sw.appendChild(inp);
    sw.appendChild(el('span'));
    row.appendChild(sw);
    return row;
  }

  function openSettings() {
    openSheet((s) => {
      s.appendChild(el('h2', null, 'Налаштування'));
      pickVoice();
      const voiceHint = !synth ? 'Браузер не підтримує озвучення'
        : ukVoice ? `Голос: ${ukVoice.name}` : 'Український голос не знайдено — буде використано стандартний';
      s.appendChild(toggleRow('Озвучувати вправи', voiceHint, 'voice'));
      s.appendChild(toggleRow('Звукові сигнали', 'Відлік останніх 3 секунд і старт вправи', 'sound'));

      const test = el('div', 'setting');
      test.appendChild(el('div', null, 'Перевірити голос'));
      const tb = el('button', 'btn-secondary', '▶︎ Прослухати');
      tb.addEventListener('click', () => { unlockAudio(); beep(660); speak('Далі: катання стопи м\'ячиком', true); });
      test.appendChild(tb);
      s.appendChild(test);

      const reset = el('div', 'setting');
      reset.appendChild(el('div', null, 'Скинути прогрес'));
      const rb = el('button', 'btn-secondary btn-danger', 'Скинути');
      rb.addEventListener('click', () => {
        if (confirm('Видалити всю історію тренувань і стрік?')) {
          store.data.done = {};
          store.save();
          renderToday();
          closeSheet();
        }
      });
      reset.appendChild(rb);
      s.appendChild(reset);

      s.appendChild(el('p', 'note', 'Дані зберігаються лише на цьому телефоні. Щоб голос працював, вимкніть беззвучний режим і зробіть гучність трохи вище.'));
    });
  }
  $('btn-settings').addEventListener('click', openSettings);

  // ======================= Головний екран =======================
  function renderToday() {
    const today = new Date();
    const streak = currentStreak(today);
    $('streak-num').textContent = streak;
    $('streak-label').textContent = `${daysWord(streak)} поспіль`;
    $('flame').classList.toggle('off', streak === 0);
    $('best-num').textContent = Math.max(bestStreak(), streak);

    // календар: 4 тижні, починаючи з понеділка
    const cal = $('cal');
    cal.innerHTML = '';
    for (const d of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']) cal.appendChild(el('div', 'dow', d));
    const dow = (today.getDay() + 6) % 7; // 0 = понеділок
    const first = addDays(today, -dow - 21);
    for (let i = 0; i < 28; i++) {
      const d = addDays(first, i);
      const c = el('div', 'd', String(d.getDate()));
      if (isDone(d)) c.classList.add('done');
      if (keyOf(d) === keyOf(today)) c.classList.add('today');
      if (d > today) c.classList.add('future');
      cal.appendChild(c);
    }

    const dateStr = today.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
    $('today-title').textContent = `Сьогодні, ${dateStr}`;
    $('done-banner').classList.toggle('hidden', !isDone(today));
    $('btn-start').firstChild.textContent = isDone(today) ? 'Повторити розминку' : 'Почати розминку';

    const list = $('today-list');
    list.innerHTML = '';
    const plan = todayPlan(today);
    plan.forEach((ex, i) => {
      const item = exItem(ex, i + 1, reorderMode);
      if (reorderMode) {
        if (i < FIXED) {
          item.classList.add('fixed');
          item.appendChild(el('span', 'lock', '🔒'));
        } else {
          const moves = el('div', 'moves');
          const up = el('button', 'move', '↑');
          const down = el('button', 'move', '↓');
          up.setAttribute('aria-label', 'Вище');
          down.setAttribute('aria-label', 'Нижче');
          up.disabled = i === FIXED;
          down.disabled = i === plan.length - 1;
          up.addEventListener('click', () => { moveExercise(today, i, i - 1); renderToday(); });
          down.addEventListener('click', () => { moveExercise(today, i, i + 1); renderToday(); });
          moves.appendChild(up);
          moves.appendChild(down);
          item.appendChild(moves);
        }
      }
      list.appendChild(item);
    });
    if (reorderMode) {
      const changed = !!store.data.order && store.data.order.date === keyOf(today);
      const bar = el('div', 'reorder-bar');
      bar.appendChild(el('span', null, 'Перші дві вправи з м\'ячиком завжди на початку'));
      if (changed) {
        const rb = el('button', 'btn-secondary', 'Як було');
        rb.addEventListener('click', () => { resetOrder(); renderToday(); });
        bar.appendChild(rb);
      }
      list.appendChild(bar);
    }
    const rbtn = $('btn-reorder');
    rbtn.textContent = reorderMode ? 'Готово' : 'Змінити порядок';
    rbtn.classList.toggle('active', reorderMode);
    renderedDay = keyOf(today);
  }
  let renderedDay = null;
  let reorderMode = false;
  $('btn-reorder').addEventListener('click', () => { reorderMode = !reorderMode; renderToday(); });

  // ======================= Бібліотека =======================
  let libFilter = 'all';
  function renderLibrary() {
    const chips = $('lib-chips');
    chips.innerHTML = '';
    const opts = [['all', 'Усі'], ['start', 'Старт'], ['upper', 'Верх'], ['middle', 'Центр'], ['lower', 'Низ'], ['equip', 'З інвентарем']];
    for (const [k, label] of opts) {
      const c = el('button', 'chip' + (k === libFilter ? ' active' : ''), label);
      c.addEventListener('click', () => { libFilter = k; renderLibrary(); });
      chips.appendChild(c);
    }
    const items = EXERCISES.filter((e) => libFilter === 'all' || (libFilter === 'equip' ? !!e.equip : e.group === libFilter));
    $('lib-count').textContent = `${items.length}`;
    const list = $('lib-list');
    list.innerHTML = '';
    let lastGroup = null;
    for (const ex of items) {
      if (ex.group !== lastGroup && libFilter !== 'equip') {
        const t = el('div', 'section-title');
        t.appendChild(el('h2', null, GROUPS[ex.group].name));
        t.appendChild(el('span', null, GROUPS[ex.group].full));
        list.appendChild(t);
        lastGroup = ex.group;
      }
      list.appendChild(exItem(ex));
    }
  }

  // ======================= Вкладки =======================
  $('tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    for (const x of $('tabbar').querySelectorAll('button')) x.classList.toggle('active', x === b);
    const tab = b.dataset.tab;
    $('view-today').classList.toggle('hidden', tab !== 'today');
    $('view-library').classList.toggle('hidden', tab !== 'library');
    $('btn-start').classList.toggle('hidden', tab !== 'today');
    if (tab === 'library') renderLibrary();
    window.scrollTo(0, 0);
  });

  // ======================= Тренування =======================
  let W = null; // стан поточного тренування

  function buildSteps(list) {
    const steps = [{ type: 'prep', dur: PREP, ex: list[0], n: 0 }];
    list.forEach((ex, i) => {
      steps.push({ type: 'work', dur: WORK, ex, n: i });
      if (i < list.length - 1) steps.push({ type: 'rest', dur: REST, ex: list[i + 1], n: i + 1 });
    });
    let t = 0;
    for (const s of steps) { s.start = t; t += s.dur; }
    return { steps, total: t };
  }

  function startWorkout() {
    unlockAudio();
    if (synth) { synth.cancel(); synth.speak(new SpeechSynthesisUtterance(' ')); } // «розблокування» голосу в iOS
    const date = new Date();
    const list = todayPlan(date);
    const { steps, total } = buildSteps(list);
    W = { date, list, steps, total, startAt: performance.now(), pausedAt: null, idx: -1, timer: 0, beeped: -1, sideCued: false, counted: false };

    const segs = $('w-segs');
    segs.innerHTML = '';
    list.forEach(() => { const i = el('i'); i.appendChild(el('b')); segs.appendChild(i); });

    $('workout').classList.remove('hidden', 'paused');
    setPauseIcon(false);
    document.body.style.overflow = 'hidden';
    lockScreen();
    tick();
    W.timer = setInterval(tick, 200);
  }

  const now = () => performance.now();
  const elapsed = () => ((W.pausedAt != null ? W.pausedAt : now()) - W.startAt) / 1000;

  function tick() {
    if (!W) return;
    const e = elapsed();
    if (e >= W.total) { finishWorkout(true); return; }
    let idx = W.steps.findIndex((s) => e >= s.start && e < s.start + s.dur);
    if (idx < 0) idx = 0;
    if (idx !== W.idx) enterStep(idx);
    const s = W.steps[idx];
    const inStep = e - s.start;
    const left = Math.ceil(s.dur - inStep);
    $('w-time').textContent = s.type === 'work' ? fmt(left) : String(left);
    $('w-total').textContent = fmt(Math.ceil(W.total - e));

    // прогрес
    const segs = $('w-segs').children;
    for (let i = 0; i < segs.length; i++) {
      segs[i].classList.toggle('done', i < s.n);
      segs[i].firstChild.style.width = i === s.n && s.type === 'work' ? `${(inStep / s.dur) * 100}%` : '0';
    }

    if (W.pausedAt != null) return;
    // зміна сторони
    if (s.type === 'work' && s.ex.sides && !W.sideCued && inStep >= SIDE_AT) {
      W.sideCued = true;
      beep(660, 0.15);
      speak(s.ex.cue || 'Змініть сторону');
      $('w-sub').textContent = '↔ ' + (s.ex.cue || 'Змініть сторону');
    }
    // відлік останніх 3 секунд
    if (left <= 3 && left >= 1 && W.beeped !== left) {
      W.beeped = left;
      beep(left === 1 ? 990 : 740, 0.1, 0.2);
    }
  }

  function enterStep(idx) {
    W.idx = idx;
    W.beeped = -1;
    W.sideCued = false;
    const s = W.steps[idx];
    const ex = s.ex;
    const wk = $('workout');

    const phase = $('w-phase');
    phase.className = 'phase' + (s.type === 'work' ? '' : ' ' + s.type);
    phase.textContent = s.type === 'work' ? 'ВПРАВА' : s.type === 'rest' ? 'ВІДПОЧИНОК' : 'ПРИГОТУЙТЕСЯ';
    $('w-count').textContent = `${s.n + 1} / ${W.list.length}`;

    const fig = $('w-fig');
    fig.innerHTML = '';
    const svg = Figure.animate(ex);
    Figure.setPaused(svg, W.pausedAt != null);
    fig.appendChild(svg);

    $('w-name').textContent = (s.type === 'work' ? '' : 'Далі: ') + ex.name;
    $('w-sub').textContent = s.type === 'work'
      ? (ex.sides ? `На 0:30 — ${(ex.cue || 'змініть сторону').toLowerCase()}` : (ex.equip ? EQUIP[ex.equip] : ''))
      : (ex.equip ? `Підготуйте: ${EQUIP[ex.equip]}` : '');

    const st = $('w-steps');
    st.innerHTML = '';
    st.appendChild(stepsList(ex));
    st.scrollTop = 0;

    if (W.pausedAt != null) return;
    if (s.type === 'prep') {
      speak(`Приготуйтеся. Перша вправа: ${ex.name}`);
    } else if (s.type === 'rest') {
      beep(520, 0.25);
      speak(`Відпочинок. Далі: ${ex.name}`);
    } else {
      beep(1040, 0.3, 0.3);
      if (!W.counted) { W.counted = true; markDone(W.date); }
      speak(s.n === 0 ? 'Починаємо!' : 'Почали!');
    }
    wk.classList.toggle('is-rest', s.type !== 'work');
  }

  function seekTo(stepIdx) {
    const target = W.steps[Math.max(0, Math.min(stepIdx, W.steps.length - 1))];
    const ref = W.pausedAt != null ? W.pausedAt : now();
    W.startAt = ref - target.start * 1000;
    W.idx = -1; // примусово оновити крок
    if (synth) synth.cancel();
    tick();
  }

  function setPauseIcon(paused) {
    $('w-pause-icon').innerHTML = paused ? '<path d="M7 4v16l13-8z"/>' : '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>';
    $('w-pause').setAttribute('aria-label', paused ? 'Продовжити' : 'Пауза');
  }
  function togglePause() {
    if (!W) return;
    unlockAudio();
    const svg = $('w-fig').firstChild;
    if (W.pausedAt == null) {
      W.pausedAt = now();
      if (synth) synth.cancel();
      Figure.setPaused(svg, true);
    } else {
      W.startAt += now() - W.pausedAt;
      W.pausedAt = null;
      Figure.setPaused(svg, false);
    }
    $('workout').classList.toggle('paused', W.pausedAt != null);
    setPauseIcon(W.pausedAt != null);
  }

  $('w-pause').addEventListener('click', togglePause);
  $('w-next').addEventListener('click', () => {
    if (!W) return;
    const cur = W.steps[W.idx];
    // наступна — це початок наступної вправи (відпочинок пропускаємо)
    let i = W.idx + 1;
    if (cur.type === 'work') {
      while (i < W.steps.length && W.steps[i].type !== 'work') i++;
      if (i >= W.steps.length) { finishWorkout(true); return; }
    }
    seekTo(i);
  });
  $('w-prev').addEventListener('click', () => {
    if (!W) return;
    const cur = W.steps[W.idx];
    const inStep = elapsed() - cur.start;
    if (cur.type === 'work' && inStep > 3) { seekTo(W.idx); return; }
    let i = W.idx - 1;
    while (i > 0 && W.steps[i].type !== 'work') i--;
    seekTo(Math.max(0, i));
  });
  $('w-close').addEventListener('click', () => {
    if (!W) return;
    const msg = W.counted ? 'Завершити розминку? Сьогоднішній день уже зараховано 🔥' : 'Завершити розминку?';
    if (confirm(msg)) finishWorkout(false);
  });

  function finishWorkout(completed) {
    if (!W) return;
    clearInterval(W.timer);
    const counted = W.counted;
    W = null;
    unlockScreen();
    $('workout').classList.add('hidden');
    $('w-fig').innerHTML = '';
    document.body.style.overflow = '';
    renderToday();
    if (completed || counted) {
      if (completed) { beep(880, 0.15); setTimeout(() => beep(1175, 0.3), 160); }
      speak(completed ? 'Розминку завершено. Молодець!' : 'День зараховано.');
      const n = currentStreak();
      $('finish').querySelector('h2').textContent = completed ? 'Розминку завершено!' : 'День зараховано!';
      $('finish-text').textContent = `Стрік: ${n} ${daysWord(n)} поспіль 🔥`;
      $('finish').classList.remove('hidden');
    } else if (synth) {
      synth.cancel();
    }
  }
  $('finish-ok').addEventListener('click', () => $('finish').classList.add('hidden'));
  $('btn-start').addEventListener('click', startWorkout);

  // Повернення в застосунок: оновити дату й утримання екрана
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (W) { lockScreen(); tick(); } else if (renderedDay !== keyOf(new Date())) renderToday();
  });

  renderToday();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // для перевірки в консолі
  window.__rozminka = { planFor, currentStreak };
})();
