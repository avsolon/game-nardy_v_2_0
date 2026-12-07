import { useState } from 'react';
import { useT } from '../app/context';
import { sfx } from '../audio/sounds';
import { BoardPreview } from '../components/Previews';
import { Button, Coins, Modal } from '../components/ui';
import { boardById, checkersById } from '../game/skins';
import type { Color, Difficulty, Variant } from '../game/types';
import { progressStore, useProgress } from '../store/progress';
import type { GameConfig } from './GameScreen';
import { cn } from '../utils/cn';

interface Props {
  onPlay: (cfg: GameConfig) => void;
  onOnline: () => void;
  onShop: () => void;
  onSettings: () => void;
  onRules: () => void;
}

function VariantBlock({
  variant,
  active,
  title,
  subtitle,
  onSelect,
}: {
  variant: Variant;
  active: boolean;
  title: string;
  subtitle: string;
  onSelect: (v: Variant) => void;
}) {
  const p = useProgress();
  return (
    <button
      type="button"
      onPointerDown={() => sfx.unlock()}
      onClick={() => {
        sfx.click();
        onSelect(variant);
      }}
      aria-pressed={active}
      className={cn(
        'relative w-full text-left rounded-2xl border-2 p-3 sm:p-4 cursor-pointer transition-all duration-200 active:scale-[0.99]',
        active
          ? 'border-gold bg-black/35 shadow-[0_0_28px_rgba(227,185,98,0.35)]'
          : 'border-white/10 bg-black/20 opacity-50 hover:opacity-75 hover:border-white/25',
      )}
    >
      {active && (
        <span className="absolute -top-2.5 -right-2.5 z-10 w-7 h-7 rounded-full bg-gold text-black font-extrabold text-sm flex items-center justify-center shadow-lg pop-in">
          ✓
        </span>
      )}
      <div className="flex items-center gap-3 sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className={cn('title-gold text-xl sm:text-2xl lg:text-3xl font-extrabold leading-tight', !active && 'opacity-80')}>{title}</div>
          <div className="opacity-70 mt-0.5 text-xs sm:text-sm leading-snug">{subtitle}</div>
          <div className={cn('mt-2 text-[11px] font-bold uppercase tracking-widest', active ? 'text-gold' : 'opacity-50')}>
            {active ? '●' : '○'}
          </div>
        </div>
        <div
          className={cn(
            'w-[38%] sm:w-48 shrink-0 rounded-xl overflow-hidden shadow-2xl border transition-all',
            active ? 'border-gold/50' : 'border-white/10',
          )}
        >
          <BoardPreview skin={boardById(p.board)} checkers={checkersById(p.checkers)} variant={variant} className="w-full h-auto block" />
        </div>
      </div>
    </button>
  );
}

export default function MenuScreen({ onPlay, onOnline, onShop, onSettings, onRules }: Props) {
  const t = useT();
  const p = useProgress();
  const [variant, setVariant] = useState<Variant>('long');
  const [setupOpen, setSetupOpen] = useState(false);
  const [color, setColor] = useState<Color>('white');
  const difficulty = p.settings.difficulty;
  const setDifficulty = (d: Difficulty) => progressStore.update((x) => ({ ...x, settings: { ...x.settings, difficulty: d } }));

  return (
    <div className="h-full w-full bg-felt relative safe flex flex-col">
      <div className="flex items-center justify-between px-3 pt-3">
        <Coins value={p.coins} />
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onRules}>
            📖 {t.rules}
          </Button>
          <Button variant="ghost" size="sm" onClick={onSettings}>
            ⚙ {t.settings}
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 scroll-y">
        <div className="min-h-full flex flex-col landscape:flex-row items-center justify-center gap-5 px-4 py-4">
          {/* game selection blocks */}
          <div className="flex flex-col gap-3 w-full max-w-md">
            <VariantBlock variant="long" active={variant === 'long'} title={t.longTitle} subtitle={t.subtitle} onSelect={setVariant} />
            <VariantBlock variant="short" active={variant === 'short'} title={t.shortTitle} subtitle={t.shortSubtitle} onSelect={setVariant} />
            <VariantBlock variant="sprint" active={variant === 'sprint'} title={t.sprint.title} subtitle={t.sprint.subtitle} onSelect={setVariant} />
          </div>

          {/* actions for the selected game */}
          <div className="flex flex-col gap-3 w-full max-w-xs">
            <Button variant="gold" className="text-lg py-3" onClick={() => setSetupOpen(true)}>
              🤖 {t.playAI}
            </Button>
            <Button className="text-lg py-3" onClick={() => onPlay({ mode: 'hotseat', humanColor: 'white', difficulty, variant })}>
              👥 {t.playHotseat}
            </Button>
            <Button className="text-lg py-3" onClick={onOnline} disabled={variant !== 'long'}>
              🌐 {t.playOnline}
            </Button>
            {variant !== 'long' && (
              <p className="text-xs text-center text-gold/75 leading-snug px-1">
                {variant === 'sprint' ? t.sprint.onlineUnavailable : t.net.onlyLong}
              </p>
            )}
            <Button onClick={onShop}>🛒 {t.shop}</Button>
            <div className="text-center text-xs opacity-60 mt-2">
              {t.games}: {p.stats.games} · {t.wins}: {p.stats.wins}
            </div>
          </div>
        </div>
      </div>

      {setupOpen && (
        <Modal>
          <h3 className="text-xl font-bold title-gold text-center mb-4">
            {variant === 'long' ? t.longTitle : variant === 'short' ? t.shortTitle : t.sprint.title}
          </h3>
          <div className="text-sm opacity-80 mb-2">{t.youPlay}</div>
          <div className="grid grid-cols-2 gap-2 mb-4">
            {(['white', 'black'] as Color[]).map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                className={cn('btn', color === c && 'btn-gold')}
              >
                <span className={cn('w-4 h-4 rounded-full border', c === 'white' ? 'bg-amber-50 border-amber-700' : 'bg-amber-950 border-black')} />
                {c === 'white' ? t.white : t.black}
              </button>
            ))}
          </div>
          <div className="text-sm opacity-80 mb-2">{t.difficulty}</div>
          <div className="grid grid-cols-3 gap-2 mb-5">
            {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
              <button type="button" key={d} onClick={() => setDifficulty(d)} className={cn('btn btn-sm', difficulty === d && 'btn-gold')}>
                {t[d]}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setSetupOpen(false)}>
              {t.back}
            </Button>
            <Button variant="gold" className="flex-1" onClick={() => onPlay({ mode: 'ai', humanColor: color, difficulty, variant })}>
              {t.start}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
