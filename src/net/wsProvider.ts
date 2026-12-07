import type { Color, Variant } from '../game/types';
import { OnlineMatch, type MatchKind, type OnlineProvider } from './match';
import { cleanName, createRawLink, OnlineError, PROTOCOL_VERSION, type OnlineErrorCode, type PeerMessage } from './protocol';

/**
 * Client for the dedicated matchmaking/relay server (see /server/server.mjs).
 * The server keeps a real FIFO waiting queue and a table of rooms with 3-char
 * codes; after matching it relays PeerMessages between the two players.
 */
type ServerMsg =
  | { op: 'queued' }
  | { op: 'room'; code: string }
  | { op: 'matched'; role: 'host' | 'guest'; opponentName: string; hostColor: Color; code?: string; variant?: Variant }
  | { op: 'relay'; msg: PeerMessage }
  | { op: 'partner-left' }
  | { op: 'error'; code: OnlineErrorCode };

interface RunOpts {
  name: string;
  kind: MatchKind;
  signal: AbortSignal;
  code?: string;
  variant: Variant;
  onRoom?: (code: string) => void;
  onStatus?: (s: 'connecting' | 'waiting') => void;
}

export function createWsProvider(url: string): OnlineProvider {
  const run = (request: Record<string, unknown>, o: RunOpts) =>
    new Promise<OnlineMatch>((resolve, reject) => {
      if (o.signal.aborted) return reject(new OnlineError('aborted'));
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        return reject(new OnlineError('network'));
      }
      let matched = false;
      let settled = false;
      const raw = createRawLink({
        send: (m) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'relay', msg: m }));
        },
        close: () => {
          try {
            ws.send(JSON.stringify({ op: 'leave' }));
          } catch {
            /* noop */
          }
          ws.close();
        },
      });
      const fail = (code: OnlineErrorCode) => {
        if (settled) return;
        settled = true;
        clearTimeout(openTimer);
        o.signal.removeEventListener('abort', onAbort);
        try {
          ws.close();
        } catch {
          /* noop */
        }
        reject(new OnlineError(code));
      };
      const onAbort = () => {
        try {
          ws.send(JSON.stringify({ op: 'cancel' }));
        } catch {
          /* noop */
        }
        fail('aborted');
      };
      const openTimer = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) fail('network');
      }, 10000);

      o.onStatus?.('connecting');
      ws.onopen = () => {
        clearTimeout(openTimer);
        ws.send(JSON.stringify({ ...request, name: o.name, v: PROTOCOL_VERSION, variant: o.variant }));
      };
      ws.onmessage = (ev) => {
        let m: ServerMsg;
        try {
          m = JSON.parse(String(ev.data)) as ServerMsg;
        } catch {
          return;
        }
        switch (m.op) {
          case 'queued':
            o.onStatus?.('waiting');
            break;
          case 'room':
            o.onRoom?.(m.code);
            break;
          case 'matched':
            if (settled) return;
            matched = true;
            settled = true;
            o.signal.removeEventListener('abort', onAbort);
            resolve(
              new OnlineMatch({
                link: raw.link,
                role: m.role,
                kind: o.kind,
                code: m.code ?? o.code ?? null,
                myName: o.name,
                opponentName: cleanName(m.opponentName),
                hostColor: m.hostColor,
                via: 'server',
                variant: m.variant ?? o.variant,
              }),
            );
            break;
          case 'relay':
            if (matched) raw.emitMessage(m.msg);
            break;
          case 'partner-left':
            raw.emitClose();
            break;
          case 'error':
            if (!matched) fail(m.code);
            break;
        }
      };
      ws.onclose = () => {
        if (matched) raw.emitClose();
        else fail('network');
      };
      o.signal.addEventListener('abort', onAbort, { once: true });
    });

  return {
    via: 'server',
    quickMatch: ({ name, signal, onStatus, variant }) => run({ op: 'quick' }, { name, kind: 'quick', signal, onStatus, variant }),
    createRoom: ({ name, signal, code, onRoom, variant }) => run({ op: 'create', code }, { name, kind: 'room', signal, onRoom, variant }),
    joinRoom: ({ name, code, signal, variant }) => run({ op: 'join', code }, { name, kind: 'room', signal, code, variant }),
  };
}
