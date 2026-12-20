// Page side of tools/synth-bridge. The editors load it only when opened with ?ai on this computer
// (127.0.0.1 / localhost). It never touches MIDI itself: every command goes through window.synthAdapter,
// which shows changes on screen and sends to the instrument only for an explicit, matching send target.
(() => {
  'use strict';
  const A = window.synthAdapter;
  if (!A || window.synthLink) return;
  const STORE = 'synth-ai:' + A.model, PAGE_KEY = 'synth-ai-page:' + A.model;
  let page = sessionStorage.getItem(PAGE_KEY);
  if (!/^[a-z0-9]{8}$/.test(page || '')) {
    page = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
    sessionStorage.setItem(PAGE_KEY, page);
  }
  const steps = [];
  // releasedFrom: the connection the last release closed. handoff: the last successful send while it is still
  // the newest step; release marks it released. device: the sound this page itself last put into the instrument.
  let count = 0, releasedFrom = null, restored = false, handoff = null, device = null;
  const mark = () => (A.mark ? A.mark() : 0);

  // State kept across the reload that makes Chrome let go of the MIDI ports.
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) || 'null');
    sessionStorage.removeItem(STORE);
    if (saved) {
      A.restore(saved.state);
      for (const s of saved.steps) {
        steps.push({ ...s, before: A.unpack(s.before), after: A.unpack(s.after), deviceBefore: s.deviceBefore ? A.unpack(s.deviceBefore) : null });
      }
      count = saved.count || steps.length;
      releasedFrom = saved.releasedFrom || null;
      handoff = saved.handoff || null;
      restored = true;
      A.note('⏏ MIDI を解放しました（画面はそのまま）');
    }
  } catch (err) {
    A.note('AI：前の画面を戻せませんでした（' + err.message + '）', true);
  }

  const NUM = /^[-+]?\d+(\.\d+)?$/;
  function check(values) {
    const table = new Map(A.params().map((p) => [p.name, p]));
    const errors = [], out = {};
    for (const [k, raw] of Object.entries(values)) {
      const p = table.get(k);
      if (!p) { errors.push(`${k}：${A.model} にない名前`); continue; }
      if (p.kind === 'enum') {
        const v = typeof raw === 'number' ? String(raw) : raw;
        let hit = p.options.filter((o) => o === v);
        if (!hit.length && typeof v === 'string') hit = p.options.filter((o) => o.toUpperCase() === v.toUpperCase());
        if (hit.length !== 1) { errors.push(`${k}：${raw} は使えません（${p.options.join(' / ')}）`); continue; }
        out[k] = hit[0];
      } else {
        const v = typeof raw === 'string' && NUM.test(raw) ? Number(raw) : raw;
        if (typeof v !== 'number' || !Number.isFinite(v)) { errors.push(`${k}：数値 ${p.min}〜${p.max}`); continue; }
        if (v < p.min || v > p.max) { errors.push(`${k}：${v} は範囲外（${p.min}〜${p.max}）`); continue; }
        const n = (v - p.min) / p.step;
        if (Math.abs(n - Math.round(n)) > 1e-6) { errors.push(`${k}：${p.step} 刻みです`); continue; }
        out[k] = v;
      }
    }
    if (errors.length) throw new Error('受け付けませんでした（何も変えていません）：' + errors.join(' / '));
    return out;
  }
  const fail = (message, detail) => Object.assign(new Error(message), { detail });
  function idle() {
    if (A.connection().busy) throw new Error('エディターが処理中です。終わってから送ってください');
  }
  function target(port, ch, hint = '') {
    const c = A.connection();
    if (!c.connected) throw new Error(`本体に接続していません（take で接続）${hint}`);
    if (c.out !== port || c.ch !== ch) throw new Error(`接続先が違います：指定 ${port} ch${ch} ／ 実際 ${c.out} ch${c.ch}${hint}`);
  }
  // A send counts only when everything checks out: for instruments that can be read back, the values must
  // match and the sequence must be unchanged. before = the instrument's sound just before this send, if known.
  async function push(snap, port, ch) {
    const known = A.mark && device && device.port === port && device.ch === ch && device.mark === mark() ? device.snap : null;
    const sent = { port, ch, ok: false, at: new Date().toISOString() };
    let before = known;
    device = null;
    try {
      const r = { ...(await A.push(snap)) };
      if (r.deviceBefore) before = r.deviceBefore;
      delete r.deviceBefore;
      Object.assign(sent, r, { written: true });
      const bad = [];
      if (A.verifies && r.verified !== true) bad.push('読み返しが一致しません' + (r.mismatch ? `（${r.mismatch.slice(0, 8).join(', ')}${r.mismatch.length > 8 ? ' ほか' : ''}）` : ''));
      if (A.verifies && r.sequenceKept !== true) bad.push('本体のシーケンスが変わりました');
      if (bad.length) sent.error = bad.join('・');
      else {
        sent.ok = true;
        device = { port, ch, snap, mark: mark() };
      }
      if (r.verified === null) sent.check = '未照合（この機種は編集中の音を読み返せません）';
    } catch (err) {
      sent.error = err.message;
      sent.written = err.written !== false;
      if (err.deviceBefore) before = err.deviceBefore;
    }
    return { sent, before };
  }
  const changed = (a, b) => { const x = A.read(a), y = A.read(b); return Object.keys(x).filter((k) => x[k] !== y[k]); };
  const undoes = (s) => (!s.sent || !s.sent.written ? '画面' : s.deviceBefore ? '画面と本体' : '画面のみ（送る前の本体の音が不明）');
  const brief = (s) => s && { step: s.n, mode: s.mode, name: s.name, count: s.names.length, names: s.names.slice(0, 40), sent: s.sent, undo: undoes(s), at: s.at };

  // Hand-off to a recorder (Ableton Live): only after a fully successful send of the newest step and a release
  // of exactly that output and channel, with the screen unchanged since and no MIDI held by this page.
  function hwrec() {
    const c = A.connection(), last = steps.at(-1);
    const no = (why) => ({ hwrecBlocked: why });
    if (c.demo) return no('デモの本体です');
    if (!last) return no('AI の操作がありません');
    if (!last.sent) return no('最後の操作は画面だけです（未送信）');
    if (!last.sent.ok) return no('送信に失敗しました：' + last.sent.error);
    if (!handoff || handoff.step !== last.n) return no('送信の後に取り消しか接続し直しがありました。送り直してください');
    if (!A.same(A.snapshot(), last.after)) return no('送信の後に画面の音が変わりました');
    if (!handoff.releasedAt) return no('まだポートを解放していません（release）');
    if (c.connected || c.session) return no('このページが MIDI を開いています（release）');
    // Exactly these three keys: the recorder rejects anything else. Read-back state stays in ai.last.sent.
    return { hwrec: { synth: A.model, midi_out: handoff.port, midi_channel: handoff.ch } };
  }

  const commands = {
    status() {
      const c = A.connection();
      return {
        name: A.name(), midi: { ...c, released: !c.connected && !c.session }, ...(releasedFrom && !c.connected && { releasedFrom }),
        ai: { steps: steps.length, last: brief(steps.at(-1)) }, changed: changed(A.baseline(), A.snapshot()).length, ...hwrec(),
      };
    },
    describe() {
      const now = A.read(), base = A.read(A.baseline());
      return {
        name: A.name(), notes: A.notes,
        params: A.params().map((p) => ({ ...p, value: now[p.name], display: A.display(p.name), ...(base[p.name] !== now[p.name] && { base: base[p.name] }) })),
      };
    },
    async apply(a) {
      idle();
      const values = check(a.values || {});
      if (a.send) target(a.send.port, a.send.ch);
      const before = A.snapshot();
      const next = A.compose(a.mode, values, a.name);
      const names = changed(before, next);
      handoff = null;
      A.show(next);
      const s = { n: ++count, mode: a.mode, name: A.name(), names, before, after: A.snapshot(), sent: null, deviceBefore: null, at: new Date().toISOString() };
      steps.push(s);
      if (steps.length > 20) steps.shift();
      if (a.send) {
        const r = await push(s.after, a.send.port, a.send.ch);
        s.sent = r.sent;
        s.deviceBefore = r.before;
        if (r.sent.ok) handoff = { step: s.n, port: a.send.port, ch: a.send.ch, verified: r.sent.verified ?? null, at: r.sent.at };
      }
      const where = a.send ? `⇡ ${a.send.port} ch${a.send.ch}${s.sent.ok ? (s.sent.verified === null ? ' 未照合' : ' ✓') : ' ✗ ' + s.sent.error}` : '画面のみ';
      A.note(`AI ${a.mode === 'new' ? '＋' : '±'}${names.length} ${where}`, !!(s.sent && !s.sent.ok));
      if (s.sent && !s.sent.ok) throw fail(`画面には反映しました。本体への送信は失敗です：${s.sent.error}（undo で戻せます）`, { step: brief(s) });
      const now = A.read();
      return { step: brief(s), values: Object.fromEntries(names.map((k) => [k, now[k]])) };
    },
    async undo(a) {
      idle();
      const s = steps.at(-1);
      if (!s) throw new Error('AI で変えた操作はありません');
      if (!a.force && !A.same(A.snapshot(), s.after)) throw new Error('AI の後に画面が変わっています（force で AI の前へ戻します）');
      // The instrument goes back to the sound it really had before the send, never to an unsent screen preview.
      const touched = !!s.sent && s.sent.written !== false;
      const restore = touched && !a.screen && !!s.deviceBefore;
      if (restore) target(s.sent.port, s.sent.ch, '。screen で画面だけ戻せます');
      steps.pop();
      handoff = null;
      A.show(s.before);
      let hw = null;
      if (restore) {
        const r = await push(s.deviceBefore, s.sent.port, s.sent.ch);
        hw = { restored: r.sent.ok, ...r.sent };
      } else if (touched) {
        hw = { restored: false, reason: a.screen ? '指定どおり画面だけ戻しました' : '送る前の本体の音が分からないため、本体は戻していません（画面のみ）' };
      }
      const tail = restore ? (hw.restored ? ' ⇡' : ' ⇡✗') : touched ? ' 画面のみ（本体はそのまま）' : '';
      A.note(`AI ↶${s.names.length}${tail}`, !!(hw && !hw.restored));
      if (restore && !hw.restored) throw fail(`画面は戻しました。本体を戻す送信は失敗です：${hw.error}`, { undone: brief(s), device: hw, left: steps.length });
      return { undone: brief(s), device: hw, left: steps.length };
    },
    async release() {
      idle();
      const c = A.connection();
      const r = await A.release();
      if (c.connected) {
        releasedFrom = { out: c.out, in: c.in, ch: c.ch, at: new Date().toISOString() };
        if (handoff && handoff.port === c.out && handoff.ch === c.ch) handoff.releasedAt = releasedFrom.at;
        else handoff = null;
      }
      device = null;
      if (r.reload) {
        sessionStorage.setItem(STORE, JSON.stringify({
          state: A.save(), count, releasedFrom, handoff,
          steps: steps.map((s) => ({ ...s, before: A.pack(s.before), after: A.pack(s.after), deviceBefore: s.deviceBefore ? A.pack(s.deviceBefore) : null })),
        }));
      }
      A.note('⏏ MIDI を解放' + (r.reload ? '（読み直します）' : ''));
      return { released: true, from: releasedFrom, reload: !!r.reload };
    },
    async take(a) {
      idle();
      handoff = null;
      device = null;
      const r = await A.take(a);
      releasedFrom = null;
      return r;
    },
  };

  let key = '', chain = Promise.resolve(), es = null;
  function open() {
    es = new EventSource(`/ai/events?model=${encodeURIComponent(A.model)}&page=${page}`);
    es.addEventListener('hello', (e) => {
      const first = !key;
      key = JSON.parse(e.data).key;
      if (first && !restored) A.note('AI 連携中');
    });
    es.addEventListener('cmd', (e) => {
      const m = JSON.parse(e.data);
      chain = chain.then(async () => {
        let out;
        try {
          if (!Object.hasOwn(commands, m.cmd)) throw new Error('使えない命令です');
          if (m.args && m.args.model !== undefined && m.args.model !== A.model) throw new Error(`機種が違います：${m.args.model}（このページは ${A.model}）`);
          out = { ok: true, result: await commands[m.cmd](m.args || {}) };
        } catch (err) {
          out = { ok: false, error: String((err && err.message) || err), ...(err && err.detail && { detail: err.detail }) };
        }
        await fetch('/ai/reply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page, key, id: m.id, ...out }) }).catch(() => {});
        if (out.ok && out.result.reload) { es.close(); location.reload(); }
      });
    });
  }
  open();
  // A page left for another one (or kept in the back/forward cache) must not answer commands.
  addEventListener('pagehide', () => es.close());
  addEventListener('pageshow', (e) => { if (e.persisted) open(); });
  window.synthLink = { page };
})();
