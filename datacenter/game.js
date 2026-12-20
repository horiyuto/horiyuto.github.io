import {
  resources, facilities, team, hiring, salary, tuition, goal, level, offers, newGame,
  ledger, accept, cancel, invest, closeMonth, nextMonth,
} from './engine.js';
import { icon, drawRoom } from './pixels.js';
import { play, setAudio } from './sound.js';

const $ = id => document.getElementById(id);
const key = 'sorairo-server-v1';
const money = n => `${n === 0 ? 0 : n.toLocaleString('ja-JP')}万円`;
const signed = n => `<b class="${n < 0 ? 'negative' : 'positive'}">${n > 0 ? '+' : ''}${money(n)}</b>`;
const labels = ['案件', '設備', '人材', '契約'];
const symbols = ['server', 'power', 'cooling', 'staff'];
const colors = ['#568fe6', '#ffc445', '#32cae7', '#ff899e'];
const modal = $('modal');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let state = newGame();
let sound = true;
let tab = 0;
let tick = 0;
let saved = true;
try {
  const data = JSON.parse(localStorage.getItem(key));
  if (data) {
    state = data.state;
    sound = data.sound;
  }
} catch (error) {
  console.error(error);
  $('notice').textContent = 'セーブデータを読み込めませんでした。';
}

function save() {
  try {
    localStorage.setItem(key, JSON.stringify({ state, sound }));
    saved = true;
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
  bubble.animate([{ opacity: 1 }, { opacity: 1, offset: .75 }, { opacity: 0 }], 1600);
}

function title(heading, note) {
  return `<div class="section-title"><h2>${heading}</h2><span>${note}</span></div>`;
}

function stamp(id) {
  return `<span class="stamp ${typeof id === 'number' ? 'operator' : id}">${icon(id)}</span>`;
}

function card(client, index) {
  const open = index !== undefined;
  const tag = open ? 'button' : 'div';
  const metrics = client.need.map((n, i) =>
    `<span class="amount"><span class="sr">${resources[i]}</span>${icon(symbols[i])}${n}</span>`).join('');
  return `<${tag} class="row" ${open ? `data-offer="${index}"` : ''}>
    ${stamp(client.icon)}
    <span class="info">
      <span class="pair"><strong>${client.name}</strong><span class="price">${client.fee}万<small> / 月</small></span></span>
      <span class="detail">${open ? client.months : `残り${client.remaining ?? client.months}`}か月${metrics}</span>
    </span>
  </${tag}>`;
}

function shortage(short) {
  return short.map((n, i) => n ? `${resources[i]} ${n}` : '').filter(Boolean).join('・');
}

function orders(book, order) {
  if (!order) {
    return `${title('案件を選ぼう', '毎月更新・月1件まで')}
      <div class="cards">${offers(state).map(card).join('')}</div>`;
  }
  const missing = shortage(book.short);
  return `${title('今月の受注', '今月中は変更できます')}
    <div class="cards">${card(order)}
      <div class="hint">${missing
        ? `<b class="negative">不足：${missing}</b><br>設備の増設やスタッフの採用・研修で補おう。`
        : `準備完了！ ${state.month}月の売上は ${money(book.sales)} の予定です。「月を進める」で決算しよう。`}</div>
    </div><button class="cancel" id="cancel">受注を取り消す</button>`;
}

function equipment(book) {
  return `${title('設備を増設', '1基あたりの費用')}
    <div class="cards">${facilities.map((f, i) => `
      <button class="row" data-build="${i}">${stamp(symbols[i])}
        <span class="info">
          <span class="pair"><strong>${f.name}</strong><span>${money(f.price)}</span></span>
          <span class="detail">${resources[i]} +${f.size}
            ${book.short[i] ? `<b class="negative">あと${book.short[i]}不足</b>` : `現在 ${state.units[i]}基`}</span>
        </span>
      </button>`).join('')}</div>`;
}

function people(book) {
  const total = state.xp.length;
  const need = book.short[3];
  return `${title('スタッフ育成', need ? `<b class="negative">人員が${need}不足</b>` : '稼働3か月でLvアップ')}
    <div class="cards">${state.xp.map((xp, i) => `
      <div class="row job">${stamp(i)}<p><strong>${team[i]} Lv.${level(xp)}</strong><br>
        <small>人員 ${level(xp) + 2} ${xp < 6 ? `・経験 ${xp % 3}/3` : '・最高Lv'}</small></p>
        ${xp < 6 ? `<button data-train="${i}">研修 ${tuition}万</button>` : ''}</div>`).join('')}
      ${total < team.length ? `<button class="row" id="hire">${stamp(total)}
        <span class="info"><span class="pair"><strong>${team[total]}を採用</strong>${money(hiring)}</span>
        <span class="detail">人員 +3 ・ 給与 月${salary}万</span></span></button>` : ''}
    </div>`;
}

function contracts(book) {
  return `${title(`契約中 ${state.contracts.length}件`, `月間売上 ${money(book.sales)}`)}
    <div class="cards">${state.contracts.map(client => card(client)).join('')
      || '<p class="hint">まだ契約はありません。<br>「案件」から最初の仕事を受注しよう。</p>'}</div>`;
}

function render() {
  const book = ledger(state);
  const { short, capacity, load } = book;
  const order = state.contracts.find(c => c.start === state.month);
  $('month').textContent = state.month;
  $('cash').textContent = state.cash.toLocaleString('ja-JP');
  $('gauges').innerHTML = resources.map((label, i) => `
    <div class="gauge ${short[i] ? 'over' : ''}" style="--fill:${colors[i]}">
      <div class="gauge-label">${icon(symbols[i])}${label}</div>
      <div class="value"><b>${load[i]}</b> / ${capacity[i]}</div>
      <div class="meter"><i style="width:${Math.min(100, load[i] / capacity[i] * 100)}%"></i></div>
    </div>`).join('');
  const missing = [false, short.slice(0, 3).some(Boolean), !!short[3], false];
  for (const [index, button] of [...$('tabs').children].entries()) {
    button.setAttribute('aria-pressed', index === tab);
    button.classList.toggle('required', missing[index]);
  }
  $('desk').innerHTML = [orders, equipment, people, contracts][tab](book, order);
  $('net').innerHTML = signed(book.profit - state.spent);
  $('settle').classList.toggle('warning', missing.some(Boolean));
  $('settle').textContent = missing[1] ? '設備が不足' : missing[2] ? '人員が不足' : '月を進める';
  drawRoom($('room'), state, tick);
}

function switchTab(index) {
  tab = index;
  render();
  $('desk').animate(reduced.matches ? [] : [{ opacity: .5 }, { opacity: 1 }], 160);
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

function line(name, amount, style = '') {
  return `<div class="pair ${style}"><span>${name}</span>${amount}</div>`;
}

function changed(text, cue) {
  modal.close();
  save();
  render();
  effect(text);
  play(cue);
}

function offer(index) {
  const client = offers(state)[index];
  const book = ledger(state, [...state.contracts, client]);
  const needs = resources.map((name, i) => line(
    name, `${book.load[i]} / ${book.capacity[i]}${book.short[i] ? `（${book.short[i]}不足）` : ''}`,
    book.short[i] ? 'negative' : '',
  )).join('');
  dialog('受注の確認', `${card(client)}
    <div><small>受注後の使用量 / 上限</small>${needs}</div>
    <p class="hint">${shortage(book.short)
      ? '受注後に不足分を補う必要があります。今月中なら受注を取り消せます。'
      : '今の設備とスタッフで引き受けられます。'}<br>
      契約期間の売上：${money(client.fee * client.months)}</p>`, '受注する', () => {
    if (accept(state, index)) changed('新しい契約を獲得！', 'accept');
  });
}

function purchase(type, index) {
  const f = facilities[index];
  const build = type === 'build';
  const hire = type === 'hire';
  const cost = build ? f.price : hire ? hiring : tuition;
  const heading = build ? `${f.name}を増設` : hire ? `${team[state.xp.length]}を採用` : `${team[index]}の研修`;
  const note = build ? `${resources[index]}の上限 +${f.size}。維持費が毎月${money(f.upkeep)}増えます。`
    : hire ? `人員の上限 +3。給与が毎月${money(salary)}増えます。`
    : `Lv.${level(state.xp[index])} → Lv.${level(state.xp[index]) + 1}。人員の上限 +1。給与は変わりません。`;
  const allowed = state.cash >= cost;
  dialog(heading, `<p>${note}</p><div>${line('現在の資金', money(state.cash))}
    ${line('今すぐ支払い', money(-cost))}${line('残り資金', signed(state.cash - cost), 'sum')}</div>
    <p class="hint">${allowed ? '受注を取り消しても、この支払いは戻りません。'
      : '資金が足りません。今月の受注は「案件」で取り消せます。'}</p>`,
  allowed ? `${cost}万で${build ? '増設' : hire ? '採用' : '研修'}` : '戻る', () => {
    if (!allowed) return modal.close();
    if (invest(state, type, index)) changed(`${heading}！`, build ? 'build' : 'up');
  }, allowed ? '戻る' : '');
}

function report() {
  const r = state.report;
  const won = r.final && r.balance >= goal;
  const ending = r.balance < 0 ? '資金が尽きました' : won ? `${icon('cup')} 目標達成！` : `目標まであと${money(goal - r.balance)}`;
  const status = r.final ? `<p class="ending ${won ? 'won' : ''}">${ending}</p>` : [
    ...r.promotions, ...r.expired.map(name => `${name}の契約満了`),
  ].map(text => `<small>${text}</small>`).join('<br>');
  dialog(r.final ? `${state.month}月の決算・経営終了` : `${state.month}月の決算`, `
    <div>${line('売上', money(r.sales))}${line('電気代', money(-r.electricity))}
    ${line('設備維持費', money(-r.upkeep))}${line('給与', money(-r.payroll))}
    ${line('設備・採用・研修', money(-state.spent))}
    ${line('月間収支', signed(r.profit - state.spent), 'sum')}</div>
    <div class="balance">月末資金<b>${money(r.balance)}</b></div>${status}`,
  r.final ? 'もう一度遊ぶ' : `${state.month + 1}月へ`, () => {
    if (r.final) state = newGame();
    else nextMonth(state);
    tab = 0;
    changed(`${state.month}月の案件が届きました`, 'tap');
    window.scrollTo(0, 0);
  }, '');
  if (won && !reduced.matches) {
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
  const { short } = ledger(state);
  if (short.some(Boolean)) {
    play('warn');
    switchTab(short.slice(0, 3).some(Boolean) ? 1 : 2);
    effect('不足分を補うか、受注を取り消そう');
    return;
  }
  function close() {
    if (!closeMonth(state)) return;
    save();
    const r = state.report;
    play(r.final && r.balance >= goal ? 'win' : r.profit < 0 ? 'warn' : r.promotions.length ? 'up' : 'close');
    report();
  }
  if (state.contracts.length) close();
  else dialog('契約がありません', '<p>売上がない月も維持費と給与がかかります。このまま決算しますか？</p>', '月を進める', close);
}

function help() {
  dialog('遊び方', `<p>雲の上のデータセンターを経営して、12月末に資金${money(goal)}をめざそう！</p>
    <p>① <b>案件</b>で毎月1件まで受注。契約中は毎月売上が入り、満了まで設備と人員を使います。</p>
    <p>② <b>設備・人材</b>で赤い不足分を補おう。人員は作業できる量。稼働3か月か研修でレベルが上がり、1人の作業量が増えます。</p>
    <p>③ <b>月を進める</b>と決算。収支予想には支払い済みの投資も含みます。電力1につき月3万円、ほかに設備維持費と給与がかかります。月末資金がマイナスなら経営終了です。</p>
    <button id="restart">最初からやり直す</button>`, '閉じる', () => modal.close(), '');
  $('restart').onclick = () => dialog('最初からやり直す', '<p>今の経営データを消して、1月から始めます。</p>', 'やり直す', () => {
    state = newGame();
    tab = 0;
    changed('経営スタート！', 'accept');
  });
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
$('help').onclick = help;
$('settle').onclick = settle;
modal.oncancel = event => { if (state.report) event.preventDefault(); };
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button && !['audio', 'confirm', 'settle'].includes(button.id)) play('tap');
}, true);
$('tabs').innerHTML = ['mail', 'build', 'staff', 'list'].map((symbol, i) =>
  `<button data-tab="${i}">${icon(symbol)}${labels[i]}</button>`).join('');
$('tabs').onclick = event => {
  const button = event.target.closest('button');
  if (button) switchTab(Number(button.dataset.tab));
};
$('desk').onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { offer: id, build, train } = button.dataset;
  if (id !== undefined) offer(Number(id));
  if (build !== undefined) purchase('build', Number(build));
  if (train !== undefined) purchase('train', Number(train));
  if (button.id === 'hire') purchase('hire');
  if (button.id === 'cancel' && cancel(state)) changed('受注を取り消しました', 'warn');
};
$('coin').innerHTML = icon('coin');
$('target').innerHTML = `${icon('cup')}目標　12月末に資金 <b>${money(goal)}</b>`;
audioButton();
render();
save();
if (state.report) report();
setInterval(() => {
  if (!document.hidden && !modal.open && !reduced.matches) drawRoom($('room'), state, ++tick);
}, 140);
