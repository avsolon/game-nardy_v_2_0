import { useState } from 'react';
import { useT } from '../app/context';
import { sfx } from '../audio/sounds';
import { Button, TopBar } from '../components/ui';
import type { Variant } from '../game/types';
import type { Lang } from '../sdk/yandex';
import { progressStore, useProgress } from '../store/progress';
import { cn } from '../utils/cn';

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const t = useT();
  const p = useProgress();
  const setLang = (lang: Lang | 'auto') => progressStore.update((x) => ({ ...x, settings: { ...x.settings, lang } }));
  const setSound = (sound: boolean) => {
    progressStore.update((x) => ({ ...x, settings: { ...x.settings, sound } }));
    sfx.setEnabled(sound);
  };
  const rate = p.stats.games ? Math.round((p.stats.wins / p.stats.games) * 100) : 0;

  return (
    <div className="h-full w-full bg-felt relative safe flex flex-col">
      <TopBar title={t.settings} onBack={onBack} backLabel={t.back} />
      <div className="flex-1 min-h-0 scroll-y px-4 pb-4">
        <div className="max-w-md mx-auto flex flex-col gap-3">
          <div className="panel p-4 flex items-center justify-between">
            <span className="font-bold">🔊 {t.sound}</span>
            <div className="flex gap-1">
              <button type="button" className={cn('btn btn-sm', p.settings.sound && 'btn-gold')} onClick={() => setSound(true)}>
                {t.on}
              </button>
              <button type="button" className={cn('btn btn-sm', !p.settings.sound && 'btn-gold')} onClick={() => setSound(false)}>
                {t.off}
              </button>
            </div>
          </div>
          <div className="panel p-4 flex items-center justify-between">
            <span className="font-bold">🌍 {t.language}</span>
            <div className="flex gap-1">
              {(['auto', 'ru', 'en'] as const).map((l) => (
                <button key={l} type="button" className={cn('btn btn-sm', p.settings.lang === l && 'btn-gold')} onClick={() => { sfx.click(); setLang(l); }}>
                  {l === 'auto' ? 'Auto' : l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="panel p-4">
            <div className="font-bold mb-2">📊 {t.stats}</div>
            <div className="grid grid-cols-2 gap-y-1 text-sm">
              <span className="opacity-70">{t.games}</span>
              <span className="text-right font-bold">{p.stats.games}</span>
              <span className="opacity-70">{t.wins}</span>
              <span className="text-right font-bold">{p.stats.wins}</span>
              <span className="opacity-70">{t.marsWins}</span>
              <span className="text-right font-bold">{p.stats.marsWins}</span>
              <span className="opacity-70">{t.winRate}</span>
              <span className="text-right font-bold">{rate}%</span>
            </div>
          </div>
          <Button variant="ghost" onClick={onBack}>
            {t.back}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function RulesScreen({ onBack }: { onBack: () => void }) {
  const t = useT();
  const [variant, setVariant] = useState<Variant>('long');
  const rules = variant === 'long' ? t.rulesText : variant === 'short' ? t.rulesShortText : t.rulesSprintText;
  return (
    <div className="h-full w-full bg-felt relative safe flex flex-col">
      <TopBar title={t.rules} onBack={onBack} backLabel={t.back} />
      <div className="flex justify-center gap-2 px-3 pb-2 flex-wrap">
        <button type="button" className={cn('btn btn-sm', variant === 'long' && 'btn-gold')} onClick={() => { sfx.click(); setVariant('long'); }}>
          {t.longTitle}
        </button>
        <button type="button" className={cn('btn btn-sm', variant === 'short' && 'btn-gold')} onClick={() => { sfx.click(); setVariant('short'); }}>
          {t.shortTitle}
        </button>
        <button type="button" className={cn('btn btn-sm', variant === 'sprint' && 'btn-gold')} onClick={() => { sfx.click(); setVariant('sprint'); }}>
          {t.sprint.title}
        </button>
      </div>
      <div className="flex-1 min-h-0 scroll-y px-4 pb-4">
        <ol className="max-w-xl mx-auto flex flex-col gap-3">
          {rules.map((r, i) => (
            <li key={i} className="panel p-3 flex gap-3 text-sm leading-relaxed">
              <span className="shrink-0 w-7 h-7 rounded-full bg-gold text-black font-extrabold flex items-center justify-center">{i + 1}</span>
              <span>{r}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
