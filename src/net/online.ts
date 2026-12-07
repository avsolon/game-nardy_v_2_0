import { ysdk } from '../sdk/yandex';
import type { OnlineProvider } from './match';
import { createPeerProvider } from './peerProvider';
import { isValidCode, normalizeCode } from './protocol';
import { createWsProvider } from './wsProvider';

const WS_URL = import.meta.env.VITE_ONLINE_WS_URL || '';

let provider: OnlineProvider | null = null;

/** Dedicated server when configured at build time, otherwise serverless P2P. */
export function getOnlineProvider(): OnlineProvider {
  if (!provider) provider = WS_URL ? createWsProvider(WS_URL) : createPeerProvider();
  return provider;
}

/**
 * Invite link that opens the game straight into the room – works for players
 * who have never launched the game. On Yandex Games the code travels in the
 * official `payload` parameter (read via ysdk.environment.payload).
 */
export function buildInviteLink(code: string): string {
  if (!ysdk.isMock && ysdk.appId) {
    return `https://yandex.${ysdk.tld || 'ru'}/games/app/${ysdk.appId}?payload=${code}`;
  }
  try {
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    url.searchParams.set('room', code);
    return url.toString();
  } catch {
    return `?room=${code}`;
  }
}

/** Room code from the launch URL (?room=, #room=) or the Yandex payload. */
export function readInviteCode(): string | null {
  const candidates: (string | null | undefined)[] = [ysdk.payload];
  try {
    const q = new URLSearchParams(window.location.search);
    candidates.push(q.get('room'), q.get('payload'));
    candidates.push(new URLSearchParams(window.location.hash.replace(/^#/, '')).get('room'));
  } catch {
    /* noop */
  }
  for (const raw of candidates) {
    if (!raw) continue;
    const cleaned = raw.trim().replace(/^room[-_:]?/i, '');
    if (cleaned.length !== 3) continue;
    const code = normalizeCode(cleaned);
    if (isValidCode(code)) return code;
  }
  return null;
}

/** Remove ?room= so a page refresh does not re-join the same room. */
export function clearInviteFromUrl() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('room') && !url.hash.includes('room=')) return;
    url.searchParams.delete('room');
    url.hash = '';
    window.history.replaceState(null, '', url.toString());
  } catch {
    /* noop */
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall back below (clipboard may be blocked inside iframes) */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export async function shareInvite(url: string, title: string, text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (canNativeShare()) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}
