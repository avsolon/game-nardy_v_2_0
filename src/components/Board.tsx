import { memo, useEffect, useRef, useState } from 'react';
import type { BoardSkin, CheckerSkin } from '../game/skins';
import type { BoardState, CheckerId, Color, Variant } from '../game/types';
import { colorOf } from '../game/rules';
import { BAR, barPos, BH, BW, checkerPos, offPos, pointGeo, R, trayRect, X0, X1, Y0, Y1, PW } from './boardLayout';

export interface MoveAnim {
  key: number;
  id: CheckerId;
  from: { x: number; y: number };
  to: { x: number; y: number };
  toOff: boolean;
}

export interface TargetHint {
  to: number | 'off';
  labels: string[];
}

interface Props {
  board: BoardState;
  skin: BoardSkin;
  checkers: CheckerSkin;
  portrait: boolean;
  variant: Variant;
  selected: number | 'bar' | null;
  sources: (number | 'bar')[];
  targets: TargetHint[];
  turn: Color;
  interactive: boolean;
  hiddenIds: Set<CheckerId>;
  anims: MoveAnim[];
  onPointTap: (abs: number) => void;
  onTrayTap: (color: Color) => void;
  onBarTap: () => void;
}

// ---------------------------------------------------------------- checker
export function CheckerShape({ color, skin, r = R }: { color: Color; skin: CheckerSkin; r?: number }) {
  const c = skin[color];
  const gid = `ck-${skin.id}-${color}`;
  const neon = skin.style === 'neon';
  const glass = skin.style === 'glass';
  return (
    <g>
      {neon && <circle r={r * 1.08} fill={c.glow} opacity={0.25} />}
      <circle r={r} fill={`url(#${gid})`} stroke={c.rim} strokeWidth={neon ? 3 : 2} opacity={glass ? 0.92 : 1} />
      <circle r={r * 0.72} fill="none" stroke={c.ring} strokeWidth={neon ? 2.5 : 1.5} opacity={neon ? 0.95 : 0.6} />
      {skin.style === 'marble' && (
        <path
          d={`M ${-r * 0.5} ${-r * 0.3} q ${r * 0.4} ${r * 0.5} ${r * 0.9} ${r * 0.1} M ${-r * 0.2} ${r * 0.5} q ${r * 0.3} ${-r * 0.2} ${r * 0.6} ${r * 0.1}`}
          stroke={c.dark}
          strokeWidth={1.2}
          fill="none"
          opacity={0.35}
        />
      )}
      <ellipse cx={-r * 0.3} cy={-r * 0.38} rx={r * 0.38} ry={r * 0.22} fill="#fff" opacity={glass ? 0.45 : neon ? 0.08 : 0.22} />
      {skin.style === 'classic' && <circle r={r * 0.28} fill="none" stroke={c.ring} strokeWidth={1} opacity={0.5} />}
    </g>
  );
}

export function CheckerDefs({ skin }: { skin: CheckerSkin }) {
  return (
    <>
      {(['white', 'black'] as Color[]).map((color) => {
        const c = skin[color];
        return (
          <radialGradient key={color} id={`ck-${skin.id}-${color}`} cx="38%" cy="35%" r="70%">
            <stop offset="0%" stopColor={c.glow} stopOpacity={skin.style === 'neon' ? 0.15 : 0.9} />
            <stop offset="25%" stopColor={c.base} />
            <stop offset="100%" stopColor={c.dark} />
          </radialGradient>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- board field
function BoardField({ skin, variant }: { skin: BoardSkin; variant: Variant }) {
  const pts = Array.from({ length: 24 }, (_, i) => pointGeo(i));
  return (
    <g>
      <defs>
        <linearGradient id="frameG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.frame[0]} />
          <stop offset="1" stopColor={skin.frame[1]} />
        </linearGradient>
        <linearGradient id="fieldG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={skin.field[0]} />
          <stop offset="1" stopColor={skin.field[1]} />
        </linearGradient>
        <linearGradient id="barG" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={skin.bar[1]} />
          <stop offset="0.5" stopColor={skin.bar[0]} />
          <stop offset="1" stopColor={skin.bar[1]} />
        </linearGradient>
        <linearGradient id="ptA-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.pointA[1]} />
          <stop offset="1" stopColor={skin.pointA[0]} />
        </linearGradient>
        <linearGradient id="ptA-bottom" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={skin.pointA[1]} />
          <stop offset="1" stopColor={skin.pointA[0]} />
        </linearGradient>
        <linearGradient id="ptB-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.pointB[1]} />
          <stop offset="1" stopColor={skin.pointB[0]} />
        </linearGradient>
        <linearGradient id="ptB-bottom" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={skin.pointB[1]} />
          <stop offset="1" stopColor={skin.pointB[0]} />
        </linearGradient>
        <pattern id="grain" width="140" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(2)">
          <path d="M0 4 Q 35 0 70 4 T 140 4" stroke={skin.line} strokeWidth="2" fill="none" />
          <path d="M0 14 Q 40 18 80 14 T 140 14" stroke={skin.line} strokeWidth="1.2" fill="none" />
        </pattern>
        <pattern id="marbleP" width="220" height="160" patternUnits="userSpaceOnUse">
          <path d="M0 30 C 60 10, 90 70, 150 40 S 220 60, 220 20" stroke={skin.line} strokeWidth="2" fill="none" />
          <path d="M20 120 C 70 90, 120 150, 200 110" stroke={skin.line} strokeWidth="1.3" fill="none" />
        </pattern>
        <pattern id="feltP" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.7" fill={skin.line} />
          <circle cx="4" cy="4" r="0.7" fill={skin.line} />
        </pattern>
        <radialGradient id="vignette" cx="50%" cy="50%" r="70%">
          <stop offset="60%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
      </defs>

      {/* frame */}
      <rect x="0" y="0" width={BW} height={BH} rx="26" fill="url(#frameG)" />
      <rect x="0" y="0" width={BW} height={BH} rx="26" fill="url(#grain)" opacity={skin.pattern === 'wood' ? 1 : 0.4} />
      <rect x="6" y="6" width={BW - 12} height={BH - 12} rx="22" fill="none" stroke={skin.frameEdge} strokeWidth="2" opacity="0.8" />

      {/* trays */}
      {(['white', 'black'] as Color[]).map((c) => {
        const t = trayRect(c, variant);
        return (
          <g key={c}>
            <rect x={t.x} y={t.y} width={t.w} height={t.h} rx="8" fill="rgba(0,0,0,0.35)" />
            <rect x={t.x + 1} y={t.y + 1} width={t.w - 2} height={t.h - 2} rx="7" fill="none" stroke={skin.frameEdge} strokeWidth="1" opacity="0.4" />
          </g>
        );
      })}

      {/* field */}
      <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} rx="6" fill="url(#fieldG)" />
      {skin.pattern === 'wood' && <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill="url(#grain)" />}
      {skin.pattern === 'marble' && <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill="url(#marbleP)" />}
      {skin.pattern === 'felt' && <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill="url(#feltP)" />}

      {/* points */}
      {pts.map((p) => {
        const dark = p.abs % 2 === 0;
        const id = `${dark ? 'ptB' : 'ptA'}-${p.side}`;
        const d = `M ${p.x - PW / 2 + 3} ${p.baseY} L ${p.x + PW / 2 - 3} ${p.baseY} L ${p.x} ${p.tipY} Z`;
        return (
          <g key={p.abs}>
            <path d={d} fill={`url(#${id})`} />
            <path d={d} fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
          </g>
        );
      })}

      {/* bar */}
      <rect x={X0 + 6 * PW} y={Y0} width={BAR} height={Y1 - Y0} fill="url(#barG)" />
      <rect x={X0 + 6 * PW} y={Y0} width={BAR} height={Y1 - Y0} fill="url(#grain)" />
      <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill="url(#vignette)" />
      <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} rx="6" fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth="3" />
    </g>
  );
}
const BoardFieldMemo = memo(BoardField);

// ---------------------------------------------------------------- anim layer
function AnimChecker({ anim, skin }: { anim: MoveAnim; skin: CheckerSkin }) {
  const [pos, setPos] = useState(anim.from);
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPos(anim.to)));
    return () => cancelAnimationFrame(raf);
  }, [anim]);
  const color = colorOf(anim.id);
  return (
    <g className="checker" style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}>
      <g style={{ transform: pos === anim.from ? 'scale(1.12)' : anim.toOff ? 'scale(0.75)' : 'scale(1)', transition: 'transform 0.38s ease' }}>
        <circle r={R} cy={6} fill="#000" opacity={0.25} />
        <CheckerShape color={color} skin={skin} />
      </g>
    </g>
  );
}

// ---------------------------------------------------------------- main
export default function Board(p: Props) {
  const { board, skin, checkers, portrait, variant, selected, sources, targets, interactive, hiddenIds, anims } = p;
  const vb = portrait ? `0 0 ${BH} ${BW}` : `0 0 ${BW} ${BH}`;
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);

  const targetByKey = new Map<string, TargetHint>();
  targets.forEach((hint) => targetByKey.set(String(hint.to), hint));
  const uniqueTargets = Array.from(targetByKey.values());
  const targetSet = new Set(uniqueTargets.map((hint) => String(hint.to)));
  const sourceSet = new Set(sources);

  return (
    <svg viewBox={vb} className="w-full h-full block" style={{ touchAction: 'none' }}>
      <defs>
        <CheckerDefs skin={checkers} />
      </defs>
      <g transform={portrait ? `translate(${BH} 0) rotate(90)` : undefined}>
        <BoardFieldMemo skin={skin} variant={variant} />

        {/* target markers */}
        {uniqueTargets.map((hint) => {
          const t = hint.to;
          if (t === 'off') {
            const tr = trayRect(p.turn, variant);
            return (
              <g key="off" className="target-point">
                <rect
                  x={tr.x}
                  y={tr.y}
                  width={tr.w}
                  height={tr.h}
                  rx="8"
                  fill={skin.accent}
                  fillOpacity={0.2}
                  stroke={skin.accent}
                  strokeWidth={3}
                />
                <text
                  x={tr.x + tr.w / 2}
                  y={tr.y + tr.h / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#fff3cf"
                  fontSize={22}
                  fontWeight={800}
                  stroke="#21170d"
                  strokeWidth={4}
                  paintOrder="stroke"
                >
                  {hint.labels.join(' / ')}
                </text>
              </g>
            );
          }
          const n = board.stacks[t].length;
          const pos = checkerPos(t, n, n + 1);
          const point = pointGeo(t);
          const pointPath = `M ${point.x - PW / 2 + 3} ${point.baseY} L ${point.x + PW / 2 - 3} ${point.baseY} L ${point.x} ${point.tipY} Z`;
          return (
            <g key={t}>
              <path
                d={pointPath}
                fill={skin.accent}
                fillOpacity={0.18}
                stroke={skin.accent}
                strokeWidth={4}
                strokeOpacity={0.75}
                className="target-point"
              />
              <circle cx={pos.x} cy={pos.y} r={R * 0.9} fill={skin.accent} opacity={0.35} />
              <circle cx={pos.x} cy={pos.y} r={R * 0.9} fill="none" stroke={skin.accent} strokeWidth={3} />
            </g>
          );
        })}

        {/* off checkers (drawn as thin bars) */}
        {(['white', 'black'] as Color[]).map((c) =>
          board.off[c].map((id, i) => {
            if (hiddenIds.has(id)) return null;
            const pos = offPos(c, i, variant);
            const cs = checkers[c];
            return (
              <g key={id}>
                <rect x={pos.x - 26} y={pos.y - 5} width={52} height={10} rx={3} fill={cs.base} stroke={cs.rim} strokeWidth={1} />
                <rect x={pos.x - 22} y={pos.y - 3} width={44} height={3} rx={1} fill="#fff" opacity={0.25} />
              </g>
            );
          }),
        )}

        {/* bar checkers (short nardy) */}
        {(['white', 'black'] as Color[]).map((c) => {
          const list = board.bar[c];
          const n = list.length;
          const barSel = selected === 'bar' && c === p.turn;
          const barSrc = sourceSet.has('bar') && selected === null && c === p.turn;
          return list.map((id, i) => {
            const pos = barPos(c, i, n);
            const hidden = hiddenIds.has(id);
            const isTop = i === n - 1;
            return (
              <g
                key={id}
                className={barSel && isTop ? 'checker-selected' : undefined}
                style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, opacity: hidden ? 0 : 1 }}
              >
                <circle r={R} cy={5} fill="#000" opacity={0.22} />
                <g style={{ transform: barSel && isTop ? 'translate(0,-8px) scale(1.06)' : undefined, transition: 'transform 0.15s' }}>
                  <CheckerShape color={c} skin={checkers} />
                </g>
                {barSrc && isTop && <circle r={R + 4} fill="none" stroke={skin.accent} strokeWidth={3} opacity={0.75} className="pulse-soft" />}
                {barSel && isTop && <circle r={R + 5} cy={-8} fill="none" stroke={skin.accent} strokeWidth={4} />}
              </g>
            );
          });
        })}

        {/* checkers */}
        {board.stacks.map((stack, abs) => {
          const n = stack.length;
          return stack.map((id, i) => {
            const pos = checkerPos(abs, i, n);
            const isTop = i === n - 1;
            const color = colorOf(id);
            const hidden = hiddenIds.has(id);
            const sel = isTop && selected === abs;
            const src = isTop && sourceSet.has(abs) && selected === null;
            return (
              <g
                key={id}
                className={sel ? 'checker-selected' : undefined}
                style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, opacity: hidden ? 0 : 1 }}
              >
                <circle r={R} cy={5} fill="#000" opacity={0.22} />
                <g style={{ transform: sel ? 'translate(0,-8px) scale(1.06)' : undefined, transition: 'transform 0.15s' }}>
                  <CheckerShape color={color} skin={checkers} />
                </g>
                {src && <circle r={R + 4} fill="none" stroke={skin.accent} strokeWidth={3} opacity={0.75} className="pulse-soft" />}
                {sel && <circle r={R + 5} cy={-8} fill="none" stroke={skin.accent} strokeWidth={4} />}
                {isTop && n > 5 && (
                  <g>
                    <circle r={13} fill="rgba(0,0,0,0.6)" />
                    <text textAnchor="middle" dy="4.5" fontSize="15" fontWeight="700" fill="#fff" transform={portrait ? 'rotate(-90)' : undefined}>
                      {n}
                    </text>
                  </g>
                )}
              </g>
            );
          });
        })}

        {/* animation layer */}
        {anims.map((a) => (
          <AnimChecker key={a.key} anim={a} skin={checkers} />
        ))}

        {/* Inward arrows on every legal landing point, including in portrait rotation. */}
        {uniqueTargets.map((hint) => {
          if (hint.to === 'off') return null;
          const point = pointGeo(hint.to);
          const anchorY = point.side === 'top' ? Y0 / 2 : Y1 + (BH - Y1) / 2;
          const arrowPath = point.side === 'top'
            ? 'M 0 -9 V 6 M -7 0 L 0 8 L 7 0'
            : 'M 0 9 V -6 M -7 0 L 0 -8 L 7 0';
          const label = hint.labels.join(' / ');
          const labelWidth = Math.max(30, 12 + label.length * 10);
          return (
            <g
              key={`hint-${hint.to}`}
              className="move-hint"
              transform={`translate(${point.x} ${anchorY})`}
              pointerEvents="none"
            >
              <rect
                x={-labelWidth / 2}
                y={-43}
                width={labelWidth}
                height={19}
                rx={7}
                fill="#21170d"
                stroke={skin.accent}
                strokeWidth={1.5}
              />
              <text x={0} y={-29} textAnchor="middle" fill="#fff3cf" fontSize={12} fontWeight={800}>
                {label}
              </text>
              <circle r={16} fill="#21170d" stroke={skin.accent} strokeWidth={3} />
              <path d={arrowPath} fill="none" stroke="#fff3cf" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          );
        })}

        {/* hit areas */}
        {interactive &&
          Array.from({ length: 24 }, (_, abs) => {
            const g = pointGeo(abs);
            const y = g.side === 'bottom' ? Y1 - (Y1 - Y0) / 2 : Y0;
            const hl = targetSet.has(String(abs)) || sourceSet.has(abs) || selected === abs;
            return (
              <rect
                key={abs}
                x={g.x - PW / 2}
                y={y}
                width={PW}
                height={(Y1 - Y0) / 2}
                fill="transparent"
                style={{ cursor: hl ? 'pointer' : 'default' }}
                onPointerDown={(e) => {
                  pointerDownRef.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerUp={(e) => {
                  const d = pointerDownRef.current;
                  if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 24) p.onPointTap(abs);
                }}
              />
            );
          })}
        {interactive && (
          <rect
            x={X0 + 6 * PW}
            y={Y0}
            width={BAR}
            height={Y1 - Y0}
            fill="transparent"
            style={{ cursor: sourceSet.has('bar') || selected === 'bar' ? 'pointer' : 'default' }}
            onPointerUp={() => p.onBarTap()}
          />
        )}
        {interactive &&
          (['white', 'black'] as Color[]).map((c) => {
            const t = trayRect(c, variant);
            return (
              <rect
                key={c}
                x={t.x - 10}
                y={t.y - 10}
                width={t.w + 20}
                height={t.h + 20}
                fill="transparent"
                style={{ cursor: targetSet.has('off') && c === p.turn ? 'pointer' : 'default' }}
                onPointerUp={() => p.onTrayTap(c)}
              />
            );
          })}
      </g>
    </svg>
  );
}
