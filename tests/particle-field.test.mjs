import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/particle-field.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { avatarBounds, createDots, createPhotoDots, dotPosition, idlePulse, participation, PHOTO_SPACING, portraitPulse, samplePhoto } =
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

test("wider idle waves stay curved, tilted, and slow; random mode stays independent", () => {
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
  assert.ok(column.filter((value, i) => value > 0.999 && value > column[i - 1] && value >= column[i + 1]).length >= 2, "the wider waves still repeat across the viewport");
  assert.ok(idlePulse({ ...dot, x: 648, y: rows[2] }, 17000, true, 1440, 900) > 0.999, "the next crest takes 1.7 times longer at the same 28 px/s speed");
  assert.equal(idlePulse({ ...dot, x: 648, y: rows[2] }, 10000, true, 1440, 900), 0, "the old ten-second crest is now between waves");
  assert.equal(idlePulse({ ...dot, x: 648, y: rows[2] }, 8500, true, 1440, 900), 0, "adjacent waves retain a clear trough");
  assert.notEqual(idlePulse(dot, 0, false, 1440, 900), idlePulse({ ...dot, phase: 2 }, 0, false, 1440, 900));
});

test("portrait dots have a short dim interval and stay bright for most of each cycle", () => {
  const dot = { phase: 0, period: 4000 };
  const values = Array.from({ length: 1000 }, (_, i) => portraitPulse(dot, i * 32));
  assert.ok(Math.min(...values) >= 0.34 / 0.82 - 1e-8 && Math.min(...values) < 0.5);
  assert.equal(Math.max(...values), 1);
  assert.ok(values.filter(value => value === 1).length >= 850);
  assert.ok(values.filter(value => value < 0.6 / 0.82).length < 100);
  assert.equal(portraitPulse(dot, 4000), 1, "the previous dim point is now in the long bright interval");
  assert.ok(portraitPulse(dot, 16000) < 0.5, "the cycle is four times the previous eight seconds");
  assert.equal(portraitPulse(dot, 32000), 1);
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

test("supplemental particles start outside, reach the image, and return outside without mutating background dots", () => {
  const width = 390, height = 844, bounds = avatarBounds(width, height);
  const dots = createDots(width, height, bounds);
  const original = structuredClone(dots);
  const result = createPhotoDots(dots, photoFixture(), bounds, width, height);
  assert.deepEqual(dots, original, "original background origins are preserved");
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
  assert.deepEqual(createPhotoDots(dots, photoFixture(), bounds, width, height), result, "rebuilding does not accumulate particles");
});

test("neighboring particles travel independently instead of moving in image tiles", () => {
  const width = 1440, height = 900, bounds = avatarBounds(width, height);
  const background = createDots(width, height, bounds);
  const dots = createPhotoDots(background, photoFixture(), bounds, width, height);
  const selected = new Map(dots.slice(0, background.length).filter(dot => dot.selected).map(dot => [`${dot.x},${dot.y}`, dot]));
  let pairs = 0, clustered = 0, synchronized = 0;
  for (const dot of selected.values()) {
    const neighbor = selected.get(`${dot.x + 14},${dot.y}`);
    if (!neighbor) continue;
    pairs++;
    if (Math.hypot(dot.targetX - neighbor.targetX, dot.targetY - neighbor.targetY) < bounds.size * 0.08) clustered++;
    if (Math.abs(dot.delay - neighbor.delay) < 0.01) synchronized++;
  }
  assert.ok(pairs > 1000);
  assert.ok(clustered / pairs < 0.1, "adjacent source points disperse across the image instead of carrying a tile");
  assert.ok(synchronized / pairs < 0.2, "neighbors do not all start and stop together");
  for (const dot of dots.filter(dot => dot.selected)) {
    const start = dotPosition(dot, 0), end = dotPosition(dot, 1);
    assert.equal(start.x, dot.x); assert.equal(start.y, dot.y);
    assert.ok(Math.abs(end.x - dot.targetX) < 1e-8 && Math.abs(end.y - dot.targetY) < 1e-8, "independent paths preserve the final image exactly");
  }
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
