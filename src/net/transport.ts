import type { GameAction, GameState } from '../game/types';

/**
 * Session-level network contract.
 *
 * The game is replicated in lock-step: every `GameAction` produced locally is
 * sent to the opponent, who applies it with the same pure reducer. Each action
 * carries a hash of the resulting state; on mismatch (or a rejected action) the
 * guest asks the host – the authoritative side – for a full state snapshot.
 */
export type SessionNetMessage =
  | { type: 'action'; action: GameAction; seq: number; hash: string }
  | { type: 'sync'; state: GameState }
  | { type: 'sync-req' };

export interface Transport {
  /** The host resolves desyncs by sending its own state. */
  readonly authoritative: boolean;
  send(msg: SessionNetMessage): void;
  onMessage(cb: (msg: SessionNetMessage) => void): () => void;
  close(): void;
}

/** In-memory transport pair – handy for tests and local simulations. */
export function createLoopbackPair(): [Transport, Transport] {
  const make = (authoritative: boolean) => {
    const listeners = new Set<(m: SessionNetMessage) => void>();
    let peer: { listeners: Set<(m: SessionNetMessage) => void> } | null = null;
    return {
      listeners,
      authoritative,
      setPeer(p: { listeners: Set<(m: SessionNetMessage) => void> }) {
        peer = p;
      },
      send(msg: SessionNetMessage) {
        const p = peer;
        if (p) setTimeout(() => p.listeners.forEach((l) => l(msg)), 0);
      },
      onMessage(cb: (m: SessionNetMessage) => void) {
        listeners.add(cb);
        return () => {
          listeners.delete(cb);
        };
      },
      close() {
        listeners.clear();
      },
    };
  };
  const a = make(true);
  const b = make(false);
  a.setPeer(b);
  b.setPeer(a);
  return [a, b];
}
