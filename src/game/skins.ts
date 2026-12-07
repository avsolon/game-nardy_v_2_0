export interface BoardSkin {
  id: string;
  price: number;
  frame: [string, string]; // gradient stops
  frameEdge: string;
  field: [string, string];
  pointA: [string, string]; // light triangles
  pointB: [string, string]; // dark triangles
  bar: [string, string];
  line: string; // subtle grain line color
  accent: string; // highlight for legal moves
  text: string;
  pattern: 'wood' | 'marble' | 'felt' | 'none';
}

export interface CheckerSkin {
  id: string;
  price: number;
  white: { base: string; dark: string; rim: string; ring: string; glow: string };
  black: { base: string; dark: string; rim: string; ring: string; glow: string };
  style: 'classic' | 'glass' | 'neon' | 'marble';
}

export const BOARDS: BoardSkin[] = [
  {
    id: 'walnut',
    price: 0,
    frame: ['#7a4a22', '#4a2a10'],
    frameEdge: '#2d180a',
    field: ['#c99a62', '#a8773f'],
    pointA: ['#f1dcb3', '#d8b985'],
    pointB: ['#6d3b1a', '#4b2610'],
    bar: ['#5e3617', '#3b200c'],
    line: 'rgba(60,30,10,0.12)',
    accent: '#ffd36a',
    text: '#f6e7c8',
    pattern: 'wood',
  },
  {
    id: 'oak',
    price: 300,
    frame: ['#d7b27c', '#a77f4e'],
    frameEdge: '#6f512c',
    field: ['#f3e3c3', '#e2c99b'],
    pointA: ['#fff7e6', '#f0dfbf'],
    pointB: ['#b07a46', '#8a5a2e'],
    bar: ['#c29a66', '#9a7446'],
    line: 'rgba(90,60,20,0.10)',
    accent: '#ff9f43',
    text: '#4a3415',
    pattern: 'wood',
  },
  {
    id: 'ebony',
    price: 600,
    frame: ['#2b2420', '#120e0c'],
    frameEdge: '#c9a24a',
    field: ['#3a2e28', '#241b17'],
    pointA: ['#d9b36a', '#a67f3b'],
    pointB: ['#5a1f1a', '#3a110e'],
    bar: ['#1a1412', '#0d0a09'],
    line: 'rgba(255,220,150,0.06)',
    accent: '#ffe08a',
    text: '#e8d7b0',
    pattern: 'wood',
  },
  {
    id: 'marble',
    price: 800,
    frame: ['#e9e4dc', '#b9b1a6'],
    frameEdge: '#8d857b',
    field: ['#f6f3ee', '#dcd6cc'],
    pointA: ['#ffffff', '#e6e1d8'],
    pointB: ['#5a6670', '#37414a'],
    bar: ['#cfc8bd', '#a39b8f'],
    line: 'rgba(70,70,80,0.10)',
    accent: '#3fa7ff',
    text: '#3b3f44',
    pattern: 'marble',
  },
  {
    id: 'emerald',
    price: 1000,
    frame: ['#5a3a1c', '#2f1c0b'],
    frameEdge: '#d4af37',
    field: ['#1f6b47', '#134a30'],
    pointA: ['#e9d9a6', '#c6b077'],
    pointB: ['#0c3b25', '#072617'],
    bar: ['#4a2d14', '#2a180a'],
    line: 'rgba(0,0,0,0.12)',
    accent: '#ffe66d',
    text: '#f4e9c8',
    pattern: 'felt',
  },
  {
    id: 'sapphire',
    price: 1500,
    frame: ['#1b2440', '#0a0f22'],
    frameEdge: '#7fb2ff',
    field: ['#1e3a6e', '#122750'],
    pointA: ['#9fc4ff', '#5f8fe0'],
    pointB: ['#0b1733', '#060d20'],
    bar: ['#0f1a3a', '#070d1f'],
    line: 'rgba(160,200,255,0.08)',
    accent: '#ffd166',
    text: '#dbe8ff',
    pattern: 'none',
  },
];

export const CHECKERS: CheckerSkin[] = [
  {
    id: 'classic',
    price: 0,
    white: { base: '#fff6dd', dark: '#d9c59a', rim: '#b89f6c', ring: '#e7d6ad', glow: '#fff' },
    black: { base: '#5a3a28', dark: '#2a1710', rim: '#1a0e08', ring: '#704a34', glow: '#a07050' },
    style: 'classic',
  },
  {
    id: 'wood',
    price: 250,
    white: { base: '#e8c58a', dark: '#b4884a', rim: '#8a6230', ring: '#d3a86a', glow: '#fff1d6' },
    black: { base: '#6b3f21', dark: '#3a1f0c', rim: '#24120a', ring: '#7c4a28', glow: '#b07a50' },
    style: 'classic',
  },
  {
    id: 'marble',
    price: 500,
    white: { base: '#f7f7f5', dark: '#c9c9c4', rim: '#9f9f99', ring: '#e3e3df', glow: '#ffffff' },
    black: { base: '#3d4248', dark: '#15181c', rim: '#0b0d10', ring: '#4f565e', glow: '#7d868f' },
    style: 'marble',
  },
  {
    id: 'goldsilver',
    price: 900,
    white: { base: '#ffe27a', dark: '#c6901a', rim: '#8f6410', ring: '#ffd24d', glow: '#fff6c8' },
    black: { base: '#e6e9ee', dark: '#8d949c', rim: '#5b626a', ring: '#c8cdd3', glow: '#ffffff' },
    style: 'classic',
  },
  {
    id: 'glass',
    price: 1200,
    white: { base: '#ff6b6b', dark: '#9e1b1b', rim: '#6e0f0f', ring: '#ff9b9b', glow: '#ffd0d0' },
    black: { base: '#4da3ff', dark: '#0f3f8a', rim: '#0a2a5c', ring: '#8ac4ff', glow: '#d6ebff' },
    style: 'glass',
  },
  {
    id: 'neon',
    price: 1500,
    white: { base: '#1b1b2b', dark: '#0a0a14', rim: '#00f5d4', ring: '#00f5d4', glow: '#00f5d4' },
    black: { base: '#1b1b2b', dark: '#0a0a14', rim: '#ff4fd8', ring: '#ff4fd8', glow: '#ff4fd8' },
    style: 'neon',
  },
];

export interface DicePalette {
  /** gradient stops for the face */
  face: [string, string];
  pip: string;
  edge: string;
}

export interface DiceSkin {
  id: string;
  price: number;
  /** first die palette */
  a: DicePalette;
  /** second die palette */
  b: DicePalette;
}

export const DICE: DiceSkin[] = [
  {
    id: 'classic',
    price: 0,
    a: { face: ['#ffffff', '#cfc4b0'], pip: '#140c08', edge: 'rgba(0,0,0,0.18)' },
    b: { face: ['#4a3a30', '#150d09'], pip: '#fff8e8', edge: 'rgba(255,255,255,0.12)' },
  },
  {
    id: 'gold',
    price: 300,
    a: { face: ['#fff3b0', '#c6901a'], pip: '#3a2405', edge: 'rgba(90,60,5,0.5)' },
    b: { face: ['#6b4a12', '#241503'], pip: '#ffd24d', edge: 'rgba(255,210,77,0.35)' },
  },
  {
    id: 'neon',
    price: 600,
    a: { face: ['#23233a', '#0a0a14'], pip: '#00f5d4', edge: 'rgba(0,245,212,0.6)' },
    b: { face: ['#23233a', '#0a0a14'], pip: '#ff4fd8', edge: 'rgba(255,79,216,0.6)' },
  },
  {
    id: 'marble',
    price: 800,
    a: { face: ['#ffffff', '#c9c9c4'], pip: '#3d4248', edge: 'rgba(0,0,0,0.15)' },
    b: { face: ['#4f565e', '#15181c'], pip: '#f7f7f5', edge: 'rgba(255,255,255,0.15)' },
  },
  {
    id: 'wood',
    price: 1000,
    a: { face: ['#e8c58a', '#a8763f'], pip: '#3a1f0c', edge: 'rgba(60,35,10,0.5)' },
    b: { face: ['#6b3f21', '#24120a'], pip: '#e8c58a', edge: 'rgba(232,197,138,0.3)' },
  },
  {
    id: 'glass',
    price: 1400,
    a: { face: ['#ff8a8a', '#9e1b1b'], pip: '#fff1f1', edge: 'rgba(255,200,200,0.5)' },
    b: { face: ['#7ab8ff', '#0f3f8a'], pip: '#eef6ff', edge: 'rgba(200,230,255,0.5)' },
  },
];

export const boardById = (id: string) => BOARDS.find((b) => b.id === id) ?? BOARDS[0];
export const checkersById = (id: string) => CHECKERS.find((b) => b.id === id) ?? CHECKERS[0];
export const diceById = (id: string) => DICE.find((b) => b.id === id) ?? DICE[0];
