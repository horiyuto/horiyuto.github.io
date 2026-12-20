// Local bridge between a CLI (Copilot) and the open PRO-800 / minilogue xd editors.
// Listens on 127.0.0.1 only, serves the repository like GitHub Pages, and relays a fixed set of commands
// to pages opened with ?ai. Pages hold an EventSource (/ai/events) and answer on /ai/reply.
// The CLI needs the token written to the temp folder. No save, raw MIDI or code is ever relayed.
import http from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const MODELS = ['PRO-800', 'minilogue xd'];
export const DEFAULT_PORT = 8777;
export const tokenFile = (port) => path.join(os.tmpdir(), `synth-bridge-${port}.json`);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.syx': 'application/octet-stream',
};
const TIMEOUT = { status: 4000, describe: 8000, apply: 25000, undo: 25000, release: 10000, take: 45000 };
const SPEC = {
  status: { model: false, keys: [] },
  describe: { model: true, keys: [] },
  apply: { model: true, keys: ['mode', 'values', 'name', 'send'] },
  undo: { model: true, keys: ['force', 'screen'] },
  release: { model: false, keys: [] },
  take: { model: true, keys: ['port', 'in', 'ch'] },
};
const NAME = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
const PAGE = /^[a-z0-9]{4,16}$/;

function fail(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const portName = (s, what) => (typeof s === 'string' && s.length >= 1 && s.length <= 128 && !/[\x00-\x1f]/.test(s) ? s : fail(`${what} のポート名が不正です`));
const channel = (n) => (Number.isInteger(n) && n >= 1 && n <= 16 ? n : fail('ch は 1〜16 の整数です'));

// Shape check before anything reaches a page; the page then checks names and ranges against its own table.
export function checkCommand(b) {
  if (!isObject(b)) fail('JSON オブジェクトで送ってください');
  const spec = Object.hasOwn(SPEC, b.cmd) ? SPEC[b.cmd] : null;
  if (!spec) fail(`使えない命令です: ${String(b.cmd)}（status / describe / apply / undo / release / take）`);
  const allowed = new Set(['cmd', 'model', 'page', ...spec.keys]);
  for (const k of Object.keys(b)) if (!allowed.has(k)) fail(`この命令では使えない項目です: ${k}`);
  if (b.model !== undefined && !MODELS.includes(b.model)) fail(`機種が違います: ${String(b.model)}（PRO-800 / minilogue xd）`);
  if (spec.model && b.model === undefined) fail('機種を指定してください（PRO-800 / minilogue xd）');
  if (b.page !== undefined && !(typeof b.page === 'string' && PAGE.test(b.page))) fail('page が不正です');
  const out = { cmd: b.cmd, model: b.model, page: b.page, args: {} };
  if (b.cmd === 'apply') {
    if (b.mode !== 'new' && b.mode !== 'adjust') fail('mode は new か adjust です');
    const values = b.values ?? {};
    if (!isObject(values)) fail('values は { 名前: 値 } の形にしてください');
    const keys = Object.keys(values);
    if (keys.length > 200) fail('values が多すぎます');
    if (b.mode === 'adjust' && !keys.length && b.name === undefined && b.send === undefined) fail('adjust には values か send が必要です');
    for (const k of keys) {
      if (!NAME.test(k)) fail(`パラメーター名が不正です: ${k}`);
      const v = values[k];
      if (!((typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length >= 1 && v.length <= 32))) fail(`${k} の値が不正です`);
    }
    if (b.name !== undefined && !(typeof b.name === 'string' && /^[\x20-\x7e]{0,16}$/.test(b.name))) fail('name は半角英数記号 16 文字までです');
    out.args = { mode: b.mode, values: { ...values } };
    if (b.name !== undefined) out.args.name = b.name;
    if (b.send !== undefined) {
      if (!isObject(b.send) || Object.keys(b.send).some((k) => k !== 'port' && k !== 'ch')) fail('send は { port, ch } です');
      out.args.send = { port: portName(b.send.port, '送信先'), ch: channel(b.send.ch) };
    }
  } else if (b.cmd === 'undo') {
    for (const k of ['force', 'screen']) if (b[k] !== undefined && typeof b[k] !== 'boolean') fail(`${k} は true / false です`);
    out.args = { force: !!b.force, screen: !!b.screen };
  } else if (b.cmd === 'take') {
    out.args = { port: portName(b.port, '出力'), ch: channel(b.ch) };
    if (b.in !== undefined) out.args.in = portName(b.in, '入力');
  }
  return out;
}

async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) fail('データが大きすぎます', 413);
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch { return fail('JSON を読めません'); }
}
function reply(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
function sameToken(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function startBridge({ port = DEFAULT_PORT, root = REPO, host = '127.0.0.1', log = console.log, writeToken = true } = {}) {
  root = path.resolve(root);
  const token = crypto.randomBytes(24).toString('hex');
  const pages = new Map();
  let seq = 0, hosts = new Set(), origins = new Set(), file = null;

  const pageList = (model) => [...pages.values()].filter((p) => !model || p.model === model);
  function pick(model, id) {
    const found = pageList(model).filter((p) => !id || p.id === id);
    if (!found.length) fail(id ? `ページ ${id} の ${model} は開いていません` : `${model} のエディターが開いていません（?ai 付きで開いてください）`, 404);
    if (found.length > 1) fail(`${model} のページが ${found.length} つあります。--page で選んでください: ${found.map((p) => p.id).join(', ')}`, 409);
    return found[0];
  }
  function call(p, cmd, args = {}) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { p.waiting.delete(id); reject(Object.assign(new Error(`${p.model} が応答しません（${cmd}）`), { status: 504 })); }, TIMEOUT[cmd]);
      p.waiting.set(id, { resolve, reject, timer });
      p.res.write(`event: cmd\ndata: ${JSON.stringify({ id, cmd, args })}\n\n`);
    });
  }
  const info = (p) => ({ page: p.id, model: p.model, url: p.url });

  async function command(c) {
    if (c.cmd === 'status' || c.cmd === 'release') {
      const targets = pageList(c.model).filter((p) => !c.page || p.id === c.page);
      if (c.cmd === 'release' && !targets.length) fail('対象のエディターが開いていません', 404);
      const out = await Promise.all(targets.map((p) => call(p, c.cmd).then((r) => ({ ...info(p), ...r }), (e) => ({ ...info(p), error: e.message }))));
      const failed = out.filter((p) => p.error);
      return { ok: !failed.length, bridge: `http://127.0.0.1:${port}/`, pages: out, ...(failed.length && { error: failed.map((p) => `${p.model}: ${p.error}`).join(' / ') }) };
    }
    const p = pick(c.model, c.page);
    try {
      return { ok: true, ...info(p), ...(await call(p, c.cmd, { model: c.model, ...c.args })) };
    } catch (err) {
      throw Object.assign(err, { detail: { ...info(p), ...err.detail } });
    }
  }

  async function serveFile(req, res, pathname) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return reply(res, 400, { ok: false, error: 'bad path' }); }
    if (rel.includes('\0') || rel.split('/').some((s) => s.startsWith('.'))) return reply(res, 404, { ok: false, error: 'not found' });
    let full = path.resolve(root, '.' + rel);
    if (full !== root && !full.startsWith(root + path.sep)) return reply(res, 404, { ok: false, error: 'not found' });
    let st = await fs.stat(full).catch(() => null);
    if (st?.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { location: pathname + '/' + new URL(req.url, 'http://x').search });
        return res.end();
      }
      full = path.join(full, 'index.html');
      st = await fs.stat(full).catch(() => null);
    }
    const type = TYPES[path.extname(full).toLowerCase()];
    if (!st?.isFile() || !type) return reply(res, 404, { ok: false, error: 'not found' });
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(full).pipe(res);
  }

  function events(req, res, url) {
    const model = url.searchParams.get('model'), id = url.searchParams.get('page');
    if (!MODELS.includes(model) || !PAGE.test(id || '')) return reply(res, 400, { ok: false, error: 'model / page' });
    pages.get(id)?.close('replaced');
    const key = crypto.randomBytes(16).toString('hex');
    let where = '';
    try { const r = new URL(req.headers.referer); where = r.pathname + r.search; } catch { /* no referer */ }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(`retry: 1500\nevent: hello\ndata: ${JSON.stringify({ key, page: id })}\n\n`);
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    const p = {
      id, model, key, res, url: where, waiting: new Map(),
      close(why) {
        clearInterval(ping);
        if (pages.get(id) === p) pages.delete(id);
        for (const w of p.waiting.values()) { clearTimeout(w.timer); w.reject(Object.assign(new Error(`ページが閉じました（${why}）`), { status: 410 })); }
        p.waiting.clear();
        res.end();
      },
    };
    pages.set(id, p);
    log(`+ ${model} ${id} ${where}`);
    res.on('close', () => { if (pages.get(id) === p) { p.close('closed'); log(`- ${model} ${id}`); } });
  }

  async function answer(req, res) {
    const m = await body(req, 2 << 20);
    const p = isObject(m) && typeof m.page === 'string' ? pages.get(m.page) : null;
    if (!p || !sameToken(m.key, p.key)) return reply(res, 403, { ok: false, error: 'unknown page' });
    const w = p.waiting.get(m.id);
    if (!w) return reply(res, 410, { ok: false, error: 'no request' });
    p.waiting.delete(m.id);
    clearTimeout(w.timer);
    if (m.ok === true && isObject(m.result)) w.resolve(m.result);
    else w.reject(Object.assign(new Error(typeof m.error === 'string' ? m.error.slice(0, 2000) : '失敗しました'), { status: 422, ...(isObject(m.detail) && { detail: m.detail }) }));
    reply(res, 200, { ok: true });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!hosts.has(req.headers.host)) return reply(res, 421, { ok: false, error: 'host' });
      const url = new URL(req.url, 'http://127.0.0.1');
      const browser = req.headers['sec-fetch-site'];
      if (url.pathname === '/ai/cmd') {
        if (req.method !== 'POST') return reply(res, 405, { ok: false, error: 'POST only' });
        // Commands come from the CLI only: never from a browser, always with the token.
        if (req.headers.origin !== undefined || browser !== undefined) return reply(res, 403, { ok: false, error: 'CLI からだけ使えます' });
        const auth = /^Bearer (.+)$/.exec(req.headers.authorization || '');
        if (!auth || !sameToken(auth[1], token)) return reply(res, 401, { ok: false, error: 'トークンが違います' });
        const c = checkCommand(await body(req, 256 << 10));
        const t0 = Date.now();
        try {
          const out = await command(c);
          log(`${c.cmd} ${c.model || '*'} ${out.ok ? '✓' : '✗'} ${Date.now() - t0}ms`);
          return reply(res, 200, out);
        } catch (err) {
          log(`${c.cmd} ${c.model || '*'} ✗ ${err.message}`);
          throw err;
        }
      }
      if (url.pathname.startsWith('/ai/')) {
        // Page channel: same-origin requests from the editors this server delivered.
        if (browser !== 'same-origin') return reply(res, 403, { ok: false, error: 'same-origin only' });
        if (url.pathname === '/ai/events' && req.method === 'GET') return events(req, res, url);
        if (url.pathname === '/ai/reply' && req.method === 'POST') {
          if (!origins.has(req.headers.origin)) return reply(res, 403, { ok: false, error: 'origin' });
          return await answer(req, res);
        }
        if (url.pathname === '/ai/link.js' && req.method === 'GET') {
          const js = await fs.readFile(path.join(HERE, 'link.js'));
          res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(js);
        }
        return reply(res, 404, { ok: false, error: 'not found' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, { ok: false, error: 'GET only' });
      return await serveFile(req, res, url.pathname);
    } catch (err) {
      if (!res.headersSent) reply(res, err.status || 500, { ...(isObject(err.detail) && err.detail), ok: false, error: err.message });
      else res.end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  port = server.address().port;
  hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  origins = new Set([...hosts].map((h) => 'http://' + h));
  if (writeToken) {
    file = tokenFile(port);
    await fs.writeFile(file, JSON.stringify({ port, token, pid: process.pid, started: new Date().toISOString() }), { mode: 0o600 });
  }
  return {
    port, token, file, pages,
    async close() {
      for (const p of [...pages.values()]) p.close('stopped');
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      if (file) {
        const saved = await fs.readFile(file, 'utf8').catch(() => '');
        if (saved.includes(token)) await fs.rm(file, { force: true });
      }
    },
  };
}
