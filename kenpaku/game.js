import { beat, countIn, Duel } from './score.js?v=4';
import { Music } from './music.js?v=4';
import { Stage } from './stage.js?v=4';
import { logo } from './logo.js';

const $ = selector => document.querySelector(selector);
logo($('#logo'));
const stage = new Stage($('#stage'), $('header'), $('#panel'));
const rail = $('#rail');
const target = $('#rail .target');
const music = new Music();
const options = $('#options');
const pads = document.querySelectorAll('[data-move]');
const colors = { 弾: '#50ffff', 斬: '#ff6587' };
const sides = ['player', 'enemy'].map(id => ({
  id, value: $(`#${id} b`), hp: $(`#${id} .health i`), posture: $(`#${id} .stance i`),
}));

let mode = 'home';
let duel;
let frozen;
let pauseOffset;
let preparation;
let lastTime, lastTick;

function fitScreen() {
  const viewport = window.visualViewport;
  $('main').style.height = viewport?.scale === 1 && viewport.height ? `${viewport.height}px` : '';
}
window.visualViewport?.addEventListener('resize', fitScreen);
fitScreen();

// Position in percentages so the lane works even before the first visible resize.
// Five visible beats, each with a tick and at most two eighth notes.
const markers = Array.from({ length: 15 }, () => rail.appendChild(document.createElement('i')));

function drawRail(time) {
  const position = time / beat;
  const pulse = Math.max(0, 1 - Math.abs(position - Math.round(position)) * 4);
  target.style.color = duel.next?.special ? '#ffea9b' : colors[duel.next?.kind] || '#fbd598';
  target.style.borderWidth = `${2 + pulse * 2}px`;
  let used = 0;
  function place(at, className, label = '') {
    const node = markers[used++];
    if (node.className !== className) node.className = className;
    if (node.textContent !== label) node.textContent = label;
    if (node.hidden) node.hidden = false;
    node.style.left = `${11 + (at - position) * 26}%`;
  }
  if (duel.next) {
    const until = position + 3.7;
    const notes = [...duel.upcoming(until)];
    for (let i = Math.ceil(position); i <= until; i++) {
      if (i < duel.startAt) place(i, 'tick count');
      else if (notes.some(note => note.at === i)) place(i, 'tick');
      else if (i * beat > duel.consumedUntil) place(i, 'rest', '休');
    }
    for (const { at, kind, special } of notes) {
      const icon = kind === '弾' ? 'guard' : 'slash';
      place(at, `token ${icon}${special ? ' special' : ''}`);
    }
  }
  for (let i = used; i < markers.length; i++) if (!markers[i].hidden) markers[i].hidden = true;
}

function screen(name) {
  mode = name;
  for (const id of ['home', 'intro']) $('#' + id).hidden = name !== 'home';
  for (const id of ['hud', 'play']) $('#' + id).hidden = name !== 'playing' && name !== 'loading';
  for (const id of ['finish', 'result']) $('#' + id).hidden = name !== 'result';
}

function text(id, value) {
  const node = $('#' + id);
  if (node.textContent !== value) node.textContent = value;
}

function feedback(time, countdown) {
  const { last, next, roundEnd } = duel;
  let label = '', hint = '', color = '#ffdf9b';
  if (countdown > 0) {
    label = String(Math.min(2, Math.ceil(countdown / beat)));
    hint = '輪に重なったら、同じ印をタップ';
  } else if (roundEnd) {
    label = roundEnd.won ? '一本！' : '相手に一本';
    color = roundEnd.won ? colors.弾 : colors.斬;
    hint = duel.over ? '勝負あり' : '次の勝負へ';
  } else if (time < duel.startAt * beat - 0.12) {
    label = String(Math.min(countIn, Math.ceil(duel.startAt - time / beat)));
    hint = duel.round === 1 ? '弾く、弾く、一拍休んで、斬る' : `第${duel.round}戦　構え`;
  } else {
    if (last && time - last.time < (last.note?.special ? 0.8 : 0.42)) {
      const early = last.note && last.time < last.note.time;
      if (last.mark === 'perfect') label = '極';
      if (last.mark === 'good') {
        label = early ? '良・早い' : '良・遅い';
        color = '#a2efff';
      }
      if (last.mark === 'miss' || last.mark === 'extra') {
        label = last.mark === 'extra' ? '空振り' : last.timeout ? '見逃し' : '逆の手';
        color = '#ff9a80';
      }
      if (last.note?.special && last.mark !== 'miss') {
        label = last.note.kind === '斬' ? `一閃 −${last.damage}` : last.damage ? '耐えた' : '見切り！';
      }
    }
    if (next.special) {
      label = next.kind === '斬' ? '体幹崩し' : '危機！';
      color = '#ffea9b';
      hint = next.kind === '斬' ? '金の斬線で必殺の一閃！' : '金の盾で必殺を弾け！';
    } else if (next.time - time > 1.05 * beat) hint = `休　・　次は${next.kind === '弾' ? '弾く' : '斬る'}`;
    else hint = next.kind === '弾' ? '弾く' : '斬る';
  }
  $('#judge').style.color = color;
  text('judge', label);
  $('#hint').style.color = next?.special ? '#ffea9b' : colors[hint[0]] || '#fff4d8';
  text('hint', hint);
}

function hud(time, countdown) {
  text('phase', `第${duel.round}戦`);
  text('roundScore', `${duel.wins} : ${duel.losses}`);
  for (const side of sides) {
    const { hp, posture } = duel[side.id];
    if (side.value.textContent !== String(hp)) side.value.textContent = hp;
    side.hp.style.width = `${hp}%`;
    side.posture.style.width = `${posture}%`;
    side.posture.classList.toggle('danger', posture >= 80);
  }
  text('combo', String(duel.combo));
  for (const pad of pads) {
    pad.classList.toggle('charged', !!duel.next?.special && pad.dataset.move === duel.next.kind);
  }
  feedback(time, countdown);
  drawRail(time);
}

function finish() {
  music.stop();
  text('verdict', duel.won ? '勝利' : '敗北');
  text('total', `${duel.wins} : ${duel.losses}`);
  text('record', `最大 ${duel.best} 連　必殺 ${duel.finishers} 回`);
  text('detail', `極 ${duel.perfect}　良 ${duel.good}　失敗 ${duel.miss}　空振り ${duel.extra}`);
  screen('result');
}

function frame(now) {
  if (mode === 'playing') {
    const time = music.time;
    if (Number.isFinite(time) && time !== lastTime) {
      lastTick = now;
      lastTime = time;
    }
    if (!Number.isFinite(time) || now - lastTick > 1500) {
      pause();
      text('menuTitle', '音が止まりました。再開をタップ');
      requestAnimationFrame(frame);
      return;
    }
    const countdown = frozen == null ? 0 : Math.max(0, frozen - time);
    if (!countdown) {
      frozen = null;
      const miss = duel.advance(time);
      if (miss) music.strike(miss);
      if (duel.over && time >= duel.roundEnd.time + 3 * beat) finish();
    }
    if (mode === 'playing') {
      hud(frozen ?? time, countdown);
      stage.draw(frozen ?? time, duel);
    }
  } else if (mode === 'home' || mode === 'loading') {
    stage.draw(now / 1000, null);
  } else {
    stage.draw(mode === 'paused' ? frozen : duel.roundEnd.time + 3 * beat, duel);
  }
  requestAnimationFrame(frame);
}

async function start(resuming = false) {
  if (preparation) return;
  preparation = new AbortController();
  const { signal } = preparation;
  const timer = setTimeout(() => preparation.abort(), 15000);
  $('#error').hidden = true;
  if (resuming) options.close();
  else duel = new Duel();
  frozen = resuming ? pauseOffset - music.delay : null;
  screen('loading');
  hud(frozen ?? -countIn * beat, 0);
  text('judge', '');
  text('hint', '音声を準備中…');
  $('#hint').style.color = '#fff4d8';
  $('#pause svg').setAttribute('hidden', '');
  $('#pause span').hidden = false;
  $('#pause').setAttribute('aria-label', '中止');
  try {
    await music.unlock(pause, signal);
    if (document.hidden || signal.aborted) return;
    if (resuming) {
      music.start(pauseOffset, 2 * beat);
    } else {
      music.start();
    }
    lastTime = frozen ?? -countIn * beat;
    lastTick = performance.now();
    screen('playing');
    hud(frozen ?? music.time, resuming ? 2 * beat : 0);
  } catch (error) {
    if (signal.reason === 'cancel') return;
    preparation.abort();
    console.error('音声を開始できませんでした', error);
    if (resuming) text('menuTitle', '音声エラー。もう一度再開をタップ');
    else {
      text('error', '音声を読み込めませんでした。通信・音声設定を確認して、もう一度「開戦」を押してください。');
      $('#error').hidden = false;
    }
  } finally {
    clearTimeout(timer);
    preparation = null;
    $('#pause svg').removeAttribute('hidden');
    $('#pause span').hidden = true;
    $('#pause').setAttribute('aria-label', '一時停止');
    if (mode === 'loading') {
      if (resuming) {
        mode = 'paused';
        options.showModal();
      } else screen('home');
    }
  }
}

function menu(paused) {
  text('menuTitle', paused ? '一時停止' : '音ずれ調整');
  text('resume', paused ? '再開' : '決定');
  $('#options .back').hidden = !paused;
  options.showModal();
}

function pause() {
  if (mode === 'loading') {
    preparation.abort('cancel');
    return;
  }
  if (mode !== 'playing') return;
  if (frozen == null) {
    const time = music.time;
    pauseOffset = Math.max(-countIn * beat, (Number.isFinite(time) ? time : lastTime) + music.delay);
  }
  frozen = pauseOffset - music.delay;
  mode = 'paused';
  music.stop();
  menu(true);
}

function press(kind) {
  if (mode !== 'playing' || frozen != null || music.ctx.state !== 'running') return;
  const time = music.time;
  const result = duel.press(kind, time);
  if (result) music.strike(result);
  const pad = $(`[data-move="${kind}"]`);
  pad.classList.add('lit');
  setTimeout(() => pad.classList.remove('lit'), 92);
}

for (const pad of pads) {
  pad.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    press(pad.dataset.move);
  });
  pad.addEventListener('click', event => {
    if (event.detail === 0) press(pad.dataset.move);
  });
  pad.addEventListener('contextmenu', event => event.preventDefault());
}
$('#start').onclick = $('#retry').onclick = () => start();
$('#pause').onclick = pause;
$('#tune').onclick = () => menu(false);
$('#delay').oninput = event => {
  const ms = Number(event.target.value);
  music.delay = ms / 1000;
  text('value', `${ms > 0 ? '+' : ''}${ms} ms`);
};
$('#resume').onclick = () => mode === 'paused' ? start(true) : options.close();
options.oncancel = event => {
  if (mode === 'paused') event.preventDefault();
};
for (const button of document.querySelectorAll('.back')) {
  button.onclick = () => {
    options.close();
    $('#error').hidden = true;
    screen('home');
  };
}
document.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (mode === 'playing') {
    if (event.code === 'Escape' || event.code === 'KeyP') {
      event.preventDefault();
      pause();
    } else if (event.code === 'KeyF' || event.code === 'KeyJ') {
      event.preventDefault();
      press(event.code === 'KeyF' ? '弾' : '斬');
    }
  }
});
window.addEventListener('blur', pause);
window.addEventListener('pagehide', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
requestAnimationFrame(frame);
