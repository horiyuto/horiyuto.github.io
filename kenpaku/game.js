import { beat, countIn, Duel, end, finale, goal, notes } from './score.js';
import { Music } from './music.js';
import { Stage } from './stage.js';
import { logo } from './logo.js';

const $ = selector => document.querySelector(selector);
logo($('#logo'));
const stage = new Stage($('#stage'), $('header'), $('#panel'));
const rail = $('#rail');
const c = rail.getContext('2d');
const music = new Music();
const options = $('#options');
const pads = document.querySelectorAll('[data-move]');
const colors = { 弾: '#50ffff', 斬: '#ff6587' };
const rests = Array.from({ length: finale / beat }, (_, i) => i * beat)
  .filter(time => !notes.some(note => note.time === time));
$('.gauge').style.setProperty('--goal', `${goal}%`);
$('#goal').textContent = `${goal}%で勝利`;

let mode = 'home';
let duel;
let frozen;
let pauseOffset;
let starting = false;
let railWidth, railHeight;

new ResizeObserver(([entry]) => {
  railWidth = entry.contentRect.width;
  railHeight = entry.contentRect.height;
  const scale = Math.min(2, devicePixelRatio);
  rail.width = Math.round(railWidth * scale);
  rail.height = Math.round(railHeight * scale);
  c.setTransform(scale, 0, 0, scale, 0, 0);
}).observe(rail);

function circle(x, y, r, color, width, fill) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function drawRail(time) {
  if (!railWidth) return;
  const y = railHeight / 2;
  const radius = Math.min(y * 0.48, railWidth * 0.051);
  const target = radius * 2.18;
  const step = (railWidth - target) / 3.38;
  const xAt = t => target + (t - time) / beat * step;
  c.clearRect(0, 0, railWidth, railHeight);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#484775';
  c.fillRect(target, y - 1, railWidth, 2);
  const pulse = Math.max(0, 1 - Math.abs(time / beat - Math.round(time / beat)) * 4);
  for (let i = Math.ceil(time / beat); i <= time / beat + 4; i++) {
    const x = xAt(i * beat);
    c.fillStyle = '#8f96da';
    c.fillRect(x - 2, y - radius * 1.43, 4, 5);
    c.fillRect(x - 2, y + radius * 1.43 - 5, 4, 5);
    if (i < 0) circle(x, y, 4, '#ffd8a0', 2);
  }
  const color = colors[duel.next?.kind] || '#fbd598';
  circle(target, y, radius * (1.57 + pulse * 0.19), color + '73', 1.5);
  circle(target, y, radius * 1.34, '#ffea9b', 2 + pulse * 2, '#10142e');
  c.font = `bold ${radius * 0.8}px sans-serif`;
  c.setLineDash([3, 4]);
  for (const t of rests) {
    const x = xAt(t);
    if (x < 0 || x > railWidth + radius) continue;
    circle(x, y, radius * 0.69, '#94a6b8', 1, '#0a1322');
    c.fillStyle = '#b9c4d5';
    c.fillText('休', x, y + 1);
  }
  c.setLineDash([]);
  c.font = `900 ${radius * 1.2}px sans-serif`;
  for (let i = duel.index; i < notes.length; i++) {
    const { time: at, kind } = notes[i];
    const x = xAt(at);
    if (x > railWidth + radius * 1.4) break;
    const tint = colors[kind];
    if (kind === '弾') {
      circle(x, y, radius, tint, 2.5, '#0a2d4d');
    } else {
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      c.fillStyle = '#410e30';
      c.strokeStyle = tint;
      c.lineWidth = 2.5;
      const r = radius * 0.88;
      c.fillRect(-r, -r, r * 2, r * 2);
      c.strokeRect(-r, -r, r * 2, r * 2);
      c.restore();
    }
    c.fillStyle = tint;
    c.fillText(kind, x, y + 1);
  }
}

function screen(name) {
  mode = name;
  for (const id of ['home', 'intro']) $('#' + id).hidden = name !== 'home';
  for (const id of ['hud', 'play']) $('#' + id).hidden = name !== 'playing';
  for (const id of ['finish', 'result']) $('#' + id).hidden = name !== 'result';
}

function text(id, value) {
  const node = $('#' + id);
  if (node.textContent !== value) node.textContent = value;
}

function feedback(time, countdown) {
  const { last, next } = duel;
  let label = '', hint = '', color = '#ffdf9b';
  if (countdown > 0) {
    label = String(Math.min(2, Math.ceil(countdown / beat)));
    hint = '輪に重なったら、同じ印をタップ';
  } else if (time < -0.12) {
    label = String(Math.min(countIn, Math.ceil(-time / beat)));
    hint = '弾く、弾く、一拍休んで、斬る';
  } else {
    if (last && time - last.time < 0.42) {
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
    }
    if (!next) hint = '勝負あり';
    else if (next.time - time > 1.05 * beat) hint = `休　・　次は${next.kind === '弾' ? '弾く' : '斬る'}`;
    else hint = next.kind === '弾' ? '弾く' : '斬る';
  }
  $('#judge').style.color = color;
  text('judge', label);
  $('#hint').style.color = hint === '弾く' || hint === '斬る' ? colors[hint[0]] : '#fff4d8';
  text('hint', hint);
}

function hud(time, countdown) {
  const b = time / beat;
  text('phase', b < 16 ? '序ノ段' : b < 48 ? '破ノ段' : b < 64 ? '静ノ段' : '急ノ段');
  text('score', String(duel.score));
  $('#fill').style.width = `${duel.score}%`;
  text('combo', String(duel.combo));
  text('clock', '残り ' + Math.ceil(end - Math.max(-countIn * beat, time)) + ' 秒');
  feedback(time, countdown);
  drawRail(time);
}

function finish() {
  music.stop();
  text('verdict', duel.won ? '勝利' : '敗北');
  text('total', String(duel.score));
  text('record', `最大 ${duel.best} 連`);
  text('detail', `極 ${duel.perfect}　良 ${duel.good}　失敗 ${duel.miss}　空振り ${duel.extra}`);
  screen('result');
}

function frame(now) {
  if (mode === 'playing') {
    const time = music.time;
    const countdown = frozen == null ? 0 : Math.max(0, frozen - time);
    if (!countdown) {
      frozen = null;
      const miss = duel.advance(time);
      if (miss) music.strike(miss);
      if (time >= end) finish();
    }
    if (mode === 'playing') {
      hud(frozen ?? time, countdown);
      stage.draw(frozen ?? time, duel);
    }
  } else if (mode === 'home') {
    stage.draw(now / 1000, null);
  } else {
    stage.draw(mode === 'paused' ? frozen : end, duel);
  }
  requestAnimationFrame(frame);
}

async function start(resuming = false) {
  if (starting) return;
  starting = true;
  $('#error').hidden = true;
  const button = resuming ? $('#resume') : mode === 'result' ? $('#retry') : $('#start');
  button.disabled = true;
  try {
    await music.unlock(pause);
    if (document.hidden) return;
    if (resuming) {
      frozen = pauseOffset - music.delay;
      music.start(pauseOffset, 2 * beat);
      options.close();
    } else {
      duel = new Duel();
      frozen = null;
      music.start();
    }
    screen('playing');
    hud(frozen ?? music.time, resuming ? 2 * beat : 0);
  } catch (error) {
    console.error('音声を開始できませんでした', error);
    text('error', '音声を開始できませんでした。ブラウザの音声設定をご確認ください。');
    $('#error').hidden = false;
  } finally {
    starting = false;
    button.disabled = false;
  }
}

function menu(paused) {
  text('menuTitle', paused ? '一時停止' : '音ずれ調整');
  text('resume', paused ? '再開' : '決定');
  $('#options .back').hidden = !paused;
  options.showModal();
}

function pause() {
  if (mode !== 'playing') return;
  if (frozen == null) {
    pauseOffset = Math.max(-countIn * beat, music.time + music.delay);
    frozen = pauseOffset - music.delay;
  }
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
