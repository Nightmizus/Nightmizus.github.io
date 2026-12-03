export type Bounds = { x: number; y: number; size: number };
export type AvatarSample = { size: number; luminance: Float32Array; mask: Uint8Array };
export type Dot = {
  x: number;
  y: number;
  phase: number;
  period: number;
  peak: number;
  selected: boolean;
  targetX: number;
  targetY: number;
  luminance: number;
  radius: number;
  delay: number;
  bend: number;
};

export const hash = (index: number) => {
  let value = Math.imul(index ^ 0x9e3779b9, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

export function avatarBounds(width: number, height: number): Bounds {
  const size = Math.min(width * (width <= 600 ? 0.48 : 0.36), height * 0.64, 560);
  return { x: width * 0.72 - size / 2, y: (height - size) / 2, size };
}

/** All dots inside move. Outside, participation fades continuously with distance. */
export function participation(x: number, y: number, bounds: Bounds): number {
  const dx = Math.max(bounds.x - x, 0, x - bounds.x - bounds.size);
  const dy = Math.max(bounds.y - y, 0, y - bounds.y - bounds.size);
  const distance = Math.hypot(dx, dy) / (bounds.size * 0.85);
  const remaining = Math.max(0, 1 - distance);
  return remaining * remaining * (3 - 2 * remaining);
}

export function createDots(width: number, height: number, bounds: Bounds): Dot[] {
  const spacing = Math.max(width <= 600 ? 11 : 14, Math.sqrt(width * height / 14000));
  const dots: Dot[] = [];
  for (let y = spacing / 2, row = 0; y < height; y += spacing, row++) {
    for (let x = spacing / 2, col = 0; x < width; x += spacing, col++) {
      const seed = row * 4099 + col;
      dots.push({
        x, y,
        phase: hash(seed + 3) * Math.PI * 2,
        period: 2600 + hash(seed + 7) * 2800,
        peak: 0.25 + hash(seed + 11) * 0.19,
        selected: hash(seed + 19) < participation(x, y, bounds),
        targetX: x, targetY: y,
        luminance: 0.5,
        radius: 1.1,
        delay: (1 - participation(x, y, bounds)) * 0.22,
        bend: (hash(seed + 23) - 0.5) * bounds.size * 0.12,
      });
    }
  }
  return dots;
}

/** Remove only near-white background connected to an edge, preserving pale hair. */
export function sampleAvatar(pixels: Uint8ClampedArray, size: number): AvatarSample {
  const luminance = new Float32Array(size * size);
  const mask = new Uint8Array(size * size).fill(1);
  const background = new Uint8Array(size * size);
  const queue: number[] = [];
  for (let i = 0; i < luminance.length; i++) {
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
    luminance[i] = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
    background[i] = Number((luminance[i] > 0.93 && Math.max(r, g, b) - Math.min(r, g, b) < 40) || pixels[i * 4 + 3] < 32);
  }
  const enqueue = (index: number) => {
    if (background[index] && mask[index]) { mask[index] = 0; queue.push(index); }
  };
  for (let i = 0; i < size; i++) {
    enqueue(i); enqueue((size - 1) * size + i); enqueue(i * size); enqueue(i * size + size - 1);
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % size, y = Math.floor(i / size);
    if (x > 0) enqueue(i - 1);
    if (x < size - 1) enqueue(i + 1);
    if (y > 0) enqueue(i - size);
    if (y < size - 1) enqueue(i + size);
  }
  return { size, luminance, mask };
}

/** Spatial sorting keeps nearby source dots near each other in the portrait. */
function spatialOrder(x: number, y: number): number {
  const spread = (value: number) => {
    let n = Math.max(0, Math.min(65535, Math.floor(value * 65535)));
    n = (n | (n << 8)) & 0x00ff00ff;
    n = (n | (n << 4)) & 0x0f0f0f0f;
    n = (n | (n << 2)) & 0x33333333;
    return (n | (n << 1)) & 0x55555555;
  };
  return (spread(x) | (spread(y) << 1)) >>> 0;
}

export function assignAvatar(dots: Dot[], avatar: AvatarSample, bounds: Bounds): void {
  const selected = dots.filter(dot => dot.selected);
  if (!selected.length) return;
  const coverage = avatar.mask.reduce((sum, value) => sum + value, 0) / avatar.mask.length;
  if (coverage === 0) return;
  let resolution = Math.ceil(Math.sqrt(selected.length / coverage)) + 1;
  let targets: { x: number; y: number; luminance: number; rank: number }[] = [];
  do {
    targets = [];
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        const u = (x + 0.5) / resolution, v = (y + 0.5) / resolution;
        const index = Math.floor(v * avatar.size) * avatar.size + Math.floor(u * avatar.size);
        if (avatar.mask[index]) targets.push({ x: u, y: v, luminance: avatar.luminance[index], rank: hash(y * resolution + x + 71) });
      }
    }
    if (targets.length >= selected.length) break;
    resolution += 2;
  } while (resolution < 512);
  targets.sort((a, b) => a.rank - b.rank);
  targets = targets.slice(0, selected.length);
  targets.sort((a, b) => spatialOrder(a.x, a.y) - spatialOrder(b.x, b.y));
  const left = Math.min(...selected.map(dot => dot.x));
  const top = Math.min(...selected.map(dot => dot.y));
  const width = Math.max(...selected.map(dot => dot.x)) - left || 1;
  const height = Math.max(...selected.map(dot => dot.y)) - top || 1;
  selected.sort((a, b) => spatialOrder((a.x - left) / width, (a.y - top) / height) - spatialOrder((b.x - left) / width, (b.y - top) / height));
  selected.forEach((dot, i) => {
    const target = targets[i];
    dot.targetX = bounds.x + target.x * bounds.size;
    dot.targetY = bounds.y + target.y * bounds.size;
    dot.luminance = target.luminance;
    dot.radius = Math.max(0.75, bounds.size / resolution * 0.43);
  });
}

export function dotPosition(dot: Dot, progress: number): { x: number; y: number; amount: number } {
  if (!dot.selected) return { x: dot.x, y: dot.y, amount: 0 };
  const t = Math.max(0, Math.min(1, (progress - dot.delay) / (1 - dot.delay)));
  const amount = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const arc = Math.sin(Math.PI * amount) * dot.bend;
  return { x: dot.x + (dot.targetX - dot.x) * amount + arc, y: dot.y + (dot.targetY - dot.y) * amount - arc * 0.4, amount };
}
