/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Thin wrapper around Yandex Games SDK (v2).
 * - loads /sdk.js (fallback to absolute CDN url, then mock for local dev)
 * - init, LoadingAPI.ready(), GameplayAPI start/stop
 * - interstitial / rewarded with pause callbacks
 * - player data (cloud save) with localStorage fallback
 * - payments (in-app purchases through Yandex billing only)
 * - language auto-detection
 */

export type Lang = 'ru' | 'en';

export interface AdCallbacks {
  onOpen?: () => void;
  onClose?: (wasShown: boolean) => void;
  onError?: (e: unknown) => void;
}

export interface Product {
  id: string;
  title: string;
  description: string;
  price: string;
  priceValue: string;
  priceCurrencyCode: string;
  imageURI?: string;
}

interface YSDK {
  environment: { i18n: { lang: string; tld: string }; app: { id: string }; payload?: string };
  deviceInfo: { type: string; isMobile(): boolean; isDesktop(): boolean; isTablet(): boolean; isTV(): boolean };
  features: {
    LoadingAPI?: { ready(): void };
    GameplayAPI?: { start(): void; stop(): void };
  };
  adv: {
    showFullscreenAdv(o: { callbacks: { onOpen?: () => void; onClose?: (s: boolean) => void; onError?: (e: unknown) => void; onOffline?: () => void } }): void;
    showRewardedVideo(o: { callbacks: { onOpen?: () => void; onRewarded?: () => void; onClose?: () => void; onError?: (e: unknown) => void } }): void;
  };
  getPlayer(o?: { scopes?: boolean }): Promise<any>;
  getPayments(o?: { signed?: boolean }): Promise<any>;
  getStorage(): Promise<Storage>;
  on?(ev: string, cb: (...a: any[]) => void): void;
  off?(ev: string, cb: (...a: any[]) => void): void;
}

declare global {
  interface Window {
    YaGames?: { init(o?: any): Promise<YSDK> };
  }
}

const MIN_AD_INTERVAL = 90_000; // 1.5 minutes between interstitials
const FIRST_AD_DELAY = 90_000; // never show an interstitial earlier than this after launch

class YandexSDK {
  ysdk: YSDK | null = null;
  player: any = null;
  payments: any = null;
  ready = false;
  isMock = true;
  lang: Lang = 'ru';
  isMobile = false;
  private startedAt = Date.now();
  private lastAdAt = 0;
  private gameplayActive = false;
  private adListeners = new Set<(open: boolean) => void>();

  /** Game id on Yandex Games (used to build invite links). */
  get appId(): string {
    return this.ysdk?.environment?.app?.id ?? '';
  }
  /** Yandex domain zone: ru, com, com.tr … */
  get tld(): string {
    return this.ysdk?.environment?.i18n?.tld ?? 'ru';
  }
  /** `payload` from https://yandex.ru/games/app/<id>?payload=… (room invites). */
  get payload(): string {
    return this.ysdk?.environment?.payload ?? '';
  }
  /** Public player name if the player is authorized, otherwise ''. */
  playerName(): string {
    try {
      const n = this.player?.getName?.();
      return typeof n === 'string' ? n.trim() : '';
    } catch {
      return '';
    }
  }

  /** Subscribe to ad open/close (used to pause audio and game logic). */
  onAdState(cb: (open: boolean) => void) {
    this.adListeners.add(cb);
    return () => this.adListeners.delete(cb);
  }
  private emitAd(open: boolean) {
    this.adListeners.forEach((l) => l(open));
  }

  private loadScript(src: string, timeout = 6000): Promise<void> {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      const t = setTimeout(() => reject(new Error('timeout')), timeout);
      s.onload = () => {
        clearTimeout(t);
        resolve();
      };
      s.onerror = () => {
        clearTimeout(t);
        s.remove();
        reject(new Error('load error'));
      };
      document.head.appendChild(s);
    });
  }

  async init(): Promise<void> {
    try {
      if (!window.YaGames) {
        try {
          await this.loadScript('/sdk.js');
        } catch {
          await this.loadScript('https://sdk.games.s3.yandex.net/sdk.js');
        }
      }
      if (!window.YaGames) throw new Error('YaGames missing');
      this.ysdk = await window.YaGames.init();
      this.isMock = false;
      const l = (this.ysdk.environment?.i18n?.lang || 'ru').toLowerCase();
      this.lang = l.startsWith('ru') || l === 'be' || l === 'kk' || l === 'uk' || l === 'uz' ? 'ru' : 'en';
      try {
        this.isMobile = this.ysdk.deviceInfo?.isMobile() || this.ysdk.deviceInfo?.isTablet();
      } catch {
        this.isMobile = false;
      }
      try {
        this.player = await this.ysdk.getPlayer({ scopes: false });
      } catch {
        this.player = null;
      }
      try {
        this.payments = await this.ysdk.getPayments({ signed: false });
      } catch {
        this.payments = null;
      }
    } catch (e) {
      console.info('[YSDK] running in mock mode:', (e as Error).message);
      this.isMock = true;
      const nav = (navigator.language || 'ru').toLowerCase();
      this.lang = nav.startsWith('ru') ? 'ru' : 'en';
      this.isMobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent);
    }
    this.ready = true;
    if (this.gameReadyRequested) this.gameReady();
  }

  private gameReadyRequested = false;
  private gameReadySent = false;

  /** Call once all assets are loaded and the first interactive screen is shown. */
  gameReady() {
    this.gameReadyRequested = true;
    if (this.gameReadySent || !this.ysdk) return;
    try {
      this.ysdk.features?.LoadingAPI?.ready();
      this.gameReadySent = true;
    } catch {
      /* noop */
    }
  }
  gameplayStart() {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      this.ysdk?.features?.GameplayAPI?.start();
    } catch {
      /* noop */
    }
  }
  gameplayStop() {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.ysdk?.features?.GameplayAPI?.stop();
    } catch {
      /* noop */
    }
  }

  canShowInterstitial() {
    const now = Date.now();
    return now - this.startedAt > FIRST_AD_DELAY && now - this.lastAdAt > MIN_AD_INTERVAL;
  }

  /** Shows an interstitial if allowed by frequency rules. Resolves when closed. */
  showInterstitial(cb: AdCallbacks = {}): Promise<boolean> {
    if (!this.canShowInterstitial()) return Promise.resolve(false);
    this.lastAdAt = Date.now();
    if (!this.ysdk) {
      // mock: simulate pause for a moment so the flow can be tested locally
      cb.onOpen?.();
      this.emitAd(true);
      return new Promise((r) =>
        setTimeout(() => {
          this.emitAd(false);
          cb.onClose?.(true);
          r(true);
        }, 600),
      );
    }
    return new Promise((resolve) => {
      this.gameplayStop();
      this.ysdk!.adv.showFullscreenAdv({
        callbacks: {
          onOpen: () => {
            this.emitAd(true);
            cb.onOpen?.();
          },
          onClose: (wasShown) => {
            this.emitAd(false);
            cb.onClose?.(wasShown);
            resolve(wasShown);
          },
          onError: (e) => {
            this.emitAd(false);
            cb.onError?.(e);
            resolve(false);
          },
          onOffline: () => {
            this.emitAd(false);
            resolve(false);
          },
        },
      });
    });
  }

  /** Rewarded video. Resolves `true` ONLY if onRewarded fired. */
  showRewarded(cb: AdCallbacks = {}): Promise<boolean> {
    if (!this.ysdk) {
      cb.onOpen?.();
      this.emitAd(true);
      return new Promise((r) =>
        setTimeout(() => {
          this.emitAd(false);
          cb.onClose?.(true);
          r(true);
        }, 800),
      );
    }
    return new Promise((resolve) => {
      let rewarded = false;
      this.gameplayStop();
      this.ysdk!.adv.showRewardedVideo({
        callbacks: {
          onOpen: () => {
            this.emitAd(true);
            cb.onOpen?.();
          },
          onRewarded: () => {
            rewarded = true;
          },
          onClose: () => {
            this.emitAd(false);
            cb.onClose?.(rewarded);
            resolve(rewarded);
          },
          onError: (e) => {
            this.emitAd(false);
            cb.onError?.(e);
            resolve(false);
          },
        },
      });
    });
  }

  // ------------------------------------------------------------ player data
  async loadData<T>(key: string): Promise<T | null> {
    if (this.player) {
      try {
        const d = await this.player.getData([key]);
        if (d && d[key]) return d[key] as T;
      } catch {
        /* fall through */
      }
    }
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async saveData<T>(key: string, value: T): Promise<void> {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* noop */
    }
    if (this.player) {
      try {
        await this.player.setData({ [key]: value }, false);
      } catch {
        /* noop */
      }
    }
  }

  // ------------------------------------------------------------ payments
  async getCatalog(): Promise<Product[]> {
    if (!this.payments) return [];
    try {
      return (await this.payments.getCatalog()) as Product[];
    } catch {
      return [];
    }
  }
  /** Purchase through Yandex billing. Returns true after consuming the purchase. */
  async purchase(id: string): Promise<boolean> {
    if (!this.payments) return false;
    try {
      const p = await this.payments.purchase({ id });
      if (p?.purchaseToken) await this.payments.consumePurchase(p.purchaseToken);
      return true;
    } catch {
      return false;
    }
  }
}

export const ysdk = new YandexSDK();
