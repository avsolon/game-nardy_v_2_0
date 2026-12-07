/**
 * Long Nardy – dedicated matchmaking & relay server (optional, for production).
 *
 *   node server/server.mjs                 # listens on PORT (default 8080)
 *   VITE_ONLINE_WS_URL=wss://your.host npm run build   # client uses this server
 *
 * Without VITE_ONLINE_WS_URL the client works serverless (WebRTC P2P brokered by
 * the public PeerJS signalling server). Put this behind TLS (wss://) – e.g. nginx,
 * Caddy or a PaaS – because Yandex Games is served over https.
 *
 * Protocol (JSON over WebSocket):
 *   client → server  {op:'quick'|'create'|'join', name, v, code?} | {op:'relay', msg} | {op:'cancel'|'leave'}
 *   server → client  {op:'queued'} | {op:'room', code} | {op:'matched', role, opponentName, hostColor, code?}
 *                    {op:'relay', msg} | {op:'partner-left'} | {op:'error', code}
 */
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const PROTOCOL_VERSION = 2;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 30 * 60 * 1000;
const MAX_MSG_PER_10S = 200;

/** Waiting players for a random match – Set keeps insertion order (FIFO). Entries: { ws, variant } */
const queue = new Set();
/** code -> { host, variant, created } */
const rooms = new Map();

const http = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end(`Long Nardy server OK. queue=${queue.size} rooms=${rooms.size} clients=${wss.clients.size}\n`);
});
const wss = new WebSocketServer({ server: http, maxPayload: 256 * 1024 });

const send = (ws, obj) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
};
const cleanName = (n) =>
  String(n ?? '')
    .replace(/[<>\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 24) || 'Player';

function genCode() {
  for (let i = 0; i < 100; i++) {
    let c = '';
    for (let j = 0; j < 3; j++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
}

function pair(host, guest, code = null) {
  host.partner = guest;
  guest.partner = host;
  const hostColor = Math.random() < 0.5 ? 'white' : 'black';
  const variant = host.variant ?? guest.variant ?? 'long';
  send(host, { op: 'matched', role: 'host', opponentName: guest.name, hostColor, code, variant });
  send(guest, { op: 'matched', role: 'guest', opponentName: host.name, hostColor, code, variant });
}

/** Remove the socket from queue/rooms and tell its partner. */
function detach(ws) {
  queue.delete(ws);
  if (ws.roomCode) {
    const r = rooms.get(ws.roomCode);
    if (r && r.host === ws) rooms.delete(ws.roomCode);
    ws.roomCode = null;
  }
  if (ws.partner) {
    const p = ws.partner;
    ws.partner = null;
    p.partner = null;
    send(p, { op: 'partner-left' });
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.partner = null;
  ws.roomCode = null;
  ws.name = 'Player';
  ws.budget = { count: 0, since: Date.now() };
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    // simple flood protection
    const now = Date.now();
    if (now - ws.budget.since > 10_000) ws.budget = { count: 0, since: now };
    if (++ws.budget.count > MAX_MSG_PER_10S) return ws.terminate();

    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;

    switch (m.op) {
      case 'quick': {
        if (m.v !== PROTOCOL_VERSION) return send(ws, { op: 'error', code: 'version' });
        if (ws.partner) return;
        ws.name = cleanName(m.name);
        ws.variant = m.variant ?? 'long';
        // take the oldest waiting player
        for (const other of queue) {
          queue.delete(other);
          if (other !== ws && other.readyState === 1 && !other.partner) return pair(other, ws);
        }
        queue.add(ws);
        return send(ws, { op: 'queued' });
      }
      case 'create': {
        if (m.v !== PROTOCOL_VERSION) return send(ws, { op: 'error', code: 'version' });
        if (ws.partner) return;
        ws.name = cleanName(m.name);
        ws.variant = m.variant ?? 'long';
        const wanted = typeof m.code === 'string' && /^[A-Z0-9]{3}$/.test(m.code) && !rooms.has(m.code) ? m.code : null;
        const code = wanted ?? genCode();
        if (!code) return send(ws, { op: 'error', code: 'network' });
        rooms.set(code, { host: ws, variant: ws.variant, created: Date.now() });
        ws.roomCode = code;
        return send(ws, { op: 'room', code });
      }
      case 'join': {
        if (m.v !== PROTOCOL_VERSION) return send(ws, { op: 'error', code: 'version' });
        const code = String(m.code ?? '').toUpperCase();
        const r = rooms.get(code);
        if (!r || r.host.readyState !== 1) return send(ws, { op: 'error', code: 'not-found' });
        if (r.host.partner || r.host === ws) return send(ws, { op: 'error', code: 'full' });
        rooms.delete(code);
        r.host.roomCode = null;
        ws.name = cleanName(m.name);
        ws.variant = r.variant;
        return pair(r.host, ws, code);
      }
      case 'relay':
        if (ws.partner) send(ws.partner, { op: 'relay', msg: m.msg });
        return;
      case 'cancel':
      case 'leave':
        return detach(ws);
      default:
        return;
    }
  });

  ws.on('close', () => detach(ws));
  ws.on('error', () => detach(ws));
});

// heartbeat + room expiry
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  const now = Date.now();
  for (const [code, r] of rooms) {
    if (now - r.created > ROOM_TTL_MS) {
      rooms.delete(code);
      r.host.roomCode = null;
      send(r.host, { op: 'error', code: 'expired' });
    }
  }
}, 20_000);

http.listen(PORT, () => console.log(`[nardy] server listening on :${PORT}`));
