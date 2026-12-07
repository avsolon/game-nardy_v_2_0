import type { BoardSkin, CheckerSkin, DiceSkin } from '../game/skins';
import type { Variant } from '../game/types';
import { variantConfig } from '../game/variantConfig';
import { CheckerDefs, CheckerShape } from './Board';
import { Die } from './Dice';

export function BoardPreview({
  skin,
  checkers,
  variant = 'long',
  className,
}: {
  skin: BoardSkin;
  checkers?: CheckerSkin;
  variant?: Variant;
  className?: string;
}) {
  const W = 240;
  const H = 150;
  const m = 10;
  const pw = (W - 2 * m - 14) / 12;
  const ph = 52;
  const uid = `pv-${skin.id}-${variant}`;

  const pointX = (abs: number) => {
    const top = abs >= 12;
    const s = top ? abs - 12 : 11 - abs;
    return m + s * pw + (s >= 6 ? 14 : 0) + pw / 2;
  };
  const stack = (abs: number, color: 'white' | 'black', count: number) => {
    if (!checkers) return null;
    const top = abs >= 12;
    const x = pointX(abs);
    return Array.from({ length: Math.min(count, 6) }, (_, i) => (
      <g key={`${color}-${abs}-${i}`} transform={`translate(${x}, ${top ? m + 8 + i * 13 : H - m - 8 - i * 13}) scale(0.18)`}>
        <CheckerShape color={color} skin={checkers} />
      </g>
    ));
  };
  const setup = (['white', 'black'] as const).flatMap((color) =>
    variantConfig(variant).initialPlacement[color].map(([point, count]) => [point - 1, color, count] as const),
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className}>
      <defs>
        <linearGradient id={`${uid}-f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.frame[0]} />
          <stop offset="1" stopColor={skin.frame[1]} />
        </linearGradient>
        <linearGradient id={`${uid}-fd`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={skin.field[0]} />
          <stop offset="1" stopColor={skin.field[1]} />
        </linearGradient>
        {checkers && <CheckerDefs skin={checkers} />}
      </defs>
      <rect width={W} height={H} rx="10" fill={`url(#${uid}-f)`} />
      <rect x="2" y="2" width={W - 4} height={H - 4} rx="9" fill="none" stroke={skin.frameEdge} opacity="0.7" />
      <rect x={m} y={m} width={W - 2 * m} height={H - 2 * m} rx="3" fill={`url(#${uid}-fd)`} />
      {Array.from({ length: 24 }, (_, i) => {
        const top = i >= 12;
        const s = top ? i - 12 : 11 - i;
        const x = m + s * pw + (s >= 6 ? 14 : 0) + pw / 2;
        const baseY = top ? m : H - m;
        const tipY = top ? m + ph : H - m - ph;
        const dark = i % 2 === 0;
        const col = dark ? skin.pointB : skin.pointA;
        return <path key={i} d={`M ${x - pw / 2 + 1} ${baseY} L ${x + pw / 2 - 1} ${baseY} L ${x} ${tipY} Z`} fill={col[0]} stroke={col[1]} strokeWidth="0.5" />;
      })}
      <rect x={m + 6 * pw} y={m} width={14} height={H - 2 * m} fill={skin.bar[0]} />
      {checkers && <g>{setup.map(([abs, color, n]) => stack(abs, color, n))}</g>}
    </svg>
  );
}

export function DicePreview({ skin, className }: { skin: DiceSkin; className?: string }) {
  return (
    <div className={className} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '10px 0' }}>
      <Die value={5} palette={skin.a} rollId={0} size={58} index={0} />
      <Die value={3} palette={skin.b} rollId={0} size={58} index={1} />
    </div>
  );
}

export function CheckerPreview({ skin, className }: { skin: CheckerSkin; className?: string }) {
  return (
    <svg viewBox="0 0 240 150" className={className}>
      <defs>
        <CheckerDefs skin={skin} />
      </defs>
      <rect width="240" height="150" rx="10" fill="rgba(0,0,0,0.35)" />
      <g transform="translate(80, 80)">
        <circle r="48" cy="6" fill="#000" opacity="0.3" />
        <CheckerShape color="white" skin={skin} r={48} />
      </g>
      <g transform="translate(160, 80)">
        <circle r="48" cy="6" fill="#000" opacity="0.3" />
        <CheckerShape color="black" skin={skin} r={48} />
      </g>
    </svg>
  );
}
