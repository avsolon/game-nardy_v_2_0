import Peer, { type DataConnection } from 'peerjs';
import type { Color, Variant } from '../game/types';
import { OnlineMatch, type MatchKind, type OnlineProvider } from './match';
import { cleanName, createRawLink, generateRoomCode, OnlineError, PROTOCOL_VERSION, type PeerMessage, type RawLink } from './protocol';

/**
 * Serverless online play: WebRTC data channels brokered by the free public
 * PeerJS signalling server (0.peerjs.com, with STUN/TURN by default).
 *
 *  - Random opponent: the signalling server holds a single "waiting slot" id.
 *    The first player claims it and waits; the next player gets `unavailable-id`,
 *    connects to the waiting player and the pair is formed. The host then frees
 *    the slot (peer.disconnect keeps the data channel alive) for the next pair.
 *  - Rooms: the host registers the id `<ns>-room-<CODE>`; guests connect to it.
 */
const NS = 'lnardy-ya-v2';
const QUEUE_ID = `${NS}-queue`;
const roomPeerId = (code: string) => `${NS}-room-${code}`;
const randomPeerId = () => `${NS}-p-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

const errType = (e: unknown): string =>
  e && typeof e === 'object' && 'type' in e ? String((e as { type?: unknown }).type ?? '') : '';

function toOnlineError(e: unknown): OnlineError {
  if (e instanceof OnlineError) return e;
  const type = errType(e);
  if (type === 'browser-incompatible') return new OnlineError('unsupported');
  if (type === 'peer-unavailable') return new OnlineError('not-found');
  return new OnlineError('network');
}

const isMessage = (d: unknown): d is PeerMessage =>
  !!d && typeof d === 'object' && typeof (d as { t?: unknown }).t === 'string';

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new OnlineError('aborted'));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new OnlineError('aborted'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Register a peer id on the signalling server. Rejects with the raw PeerError (e.g. `unavailable-id`). */
function openPeer(id: string, signal: AbortSignal): Promise<Peer> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new OnlineError('aborted'));
    if (typeof RTCPeerConnection === 'undefined') return reject(new OnlineError('unsupported'));
    let peer: Peer;
    try {
      peer = new Peer(id);
    } catch {
      return reject(new OnlineError('unsupported'));
    }
    const onOpen = () => {
      cleanup();
      resolve(peer);
    };
    const onError = (e: unknown) => fail(e);
    const onAbort = () => fail(new OnlineError('aborted'));
    const timer = setTimeout(() => fail(new OnlineError('network')), 12000);
    function cleanup() {
      clearTimeout(timer);
      peer.off('open', onOpen);
      peer.off('error', onError);
      signal.removeEventListener('abort', onAbort);
    }
    function fail(e: unknown) {
      cleanup();
      peer.destroy();
      reject(e);
    }
    peer.on('open', onOpen);
    peer.on('error', onError);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function connectTo(me: Peer, target: string, signal: AbortSignal, timeoutMs: number): Promise<DataConnection> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new OnlineError('aborted'));
    const conn = me.connect(target, { reliable: true });
    if (!conn) return reject(new OnlineError('network'));
    const onOpen = () => {
      cleanup();
      resolve(conn);
    };
    const onPeerError = (e: unknown) => {
      fail(new OnlineError(errType(e) === 'peer-unavailable' ? 'not-found' : 'network'));
    };
    const onConnError = () => fail(new OnlineError('network'));
    const onAbort = () => fail(new OnlineError('aborted'));
    const timer = setTimeout(() => fail(new OnlineError('timeout')), timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      conn.off('open', onOpen);
      conn.off('error', onConnError);
      me.off('error', onPeerError);
      signal.removeEventListener('abort', onAbort);
    }
    function fail(e: OnlineError) {
      cleanup();
      try {
        conn.close();
      } catch {
        /* noop */
      }
      reject(e);
    }
    conn.on('open', onOpen);
    conn.on('error', onConnError);
    me.on('error', onPeerError);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Wrap an open data connection; `owner` is destroyed when the link closes. */
function linkFor(conn: DataConnection, owner: Peer): RawLink {
  const { link, emitMessage, emitClose } = createRawLink({
    send: (m) => {
      if (conn.open) void conn.send(m);
    },
    close: () => {
      try {
        conn.close();
      } catch {
        /* noop */
      }
      setTimeout(() => {
        try {
          owner.destroy();
        } catch {
          /* noop */
        }
      }, 100);
    },
  });
  conn.on('data', (d) => {
    if (isMessage(d)) emitMessage(d);
  });
  conn.on('close', () => emitClose());
  conn.on('iceStateChanged', (s) => {
    if (s === 'failed' || s === 'closed') emitClose();
  });
  return link;
}

interface HostOpts {
  name: string;
  kind: MatchKind;
  code: string | null;
  signal: AbortSignal;
  variant: Variant;
  /** rooms survive signalling hiccups (reconnect); the queue slot is simply re-entered */
  persistent: boolean;
}

/** Wait on a registered id for a guest, run the handshake, free the id. */
function hostMatch(peer: Peer, o: HostOpts): Promise<OnlineMatch> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let reconnectDelay = 1000;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      settled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      peer.off('connection', onConnection);
      peer.off('disconnected', onDisconnected);
      peer.off('error', onError);
      o.signal.removeEventListener('abort', onAbort);
    };
    const fail = (e: OnlineError) => {
      if (settled) return;
      finish();
      peer.destroy();
      reject(e);
    };

    const onConnection = (conn: DataConnection) => {
      let dropTimer: ReturnType<typeof setTimeout> | null = null;
      const onData = (d: unknown) => {
        if (!isMessage(d) || d.t !== 'hello') return;
        if (d.v !== PROTOCOL_VERSION) {
          void conn.send({ t: 'busy', reason: 'version' } satisfies PeerMessage);
          return;
        }
        if (settled) {
          void conn.send({ t: 'busy', reason: 'full' } satisfies PeerMessage);
          return;
        }
        conn.off('data', onData);
        if (dropTimer) clearTimeout(dropTimer);
        const hostColor: Color = Math.random() < 0.5 ? 'white' : 'black';
        void conn.send({ t: 'welcome', v: PROTOCOL_VERSION, name: o.name, hostColor, gid: 1, variant: o.variant } satisfies PeerMessage);
        finish();
        // free the public id (queue slot / room code) – the data channel stays open
        try {
          peer.disconnect();
        } catch {
          /* noop */
        }
        const link = linkFor(conn, peer);
        resolve(
          new OnlineMatch({
            link,
            role: 'host',
            kind: o.kind,
            code: o.code,
            myName: o.name,
            opponentName: cleanName(d.name),
            hostColor,
            via: 'p2p',
            variant: o.variant,
          }),
        );
      };
      conn.on('data', onData);
      // drop connections that never introduce themselves
      dropTimer = setTimeout(() => {
        conn.off('data', onData);
        try {
          conn.close();
        } catch {
          /* noop */
        }
      }, 12000);
    };

    const onDisconnected = () => {
      if (settled) return;
      if (!o.persistent) return fail(new OnlineError('retry'));
      reconnectTimer = setTimeout(() => {
        if (!settled && !peer.destroyed) peer.reconnect();
      }, reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, 10000);
    };
    const onError = (e: unknown) => {
      const type = errType(e);
      // network / socket errors are followed by "disconnected" and handled there
      if (['unavailable-id', 'invalid-id', 'browser-incompatible', 'ssl-unavailable', 'server-error'].includes(type)) {
        fail(new OnlineError(o.persistent ? 'network' : 'retry'));
      }
    };
    const onAbort = () => fail(new OnlineError('aborted'));

    peer.on('connection', onConnection);
    peer.on('disconnected', onDisconnected);
    peer.on('error', onError);
    o.signal.addEventListener('abort', onAbort, { once: true });
  });
}

function guestHandshake(conn: DataConnection, me: Peer, o: { name: string; kind: MatchKind; code: string | null; signal: AbortSignal; variant: Variant }) {
  return new Promise<OnlineMatch>((resolve, reject) => {
    let done = false;
    const onData = (d: unknown) => {
      if (!isMessage(d)) return;
      if (d.t === 'welcome') {
        if (d.v !== PROTOCOL_VERSION) return fail(new OnlineError('version'));
        cleanup();
        const link = linkFor(conn, me);
        resolve(
          new OnlineMatch({
            link,
            role: 'guest',
            kind: o.kind,
            code: o.code,
            myName: o.name,
            opponentName: cleanName(d.name),
            hostColor: d.hostColor,
            via: 'p2p',
            variant: d.variant ?? o.variant,
          }),
        );
      } else if (d.t === 'busy') fail(new OnlineError(d.reason === 'version' ? 'version' : 'full'));
    };
    const onClose = () => fail(new OnlineError('network'));
    const onAbort = () => fail(new OnlineError('aborted'));
    const timer = setTimeout(() => fail(new OnlineError('timeout')), 9000);
    function cleanup() {
      done = true;
      clearTimeout(timer);
      conn.off('data', onData);
      conn.off('close', onClose);
      o.signal.removeEventListener('abort', onAbort);
    }
    function fail(e: OnlineError) {
      if (done) return;
      cleanup();
      try {
        conn.close();
      } catch {
        /* noop */
      }
      reject(e);
    }
    conn.on('data', onData);
    conn.on('close', onClose);
    o.signal.addEventListener('abort', onAbort, { once: true });
    void conn.send({ t: 'hello', v: PROTOCOL_VERSION, name: o.name, variant: o.variant } satisfies PeerMessage);
  });
}

export function createPeerProvider(): OnlineProvider {
  return {
    via: 'p2p',

    async quickMatch({ name, signal, onStatus, variant }) {
      for (;;) {
        if (signal.aborted) throw new OnlineError('aborted');
        onStatus?.('connecting');
        // 1) try to take the waiting slot on the server
        let host: Peer | null = null;
        try {
          host = await openPeer(QUEUE_ID, signal);
        } catch (e) {
          if (errType(e) !== 'unavailable-id') throw toOnlineError(e);
        }
        if (host) {
          onStatus?.('waiting');
          try {
            return await hostMatch(host, { name, kind: 'quick', code: null, signal, variant, persistent: false });
          } catch (e) {
            if (e instanceof OnlineError && e.code === 'retry') continue;
            throw toOnlineError(e);
          }
        }
        // 2) the slot is taken – somebody is waiting: join them
        let me: Peer;
        try {
          me = await openPeer(randomPeerId(), signal);
        } catch (e) {
          throw toOnlineError(e);
        }
        try {
          const conn = await connectTo(me, QUEUE_ID, signal, 9000);
          return await guestHandshake(conn, me, { name, kind: 'quick', code: null, signal, variant });
        } catch (e) {
          me.destroy();
          if (e instanceof OnlineError && e.code === 'aborted') throw e;
          // busy / just left / unreachable → back off and try again
          await sleep(400 + Math.random() * 1200, signal);
        }
      }
    },

    async createRoom({ name, signal, code, onRoom, variant }) {
      let preferred = code ?? null;
      for (let attempt = 0; attempt < 8; attempt++) {
        const c = preferred ?? generateRoomCode();
        preferred = null;
        let host: Peer;
        try {
          host = await openPeer(roomPeerId(c), signal);
        } catch (e) {
          if (errType(e) === 'unavailable-id') continue; // code collision → another code
          throw toOnlineError(e);
        }
        onRoom(c);
        return hostMatch(host, { name, kind: 'room', code: c, signal, variant, persistent: true });
      }
      throw new OnlineError('network');
    },

    async joinRoom({ name, code, signal, variant }) {
      let me: Peer;
      try {
        me = await openPeer(randomPeerId(), signal);
      } catch (e) {
        throw toOnlineError(e);
      }
      try {
        const conn = await connectTo(me, roomPeerId(code), signal, 12000);
        return await guestHandshake(conn, me, { name, kind: 'room', code, signal, variant });
      } catch (e) {
        me.destroy();
        throw toOnlineError(e);
      }
    },
  };
}
