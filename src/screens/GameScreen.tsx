import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useT } from '../app/context';
import { useSize } from '../app/hooks';
import { sfx } from '../audio/sounds';
import Board, { type MoveAnim, type TargetHint } from '../components/Board';
import { barPos, offPos, positionOfTop, toScreenPct } from '../components/boardLayout';
import { Die, DicePair } from '../components/Dice';
import { Button, Coins, Modal } from '../components/ui';
import { AIController, HumanController, RemoteController } from '../game/controllers';
import { analyzeTurn, createGame, moveOptionsForChecker, opponent, pipCount, turnCtx } from '../game/rules';
import { GameSession, type PlayerController } from '../game/session';
import { boardById, checkersById, diceById } from '../game/skins';
import { SprintBackgammonMode } from '../game/sprint';
import type { Color, Difficulty, GameMode, Move, Variant, WinType } from '../game/types';
import { variantConfig } from '../game/variantConfig';
import SprintHUD, { SprintBreakButton, SprintBreakOverlay } from '../components/SprintHUD';
import type { OnlineMatch } from '../net/match';
import { ysdk } from '../sdk/yandex';
import { addCoins, progressStore, useProgress } from '../store/progress';
import { cn } from '../utils/cn';

export interface GameConfig {
  mode: GameMode;
  humanColor: Color;
  difficulty: Difficulty;
  variant: Variant;
  /** online only: live connection and the id of this game within the match */
  match?: OnlineMatch;
  gid?: number;
  sprint?: SprintBackgammonMode;
}

interface Props {
  config: GameConfig;
  portrait: boolean;
  onExit: () => void;
  onRestart: () => void;
}

interface GameResult {
  winner: Color;
  kind: WinType | 'timeout';
  coins: number;
  doubled: boolean;
  tech: boolean;
  matchWinner?: Color | null;
  points?: number;
}

const BOARD_AR = 1360 / 800;
const noopSubscribe = () => () => {};
const zeroVersion = () => 0;
const noBreak = () => false;

export default function GameScreen({ config, portrait, onExit, onRestart }: Props) {
  const t = useT();
  const progress = useProgress();
  const boardSkin = boardById(progress.board);
  const checkerSkin = checkersById(progress.checkers);
  const diceSkin = diceById(progress.dice);
  const match = config.match ?? null;
  const online = config.mode === 'online' && !!match;
  const sprint = config.variant === 'sprint' ? config.sprint ?? null : null;
  const breakActive = useSyncExternalStore(
    sprint ? sprint.timer.subscribe : noopSubscribe,
    sprint ? sprint.timer.getBreakActive : noBreak,
    sprint ? sprint.timer.getBreakActive : noBreak,
  );

  // ------------------------------------------------------------ session
  const session = useMemo(() => {
    const mk = (c: Color): PlayerController => {
      if (config.mode === 'hotseat' || c === config.humanColor) return new HumanController(c);
      if (config.mode === 'online' && config.match) return new RemoteController(c, config.match.channel(config.gid ?? config.match.gid));
      return new AIController(c, config.difficulty);
    };
    return new GameSession({ white: mk('white'), black: mk('black') }, createGame(config.variant));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  // re-render on connection status / rematch changes
  useSyncExternalStore(match ? match.subscribe : noopSubscribe, match ? match.getVersion : zeroVersion, match ? match.getVersion : zeroVersion);

  const [selected, setSelected] = useState<number | 'bar' | null>(null);
  const [anims, setAnims] = useState<MoveAnim[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [lastDice, setLastDice] = useState<{ dice: [number, number]; color: Color; rollId: number } | null>(null);
  const [opening, setOpening] = useState<{ white: number | null; black: number | null; idW: number; idB: number; visible: boolean }>({
    white: null,
    black: null,
    idW: 0,
    idB: 0,
    visible: false,
  });
  const [paused, setPaused] = useState(false);
  const [adOpen, setAdOpen] = useState(false);
  const [executingPlan, setExecutingPlan] = useState(false);
  const [exitAsk, setExitAsk] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [result, setResult] = useState<GameResult | null>(null);
  const [adBusy, setAdBusy] = useState(false);
  const animKey = useRef(0);
  const finishedRef = useRef(false);
  const selfResignRef = useRef(false);
  const oppLeftRef = useRef(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const size = useSize(containerRef);
  const boardPx = useMemo(() => {
    const ar = portrait ? 1 / BOARD_AR : BOARD_AR;
    let w = size.w;
    let h = w / ar;
    if (h > size.h) {
      h = size.h;
      w = h * ar;
    }
    return { w: Math.floor(w), h: Math.floor(h) };
  }, [size, portrait]);
  const dieSize = Math.max(34, Math.min(74, Math.max(boardPx.w, boardPx.h) * 0.052));

  // ------------------------------------------------------------ events -> sounds & animations
  useEffect(() => {
    const unsub = session.onEvent(({ action, prev, next }) => {
      sprint?.observeAction(action, prev, next);
      if (action.type === 'OPENING_ROLL') {
        sfx.diceRoll();
        setOpening((o) => ({
          ...o,
          [action.color]: action.value,
          idW: action.color === 'white' ? o.idW + 1 : o.idW,
          idB: action.color === 'black' ? o.idB + 1 : o.idB,
          visible: true,
        }));
      } else if (action.type === 'ROLL') {
        sfx.diceRoll();
        setLastDice((d) => ({ dice: action.dice, color: prev.turn, rollId: (d?.rollId ?? 0) + 1 }));
        setOpening((o) => (o.visible ? { ...o, visible: false } : o));
      } else if (action.type === 'MOVE') {
        const m: Move = action.move;
        const color = prev.turn;
        const opp = opponent(color);
        const animate = (checkerId: string, fromPos: { x: number; y: number }, toPos: { x: number; y: number }, toOff: boolean) => {
          const key = ++animKey.current;
          setAnims((a) => [...a, { key, id: checkerId, from: fromPos, to: toPos, toOff }]);
          setHidden((h) => new Set(h).add(checkerId));
          setTimeout(() => {
            setAnims((a) => a.filter((x) => x.key !== key));
            setHidden((h) => {
              const n = new Set(h);
              n.delete(checkerId);
              return n;
            });
          }, 400);
        };
        // short nardy: a hit checker flies to the bar
        if (m.to !== 'off' && next.board.bar[opp].length > prev.board.bar[opp].length) {
          const hitId = next.board.bar[opp][next.board.bar[opp].length - 1];
          animate(hitId, positionOfTop(prev.board, m.to), barPos(opp, next.board.bar[opp].length - 1, next.board.bar[opp].length), false);
          sfx.checkerPlace();
        }
        const from = m.from === 'bar' ? barPos(color, prev.board.bar[color].length - 1, prev.board.bar[color].length) : positionOfTop(prev.board, m.from);
        const id = m.from === 'bar' ? prev.board.bar[color][prev.board.bar[color].length - 1] : prev.board.stacks[m.from][prev.board.stacks[m.from].length - 1];
        const to = m.to === 'off' ? offPos(color, next.board.off[color].length - 1, config.variant) : positionOfTop(next.board, m.to);
        animate(id, from, to, m.to === 'off');
        sfx.checkerPick();
        setTimeout(() => (m.to === 'off' ? sfx.checkerOff() : sfx.checkerPlace()), 330);
      } else if (action.type === 'UNDO_TURN') {
        sfx.checkerPlace();
      }
    });
    session.start();
    return () => {
      unsub();
      session.dispose();
    };
  }, [session, sprint]);

  useEffect(() => {
    if (!sprint) return;
    session.setBeforeAction((action) => {
      if (action.type === 'MOVE' || action.type === 'END_TURN') {
        sprint.timer.update();
        return !sprint.timer.getSnapshot().timedOut;
      }
      return true;
    });
    sprint.timer.setOnTimeout((loser) => {
      if (session.getState().phase === 'finished') return;
      sprint.timeout(loser);
      session.dispatch({ type: 'RESIGN', color: loser });
    });
    return () => {
      session.setBeforeAction(null);
      sprint.timer.setOnTimeout(null);
    };
  }, [session, sprint]);

  // opening dice visibility
  useEffect(() => {
    if (state.phase !== 'opening' && opening.visible) {
      const tm = setTimeout(() => setOpening((o) => ({ ...o, visible: false })), 1500);
      return () => clearTimeout(tm);
    }
  }, [state.phase, opening.visible]);

  // ------------------------------------------------------------ opponent left → technical win
  const matchStatus = match?.status;
  useEffect(() => {
    if (!online || matchStatus !== 'lost') return;
    if (session.getState().phase === 'finished') return;
    oppLeftRef.current = true;
    // local-only resolution: the link is gone, nothing is sent
    session.dispatch({ type: 'RESIGN', color: opponent(config.humanColor) }, 'remote');
  }, [online, matchStatus, session, config.humanColor]);

  // ------------------------------------------------------------ pause / visibility / ads
  useEffect(() => {
    const onVis = () => {
      sprint?.timer.setPaused('visibility', document.hidden);
      if (document.hidden) {
        session.pause();
        sfx.pause();
        ysdk.gameplayStop();
      } else {
        sfx.resume();
        if (!paused && !breakActive && !adOpen && !exitAsk && !leaving && state.phase !== 'finished') {
          session.resume();
          ysdk.gameplayStart();
        }
      }
    };
    sprint?.timer.setPaused('visibility', document.hidden);
    document.addEventListener('visibilitychange', onVis);
    const unsubAd = ysdk.onAdState((open) => {
      sprint?.timer.setPaused('advertisement', open);
      setAdOpen(open);
      if (open) {
        session.pause();
        sfx.pause();
      } else {
        sfx.resume();
        if (!paused && !breakActive && !exitAsk && !leaving && !document.hidden && state.phase !== 'finished') session.resume();
      }
    });
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      unsubAd();
    };
  }, [session, sprint, paused, breakActive, adOpen, exitAsk, leaving, state.phase]);

  useEffect(() => {
    sprint?.timer.setPaused('menu', paused || exitAsk || leaving || Boolean(result));
    if (paused || exitAsk || leaving || breakActive || adOpen || document.hidden || state.phase === 'finished') {
      session.pause();
      ysdk.gameplayStop();
    } else {
      session.resume();
      ysdk.gameplayStart();
    }
  }, [paused, exitAsk, leaving, result, breakActive, adOpen, session, sprint, state.phase]);

  useEffect(() => () => ysdk.gameplayStop(), []);

  // ------------------------------------------------------------ legal moves / interaction
  const turnAnalysis = useMemo(
    () => (state.phase === 'moving' ? analyzeTurn(state.board, state.remaining, state.headMoves, turnCtx(state)) : null),
    [state],
  );
  const legal = useMemo(() => turnAnalysis?.firstMoves ?? [], [turnAnalysis]);
  const humanTurn = session.isHumanTurn() && state.phase === 'moving' && !paused && !executingPlan && !leaving;
  const sources = useMemo(() => Array.from(new Set(legal.map((m) => m.from))), [legal]);
  const selectedOptions = useMemo(
    () => (selected === null || !turnAnalysis ? [] : moveOptionsForChecker(turnAnalysis, selected)),
    [selected, turnAnalysis],
  );
  const targets = useMemo(() => {
    const byTarget = new Map<string, TargetHint>();
    selectedOptions.forEach((option) => {
      const key = String(option.to);
      const hint = byTarget.get(key) ?? { to: option.to, labels: [] };
      const dice = option.moves.map((move) => move.die);
      const label = (option.kind === 'sum' ? dice.sort((a, b) => a - b) : dice).join('+');
      if (!hint.labels.includes(label)) hint.labels.push(label);
      byTarget.set(key, hint);
    });
    return Array.from(byTarget.values());
  }, [selectedOptions]);

  useEffect(() => {
    if (!humanTurn) setSelected(null);
  }, [humanTurn, state.turn]);

  const doMoves = useCallback(
    (moves: Move[]) => {
      setSelected(null);
      if (!moves.length || !session.humanMove(moves[0])) return;
      if (moves.length < 2) return;
      setExecutingPlan(true);
      let delay = 420;
      for (let i = 1; i < moves.length; i++) {
        const move = moves[i];
        const isLast = i === moves.length - 1;
        session.schedule(() => {
          session.humanMove(move);
          if (isLast) setExecutingPlan(false);
        }, delay);
        delay += 420;
      }
    },
    [session],
  );

  const onPointTap = useCallback(
    (abs: number) => {
      if (!humanTurn) return;
      sfx.unlock();
      if (selected !== null) {
        const option =
          selectedOptions.find((move) => move.to === abs && move.kind === 'die') ?? selectedOptions.find((move) => move.to === abs);
        if (option) return doMoves(option.moves);
        if (abs === selected) {
          setSelected(null);
          return;
        }
      }
      if (sources.includes(abs)) {
        sfx.checkerPick();
        setSelected(abs);
      } else {
        if (selected !== null) sfx.invalid();
        setSelected(null);
      }
    },
    [humanTurn, selected, selectedOptions, sources, doMoves],
  );

  const onTrayTap = useCallback(
    (color: Color) => {
      if (!humanTurn || color !== state.turn) return;
      if (selected !== null) {
        const option =
          selectedOptions.find((move) => move.to === 'off' && move.kind === 'die') ?? selectedOptions.find((move) => move.to === 'off');
        if (option) return doMoves(option.moves);
      }
    },
    [humanTurn, selected, selectedOptions, state.turn, doMoves],
  );

  const onBarTap = useCallback(() => {
    if (!humanTurn) return;
    sfx.unlock();
    if (selected === 'bar') {
      setSelected(null);
      return;
    }
    if (sources.includes('bar')) {
      sfx.checkerPick();
      setSelected('bar');
    } else if (selected !== null) {
      sfx.invalid();
      setSelected(null);
    }
  }, [humanTurn, selected, sources]);

  const canUndo = humanTurn && state.turnMoves.length > 0 && state.remaining.length > 0;
  const undo = useCallback(() => {
    if (canUndo) session.humanUndo();
  }, [canUndo, session]);

  // keyboard (layout-independent codes)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Backspace' || e.code === 'KeyZ') undo();
      else if (e.code === 'Escape') {
        if (exitAsk) setExitAsk(false);
        else if (state.phase !== 'finished' && !breakActive) setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, state.phase, exitAsk, breakActive]);

  // ------------------------------------------------------------ finish
  useEffect(() => {
    if (state.phase !== 'finished' || finishedRef.current || !state.winner) return;
    finishedRef.current = true;
    const winner = state.winner;
    const tech = oppLeftRef.current;
    const resigned = selfResignRef.current;
    const sprintResult = sprint?.getSnapshot().lastResult ?? sprint?.finishGame(winner, state.winType ?? 'oin');
    const kind = sprintResult?.kind ?? state.winType ?? 'oin';
    let coins = 0;
    if (config.mode === 'ai' || config.mode === 'online') {
      const humanWon = winner === config.humanColor;
      if (config.mode === 'ai') {
        const mult = config.difficulty === 'easy' ? 0.5 : config.difficulty === 'hard' ? 1.5 : 1;
        coins = humanWon ? Math.round((kind === 'cox' ? 300 : kind === 'mars' ? 200 : 100) * mult) : 15;
      } else {
        coins = resigned ? 0 : humanWon ? (tech ? 60 : kind === 'cox' ? 360 : kind === 'mars' ? 240 : 120) : 20;
      }
      progressStore.update((p) => ({
        ...p,
        coins: p.coins + coins,
        stats: {
          games: p.stats.games + 1,
          wins: p.stats.wins + (humanWon ? 1 : 0),
          losses: p.stats.losses + (humanWon ? 0 : 1),
          marsWins: p.stats.marsWins + (humanWon && (kind === 'mars' || kind === 'cox') ? 1 : 0),
        },
      }));
      if (!resigned) setTimeout(() => (humanWon ? sfx.win() : sfx.lose()), 350);
    } else {
      coins = 25;
      progressStore.update((p) => ({ ...p, coins: p.coins + coins, stats: { ...p.stats, games: p.stats.games + 1 } }));
      setTimeout(() => sfx.win(), 350);
    }
    progressStore.flush();
    ysdk.gameplayStop();
    if (resigned) return; // leaving to the menu – no result screen
    const tm = setTimeout(() => setResult({
      winner, kind, coins, doubled: false, tech,
      matchWinner: sprintResult?.matchWinner,
      points: sprintResult?.points,
    }), tech ? 300 : 1300);
    return () => clearTimeout(tm);
  }, [state.phase, state.winner, state.winType, config, sprint]);

  const afterGame = async (fn: () => void) => {
    setAdBusy(true);
    await ysdk.showInterstitial();
    setAdBusy(false);
    fn();
  };

  /** Exit button: abort the game (online = resign) and go to the main menu. */
  const leaveGame = async () => {
    if (leaving) return;
    setExitAsk(false);
    setLeaving(true);
    if (online && session.getState().phase !== 'finished') {
      selfResignRef.current = true;
      session.dispatch({ type: 'RESIGN', color: config.humanColor }); // replicated to the opponent
    }
    session.pause();
    progressStore.flush();
    ysdk.gameplayStop();
    await ysdk.showInterstitial(); // natural break; frequency-capped (never in the first 90 s)
    onExit();
  };

  const onExitClick = () => {
    sfx.click();
    if (state.phase === 'finished') void leaveGame();
    else setExitAsk(true);
  };

  const doubleReward = async () => {
    if (!result || result.doubled) return;
    setAdBusy(true);
    const ok = await ysdk.showRewarded();
    setAdBusy(false);
    if (ok) {
      addCoins(result.coins);
      sfx.coin();
      setResult({ ...result, doubled: true });
    }
  };

  // ------------------------------------------------------------ derived UI
  const nameOf = (c: Color) => {
    if (config.mode === 'ai') return c === config.humanColor ? t.you : t.computer;
    if (online) return c === config.humanColor ? t.you : match?.opponentName || t.net.opponent;
    return c === 'white' ? t.white : t.black;
  };
  const status = (() => {
    if (state.phase === 'finished') return '';
    if (state.phase === 'opening' || opening.visible) {
      if (config.mode === 'hotseat') return t.openingRoll;
      return `${t.openingRoll} · ${config.humanColor === 'white' ? t.youAreWhite : t.youAreBlack}`;
    }
    const kind = session.current().kind;
    const noMoves = state.phase === 'moving' && legal.length === 0 && state.turnMoves.length === 0;
    if (noMoves) return t.noMoves;
    if (kind === 'ai') return t.thinking;
    if (kind === 'remote') return t.opponentTurn;
    if (config.mode === 'hotseat') return state.turn === 'white' ? t.whiteTurn : t.blackTurn;
    return t.yourTurn;
  })();

  const dicePos = (color: Color) => toScreenPct(color === 'white' ? 975 : 385, 400, portrait);
  const showPair = !opening.visible && lastDice && (state.phase === 'moving' || state.phase === 'rolling');
  const sideView = config.mode === 'ai' || online;
  const piecesCount = variantConfig(config.variant).piecesCount;
  const connBanner =
    online && match && state.phase !== 'finished' && match.status !== 'lost' && (match.oppAway || match.status === 'lagging')
      ? match.oppAway
        ? t.net.oppAway
        : t.net.oppLagging
      : null;

  const PlayerCard = ({ color }: { color: Color }) => {
    const active = state.turn === color && state.phase !== 'finished' && state.phase !== 'opening';
    const cs = checkerSkin[color];
    return (
      <div
        className={cn(
          'flex items-center gap-2 rounded-xl px-2.5 py-1.5 border transition-colors min-w-0',
          active ? 'border-gold bg-gold/15 shadow-[0_0_14px_rgba(227,185,98,0.35)]' : 'border-white/10 bg-black/30',
        )}
      >
        <span
          className="inline-block w-6 h-6 rounded-full shrink-0 border"
          style={{ background: `radial-gradient(circle at 35% 30%, ${cs.glow}, ${cs.base} 40%, ${cs.dark})`, borderColor: cs.rim }}
        />
        <div className="leading-tight min-w-0">
          <div className="text-sm font-bold truncate">{nameOf(color)}</div>
          <div className="text-[11px] opacity-75 truncate">
            {pipCount(state.board, color, config.variant)} {t.pips} · ⌂ {state.board.off[color].length}/{piecesCount}
          </div>
        </div>
      </div>
    );
  };

  const pauseButton = (
    <button
      type="button"
      className="btn btn-ghost btn-sm !px-2.5 shrink-0"
      disabled={breakActive || state.phase === 'finished'}
      onClick={() => {
        sfx.click();
        setPaused(true);
      }}
      aria-label={t.pause}
      title={t.pause}
    >
      ❚❚
    </button>
  );

  return (
    <div className="h-full w-full flex flex-col safe bg-felt relative">
      {/* HUD */}
      <div className="flex items-center gap-2 px-2 pt-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm !px-2.5 shrink-0"
          onClick={onExitClick}
          aria-label={t.exitToMenu}
          title={t.exitToMenu}
        >
          <span aria-hidden>✕</span>
          {!portrait && <span className="hidden md:inline">{t.exit}</span>}
        </button>
        <PlayerCard color="white" />
        {portrait ? (
          <div className="flex-1" />
        ) : (
          <div className="flex-1 text-center text-xs sm:text-sm font-semibold text-gold/90 truncate px-1">{status}</div>
        )}
        <PlayerCard color="black" />
        {pauseButton}
      </div>
      {portrait && <div className="text-center text-sm font-semibold text-gold/90 truncate px-2 pt-1 min-h-[1.25rem]">{status}</div>}
      {sprint && <SprintHUD mode={sprint} />}

      {/* connection banner (online) */}
      {connBanner && (
        <div
          className="absolute left-1/2 -translate-x-1/2 z-30 pointer-events-none rounded-full bg-black/80 border border-gold/40 px-4 py-1.5 text-xs sm:text-sm text-gold pop-in flex items-center gap-2 whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 3.6rem)' }}
        >
          <span className="inline-block w-3 h-3 rounded-full border-2 border-gold/30 border-t-gold spin" />
          {connBanner}
        </div>
      )}

      {/* Board */}
      <div ref={containerRef} className="flex-1 min-h-0 min-w-0 flex items-center justify-center p-2">
        <div className="relative" style={{ width: boardPx.w, height: boardPx.h }}>
          <Board
            board={state.board}
            skin={boardSkin}
            checkers={checkerSkin}
            portrait={portrait}
            variant={config.variant}
            selected={selected}
            sources={humanTurn ? sources : []}
            targets={humanTurn ? targets : []}
            turn={state.turn}
            interactive={humanTurn}
            hiddenIds={hidden}
            anims={anims}
            onPointTap={onPointTap}
            onTrayTap={onTrayTap}
            onBarTap={onBarTap}
          />

          {/* opening dice */}
          {opening.visible &&
            (['white', 'black'] as Color[]).map((c) => {
              const v = opening[c];
              if (!v) return null;
              const pos = dicePos(c);
              return (
                <div key={c} className="absolute pointer-events-none" style={{ left: `${pos.left}%`, top: `${pos.top}%`, transform: 'translate(-50%,-50%)' }}>
                  <Die value={v} palette={c === 'white' ? diceSkin.a : diceSkin.b} rollId={c === 'white' ? opening.idW : opening.idB} size={dieSize} index={c === 'white' ? 0 : 1} />
                </div>
              );
            })}

          {/* dice */}
          {showPair && lastDice && (
            <div
              className="absolute pointer-events-none"
              style={{ left: `${dicePos(lastDice.color).left}%`, top: `${dicePos(lastDice.color).top}%`, transform: 'translate(-50%,-50%)' }}
            >
              <DicePair
                dice={lastDice.dice}
                remaining={state.phase === 'moving' && state.turn === lastDice.color ? state.remaining : []}
                skin={diceSkin}
                rollId={lastDice.rollId}
                size={dieSize}
              />
            </div>
          )}

          {/* dice are rolled automatically by the human controller */}

          {/* no moves toast */}
          {state.phase === 'moving' && legal.length === 0 && state.turnMoves.length === 0 && !paused && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="pop-in rounded-xl bg-black/70 border border-gold/40 px-5 py-2 text-lg font-bold text-gold">{t.noMoves}</div>
            </div>
          )}
        </div>
      </div>

      {/* controls */}
      <div className="flex items-center justify-center gap-2 px-2 pb-2">
        <Button variant="ghost" size="sm" onClick={undo} disabled={!canUndo}>
          ↶ {t.undo}
        </Button>
        {sprint && (
          <SprintBreakButton
            mode={sprint}
            disabled={paused || exitAsk || leaving || breakActive || state.phase === 'finished'}
            onBreak={() => {
              if (sprint.timer.requestBreak()) {
                session.pause();
                ysdk.gameplayStop();
              }
            }}
          />
        )}
        <Coins value={progress.coins} />
      </div>

      {/* pause / menu */}
      {paused && !exitAsk && !leaving && !result && (
        <Modal className="text-center">
          <h3 className="text-2xl font-bold title-gold mb-4">{online ? t.menu : t.paused}</h3>
          <div className="flex flex-col gap-2">
            <Button variant="gold" onClick={() => setPaused(false)}>
              ▶ {t.resume}
            </Button>
            <Button onClick={() => setExitAsk(true)}>🚪 {t.exitToMenu}</Button>
          </div>
        </Modal>
      )}

      {/* result */}
      {result && !leaving && (
        <Modal className="text-center">
          <div className="text-5xl mb-2">{sideView ? (result.winner === config.humanColor ? '🏆' : '🙁') : '🏆'}</div>
          <h3 className="text-2xl font-bold title-gold">
            {sprint && result.matchWinner
              ? sideView
                ? result.matchWinner === config.humanColor ? t.sprint.matchWin : t.sprint.matchLose
                : result.matchWinner === 'white' ? t.sprint.matchWinnerWhite : t.sprint.matchWinnerBlack
              : sideView
              ? result.winner === config.humanColor
                ? t.youWin
                : t.youLose
              : result.winner === 'white'
                ? t.whiteWins
                : t.blackWins}
          </h3>
          {result.kind === 'timeout' ? (
            <div className="mt-1 text-lg font-semibold text-red-300">{t.sprint.timeout}</div>
          ) : result.tech ? (
            <div className="mt-1 text-sm font-semibold text-gold">
              {t.net.techWin} · {t.net.oppLeft}
            </div>
          ) : result.kind === 'cox' ? (
            <div className="mt-1 text-lg font-extrabold text-gold pop-in">{t.sprint.cox} ×3</div>
          ) : result.kind === 'mars' ? (
            <div className="mt-1 text-lg font-extrabold text-red-300 pop-in">{t.mars}</div>
          ) : (
            <div className="text-sm opacity-70 mt-1">{sprint ? t.sprint.single : t.oin}</div>
          )}
          {sprint && (
            <div className="mt-3 text-sm text-gold">
              <span className="font-bold">+{result.points ?? 0} {t.sprint.points}</span>
              <div className="font-mono text-lg font-extrabold text-white mt-1 tabular-nums">
                {t.sprint.matchScore}: {sprint.getSnapshot().score.white} : {sprint.getSnapshot().score.black}
                <span className="text-xs text-gold/70 font-sans ml-1">{t.sprint.to} {sprint.config.matchTargetPoints}</span>
              </div>
            </div>
          )}
          <div className="mt-4 flex items-center justify-center gap-2 text-lg">
            <span className="opacity-80">{t.reward}:</span>
            <Coins value={result.doubled ? result.coins * 2 : result.coins} className="text-base" />
          </div>
          <div className="mt-4 flex flex-col gap-2">
            {!result.doubled && result.coins > 0 && (
              <Button variant="gold" onClick={doubleReward} disabled={adBusy}>
                ▶ {t.doubleReward}
              </Button>
            )}
            {online && match ? (
              match.status === 'lost' ? (
                !result.tech && <div className="text-sm text-red-300/90 py-1">{t.net.oppLeft}</div>
              ) : match.rematch.me ? (
                <div className="flex items-center justify-center gap-2 py-2 text-sm opacity-85">
                  <span className="inline-block w-4 h-4 rounded-full border-2 border-gold/30 border-t-gold spin" />
                  {t.net.waitingRematch}
                </div>
              ) : (
                <>
                  {match.rematch.opp && <div className="text-sm font-semibold text-gold pulse-soft">{t.net.oppWantsRematch}</div>}
                  <Button variant={match.rematch.opp ? 'gold' : 'default'} onClick={() => match.requestRematch()} disabled={adBusy}>
                    🔁 {match.rematch.opp ? t.net.acceptRematch : t.net.rematch}
                  </Button>
                </>
              )
            ) : (
              <Button onClick={() => afterGame(onRestart)} disabled={adBusy}>
                {sprint ? result.matchWinner ? t.sprint.rematch : t.sprint.nextGame : t.playAgain}
              </Button>
            )}
            <Button variant="ghost" onClick={() => afterGame(onExit)} disabled={adBusy}>
              {t.menu}
            </Button>
          </div>
        </Modal>
      )}

      {sprint && breakActive && <SprintBreakOverlay mode={sprint} />}

      {/* exit confirmation */}
      {exitAsk && !leaving && (
        <Modal className="text-center">
          <div className="text-4xl mb-2" aria-hidden>
            🚪
          </div>
          <h3 className="text-xl font-bold title-gold mb-2">{t.exitToMenu}</h3>
          <p className="text-sm opacity-80 mb-5">{online && state.phase !== 'finished' ? t.exitConfirmOnline : t.exitConfirm}</p>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setExitAsk(false)}>
              {t.cancel}
            </Button>
            <Button variant="gold" className="flex-1" onClick={leaveGame}>
              {t.exit}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
