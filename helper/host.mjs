// Local WebSocket link to the running Mira host (~/.mirasim/run/local-<port>.token).
// Adapted from mira-3d-library/helper/host.mjs with raw frame helpers for model/quota discovery and direct prompt execution.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function mirasimHome() {
  return process.env.MIRASIM_HOME && process.env.MIRASIM_HOME.trim()
    ? process.env.MIRASIM_HOME.trim()
    : path.join(os.homedir(), '.mirasim');
}

export function hostCandidates() {
  const dir = path.join(mirasimHome(), 'run');
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    const m = /^local-(\d+)\.token$/.exec(n);
    if (!m) continue;
    const f = path.join(dir, n);
    try {
      const token = fs.readFileSync(f, 'utf8').trim();
      if (token) out.push({ port: Number(m[1]), token, at: fs.statSync(f).mtimeMs });
    } catch (_) { /* gone meanwhile */ }
  }
  out.sort((a, b) => (b.port === 4970) - (a.port === 4970) || b.at - a.at);
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Host {
  constructor(log) {
    this.log = log || (() => {});
    this.ws = null;
    this.port = 0;
    this.handlers = new Set();
    this.n = 0;
    this.tokens = 8;
    this.tokenAt = Date.now();
    this.fnTokens = 24;
    this.fnAt = Date.now();
    this._interactChain = Promise.resolve();
  }

  get connected() { return !!this.ws && this.ws.readyState === 1; }

  async connect() {
    for (const c of hostCandidates()) {
      try {
        const ws = new WebSocket(`ws://127.0.0.1:${c.port}/ws?token=${encodeURIComponent(c.token)}`);
        await new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error('timed out')), 5000);
          ws.addEventListener('open', () => { clearTimeout(t); res(); }, { once: true });
          ws.addEventListener('error', () => { clearTimeout(t); rej(new Error('refused')); }, { once: true });
        });
        ws.addEventListener('message', (e) => {
          let m;
          try { m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data)); } catch (_) { return; }
          for (const h of [...this.handlers]) h(m);
        });
        ws.addEventListener('close', () => {
          if (this.ws === ws) {
            this.ws = null;
            this.log('Mira 连接断开');
          }
        });
        this.ws = ws;
        this.port = c.port;
        this.log('已连上 Mira（端口 ' + c.port + '）');
        return true;
      } catch (_) { /* next candidate */ }
    }
    return false;
  }

  close() {
    try { this.ws && this.ws.close(); } catch (_) { /* closed */ }
    this.ws = null;
  }

  subscribe(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  sendRaw(frame) {
    if (!this.connected) throw Object.assign(new Error('Mira 没在运行'), { code: 'offline' });
    this.ws.send(JSON.stringify(frame));
  }

  request(frame, match, ms = 15000) {
    return new Promise((res, rej) => {
      if (!this.connected) { rej(Object.assign(new Error('Mira 没在运行'), { code: 'offline' })); return; }
      const off = () => { this.handlers.delete(h); clearTimeout(t); };
      const h = (m) => {
        let v;
        try { v = match(m); } catch (e) { off(); rej(e); return; }
        if (v !== undefined) { off(); res(v); }
      };
      const t = setTimeout(() => { off(); rej(Object.assign(new Error('Mira 没有应答'), { code: 'timeout' })); }, ms);
      this.handlers.add(h);
      this.ws.send(JSON.stringify(frame));
    });
  }

  // Collect multiple response frames until quiet for quietMs or total maxMs.
  collect(frame, filter, { quietMs = 350, maxMs = 2500 } = {}) {
    return new Promise((res, rej) => {
      if (!this.connected) { rej(Object.assign(new Error('Mira 没在运行'), { code: 'offline' })); return; }
      const items = [];
      let quietTimer = null;
      const done = () => {
        this.handlers.delete(h);
        clearTimeout(maxTimer);
        if (quietTimer) clearTimeout(quietTimer);
        res(items);
      };
      const h = (m) => {
        if (!filter(m)) return;
        items.push(m);
        if (quietTimer) clearTimeout(quietTimer);
        quietTimer = setTimeout(done, quietMs);
      };
      const maxTimer = setTimeout(done, maxMs);
      this.handlers.add(h);
      this.ws.send(JSON.stringify(frame));
    });
  }

  async fnBudget(ops) {
    for (;;) {
      const now = Date.now();
      this.fnTokens = Math.min(24, this.fnTokens + (now - this.fnAt) * 10 / 1000);
      this.fnAt = now;
      if (this.fnTokens >= ops) { this.fnTokens -= ops; return; }
      await sleep(Math.ceil((ops - this.fnTokens) * 100));
    }
  }

  async budget() {
    for (;;) {
      const now = Date.now();
      this.tokens = Math.min(8, this.tokens + (now - this.tokenAt) / 250);
      this.tokenAt = now;
      if (this.tokens >= 1) { this.tokens -= 1; return; }
      await sleep(120);
    }
  }

  async plugin(pluginId, action, args) {
    for (let attempt = 0; ; attempt++) {
      await this.budget();
      const reqId = 'pah-' + (++this.n) + '-' + Date.now().toString(36);
      const r = await this.request(
        { type: 'spaceAppCall', reqId, id: 'plugin:' + pluginId, session: 'poteto-advisor-helper', action, args },
        (m) => (m.type === 'spaceAppResult' && m.reqId === reqId ? m : undefined),
      );
      if (r.ok) return r.data;
      const code = r.error && r.error.code;
      if (code === 'rate_limited' && attempt < 8) { this.tokens = 0; await sleep(250 * (attempt + 1)); continue; }
      throw Object.assign(new Error((r.error && r.error.message) || action + ' failed'), { code });
    }
  }

  async get(pid, key) { const r = await this.plugin(pid, 'storage.get', { key }); return r && typeof r === 'object' && 'value' in r ? r.value : null; }
  async set(pid, key, value) { return this.plugin(pid, 'storage.set', { key, value }); }
  async remove(pid, key) { return this.plugin(pid, 'storage.remove', { key }); }
  async keys(pid) { const r = await this.plugin(pid, 'storage.keys', {}); return r && Array.isArray(r.keys) ? r.keys : []; }

  async pluginIds(appId) {
    const reqId = 'pah-c-' + Date.now().toString(36);
    const r = await this.request({ type: 'contribGet', reqId }, (m) => (m.type === 'contributions' ? m : undefined));
    const ids = new Set();
    for (const row of r.rows || []) {
      if (
        (row.kind === 'app' || row.kind === 'slot')
        && row.plugin
        && row.plugin.id
        && (String(row.key || '').endsWith(':' + appId) || String(row.key || '').endsWith(appId))
      ) {
        if (row.plugin && row.plugin.id && row.state !== 'disabled' && (row.plugin.id.includes('poteto-advisor') || String(row.key || '').includes('poteto-advisor'))) {
          ids.add(row.plugin.id);
        }
      }
    }
    return [...ids];
  }

  interact(args, target) {
    // Serialize shellOp/interact frames on the WS connection since replies have no reqId.
    const run = this._interactChain.then(async () => {
      const r = await this.request(
        { type: 'shellOp', op: 'interact', ...(target ? { target } : {}), args },
        (m) => (m.type === 'shellOp' && m.op === 'interact' ? m : undefined),
        8000,
      );
      return r.ok && r.result ? r.result : { ok: false, error: r.error || 'no window' };
    });
    this._interactChain = run.catch(() => {});
    return run;
  }
}
