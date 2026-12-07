import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '../app/context';
import { sfx } from '../audio/sounds';
import QRCode from '../components/QRCode';
import { Button, TopBar } from '../components/ui';
import type { OnlineMatch } from '../net/match';
import { buildInviteLink, canNativeShare, copyText, getOnlineProvider, shareInvite } from '../net/online';
import { isValidCode, normalizeCode, OnlineError, type OnlineErrorCode } from '../net/protocol';
import type { Variant } from '../game/types';
import { ysdk } from '../sdk/yandex';
import { useProgress } from '../store/progress';
import { cn } from '../utils/cn';

type View =
  | { k: 'home' }
  | { k: 'quick'; phase: 'connecting' | 'waiting'; since: number }
  | { k: 'host'; code: string | null }
  | { k: 'join'; code: string }
  | { k: 'error'; code: OnlineErrorCode; again: () => void };

interface Props {
  onBack: () => void;
  onMatch: (m: OnlineMatch) => void;
  /** room code from an invite link / QR (auto-join) */
  initialCode?: string | null;
}

/** Physical key → Latin symbol, independent of the active keyboard layout. */
const KEY_RE = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/;

function Spinner({ big }: { big?: boolean }) {
  return <span className={cn('inline-block rounded-full border-gold/25 border-t-gold spin', big ? 'w-12 h-12 border-4' : 'w-4 h-4 border-2')} />;
}

function OptionCard({ icon, title, desc, onClick, accent }: { icon: string; title: string; desc: string; onClick: () => void; accent?: boolean }) {
  return (
    <button
      type="button"
      onPointerDown={() => sfx.unlock()}
      onClick={() => {
        sfx.click();
        onClick();
      }}
      className={cn(
        'panel p-4 flex items-center gap-4 text-left w-full cursor-pointer transition-transform active:scale-[0.98] hover:border-gold/70',
        accent && 'ring-1 ring-gold/60',
      )}
    >
      <span className="text-4xl shrink-0" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-bold text-lg leading-tight">{title}</span>
        <span className="block text-xs opacity-70 mt-0.5">{desc}</span>
      </span>
      <span className="ml-auto text-gold text-2xl" aria-hidden>
        ›
      </span>
    </button>
  );
}

export default function OnlineScreen({ onBack, onMatch, initialCode }: Props) {
  const t = useT();
  const progress = useProgress();
  const [view, setView] = useState<View>({ k: 'home' });
  const [code, setCode] = useState(initialCode ?? '');
  const [variant, setVariant] = useState<Variant>('long');
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const abortRef = useRef<AbortController | null>(null);
  const lastRoomCode = useRef<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const name = useMemo(() => ysdk.playerName() || `${t.net.guest} ${progress.playerTag}`, [t, progress.playerTag]);
  const via = getOnlineProvider().via;

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (view.k !== 'quick') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [view.k]);

  const flash = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  };

  /** Runs one matchmaking operation; only the latest one may win. */
  const run = async (op: (signal: AbortSignal) => Promise<OnlineMatch>, again: () => void) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const match = await op(ac.signal);
      if (ac.signal.aborted) {
        match.leave();
        return;
      }
      abortRef.current = null;
      sfx.coin();
      onMatch(match);
    } catch (e) {
      if (ac.signal.aborted) return;
      const errCode: OnlineErrorCode = e instanceof OnlineError ? e.code : 'network';
      if (errCode === 'aborted') return;
      sfx.invalid();
      setView({ k: 'error', code: errCode, again });
    }
  };

  const startQuick = () => {
    setView({ k: 'quick', phase: 'connecting', since: Date.now() });
    setNow(Date.now());
    void run(
      (signal) =>
        getOnlineProvider().quickMatch({
          name,
          signal,
          variant,
          onStatus: (phase) => setView((v) => (v.k === 'quick' ? { ...v, phase } : v)),
        }),
      startQuick,
    );
  };

  const startHost = () => {
    setView({ k: 'host', code: null });
    void run(
      (signal) =>
        getOnlineProvider().createRoom({
          name,
          signal,
          variant,
          code: lastRoomCode.current ?? undefined,
          onRoom: (c) => {
            lastRoomCode.current = c;
            setView({ k: 'host', code: c });
          },
        }),
      startHost,
    );
  };

  const startJoin = (c: string) => {
    if (!isValidCode(c)) {
      sfx.invalid();
      return;
    }
    setView({ k: 'join', code: c });
    void run((signal) => getOnlineProvider().joinRoom({ name, code: c, signal, variant }), () => startJoin(c));
  };

  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    lastRoomCode.current = null;
    setView({ k: 'home' });
  };

  // invite link / QR → join immediately
  useEffect(() => {
    if (initialCode && isValidCode(initialCode)) startJoin(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onCodeKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // keep paste & shortcuts
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      startJoin(code);
      return;
    }
    if (e.code === 'Backspace') {
      e.preventDefault();
      setCode((c) => c.slice(0, -1));
      return;
    }
    const m = KEY_RE.exec(e.code);
    if (m) {
      e.preventDefault();
      const ch = m[1] ?? m[2] ?? m[3];
      setCode((c) => (c.length >= 3 ? c : c + ch));
    }
  };

  const errorText = (c: OnlineErrorCode) => {
    switch (c) {
      case 'not-found':
        return t.net.errNotFound;
      case 'full':
        return t.net.errFull;
      case 'timeout':
        return t.net.errTimeout;
      case 'version':
        return t.net.errVersion;
      case 'unsupported':
        return t.net.errUnsupported;
      case 'expired':
        return t.net.errExpired;
      default:
        return t.net.errNetwork;
    }
  };

  const hostLink = view.k === 'host' && view.code ? buildInviteLink(view.code) : '';
  const copyLink = async () => flash((await copyText(hostLink)) ? t.net.copied : t.net.copyFailed);
  const copyCode = async () => {
    if (view.k !== 'host' || !view.code) return;
    const text = `${t.net.inviteText.replace('{code}', view.code)}\n${hostLink}`;
    flash((await copyText(text)) ? t.net.copied : t.net.copyFailed);
  };
  const share = async () => {
    if (view.k !== 'host' || !view.code) return;
    const res = await shareInvite(hostLink, t.net.inviteTitle, t.net.inviteText.replace('{code}', view.code));
    if (res === 'copied') flash(t.net.copied);
    else if (res === 'failed') flash(t.net.copyFailed);
  };

  const elapsed = view.k === 'quick' ? Math.max(0, Math.floor((now - view.since) / 1000)) : 0;
  const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

  return (
    <div className="h-full w-full bg-felt relative safe flex flex-col">
      <TopBar
        title={t.net.title}
        backLabel={t.back}
        onBack={() => {
          cancel();
          onBack();
        }}
      />

      <div className="flex-1 min-h-0 scroll-y px-4 pb-4">
        <div className="min-h-full flex flex-col items-center justify-center py-2">
          {view.k === 'home' && (
            <div className="w-full max-w-md flex flex-col gap-3 fade-in">
              <OptionCard icon="🎲" title={t.net.quickMatch} desc={t.net.quickMatchDesc} onClick={startQuick} accent />
              <OptionCard icon="➕" title={t.net.createRoom} desc={t.net.createRoomDesc} onClick={startHost} />
              <div className="panel p-4">
                <div className="flex items-center gap-4 mb-3">
                  <span className="text-4xl" aria-hidden>
                    🔑
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-lg leading-tight">{t.net.joinRoom}</div>
                    <div className="text-xs opacity-70 mt-0.5">{t.net.joinRoomDesc}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    value={code}
                    onChange={(e) => setCode(normalizeCode(e.target.value))}
                    onKeyDown={onCodeKeyDown}
                    maxLength={3}
                    placeholder="A7K"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    aria-label={t.net.roomCode}
                    className="code-input flex-1 min-w-0"
                  />
                  <Button variant="gold" onClick={() => startJoin(code)} disabled={!isValidCode(code)}>
                    {t.net.join}
                  </Button>
                </div>
              </div>
              <div className="panel p-4 w-full">
                <div className="font-bold text-lg leading-tight mb-3">{t.net.selectVariant}</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { sfx.click(); setVariant('long'); }}
                    className={cn('flex-1 py-2 rounded-lg border transition-colors text-sm font-medium', variant === 'long' ? 'bg-gold/20 border-gold/50 text-gold' : 'bg-white/5 border-white/10 text-white/80')}
                  >
                    {t.net.variantLong}
                  </button>
                  <button
                    type="button"
                    onClick={() => { sfx.click(); setVariant('short'); }}
                    className={cn('flex-1 py-2 rounded-lg border transition-colors text-sm font-medium', variant === 'short' ? 'bg-gold/20 border-gold/50 text-gold' : 'bg-white/5 border-white/10 text-white/80')}
                  >
                    {t.net.variantShort}
                  </button>
                  <button
                    type="button"
                    onClick={() => { sfx.click(); setVariant('sprint'); }}
                    className={cn('flex-1 py-2 rounded-lg border transition-colors text-sm font-medium', variant === 'sprint' ? 'bg-gold/20 border-gold/50 text-gold' : 'bg-white/5 border-white/10 text-white/80')}
                  >
                    {t.net.variantSprint}
                  </button>
                </div>
                <p className="text-[11px] opacity-45 text-center">{via === 'server' ? t.net.viaServer : t.net.viaP2P}</p>
              </div>
            </div>
          )}

          {view.k === 'quick' && (
            <div className="panel p-6 w-full max-w-sm text-center pop-in">
              <div className="radar mx-auto">
                <span />
                <span />
                <span />
                <div className="radar-core">🎲</div>
              </div>
              <h3 className="text-xl font-bold title-gold mt-5">{t.net.searching}</h3>
              <p className="text-sm opacity-75 mt-1 flex items-center justify-center gap-2">
                {view.phase === 'connecting' && <Spinner />}
                {view.phase === 'waiting' ? t.net.inQueue : t.net.connecting}
              </p>
              <div className="text-3xl font-mono font-bold text-gold mt-3 tabular-nums">{mmss}</div>
              <Button className="mt-5 w-full" onClick={cancel}>
                {t.cancel}
              </Button>
            </div>
          )}

          {view.k === 'host' && (
            <div className="w-full max-w-3xl flex flex-col items-center gap-3 pop-in">
              <div className="w-full flex flex-col landscape:flex-row items-center landscape:items-stretch justify-center gap-3">
                <div className="panel p-5 w-full max-w-sm text-center flex flex-col justify-center">
                  <div className="text-xs uppercase tracking-[0.25em] opacity-70">{t.net.roomCode}</div>
                  <div className="room-code my-2">{view.code ?? '···'}</div>
                  <div className="flex items-center justify-center gap-2 text-sm text-gold/90">
                    <Spinner /> {view.code ? t.net.waitingFriend : t.net.creating}
                  </div>
                  {view.code && (
                    <Button size="sm" className="mt-3 mx-auto" onClick={copyCode}>
                      📋 {t.net.copyCode}
                    </Button>
                  )}
                  <p className="text-xs opacity-65 mt-3 leading-relaxed">{t.net.inviteHint}</p>
                </div>
                {view.code && (
                  <div className="panel p-4 w-full max-w-sm flex flex-col items-center gap-3">
                    <div className="bg-white rounded-xl p-2 shadow-lg">
                      <QRCode value={hostLink} label={hostLink} className="block w-40 h-40 sm:w-48 sm:h-48" />
                    </div>
                    <div className="flex w-full gap-2">
                      <input readOnly value={hostLink} onFocus={(e) => e.currentTarget.select()} className="link-input flex-1 min-w-0" aria-label="link" />
                      <Button size="sm" onClick={copyLink}>
                        📋 {t.net.copyLink}
                      </Button>
                    </div>
                    {canNativeShare() && (
                      <Button size="sm" variant="gold" className="w-full" onClick={share}>
                        📤 {t.net.share}
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <Button variant="ghost" onClick={cancel}>
                {t.cancel}
              </Button>
            </div>
          )}

          {view.k === 'join' && (
            <div className="panel p-6 w-full max-w-sm text-center pop-in">
              <Spinner big />
              <h3 className="text-lg font-bold title-gold mt-4">{t.net.connectingRoom.replace('{code}', view.code)}</h3>
              <Button className="mt-5 w-full" onClick={cancel}>
                {t.cancel}
              </Button>
            </div>
          )}

          {view.k === 'error' && (
            <div className="panel p-6 w-full max-w-sm text-center pop-in">
              <div className="text-5xl mb-2" aria-hidden>
                ⚠️
              </div>
              <p className="font-semibold leading-snug">{errorText(view.code)}</p>
              <div className="mt-5 flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={cancel}>
                  {t.back}
                </Button>
                <Button variant="gold" className="flex-1" onClick={view.again}>
                  {t.net.retry}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div className="absolute left-1/2 top-16 -translate-x-1/2 pop-in rounded-xl bg-black/80 border border-gold/50 px-4 py-2 font-bold text-gold z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
