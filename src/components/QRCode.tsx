import { useMemo } from 'react';
import { encode } from 'uqr';

/** Crisp vector QR code (single SVG path) with a quiet zone. */
export default function QRCode({ value, className, label }: { value: string; className?: string; label?: string }) {
  const { path, size } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 });
    let d = '';
    qr.data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { path: d, size: qr.data.length };
  }, [value]);

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} shapeRendering="crispEdges" role="img" aria-label={label ?? 'QR'}>
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#1a120b" />
    </svg>
  );
}
