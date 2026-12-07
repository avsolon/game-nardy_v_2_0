import { useMemo } from 'react';
import type { DicePalette, DiceSkin } from '../game/skins';

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// base rotations that bring a face to the front
const FACE_ROT: Record<number, [number, number]> = {
  1: [0, 0],
  6: [0, 180],
  3: [0, -90],
  4: [0, 90],
  2: [-90, 0],
  5: [90, 0],
};

function Face({ value, palette, transform }: { value: number; palette: DicePalette; transform: string }) {
  return (
    <div
      className="die-face"
      style={{
        transform,
        background: `radial-gradient(circle at 30% 25%, ${palette.face[0]}, ${palette.face[1]} 78%)`,
        boxShadow: `inset 0 0 0 1px ${palette.edge}`,
      }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="pip" style={{ opacity: PIPS[value].includes(i) ? 1 : 0, background: palette.pip }} />
      ))}
    </div>
  );
}

interface DieProps {
  value: number;
  palette: DicePalette;
  rollId: number; // increments on every roll => triggers animation
  used?: boolean;
  size: number;
  index: number;
}

export function Die({ value, palette, rollId, used, size, index }: DieProps) {
  // random tumble parameters, stable per roll
  const rnd = useMemo(
    () => ({
      tilt: (Math.random() - 0.5) * 24,
      sx: 360 * (2 + Math.floor(Math.random() * 2)) * (index ? -1 : 1),
      sy: 360 * (2 + Math.floor(Math.random() * 2)),
      sz: (Math.random() - 0.5) * 540,
    }),
    [rollId], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [rx, ry] = FACE_ROT[value] ?? [0, 0];
  const h = `calc(var(--die) / 2)`;
  const faces: { v: number; t: string }[] = [
    { v: 1, t: `translateZ(${h})` },
    { v: 6, t: `rotateY(180deg) translateZ(${h})` },
    { v: 3, t: `rotateY(90deg) translateZ(${h})` },
    { v: 4, t: `rotateY(-90deg) translateZ(${h})` },
    { v: 2, t: `rotateX(90deg) translateZ(${h})` },
    { v: 5, t: `rotateX(-90deg) translateZ(${h})` },
  ];

  return (
    <div
      key={rollId}
      className="relative die-drop"
      style={{ ['--die' as string]: `${size}px`, ['--dx' as string]: `${index ? 40 : -40}px`, width: size, height: size }}
    >
      <div
        className="die-shadow absolute rounded-full bg-black"
        style={{ width: size * 1.1, height: size * 0.5, left: -size * 0.05, top: size * 0.75, filter: 'blur(6px)' }}
      />
      <div className={`die-scene ${used ? 'die-used' : ''}`} style={{ transition: 'opacity 0.3s, filter 0.3s' }}>
        <div
          className="die-cube"
          style={{
            ['--fx' as string]: `${rx}deg`,
            ['--fy' as string]: `${ry}deg`,
            ['--fz' as string]: `${rnd.tilt}deg`,
            ['--sx' as string]: `${rx - rnd.sx}deg`,
            ['--sy' as string]: `${ry - rnd.sy}deg`,
            ['--sz' as string]: `${rnd.tilt - rnd.sz}deg`,
          }}
        >
          {faces.map((f) => (
            <Face key={f.v} value={f.v} palette={palette} transform={f.t} />
          ))}
        </div>
      </div>
    </div>
  );
}

interface DicePairProps {
  dice: [number, number];
  remaining: number[];
  skin: DiceSkin;
  rollId: number;
  size: number;
}

export function DicePair({ dice, remaining, skin, rollId, size }: DicePairProps) {
  const isDouble = dice[0] === dice[1];
  const used0 = isDouble ? remaining.length <= 2 : !remaining.includes(dice[0]);
  const used1 = isDouble ? remaining.length === 0 : !remaining.includes(dice[1]);
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-none">
      <div className="flex items-center" style={{ gap: size * 0.45 }}>
        <Die value={dice[0]} palette={skin.a} rollId={rollId} used={used0} size={size} index={0} />
        <Die value={dice[1]} palette={skin.b} rollId={rollId} used={used1} size={size} index={1} />
      </div>
      {isDouble && (
        <div className="flex gap-1.5 fade-in">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="rounded-full"
              style={{
                width: size * 0.16,
                height: size * 0.16,
                background: i < remaining.length ? '#ffd36a' : 'rgba(255,255,255,0.25)',
                boxShadow: i < remaining.length ? '0 0 6px #ffd36a' : 'none',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
