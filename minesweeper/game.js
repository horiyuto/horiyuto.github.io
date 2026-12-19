// Screen and input handling for ほりほりスイーパー. Rules live in engine.js.
(function () {
  'use strict';

  const E = window.MinesEngine;
  const S = window.MinesSprites;
  const Fx = window.MinesFx;
  const Sound = window.MinesSound;
  const $ = (selector) => document.querySelector(selector);

  const STORE_KEY = 'horiyuto-minesweeper';
  const LEVEL_NAMES = { easy: 'かんたん', normal: 'ふつう', hard: 'むずかしい', custom: 'カスタム' };
  const HOLD_MS = { short: 300, normal: 450, long: 700 };
  const CELL_MIN = { small: { coarse: 22, fine: 16 }, normal: { coarse: 30, fine: 22 }, large: { coarse: 40, fine: 30 } };
  const CELL_MAX = 44;
  const BOARD_PAD = 4;
  const MOVE_SLOP = 10;
  const CONFIRM_MS = 3000;
  const CONFETTI = { pieces: 36, bestPieces: 64, colors: ['#ffdf73', '#7ee0a1', '#ff9fae', '#85d9ff', '#ddafff', '#ffffff'], ms: 3200 };
  // A tuft of grass leaves an opened cell in 4 pixel-art steps: [scale, rise in cells].
  const PEEL = { ms: 240, steps: [[1, 0], [0.85, -0.2], [0.65, -0.45], [0.35, -0.75]] };
  const DESCRIBE = { hidden: '未開封', flag: '旗', mine: 'ボム', boom: 'ボム（ほってしまったマス）', wrong: '旗（ボムではなかった）' };
  const DEFAULTS = {
    level: 'easy',
    custom: { width: 12, height: 12, mines: 24 },
    longPress: true,
    hold: 'normal',
    chord: true,
    cellSize: 'normal',
    sound: true,
    volume: 70,
    music: true,
    musicVolume: 60,
    best: {},
  };

  const el = {
    board: $('#board'),
    wrap: $('#wrap'),
    mines: $('#mines-left'),
    timer: $('#timer'),
    face: $('#restart'),
    message: $('#message'),
    again: $('#again'),
    hint: $('#hint'),
    customSize: $('#custom-size'),
    levels: Array.from(document.querySelectorAll('[data-level]')),
    modes: Array.from(document.querySelectorAll('[data-mode]')),
    dialog: $('#settings'),
    openSettings: $('#open-settings'),
    width: $('#custom-width'),
    height: $('#custom-height'),
    count: $('#custom-mines'),
    note: $('#custom-note'),
    error: $('#custom-error'),
    startCustom: $('#start-custom'),
    longPress: $('#opt-longpress'),
    hold: $('#opt-hold'),
    chord: $('#opt-chord'),
    size: $('#opt-size'),
    soundToggle: $('#sound-toggle'),
    sound: $('#opt-sound'),
    volume: $('#opt-volume'),
    volumeValue: $('#volume-value'),
    soundError: $('#sound-error'),
    music: $('#opt-music'),
    musicVolume: $('#opt-music-volume'),
    musicVolumeValue: $('#music-volume-value'),
    musicError: $('#music-error'),
  };

  const coarse = window.matchMedia('(pointer: coarse)');
  const portrait = window.matchMedia('(orientation: portrait)');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const seed = new URLSearchParams(location.search).get('seed');
  const rng = seed === null ? Math.random : E.createRng(/^\d+$/.test(seed) ? Number(seed) : seed);

  let prefs = loadPrefs();
  let game = null;
  let levelKey = 'easy';
  let mode = 'dig';
  let cells = [];
  let focusIndex = 0;
  let timerId = 0;
  let press = null;
  let suppress = { index: -1, until: 0 };
  let lastInput = 'mouse';
  let pending = null;
  let confetti = null;
  let shownProblem = '';
  let tufts = null;
  let grass = null;
  const tuftLayer = document.createElement('canvas');
  tuftLayer.className = 'tufts';
  tuftLayer.hidden = true;
  tuftLayer.setAttribute('aria-hidden', 'true');

  function loadPrefs() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
    } catch (error) {
      console.warn('せっていを読みこめませんでした', error);
    }
    const out = Object.assign({}, DEFAULTS, saved);
    if (!E.validateConfig(out.custom).ok) out.custom = DEFAULTS.custom;
    if (!LEVEL_NAMES[out.level]) out.level = DEFAULTS.level;
    if (!HOLD_MS[out.hold]) out.hold = DEFAULTS.hold;
    if (!CELL_MIN[out.cellSize]) out.cellSize = DEFAULTS.cellSize;
    out.longPress = out.longPress !== false;
    out.chord = out.chord !== false;
    out.sound = out.sound !== false;
    out.volume = Number.isFinite(out.volume) ? Math.max(0, Math.min(100, Math.round(out.volume))) : DEFAULTS.volume;
    out.music = out.music !== false;
    out.musicVolume = Number.isFinite(out.musicVolume)
      ? Math.max(0, Math.min(100, Math.round(out.musicVolume))) : DEFAULTS.musicVolume;
    const best = {};
    for (const key of Object.keys(E.LEVELS)) {
      const ms = out.best && out.best[key];
      if (Number.isFinite(ms) && ms > 0) best[key] = ms;
    }
    out.best = best;
    return out;
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(prefs));
      return true;
    } catch (error) {
      console.warn('せっていを保存できませんでした', error);
      return false;
    }
  }

  function say(text, tone) {
    el.message.textContent = text;
    el.message.dataset.tone = tone || '';
  }

  function seconds(ms) {
    return (ms / 1000).toFixed(1);
  }

  // ---- board ----

  function newGame(key) {
    const base = key === 'custom' ? prefs.custom : E.LEVELS[key];
    const config = E.orient(base, portrait.matches);
    game = E.createGame(config);
    levelKey = key;
    if (prefs.level !== key) {
      prefs.level = key;
      savePrefs();
    }
    clearPending();
    stopTimer();
    cancelPress();
    clearEffects();
    focusIndex = Math.floor(game.height / 2) * game.width + Math.floor(game.width / 2);
    buildBoard();
    layout();
    updateLevels();
    updateHud();
    setMood('idle');
    el.again.hidden = true;
    const turned = config.width !== base.width ? '（画面に合わせて縦向き）' : '';
    const best = prefs.best[key] ? `・ベスト${seconds(prefs.best[key])}秒` : '';
    say(`${LEVEL_NAMES[key]} ${game.width}×${game.height}・ボム${game.mines}個${best}\nさいしょにほるマスは安全です${turned}`);
  }

  function buildBoard() {
    const frag = document.createDocumentFragment();
    cells = new Array(game.total);
    for (let y = 0; y < game.height; y++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      for (let x = 0; x < game.width; x++) {
        const i = y * game.width + x;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.setAttribute('role', 'gridcell');
        cell.dataset.i = String(i);
        cell.tabIndex = i === focusIndex ? 0 : -1;
        cells[i] = cell;
        paint(i);
        row.append(cell);
      }
      frag.append(row);
    }
    stopTufts();
    el.board.replaceChildren(frag, tuftLayer);
    el.board.setAttribute('aria-label', `盤面 ${game.width}×${game.height}`);
  }

  function paint(i) {
    const view = E.cellView(game, i);
    const cell = cells[i];
    cell.className = view.kind === 'open' ? `cell open n${view.count}` : `cell ${view.kind}`;
    const x = i % game.width;
    const y = (i - x) / game.width;
    const what = view.kind === 'open' ? (view.count ? `数字${view.count}` : '空き') : DESCRIBE[view.kind];
    cell.setAttribute('aria-label', `${y + 1}行${x + 1}列 ${what}`);
  }

  function flash(indexes) {
    for (const i of indexes) {
      const cell = cells[i];
      cell.classList.remove('flash', 'plant');
      void cell.offsetWidth;
      cell.classList.add('flash');
    }
  }

  // ---- sound and effects ----

  // A sound problem is added after the move's own message, once, so it is neither hidden nor
  // repeated; the speaker button and the settings keep showing it.
  function cue(sound) {
    if (!sound || !prefs.sound) return;
    if (Sound.play(sound.name, sound.arg) || !Sound.problem || shownProblem === Sound.problem) return;
    shownProblem = Sound.problem;
    const note = `音を鳴らせませんでした：${Sound.problem}（右上のスピーカーでオフにできます）`;
    const text = el.message.textContent.trim();
    say(text ? `${text}\n${note}` : note, el.message.dataset.tone || 'warn');
    showSound();
  }

  // Board-level CSS effects run once per game (newGame clears them), so they need no forced reflow.
  // Reduced motion skips all of them.
  function animate(index, result) {
    if (calm.matches) return;
    if (result.outcome === 'flagged' || result.outcome === 'unflagged') {
      const cell = cells[index];
      void cell.offsetWidth;
      cell.classList.add('plant');
      return;
    }
    let origin = index;
    let targets = result.changed;
    if (result.outcome === 'lost') {
      origin = game.exploded;
      cells[origin].classList.add('burst');
      targets = targets.filter((i) => i !== origin && E.cellView(game, i).kind !== 'flag');
      el.board.classList.add('shake');
    } else if (result.outcome === 'won') {
      for (const i of targets) if (game.view[i] === E.FLAGGED) cells[i].classList.add('plant');
      targets = targets.filter((i) => game.view[i] === E.OPEN);
    }
    peel(targets, origin);
  }

  function grassSprite() {
    if (!grass) {
      grass = document.createElement('canvas');
      grass.width = grass.height = S.SIZE;
      S.draw(grass.getContext('2d'), 'hidden', 0, 0, 1);
    }
    return grass;
  }

  // Grass flies off the opened cells ring by ring from `origin`. It is drawn on one canvas over the
  // board, so even a 30×30 flood is a single layer and a few hundred drawImage calls per frame.
  function peel(targets, origin) {
    if (!targets.length) return;
    const now = performance.now();
    if (!tufts) {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = el.board.clientWidth;
      const h = el.board.clientHeight;
      tuftLayer.width = Math.round(w * ratio);
      tuftLayer.height = Math.round(h * ratio);
      tuftLayer.style.width = `${w}px`;
      tuftLayer.style.height = `${h}px`;
      const ctx = tuftLayer.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.imageSmoothingEnabled = false;
      tufts = { ctx, w, h, items: [], frame: 0 };
      tuftLayer.hidden = false;
    }
    const first = cells[0];
    const size = first.offsetWidth;
    const delays = Fx.waveDelays(targets, origin, game.width);
    targets.forEach((i, n) => {
      const x = i % game.width;
      const y = (i - x) / game.width;
      tufts.items.push({ x: first.offsetLeft + x * size, y: first.offsetTop + y * size, size, at: now + delays[n] });
    });
    tuftLayer.dataset.origin = String(origin);
    tuftLayer.dataset.count = String(targets.length);
    tuftLayer.dataset.span = String(Math.max(...delays));
    cancelAnimationFrame(tufts.frame);
    drawTufts(now);
  }

  function drawTufts(now) {
    const { ctx, w, h, items } = tufts;
    const img = grassSprite();
    ctx.clearRect(0, 0, w, h);
    let alive = 0;
    for (const item of items) {
      const progress = (now - item.at) / PEEL.ms;
      if (progress >= 1) continue;
      items[alive++] = item;
      const [scale, rise] = PEEL.steps[progress < 0 ? 0 : Math.floor(progress * PEEL.steps.length)];
      const s = item.size * scale;
      ctx.drawImage(img, item.x + (item.size - s) / 2, item.y + item.size - s + rise * item.size, s, s);
    }
    items.length = alive;
    if (alive) tufts.frame = requestAnimationFrame(drawTufts);
    else stopTufts();
  }

  function stopTufts() {
    if (!tufts) return;
    cancelAnimationFrame(tufts.frame);
    tufts = null;
    tuftLayer.hidden = true;
    tuftLayer.width = tuftLayer.height = 0;
  }

  function celebrate(best) {
    el.board.classList.add('cleared');
    if (calm.matches) return;
    clearConfetti();
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    const count = best ? CONFETTI.bestPieces : CONFETTI.pieces;
    for (let n = 0; n < count; n++) {
      const piece = document.createElement('i');
      const size = 6 + 2 * Math.floor(Math.random() * 3);
      piece.style.cssText = `--x:${(Math.random() * 100).toFixed(1)}vw;--s:${size}px;`
        + `--c:${CONFETTI.colors[n % CONFETTI.colors.length]};--dx:${Math.round(Math.random() * 120 - 60)}px;`
        + `--r:${Math.round(Math.random() * 720 - 360)}deg;--t:${(1.6 + Math.random() * 1.2).toFixed(2)}s;`
        + `--wait:${Math.round(Math.random() * 350)}ms`;
      layer.append(piece);
    }
    document.body.append(layer);
    confetti = { layer, timer: setTimeout(clearConfetti, CONFETTI.ms) };
  }

  function clearConfetti() {
    if (!confetti) return;
    clearTimeout(confetti.timer);
    confetti.layer.remove();
    confetti = null;
  }

  function clearEffects() {
    clearConfetti();
    el.board.classList.remove('shake', 'cleared');
  }

  function showSound() {
    el.soundToggle.setAttribute('aria-pressed', String(prefs.sound));
    el.soundToggle.dataset.problem = String(Boolean(Sound.problem));
    el.soundToggle.title = Sound.problem
      ? `効果音：鳴らせません（${Sound.problem}）`
      : prefs.sound ? '音（効果音・BGM）：オン（押すとオフ）' : '音（効果音・BGM）：オフ（押すとオン）';
    el.sound.checked = prefs.sound;
    el.volume.value = String(prefs.volume);
    el.volume.disabled = !prefs.sound;
    el.volumeValue.textContent = `${prefs.volume}%`;
    el.soundError.textContent = Sound.problem ? `音を鳴らせませんでした：${Sound.problem}` : '';
    el.music.checked = prefs.music;
    el.music.disabled = !prefs.sound;
    el.musicVolume.value = String(prefs.musicVolume);
    el.musicVolume.disabled = !prefs.sound || !prefs.music;
    el.musicVolumeValue.textContent = `${prefs.musicVolume}%`;
    const musicProblem = Sound.music.problem;
    el.musicError.textContent = musicProblem ? `${musicProblem}。BGM なしで遊べます` : '';
  }

  function setSound(on) {
    prefs.sound = on;
    Sound.setEnabled(on);
    if (on) Sound.unlock();
    savePrefs();
    showSound();
    if (on) cue({ name: 'flag', arg: 0 });
  }

  // Fit the board to the free space, but never below a comfortable tap size; the rest scrolls.
  function layout() {
    if (!game) return;
    const style = getComputedStyle(el.wrap);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + BOARD_PAD * 2;
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + BOARD_PAD * 2;
    const fit = Math.floor(Math.min((el.wrap.clientWidth - padX) / game.width, (el.wrap.clientHeight - padY) / game.height));
    const min = CELL_MIN[prefs.cellSize][coarse.matches ? 'coarse' : 'fine'];
    const cell = `${Math.max(min, Math.min(CELL_MAX, fit))}px`;
    if (cell !== el.board.style.getPropertyValue('--cell')) stopTufts();
    el.board.style.setProperty('--cell', cell);
  }

  // ---- hud ----

  function updateHud() {
    const left = E.remainingMines(game);
    el.mines.textContent = left < 0 ? `-${String(-left).padStart(2, '0')}` : String(left).padStart(3, '0');
    updateTimer();
  }

  function updateTimer() {
    const s = Math.min(999, Math.floor(E.elapsedMs(game, Date.now()) / 1000));
    el.timer.textContent = String(s).padStart(3, '0');
  }

  function startTimer() {
    stopTimer();
    timerId = setInterval(updateTimer, 250);
  }

  function stopTimer() {
    clearInterval(timerId);
    timerId = 0;
  }

  function setMood(mood) {
    el.face.dataset.mood = mood;
  }

  function updateLevels() {
    for (const button of el.levels) button.setAttribute('aria-pressed', String(button.dataset.level === levelKey));
    el.customSize.textContent = `${prefs.custom.width}×${prefs.custom.height}`;
  }

  function updateHint() {
    if (coarse.matches) {
      el.hint.textContent = mode === 'flag'
        ? 'タップ：旗を立てる・はずす'
        : `タップ：ほる　${prefs.longPress ? '長押し：旗' : '旗は「はた」で'}`;
    } else {
      el.hint.textContent = mode === 'flag'
        ? 'クリック：旗を立てる・はずす'
        : '左クリック：ほる　右クリック：旗　数字クリック：まわりをほる';
    }
  }

  function setMode(next) {
    mode = next;
    for (const button of el.modes) button.setAttribute('aria-pressed', String(button.dataset.mode === next));
    el.wrap.dataset.mode = next;
    updateHint();
  }

  // ---- actions ----

  function act(index, action) {
    if (E.isFinished(game)) {
      say(game.status === 'won'
        ? 'クリアずみです。もういちど遊ぶときは「もういちど」か、もぐらを押してね'
        : 'ボムが起きてしまいました。もういちど遊ぶときは「もういちど」か、もぐらを押してね', 'warn');
      return;
    }
    const wasReady = game.status === 'ready';
    const opts = { rng, now: Date.now() };
    let result;
    if (action === 'flag') result = E.toggleFlag(game, index);
    else if (action === 'chord') result = E.chord(game, index, opts);
    else result = E.reveal(game, index, opts);
    if (result.outcome === 'ignored') {
      explain(result, index, action);
      cue(Fx.soundFor(action, result, null));
      return;
    }
    clearPending();
    for (const i of result.changed) paint(i);
    animate(index, result);
    const sound = Fx.soundFor(action, result, E.cellView(game, index));
    if (wasReady && game.status !== 'ready') startTimer();
    updateHud();
    if (result.outcome === 'won' || result.outcome === 'lost') {
      finish(result.outcome, sound);
      return;
    }
    if (wasReady && game.status === 'playing') say('いいスタート！ 数字は、まわり8マスにいるボムの数だよ');
    else if (el.message.dataset.tone === 'warn') say('');
    cue(sound);
  }

  function explain(result, index, action) {
    if (result.reason === 'flagged') {
      say('旗のあるマスはほれません。ほるときは先に旗をはずしてね', 'warn');
      flash([index]);
    } else if (result.reason === 'open' && action === 'flag') {
      say('ほったマスには旗を立てられません', 'warn');
    } else if (result.reason === 'flag-mismatch') {
      say(`まわりの旗は${result.flagged}本、数字は${result.count}。旗の数をそろえるとまとめてほれます`, 'warn');
      flash(result.targets.concat(index));
    }
  }

  function finish(outcome, sound) {
    stopTimer();
    updateTimer();
    cancelPress();
    const ms = E.elapsedMs(game, Date.now());
    if (outcome === 'won') {
      setMood('win');
      let note = '';
      let record = false;
      if (levelKey !== 'custom') {
        const best = prefs.best[levelKey];
        if (!best || ms < best) {
          prefs.best[levelKey] = ms;
          record = true;
          note = best ? '　ベスト更新！' : '　はじめての記録！';
          if (!savePrefs()) note += '\n（このブラウザでは記録を保存できませんでした）';
        } else {
          note = `　ベスト ${seconds(best)}秒`;
        }
      }
      celebrate(record);
      say(`クリア！ ${seconds(ms)}秒${note}`, 'win');
      cue(sound);
      if (record) cue({ name: 'best', arg: 0 });
    } else {
      setMood('lose');
      say(`ボムを起こしちゃった…（${seconds(ms)}秒）`, 'lose');
      cue(sound);
    }
    el.again.hidden = false;
  }

  // Restarting or switching level mid-game needs a second press, so a stray tap cannot wipe progress.
  function requestNewGame(key, button) {
    const armed = pending && pending.button === button && pending.until > Date.now();
    if (game && game.status === 'playing' && !armed) {
      clearPending();
      button.classList.add('confirm');
      pending = { button, until: Date.now() + CONFIRM_MS, timer: setTimeout(expirePending, CONFIRM_MS) };
      const what = key === levelKey ? 'はじめから' : `「${LEVEL_NAMES[key]}」で`;
      say(`ゲームのとちゅうです。もう一度押すと${what}やり直します`, 'warn');
      return;
    }
    newGame(key);
    cue({ name: 'restart', arg: 0 });
  }

  function clearPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.button.classList.remove('confirm');
    pending = null;
  }

  function expirePending() {
    clearPending();
    if (el.message.dataset.tone === 'warn') say('');
  }

  // ---- pointer, touch and keyboard ----

  function cellIndex(target) {
    const cell = target instanceof Element ? target.closest('.cell') : null;
    return cell && el.board.contains(cell) ? Number(cell.dataset.i) : -1;
  }

  function suppressClick(index) {
    suppress = { index, until: performance.now() + 1000 };
  }

  function startPress(event, index) {
    cancelPress();
    press = { id: event.pointerId, index, x: event.clientX, y: event.clientY, type: event.pointerType, timer: 0, long: false, moved: false };
    if (E.isFinished(game) || game.view[index] === E.OPEN) return;
    const cell = cells[index];
    if (mode === 'dig' && game.view[index] === E.HIDDEN) {
      cell.classList.add('pressed');
      setMood('press');
    }
    if (event.pointerType !== 'mouse' && prefs.longPress) {
      const ms = HOLD_MS[prefs.hold];
      cell.style.setProperty('--hold', `${ms}ms`);
      cell.classList.add('holding');
      press.timer = setTimeout(onLongPress, ms);
    }
  }

  function releasePress() {
    if (!press) return;
    clearTimeout(press.timer);
    const cell = cells[press.index];
    if (cell) cell.classList.remove('pressed', 'holding');
    if (game && !E.isFinished(game)) setMood('idle');
  }

  function cancelPress() {
    releasePress();
    press = null;
  }

  function onLongPress() {
    if (!press) return;
    const { index } = press;
    press.long = true;
    releasePress();
    suppressClick(index);
    const activated = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    if (navigator.vibrate && activated) navigator.vibrate(15);
    act(index, 'flag');
  }

  function primary(index) {
    if (game.view[index] === E.OPEN) {
      if (prefs.chord || E.isFinished(game)) act(index, 'chord');
      return;
    }
    act(index, mode === 'flag' ? 'flag' : 'dig');
  }

  function bindBoard() {
    const board = el.board;

    // A second finger anywhere (e.g. pinch zoom) cancels the first finger's tap or long-press.
    window.addEventListener('pointerdown', (event) => {
      if (event.isPrimary || !press) return;
      suppressClick(press.index);
      cancelPress();
    }, true);

    board.addEventListener('pointerdown', (event) => {
      lastInput = event.pointerType || 'mouse';
      const index = cellIndex(event.target);
      if (index < 0 || !game || !event.isPrimary) return;
      if (event.pointerType === 'mouse' && event.button !== 0) {
        if (event.button === 1) event.preventDefault();
        return;
      }
      // A new touch starts a new gesture: only the click of the previous gesture is swallowed.
      suppress = { index: -1, until: 0 };
      startPress(event, index);
    });

    board.addEventListener('pointermove', (event) => {
      if (!press || event.pointerId !== press.id || press.type === 'mouse' || press.moved) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_SLOP) {
        press.moved = true;
        suppressClick(press.index);
        releasePress();
      }
    });

    board.addEventListener('pointerup', (event) => {
      if (!press || event.pointerId !== press.id) return;
      if (press.long || press.moved) suppressClick(press.index);
      cancelPress();
    });

    board.addEventListener('pointercancel', (event) => {
      if (!press || event.pointerId !== press.id) return;
      suppressClick(press.index);
      cancelPress();
    });

    window.addEventListener('pointerup', (event) => {
      if (press && press.type === 'mouse' && event.pointerId === press.id) cancelPress();
    });

    board.addEventListener('click', (event) => {
      const index = cellIndex(event.target);
      if (index < 0 || !game) return;
      if (suppress.index === index && performance.now() < suppress.until) return;
      if (event.detail === 0) lastInput = 'keyboard';
      primary(index);
    });

    board.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      const index = cellIndex(event.target);
      if (index < 0 || !game) return;
      // Touch long-press is handled by our own timer; ignore the browser's menu gesture.
      if (lastInput === 'touch' || lastInput === 'pen') return;
      if (game.view[index] === E.OPEN && (prefs.chord || E.isFinished(game))) act(index, 'chord');
      else act(index, 'flag');
    });

    board.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const index = cellIndex(event.target);
      if (index < 0 || !game) return;
      event.preventDefault();
      if (game.view[index] === E.OPEN) act(index, 'chord');
    });

    board.addEventListener('keydown', (event) => {
      lastInput = 'keyboard';
      const index = cellIndex(event.target);
      if (index < 0 || !game || event.ctrlKey || event.metaKey || event.altKey) return;
      const w = game.width;
      const x = index % w;
      let next;
      switch (event.key) {
        case 'ArrowLeft': next = x > 0 ? index - 1 : index; break;
        case 'ArrowRight': next = x < w - 1 ? index + 1 : index; break;
        case 'ArrowUp': next = index >= w ? index - w : index; break;
        case 'ArrowDown': next = index + w < game.total ? index + w : index; break;
        case 'Home': next = index - x; break;
        case 'End': next = index - x + w - 1; break;
        case 'f':
        case 'F':
          event.preventDefault();
          act(index, 'flag');
          return;
        default:
          return;
      }
      event.preventDefault();
      setRoving(next);
      cells[next].focus();
    });

    board.addEventListener('focusin', (event) => {
      const index = cellIndex(event.target);
      if (index >= 0) setRoving(index);
    });
  }

  function setRoving(index) {
    if (cells[focusIndex]) cells[focusIndex].tabIndex = -1;
    focusIndex = index;
    cells[index].tabIndex = 0;
  }

  // ---- settings ----

  function validateCustom() {
    const checked = E.validateConfig({ width: el.width.value, height: el.height.value, mines: el.count.value });
    const errors = checked.ok ? {} : checked.errors;
    el.width.setAttribute('aria-invalid', String(Boolean(errors.width)));
    el.height.setAttribute('aria-invalid', String(Boolean(errors.height)));
    el.count.setAttribute('aria-invalid', String(Boolean(errors.mines)));
    el.error.textContent = Object.values(errors).join('\n');
    const w = Number(el.width.value);
    const h = Number(el.height.value);
    const sizeOk = !errors.width && !errors.height;
    el.count.max = sizeOk ? String(E.maxMines(w, h)) : '';
    el.note.textContent = sizeOk
      ? `ボムは1〜${E.maxMines(w, h)}個（さいしょにほる3×3のぶんは空けます）`
      : `横・縦は${E.LIMITS.minSide}〜${E.LIMITS.maxSide}マスです`;
    return checked;
  }

  function openSettings(focusCustom) {
    el.width.value = prefs.custom.width;
    el.height.value = prefs.custom.height;
    el.count.value = prefs.custom.mines;
    el.longPress.checked = prefs.longPress;
    el.hold.value = prefs.hold;
    el.chord.checked = prefs.chord;
    el.size.value = prefs.cellSize;
    showSound();
    validateCustom();
    if (typeof el.dialog.showModal === 'function') el.dialog.showModal();
    else el.dialog.setAttribute('open', '');
    if (focusCustom) el.width.focus();
  }

  function bindSettings() {
    el.openSettings.addEventListener('click', () => openSettings(false));
    for (const input of [el.width, el.height, el.count]) input.addEventListener('input', validateCustom);
    el.startCustom.addEventListener('click', () => {
      const checked = validateCustom();
      if (!checked.ok) {
        const firstBad = [el.width, el.height, el.count].find((input) => input.getAttribute('aria-invalid') === 'true');
        if (firstBad) firstBad.focus();
        return;
      }
      prefs.custom = checked.config;
      savePrefs();
      el.dialog.close();
      newGame('custom');
    });
    el.longPress.addEventListener('change', () => {
      prefs.longPress = el.longPress.checked;
      savePrefs();
      updateHint();
    });
    el.hold.addEventListener('change', () => {
      prefs.hold = el.hold.value;
      savePrefs();
    });
    el.chord.addEventListener('change', () => {
      prefs.chord = el.chord.checked;
      savePrefs();
    });
    el.size.addEventListener('change', () => {
      prefs.cellSize = el.size.value;
      savePrefs();
      layout();
    });
    el.sound.addEventListener('change', () => setSound(el.sound.checked));
    el.volume.addEventListener('input', () => {
      prefs.volume = Number(el.volume.value);
      Sound.setVolume(prefs.volume / 100);
      showSound();
    });
    el.volume.addEventListener('change', () => {
      savePrefs();
      cue({ name: 'flag', arg: 0 });
    });
    el.music.addEventListener('change', () => {
      prefs.music = el.music.checked;
      Sound.setMusic(prefs.music);
      savePrefs();
      showSound();
    });
    el.musicVolume.addEventListener('input', () => {
      prefs.musicVolume = Number(el.musicVolume.value);
      Sound.setMusicVolume(prefs.musicVolume / 100);
      showSound();
    });
    el.musicVolume.addEventListener('change', savePrefs);
  }

  // ---- start ----

  function init() {
    S.install(document.documentElement);

    for (const button of el.modes) button.addEventListener('click', () => setMode(button.dataset.mode));
    for (const button of el.levels) {
      button.addEventListener('click', () => {
        if (button.dataset.level === 'custom') openSettings(true);
        else requestNewGame(button.dataset.level, button);
      });
    }
    el.face.addEventListener('click', () => requestNewGame(levelKey, el.face));
    el.again.addEventListener('click', () => {
      newGame(levelKey);
      cue({ name: 'restart', arg: 0 });
    });
    bindBoard();
    bindSettings();

    // Browsers start audio only from a tap, click or key, so every such event may unlock it.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) {
      window.addEventListener(type, () => {
        if (prefs.sound) Sound.unlock();
      }, { capture: true, passive: true });
    }
    Sound.setVolume(prefs.volume / 100);
    Sound.setEnabled(prefs.sound);
    Sound.setMusicVolume(prefs.musicVolume / 100);
    Sound.setMusic(prefs.music);
    Sound.onProblem(showSound);
    Sound.onMusicProblem(showSound);
    Sound.preloadMusic();
    el.soundToggle.addEventListener('click', () => setSound(!prefs.sound));
    showSound();
    calm.addEventListener('change', () => {
      if (calm.matches) {
        clearConfetti();
        stopTufts();
      }
    });

    if ('ResizeObserver' in window) new ResizeObserver(layout).observe(el.wrap);
    else window.addEventListener('resize', layout);
    coarse.addEventListener('change', () => {
      updateHint();
      layout();
    });
    // Before the first dig nothing is lost, so follow the screen if it rotates.
    portrait.addEventListener('change', () => {
      if (game && game.status === 'ready' && game.flags === 0) newGame(levelKey);
    });

    setMode('dig');
    newGame(prefs.level);
  }

  window.addEventListener('error', (event) => say(`エラーが起きました：${event.message}`, 'warn'));
  window.addEventListener('unhandledrejection', (event) => say(`エラーが起きました：${event.reason}`, 'warn'));

  try {
    init();
  } catch (error) {
    console.error(error);
    say(`ゲームを準備できませんでした：${error.message}`, 'warn');
  }
})();
