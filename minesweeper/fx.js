// Chooses the sound and the reveal timing for each move. No DOM, so it runs in Node tests too.
(function (root) {
  'use strict';

  const WAVE_STEP = 24;
  const WAVE_MAX = 320;
  const CASCADE_AT = 6;

  // `cell` is the engine's cellView of the touched cell after the move.
  function soundFor(action, result, cell) {
    if (result.outcome === 'ignored') {
      const refused = result.reason === 'flagged' || result.reason === 'flag-mismatch'
        || (result.reason === 'open' && action === 'flag');
      return refused ? { name: 'nope', arg: 0 } : null;
    }
    const count = result.changed.length;
    if (result.outcome === 'lost') return { name: 'boom', arg: count };
    if (result.outcome === 'won') return { name: 'win', arg: count };
    if (result.outcome === 'flagged') return { name: 'flag', arg: 0 };
    if (result.outcome === 'unflagged') return { name: 'unflag', arg: 0 };
    if (action === 'chord') return { name: 'chord', arg: count };
    if (count >= CASCADE_AT) return { name: 'cascade', arg: count };
    return { name: 'dig', arg: cell && cell.count ? cell.count : 0 };
  }

  // Delay (ms) for each index, growing ring by ring away from `origin`. Big areas are squeezed so
  // the whole wave always finishes within `max`, however many cells open.
  function waveDelays(indexes, origin, width, opts) {
    const step = opts && opts.step !== undefined ? opts.step : WAVE_STEP;
    const max = opts && opts.max !== undefined ? opts.max : WAVE_MAX;
    const ox = origin % width;
    const oy = Math.floor(origin / width);
    let far = 0;
    const rings = indexes.map((i) => {
      const ring = Math.max(Math.abs((i % width) - ox), Math.abs(Math.floor(i / width) - oy));
      if (ring > far) far = ring;
      return ring;
    });
    const per = far > 0 ? Math.min(step, max / far) : 0;
    return rings.map((ring) => Math.round(ring * per));
  }

  const api = Object.freeze({ WAVE_STEP, WAVE_MAX, CASCADE_AT, soundFor, waveDelays });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MinesFx = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
