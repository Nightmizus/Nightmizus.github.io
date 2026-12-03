import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/particle-field.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { assignAvatar, avatarBounds, contourAlpha, createDots, createPhotoDots, DOT_RADIUS, dotPosition, idlePulse, participation, PHOTO_SPACING, sampleAvatar, samplePhoto } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("participation includes the whole portrait and falls smoothly with distance", () => {
  const bounds = { x: 200, y: 100, size: 300 };
  for (const [x, y] of [[200, 100], [500, 400], [350, 250]]) {
    assert.equal(participation(x, y, bounds), 1);
  }
  let previous = 1;
  for (let offset = 1; offset <= 400; offset++) {
    const current = participation(500 + offset, 250, bounds);
    assert.ok(current <= previous && current >= 0);
    assert.ok(previous - current < 0.007, "no abrupt probability bands");
    previous = current;
  }
  assert.equal(previous, 0);
});

test("every point inside is selected, and distant points remain at home", () => {
  const bounds = avatarBounds(1440, 900);
  const dots = createDots(1440, 900, bounds);
  assert.deepEqual(dots, createDots(1440, 900, bounds));
  assert.ok(dots.length > 6000);
  let inside = 0, distant = 0;
  for (const dot of dots) {
    const p = participation(dot.x, dot.y, bounds);
    if (p === 1) { assert.equal(dot.selected, true); inside++; }
    if (p === 0) { assert.equal(dot.selected, false); distant++; }
  }
  assert.ok(inside > 1000 && distant > 0);
});

test("the same selected dots form the avatar and return to their exact origins", () => {
  const bounds = avatarBounds(1024, 768);
  const dots = createDots(1024, 768, bounds);
  const origins = dots.map(dot => ({ x: dot.x, y: dot.y }));
  const count = dots.length;
  const avatar = {
    length: 4,
    segments: [
      { x1: 0, y1: 0, x2: 1, y2: 0, length: 1 },
      { x1: 1, y1: 0, x2: 1, y2: 1, length: 1 },
      { x1: 1, y1: 1, x2: 0, y2: 1, length: 1 },
      { x1: 0, y1: 1, x2: 0, y2: 0, length: 1 },
    ],
  };
  assignAvatar(dots, avatar, bounds);
  assert.equal(dots.length, count);
  const targets = new Set();
  dots.forEach((dot, index) => {
    assert.deepEqual({ x: dot.x, y: dot.y }, origins[index]);
    const home = dotPosition(dot, 0);
    assert.equal(home.x, dot.x);
    assert.equal(home.y, dot.y);
    if (dot.selected) {
      const formed = dotPosition(dot, 1);
      assert.ok(Math.abs(formed.x - dot.targetX) < 1e-6);
      assert.ok(Math.abs(formed.y - dot.targetY) < 1e-6);
      assert.ok(formed.x >= bounds.x && formed.x <= bounds.x + bounds.size);
      assert.ok(formed.y >= bounds.y && formed.y <= bounds.y + bounds.size);
      const u = (formed.x - bounds.x) / bounds.size, v = (formed.y - bounds.y) / bounds.size;
      assert.ok(Math.min(u, v, 1 - u, 1 - v) < 1e-6, "targets are on contour lines, never inside the shape");
      targets.add(`${dot.targetX},${dot.targetY}`);
    } else {
      assert.deepEqual(dotPosition(dot, 0.5), home);
      assert.deepEqual(dotPosition(dot, 1), home);
    }
  });
  assert.equal(targets.size, dots.filter(dot => dot.selected).length);
});

test("contour extraction leaves both dark and light flat interiors empty", () => {
  const size = 64;
  for (const inverted of [false, true]) {
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const inside = x >= 16 && x < 48 && y >= 16 && y < 48;
      const value = inside !== inverted ? 0 : 255;
      const index = (y * size + x) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = value;
    }
    const avatar = sampleAvatar(pixels, size);
    assert.ok(avatar.segments.length > 100);
    for (const segment of avatar.segments) {
      for (const [x, y] of [[segment.x1 * size, segment.y1 * size], [segment.x2 * size, segment.y2 * size]]) {
        assert.ok(Math.min(Math.abs(x - 16), Math.abs(x - 48), Math.abs(y - 16), Math.abs(y - 48)) < 2);
      }
    }
    assert.ok(avatar.length > 1.8 && avatar.length < 2.2, "a single thin boundary, not a filled mask");
  }
});

test("long contours recruit more nearby background dots without adding particles", () => {
  const bounds = avatarBounds(1440, 900);
  const dots = createDots(1440, 900, bounds);
  const before = dots.filter(dot => dot.selected);
  const oldCount = dots.filter(dot => dot.choice < participation(dot.x, dot.y, bounds, bounds.size * 0.85)).length;
  assert.ok(before.length > oldCount, "the default gathering area is wider than the filled portrait's");
  const segments = Array.from({ length: 32 }, (_, i) => ({ x1: 0, y1: (i + 0.5) / 32, x2: 1, y2: (i + 0.5) / 32, length: 1 }));
  const count = dots.length;
  assignAvatar(dots, { segments, length: 32 }, bounds);
  const after = dots.filter(dot => dot.selected);
  assert.ok(after.length > before.length);
  assert.ok(before.every(dot => dot.selected), "all originally participating dots still join");
  assert.equal(dots.length, count);
  const available = dots.filter(dot => dot.choice < participation(dot.x, dot.y, bounds, bounds.size * 2)).length;
  assert.ok(after.length >= Math.min(available, Math.ceil(32 * bounds.size / (DOT_RADIUS * 2 + 0.7))));
  assert.ok(after.length < count, "distant background dots remain when the contour needs more than nearby dots can supply");
  for (const dot of after) {
    const row = (dot.targetY - bounds.y) / bounds.size * 32 - 0.5;
    assert.ok(Math.abs(row - Math.round(row)) < 1e-8);
  }
});

test("blank or transparent images produce no contours and leave dots alone", () => {
  for (const value of [0, 255]) {
    const pixels = new Uint8ClampedArray(32 * 32 * 4).fill(value);
    const avatar = sampleAvatar(pixels, 32);
    assert.deepEqual(avatar, { segments: [], length: 0 });
    const bounds = avatarBounds(1024, 768), dots = createDots(1024, 768, bounds);
    const before = structuredClone(dots);
    assignAvatar(dots, avatar, bounds);
    assert.deepEqual(dots, before);
  }
});

test("closely spaced idle waves stay curved, tilted, and slow; random mode stays independent", () => {
  const dot = { x: 150, y: 200, phase: 0, period: 4000 };
  const crest = (x, time = 0, near = 200) => {
    let bestY = 0, maximum = 0;
    for (let y = Math.max(0, near - 100); y < Math.min(900, near + 100); y++) {
      const pulse = idlePulse({ ...dot, x, y }, time, true, 1440, 900);
      if (pulse > maximum) { maximum = pulse; bestY = y; }
    }
    assert.ok(maximum > 0.999);
    return bestY;
  };
  const rows = [];
  let trackedY = 200;
  for (let x = 216; x <= 1080; x += 24) {
    trackedY = crest(x, 0, trackedY);
    if (x % 216 === 0) rows.push(trackedY);
  }
  assert.ok(rows[4] - rows[0] > 200, "the wave crosses the viewport diagonally");
  assert.ok(rows.some((y, i) => Math.abs(y - (rows[0] + (rows[4] - rows[0]) * i / 4)) > 30), "the crest visibly bends rather than following a straight line");
  const later = crest(648, 1000, rows[2]);
  assert.ok(later - rows[2] > 10 && later - rows[2] < 60, "the wave continues to move slowly");
  const column = Array.from({ length: 900 }, (_, y) => idlePulse({ ...dot, x: 648, y }, 0, true, 1440, 900));
  assert.ok(column.filter((value, i) => value > 0.999 && value > column[i - 1] && value >= column[i + 1]).length >= 2, "several waves are visible together instead of waiting for one to cross the entire viewport");
  assert.ok(idlePulse({ ...dot, x: 648, y: rows[2] }, 10000, true, 1440, 900) > 0.999, "the next crest arrives after ten seconds at the same slow speed");
  assert.equal(idlePulse({ ...dot, x: 648, y: rows[2] }, 5000, true, 1440, 900), 0, "adjacent waves retain a clear trough");
  assert.notEqual(idlePulse(dot, 0, false, 1440, 900), idlePulse({ ...dot, phase: 2 }, 0, false, 1440, 900));
});

test("contour dots have a short dim interval and stay bright for most of each cycle", () => {
  const dot = { phase: 0, period: 4000, opacity: 0.82 };
  const values = Array.from({ length: 1000 }, (_, i) => contourAlpha(dot, i * 4));
  assert.ok(Math.min(...values) >= 0.34 - 1e-8 && Math.min(...values) < 0.4);
  assert.equal(Math.max(...values), 0.82);
  assert.ok(values.filter(value => value === 0.82).length >= 850);
  assert.ok(values.filter(value => value < 0.6).length < 100);
});

test("changing opacity never changes particle selection, target geometry or spacing", () => {
  const bounds = avatarBounds(390, 844);
  const base = { length: 4, segments: [
    { x1: 0, y1: 0, x2: 1, y2: 0, length: 1 },
    { x1: 1, y1: 0, x2: 1, y2: 1, length: 1 },
    { x1: 1, y1: 1, x2: 0, y2: 1, length: 1 },
    { x1: 0, y1: 1, x2: 0, y2: 0, length: 1 },
  ] };
  const first = createDots(390, 844, bounds), second = createDots(390, 844, bounds);
  assignAvatar(first, base, bounds);
  assignAvatar(second, { ...base, segments: base.segments.map((segment, i) => ({ ...segment, opacity: 0.45 + i * 0.15 })) }, bounds);
  const geometry = dots => dots.map(({ opacity, ...dot }) => { assert.ok(opacity > 0); return dot; });
  assert.deepEqual(geometry(second), geometry(first));
  const selected = second.filter(dot => dot.selected);
  assert.equal(new Set(selected.map(dot => dot.opacity)).size, 4);
  for (const dot of selected) {
    const brightTime = ((1 - dot.phase / (Math.PI * 2)) % 1) * dot.period;
    assert.ok(Math.abs(contourAlpha(dot, brightTime) - dot.opacity) < 1e-8);
  }
});

const photoFixture = () => {
  const size = 48;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  const mask = new Uint8ClampedArray(pixels.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = (y * size + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = Math.round(x / (size - 1) * 255);
    mask[index] = Math.hypot(x - size / 2, y - size / 2) < size * 0.4 ? 255 : 0;
  }
  return samplePhoto(pixels, mask, size);
};

test("image targets keep a fixed pitch and masked silhouette regardless of particle supply", () => {
  const sample = photoFixture();
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const bounds = avatarBounds(width, height);
    const supplied = createDots(width, height, bounds);
    const first = createPhotoDots(supplied, sample, bounds, width, height);
    const empty = createPhotoDots([], sample, bounds, width, height);
    const targets = dots => dots.filter(dot => dot.selected).map(({ targetX, targetY, darkOpacity, lightOpacity }) => ({ targetX, targetY, darkOpacity, lightOpacity })).sort((a, b) => a.targetX - b.targetX || a.targetY - b.targetY);
    assert.deepEqual(targets(first), targets(empty), "a shortage adds particles instead of changing the image lattice");
    assert.ok(first.length > supplied.length, "image needs supplemental dots");
    for (const dot of first.filter(dot => dot.selected)) {
      const col = (dot.targetX - bounds.x) / PHOTO_SPACING - 0.5;
      const row = (dot.targetY - bounds.y) / PHOTO_SPACING - 0.5;
      assert.ok(Math.abs(col - Math.round(col)) < 1e-8);
      assert.ok(Math.abs(row - Math.round(row)) < 1e-8);
      const u = (dot.targetX - bounds.x) / bounds.size, v = (dot.targetY - bounds.y) / bounds.size;
      assert.ok(Math.hypot(u - 0.5, v - 0.5) < 0.43, "transparent corners never become a square portrait");
      assert.ok(dot.darkOpacity >= 0 && dot.darkOpacity <= 1 && dot.lightOpacity >= 0 && dot.lightOpacity <= 1);
    }
  }
});

test("supplemental particles start outside, reach the image, and return outside without mutating contours", () => {
  const width = 390, height = 844, bounds = avatarBounds(width, height);
  const dots = createDots(width, height, bounds);
  assignAvatar(dots, { length: 1, segments: [{ x1: 0, y1: 0.5, x2: 1, y2: 0.5, length: 1, opacity: 0.6 }] }, bounds);
  const original = structuredClone(dots);
  const result = createPhotoDots(dots, photoFixture(), bounds, width, height);
  assert.deepEqual(dots, original, "image mode cannot change any contour particle");
  for (const [i, dot] of result.entries()) {
    if (i < dots.length) {
      assert.equal(dot.x, dots[i].x);
      assert.equal(dot.y, dots[i].y);
    } else {
      assert.ok(dot.x < 0 || dot.y < 0 || dot.x > width || dot.y > height);
      assert.equal(dot.selected, true);
      const home = dotPosition(dot, 0), formed = dotPosition(dot, 1);
      assert.equal(home.x, dot.x); assert.equal(home.y, dot.y);
      assert.ok(Math.abs(formed.x - dot.targetX) < 1e-8 && Math.abs(formed.y - dot.targetY) < 1e-8);
    }
  }
  assert.deepEqual(createPhotoDots(dots, photoFixture(), bounds, width, height), result, "repeated toggles do not accumulate particles");
});

test("image mode uses luminance only for opacity, retaining both pale and dark foreground", () => {
  const sample = photoFixture(), bounds = { x: 0, y: 0, size: 160 };
  const dots = createPhotoDots([], sample, bounds, 400, 400);
  const left = dots.filter(dot => dot.targetX < 60), right = dots.filter(dot => dot.targetX > 100);
  const mean = (dots, field) => dots.reduce((sum, dot) => sum + dot[field], 0) / dots.length;
  assert.ok(mean(left, "lightOpacity") > mean(right, "lightOpacity"));
  assert.ok(mean(left, "darkOpacity") < mean(right, "darkOpacity"));
  const blank = { ...sample, coverage: new Float32Array(sample.size * sample.size) };
  assert.deepEqual(createPhotoDots([], blank, bounds, 400, 400), []);
});
