import { useSyncExternalStore } from 'react';
import { useT } from '../app/context';
import type { SprintBackgammonMode, TimerSnapshot } from '../game/sprint';
import type { Color } from '../game/types';
import { Button, Modal } from './ui';

export function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function Clock({ color, clock, label }: { color: Color; clock: TimerSnapshot; label: string }) {
  return (
    <div className={`min-w-[72px] sm:min-w-[94px] text-center rounded-lg border px-1.5 sm:px-2 py-0.5 sm:py-1 ${
      clock.active === color && !clock.breakRemainingMs ? 'border-gold bg-gold/15' : 'border-white/10 bg-black/25'
    }`}>
      <span className="block text-[9px] sm:text-[10px] opacity-70 leading-tight">{label}</span>
      <span className={`block font-mono text-sm sm:text-lg tabular-nums font-bold leading-tight ${
        clock.remainingMs[color] < 20_000 ? 'text-red-400' : clock.active === color ? 'text-gold' : 'text-white/90'
      }`}>
        {formatTime(clock.remainingMs[color])}
      </span>
    </div>
  );
}

/** Separate subscription: 10 Hz clock updates don't re-render the entire board. */
export default function SprintHUD({ mode }: { mode: SprintBackgammonMode }) {
  const t = useT();
  const clock = useSyncExternalStore(mode.timer.subscribe, mode.timer.getSnapshot, mode.timer.getSnapshot);
  const match = useSyncExternalStore(mode.subscribe, mode.getSnapshot, mode.getSnapshot);

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-4 px-2 pt-1.5 shrink-0">
      <Clock color="white" clock={clock} label={t.white} />
      <div className="text-center min-w-[94px] sm:min-w-[136px]">
        <div className="font-mono text-lg sm:text-xl font-extrabold text-gold leading-tight tabular-nums">
          {match.score.white} : {match.score.black}
        </div>
        <div className="text-[10px] sm:text-xs text-gold/70 leading-tight">
          {t.sprint.to} {mode.config.matchTargetPoints} · {t.sprint.round} {match.round}
        </div>
      </div>
      <Clock color="black" clock={clock} label={t.black} />
    </div>
  );
}

export function SprintBreakButton({ mode, onBreak, disabled }: { mode: SprintBackgammonMode; onBreak: () => void; disabled: boolean }) {
  const t = useT();
  const clock = useSyncExternalStore(mode.timer.subscribe, mode.timer.getSnapshot, mode.timer.getSnapshot);
  if (!mode.config.enableBreak) return null;
  const missing = Math.max(0, mode.config.breakAfterMinutes * 60_000 - clock.elapsedMs);
  const title = clock.breakUsed ? t.sprint.breakUsed : missing ? t.sprint.breakIn.replace('{time}', formatTime(missing)) : t.sprint.break;

  return (
    <span title={title}>
      <Button variant="ghost" size="sm" disabled={disabled || !mode.timer.canBreak()} onClick={onBreak}>
        {t.sprint.break}
      </Button>
    </span>
  );
}

export function SprintBreakOverlay({ mode }: { mode: SprintBackgammonMode }) {
  const t = useT();
  const clock = useSyncExternalStore(mode.timer.subscribe, mode.timer.getSnapshot, mode.timer.getSnapshot);
  if (!clock.breakRemainingMs) return null;
  return (
    <Modal className="text-center">
      <h3 className="text-xl sm:text-2xl font-bold title-gold">{t.sprint.breakTitle}</h3>
      <p className="text-sm opacity-70 mt-2">{t.sprint.breakDescription}</p>
      <div className="font-mono text-4xl font-bold text-gold tabular-nums mt-5" role="timer">
        {formatTime(clock.breakRemainingMs)}
      </div>
    </Modal>
  );
}