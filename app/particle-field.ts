export type Bounds = { x: number; y: number; size: number };
type Segment = { x1: number; y1: number; x2: number; y2: number; length: number; weight: number; opacity: number };
type PortraitFocus = { x: number; y: number; radiusX: number; radiusY: number };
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
  // The larger mobile portrait needs enough real background dots to trace
  // continuous lines, including on short screens.
  const mobileSpacing = Math.max(7, Math.min(9, width / 45));
  const spacing = Math.max(width <= 600 ? mobileSpacing : 14, Math.sqrt(width * height / 14000));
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
export function sampleAvatar(pixels: Uint8ClampedArray, size: number, focus?: PortraitFocus): AvatarSample {
  const count = size * size;
  const luminance = new Float32Array(count);
  const focusEmphasis = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
    const alpha = pixels[i * 4 + 3] / 255;
    luminance[i] = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255 * alpha + 1 - alpha;
    if (focus) {
      const distance = Math.hypot(((i % size + 0.5) / size - focus.x) / focus.radiusX, ((Math.floor(i / size) + 0.5) / size - focus.y) / focus.radiusY);
      focusEmphasis[i] = Math.max(0, 1 - distance ** 4);
    }
  }
  // Identify the edge-connected light backdrop only to emphasize the silhouette.
  // This mask never supplies targets; every target still belongs to an edge.
  const backdrop = new Uint8Array(count), queue: number[] = [];
  const enqueue = (i: number) => {
    if (!backdrop[i] && luminance[i] > 0.93) { backdrop[i] = 1; queue.push(i); }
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
        if (!visited[next] && thin[next] > 0) { visited[next] = 1; component.push(next); }
      }
    }
    if (component.length >= 6) for (const index of component) edges[index] = 1;
  }
  // Dense local texture recedes so the face and silhouette can read first.
  const stride = size + 1, integral = new Uint32Array(stride * stride);
  for (let y = 0; y < size; y++) {
    let row = 0;
    for (let x = 0; x < size; x++) {
      row += edges[y * size + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const importanceAt = (x: number, y: number) => {
    const i = y * size + x;
    const left = Math.max(0, x - 4), right = Math.min(size, x + 5);
    const top = Math.max(0, y - 4), bottom = Math.min(size, y + 5);
    const nearby = integral[bottom * stride + right] - integral[top * stride + right] - integral[bottom * stride + left] + integral[top * stride + left];
    const crowding = Math.max(0, Math.min(1, (nearby / ((right - left) * (bottom - top)) - 0.14) / 0.22));
    const contrast = Math.min(1, (magnitude[i] / (maximum * 0.65)) ** 0.7);
    let silhouette = false;
    for (let dy = -2; dy <= 2 && !silhouette; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (x + dx >= 0 && x + dx < size && y + dy >= 0 && y + dy < size && backdrop[i + dy * size + dx]) silhouette = true;
    }
    const emphasis = focusEmphasis[i];
    return Math.min(1, Math.max((0.22 + contrast * 0.72) * (1 - crowding * 0.55), silhouette ? 0.92 : 0, emphasis * (0.72 + contrast * 0.28)));
  };
  const importance = new Float32Array(count);
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    if (edges[y * size + x]) importance[y * size + x] = importanceAt(x, y);
  }
  const segments: Segment[] = [];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x;
    if (!edges[i]) continue;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      if (!edges[i + dy * size + dx]) continue;
      // Do not draw a diagonal across an existing right-angle connection.
      if (dx && dy && (edges[i + dx] || edges[i + dy * size])) continue;
      const segmentLength = Math.hypot(dx, dy) / size;
      const salience = (importance[i] + importance[i + dy * size + dx]) / 2;
      segments.push({
        x1: (x + 0.5) / size, y1: (y + 0.5) / size,
        x2: (x + dx + 0.5) / size, y2: (y + dy + 0.5) / size,
        length: segmentLength, weight: 0.35 + 1.25 * salience ** 1.5,
        opacity: 0.18 + 0.78 * salience ** 0.85,
      });
    }
  }
  const contours = traceContours(segments, size);
  return { segments: contours, length: contours.reduce((sum, segment) => sum + segment.length, 0) };
}

/** Follow connected strokes before placing dots. Raster-order sampling breaks
 * neighboring contours into unrelated fragments when the dot budget is small. */
function traceContours(segments: Segment[], size: number): Segment[] {
  const vertex = (x: number, y: number) => Math.round(y * size - 0.5) * size + Math.round(x * size - 0.5);
  const adjacent = new Map<number, number[]>();
  segments.forEach((segment, index) => {
    for (const key of [vertex(segment.x1, segment.y1), vertex(segment.x2, segment.y2)]) {
      const links = adjacent.get(key) ?? [];
      links.push(index);
      adjacent.set(key, links);
    }
  });
  const visited = new Uint8Array(segments.length);
  const contours: Segment[] = [];
  const walk = (start: number, first: number) => {
    const stroke: Segment[] = [];
    let current = start, index = first;
    while (!visited[index]) {
      visited[index] = 1;
      const segment = segments[index];
      const forward = vertex(segment.x1, segment.y1) === current;
      const line = forward ? segment : { ...segment, x1: segment.x2, y1: segment.y2, x2: segment.x1, y2: segment.y1 };
      stroke.push(line);
      current = vertex(line.x2, line.y2);
      let next = -1, straightest = -0.3;
      for (const candidate of adjacent.get(current) ?? []) {
        if (visited[candidate]) continue;
        const other = segments[candidate];
        const ahead = vertex(other.x1, other.y1) === current;
        const dx = (ahead ? other.x2 : other.x1) - line.x2;
        const dy = (ahead ? other.y2 : other.y1) - line.y2;
        const alignment = ((line.x2 - line.x1) * dx + (line.y2 - line.y1) * dy) / line.length / other.length;
        if (alignment > straightest) { next = candidate; straightest = alignment; }
      }
      if (next < 0) break;
      index = next;
    }
    const length = stroke.reduce((sum, segment) => sum + segment.length, 0);
    const importance = stroke.reduce((sum, segment) => sum + segment.opacity * segment.length, 0) / length;
    // Remove whole tiny texture strokes, rather than making every line patchy.
    if (length * size < 7 && !(importance > 0.85 && length * size >= 3)) return;
    const salience = Math.max(0, Math.min(1, (importance - 0.18) / 0.78));
    const points = [{ x: stroke[0].x1, y: stroke[0].y1 }, ...stroke.map(segment => ({ x: segment.x2, y: segment.y2 }))];
    const smooth = points.map((point, i) => i === 0 || i === points.length - 1 ? point : {
      x: (points[i - 1].x + point.x * 2 + points[i + 1].x) / 4,
      y: (points[i - 1].y + point.y * 2 + points[i + 1].y) / 4,
    });
    for (let i = 1; i < smooth.length; i++) {
      const a = smooth[i - 1], b = smooth[i];
      const segmentLength = Math.hypot(b.x - a.x, b.y - a.y);
      if (!segmentLength) continue;
      contours.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, length: segmentLength, weight: 0.9 + salience * 0.3, opacity: 0.62 + salience * 0.36 });
    }
  };
  // Trace endpoints first, then any remaining closed loops and branches.
  for (const [key, links] of adjacent) if (links.length === 1 && !visited[links[0]]) walk(key, links[0]);
  segments.forEach((segment, index) => { if (!visited[index]) walk(vertex(segment.x1, segment.y1), index); });
  return contours;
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
  const weightedLengths = avatar.segments.map(segment => segment.length * segment.weight);
  const weightedLength = weightedLengths.reduce((sum, length) => sum + length, 0);
  let segmentIndex = 0, traversed = 0;
  for (let i = 0; i < selected.length; i++) {
    const distance = (i + 0.5) * weightedLength / selected.length;
    while (segmentIndex < avatar.segments.length - 1 && traversed + weightedLengths[segmentIndex] < distance) {
      traversed += weightedLengths[segmentIndex++];
    }
    const segment = avatar.segments[segmentIndex];
    const amount = (distance - traversed) / weightedLengths[segmentIndex];
    targets.push({ x: segment.x1 + (segment.x2 - segment.x1) * amount, y: segment.y1 + (segment.y2 - segment.y1) * amount, opacity: segment.opacity });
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
  return dot.opacity * (1 - 0.28 * dip * dip * (3 - 2 * dip));
}

export function dotPosition(dot: Dot, progress: number): { x: number; y: number; amount: number } {
  if (!dot.selected) return { x: dot.x, y: dot.y, amount: 0 };
  const t = Math.max(0, Math.min(1, (progress - dot.delay) / (1 - dot.delay)));
  const amount = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const arc = Math.sin(Math.PI * amount) * dot.bend;
  return { x: dot.x + (dot.targetX - dot.x) * amount + arc, y: dot.y + (dot.targetY - dot.y) * amount - arc * 0.4, amount };
}
