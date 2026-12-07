/**
 * Builds the 512x512 app icon from the generated artwork.
 * Run: node scripts/make-icon.mjs
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';

const SIZE = 512;
const src = await loadImage('art/icon-source.png');
console.log('source', src.width, src.height);

const canvas = createCanvas(SIZE, SIZE);
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = 'high';

// centre crop to a square, then scale down
const side = Math.min(src.width, src.height);
const sx = (src.width - side) / 2;
const sy = (src.height - side) / 2;
ctx.drawImage(src, sx, sy, side, side, 0, 0, SIZE, SIZE);

writeFileSync('public/images/long-nardy-icon.png', canvas.toBuffer('image/png'));
console.log('written public/images/long-nardy-icon.png');
