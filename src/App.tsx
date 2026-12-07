import { useEffect, useMemo, useState } from 'react';
import { AppContext } from './app/context';
import { usePortrait } from './app/hooks';
import { sfx } from './audio/sounds';
import { dictionaries } from './i18n';
import { SprintBackgammonMode } from './game/sprint';
import type { OnlineMatch } from './net/match';
import { clearInviteFromUrl, readInviteCode } from './net/online';
import GameScreen, { type GameConfig } from './screens/GameScreen';
import MenuScreen from './screens/MenuScreen';
import OnlineScreen from './screens/OnlineScreen';
import { RulesScreen, SettingsScreen } from './screens/SettingsScreen';
import ShopScreen from './screens/ShopScreen';
import { ysdk } from './sdk/yandex';
import { progressStore, useProgress } from './store/progress';

type Screen = 'loading' | 'menu' | 'game' | 'shop' | 'settings' | 'rules' | 'online';

export default function App() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [gameKey, setGameKey] = useState(0);
  const [match, setMatch] = useState<OnlineMatch | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const progress = useProgress();
  const portrait = usePortrait();

  // ------------------------------------------------------------ boot
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const timeout = new Promise<void>((r) => setTimeout(r, 5000));
      await Promise.race([ysdk.init(), timeout]);
      await progressStore.load();
      sfx.setEnabled(progressStore.get().settings.sound);
      if (cancelled) return;
      setTick((n) => n + 1);
      // invite link / QR (?room=XXX or Yandex `payload`) → straight into the room,
      // even for players who have never launched the game before
      const code = readInviteCode();
      if (code) {
        clearInviteFromUrl();
        setInviteCode(code);
        setScreen('online');
      } else {
        setScreen('menu');
      }
      // all resources are inlined in the bundle – once the first interactive screen is mounted we are ready
      requestAnimationFrame(() => ysdk.gameReady());
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ------------------------------------------------------------ "no web context" + global pause hooks
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    const preventSelect = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return; // room code / link fields
      e.preventDefault();
    };
    document.addEventListener('contextmenu', prevent);
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('gesturechange', prevent);
    document.addEventListener('dblclick', prevent);
    document.addEventListener('selectstart', preventSelect);
    document.addEventListener('dragstart', prevent);
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    document.addEventListener('wheel', wheel, { passive: false });
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Digit0'].includes(e.code)) e.preventDefault();
    };
    document.addEventListener('keydown', key);
    const onVis = () => {
      if (document.hidden) {
        sfx.pause();
        progressStore.flush();
      } else sfx.resume();
    };
    document.addEventListener('visibilitychange', onVis);
    const unsubAd = ysdk.onAdState((open) => (open ? sfx.pause() : sfx.resume()));
    const unlock = () => sfx.unlock();
    document.addEventListener('pointerdown', unlock, { once: true });
    return () => {
      document.removeEventListener('contextmenu', prevent);
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('gesturechange', prevent);
      document.removeEventListener('dblclick', prevent);
      document.removeEventListener('selectstart', preventSelect);
      document.removeEventListener('dragstart', prevent);
      document.removeEventListener('wheel', wheel);
      document.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('pointerdown', unlock);
      unsubAd();
    };
  }, []);

  // ------------------------------------------------------------ online match lifecycle
  useEffect(() => {
    if (!match) return;
    // rematch agreed by both players → next game with swapped colors
    const unsubNewGame = match.onNewGame((gid) => {
      setConfig({ mode: 'online', humanColor: match.myColor, difficulty: progressStore.get().settings.difficulty, variant: match.variant, match, gid });
      setGameKey((k) => k + 1);
      setScreen('game');
    });
    // closing the tab notifies the opponent immediately
    const onPageHide = (e: PageTransitionEvent) => {
      if (!e.persisted) match.leave();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      unsubNewGame();
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [match]);

  // ------------------------------------------------------------ language
  const lang = progress.settings.lang === 'auto' ? ysdk.lang : progress.settings.lang;
  const ctx = useMemo(() => ({ lang, t: dictionaries[lang] }), [lang]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = ctx.t.title;
  }, [lang, ctx]);

  const startGame = (cfg: GameConfig) => {
    setConfig(cfg.variant === 'sprint' ? { ...cfg, sprint: new SprintBackgammonMode() } : cfg);
    setGameKey((k) => k + 1);
    setScreen('game');
  };

  const restartGame = () => {
    if (config?.sprint) {
      if (config.sprint.getSnapshot().matchWinner) {
        config.sprint.dispose();
        setConfig({ ...config, sprint: new SprintBackgammonMode() });
      } else if (!config.sprint.nextGame()) return;
    }
    setGameKey((k) => k + 1);
  };

  const startOnline = (m: OnlineMatch) => {
    setInviteCode(null);
    setMatch(m);
    startGame({ mode: 'online', humanColor: m.myColor, difficulty: progress.settings.difficulty, variant: m.variant, match: m, gid: m.gid });
  };

  const exitGame = () => {
    config?.sprint?.dispose();
    if (match) {
      match.leave();
      setMatch(null);
    }
    setScreen('menu');
  };

  return (
    <AppContext.Provider value={ctx}>
      <div className="h-full w-full relative overflow-hidden">
        {screen === 'loading' && <Loading />}
        {screen === 'menu' && (
          <MenuScreen
            onPlay={startGame}
            onOnline={() => setScreen('online')}
            onShop={() => setScreen('shop')}
            onSettings={() => setScreen('settings')}
            onRules={() => setScreen('rules')}
          />
        )}
        {screen === 'online' && (
          <OnlineScreen
            initialCode={inviteCode}
            onMatch={startOnline}
            onBack={() => {
              setInviteCode(null);
              setScreen('menu');
            }}
          />
        )}
        {screen === 'shop' && <ShopScreen onBack={() => setScreen('menu')} />}
        {screen === 'settings' && <SettingsScreen onBack={() => setScreen('menu')} />}
        {screen === 'rules' && <RulesScreen onBack={() => setScreen('menu')} />}
        {screen === 'game' && config && (
          <GameScreen key={gameKey} config={config} portrait={portrait} onExit={exitGame} onRestart={restartGame} />
        )}
      </div>
    </AppContext.Provider>
  );
}

function Loading() {
  return (
    <div className="h-full w-full bg-felt flex flex-col items-center justify-center gap-5 safe">
      <div className="title-gold text-4xl font-extrabold">Нарды · Nardy</div>
      <div className="flex gap-3">
        {[0, 1, 2].map((i) => (
          <span key={i} className="w-3 h-3 rounded-full bg-gold pulse-soft" style={{ animationDelay: `${i * 0.2}s` }} />
        ))}
      </div>
    </div>
  );
}
