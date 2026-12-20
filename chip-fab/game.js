// ナノ町工場: screens, time, sound and saving. The rules live in engine.js.
(function () {
  'use strict';

  const E = window.FabEngine;
  const S = window.FabSprites;
  const A = window.FabAudio;
  const N = window.FabNotes;
  const KEY = 'chip-fab-save-v2';
  const SETTINGS = 'chip-fab-settings';
  const SPEEDS = [0, 400, 160, 50]; // milliseconds per day
  const params = new URLSearchParams(location.search);

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (v) => `${Math.round(v * 100)}%`;
  const num = (v) => Math.round(v).toLocaleString('ja-JP');

  // Money is kept in 億円 (100 million yen).
  function money(v, plus) {
    const a = Math.abs(v);
    const sign = v < 0 ? '−' : plus && v > 0 ? '+' : '';
    if (a >= 10000) return `${sign}${(a / 10000).toFixed(2)}兆円`;
    if (a >= 100) return `${sign}${num(a)}億円`;
    if (a >= 1) return `${sign}${a.toFixed(1)}億円`;
    if (a >= 0.00005) return `${sign}${num(a * 10000)}万円`;
    return '0円';
  }
  const yen = (v) => (v >= 100 ? `${num(v)}円` : `${v}円`);
  function dateText(day, withDay = true) {
    const d = E.dateOf(day);
    return `${d.year}年目 ${d.month}月${withDay ? `${d.day}日` : ''}`;
  }
  const monthEnd = (day) => {
    const d = E.dateOf(day - 1);
    return `${d.year}年目 ${d.month}月末`;
  };
  const fitMark = (f) => ['×', '△', '○', '◎'][f] || '×';

  // ---- state ----
  let s = null;
  const settings = Object.assign({ sound: true, music: true, speed: 1 }, readJSON(SETTINGS));
  let speed = settings.speed || 1;
  let sheet = null;
  const ui = { staff: 'list', orders: 'offers', invest: 'lines', biz: 'pl', type: null, node: null, market: null, seenOffer: 0, seenCand: 0, noteOpen: null };
  const modals = [];
  let modalOpen = false;
  let acc = 0;
  let last = 0;
  let hudAt = 0;
  let scene = null;
  let shipBatch = 0;
  let lotSound = 0;

  function readJSON(key) {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS, JSON.stringify(Object.assign(settings, { speed })));
    } catch {
      // Private mode: settings simply are not kept.
    }
  }
  function saveGame() {
    if (!s || s.over) return;
    try {
      localStorage.setItem(KEY, E.save(s));
    } catch {
      toast('この端末には保存できませんでした', true);
    }
  }
  function loadGame() {
    try {
      const text = localStorage.getItem(KEY);
      return text ? E.load(text) : null;
    } catch {
      return null;
    }
  }

  // ---- sound ----
  function sfx(name) {
    A.play(name);
  }
  function unlockAudio() {
    A.configure({ sound: settings.sound, music: settings.music && !!s });
  }
  document.addEventListener('pointerdown', unlockAudio, { capture: true });
  document.addEventListener('keydown', unlockAudio, { capture: true });

  // ---- pictures ----
  const imgCache = new Map();
  function personImg(look, pose) {
    const key = `${look.hair}-${look.skin}-${look.shirt}-${pose}`;
    if (!imgCache.has(key)) imgCache.set(key, S.person(look, pose).toDataURL());
    return imgCache.get(key);
  }
  const icon = (name) => S.icon(name, 3);

  // ---- toast and floaters ----
  let toastTimer = 0;
  function toast(text, bad) {
    const t = $('toast');
    t.textContent = text;
    t.className = `toast${bad ? ' bad' : ''}`;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }
  const floatSlots = {};
  function floater(text, where, cls) {
    if (!scene) return;
    const p = scene.spot(where);
    const now = performance.now();
    const recent = (floatSlots[where] = (floatSlots[where] || []).filter((t) => now - t < 1300));
    const k = recent.length % 4;
    recent.push(now);
    const el = document.createElement('span');
    el.className = `floater ${cls || ''}`;
    el.textContent = text;
    el.style.left = `${(p.x + (Math.random() - 0.5) * 0.12) * 100}%`;
    el.style.top = `${(p.y + k * 0.1) * 100}%`;
    $('floaters').appendChild(el);
    setTimeout(() => el.remove(), 1500);
  }

  // ---- log ----
  function log(text, cls) {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    li.innerHTML = `<time>${esc(dateText(s.day))}</time>${esc(text)}`;
    const list = $('log');
    list.prepend(li);
    while (list.children.length > 40) list.lastChild.remove();
    s.log = s.log || [];
    s.log.unshift({ day: s.day, text, cls });
    if (s.log.length > 40) s.log.length = 40;
  }
  function restoreLog() {
    const list = $('log');
    list.innerHTML = '';
    for (const e of (s.log || []).slice().reverse()) {
      const li = document.createElement('li');
      if (e.cls) li.className = e.cls;
      li.innerHTML = `<time>${esc(dateText(e.day))}</time>${esc(e.text)}`;
      list.prepend(li);
    }
  }

  // ---- modals ----
  function modal(opts) {
    modals.push(opts);
    if (!modalOpen) nextModal();
  }
  function nextModal() {
    const layer = $('layer');
    const old = layer.querySelector('.modal-back');
    if (old) old.remove();
    const m = modals.shift();
    if (!m) {
      modalOpen = false;
      return;
    }
    modalOpen = true;
    const back = document.createElement('div');
    back.className = 'modal-back';
    const buttons = (m.buttons || [{ label: 'OK' }]).map((b, i) => `<button class="btn ${b.cls || ''}" data-mb="${i}">${b.label}</button>`).join('');
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${m.art ? `<img class="art px ${m.artCls || ''}" alt="" src="${m.art}">` : ''}
      <h2 id="mt">${m.title}</h2>${m.html || ''}${buttons}</div>`;
    back.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mb]');
      if (b) {
        const def = (m.buttons || [{}])[+b.dataset.mb];
        if (def.sound !== false) sfx(def.sound || 'close');
        nextModal();
        if (def.act) def.act();
        renderAll();
        return;
      }
      const t = e.target.closest('[data-act]');
      if (t) handleAct(t);
    });
    layer.appendChild(back);
    const first = back.querySelector('[data-mb]');
    if (first) first.focus({ preventScroll: true });
  }

  // ---- terms (glossary links) ----
  const term = (key, label) => `<button class="term" data-act="note" data-key="${key}">${esc(label || N.byKey[key].title)}</button>`;
  function noteHtml(n, withShort = true) {
    return `${withShort ? `<p class="note" style="font-weight:700;color:var(--ink)">${esc(n.short)}</p>` : ''}
      <div class="real" style="text-align:left"><b>現実では</b>${n.real.map((r) => `<br>・${esc(r)}`).join('')}</div>
      <div class="real game-note" style="text-align:left"><b>ゲームでは</b><br>${esc(n.game)}</div>
      <p class="note src" style="text-align:left">出典：${n.src.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('、')}</p>`;
  }
  function showNote(key) {
    const n = N.byKey[key];
    if (!n) return;
    modal({ title: esc(n.title), html: noteHtml(n), buttons: [{ label: 'とじる' }] });
  }

  // ---- time ----
  function paused() {
    return !s || s.over || speed === 0 || !!sheet || modalOpen || document.hidden;
  }
  function frame(now) {
    const dt = Math.min(250, now - (last || now));
    last = now;
    if (!paused()) {
      acc += dt;
      let steps = 0;
      while (acc >= SPEEDS[speed] && steps < 8 && !paused()) {
        acc -= SPEEDS[speed];
        step();
        steps++;
      }
      if (steps === 8) acc = 0;
    } else {
      acc = 0;
    }
    if (s && scene) scene.draw(s, now / 1000);
    if (now - hudAt > 200) {
      hudAt = now;
      renderHud();
    }
    requestAnimationFrame(frame);
  }

  function step() {
    const events = E.tick(s);
    for (const ev of events) handle(ev);
    if (shipBatch) {
      floater(`出荷 ${money(shipBatch, true)}`, 'road', 'money');
      scene.ship(performance.now() / 1000);
      sfx('deliver');
      shipBatch = 0;
    }
  }

  function handle(ev) {
    switch (ev.type) {
      case 'levelUp':
        log(`${ev.staff.name}が Lv${ev.staff.lv} に上がった（能力 +${ev.gain}）`, 'good');
        floater('Lv UP!', 'office', 'up');
        if (scene) scene.emote(ev.staff.id, 'star');
        sfx('levelUp');
        break;
      case 'back': {
        const c = E.COURSES[ev.course];
        if (ev.course === 'rest') log(`${ev.staff.name}が休暇から戻った（体力 満タン）`);
        else if (c) log(`${ev.staff.name}が「${c.name}」から戻った（能力 +${ev.gain}）`, 'good');
        break;
      }
      case 'tired':
        log(`${ev.staff.name}がへとへと…。力が半分に。「社員」で休ませよう`, 'bad');
        if (scene) scene.emote(ev.staff.id, 'sweat');
        break;
      case 'lineReady':
        log(`${E.NODES[ev.line.node].name} のラインが動き出した`, 'good');
        sfx('invest');
        break;
      case 'nodeUp': {
        const n = E.NODES[ev.node];
        log(`${n.name} の立ち上げに成功！`, 'good');
        sfx('fanfare');
        modal({
          art: icon('wafer'), title: `${n.name} 立ち上げ成功！`,
          html: `<p>${esc(n.fet)}・${esc(n.litho)}・マスク約${n.masks}層。<br>現実では TSMC が ${n.year}年ごろ量産を始めた世代です。</p>
            <p class="note">はじめは欠陥が多く、歩留まりは低め。量産しながら改善していきます（${term('ramp', '新世代の立ち上げ')}）。ラインは「投資」から。</p>`,
          buttons: [{ label: 'やった！' }],
        });
        break;
      }
      case 'tapeout':
        log(`テープアウト！ マスク代 ${money(E.NODES[ev.project.node].mask)} を払って試作へ`, 'good');
        sfx('tapeout');
        break;
      case 'respin':
        log(`試作品に不具合…マスクを作り直して再試作（マスク代 ${money(E.NODES[ev.project.node].mask)}）`, 'bad');
        sfx('bad');
        break;
      case 'chipDone': {
        const c = ev.chip;
        sfx('fanfare');
        log(`新チップ「${c.model}」が完成！ 性能 ${c.perf}`, 'good');
        modal({
          art: icon('chip'), title: `「${esc(c.model)}」完成！`,
          html: `<div class="big">性能 ${c.perf}</div><p>${esc(E.TYPES[c.type].name)}・${esc(E.NODES[c.node].name)}・${esc(E.MARKETS[c.market].name)}向け<br>チップ面積 ${c.area}mm²${c.spins ? `・作り直し ${c.spins}回` : ''}</p>
            <p class="note">「受注」で、この性能以下を求める商談を受けられます。${E.MARKETS.car.wants[c.type] ? '車載に売るには「開発」で車載認定を。' : ''}</p>`,
          buttons: [{ label: '受注を見る', act: () => openSheet('orders') }, { label: 'あとで', cls: 'sub' }],
        });
        break;
      }
      case 'qualDone':
        log(`「${ev.chip.model}」が車載認定（AEC-Q100 相当）に合格！`, 'good');
        sfx('good');
        break;
      case 'lots':
        if (speed === 1 && performance.now() - lotSound > 1800) {
          lotSound = performance.now();
          sfx('lot');
        }
        break;
      case 'ship':
        shipBatch += ev.value;
        break;
      case 'short': {
        const c = ev.contract;
        log(`${c.customer}への納品が ${pct(ev.rate)} 不足。評判 −${ev.rep}${ev.fee ? `、違約金 ${money(ev.fee)}` : ''}`, 'bad');
        sfx('late');
        break;
      }
      case 'contractDone':
        log(`${ev.contract.customer}との契約が満了しました`);
        break;
      case 'cut':
        log(`在庫調整で${ev.contract.customer}が発注を減らした（月 ${ev.contract.kind === 'own' ? `${ev.contract.qty.toFixed(1)}万個` : `${num(ev.contract.qty)}枚`} に）`, 'news');
        break;
      case 'phase':
        log(`市況が「${E.PHASES[ev.phase].name}」に変わった`, 'news');
        sfx('news');
        toast(`市況：${E.PHASES[ev.phase].name}`);
        break;
      case 'rankUp':
        sfx('rank');
        log(`評判が上がり「${ev.rank.name}」に！`, 'good');
        modal({ art: icon('star'), title: `「${esc(ev.rank.name)}」になった！`, html: '<p>評判が上がると、商談の規模が大きくなり、経験者の応募も増えます。</p>', buttons: [{ label: 'うれしい！' }] });
        break;
      case 'goal':
        sfx('good');
        log(`目標達成：${ev.goal.text}（評判 +5）`, 'good');
        toast(`目標達成！ ${ev.goal.text}`);
        break;
      case 'news':
        log(ev.text, ev.bad ? 'bad' : 'news');
        sfx(ev.bad ? 'bad' : 'news');
        if (ev.kind === 'subsidy') toast('補助金に採択！');
        break;
      case 'decision':
        askDecision();
        break;
      case 'offer': {
        const o = ev.offer;
        log(o.kind === 'own' ? `新しい商談：${o.customer}（${E.MARKETS[o.market].name}向け ${E.TYPES[o.type].short}）` : `新しい商談：${o.customer}（${E.NODES[o.node].name} の製造受託）`);
        break;
      }
      case 'month':
        monthEndUI(ev);
        break;
      default:
        break;
    }
  }

  function askDecision() {
    const p = s.pending;
    if (!p || p.kind !== 'poach') return;
    const person = s.staff.find((x) => x.id === p.staff);
    if (!person) {
      E.decide(s, false);
      return;
    }
    sfx('news');
    modal({
      art: personImg(person.look, 'stand'), artCls: 'tall', title: '引き抜きの話',
      html: `<p>${esc(person.name)}（${esc(E.ROLES[person.role].long)}・Lv${person.lv}）に、よその会社から声がかかっています。</p>
        <p>月給を <b>${money(p.raise)}</b> 上げれば残ってくれそうです。</p>
        <p class="note">${term('talent', '人手不足')}で、技術者の取り合いが続いています。</p>`,
      buttons: [
        { label: `引き留める（月給 +${money(p.raise)}）`, act: () => { E.decide(s, true); log(`${person.name}を昇給で引き留めた`, 'good'); }, sound: 'coin' },
        { label: '送り出す', cls: 'sub', act: () => { E.decide(s, false); log(`${person.name}が退職した`, 'bad'); } },
      ],
    });
  }

  function monthEndUI(ev) {
    const r = ev.report;
    const d = E.dateOf(r.month * E.MONTH);
    sfx('month');
    log(`${d.month}月の締め：売上 ${money(r.sales)}、営業利益 ${money(r.op, true)}、資金 ${money(r.cash)}`, r.op >= 0 ? 'good' : 'bad');
    floater(`${d.month}月 営業利益 ${money(r.op, true)}`, 'office', r.op >= 0 ? 'money' : 'bad');
    if (ev.over) {
      gameOver();
      return;
    }
    if (ev.red > 0) toast(`資金がマイナスです（${ev.red}か月目）。3か月続くと倒産。「経営」で借入を`, true);
    if (r.month % 12 === 11) yearEnd(r.month);
    saveGame();
  }

  function yearEnd(monthIndex) {
    const year = Math.floor(monthIndex / 12) + 1;
    const hs = s.history.slice(-12);
    const sumOf = (k) => hs.reduce((a, h) => a + h[k], 0);
    const rows = [['売上', sumOf('sales')], ['営業利益', sumOf('op')], ['純利益', sumOf('net')], ['設備投資', sumOf('invest')]];
    sfx('fanfare');
    modal({
      art: icon('coin'), title: `第${year}期 決算`,
      html: `<table class="ledger">${rows.map(([k, v]) => `<tr><th>${k}</th><td class="${v < 0 ? 'minus' : ''}">${money(v)}</td></tr>`).join('')}
        <tr class="total"><th>年度末の資金</th><td>${money(s.cash)}</td></tr></table>
        <p class="note">評判 ${Math.round(s.rep)}「${esc(E.rankOf(s.rep).name)}」・社員 ${s.staff.length}人・ライン ${s.lines.length}本・立ち上げ済み ${s.unlocked.map((n) => E.NODES[n].name).join('、')}</p>`,
      buttons: [{ label: `第${year + 1}期へ` }],
    });
  }

  function gameOver() {
    sfx('bad');
    try {
      localStorage.removeItem(KEY);
    } catch {
      // nothing to remove
    }
    modal({
      title: '倒産…',
      html: `<p>現金のマイナスが3か月続き、工場を手放すことになりました。</p>
        <p class="note">${dateText(s.day, false)}・評判 ${Math.round(s.rep)}・チップ ${s.chips.length}種・立ち上げた世代 ${s.unlocked.map((n) => E.NODES[n].name).join('、')}</p>
        <p class="note">${term('depr', '減価償却')}と稼働率がカギ。不況に備えて借入枠と現金を残しておこう。</p>`,
      buttons: [{ label: 'もう一度はじめる', act: () => startNew() }, { label: 'タイトルへ', cls: 'sub', act: () => toTitle() }],
    });
  }

  // ---- HUD and dashboard ----
  function utilNow() {
    let cap = 0;
    let used = 0;
    for (const [n, u] of Object.entries(s.lastUtil)) {
      const c = E.capacity(s, +n);
      cap += c;
      used += u * c;
    }
    return cap ? used / cap : 0;
  }

  function renderHud() {
    if (!s) return;
    $('date').textContent = dateText(s.day);
    $('rankName').textContent = E.rankOf(s.rep).name;
    const cash = $('stCash');
    cash.querySelector('b').textContent = money(s.cash);
    cash.classList.toggle('minus', s.cash < 0);
    $('stRep').querySelector('b').textContent = num(s.rep);
    const u = utilNow();
    $('stUtil').querySelector('b').textContent = pct(u);
    $('stUtil').querySelector('.bar i').style.width = pct(u);
    $('paused').hidden = !(s && !s.over && (speed === 0 || document.hidden) && !sheet && !modalOpen);
    document.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.speed === speed)));
    $('bldg').textContent = scene ? (() => {
      const b = scene.shownBuilding(s);
      return `${E.BUILDINGS[b].name} ${E.linesIn(s, b)}/${E.BUILDINGS[b].slots}本${s.buildings.length > 1 ? ' ▸' : ''}`;
    })() : '';
    const dots = {
      staff: s.staff.some((p) => p.stamina < E.TIRED && !p.away) || s.candidates.some((c) => c.id > ui.seenCand),
      dev: !s.project && s.staff.some((p) => p.role === 'design'),
      orders: s.offers.some((o) => o.id > ui.seenOffer),
      invest: false,
      biz: s.cash < 0,
    };
    document.querySelectorAll('#tabs [data-tab]').forEach((b) => {
      let dot = b.querySelector('.dot');
      if (dots[b.dataset.tab] && !dot) {
        dot = document.createElement('span');
        dot.className = 'dot';
        b.appendChild(dot);
      } else if (!dots[b.dataset.tab] && dot) dot.remove();
      b.setAttribute('aria-expanded', String(sheet === b.dataset.tab));
    });
    renderDash();
  }

  let dashHtml = '';
  function renderDash() {
    const cards = [];
    const g = E.nextGoal(s);
    if (g) cards.push(`<button class="card goal" data-act="goal"><h3><img class="px" alt="" src="${icon('star')}">次の目標</h3><p><b>${esc(g.text)}</b></p><p class="note">${esc(g.hint)}</p></button>`);
    // development
    let dev = '';
    const pr = s.project;
    if (pr) {
      const name = `${E.TYPES[pr.type].short}・${E.NODES[pr.node].name}`;
      if (pr.phase === 'design') {
        const rate = E.designRate(s);
        const left = rate > 0 ? Math.ceil((pr.need - pr.work) / rate) : '?';
        dev = `<p>${esc(name)}を設計中（あと約${left}日）</p><div class="progress"><i style="width:${pct(Math.min(1, pr.work / pr.need))}"></i></div>`;
      } else {
        dev = `<p>${esc(name)}を試作中。試作品まであと ${Math.max(0, pr.until - s.day)}日${pr.spins ? `（作り直し ${pr.spins}回目）` : ''}</p>`;
      }
    } else {
      dev = `<p>開発中のチップはありません。${s.staff.some((p) => p.role === 'design') ? '「開発」から始めよう' : '設計エンジニアを雇おう'}</p>`;
    }
    if (s.bringUp) {
      const b = s.bringUp;
      dev += `<p style="margin-top:4px">${E.NODES[b.node].name} を立ち上げ中</p><div class="progress"><i style="width:${pct(Math.min(1, b.work / b.need))}"></i></div>`;
    }
    const qual = s.chips.find((c) => c.qualifying);
    if (qual) dev += `<p style="margin-top:4px">「${esc(qual.model)}」車載認定の試験中 ${pct(qual.qual / E.QUAL_WORK)}</p>`;
    cards.push(`<button class="card" data-act="open" data-tab="dev"><h3><img class="px" alt="" src="${icon('flask')}">開発</h3>${dev}</button>`);
    // production
    const rows = s.unlocked.filter((n) => s.lines.some((l) => l.node === n)).map((n) => {
      const cap = E.effCap(s, n);
      const com = E.committed(s, n);
      const building = s.lines.filter((l) => l.node === n && l.ready > s.day).length;
      return `<div class="minirow"><span><b>${E.NODES[n].name}</b> ${s.lines.filter((l) => l.node === n && l.ready <= s.day).length}本${building ? `＋工事${building}` : ''}</span><span>契約 ${num(com)}／実質 ${num(cap)}枚/月</span><span>製造 ${E.cycleDays(s, n)}日</span></div>`;
    }).join('');
    const lots = Math.round(s.wip.reduce((a, w) => a + w.wafers, 0) / E.LOT);
    cards.push(`<button class="card" data-act="open" data-tab="orders"><h3><img class="px" alt="" src="${icon('wafer')}">生産（契約 ${s.contracts.length}件・仕掛り ${num(lots)}ロット）</h3>${rows || '<p>稼働中のラインはありません</p>'}</button>`);
    // market
    const m = s.market;
    const trend = E.MARKET_KEYS.map((k) => `<span>${E.MARKETS[k].name.replace('データセンター・AI', 'DC・AI')} ${m.trend[k] >= 1.05 ? '↑' : m.trend[k] <= 0.95 ? '↓' : '→'}</span>`).join('');
    cards.push(`<button class="card" data-act="note" data-key="cycleMarket"><h3><img class="px" alt="" src="${icon('coin')}">市況：${esc(E.PHASES[m.phase].name)}${m.war > 0 ? '・成熟世代が値下げ競争中' : ''}</h3><div class="minirow">${trend}</div></button>`);
    const html = cards.join('');
    if (html !== dashHtml) {
      dashHtml = html;
      $('dash').innerHTML = html;
    }
  }

  // ---- sheets ----
  const TITLES = { staff: '社員', dev: '開発', orders: '受注', invest: '投資', biz: '経営' };
  function openSheet(tab) {
    if (sheet === tab) return;
    sheet = tab;
    if (tab === 'orders') ui.seenOffer = s.offers.reduce((a, o) => Math.max(a, o.id), ui.seenOffer);
    if (tab === 'staff' && ui.staff === 'hire') ui.seenCand = s.candidates.reduce((a, c) => Math.max(a, c.id), ui.seenCand);
    const layer = $('layer');
    let back = layer.querySelector('.sheet-back');
    if (!back) {
      back = document.createElement('div');
      back.className = 'sheet-back';
      back.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle"><header><h2 id="sheetTitle"></h2><button class="close" data-act="close" aria-label="閉じる">×</button></header><div class="body" id="sheetBody"></div></div>';
      back.addEventListener('click', (e) => {
        if (e.target === back) {
          closeSheet();
          return;
        }
        const t = e.target.closest('[data-act]');
        if (t) handleAct(t);
      });
      layer.prepend(back);
    }
    renderSheet(true);
    renderHud();
  }
  function closeSheet() {
    if (!sheet) return;
    sheet = null;
    const back = $('layer').querySelector('.sheet-back');
    if (back) back.remove();
    sfx('close');
    renderHud();
  }
  function renderSheet(top) {
    if (!sheet) return;
    const body = $('sheetBody');
    const y = body.scrollTop;
    $('sheetTitle').textContent = TITLES[sheet];
    body.innerHTML = { staff: staffSheet, dev: devSheet, orders: ordersSheet, invest: investSheet, biz: bizSheet }[sheet]();
    body.scrollTop = top ? 0 : y;
    if (sheet === 'biz' && ui.biz === 'pl') drawChart();
  }
  function renderAll() {
    renderHud();
    if (sheet) renderSheet(false);
  }

  const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, label]) => `<button data-act="seg" data-key="${key}" data-v="${v}" aria-pressed="${ui[key] === v}">${label}</button>`).join('')}</div>`;
  const btn = (label, act, data = {}, opts = {}) => `<button class="btn ${opts.cls || ''}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${opts.disabled ? 'disabled' : ''}>${label}${opts.small ? `<small>${opts.small}</small>` : ''}</button>`;
  const tag = (text, cls) => `<span class="tag ${cls || ''}">${text}</span>`;
  const real = (html) => `<div class="real"><b>現実では</b> ${html}</div>`;

  // -- staff --
  function staffSheet() {
    let html = seg('staff', [['list', `社員 ${s.staff.length}/${E.deskCap(s)}人`], ['hire', `採用（応募 ${s.candidates.length}人）`]]);
    if (ui.staff === 'list') {
      html += '<p class="lead">1人は「中心になる技術者」。オペレーターや交替の人はラインの運転費に含まれています。研修中はその人が仕事を抜けます。</p>';
      for (const p of s.staff) {
        const role = E.ROLES[p.role];
        const need = 20 + p.lv * 10;
        const st = Math.round(p.stamina);
        const stCol = st < E.TIRED ? 'var(--red)' : st < 50 ? '#f0b429' : 'var(--green)';
        const cert = E.nextCert(p);
        const certs = p.certs.map((id) => tag(E.CERTS.find((c) => c.id === id).name, 'good')).join('');
        html += `<div class="item"><div class="head"><img class="px" alt="" src="${personImg(p.look, p.away ? 'walk' : p.stamina < E.TIRED ? 'tired' : 'stand')}">
          <div class="grow"><div class="name">${esc(p.name)}</div><div class="sub">${esc(role.long)}・Lv${p.lv}・能力 <b>${p.skill}</b>・月給 ${money(p.salary)}</div>
          <div class="tags">${p.away ? tag(`${p.course ? esc(E.COURSES[p.course].name) : '検定'}で不在 あと${p.away}日`, 'blue') : ''}${p.stamina < E.TIRED && !p.away ? tag('へとへと（力が半分）', 'bad') : ''}${certs}</div></div></div>
          <div class="meters"><span>体力</span><div class="meter"><i style="width:${st}%;background:${stCol}"></i></div><b>${st}</b>
          <span>経験</span><div class="meter"><i style="width:${Math.min(100, (p.exp / need) * 100)}%;background:var(--purple)"></i></div><b>${Math.floor(p.exp)}/${need}</b></div>
          <p class="note">${esc(role.text)}</p>
          <div class="actions">${btn('研修', 'trainMenu', { id: p.id }, { disabled: !!p.away })}
          ${cert ? btn(`${cert.name}`, 'exam', { id: p.id }, { cls: 'blue', disabled: !!p.away || p.lv < cert.lv, small: p.lv < cert.lv ? `Lv${cert.lv}から` : `合格率 ${pct(Math.max(0.1, Math.min(0.95, 0.35 + (p.skill - cert.skill) / 40)))}` }) : ''}
          ${btn('休暇', 'rest', { id: p.id }, { cls: 'sub', disabled: !!p.away || p.stamina >= 95, small: '4日で全快' })}</div></div>`;
      }
      html += real(`装置エンジニアは海外の実機研修10週間＋OJT 約3か月、分野によっては一人前まで約10年（${term('training', '育成と研修')}）。国の${term('cert', '技能検定')}は実務経験が受検の条件。工場は${term('shift', '交替勤務')}で動いています。`);
    } else {
      html += `<p class="lead">今月の応募者です。応募は毎月入れ替わります。席は建屋ごとに増えます（いま ${s.staff.length}/${E.deskCap(s)}席）。</p>`;
      if (!s.candidates.length) html += '<p class="note">いまは応募がありません。</p>';
      for (const c of s.candidates) {
        const fee = E.hireFee(c);
        html += `<div class="item"><div class="head"><img class="px" alt="" src="${personImg(c.look, 'stand')}">
          <div class="grow"><div class="name">${esc(c.name)} ${c.years ? tag(`経験${c.years}年`, 'good') : tag('新卒', 'blue')}</div>
          <div class="sub">${esc(E.ROLES[c.role].long)}・Lv${c.lv}・能力 <b>${c.skill}</b>・月給 ${money(c.salary)}</div></div></div>
          <p class="note">${esc(E.ROLES[c.role].text)}</p>
          <div class="actions">${btn('採用する', 'hire', { id: c.id }, { disabled: s.staff.length >= E.deskCap(s) || s.cash < fee, small: `採用費 ${money(fee)}` })}</div></div>`;
      }
      html += `<div class="actions">${btn('求人を出し直す', 'scout', {}, { cls: 'sub', disabled: s.cash < E.SCOUT, small: `${money(E.SCOUT)}・応募者が入れ替わる` })}</div>`;
      html += real(`日本の主要9社だけで10年間に4.3万人が必要（JEITA）。米国も2030年までに6.7万人が埋まらない見込み（${term('talent', '人手不足')}）。大学・高専との${term('campus', '連携')}も進んでいます。`);
    }
    return html;
  }

  function trainMenu(id) {
    const p = s.staff.find((x) => x.id === id);
    if (!p) return;
    const list = Object.entries(E.COURSES).filter(([k, c]) => k !== 'rest' && (!c.roles || c.roles.includes(p.role)));
    modal({
      title: `${esc(p.name)}の研修`,
      html: `<p class="note">研修中は仕事を抜けます。終わると能力が上がり、経験もたまります。</p>${list.map(([k, c]) => `<div class="item" style="text-align:left"><div class="name">${esc(c.name)}</div><div class="sub">${esc(c.text)}・能力 +${c.gain[0]}〜${c.gain[1]}</div>
        <div class="actions">${btn('受けさせる', 'train', { id, course: k }, { disabled: s.cash < c.cost, small: `費用 ${money(c.cost)}` })}</div></div>`).join('')}
        <p class="note">${term('training', '実際の研修の長さ')}</p>`,
      buttons: [{ label: 'やめる', cls: 'sub' }],
    });
  }

  // -- development --
  function devDefaults() {
    const top = Math.max(...s.unlocked);
    if (!ui.type || !E.TYPES[ui.type].nodes.some((n) => s.unlocked.includes(n))) {
      ui.type = E.TYPE_KEYS.slice().reverse().find((k) => E.TYPES[k].nodes.some((n) => s.unlocked.includes(n))) || 'mcu';
    }
    const nodes = E.TYPES[ui.type].nodes.filter((n) => s.unlocked.includes(n));
    if (!nodes.includes(ui.node)) ui.node = nodes.length ? nodes[nodes.length - 1] : Math.min(top, E.TYPES[ui.type].nodes[0]);
    if (!ui.market || !E.MARKETS[ui.market]) {
      ui.market = E.MARKET_KEYS.slice().sort((a, b) => (E.MARKETS[b].wants[ui.type] || 0) - (E.MARKETS[a].wants[ui.type] || 0) || !!E.MARKETS[a].qual - !!E.MARKETS[b].qual)[0];
    }
  }

  function devSheet() {
    let html = '';
    const pr = s.project;
    if (pr) {
      const name = `${E.TYPES[pr.type].name}（${E.NODES[pr.node].name}・${E.MARKETS[pr.market].name}向け）`;
      html += `<div class="item"><div class="name">開発中：${esc(name)}</div>`;
      if (pr.phase === 'design') {
        const rate = E.designRate(s);
        html += `<p class="sub">設計中。設計エンジニアの力で進みます（1日 ${rate.toFixed(1)}）。</p><div class="progress"><i style="width:${pct(Math.min(1, pr.work / pr.need))}"></i></div>
          <p class="note">設計が終わるとテープアウト（設計データをマスクにする）。マスク代 ${money(E.NODES[pr.node].mask)} がかかり、試作に ${E.cycleDays(s, pr.node)}日。</p>`;
      } else {
        html += `<p class="sub">試作中：あと ${Math.max(0, pr.until - s.day)}日で試作品ができます。${pr.spins ? `作り直し ${pr.spins}回目。` : ''}</p>
          <p class="note">検証が弱いと不具合が見つかり、マスクを作り直すことがあります（再設計）。</p>`;
      }
      html += '</div>';
    } else {
      devDefaults();
      const designers = s.staff.filter((p) => p.role === 'design');
      html += '<p class="lead">品種・世代・用途を選んで設計します。相性のいい用途ほど性能が上がります。</p><h4>品種</h4><div class="picker">';
      for (const k of E.TYPE_KEYS) {
        const t = E.TYPES[k];
        const okNode = t.nodes.some((n) => s.unlocked.includes(n));
        html += `<button data-act="pick" data-key="type" data-v="${k}" aria-pressed="${ui.type === k}" ${okNode ? '' : 'disabled'}>${esc(t.short)}<small>${t.nodes.map((n) => E.NODES[n].name).join('・')}</small></button>`;
      }
      html += '</div><h4>世代</h4><div class="picker">';
      for (const n of E.TYPES[ui.type].nodes) {
        const ok = s.unlocked.includes(n);
        html += `<button data-act="pick" data-key="node" data-v="${n}" aria-pressed="${ui.node === n}" ${ok ? '' : 'disabled'}>${E.NODES[n].name}<small>${ok ? (s.lines.some((l) => l.node === n) ? 'ラインあり' : 'ラインなし') : '未立ち上げ'}</small></button>`;
      }
      html += '</div><h4>用途</h4><div class="picker">';
      for (const m of E.MARKET_KEYS) {
        const f = E.MARKETS[m].wants[ui.type] || 0;
        html += `<button data-act="pick" data-key="market" data-v="${m}" aria-pressed="${ui.market === m}">${esc(E.MARKETS[m].name)}<small>相性 ${fitMark(f)}${E.MARKETS[m].qual ? '・要認定' : ''}</small></button>`;
      }
      html += '</div>';
      const t = E.TYPES[ui.type];
      if (t.nodes.includes(ui.node) && s.unlocked.includes(ui.node)) {
        const plan = E.designPlan(s, ui.type, ui.node, ui.market);
        const area = E.chipArea(ui.type, ui.node);
        const dies = E.diesPerWafer(E.NODES[ui.node].wafer, area);
        const y = E.yieldOf(s, ui.node, area);
        const noLine = !s.lines.some((l) => l.node === ui.node);
        html += `<div class="item"><div class="name">${esc(t.name)}・${E.NODES[ui.node].name}・${esc(E.MARKETS[ui.market].name)}向け</div>
          <div class="meters" style="grid-template-columns:auto 1fr"><span>設計費</span><b style="text-align:left">${money(plan.cost)}</b>
          <span>マスク代</span><b style="text-align:left">${money(plan.mask)}（テープアウト時）</b>
          <span>期間</span><b style="text-align:left">${!designers.length ? '設計エンジニアがいません' : Number.isFinite(plan.days) ? `設計 約${plan.days}日＋試作 ${E.cycleDays(s, ui.node)}日` : '設計エンジニアが全員不在です'}</b>
          <span>チップ</span><b style="text-align:left">${area}mm²・1枚から ${num(dies)}個・歩留まり ${pct(y)}</b>
          <span>相場</span><b style="text-align:left">1個 ${yen(Math.round(E.listPrice(ui.type, ui.node)))}前後</b></div>
          ${noLine ? '<p class="note" style="color:var(--red)">この世代のラインがありません。量産するには「投資」でラインを。</p>' : ''}
          ${plan.fit === 0 ? '<p class="note" style="color:var(--red)">この用途では、このチップはほとんど使われません。</p>' : ''}
          <div class="actions">${btn('開発を始める', 'design', {}, { disabled: !designers.length || s.cash < plan.cost + plan.mask, small: `いま ${money(plan.cost)}、あとで ${money(plan.mask)}` })}</div></div>`;
      }
    }
    // chips
    html += `<h4>自社チップ（${s.chips.length}種）</h4>`;
    if (!s.chips.length) html += '<p class="note">まだありません。</p>';
    for (const c of s.chips.slice().reverse()) {
      const dies = E.diesPerWafer(E.NODES[c.node].wafer, c.area);
      const y = E.yieldOf(s, c.node, c.area);
      const carOk = E.MARKETS.car.wants[c.type];
      const using = s.contracts.filter((k) => k.chip === c.id).length;
      html += `<div class="item"><div class="head"><img class="px icon" alt="" src="${icon('chip')}"><div class="grow"><div class="name">${esc(c.model)} <span class="tag">性能 ${c.perf}</span></div>
        <div class="sub">${esc(E.TYPES[c.type].name)}・${E.NODES[c.node].name}・${esc(E.MARKETS[c.market].name)}向け・${c.area}mm²・1枚 ${num(dies)}個×歩留まり ${pct(y)}</div>
        <div class="tags">${c.car ? tag('車載認定済み', 'good') : ''}${c.qualifying ? tag(`車載認定の試験中 ${pct(c.qual / E.QUAL_WORK)}`, 'blue') : ''}${using ? tag(`契約 ${using}件で使用中`, 'warn') : ''}</div></div></div>
        ${carOk && !c.car && !c.qualifying ? `<div class="actions">${btn('車載認定を受ける', 'qual', { id: c.id }, { cls: 'blue', disabled: s.cash < E.qualCost(c), small: `${money(E.qualCost(c))}・品質の人が多いほど早い` })}</div>` : ''}</div>`;
    }
    html += real(`高度な SoC の設計費は 28nm で約5,100万ドル、7nm で約3億ドル（IBS の推計）。${term('design', '設計費とマスク代')}・${term('asp', 'チップの値段')}・${term('yield', '歩留まり')}・${term('aec', '車載認定')}`);
    return html;
  }

  // -- orders --
  function chipPlanFor(o) {
    const chip = E.bestChip(s, o);
    if (!chip) {
      let why;
      const ofType = s.chips.filter((c) => c.type === o.type);
      if (!E.TYPES[o.type].nodes.some((n) => s.unlocked.includes(n))) why = `${E.TYPES[o.type].name}は ${E.NODES[E.TYPES[o.type].nodes[0]].name} 以降で作れます`;
      else if (!ofType.length) why = `${E.TYPES[o.type].name}がまだありません。「開発」で作ろう`;
      else if (E.MARKETS[o.market].qual && !ofType.some((c) => c.car && c.perf >= o.minPerf)) why = ofType.some((c) => c.perf >= o.minPerf) ? '車載認定（AEC-Q100）済みのチップが必要' : `性能が足りません（手持ち最高 ${Math.max(...ofType.map((c) => c.perf))}）`;
      else why = `性能が足りません（手持ち最高 ${Math.max(...ofType.map((c) => c.perf))}）`;
      return { chip: null, why };
    }
    const good = E.diesPerWafer(E.NODES[chip.node].wafer, chip.area) * E.yieldOf(s, chip.node, chip.area);
    const wafers = (o.qty * 10000) / Math.max(1, good);
    return { chip, wafers, node: chip.node, good };
  }

  function ordersSheet() {
    let html = seg('orders', [['offers', `商談 ${s.offers.length}件`], ['contracts', `契約中 ${s.contracts.length}件`]]);
    if (ui.orders === 'offers') {
      html += `<p class="lead">商談は約60日で締め切られます。自社チップは${term('designwin', 'デザインウィン')}、受託は相手の設計で作るだけ。能力を超えて受けると、納品が足りず評判が下がります。</p>`;
      if (!s.offers.length) html += '<p class="note">いまは商談がありません。営業がいると増えます。</p>';
      const doable = (o) => (o.kind === 'own' ? !!E.bestChip(s, o) : s.lines.some((l) => l.node === o.node));
      for (const o of s.offers.slice().sort((a, b) => doable(b) - doable(a) || E.monthlyValue(b) - E.monthlyValue(a))) {
        const left = 60 - (s.day - o.posted);
        let body;
        let can;
        let node;
        let wafers;
        if (o.kind === 'own') {
          const p = chipPlanFor(o);
          can = !!p.chip;
          node = p.node;
          wafers = p.wafers;
          body = `<div class="sub"><b>${esc(E.MARKETS[o.market].name)}向け ${esc(E.TYPES[o.type].name)}</b>・性能 ${o.minPerf}以上</div>
            <div class="tags">${tag(`月 ${o.qty}万個`)}${tag(`1個 ${yen(o.price)}`)}${tag(`${o.months}か月`)}${tag(`月の売上 ${money(E.monthlyValue(o))}`, 'good')}${o.prepay ? tag(`前払い ${pct(o.prepay)}`, 'blue') : ''}${tag(`締切 あと${left}日`, left < 15 ? 'warn' : '')}</div>
            ${p.chip ? `<p class="note">使うチップ：${esc(p.chip.model)}（性能 ${p.chip.perf}・${E.NODES[p.chip.node].name}）。1枚から良品 ${num(p.good)}個 → 月 <b>${num(wafers)}枚</b> 必要</p>` : `<p class="note" style="color:var(--red)">${esc(p.why)}</p>`}`;
        } else {
          node = o.node;
          wafers = o.qty;
          can = s.lines.some((l) => l.node === o.node);
          body = `<div class="sub"><b>製造受託（ファウンドリ）</b>・${E.NODES[o.node].name}</div>
            <div class="tags">${tag(`月 ${num(o.qty)}枚`)}${tag(`1枚 ${o.price}万円`)}${tag(`${o.months}か月`)}${tag(`月の売上 ${money(E.monthlyValue(o))}`, 'good')}${o.prepay ? tag(`前払い ${pct(o.prepay)}`, 'blue') : ''}${tag(`締切 あと${left}日`, left < 15 ? 'warn' : '')}</div>
            ${can ? '' : `<p class="note" style="color:var(--red)">${E.NODES[o.node].name} のラインがありません</p>`}`;
        }
        let capNote = '';
        if (can) {
          const free = E.effCap(s, node) - E.committed(s, node);
          const fd = E.firstDueOf(s, node, o.kind);
          const enough = wafers <= free;
          const half = wafers / 2 <= free;
          capNote = `<p class="note">${E.NODES[node].name} の空き：月 ${num(Math.max(0, free))}枚 ${enough ? '✓' : half ? '（半量なら入る）' : '（足りない）'}・初回納品 ${monthEnd(fd)}</p>`;
        }
        html += `<div class="item"><div class="head"><img class="px icon" alt="" src="${icon(o.kind === 'own' ? 'chip' : 'wafer')}"><div class="grow"><div class="name">${esc(o.customer)}</div></div></div>${body}${capNote}
          <div class="actions">${btn('受ける', 'accept', { id: o.id }, { disabled: !can })}${btn('半量で受ける', 'acceptHalf', { id: o.id }, { cls: 'sub', disabled: !can, small: '二社購買' })}</div></div>`;
      }
      html += real(`車のチップは AEC-Q100 の試験に合格しないと使ってもらえず（${term('aec', '車載認定')}）、品薄のときは前払いで生産枠を押さえる長期契約も（${term('lta', '長期契約')}）。`);
    } else {
      html += '<p class="lead">契約は月末にまとめて納品します。初回は「製造期間＋1か月分」が揃う月末から。</p>';
      if (!s.contracts.length) html += '<p class="note">契約はまだありません。</p>';
      for (const c of s.contracts) {
        const chip = c.chip ? s.chips.find((x) => x.id === c.chip) : null;
        const perMonth = E.wafersPerMonth(s, c);
        const inPipe = s.wip.filter((w) => w.contract === c.id).reduce((a, w) => a + w.wafers, 0);
        const started = s.day >= c.firstDue;
        const penalty = E.monthlyValue(c) * 0.5 + (c.prepaid || 0);
        html += `<div class="item"><div class="head"><img class="px icon" alt="" src="${icon(c.kind === 'own' ? 'chip' : 'wafer')}"><div class="grow"><div class="name">${esc(c.customer)}</div>
          <div class="sub">${c.kind === 'own' ? `${esc(E.MARKETS[c.market].name)}向け ${esc(chip ? chip.model : '')}・月 ${c.qty.toFixed(1)}万個・1個 ${yen(c.price)}` : `受託 ${E.NODES[c.node].name}・月 ${num(c.qty)}枚・1枚 ${c.price}万円`}</div></div></div>
          <div class="tags">${tag(started ? `残り ${c.monthsLeft}か月` : `初回納品 ${monthEnd(c.firstDue)}`)}${tag(`月 ${money(E.monthlyValue(c))}`, 'good')}${tag(`在庫 ${c.kind === 'own' ? `${c.inv.toFixed(1)}万個` : `${num(c.inv)}枚`}`)}${tag(`仕掛り ${num(inPipe)}枚`)}${tag(`月 ${num(perMonth)}枚 必要`)}${c.short ? tag(`不足 ${c.short}回`, 'bad') : ''}${c.half ? tag('半量', 'blue') : ''}</div>
          <div class="actions">${btn('解約する', 'cancel', { id: c.id }, { cls: 'sub', small: `違約金 ${money(penalty)}・評判 −10` })}</div></div>`;
      }
      html += real(`在庫調整の時期には、顧客が発注を減らすことがあります（${term('cycleMarket', 'シリコンサイクル')}）。`);
    }
    return html;
  }

  // -- investment --
  function investSheet() {
    let html = seg('invest', [['lines', 'ライン・建屋'], ['nodes', '世代'], ['fac', '設備']]);
    if (ui.invest === 'lines') {
      html += `<p class="lead">ライン1本＝月1,000枚。装置は5年（60か月）で${term('depr', '減価償却')}。動くまで工事に数か月かかります。</p>`;
      for (const b of E.BUILDING_ORDER) {
        const B = E.BUILDINGS[b];
        if (!s.buildings.includes(b)) {
          const prev = E.BUILDING_ORDER[E.BUILDING_ORDER.indexOf(b) - 1];
          if (!s.buildings.includes(prev)) continue;
          html += `<div class="item"><div class="head"><img class="px icon" alt="" src="${icon('factory')}"><div class="grow"><div class="name">${esc(B.name)}</div><div class="sub">${esc(B.text)}・席 +3</div></div></div>
            <div class="actions">${btn('建てる', 'building', { kind: b }, { disabled: s.cash < B.price, small: `${money(B.price)}・15年で償却` })}</div></div>`;
          break;
        }
        const lines = s.lines.filter((l) => E.NODES[l.node].building === b);
        html += `<h4>${esc(B.name)}（${lines.length}/${B.slots}本）</h4>`;
        for (const l of lines) {
          const N0 = E.NODES[l.node];
          const status = l.ready > s.day ? tag(`工事中 あと${l.ready - s.day}日`, 'warn') : tag('稼働中', 'good');
          const conv = s.unlocked.filter((n) => n > l.node && E.NODES[n].building === b);
          html += `<div class="item"><div class="name">${N0.name} ライン ${status} ${l.bought < 0 ? tag('償却済み') : ''}</div>
            <div class="actions">${conv.map((n) => btn(`${E.NODES[n].name}に切り替え`, 'convert', { id: l.id, node: n }, { cls: 'blue', disabled: l.ready > s.day || s.cash < E.convertCost(n), small: money(E.convertCost(n)) })).join('')}
            ${btn('売却', 'sell', { id: l.id }, { cls: 'sub', small: `+${money(N0.line * 0.15)}` })}</div></div>`;
        }
        const nodes = s.unlocked.filter((n) => E.NODES[n].building === b);
        html += `<div class="actions">${nodes.map((n) => btn(`${E.NODES[n].name} ラインを増やす`, 'buyLine', { node: n }, { disabled: lines.length >= B.slots || s.cash < E.NODES[n].line, small: `${money(E.NODES[n].line)}・${E.lineLead(n) / 30}か月で稼働` })).join('')}</div>`;
      }
      html += real(`JASM 熊本第1工場は月5.5万枚で約86億ドルの計画（月1,000枚あたり約1.56億ドル）。古いラインは作り替えて使うことも（${term('capex', '工場への投資額')}・${term('convert', '古いラインの使い道')}）。`);
    } else if (ui.invest === 'nodes') {
      html += `<p class="lead">新しい世代を立ち上げると、性能の高いチップを小さく作れます。費用は露光装置と工程開発。プロセス技術者が進めます。</p>`;
      E.NODES.forEach((n, i) => {
        const on = s.unlocked.includes(i);
        const busy = s.bringUp && s.bringUp.node === i;
        const next = !on && s.unlocked.includes(i - 1);
        const cost = E.bringUpCost(s, i);
        const b = E.BUILDINGS[n.building];
        let foot = '';
        if (on) {
          const d0 = E.d0Of(s, i);
          foot = `<p class="note">欠陥密度 D0 ${d0.toFixed(2)}/cm²（1cm² のチップで歩留まり ${pct(Math.exp(-d0))}）・製造期間 ${E.cycleDays(s, i)}日</p>`;
        } else if (busy) {
          foot = `<p class="note">立ち上げ中</p><div class="progress"><i style="width:${pct(Math.min(1, s.bringUp.work / s.bringUp.need))}"></i></div>`;
        } else if (next) {
          const needB = !s.buildings.includes(n.building);
          const grant = cost < n.bringUp;
          foot = `<div class="actions">${btn('立ち上げる', 'bringUp', { node: i }, { disabled: !!s.bringUp || needB || s.cash < cost, small: needB ? `${esc(b.name)}が必要` : `${money(cost)}${grant ? '（補助金で1/3引き）' : ''}` })}</div>`;
        }
        html += `<div class="item"><div class="name">${n.name} ${on ? tag('立ち上げ済み', 'good') : busy ? tag('立ち上げ中', 'blue') : ''}</div>
          <div class="sub">${n.wafer}mm・${esc(n.fet)}・${esc(n.litho)}・マスク約${n.masks}層・現実の量産 ${n.year}年ごろ</div>
          <div class="tags">${tag(`受託単価 1枚 ${n.price}万円`)}${tag(`ライン ${money(n.line)}`)}${tag(`SoC 設計費 ${money(n.design)}`)}${!on && !busy ? tag(`立ち上げ ${money(n.bringUp)}`) : ''}</div>${foot}</div>`;
      });
      html += real(`TSMC は 28nm を2011年、7nm を2018年、3nm を2022年に量産。7nm から EUV が入りました（${term('node', 'ノード')}・${term('euv', 'EUV')}・${term('transistor', 'FinFET')}・${term('waferprice', 'ウェーハの値段')}）。立ち上げ費はゲームの工場の規模に合わせて小さくしています（${term('simplify', '簡単にしたところ')}）。`);
    } else {
      html += '<p class="lead">工場と人を助ける設備です。</p>';
      for (const [k, f] of Object.entries(E.FACILITIES)) {
        const lv = s.facilities[k] || 0;
        const price = E.facilityPrice(s, k);
        html += `<div class="item"><div class="name">${esc(f.name)} ${tag(`${lv}/${f.max}`)}</div><div class="sub">${esc(f.text)}</div>
          <div class="actions">${btn(lv ? '増やす' : '導入する', 'facility', { kind: k }, { disabled: lv >= f.max || s.cash < price, small: lv >= f.max ? '最大' : money(price) })}</div></div>`;
      }
      html += real(`ウェーハは25枚ずつ FOUP に入れて天井のレールで運ぶ（${term('cycle', '稼働率と待ち時間')}）。TSMC は2019年に1日約15.6万トンの水を使った（${term('water', '水と電気')}）。`);
    }
    return html;
  }

  // -- business --
  const LABELS = {
    sales: '売上', material: '材料費（ウェーハ・薬品・ガス）', pack: '組立・テスト費', depr: '減価償却費', opex: 'ライン運転費（交替要員・保守・電気・水）',
    payroll: '人件費', rnd: '開発費（設計・マスク・認定）', training: '研修・検定費', hire: '採用費', penalty: '違約金', interest: '支払利息', other: 'その他（災害など）', subsidy: '補助金',
  };
  function plTable(hs) {
    const sumOf = (k) => hs.reduce((a, h) => a + (h[k] || 0), 0);
    const row = (k, v, cls) => `<tr class="${cls || ''}"><th>${esc(LABELS[k] || k)}</th><td class="${v < 0 ? 'minus' : ''}">${money(v)}</td></tr>`;
    const sales = sumOf('sales');
    const cogs = sumOf('cogs');
    const sga = sumOf('sga');
    return `<table class="ledger">${row('sales', sales)}
      <tr class="sec"><th colspan="2">売上原価</th></tr>${['material', 'pack', 'depr', 'opex'].map((k) => row(k, sumOf(k))).join('')}
      <tr class="total"><th>粗利（売上総利益）</th><td class="${sales - cogs < 0 ? 'minus' : 'plus'}">${money(sales - cogs)}${sales > 0 ? `（${pct((sales - cogs) / sales)}）` : ''}</td></tr>
      <tr class="sec"><th colspan="2">販売費・一般管理費</th></tr>${['payroll', 'rnd', 'training', 'hire'].map((k) => row(k, sumOf(k))).join('')}
      <tr class="total"><th>営業利益</th><td class="${sales - cogs - sga < 0 ? 'minus' : 'plus'}">${money(sales - cogs - sga)}</td></tr>
      ${['penalty', 'interest', 'other'].map((k) => row(k, sumOf(k))).join('')}${row('subsidy', sumOf('subsidy'))}
      <tr class="total"><th>純利益</th><td class="${sumOf('net') < 0 ? 'minus' : 'plus'}">${money(sumOf('net'))}</td></tr></table>`;
  }

  function bizSheet() {
    let html = seg('biz', [['pl', '損益'], ['cash', 'お金'], ['notes', '業界ノート']]);
    const h = s.history;
    if (ui.biz === 'pl') {
      if (!h.length) return `${html}<p class="note">最初の月末に損益が出ます。</p>`;
      html += `<h4>先月（${E.dateOf(h[h.length - 1].month * E.MONTH).month}月）</h4>${plTable(h.slice(-1))}`;
      html += '<h4>売上（棒）と営業利益（線）の推移</h4><canvas class="chart" id="chart" width="440" height="140"></canvas>';
      if (h.length >= 2) html += `<h4>直近 ${Math.min(12, h.length)}か月の合計</h4>${plTable(h.slice(-12))}`;
      html += real(`TSMC の売上原価のうち約半分は減価償却費（2023年 49.9％）。装置は5年で償却するので、古いラインほど安く作れます（${term('depr', '減価償却')}・${term('margin', '利益率と好不況')}）。`);
    } else if (ui.biz === 'cash') {
      const r = h[h.length - 1];
      const limit = E.loanLimit(s);
      html += `<table class="ledger"><tr><th>資金</th><td class="${s.cash < 0 ? 'minus' : ''}">${money(s.cash)}</td></tr><tr><th>借入</th><td>${money(s.debt)}（年1.5％）</td></tr><tr><th>借入の上限</th><td>${money(limit)}</td></tr></table>`;
      if (r) {
        html += `<h4>先月の現金の動き</h4><table class="ledger"><tr><th>純利益</th><td>${money(r.net, true)}</td></tr><tr><th>＋減価償却費（現金は出ていない）</th><td>${money(r.depr, true)}</td></tr>
          <tr><th>−設備投資（現金は出たが費用はまだ）</th><td class="minus">${money(-r.invest)}</td></tr><tr><th>＋前払いの受け取り−消化</th><td>${money(r.prepay, true)}</td></tr>
          <tr class="total"><th>現金の増減（借入・返済は除く）</th><td class="${r.cashIn - r.invest + r.prepay < 0 ? 'minus' : 'plus'}">${money(r.cashIn - r.invest + r.prepay, true)}</td></tr></table>`;
      }
      const room = Math.max(0, limit - s.debt);
      const steps = [10, 50, 200, 1000].filter((v) => v <= room);
      html += `<div class="actions">${steps.map((v) => btn(`${money(v)}借りる`, 'borrow', { v }, { cls: 'blue' })).join('')}${room > 0 && !steps.includes(Math.floor(room)) ? btn('上限まで借りる', 'borrow', { v: Math.floor(room * 10) / 10 }, { cls: 'blue', small: money(room) }) : ''}</div>`;
      html += `<div class="actions">${s.debt > 0 ? [10, 50, 200].filter((v) => v < s.debt).map((v) => btn(`${money(v)}返す`, 'repay', { v }, { cls: 'sub', disabled: s.cash < v })).join('') + btn('全額返す', 'repay', { v: s.debt }, { cls: 'sub', disabled: s.cash < s.debt, small: money(s.debt) }) : ''}</div>`;
      html += '<p class="note">月末の資金が3か月続けてマイナスだと倒産。借入の上限は、直近12か月の売上と、まだ償却していない設備の価値で決まります。</p>';
      html += real(`工場はお金を先に払い、売上はあとから。設備投資は売上の3〜5割に達することも（TSMC 2023年 43.9％）。各国は${term('subsidy', '補助金')}で工場を呼び込んでいます。`);
    } else {
      html += '<p class="lead">ゲームの仕組みと、実際の半導体業界のくらべっこ。数字には出典と年をつけています（推計・予測・計画はそう書いています）。</p>';
      let cat = '';
      for (const n of N.NOTES) {
        if (n.cat !== cat) {
          cat = n.cat;
          html += `<h4>${esc(cat)}</h4>`;
        }
        html += `<details class="item note-item" ${ui.noteOpen === n.key ? 'open' : ''} data-key="${n.key}"><summary><b>${esc(n.title)}</b><br><span class="sub">${esc(n.short)}</span></summary>${noteHtml(n, false)}</details>`;
      }
    }
    return html;
  }

  function drawChart() {
    const c = document.getElementById('chart');
    if (!c) return;
    const g = c.getContext('2d');
    const hs = s.history.slice(-24);
    const W = c.width;
    const H = c.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    const max = Math.max(0.1, ...hs.map((x) => x.sales), ...hs.map((x) => Math.abs(x.op)));
    const zero = H * 0.62;
    const scale = (H * 0.55) / max;
    const bw = W / 24;
    g.strokeStyle = '#183556';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, zero);
    g.lineTo(W, zero);
    g.stroke();
    hs.forEach((x, i) => {
      g.fillStyle = '#70d5fc';
      g.fillRect(i * bw + 2, zero - x.sales * scale, bw - 4, x.sales * scale);
    });
    g.strokeStyle = '#18a46f';
    g.lineWidth = 3;
    g.beginPath();
    hs.forEach((x, i) => {
      const px = i * bw + bw / 2;
      const py = Math.max(4, Math.min(H - 4, zero - x.op * scale));
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.stroke();
    g.fillStyle = '#5a7491';
    g.font = '20px sans-serif';
    g.fillText(`最大 ${money(max)}`, 6, 22);
  }

  // ---- actions ----
  function result(r, okText, sound) {
    if (!r.ok) {
      sfx('error');
      toast(r.message, true);
      return false;
    }
    if (sound) sfx(sound);
    if (okText) toast(okText);
    return true;
  }

  function handleAct(el) {
    const act = el.dataset.act;
    const id = el.dataset.id ? +el.dataset.id : null;
    switch (act) {
      case 'close':
        closeSheet();
        return;
      case 'open':
        sfx('tab');
        openSheet(el.dataset.tab);
        return;
      case 'goal': {
        const g = E.nextGoal(s);
        const tab = !g ? null : ['dev', 'car'].includes(g.id) ? 'dev' : ['contract', 'deliver', 'black'].includes(g.id) ? 'orders' : g.id === 'team' ? 'staff' : 'invest';
        if (tab) {
          sfx('tab');
          openSheet(tab);
        }
        return;
      }
      case 'note':
        sfx('tap');
        showNote(el.dataset.key);
        return;
      case 'seg':
        sfx('tap');
        ui[el.dataset.key] = el.dataset.v;
        if (el.dataset.key === 'staff' && el.dataset.v === 'hire') ui.seenCand = s.candidates.reduce((a, c) => Math.max(a, c.id), ui.seenCand);
        renderSheet(true);
        return;
      case 'pick':
        sfx('tap');
        ui[el.dataset.key] = el.dataset.key === 'node' ? +el.dataset.v : el.dataset.v;
        if (el.dataset.key === 'type') ui.market = null;
        renderSheet(false);
        return;
      case 'hire': {
        const r = E.hire(s, id);
        if (result(r, r.ok ? `${r.staff.name}が入社しました！` : '', 'hire')) log(`${r.staff.name}（${E.ROLES[r.staff.role].long}）が入社した`, 'good');
        break;
      }
      case 'scout':
        result(E.scout(s), '求人を出し直しました', 'coin');
        break;
      case 'trainMenu':
        sfx('tap');
        trainMenu(id);
        return;
      case 'train': {
        const r = E.train(s, id, el.dataset.course);
        if (result(r, '', 'train')) {
          log(`${r.staff.name}が「${E.COURSES[el.dataset.course].name}」へ（${E.COURSES[el.dataset.course].days}日）`);
          nextModal();
        }
        break;
      }
      case 'rest': {
        const r = E.train(s, id, 'rest');
        if (result(r, '', 'rest')) log(`${r.staff.name}が4日間の休暇に入った`);
        break;
      }
      case 'exam': {
        const r = E.exam(s, id);
        if (r.ok) {
          const p = s.staff.find((x) => x.id === id);
          sfx(r.pass ? 'good' : 'bad');
          toast(r.pass ? `${p.name}が${r.cert.name}に合格！` : `${p.name}は${r.cert.name}に不合格…`, !r.pass);
          log(r.pass ? `${p.name}が${r.cert.name}に合格（評判 +2）` : `${p.name}は${r.cert.name}に不合格。また挑戦しよう`, r.pass ? 'good' : 'bad');
        } else result(r);
        break;
      }
      case 'design': {
        const r = E.startDesign(s, ui.type, ui.node, ui.market);
        if (result(r, '開発スタート！', 'devStart')) log(`${E.TYPES[ui.type].name}（${E.NODES[ui.node].name}・${E.MARKETS[ui.market].name}向け）の開発を始めた（設計費 ${money(r.plan.cost)}）`);
        break;
      }
      case 'qual': {
        const r = E.startQual(s, id);
        if (result(r, '車載認定の試験を始めました', 'devStart')) log(`車載認定の試験を始めた（${money(r.cost)}）`);
        break;
      }
      case 'accept':
      case 'acceptHalf': {
        const r = E.accept(s, id, null, act === 'acceptHalf');
        if (result(r, '契約しました！', 'accept')) {
          const c = r.contract;
          log(`${c.customer}と契約（月の売上 ${money(E.monthlyValue(c))}・${c.months}か月${c.half ? '・半量' : ''}）${c.prepaid ? `。前払い ${money(c.prepaid)}` : ''}`, 'good');
          if (c.prepaid) floater(`前払い ${money(c.prepaid, true)}`, 'office', 'money');
        }
        break;
      }
      case 'cancel': {
        const c = s.contracts.find((x) => x.id === id);
        if (!c) return;
        sfx('tap');
        modal({
          title: '契約を解約しますか？',
          html: `<p>${esc(c.customer)}との契約を解約します。違約金 ${money(E.monthlyValue(c) * 0.5 + (c.prepaid || 0))}、評判 −10。</p>`,
          buttons: [{ label: '解約する', act: () => { const r = E.cancel(s, id); if (result(r, '解約しました', 'bad')) log(`${c.customer}との契約を解約した（違約金 ${money(r.penalty)}）`, 'bad'); } }, { label: 'やめる', cls: 'sub' }],
        });
        return;
      }
      case 'buyLine': {
        const node = +el.dataset.node;
        const r = E.buyLine(s, node);
        if (result(r, `${E.NODES[node].name} ラインを発注しました`, 'invest')) log(`${E.NODES[node].name} ラインを発注（${money(E.NODES[node].line)}、${E.lineLead(node) / 30}か月後に稼働）`);
        break;
      }
      case 'convert': {
        const node = +el.dataset.node;
        const r = E.convertLine(s, id, node);
        if (result(r, `${E.NODES[node].name} への切り替え工事を始めました`, 'invest')) log(`${E.NODES[r.line.from].name} ラインを ${E.NODES[node].name} に切り替え（${money(r.cost)}）`);
        break;
      }
      case 'sell': {
        const r = E.sellLine(s, id);
        if (result(r, `ラインを売却しました（${money(r.price, true)}）`, 'coin')) log(`ラインを売却した（${money(r.price, true)}）`);
        break;
      }
      case 'building': {
        const kind = el.dataset.kind;
        const r = E.buyBuilding(s, kind);
        if (result(r, `${E.BUILDINGS[kind].name}が建った！`, 'fanfare')) log(`${E.BUILDINGS[kind].name}を建てた（${money(E.BUILDINGS[kind].price)}）`, 'good');
        break;
      }
      case 'bringUp': {
        const node = +el.dataset.node;
        const r = E.startBringUp(s, node);
        if (result(r, `${E.NODES[node].name} の立ち上げを始めました`, 'invest')) log(`${E.NODES[node].name} の立ち上げを開始（${money(r.cost)}${r.cost < E.NODES[node].bringUp ? '、補助金あり' : ''}）`);
        break;
      }
      case 'facility': {
        const kind = el.dataset.kind;
        const r = E.buyFacility(s, kind);
        if (result(r, `${E.FACILITIES[kind].name}を導入しました`, 'invest')) log(`${E.FACILITIES[kind].name}を導入した`);
        break;
      }
      case 'borrow': {
        const v = +el.dataset.v;
        if (result(E.borrow(s, v), `${money(v)}借りました`, 'coin')) log(`銀行から ${money(v)} 借りた`);
        break;
      }
      case 'repay': {
        const v = +el.dataset.v;
        if (result(E.repay(s, v), `${money(v)}返しました`, 'coin')) log(`借入を ${money(v)} 返した`);
        break;
      }
      case 'menu':
        return;
      default:
        return;
    }
    renderAll();
  }

  // ---- title, new game, menu ----
  function startNew() {
    const seed = params.has('seed') ? +params.get('seed') : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    s = E.newGame(seed);
    s.log = [];
    enterGame();
    log('工場をひきついだ。200mm ウェーハの 350nm ライン2本と、社員3人からのスタート', 'news');
    modal({
      art: icon('factory'), title: 'ようこそ、社長！',
      html: `<p>古い <b>350nm</b> のライン2本と、社員3人の小さな工場です。</p>
        <ol style="text-align:left;font-size:14px;line-height:1.7;padding-left:20px">
          <li>「<b>受注</b>」で製造受託の仕事を取って、ラインを動かそう</li>
          <li>「<b>開発</b>」で自社チップを作ると、もっと稼げる</li>
          <li>「<b>社員</b>」で仲間を増やして育てよう</li>
        </ol>
        <p class="note">下のボタンで画面を開いている間は時間が止まります。数字の多くは実際の業界データが元です（「経営」→「業界ノート」）。</p>`,
      buttons: [{ label: 'はじめる', sound: 'fanfare' }],
    });
    saveGame();
  }

  function enterGame() {
    $('title').hidden = true;
    $('game').hidden = false;
    stopTitleArt();
    const canvas = $('scene');
    scene = window.FabScene.create(canvas, E, S);
    restoreLog();
    ui.seenOffer = s.offers.reduce((a, o) => Math.max(a, o.id), 0);
    ui.seenCand = s.candidates.reduce((a, c) => Math.max(a, c.id), 0);
    dashHtml = '';
    renderHud();
    A.configure({ sound: settings.sound, music: settings.music });
    syncSoundButtons();
    if (s.pending) askDecision();
  }

  function toTitle() {
    saveGame();
    closeSheet();
    s = null;
    $('game').hidden = true;
    $('title').hidden = false;
    A.configure({ sound: settings.sound, music: false });
    showTitle();
  }

  let titleRaf = 0;
  function stopTitleArt() {
    cancelAnimationFrame(titleRaf);
    titleRaf = 0;
  }
  function showTitle() {
    const saved = loadGame();
    const cont = $('continueBtn');
    cont.hidden = !saved;
    $('newBtn').className = saved ? 'btn sub' : 'btn';
    if (saved) $('continueInfo').textContent = `${dateText(saved.day, false)}・資金 ${money(saved.cash)}・${saved.unlocked.map((n) => E.NODES[n].name).pop()}`;
    // a little demo fab on the title screen
    const demo = E.newGame(7);
    demo.facilities.amhs = 1;
    demo.wip = Array.from({ length: 8 }, () => ({ node: 0, wafers: 25 }));
    demo.lines.push({ id: 90, node: 0, ready: 0 }, { id: 91, node: 0, ready: 0 });
    demo.project = { phase: 'design' };
    demo.history = [2, 3, 2.5, 4, 5, 6].map((sales) => ({ sales }));
    const art = window.FabScene.create($('titleArt'), E, S);
    const loop = (now) => {
      art.draw(demo, now / 1000);
      titleRaf = requestAnimationFrame(loop);
    };
    stopTitleArt();
    titleRaf = requestAnimationFrame(loop);
  }

  function openMenu() {
    sfx('tab');
    modal({
      title: 'メニュー',
      html: `<p class="note">${dateText(s.day)}・データはこの端末に自動で保存されます。</p>`,
      buttons: [
        { label: '業界ノート', cls: 'blue', act: () => { ui.biz = 'notes'; openSheet('biz'); } },
        { label: 'あそびかた', cls: 'sub', act: () => showHowto() },
        { label: '保存してタイトルへ', cls: 'sub', act: () => toTitle() },
        { label: 'はじめからやり直す', cls: 'sub', act: () => confirmRestart() },
        { label: 'とじる', cls: 'sub' },
      ],
    });
  }
  function showHowto() {
    modal({ title: 'あそびかた', html: `<div class="howto">${$('howto').innerHTML.replace(/<summary>[\s\S]*?<\/summary>/, '')}</div>`, buttons: [{ label: 'とじる' }] });
  }
  function confirmRestart() {
    modal({
      title: 'はじめからやり直しますか？', html: '<p>いまの会社のデータは消えます。</p>',
      buttons: [{ label: 'やり直す', act: () => startNew() }, { label: 'やめる', cls: 'sub' }],
    });
  }

  function syncSoundButtons() {
    $('sndBtn').setAttribute('aria-pressed', String(settings.sound));
    $('sndBtn').querySelector('img').src = S.icon(settings.sound ? 'sound' : 'mute', 2);
    $('bgmBtn').setAttribute('aria-pressed', String(settings.music));
  }

  // ---- wiring ----
  function wire() {
    document.querySelectorAll('img[data-icon]').forEach((img) => (img.src = S.icon(img.dataset.icon, 2)));
    $('newBtn').addEventListener('click', () => {
      if (loadGame()) {
        modal({ title: 'はじめから遊びますか？', html: '<p>保存されている会社のデータは消えます。</p>', buttons: [{ label: 'はじめから', act: () => startNew() }, { label: 'やめる', cls: 'sub' }] });
      } else startNew();
    });
    $('continueBtn').addEventListener('click', () => {
      const saved = loadGame();
      if (!saved) return;
      s = saved;
      enterGame();
      sfx('fanfare');
      toast('おかえりなさい、社長！');
    });
    document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => {
      speed = +b.dataset.speed;
      sfx('tap');
      saveSettings();
      renderHud();
    }));
    $('sndBtn').addEventListener('click', () => {
      settings.sound = !settings.sound;
      A.configure({ sound: settings.sound, music: settings.music });
      saveSettings();
      syncSoundButtons();
      sfx('tap');
    });
    $('bgmBtn').addEventListener('click', () => {
      settings.music = !settings.music;
      A.configure({ sound: settings.sound, music: settings.music });
      saveSettings();
      syncSoundButtons();
      sfx('tap');
    });
    $('menuBtn').addEventListener('click', openMenu);
    $('stCash').addEventListener('click', () => { sfx('tab'); ui.biz = 'cash'; openSheet('biz'); });
    $('stRep').addEventListener('click', () => {
      sfx('tap');
      const r = E.rankOf(s.rep);
      toast(`評判 ${Math.round(s.rep)}「${r.name}」${r.next ? `・次は ${r.next.rep}で「${r.next.name}」` : ''}`);
    });
    $('stUtil').addEventListener('click', () => { sfx('tab'); ui.invest = 'lines'; openSheet('invest'); });
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      if (sheet === b.dataset.tab) {
        closeSheet();
        return;
      }
      sfx('tab');
      openSheet(b.dataset.tab);
    });
    $('dash').addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (t) handleAct(t);
    });
    $('stage').addEventListener('click', () => {
      if (!s || !scene || s.buildings.length < 2) return;
      scene.cycleView(s);
      sfx('tap');
      renderHud();
    });
    $('layer').addEventListener('toggle', (e) => {
      const d = e.target;
      if (d.matches && d.matches('details.note-item') && d.open) {
        ui.noteOpen = d.dataset.key;
        sfx('tap');
      }
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!s || $('game').hidden) return;
      if (e.key === 'Escape') {
        if (modalOpen) nextModal();
        else closeSheet();
      } else if (e.key === ' ' && !sheet && !modalOpen && e.target === document.body) {
        e.preventDefault();
        speed = speed === 0 ? settings.speed || 1 : 0;
        if (speed) settings.speed = speed;
        renderHud();
      } else if (/^[0-3]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        speed = +e.key;
        saveSettings();
        renderHud();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) saveGame();
    });
    window.addEventListener('pagehide', saveGame);
  }

  wire();
  showTitle();
  requestAnimationFrame(frame);

  if (params.get('debug') === '1') {
    window.chipFab = {
      E,
      get s() { return s; },
      set s(v) { s = v; },
      start: startNew,
      step(days = 1) { for (let i = 0; i < days && s && !s.over; i++) step(); renderAll(); },
      open: openSheet,
      close: closeSheet,
      setSpeed(v) { speed = v; renderHud(); },
      get sheet() { return sheet; },
      get modalOpen() { return modalOpen; },
      closeModal: nextModal,
      audio: A,
      save: saveGame,
    };
  }
})();
