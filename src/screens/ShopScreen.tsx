import { useEffect, useState } from 'react';
import { useT } from '../app/context';
import { sfx } from '../audio/sounds';
import { BoardPreview, CheckerPreview, DicePreview } from '../components/Previews';
import { Button, CoinIcon, Coins, TopBar } from '../components/ui';
import { BOARDS, CHECKERS, checkersById, DICE } from '../game/skins';
import { ysdk, type Product } from '../sdk/yandex';
import { addCoins, progressStore, useProgress } from '../store/progress';
import { cn } from '../utils/cn';

type Tab = 'boards' | 'checkers' | 'dice' | 'coins';
const REWARD_COINS = 150;

/** Product ids must match the ones configured in the Yandex Games developer console */
const COIN_PACKS: { id: string; coins: number }[] = [
  { id: 'coins_500', coins: 500 },
  { id: 'coins_1500', coins: 1500 },
  { id: 'coins_5000', coins: 5000 },
];

export default function ShopScreen({ onBack }: { onBack: () => void }) {
  const t = useT();
  const p = useProgress();
  const [tab, setTab] = useState<Tab>('boards');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);

  useEffect(() => {
    ysdk.getCatalog().then(setCatalog);
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1500);
  };

  const buyOrSelect = (kind: 'boards' | 'checkers' | 'dice', id: string, price: number) => {
    const ownedKey = kind === 'boards' ? 'ownedBoards' : kind === 'checkers' ? 'ownedCheckers' : 'ownedDice';
    const selKey = kind === 'boards' ? 'board' : kind === 'checkers' ? 'checkers' : 'dice';
    const owned = p[ownedKey].includes(id);
    if (owned) {
      progressStore.update((x) => ({ ...x, [selKey]: id }));
      return;
    }
    if (p.coins < price) {
      sfx.invalid();
      flash(t.notEnough);
      return;
    }
    sfx.coin();
    progressStore.update((x) => ({ ...x, coins: x.coins - price, [ownedKey]: [...x[ownedKey], id], [selKey]: id }));
  };

  const watchAd = async () => {
    setBusy(true);
    const ok = await ysdk.showRewarded();
    setBusy(false);
    if (ok) {
      addCoins(REWARD_COINS);
      sfx.coin();
      flash(`+${REWARD_COINS}`);
    }
  };

  const buyPack = async (id: string, coins: number) => {
    setBusy(true);
    const ok = await ysdk.purchase(id);
    setBusy(false);
    if (ok) {
      addCoins(coins);
      sfx.coin();
      flash(`+${coins}`);
    }
  };

  return (
    <div className="h-full w-full bg-felt relative safe flex flex-col">
      <TopBar title={t.shop} onBack={onBack} backLabel={t.back} right={<Coins value={p.coins} />} />
      <div className="flex justify-center gap-2 px-3 pb-2 flex-wrap">
        {(['boards', 'checkers', 'dice', 'coins'] as Tab[]).map((k) => (
          <button key={k} type="button" className={cn('btn btn-sm', tab === k && 'btn-gold')} onClick={() => { sfx.click(); setTab(k); }}>
            {k === 'boards' ? t.boards : k === 'checkers' ? t.checkers : k === 'dice' ? t.dice : t.freeCoins}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 scroll-y px-3 pb-4">
        {tab === 'boards' && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-4xl mx-auto">
            {BOARDS.map((b) => {
              const owned = p.ownedBoards.includes(b.id);
              const sel = p.board === b.id;
              return (
                <div key={b.id} className={cn('panel p-2 flex flex-col gap-2', sel && 'ring-2 ring-gold')}>
                  <BoardPreview skin={b} checkers={checkersById(p.checkers)} className="w-full h-auto rounded-lg" />
                  <div className="text-sm font-bold text-center truncate">{t.skins.boards[b.id as keyof typeof t.skins.boards]}</div>
                  <Button size="sm" variant={sel ? 'ghost' : owned ? 'default' : 'gold'} disabled={sel} onClick={() => buyOrSelect('boards', b.id, b.price)}>
                    {sel ? `✓ ${t.selected}` : owned ? t.select : (<><CoinIcon size={14} /> {b.price}</>)}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        {tab === 'checkers' && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-4xl mx-auto">
            {CHECKERS.map((c) => {
              const owned = p.ownedCheckers.includes(c.id);
              const sel = p.checkers === c.id;
              return (
                <div key={c.id} className={cn('panel p-2 flex flex-col gap-2', sel && 'ring-2 ring-gold')}>
                  <CheckerPreview skin={c} className="w-full h-auto rounded-lg" />
                  <div className="text-sm font-bold text-center truncate">{t.skins.checkers[c.id as keyof typeof t.skins.checkers]}</div>
                  <Button size="sm" variant={sel ? 'ghost' : owned ? 'default' : 'gold'} disabled={sel} onClick={() => buyOrSelect('checkers', c.id, c.price)}>
                    {sel ? `✓ ${t.selected}` : owned ? t.select : (<><CoinIcon size={14} /> {c.price}</>)}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        {tab === 'dice' && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-4xl mx-auto">
            {DICE.map((d) => {
              const owned = p.ownedDice.includes(d.id);
              const sel = p.dice === d.id;
              return (
                <div key={d.id} className={cn('panel p-2 flex flex-col gap-2', sel && 'ring-2 ring-gold')}>
                  <DicePreview skin={d} className="w-full rounded-lg bg-black/25" />
                  <div className="text-sm font-bold text-center truncate">{t.skins.dice[d.id as keyof typeof t.skins.dice]}</div>
                  <Button size="sm" variant={sel ? 'ghost' : owned ? 'default' : 'gold'} disabled={sel} onClick={() => buyOrSelect('dice', d.id, d.price)}>
                    {sel ? `✓ ${t.selected}` : owned ? t.select : (<><CoinIcon size={14} /> {d.price}</>)}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        {tab === 'coins' && (
          <div className="max-w-md mx-auto flex flex-col gap-3">
            <div className="panel p-4 text-center">
              <div className="text-3xl mb-1">🎬</div>
              <div className="font-bold mb-3">{t.freeCoins}</div>
              <Button variant="gold" onClick={watchAd} disabled={busy}>
                ▶ {t.getCoins.replace('{n}', String(REWARD_COINS))}
              </Button>
            </div>
            <div className="panel p-4">
              <div className="font-bold mb-3 text-center">{t.coinPacks}</div>
              <div className="grid grid-cols-3 gap-2">
                {COIN_PACKS.map((pack) => {
                  const prod = catalog.find((c) => c.id === pack.id);
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={!prod || busy}
                      onClick={() => buyPack(pack.id, pack.coins)}
                      className="btn flex-col !gap-1 py-3"
                    >
                      <CoinIcon size={26} />
                      <span className="font-extrabold">{pack.coins}</span>
                      <span className="text-xs opacity-80">{prod ? `${prod.price}` : '—'}</span>
                    </button>
                  );
                })}
              </div>
              {catalog.length === 0 && <p className="text-xs opacity-60 text-center mt-3">{t.purchaseUnavailable}</p>}
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="absolute left-1/2 top-16 -translate-x-1/2 pop-in rounded-xl bg-black/80 border border-gold/50 px-4 py-2 font-bold text-gold z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
