import {
  facilities, roles, clients, newGame, staffName, team, demand, peak, planned, shortfall, offers, accept, cancel,
  blocker, invest, hire, train, test, ledger, closeMonth, nextMonth, monthly, setupFee, calendar, level,
  RETAIL, WHOLESALE_PRICE, CROSS_CONNECT, LIFE, TRAINING, TEST_COST, BASIC_PRICE, GOAL, OUTAGE_HOURS,
} from './engine.js';
import { sources, glossary, memos, facilityNotes, roleNotes, kindNotes, gaps } from './facts.js';
import { icon, drawRoom } from './pixels.js';
import { play, setAudio } from './sound.js';

const $ = id => document.getElementById(id);
const key = 'sorairo-server-v2';
const roman = ['', 'I', 'II', 'III', 'IV'];
const faces = { chief: 0, engineer: 1, monitor: 2, sales: 3 };
const colors = ['#568fe6', '#ffc445', '#32cae7', '#ff899e'];
const labels = ['案件', '設備', '人材', '経営'];
const modal = $('modal');
const popup = $('term');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let state = newGame();
let sound = true;
let first = true;
let tab = 0;
let tick = 0;
try {
  const data = JSON.parse(localStorage.getItem(key));
  if (data?.state?.staff && data.state.queue) {
    state = data.state;
    sound = data.sound !== false;
    first = false;
  }
  localStorage.removeItem('sorairo-server-v1');
} catch (error) {
  console.error(error);
  $('notice').textContent = 'セーブデータを読み込めませんでした。';
}

function money(n, digits = 0) {
  if (Math.abs(n) >= 10000) return `${(n / 10000).toFixed(2)}億円`;
  const value = Number(n.toFixed(digits)) || 0;
  return `${value.toLocaleString('ja-JP', { maximumFractionDigits: digits })}万円`;
}
const signed = n => {
  const value = Math.round(n) || 0;
  return `<b class="${value < 0 ? 'negative' : 'positive'}">${value > 0 ? '+' : ''}${money(value)}</b>`;
};
const pct = n => `${Math.round(n * 100)}%`;
const years = m => m % 12 ? `${m}か月` : `${m / 12}年`;
const stamp = name => `<span class="stamp ${typeof name === 'number' ? 'operator' : name}">${icon(name)}</span>`;
const title = (heading, note) => `<div class="section-title"><h2>${heading}</h2><span>${note}</span></div>`;
const line = (name, amount, style = '') => `<div class="pair ${style}"><span>${name}</span><span>${amount}</span></div>`;

// Sources are listed only in the 業界ノート, never on the play screens.
function cite(keys) {
  return `<small class="cite">出典：${keys.map(k => {
    const [org, name, year, url] = sources[k];
    return `<a href="${url}" target="_blank" rel="noopener">${org}「${name}」（${year}）</a>`;
  }).join('、')}</small>`;
}

// Short, game-only explanations shown when a status chip is tapped.
const tips = {
  pue: ['PUE', () => `施設全体の電力 ÷ サーバーの電力。1.0に近いほど電気代のむだが少なくなります。ラックが空いているほど悪くなります。<br>下げるには：お客様を増やす・コールドアイル封じ込め・外気冷房（秋冬）・設備エンジニアのLvアップ。★ボーナスは${GOAL.pue}以下。`],
  tier: ['Tier（冗長性）', () => 'お客様ごとに必要な冗長性がちがいます。足りないと利用開始できません。<br>Tier II相当：「予備の電源・空調」。<br>Tier III相当：さらに「配電の2経路化」。'],
  mrr: ['MRR', () => '毎月くり返し入る売上（月額料金とクロスコネクト）。初期費用は含みません。'],
  utilization: ['稼働率', () => `設置したラックのうち、お客様が使っている割合。ラック区画を増やしすぎると下がります。★ボーナスは${pct(GOAL.utilization)}以上。`],
  ebitda: ['EBITDA', () => '減価償却を引く前のもうけ。ここから減価償却を引いたものが営業利益です。'],
};
const jobs = {
  chief: ['法令で選任', '停電に備える発電機の総合試験を担当します。1人だけ選任します。'],
  engineer: ['保守 300kW分〜', '電気・空調の保守。1人でIT電力300kW分を担当し、Lvが上がると400kW・500kW分に広がります。PUEも少し下がります。'],
  monitor: ['監視 200架分〜', '5人1チームで24時間監視。1チームでラック200架分を担当し、Lvが上がると250架・300架分に広がります。'],
  sales: ['引き合いが増える', '営業のLv合計が上がると、届く引き合いの種類が増えます（大きめの案件 → 大口）。'],
};

function save() {
  let saved = true;
  try {
    localStorage.setItem(key, JSON.stringify({ state, sound }));
  } catch (error) {
    console.error(error);
    saved = false;
  }
  $('save').textContent = saved ? 'この端末に自動保存' : '自動保存できません';
}

function effect(text) {
  $('announce').textContent = text;
  const bubble = $('effect');
  bubble.textContent = text;
  bubble.getAnimations().forEach(a => a.cancel());
  bubble.animate([{ opacity: 1 }, { opacity: 1, offset: .75 }, { opacity: 0 }], 1800);
}

const effects = {
  hall: 'ラック +10架', power: 'IT電力 +100kW', air: '空冷 +100kW', liquid: '液冷 +100kW（GPU向け）',
  grid: '契約電力 +500kW', spare: 'Tier II相当（予備機 N+1）', paths: 'Tier III相当（同時保守）',
  aisle: 'PUE −0.08', outside: '11〜3月 PUE −0.12・4/5/10月 −0.06',
};
const fixes = {
  racks: ['ラック', '架', 'hall'], power: ['電源設備', 'kW', 'power'], air: ['空冷', 'kW', 'air'],
  liquid: ['液冷', 'kW', 'liquid'], grid: ['受電容量（夏のピーク）', 'kW', 'grid'],
  engineer: ['保守の担当', 'kW', null], monitor: ['監視の担当', '架', null],
};

function needList(short, months) {
  const list = Object.entries(fixes).filter(([k]) => short[k]).map(([k, [name, unit, fix]]) => {
    const lead = fix ? facilities[fix].lead : 0;
    return {
      text: `${name}があと${short[k]}${unit}`,
      how: fix ? `${facilities[fix].name}（工期${lead}か月）` : `${roles[k].title}の採用・研修`,
      late: lead > months,
    };
  });
  if (short.tier) {
    const both = short.tier === 3 && planned(state).tier < 2;
    const fix = planned(state).tier < 2 ? 'spare' : 'paths';
    list.push({
      text: `Tier ${roman[short.tier]}相当の冗長性`,
      how: both ? '予備の電源・空調 → 配電の2経路化（各工期3か月）' : `${facilities[fix].name}（工期3か月）`,
      late: 3 > months,
    });
  }
  return list;
}

function checklist(list, months) {
  if (!list.length) return `<p class="hint ok">${icon('star')}今の設備と発注済みの工事で受け入れられます。</p>`;
  return `<div class="hint"><b>利用開始までに必要なもの</b><ul class="needs">${list.map(n => `<li>
    <span class="negative">${n.text}</span><small>→ ${n.how}${n.late && months >= 0
      ? '<b class="negative">　工期が開始に間に合わず、利用開始が遅れます</b>' : ''}</small></li>`).join('')}</ul></div>`;
}

function card(c, open) {
  const tag = open ? 'button' : 'div';
  const start = c.start ?? state.month + c.lead;
  const size = c.wholesale ? `${c.racks}架・${c.kw}kW` : `${c.racks}架×${c.kva}kVA`;
  const tags = [
    `<span class="tag">${c.wholesale ? '大口' : 'ラック貸し'}</span>`,
    c.tier > 1 ? `<span class="tag">Tier ${roman[c.tier]}</span>` : '',
    c.liquid ? '<span class="tag cool">液冷</span>' : '',
  ].join('');
  return `<${tag} class="row" ${open ? `data-offer="${c.id}"` : ''}>${stamp(c.icon)}
    <span class="info">
      <span class="pair"><strong>${c.name}</strong><span class="price">${money(monthly(c))}<small>/月</small></span></span>
      <span class="kind">${c.kind}</span>
      <span class="detail">${size}・${years(c.term)}・${calendar(start)}月開始${tags}</span>
    </span></${tag}>`;
}

function orders() {
  const news = state.news.length
    ? `<div class="news">${state.news.map(text => `<span>${icon('star')}${text}</span>`).join('')}</div>` : '';
  const order = state.contracts.find(c => c.signed === state.month);
  if (order) {
    const months = order.start - state.month;
    const list = needList(shortfall(state, state.contracts, planned(state)), months);
    return `${news}${title('今月の受注', '今月中は取り消せます')}
      <div class="cards">${card(order)}${checklist(list, months)}</div>
      <button class="cancel" id="cancel">受注を取り消す</button>`;
  }
  const list = offers(state);
  return `${news}${title('引き合い', '月1件まで受注')}
    <div class="cards">${list.map(c => card(c, true)).join('') || '<p class="hint">今月の引き合いはありません。</p>'}</div>
    ${team(state).slots < 3 ? `<p class="tip">${icon('staff')}営業のLv合計が上がると、大口の引き合いが届きます。</p>` : ''}`;
}

function equipment() {
  const plan = planned(state);
  const need = shortfall(state, state.contracts, plan);
  const missing = {
    hall: need.racks, power: need.power, air: need.air, liquid: need.liquid, grid: need.grid,
    spare: need.tier && plan.tier < 2 ? 'Tier' : 0, paths: need.tier === 3 ? 'Tier' : 0,
  };
  const now = { hall: `${state.racks}架`, power: `${state.power}kW`, air: `${state.air}kW`, liquid: `${state.liquid}kW`, grid: `${state.grid}kW` };
  const rows = Object.entries(facilities).map(([k, f]) => {
    const queued = state.queue.filter(q => q.key === k);
    const done = f.flag ? state[f.flag] : f.tier && state.tier >= f.tier;
    const status = missing[k] ? `<b class="negative">不足${typeof missing[k] === 'number' ? ` ${missing[k]}` : ''}</b>`
      : queued.length ? `<b class="building">工事中・${calendar(queued.at(-1).ready)}月完成</b>`
      : done ? '<b class="positive">導入済み</b>' : now[k] ? `現在 ${now[k]}` : '';
    return `<button class="row" data-build="${k}">${stamp(f.icon)}
      <span class="info">
        <span class="pair"><strong>${f.name}</strong><span class="price cost">${f.price ? money(f.price) : '0円'}</span></span>
        <span class="detail">${effects[k]}・工期${f.lead}か月<span class="status">${status}</span></span>
      </span></button>`;
  }).join('');
  return `${title('設備投資', '代金は発注時に支払い')}
    <div class="cards">
      <button class="row" data-test>${stamp('power')}
        <span class="info">
          <span class="pair"><strong>発電機の総合試験</strong><span class="price cost">${money(TEST_COST)}</span></span>
          <span class="detail">停電への備え<span class="status">${state.tested ? '<b class="positive">実施済み</b>' : '<b class="negative">未実施</b>'}</span></span>
        </span></button>
      ${rows}</div>`;
}

function people() {
  const t = team(state);
  const plan = planned(state);
  const rows = state.staff.map((s, i) => {
    const lv = level(s.xp);
    const chief = s.role === 'chief';
    return `<div class="row job">${stamp(faces[s.role])}
      <p><b>${staffName(state, i)}</b>
        <small>${roles[s.role].title}${chief ? '' : ` Lv.${lv}`}</small><br>
        <small>月${money(roles[s.role].pay, 1)}・${chief ? '法令で選任' : s.xp < 6 ? `経験 ${s.xp % 3}/3` : '最高Lv'}</small></p>
      ${!chief && s.xp < 6 ? `<button data-train="${i}">研修 ${TRAINING}万</button>` : ''}</div>`;
  }).join('');
  const hires = Object.entries(roles).filter(([role, r]) => state.staff.filter(s => s.role === role).length < r.max)
    .map(([role, r]) => `<button class="row" data-hire="${role}">${stamp(faces[role])}
      <span class="info"><span class="pair"><strong>採用：${r.title}</strong><span class="price cost">月${money(r.pay, 1)}</span></span>
      <span class="detail">${jobs[role][0]}</span></span></button>`).join('');
  return `${title('人材', '育つと担当できる範囲が広がる')}
    <div class="coverage">
      <span class="${t.engineer < plan.power ? 'negative' : ''}">保守 ${t.engineer}/${plan.power}kW</span>
      <span class="${t.monitor < plan.racks ? 'negative' : ''}">監視 ${t.monitor}/${plan.racks}架</span>
      <span>引き合い ${t.slots}件</span>
    </div>
    <div class="cards">${rows}${hires}</div>`;
}

function manage() {
  const book = ledger(state);
  const kpis = [
    ['MRR', money(book.mrr), 'mrr'], ['稼働率', pct(book.utilization), 'utilization'],
    ['PUE', book.pue ? book.pue.toFixed(2) : '—', 'pue'], ['EBITDA', money(book.ebitda), 'ebitda'],
  ].map(([name, value, k]) => `<button class="kpi" data-tip="${k}"><small>${name}</small><b>${value}</b></button>`).join('');
  const live = state.contracts.filter(c => c.active);
  const waiting = state.contracts.filter(c => !c.active);
  const others = c => state.contracts.filter(x => x.active || x === c);
  const wait = waiting.map(c => {
    const list = needList(shortfall(state, others(c)), -1);
    return `<li><b>${c.name}</b><small>${calendar(c.start)}月開始予定${c.start <= state.month
      ? `・<span class="negative">準備不足で開始できません：${list.map(n => n.text).join('、')}</span>` : ''}</small></li>`;
  }).join('');
  const queue = state.queue.map(q => `<li><b>${facilities[q.key].name}</b><small>${calendar(q.ready)}月完成</small></li>`).join('');
  return `${title('経営', `今月の見込み`)}
    <div class="kpis">${kpis}</div>
    <h3>利用中 ${live.length}社</h3>
    <ul class="list">${live.map(c => `<li><b>${c.name}</b><small>${money(monthly(c))}/月・${c.wholesale ? `${c.kw}kW` : `${c.racks}架`}</small></li>`).join('')}</ul>
    ${wait ? `<h3>開始待ち</h3><ul class="list">${wait}</ul>` : ''}
    ${queue ? `<h3>工事中</h3><ul class="list">${queue}</ul>` : ''}`;
}

function gauges() {
  const live = demand(state.contracts.filter(c => c.active));
  const plan = planned(state);
  const need = shortfall(state, state.contracts, plan);
  return [
    ['ラック', 'server', live.racks, state.racks, plan.racks - state.racks, need.racks],
    ['IT電力', 'power', live.power, state.power, plan.power - state.power, need.power],
    ['冷却', 'cooling', live.air + live.liquid, state.air + state.liquid,
      plan.air + plan.liquid - state.air - state.liquid, need.air + need.liquid],
    ['受電', 'tower', peak(state, live.power), state.grid, plan.grid - state.grid, need.grid],
  ].map(([name, symbol, used, cap, building, short], i) => `
    <button class="gauge ${short ? 'over' : ''}" data-gauge="${i}" style="--fill:${colors[i]}">
      <span class="gauge-label">${icon(symbol)}${name}</span>
      <span class="value"><b>${used}</b>/${cap}</span>
      <span class="meter"><i style="width:${Math.min(100, used / cap * 100)}%"></i></span>
      <small class="sub">${short ? `不足 ${short}` : building ? `工事中 +${building}` : i === 0 ? '架' : 'kW'}</small>
    </button>`).join('');
}

function render() {
  const book = ledger(state);
  const plan = planned(state);
  const need = shortfall(state, state.contracts, plan);
  const blocked = state.contracts.some(c => !c.active && c.start <= state.month);
  $('month').textContent = calendar(state.month);
  $('turn').textContent = `${state.month}/12`;
  $('cash').innerHTML = `<b>${money(state.cash).replace(/(億円|万円)$/, '')}</b>${money(state.cash).match(/(億円|万円)$/)[0]}`;
  $('gauges').innerHTML = gauges();
  $('target').innerHTML = `<button class="pill goal" data-help>${icon('cup')}3月に黒字</button>
    <button class="pill" data-tip="pue">PUE <b>${book.pue ? book.pue.toFixed(2) : '—'}</b></button>
    <button class="pill" data-tip="tier">Tier ${roman[state.tier]}相当</button>
    <button class="pill ${state.tested ? '' : 'todo'}" data-tip="test">試験 ${state.tested ? '済' : '未'}</button>`;
  const badges = [false, ['racks', 'power', 'air', 'liquid', 'grid', 'tier'].some(k => need[k]),
    need.engineer > 0 || need.monitor > 0, blocked];
  for (const [index, button] of [...$('tabs').children].entries()) {
    button.setAttribute('aria-pressed', index === tab);
    button.classList.toggle('required', badges[index]);
  }
  $('desk').innerHTML = [orders, equipment, people, manage][tab]();
  $('net').innerHTML = signed(book.profit);
  $('settle').classList.toggle('warning', blocked);
  $('settle').textContent = blocked ? '開始待ちあり' : '月末決算';
  drawRoom($('room'), state, tick);
}

function switchTab(index) {
  tab = index;
  render();
  // Fade the freshly rendered cards, not #desk itself: after a dialog, Chrome sometimes left the
  // animated #desk out of hit testing until its style was recalculated, so cards ignored taps.
  if (!reduced.matches) for (const el of $('desk').children) el.animate([{ opacity: .5 }, { opacity: 1 }], 160);
}

function dialog(heading, content, action, onConfirm, back = '戻る') {
  modal.innerHTML = `<h2 id="heading">${heading}</h2><div class="sheet">${content}
    <div class="choices">${back ? `<button id="back">${back}</button>` : ''}
      <button class="primary" id="confirm">${action}</button>
    </div></div>`;
  if (back) $('back').onclick = () => modal.close();
  $('confirm').onclick = onConfirm;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  $('confirm').focus({ preventScroll: true });
}

function info(heading, content) {
  popup.innerHTML = `<h2 id="term-heading">${heading}</h2><div class="sheet">${content}
    <div class="choices"><button id="term-close">閉じる</button></div></div>`;
  $('term-close').onclick = () => popup.close();
  if (!popup.open) popup.showModal();
  popup.scrollTop = 0;
}

function showTip(k) {
  if (k === 'test') return testDialog();
  const [name, text] = tips[k];
  info(name, `<p>${text()}</p>`);
}

function showGauge(i) {
  const live = demand(state.contracts.filter(c => c.active));
  const all = demand(state.contracts);
  const more = k => `<p class="calc">増やすには：設備「${facilities[k].name}」（${effects[k]}・工期${facilities[k].lead}か月）</p>`;
  const items = [
    ['ラック', `使用中 ${live.racks}架 / 設置 ${state.racks}架（稼働率 ${pct(live.racks / state.racks)}）。契約済みで利用開始前のお客様も含めると ${all.racks}架です。`, more('hall')],
    ['IT電力', `お客様の機器が使う電力 ${live.power}kW / 電源設備 ${state.power}kW。契約済みをすべて含めると ${all.power}kW です。`, more('power')],
    ['冷却', `空冷 ${live.air}/${state.air}kW・液冷 ${live.liquid}/${state.liquid}kW。サーバーの電力と同じ量の冷却が必要です。「液冷」の印があるGPUのお客様には液冷設備を用意します。`, more('air') + more('liquid')],
    ['受電', `夏のピーク ${peak(state, live.power)}kW / 契約電力 ${state.grid}kW。冷却なども含めた施設全体の値です。基本料金は契約電力1kWにつき月${(BASIC_PRICE * 10000).toLocaleString('ja-JP')}円。`, more('grid')],
  ];
  const [name, text, fix] = items[i];
  info(name, `<p>${text}</p>${fix}`);
}

function changed(text, cue) {
  if (modal.open) modal.close();
  save();
  render();
  effect(text);
  play(cue);
}

function offer(id) {
  const c = offers(state).find(x => x.id === id);
  if (!c) return;
  const start = state.month + c.lead;
  const list = needList(shortfall(state, [...state.contracts, { ...c, start }], planned(state)), c.lead);
  const basis = c.wholesale
    ? `${c.kw}kW × ${money(WHOLESALE_PRICE, 2)}/kW`
    : `${c.racks}架 × ${money(RETAIL.base + RETAIL.perKva * c.kva, 1)}（${c.kva}kVAのラック）`;
  dialog('受注の確認', `${card(c)}
    <div class="lines">
      ${line(c.wholesale ? '月額（大口）' : '月額（ラック貸し）', money(monthly(c)))}
      <small class="calc">${basis}</small>
      ${line('電気代', c.wholesale ? '使った分を実費で精算' : '月額に込み')}
      ${line('初期費用', setupFee(c) ? money(setupFee(c)) : 'なし')}
      ${line('クロスコネクト', `${c.xc}本 × ${money(CROSS_CONNECT, 1)}/月`)}
      ${line('契約期間', years(c.term))}
      ${line('利用開始', `${calendar(start)}月${c.lead ? `（${c.lead}か月後）` : '（今月）'}`)}
      ${line('必要な冗長性', `Tier ${roman[c.tier]}相当${c.liquid ? '・液冷' : ''}`)}
    </div>${checklist(list, c.lead)}`,
  '受注する', () => {
    if (accept(state, id)) changed(`${c.name}と契約！`, 'accept');
    else modal.close();
  });
}

function purchase(k) {
  const f = facilities[k];
  const why = blocker(state, k);
  dialog(f.name, `<div class="row">${stamp(f.icon)}<span class="info"><strong>${f.name}</strong>
      <span class="detail">${effects[k]}</span></span></div>
    <div class="lines">
      ${line('価格', f.price ? money(f.price) : '0円')}
      ${line('完成', `${calendar(state.month + f.lead)}月（工期${f.lead}か月）`)}
      ${line('減価償却', f.price ? `完成後 月${money(f.price / LIFE, 1)}（15年）` : 'なし')}
      ${k === 'grid' ? line('基本料金', `完成後 月+${money(500 * BASIC_PRICE, 1)}`) : ''}
      ${line('発注後の資金', signed(state.cash - f.price), 'sum')}
    </div>${why ? `<p class="hint negative">${why}</p>` : ''}`,
  why ? '戻る' : f.price ? `${money(f.price)}で発注` : '発注する', () => {
    if (why) return modal.close();
    if (invest(state, k)) changed(`${f.name}を発注！`, 'build');
  }, why ? '' : '戻る');
}

function testDialog() {
  const done = state.tested;
  const short = state.cash < TEST_COST;
  dialog('発電機の総合試験', `<p>停電を想定して、発電機の起動から電源の切り替えまでを通しで確かめます。済ませておくと、停電が起きてもお客様の機器は止まりません。</p>
    <p class="calc">未実施のまま停電すると、発電機が起動せず約${OUTAGE_HOURS}時間止まり、お客様に返金（SLA返金）します。</p>
    <div class="lines">${line('費用', money(TEST_COST))}
      ${line('状態', done ? '実施済み' : '未実施')}</div>`,
  done || short ? '戻る' : `${money(TEST_COST)}で実施`, () => {
    if (done || short) return modal.close();
    if (test(state)) changed('総合試験に合格！ 停電に備えました', 'build');
  }, done || short ? '' : '戻る');
}

function hireDialog(role) {
  const r = roles[role];
  dialog(`${r.title}を採用`, `<div class="row">${stamp(faces[role])}<span class="info"><strong>${r.title}</strong>
      <span class="detail">給与 月${money(r.pay, 1)}</span></span></div>
    <p>${jobs[role][1]}</p>`,
  '採用する', () => {
    if (hire(state, role)) changed(`${r.title}が仲間入り！`, 'up');
    else modal.close();
  });
}

function trainDialog(index) {
  const s = state.staff[index];
  const lv = level(s.xp);
  const short = state.cash < TRAINING;
  dialog(`${staffName(state, index)}の研修`, `<p>${roles[s.role].title} Lv.${lv} → Lv.${Math.min(3, lv + 1)}。担当できる範囲が広がります。</p>
    <div class="lines">${line('費用', money(TRAINING))}<small class="calc">毎月の経験でも3か月ごとにLvアップします</small></div>`,
  short ? '戻る' : `${TRAINING}万円で研修`, () => {
    if (short) return modal.close();
    if (train(state, index)) changed(`${staffName(state, index)}が Lv.${level(state.staff[index].xp)} に！`, 'up');
  }, short ? '' : '戻る');
}

function report() {
  const r = state.report;
  const month = calendar(state.month);
  const row = ([name, value], sign) => line(name, money(sign * value));
  const sales = [
    ['ラック料金', r.retail], ['大口の賃料', r.wholesale],
    ['電気代の精算（大口）', r.passThrough], ['クロスコネクト', r.connect],
    ['初期費用', r.setup],
  ].filter(x => x[1]);
  const costs = [
    ['電力量料金・再エネ賦課金', r.energy], ['基本料金', r.basic], ['人件費', r.payroll],
    ['研修・試験', r.expense], ['減価償却', r.depreciation], ['SLA返金', r.credit],
  ].filter(x => x[1]);
  const event = r.outage === 'down'
    ? `<div class="alert down"><b>${icon('power')}停電で${OUTAGE_HOURS}時間停止…</b>
        <p>雷で停電し、発電機が起動しませんでした。お客様への返金（SLA返金）が発生しています。発電機の総合試験を済ませておけば防げました。</p></div>`
    : r.outage === 'safe'
      ? `<div class="alert safe"><b>${icon('power')}停電を乗り切った！</b>
        <p>雷で停電しましたが、総合試験ずみの発電機が起動し、お客様の機器は止まりませんでした。</p></div>`
      : month === 7 && !state.tested
        ? `<div class="alert warn"><b>${icon('power')}来月は雷が多い季節</b>
          <p>停電に備えて、「設備」タブで発電機の総合試験（${money(TEST_COST)}）を済ませておこう。</p></div>`
        : '';
  const ending = r.balance < 0 ? '資金が尽きました' : r.won ? `${icon('cup')} 年度末を黒字で締めくくった！` : '年度末は赤字でした';
  const names = ['営業黒字', `PUE ${GOAL.pue}以下`, `稼働率${pct(GOAL.utilization)}以上`];
  const final = r.final ? `<p class="ending ${r.won ? 'won' : ''}">${ending}</p>
    <div class="stars">${r.stars.map((on, i) => `<span class="${on ? 'on' : ''}">${icon('star')}${names[i]}</span>`).join('')}</div>` : '';
  dialog(r.final ? `${month}月の決算・経営終了` : `${month}月の決算`, `
    <div class="lines"><h3>売上</h3>${sales.map(x => row(x, 1)).join('') || line('売上', '0万円')}
      <h3>費用</h3>${costs.map(x => row(x, -1)).join('')}
      ${line('営業利益', signed(r.profit), 'sum')}
      <small class="calc">EBITDA ${money(r.ebitda - r.credit)}・PUE ${r.pue ? r.pue.toFixed(2) : '—'}・稼働率 ${pct(r.utilization)}</small>
    </div>
    <div class="balance">${r.spent ? `<small>今月の設備投資 ${money(-r.spent)}（支払い済み）</small>` : ''}月末資金<b>${money(r.balance)}</b></div>
    ${final}${event}
    ${r.promotions.map(p => `<small class="promo">${icon('staff')}${p}</small>`).join('')}`,
  r.final ? 'もう一度遊ぶ' : `${calendar(state.month + 1)}月へ`, () => {
    if (r.final) state = newGame();
    else nextMonth(state);
    tab = 0;
    changed(state.news[0] ?? `${calendar(state.month)}月の引き合いが届きました`, 'tap');
    window.scrollTo(0, 0);
  }, '');
  if (r.won && !reduced.matches) {
    const banner = modal.querySelector('.won');
    for (let i = 0; i < 24; i++) {
      const bit = document.createElement('i');
      bit.style.background = colors[i % colors.length];
      bit.style.left = `${i * 4 + 3}%`;
      banner.append(bit);
      bit.animate([
        { transform: 'translateY(-220px) rotate(0deg)' },
        { transform: 'translateY(0) rotate(320deg)', opacity: 0 },
      ], { duration: 850 + (i * 167) % 650, delay: (i * 91) % 500, fill: 'backwards' }).onfinish = () => bit.remove();
    }
  }
}

function settle() {
  function close() {
    if (!closeMonth(state)) return;
    save();
    const r = state.report;
    play(r.won ? 'win' : r.outage === 'down' || r.profit < 0 ? 'warn' : r.promotions.length ? 'up' : 'close');
    report();
  }
  const blocked = state.contracts.filter(c => !c.active && c.start <= state.month);
  if (!blocked.length) return close();
  play('warn');
  dialog('開始できない契約があります', `<p>${blocked.map(c => `<b>${c.name}</b>`).join('、')}は設備や人員が足りず、利用を開始できていません。そのぶんの売上は入りません。</p>
    <p class="calc">足りないものは「経営」タブで確認できます。工事が終わると自動で利用開始します。</p>`,
  'このまま決算', close, '準備する');
}

function help(welcome) {
  dialog(welcome ? 'ようこそ、所長！' : '遊び方', `
    <p>雲の上のデータセンター「そらいろDC」を任されました。お客様のサーバーを預かり、場所・電源・冷却を貸す仕事です。今はお客様が少なく、毎月赤字です。<b>年度末（3月）の決算を営業黒字に</b>しよう！</p>
    <div class="howto">
      <p>① <b>案件</b>：毎月届く引き合いから1件受注。ラック貸しは1架ごとの月額、大口は1kWごとの月額＋電気代の実費精算です。</p>
      <p>② <b>設備</b>：利用開始の月までに、ラック・電源・冷却・受電・冗長性（Tier）をそろえよう。工期があり、代金は発注時に払い、完成後15年で減価償却します。</p>
      <p>③ <b>人材</b>：設備が増えたら、保守と24時間監視の担当も増やそう。営業が育つと大口の引き合いが届きます。</p>
      <p>④ <b>月末決算</b>：売上から電気代・人件費・減価償却を引いて営業利益が出ます。月末資金がマイナスで経営終了。PUEは空いているほど悪化するので、受注と投資のバランスが大切です。</p>
      <p>★ボーナス：PUE ${GOAL.pue}以下、稼働率${pct(GOAL.utilization)}以上。停電への備えもお忘れなく。</p>
    </div>
    ${welcome ? '<p class="calc">データセンター業界のくわしい話は、右上の「?」から「業界ノート」でいつでも読めます。</p>'
      : `<button id="note">${icon('book')}業界ノートを読む</button><button id="restart">最初からやり直す</button>`}`,
  welcome ? 'はじめる' : '閉じる', () => modal.close(), '');
  if (!welcome) {
    $('note').onclick = notebook;
    $('restart').onclick = () => dialog('最初からやり直す', '<p>今の経営データを消して、4月から始めます。</p>', 'やり直す', () => {
      state = newGame();
      tab = 0;
      changed('経営スタート！', 'accept');
    });
  }
}

// The 業界ノート: everything researched for the game, read only when the player opens it.
function notebook() {
  const section = (heading, body) => `<details><summary>${heading}</summary>${body}</details>`;
  const entries = list => `<dl class="notes">${list.map(([name, lines, refs]) =>
    `<dt>${name}</dt><dd>${lines.map(text => `<span>${text}</span>`).join('')}${refs ? cite(refs) : ''}</dd>`).join('')}</dl>`;
  const terms = Object.values(glossary).map(([name, text, refs]) => [name, [text], refs]);
  const kinds = Object.entries(kindNotes).map(([id, [text, refs]]) => [`${clients[id].kind}（${clients[id].name}）`, [text], refs]);
  const plant = Object.entries(facilityNotes).map(([k, [basis, real, refs]]) => [facilities[k].name, [basis, real], refs]);
  const crew = Object.entries(roleNotes).map(([role, [text, pay, refs]]) =>
    [roles[role].title, [text, `${pay}。ゲームの給与は年収÷12で月${money(roles[role].pay, 1)}`], refs]);
  const months = memos.map(([text, refs], i) => [`${calendar(i + 1)}月`, [text], refs]);
  const sourceList = Object.values(sources).map(([org, name, year, url]) =>
    `<li><a href="${url}" target="_blank" rel="noopener">${org}「${name}」</a>（${year}）</li>`).join('');
  dialog('業界ノート', `
    <p>ゲームの数字や設定の元になった、データセンター業界の話と出典です。遊ぶのに読む必要はありません。ゲーム用に簡単にしたところは「現実との違い」にまとめています。</p>
    ${section(`用語集（${terms.length}語）`, entries(terms))}
    ${section('お客様の種類', entries(kinds))}
    ${section('設備の価格と工期', entries(plant))}
    ${section('職種と給与', entries(crew))}
    ${section('月ごとの業界メモ', entries(months))}
    ${section('現実との違い', `<ul class="gaps">${gaps.map(g => `<li>${g}</li>`).join('')}</ul>`)}
    ${section(`出典（${Object.keys(sources).length}件）`, `<ol class="sources">${sourceList}</ol>`)}`,
  '閉じる', () => modal.close(), '◀ 遊び方');
  $('back').onclick = () => help(false);
}

function audioButton() {
  setAudio(sound);
  $('audio').innerHTML = icon(sound ? 'sound' : 'mute');
  $('audio').setAttribute('aria-pressed', sound);
}

$('audio').onclick = () => {
  sound = !sound;
  audioButton();
  save();
  if (sound) play('tap');
};
$('help').onclick = () => help(false);
$('settle').onclick = settle;
modal.oncancel = event => { if (state.report) event.preventDefault(); };
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (!['audio', 'confirm', 'settle'].includes(button.id)) play('tap');
  const { tip, gauge } = button.dataset;
  if (tip) showTip(tip);
  if (gauge !== undefined) showGauge(Number(gauge));
  if (button.hasAttribute('data-help')) help(false);
}, true);
$('tabs').innerHTML = ['mail', 'build', 'staff', 'list'].map((symbol, i) =>
  `<button data-tab="${i}">${icon(symbol)}${labels[i]}</button>`).join('');
$('tabs').onclick = event => {
  const button = event.target.closest('button');
  if (button) switchTab(Number(button.dataset.tab));
};
$('desk').onclick = event => {
  const button = event.target.closest('button');
  if (!button || button.dataset.tip) return;
  const { offer: id, build, train: index, hire: role } = button.dataset;
  if (id) offer(id);
  if (build) purchase(build);
  if (index !== undefined) trainDialog(Number(index));
  if (role) hireDialog(role);
  if (button.hasAttribute('data-test')) testDialog();
  if (button.id === 'cancel' && cancel(state)) changed('受注を取り消しました', 'warn');
};
$('coin').innerHTML = icon('coin');
audioButton();
render();
save();
if (state.report) report();
else if (first) help(true);
setInterval(() => {
  if (!document.hidden && !modal.open && !popup.open && !reduced.matches) drawRoom($('room'), state, ++tick);
}, 140);
