import type { ReactNode } from 'react';
import { sfx } from '../audio/sounds';
import { cn } from '../utils/cn';

export function Button({
  children,
  onClick,
  variant = 'default',
  className,
  disabled,
  size,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'gold' | 'ghost';
  className?: string;
  disabled?: boolean;
  size?: 'sm';
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={cn('btn', variant === 'gold' && 'btn-gold', variant === 'ghost' && 'btn-ghost', size === 'sm' && 'btn-sm', className)}
      onPointerDown={() => sfx.unlock()}
      onClick={() => {
        sfx.click();
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

export function Modal({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 fade-in safe p-3">
      <div className={cn('panel pop-in p-5 w-full max-w-sm max-h-full scroll-y', className)}>{children}</div>
    </div>
  );
}

export function CoinIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <radialGradient id="coinG" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff3b0" />
          <stop offset="0.5" stopColor="#f0c04a" />
          <stop offset="1" stopColor="#a8731a" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="11" fill="url(#coinG)" stroke="#7a5212" strokeWidth="1" />
      <circle cx="12" cy="12" r="7.5" fill="none" stroke="#8a5f14" strokeWidth="1" opacity="0.7" />
      <text x="12" y="16" textAnchor="middle" fontSize="10" fontWeight="800" fill="#7a5212">
        ₽
      </text>
    </svg>
  );
}

export function Coins({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('inline-flex items-center gap-1.5 rounded-full bg-black/45 border border-gold/40 px-3 py-1 text-sm font-bold text-gold', className)}>
      <CoinIcon />
      <span>{value.toLocaleString()}</span>
    </div>
  );
}

export function TopBar({ title, onBack, right, backLabel }: { title: string; onBack: () => void; right?: ReactNode; backLabel: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <span aria-hidden>←</span> {backLabel}
      </Button>
      <h2 className="text-lg sm:text-xl font-bold title-gold truncate">{title}</h2>
      <div className="min-w-[80px] flex justify-end">{right}</div>
    </div>
  );
}
