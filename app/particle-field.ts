export type Bounds = { x: number; y: number; size: number };
export type AvatarSample = { size: number; luminance: Float32Array; alpha: Float32Array };
export const DOT_RADIUS = 1.1;
export type Dot = {
  x: number;
  y: number;
  phase: number;
  period: number;
  peak: number;
  choice: number;
  selected: boolean;
  targetX: number;
  targetY: number;
  luminance: number;
  imageAlpha: number;
  delay: number;
  bend: number;
};

export const hash = (index: number) => {
  let value = Math.imul(index ^ 0x9e3779b9, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

export function avatarBounds(width: number, height: number): Bounds {
  if (width <= 600) {
    const size = Math.min(width * 0.88, height * 0.6, 560);
    return { x: (width - size) / 2, y: height * 0.35 - size / 2, size };
  }
  const size = Math.min(width * 0.36, height * 0.64, 560);
  return { x: width * 0.72 - size / 2, y: (height - size) / 2, size };
}

/** All dots inside move. Outside, participation fades continuously with distance. */
export function participation(x: number, y: number, bounds: Bounds, reach = bounds.size * 1.25): number {
  const dx = Math.max(bounds.x - x, 0, x - bounds.x - bounds.size);
  const dy = Math.max(bounds.y - y, 0, y - bounds.y - bounds.size);
  const distance = Math.hypot(dx, dy) / reach;
  const remaining = Math.max(0, 1 - distance);
  return remaining * remaining * (3 - 2 * remaining);
}

export function createDots(width: number, height: number, bounds: Bounds): Dot[] {
  // The photo needs enough source dots to resolve tonal detail at a fixed radius.
  const spacing = Math.max(width <= 600 ? 5 : 6, Math.sqrt(width * height / 32000));
  const dots: Dot[] = [];
  for (let y = spacing / 2, row = 0; y < height; y += spacing, row++) {
    for (let x = spacing / 2, col = 0; x < width; x += spacing, col++) {
      const seed = row * 4099 + col;
      dots.push({
        x, y,
        phase: hash(seed + 3) * Math.PI * 2,
        period: 2600 + hash(seed + 7) * 2800,
        peak: 0.25 + hash(seed + 11) * 0.19,
        choice: hash(seed + 19),
        selected: hash(seed + 19) < participation(x, y, bounds),
        targetX: x, targetY: y,
        luminance: 0.5, imageAlpha: 1,
        delay: (1 - participation(x, y, bounds)) * 0.22,
        bend: (hash(seed + 23) - 0.5) * bounds.size * 0.12,
      });
    }
  }
  return dots;
}

/** Preserve the complete image as grayscale. No edge detection or facial edits. */
export function sampleAvatar(pixels: Uint8ClampedArray, size: number): AvatarSample {
  const luminance = new Float32Array(size * size), alpha = new Float32Array(size * size);
  for (let i = 0; i < luminance.length; i++) {
    luminance[i] = (pixels[i * 4] * 0.2126 + pixels[i * 4 + 1] * 0.7152 + pixels[i * 4 + 2] * 0.0722) / 255;
    alpha[i] = pixels[i * 4 + 3] / 255;
  }
  return { size, luminance, alpha };
}

/** Area averaging makes each dot represent its image cell without aliasing. */
function sampleCell(avatar: AvatarSample, left: number, top: number, right: number, bottom: number): { luminance: number; alpha: number } {
  const x1 = left * avatar.size, y1 = top * avatar.size;
  const x2 = right * avatar.size, y2 = bottom * avatar.size;
  let luminance = 0, alpha = 0;
  for (let y = Math.floor(y1); y < Math.ceil(y2); y++) {
    for (let x = Math.floor(x1); x < Math.ceil(x2); x++) {
      const area = (Math.min(x + 1, x2) - Math.max(x, x1)) * (Math.min(y + 1, y2) - Math.max(y, y1));
      const index = Math.min(y, avatar.size - 1) * avatar.size + Math.min(x, avatar.size - 1);
      const weight = avatar.alpha[index] * area;
      luminance += avatar.luminance[index] * weight;
      alpha += weight;
    }
  }
  return { luminance: alpha ? luminance / alpha : 0, alpha: alpha / ((x2 - x1) * (y2 - y1)) };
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
  if (!dots.length || !avatar.size || !avatar.alpha.some(value => value > 0)) return;
  // Recruit existing nearby dots with a continuous falloff. The finite reach
  // leaves distant background dots in place; no particles are spawned on load.
  const reach = bounds.size * 2;
  for (const dot of dots) {
    const chance = participation(dot.x, dot.y, bounds, reach);
    dot.selected = dot.choice < chance;
    dot.delay = (1 - chance) * 0.22;
    dot.targetX = dot.x;
    dot.targetY = dot.y;
  }
  const selected = dots.filter(dot => dot.selected);
  if (!selected.length) return;
  const targets: { x: number; y: number; luminance: number; alpha: number }[] = [];
  const rows = Math.max(1, Math.round(Math.sqrt(selected.length)));
  for (let row = 0; row < rows; row++) {
    const columns = Math.round((row + 1) * selected.length / rows) - Math.round(row * selected.length / rows);
    for (let column = 0; column < columns; column++) {
      const left = column / columns, right = (column + 1) / columns;
      const top = row / rows, bottom = (row + 1) / rows;
      const tone = sampleCell(avatar, left, top, right, bottom);
      targets.push({ x: (left + right) / 2, y: (top + bottom) / 2, ...tone });
    }
  }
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
    dot.imageAlpha = target.alpha;
  });
}

/** Curved waves drift diagonally at 28 px/s, with crests 280 px apart. */
export function idlePulse(dot: Dot, time: number, sweep: boolean, viewportWidth: number, viewportHeight: number): number {
  if (!sweep) return (1 + Math.sin(time / dot.period * Math.PI * 2 + dot.phase)) / 2;
  const halfWidth = 120;
  const spacing = 280;
  const angle = Math.PI / 5, sine = Math.sin(angle), cosine = Math.cos(angle);
  const amplitude = Math.min(96, Math.max(48, Math.min(viewportWidth, viewportHeight) * 0.1));
  const wavelength = Math.max(600, Math.min(viewportWidth, viewportHeight) * 1.5);
  const along = dot.x * cosine + dot.y * sine;
  const across = -dot.x * sine + dot.y * cosine;
  const curve = amplitude * Math.sin(along / wavelength * Math.PI * 2);
  const center = (viewportHeight * cosine - viewportWidth * sine) / 2;
  const offset = across - curve - center - time * 0.028;
  const distance = Math.abs(((offset + spacing / 2) % spacing + spacing) % spacing - spacing / 2);
  if (distance >= halfWidth) return 0;
  return ((1 + Math.cos(distance / halfWidth * Math.PI)) / 2) ** 2;
}

/** Theme-aware opacity reproduces the original light/dark ordering in both themes. */
export function portraitOpacity(dot: Dot, dark: boolean): number {
  const tone = Math.max(0, Math.min(1, dot.luminance));
  return Math.max(0, Math.min(1, dot.imageAlpha)) * (dark ? tone ** 1.5 : (1 - tone) ** 0.7);
}

/** Brief, shallow dips preserve the photo's tonal structure while it twinkles. */
export function portraitTwinkle(dot: Dot, time: number): number {
  const phase = (time / dot.period + dot.phase / (Math.PI * 2)) % 1;
  const dip = Math.max(0, 1 - Math.abs(phase - 0.5) / 0.07);
  return 1 - 0.14 * dip * dip * (3 - 2 * dip);
}

export function dotPosition(dot: Dot, progress: number): { x: number; y: number; amount: number } {
  if (!dot.selected) return { x: dot.x, y: dot.y, amount: 0 };
  const t = Math.max(0, Math.min(1, (progress - dot.delay) / (1 - dot.delay)));
  const amount = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const arc = Math.sin(Math.PI * amount) * dot.bend;
  return { x: dot.x + (dot.targetX - dot.x) * amount + arc, y: dot.y + (dot.targetY - dot.y) * amount - arc * 0.4, amount };
}
