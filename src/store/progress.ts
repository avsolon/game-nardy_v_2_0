import { useSyncExternalStore } from 'react';
import { ysdk, type Lang } from '../sdk/yandex';

export interface Progress {
  version: number;
  coins: number;
  ownedBoards: string[];
  ownedCheckers: string[];
  ownedDice: string[];
  board: string;
  checkers: string;
  dice: string;
  stats: { games: number; wins: number; losses: number; marsWins: number };
  settings: { sound: boolean; lang: Lang | 'auto'; difficulty: 'easy' | 'normal' | 'hard' };
  /** stable number for the guest nickname in online games ("Guest 4821") */
  playerTag: number;
}

const SAVE_KEY = 'nardy_progress_v1';

const defaultProgress = (): Progress => ({
  version: 1,
  coins: 200,
  ownedBoards: ['walnut'],
  ownedCheckers: ['classic'],
  ownedDice: ['classic'],
  board: 'walnut',
  checkers: 'classic',
  dice: 'classic',
  stats: { games: 0, wins: 0, losses: 0, marsWins: 0 },
  settings: { sound: true, lang: 'auto', difficulty: 'normal' },
  playerTag: 1000 + Math.floor(Math.random() * 9000),
});

let state: Progress = defaultProgress();
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void ysdk.saveData(SAVE_KEY, state);
  }, 400);
}

export const progressStore = {
  get: () => state,
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  async load() {
    const loaded = await ysdk.loadData<Partial<Progress>>(SAVE_KEY);
    if (loaded && typeof loaded === 'object') {
      const d = defaultProgress();
      state = {
        ...d,
        ...loaded,
        stats: { ...d.stats, ...(loaded.stats ?? {}) },
        settings: { ...d.settings, ...(loaded.settings ?? {}) },
        ownedBoards: Array.from(new Set([...d.ownedBoards, ...(loaded.ownedBoards ?? [])])),
        ownedCheckers: Array.from(new Set([...d.ownedCheckers, ...(loaded.ownedCheckers ?? [])])),
      };
      emit();
      if (!loaded.playerTag) scheduleSave();
    } else {
      scheduleSave(); // first launch: persist the generated player tag
    }
  },
  update(fn: (p: Progress) => Progress) {
    state = fn(state);
    emit();
    scheduleSave();
  },
  flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    void ysdk.saveData(SAVE_KEY, state);
  },
};

export function useProgress() {
  return useSyncExternalStore(progressStore.subscribe, progressStore.get, progressStore.get);
}

export const addCoins = (n: number) => progressStore.update((p) => ({ ...p, coins: Math.max(0, p.coins + n) }));
