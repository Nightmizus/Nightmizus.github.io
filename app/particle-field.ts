export type Bounds = { x: number; y: number; size: number };
type Segment = { x1: number; y1: number; x2: number; y2: number; length: number; opacity?: number };
export type AvatarSample = { segments: Segment[]; length: number };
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
  opacity: number;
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
        choice: hash(seed + 19),
        selected: hash(seed + 19) < participation(x, y, bounds),
        targetX: x, targetY: y,
        opacity: 0.82,
        delay: (1 - participation(x, y, bounds)) * 0.22,
        bend: (hash(seed + 23) - 0.5) * bounds.size * 0.12,
      });
    }
  }
  return dots;
}

/** Thin image edges into contour segments; flat light AND dark areas stay empty. */
export function sampleAvatar(pixels: Uint8ClampedArray, size: number): AvatarSample {
  const count = size * size;
  const luminance = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
    const alpha = pixels[i * 4 + 3] / 255;
    luminance[i] = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255 * alpha + 1 - alpha;
  }
  // A small Gaussian blur suppresses JPEG texture before Sobel edge detection.
  const kernel = [1, 4, 6, 4, 1];
  const horizontal = new Float32Array(count), blurred = new Float32Array(count);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (let k = -2; k <= 2; k++) {
      horizontal[y * size + x] += luminance[y * size + Math.max(0, Math.min(size - 1, x + k))] * kernel[k + 2] / 16;
    }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (let k = -2; k <= 2; k++) {
      blurred[y * size + x] += horizontal[Math.max(0, Math.min(size - 1, y + k)) * size + x] * kernel[k + 2] / 16;
    }
  }
  const magnitude = new Float32Array(count), direction = new Uint8Array(count);
  let maximum = 0;
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x;
    const gx = -blurred[i - size - 1] + blurred[i - size + 1] - 2 * blurred[i - 1] + 2 * blurred[i + 1] - blurred[i + size - 1] + blurred[i + size + 1];
    const gy = -blurred[i - size - 1] - 2 * blurred[i - size] - blurred[i - size + 1] + blurred[i + size - 1] + 2 * blurred[i + size] + blurred[i + size + 1];
    magnitude[i] = Math.hypot(gx, gy) / 4;
    maximum = Math.max(maximum, magnitude[i]);
    direction[i] = (Math.round(Math.atan2(gy, gx) / (Math.PI / 4)) + 4) % 4;
  }
  // Non-maximum suppression makes each edge one pixel wide. Hysteresis keeps
  // faint connected details (hair, glasses) without scattering dots in flat areas.
  const high = Math.max(0.055, maximum * 0.18), low = high * 0.4;
  const thin = new Float32Array(count);
  const offsets = [1, size + 1, size, size - 1];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x, step = offsets[direction[i]], strength = magnitude[i];
    if (strength >= low && strength >= magnitude[i - step] && strength > magnitude[i + step]) thin[i] = strength;
  }
  const visited = new Uint8Array(count), edges = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (visited[i] || thin[i] < high) continue;
    const component = [i];
    visited[i] = 1;
    for (let head = 0; head < component.length; head++) {
      const current = component[head], x = current % size, y = Math.floor(current / size);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= size || y + dy < 0 || y + dy >= size) continue;
        const next = current + dy * size + dx;
        if (!visited[next] && thin[next] >= low) { visited[next] = 1; component.push(next); }
      }
    }
    if (component.length >= 6) for (const index of component) edges[index] = 1;
  }
  const segments: Segment[] = [];
  let length = 0;
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x;
    if (!edges[i]) continue;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      if (!edges[i + dy * size + dx]) continue;
      // Do not draw a diagonal across an existing right-angle connection.
      if (dx && dy && (edges[i + dx] || edges[i + dy * size])) continue;
      const segmentLength = Math.hypot(dx, dy) / size;
      // Opacity reflects local edge contrast only. It never affects which
      // edges survive, target locations, dot count, or the uniform spacing.
      const contrast = Math.min(1, (magnitude[i] + magnitude[i + dy * size + dx]) / (2 * maximum * 0.65));
      const opacity = 0.45 + 0.5 * contrast ** 0.65;
      segments.push({ x1: (x + 0.5) / size, y1: (y + 0.5) / size, x2: (x + dx + 0.5) / size, y2: (y + dy + 0.5) / size, length: segmentLength, opacity });
      length += segmentLength;
    }
  }
  return { segments, length };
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
  if (!dots.length || !avatar.segments.length || !avatar.length) return;
  // Longer contours need more dots, not larger dots. Widen the same smooth
  // distance falloff until enough existing background dots can join the lines.
  let reach = bounds.size * 1.25;
  const maximumReach = bounds.size * 2;
  const countAt = (radius: number) => dots.reduce((count, dot) => count + Number(dot.choice < participation(dot.x, dot.y, bounds, radius)), 0);
  // Keep a finite catchment so distant background dots remain, even on a small
  // screen where there are fewer dots than the full contour spacing calls for.
  const needed = Math.min(countAt(maximumReach), Math.max(countAt(reach), Math.ceil(avatar.length * bounds.size / (DOT_RADIUS * 2 + 0.7))));
  if (countAt(reach) < needed) {
    let lower = reach, upper = maximumReach;
    for (let i = 0; i < 20; i++) {
      const middle = (lower + upper) / 2;
      if (countAt(middle) < needed) lower = middle;
      else upper = middle;
    }
    reach = upper;
  }
  for (const dot of dots) {
    const chance = participation(dot.x, dot.y, bounds, reach);
    dot.selected = dot.choice < chance;
    dot.delay = (1 - chance) * 0.22;
    dot.targetX = dot.x;
    dot.targetY = dot.y;
  }
  const selected = dots.filter(dot => dot.selected);
  const targets: { x: number; y: number; opacity: number }[] = [];
  let segmentIndex = 0, traversed = 0;
  for (let i = 0; i < selected.length; i++) {
    const distance = (i + 0.5) * avatar.length / selected.length;
    while (segmentIndex < avatar.segments.length - 1 && traversed + avatar.segments[segmentIndex].length < distance) {
      traversed += avatar.segments[segmentIndex++].length;
    }
    const segment = avatar.segments[segmentIndex];
    const amount = (distance - traversed) / segment.length;
    targets.push({ x: segment.x1 + (segment.x2 - segment.x1) * amount, y: segment.y1 + (segment.y2 - segment.y1) * amount, opacity: segment.opacity ?? 0.82 });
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
    dot.opacity = target.opacity;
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

/** A brief, smooth dip keeps contour lines readable for most of each cycle. */
export function contourAlpha(dot: Dot, time: number): number {
  const phase = (time / dot.period + dot.phase / (Math.PI * 2)) % 1;
  const dip = Math.max(0, 1 - Math.abs(phase - 0.5) / 0.07);
  return dot.opacity * (1 - (0.48 / 0.82) * dip * dip * (3 - 2 * dip));
}

export function dotPosition(dot: Dot, progress: number): { x: number; y: number; amount: number } {
  if (!dot.selected) return { x: dot.x, y: dot.y, amount: 0 };
  const t = Math.max(0, Math.min(1, (progress - dot.delay) / (1 - dot.delay)));
  const amount = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const arc = Math.sin(Math.PI * amount) * dot.bend;
  return { x: dot.x + (dot.targetX - dot.x) * amount + arc, y: dot.y + (dot.targetY - dot.y) * amount - arc * 0.4, amount };
}

// Image mode has its own fixed CSS-pixel lattice. Particle supply never changes
// its pitch, the background grid, or the original contour's target positions.
export const PHOTO_SPACING = 3.2;
export type PhotoSample = { size: number; luminance: Float32Array; coverage: Float32Array };
export type PhotoDot = Dot & { darkOpacity: number; lightOpacity: number };

export function samplePhoto(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, size: number): PhotoSample {
  const luminance = new Float32Array(size * size), coverage = new Float32Array(size * size);
  for (let i = 0; i < luminance.length; i++) {
    luminance[i] = (pixels[i * 4] * 0.2126 + pixels[i * 4 + 1] * 0.7152 + pixels[i * 4 + 2] * 0.0722) / 255;
    coverage[i] = mask[i * 4] / 255 * pixels[i * 4 + 3] / 255;
  }
  return { size, luminance, coverage };
}

/** Preserve the contour dots; append only the missing image dots, offscreen. */
export function createPhotoDots(dots: Dot[], photo: PhotoSample, bounds: Bounds, width: number, height: number): PhotoDot[] {
  const targets: { x: number; y: number; darkOpacity: number; lightOpacity: number }[] = [];
  const read = (values: Float32Array, x: number, y: number) => {
    const px = Math.max(0, Math.min(photo.size - 1, x * photo.size - 0.5));
    const py = Math.max(0, Math.min(photo.size - 1, y * photo.size - 0.5));
    const x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(photo.size - 1, x0 + 1), y1 = Math.min(photo.size - 1, y0 + 1);
    const top = values[y0 * photo.size + x0] * (1 - px + x0) + values[y0 * photo.size + x1] * (px - x0);
    const bottom = values[y1 * photo.size + x0] * (1 - px + x0) + values[y1 * photo.size + x1] * (px - x0);
    return top * (1 - py + y0) + bottom * (py - y0);
  };
  for (let y = PHOTO_SPACING / 2; y < bounds.size; y += PHOTO_SPACING) {
    for (let x = PHOTO_SPACING / 2; x < bounds.size; x += PHOTO_SPACING) {
      const u = x / bounds.size, v = y / bounds.size;
      const coverage = read(photo.coverage, u, v);
      if (coverage < 0.5) continue;
      const luminance = read(photo.luminance, u, v);
      targets.push({ x: bounds.x + x, y: bounds.y + y, darkOpacity: coverage * luminance ** 1.5, lightOpacity: coverage * (1 - luminance) ** 0.7 });
    }
  }
  const result: PhotoDot[] = dots.map(dot => ({ ...dot, selected: false, targetX: dot.x, targetY: dot.y, darkOpacity: 0, lightOpacity: 0 }));
  // Use the same continuous distance falloff to leave distant background dots.
  // Existing contour particles get priority so they can morph into the image.
  const available = dots.map((dot, index) => ({ dot, index }))
    .filter(({ dot }) => dot.selected || dot.choice < participation(dot.x, dot.y, bounds, bounds.size * 2))
    .sort((a, b) => Number(b.dot.selected) - Number(a.dot.selected) || a.dot.choice - b.dot.choice)
    .slice(0, targets.length);
  const sources = available.map(({ index }) => index);
  const deficit = targets.length - sources.length;
  for (let i = 0; i < deficit; i++) {
    const seed = i + 1000003;
    const edge = Math.floor(hash(seed) * 4), along = hash(seed + 1);
    const margin = 32 + hash(seed + 2) * Math.max(width, height) * 0.35;
    const x = edge === 0 ? -margin : edge === 1 ? width + margin : along * width;
    const y = edge === 2 ? -margin : edge === 3 ? height + margin : along * height;
    sources.push(result.length);
    result.push({
      x, y, targetX: x, targetY: y,
      phase: hash(seed + 3) * Math.PI * 2, period: 2600 + hash(seed + 7) * 2800,
      peak: 0.25 + hash(seed + 11) * 0.19, choice: hash(seed + 19),
      selected: false, opacity: 0.82, darkOpacity: 0, lightOpacity: 0,
      delay: hash(seed + 17) * 0.18, bend: (hash(seed + 23) - 0.5) * bounds.size * 0.12,
    });
  }
  const sourceOrder = (index: number) => {
    const dot = dots[index];
    const x = dot?.selected ? dot.targetX : result[index].x;
    const y = dot?.selected ? dot.targetY : result[index].y;
    // Include the offscreen perimeter in the ordering, rather than clamping it
    // to the portrait rectangle and funneling all new particles to one corner.
    return spatialOrder((x + width * 0.4) / (width * 1.8), (y + height * 0.6) / (height * 2.2));
  };
  sources.sort((a, b) => sourceOrder(a) - sourceOrder(b));
  targets.sort((a, b) => spatialOrder((a.x - bounds.x) / bounds.size, (a.y - bounds.y) / bounds.size) - spatialOrder((b.x - bounds.x) / bounds.size, (b.y - bounds.y) / bounds.size));
  sources.forEach((index, i) => {
    const dot = result[index], target = targets[i];
    dot.selected = true;
    dot.targetX = target.x;
    dot.targetY = target.y;
    dot.darkOpacity = target.darkOpacity;
    dot.lightOpacity = target.lightOpacity;
  });
  return result;
}
