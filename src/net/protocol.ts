import type { Color, GameAction, GameState, Variant } from '../game/types';

/** Bump when the wire format changes – peers with another version refuse to play. */
export const PROTOCOL_VERSION = 2;

/**
 * Room codes: 3 symbols of the Latin alphabet + digits.
 * Generated codes avoid look-alikes (0/O, 1/I) so they are easy to dictate,
 * but any A–Z / 0–9 code is accepted when typed.
 */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 3;

export function generateRoomCode(): string {
  const buf = new Uint32Array(CODE_LENGTH);
  crypto.getRandomValues(buf);
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
  return s;
}

/** Cyrillic letters that look like Latin ones (typed on a Russian mobile keyboard). */
const HOMOGLYPHS: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', З: '3',
};

export function normalizeCode(raw: string): string {
  let s = '';
  for (const ch of raw.toUpperCase()) {
    const c = HOMOGLYPHS[ch] ?? ch;
    if (/^[A-Z0-9]$/.test(c)) s += c;
    if (s.length === CODE_LENGTH) break;
  }
  return s;
}

export const isValidCode = (c: string) => /^[A-Z0-9]{3}$/.test(c);

export function cleanName(n: unknown): string {
  const s = String(n ?? '')
    .replace(/[<>\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 24);
  return s || 'Player';
}

// ---------------------------------------------------------------- errors
export type OnlineErrorCode =
  | 'aborted'
  | 'not-found'
  | 'full'
  | 'network'
  | 'timeout'
  | 'version'
  | 'unsupported'
  | 'expired'
  | 'retry';

export class OnlineError extends Error {
  readonly code: OnlineErrorCode;
  constructor(code: OnlineErrorCode) {
    super(code);
    this.code = code;
  }
}

// ---------------------------------------------------------------- messages
/** Messages exchanged between the two clients (P2P data channel or relayed by the server). */
export type PeerMessage =
  | { t: 'hello'; v: number; name: string; variant: Variant }
  | { t: 'welcome'; v: number; name: string; hostColor: Color; gid: number; variant: Variant }
  | { t: 'busy'; reason: 'full' | 'version' }
  | { t: 'action'; gid: number; seq: number; action: GameAction; h: string }
  | { t: 'sync-req'; gid: number }
  | { t: 'sync'; gid: number; state: GameState }
  | { t: 'rematch'; gid: number }
  | { t: 'start'; gid: number; hostColor: Color }
  | { t: 'ping'; ts: number }
  | { t: 'pong'; ts: number }
  | { t: 'away'; away: boolean }
  | { t: 'leave' };

/** A bidirectional, ordered message pipe to the opponent. */
export interface RawLink {
  send(msg: PeerMessage): void;
  onMessage(cb: (msg: PeerMessage) => void): () => void;
  onClose(cb: () => void): () => void;
  close(): void;
}

/**
 * Builds a RawLink around a provider specific connection.
 * Messages that arrive while nobody listens are queued and flushed to the
 * first subscriber, so no action is lost between handshake and game start.
 */
export function createRawLink(impl: { send(m: PeerMessage): void; close(): void }) {
  const messageListeners = new Set<(m: PeerMessage) => void>();
  const closeListeners = new Set<() => void>();
  let queue: PeerMessage[] = [];
  let closed = false;

  const link: RawLink = {
    send(m) {
      if (closed) return;
      try {
        impl.send(m);
      } catch {
        /* connection is going away – close event will follow */
      }
    },
    onMessage(cb) {
      messageListeners.add(cb);
      if (queue.length) {
        const q = queue;
        queue = [];
        q.forEach((m) => cb(m));
      }
      return () => {
        messageListeners.delete(cb);
      };
    },
    onClose(cb) {
      closeListeners.add(cb);
      return () => {
        closeListeners.delete(cb);
      };
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        impl.close();
      } catch {
        /* noop */
      }
    },
  };

  return {
    link,
    emitMessage(m: PeerMessage) {
      if (closed) return;
      if (messageListeners.size) messageListeners.forEach((l) => l(m));
      else queue.push(m);
    },
    emitClose() {
      if (closed) return;
      closed = true;
      closeListeners.forEach((l) => l());
    },
  };
}
