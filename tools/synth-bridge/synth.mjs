#!/usr/bin/env node
// CLI for the local synth bridge (tools/synth-bridge/README.md).
//   node tools/synth-bridge/synth.mjs serve                 start (127.0.0.1:8777)
//   node tools/synth-bridge/synth.mjs status [--brief]
//   node tools/synth-bridge/synth.mjs describe xd [--brief]
//   node tools/synth-bridge/synth.mjs apply xd --set cutoff=600 [--new] [--name N] [--send --port P --ch 1]
//   node tools/synth-bridge/synth.mjs apply --file examples/xd-warm-pad.json
//   node tools/synth-bridge/synth.mjs apply xd --send --port P --ch 1    send the screen as it is
//   node tools/synth-bridge/synth.mjs undo xd [--force] [--screen]
//   node tools/synth-bridge/synth.mjs release [xd|pro800]
//   node tools/synth-bridge/synth.mjs take xd --port P --ch 1 [--in I]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { DEFAULT_PORT, startBridge, tokenFile } from './bridge.mjs';

const ALIAS = {
  'pro800': 'PRO-800', 'pro-800': 'PRO-800', 'p8': 'PRO-800',
  'xd': 'minilogue xd', 'minilogue xd': 'minilogue xd', 'minilogue': 'minilogue xd', 'minilogue-xd': 'minilogue xd', 'mnlgxd': 'minilogue xd',
};
const FLAGS = new Set(['new', 'send', 'force', 'screen', 'brief']);
const OPTIONS = new Set(['set', 'json', 'file', 'name', 'port', 'in', 'ch', 'page', 'bridge']);
class Usage extends Error {}
const fail = (msg) => { throw new Usage(msg); };
const model = (s) => ALIAS[String(s).toLowerCase()] || fail(`機種が不明です：${s}（pro800 / xd）`);

function parse(argv) {
  const o = { _: [], set: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const [k, inline] = a.slice(2).split(/=(.*)/s);
    if (FLAGS.has(k)) { o[k] = true; continue; }
    if (!OPTIONS.has(k)) fail(`不明なオプション：--${k}`);
    const v = inline ?? argv[++i];
    if (v === undefined) fail(`--${k} に値がありません`);
    if (k === 'set') o.set.push(v); else o[k] = v;
  }
  return o;
}
const ch = (s) => (/^\d+$/.test(String(s)) ? Number(s) : fail('--ch は 1〜16'));

async function request(cmd, o) {
  const port = Number(o.bridge || process.env.SYNTH_BRIDGE_PORT || DEFAULT_PORT);
  let info;
  try { info = JSON.parse(await readFile(tokenFile(port), 'utf8')); } catch { fail(`ブリッジが起動していません（node tools/synth-bridge/synth.mjs serve）`); }
  const data = Buffer.from(JSON.stringify(cmd));
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: info.port, path: '/ai/cmd', method: 'POST',
      headers: { host: `127.0.0.1:${info.port}`, authorization: 'Bearer ' + info.token, 'content-type': 'application/json', 'content-length': data.length },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve({ ok: false, error: `HTTP ${res.statusCode}` }); }
      });
    });
    req.on('error', () => reject(new Usage('ブリッジにつながりません（起動しているか確認）')));
    req.end(data);
  });
}

async function build(verb, o) {
  const m = o._[1] !== undefined ? model(o._[1]) : undefined;
  const page = o.page !== undefined ? { page: o.page } : {};
  if (verb === 'status') return { cmd: 'status', ...(m && { model: m }), ...page };
  if (verb === 'release') return { cmd: 'release', ...(m && { model: m }), ...page };
  if (verb === 'describe') return { cmd: 'describe', model: m ?? fail('機種を指定してください'), ...page };
  if (verb === 'undo') return { cmd: 'undo', model: m ?? fail('機種を指定してください'), force: !!o.force, screen: !!o.screen, ...page };
  if (verb === 'take') {
    return { cmd: 'take', model: m ?? fail('機種を指定してください'), port: o.port ?? fail('--port（出力ポート名）が必要です'), ch: ch(o.ch ?? fail('--ch が必要です')), ...(o.in !== undefined && { in: o.in }), ...page };
  }
  if (verb === 'apply') {
    let file = {};
    if (o.file) {
      try { file = JSON.parse(await readFile(o.file, 'utf8')); } catch (err) { fail(`ファイルを読めません：${err.message}`); }
    }
    const fm = file.model !== undefined ? model(file.model) : undefined;
    if (m && fm && m !== fm) fail(`ファイルは ${fm} 用です`);
    const values = { ...(file.values || {}) };
    if (o.json) {
      try { Object.assign(values, JSON.parse(o.json)); } catch { fail('--json を読めません'); }
    }
    // --set values stay text; the editor turns them into numbers or option names against its own table.
    for (const kv of o.set) {
      const i = kv.indexOf('=');
      if (i < 1) fail(`--set は 名前=値：${kv}`);
      values[kv.slice(0, i)] = kv.slice(i + 1);
    }
    const name = o.name ?? file.name;
    const cmd = { cmd: 'apply', model: m ?? fm ?? fail('機種を指定してください'), mode: o.new ? 'new' : file.mode || 'adjust', values, ...(name !== undefined && { name }), ...page };
    if (o.send) cmd.send = { port: o.port ?? fail('--send には --port（出力ポート名）が必要です'), ch: ch(o.ch ?? fail('--send には --ch が必要です')) };
    else if (o.port || o.ch) fail('送るときは --send を付けてください（付けなければ画面だけ）');
    return cmd;
  }
  fail(`不明な命令：${verb}（serve / status / describe / apply / undo / release / take）`);
}

function briefDescribe(r) {
  const lines = [`${r.model}  ${r.name}${r.notes ? '\n  ' + r.notes.join('\n  ') : ''}`];
  let group = '';
  for (const p of r.params) {
    if (p.group !== group) lines.push(`[${(group = p.group)}]`);
    const range = p.kind === 'enum' ? p.options.join('|') : `${p.min}..${p.max}${p.center !== undefined ? ` c${p.center}` : ''}`;
    const shown = p.display !== undefined && String(p.display) !== String(p.value) ? ` (${p.display})` : '';
    lines.push(`  ${p.name.padEnd(16)} ${String(p.value) + shown}${p.base !== undefined ? `  ←${p.base}` : ''}${p.active === false ? '  ·' : ''}   ${range}`);
  }
  return lines.join('\n');
}
function briefStatus(r) {
  if (!r.pages.length) return `${r.bridge}  開いているエディターはありません`;
  return r.pages.map((p) => {
    if (p.error) return `${p.model}  ${p.page}  ✗ ${p.error}`;
    const m = p.midi;
    const link = m.connected ? `⇄ ${m.out} ch${m.ch}${m.live ? ' 送信オン' : ''}` : !m.released ? '未接続（MIDI は開いたまま）' : p.releasedFrom ? `⏏ 解放（${p.releasedFrom.out} ch${p.releasedFrom.ch}）` : 'MIDI なし';
    const last = p.ai.last ? `  最後: #${p.ai.last.step} ${p.ai.last.mode} ${p.ai.last.count}項目 ${p.ai.last.sent ? `⇡${p.ai.last.sent.ok ? '✓' : '✗'} ${p.ai.last.sent.port} ch${p.ai.last.sent.ch}` : '画面のみ'}` : '';
    const rec = p.hwrec ? `  ● hwrec ${p.hwrec.midi_out} ch${p.hwrec.midi_channel}${p.ai.last?.sent?.verified === null ? ' 未照合' : ' ✓'}` : p.hwrecBlocked ? `  ○ ${p.hwrecBlocked}` : '';
    return `${p.model}  ${p.page}  「${p.name}」  ${link}  AI ${p.ai.steps}手${last}${p.midi.busy ? '  処理中' : ''}${rec}`;
  }).join('\n');
}

async function main(argv) {
  const o = parse(argv);
  const verb = o._[0] || 'help';
  if (verb === 'help') {
    console.log((await readFile(new URL(import.meta.url), 'utf8')).split('\n').slice(1, 12).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return 0;
  }
  if (verb === 'serve') {
    const b = await startBridge({ port: Number(o.port || process.env.SYNTH_BRIDGE_PORT || DEFAULT_PORT) });
    const base = `http://127.0.0.1:${b.port}`;
    console.log(`synth-bridge ▶ ${base}/\n  PRO-800       ${base}/pro800/?ai\n  minilogue xd  ${base}/minilogue-xd/?ai\n  token         ${b.file}\n（Ctrl+C で停止）`);
    const stop = async () => { await b.close(); process.exit(0); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return null;
  }
  const r = await request(await build(verb, o), o);
  if (o.brief && r.ok !== false && verb === 'describe') console.log(briefDescribe(r));
  else if (o.brief && verb === 'status' && r.pages) console.log(briefStatus(r));
  else console.log(JSON.stringify(r, null, 2));
  return r.ok === false ? 1 : 0;
}

main(process.argv.slice(2)).then((code) => { if (code !== null) process.exitCode = code; }, (err) => {
  console.log(JSON.stringify({ ok: false, error: err instanceof Usage ? err.message : String(err.stack || err) }, null, 2));
  process.exitCode = 1;
});
