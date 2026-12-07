/**
 * Builds the store cover (800x470 PNG) from the generated artwork:
 * crop/extend -> cinematic grade -> title, subtitle and dice badge.
 * Run: node scripts/make-cover.mjs
 */
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';

const W = 800;
const H = 470;
const OUT = 'public/images/long-nardy-cover.png';

GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 'CoverSerif');
GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'CoverSans');
GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'CoverSansReg');

const src = await loadImage('art/cover-source.png');
console.log('source', src.width, src.height);

const base = createCanvas(W, H);
const ctx = base.getContext('2d');
ctx.fillStyle = '#0a0605';
ctx.fillRect(0, 0, W, H);

// ---------------------------------------------------------------- artwork
// The source is 2.33:1, the cover is 1.70:1 -> keep the full width and extend
// the dark upper part of the frame upwards (mirrored + feathered haze).
const artH = Math.round((src.width / W) * src.height);
const scaled = createCanvas(W, artH);
const sctx = scaled.getContext('2d');
sctx.drawImage(src, 0, 0, W, artH);

const topBand = H - artH;
if (topBand > 0) {
  const band = createCanvas(W, topBand);
  const bctx = band.getContext('2d');
  bctx.save();
  bctx.translate(0, topBand);
  bctx.scale(1, -1);
  bctx.drawImage(scaled, 0, 0, W, topBand, 0, 0, W, topBand);
  bctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.filter = 'blur(9px)';
  ctx.drawImage(band, 0, 0);
  ctx.filter = 'none';
  ctx.restore();
  const seam = ctx.createLinearGradient(0, topBand - 46, 0, topBand + 6);
  seam.addColorStop(0, 'rgba(10,6,5,0)');
  seam.addColorStop(1, 'rgba(10,6,5,0.92)');
  ctx.fillStyle = seam;
  ctx.fillRect(0, topBand - 46, W, 52);
  ctx.drawImage(scaled, 0, 0);
} else {
  const scale = H / src.height;
  const dw = src.width * scale;
  ctx.drawImage(src, (W - dw) / 2, 0, dw, H);
}

// ---------------------------------------------------------------- cinematic grade
const vig = ctx.createRadialGradient(W * 0.62, H * 0.5, H * 0.18, W * 0.55, H * 0.5, W * 0.82);
vig.addColorStop(0, 'rgba(0,0,0,0)');
vig.addColorStop(0.62, 'rgba(0,0,0,0.18)');
vig.addColorStop(1, 'rgba(0,0,0,0.72)');
ctx.fillStyle = vig;
ctx.fillRect(0, 0, W, H);

const scrim = ctx.createLinearGradient(0, 0, W * 0.82, 0);
scrim.addColorStop(0, 'rgba(6,3,2,0.9)');
scrim.addColorStop(0.42, 'rgba(6,3,2,0.66)');
scrim.addColorStop(0.78, 'rgba(6,3,2,0.12)');
scrim.addColorStop(1, 'rgba(6,3,2,0)');
ctx.fillStyle = scrim;
ctx.fillRect(0, 0, W, H);

const bloom = ctx.createRadialGradient(W * 0.82, -30, 10, W * 0.82, -30, 420);
bloom.addColorStop(0, 'rgba(255,196,110,0.4)');
bloom.addColorStop(0.45, 'rgba(255,170,80,0.12)');
bloom.addColorStop(1, 'rgba(255,170,80,0)');
ctx.fillStyle = bloom;
ctx.fillRect(0, 0, W, H);

// ---------------------------------------------------------------- typography
function measureTracked(text, size, spacing, font) {
  ctx.font = `${size}px ${font}`;
  let w = 0;
  for (const ch of text) w += ctx.measureText(ch).width + spacing;
  return w - spacing;
}
function drawTracked(text, x, y, size, spacing, font) {
  ctx.font = `${size}px ${font}`;
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
}

/** Two-line headline that always fits the safe area. */
const TITLE_LINES = ['ДЛИННЫЕ', 'НАРДЫ'];
const titleX = 50;
const maxTitleW = 372;
let titleSize = 78;
let titleSpacing = 2;
for (const line of TITLE_LINES) {
  const w = measureTracked(line, titleSize, titleSpacing, 'CoverSerif');
  if (w > maxTitleW) {
    titleSize = Math.floor(titleSize * (maxTitleW / w));
    titleSpacing = 1;
  }
}
const lineHeight = Math.round(titleSize * 0.98);
const firstBaseline = 172;
const titleBottom = firstBaseline + lineHeight;

const gold = ctx.createLinearGradient(0, firstBaseline - titleSize, 0, titleBottom);
gold.addColorStop(0, '#fff8e0');
gold.addColorStop(0.32, '#ffdb8f');
gold.addColorStop(0.62, '#e0a73f');
gold.addColorStop(1, '#9c6516');

TITLE_LINES.forEach((line, i) => {
  const y = firstBaseline + i * lineHeight;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = 'rgba(0,0,0,0.95)';
  drawTracked(line, titleX, y, titleSize, titleSpacing, 'CoverSerif');
  ctx.restore();

  ctx.fillStyle = gold;
  drawTracked(line, titleX, y, titleSize, titleSpacing, 'CoverSerif');

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = '#fff6d0';
  drawTracked(line, titleX, y - 1.6, titleSize, titleSpacing, 'CoverSerif');
  ctx.restore();
});

const titleW = Math.max(...TITLE_LINES.map((l) => measureTracked(l, titleSize, titleSpacing, 'CoverSerif')));
const ruleY = titleBottom + 12;
const ruleGrad = ctx.createLinearGradient(titleX, 0, titleX + titleW, 0);
ruleGrad.addColorStop(0, 'rgba(255,214,132,0.95)');
ruleGrad.addColorStop(1, 'rgba(255,214,132,0)');
ctx.fillStyle = ruleGrad;
ctx.fillRect(titleX, ruleY, titleW, 2);
ctx.fillStyle = 'rgba(255,214,132,0.4)';
ctx.fillRect(titleX, ruleY + 5, Math.round(titleW * 0.34), 1);

ctx.font = '22px CoverSansReg';
ctx.fillStyle = 'rgba(246,232,206,0.95)';
ctx.shadowColor = 'rgba(0,0,0,0.85)';
ctx.shadowBlur = 12;
ctx.fillText('Классическая игра на 15 шашек', titleX, ruleY + 40);
ctx.shadowBlur = 0;

const chips = ['Против компьютера', 'Партия по сети', '6 досок и фишек'];
let chipX = titleX;
const chipY = ruleY + 58;
ctx.font = '15px CoverSans';
chips.forEach((label, i) => {
  const w = ctx.measureText(label).width + 26;
  const active = i === 1;
  const r = 15;
  const x0 = chipX;
  const y0 = chipY;
  const ww = w;
  const hh = 30;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.arcTo(x0 + ww, y0, x0 + ww, y0 + hh, r);
  ctx.arcTo(x0 + ww, y0 + hh, x0, y0 + hh, r);
  ctx.arcTo(x0, y0 + hh, x0, y0, r);
  ctx.arcTo(x0, y0, x0 + ww, y0, r);
  ctx.closePath();
  ctx.fillStyle = active ? 'rgba(226,175,70,0.92)' : 'rgba(12,8,6,0.5)';
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(255,240,200,0.9)' : 'rgba(255,214,132,0.32)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = active ? '#2a1a05' : 'rgba(246,232,206,0.9)';
  ctx.fillText(label, chipX + 13, chipY + 20);
  chipX += w + 8;
});

// ---------------------------------------------------------------- dice badge
function drawDie(cx, cy, size, value, dark) {
  const r = size * 0.18;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.12);
  ctx.beginPath();
  ctx.moveTo(-size / 2 + r, -size / 2);
  ctx.arcTo(size / 2, -size / 2, size / 2, size / 2, r);
  ctx.arcTo(size / 2, size / 2, -size / 2, size / 2, r);
  ctx.arcTo(-size / 2, size / 2, -size / 2, -size / 2, r);
  ctx.arcTo(-size / 2, -size / 2, size / 2, -size / 2, r);
  ctx.closePath();
  const g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  if (dark) {
    g.addColorStop(0, '#3a2b21');
    g.addColorStop(1, '#140d09');
  } else {
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#d9cfbc');
  }
  ctx.fillStyle = g;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = dark ? 'rgba(255,214,132,0.45)' : 'rgba(90,70,45,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const pip = (px, py) => {
    ctx.beginPath();
    ctx.arc(px, py, size * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = dark ? 'rgba(255,246,225,0.92)' : 'rgba(26,18,12,0.9)';
    ctx.fill();
  };
  const o = size * 0.22;
  const m = size * 0.1;
  const pips = {
    1: [[0, 0]],
    2: [[-o, -o], [o, o]],
    3: [[-o, -o], [0, 0], [o, o]],
    4: [[-o, -o], [o, -o], [-o, o], [o, o]],
    5: [[-o, -o], [o, -o], [0, 0], [-o, o], [o, o]],
    6: [[-o, -o], [o, -o], [-o, m], [o, m], [-o, o], [o, o]],
  };
  (pips[value] || []).forEach(([x, y]) => pip(x, y));
  ctx.restore();
}
// soft glow behind the floating dice
const diceGlow = ctx.createRadialGradient(W - 108, 92, 8, W - 108, 92, 190);
diceGlow.addColorStop(0, 'rgba(255,206,132,0.3)');
diceGlow.addColorStop(1, 'rgba(255,206,132,0)');
ctx.fillStyle = diceGlow;
ctx.fillRect(W - 300, 0, 300, 260);

drawDie(W - 138, 84, 70, 5, false);
drawDie(W - 78, 120, 56, 3, true);

// ---------------------------------------------------------------- frame
ctx.strokeStyle = 'rgba(255,214,132,0.26)';
ctx.lineWidth = 2;
ctx.strokeRect(7, 7, W - 14, H - 14);
ctx.strokeStyle = 'rgba(0,0,0,0.5)';
ctx.lineWidth = 1;
ctx.strokeRect(3, 3, W - 6, H - 6);

writeFileSync(OUT, base.toBuffer('image/png'));
console.log('written', OUT);
