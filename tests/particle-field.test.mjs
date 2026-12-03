import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/particle-field.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { assignAvatar, avatarBounds, portraitOpacity, portraitTwinkle, createDots, dotPosition, idlePulse, participation, sampleAvatar } =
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

const solid = (value, alpha = 255, size = 16) => {
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) pixels.set([value, value, value, alpha], i * 4);
  return sampleAvatar(pixels, size);
};

test("the same dots fill the complete photo and return to their exact origins", () => {
  const bounds = avatarBounds(1024, 768), dots = createDots(1024, 768, bounds);
  const origins = dots.map(dot => ({ x: dot.x, y: dot.y })), count = dots.length;
  assignAvatar(dots, solid(128), bounds);
  assert.equal(dots.length, count);
  const targets = new Set();
  let interior = 0;
  dots.forEach((dot, i) => {
    assert.deepEqual({ x: dot.x, y: dot.y }, origins[i]);
    const home = dotPosition(dot, 0);
    assert.equal(home.x, dot.x); assert.equal(home.y, dot.y);
    if (!dot.selected) { assert.deepEqual(dotPosition(dot, 1), home); return; }
    const formed = dotPosition(dot, 1);
    assert.ok(Math.abs(formed.x - dot.targetX) < 1e-6 && Math.abs(formed.y - dot.targetY) < 1e-6);
    const u = (formed.x - bounds.x) / bounds.size, v = (formed.y - bounds.y) / bounds.size;
    assert.ok(u > 0 && u < 1 && v > 0 && v < 1);
    if (u > 0.2 && u < 0.8 && v > 0.2 && v < 0.8) interior++;
    assert.ok(Math.abs(dot.luminance - 128 / 255) < 1e-6);
    assert.ok(Math.abs(dot.imageAlpha - 1) < 1e-6);
    targets.add(`${dot.targetX},${dot.targetY}`);
  });
  const selected = dots.filter(dot => dot.selected).length;
  assert.equal(targets.size, selected);
  assert.ok(interior > selected * 0.3, "flat interiors contain photo dots, not just outline dots");
  assert.ok(selected < dots.length, "distant dots remain in the background");
});

test("sampling preserves color luminance and source alpha without thresholding", () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 255,
    255, 0, 0, 128, 0, 255, 0, 0,
  ]);
  const sample = sampleAvatar(pixels, 2);
  for (const [i, expected] of [0, 1, 0.2126, 0.7152].entries()) assert.ok(Math.abs(sample.luminance[i] - expected) < 1e-6);
  assert.ok(Math.abs(sample.alpha[2] - 128 / 255) < 1e-6);
  assert.equal(sample.alpha[3], 0);
});

test("area sampling preserves gray averages instead of aliasing high-frequency texture", () => {
  const size = 16, pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const value = (x + y) % 2 ? 255 : 0;
    const i = (y * size + x) * 4;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  const bounds = { x: 0, y: 0, size: 100 };
  const dots = createDots(100, 100, bounds).slice(0, 4);
  assignAvatar(dots, sampleAvatar(pixels, size), bounds);
  assert.equal(dots.length, 4);
  for (const dot of dots) assert.ok(Math.abs(dot.luminance - 0.5) < 1e-6);
});

test("theme opacity represents black, white and continuous midtones in the correct order", () => {
  const make = luminance => ({ luminance, imageAlpha: 1 });
  assert.equal(portraitOpacity(make(0), true), 0);
  assert.equal(portraitOpacity(make(1), true), 1);
  assert.equal(portraitOpacity(make(0), false), 1);
  assert.equal(portraitOpacity(make(1), false), 0);
  for (let i = 1; i < 255; i++) {
    assert.ok(portraitOpacity(make(i / 255), true) > portraitOpacity(make((i - 1) / 255), true));
    assert.ok(portraitOpacity(make(i / 255), false) < portraitOpacity(make((i - 1) / 255), false));
  }
  assert.equal(portraitOpacity({ luminance: 1, imageAlpha: 0 }, true), 0);
  assert.equal(portraitOpacity({ luminance: 0, imageAlpha: 0 }, false), 0);
});

test("transparent images leave the field alone while solid images remain valid photos", () => {
  const bounds = avatarBounds(390, 844);
  const dots = createDots(390, 844, bounds), before = structuredClone(dots);
  assignAvatar(dots, solid(0, 0), bounds);
  assert.deepEqual(dots, before);
  for (const value of [0, 255]) {
    assignAvatar(dots, solid(value), bounds);
    const selected = dots.filter(dot => dot.selected);
    assert.ok(selected.length > 5000);
    assert.ok(selected.every(dot => Math.abs(dot.luminance - value / 255) < 1e-6));
  }
});

test("portrait twinkling makes brief shallow dips without destroying tonal contrast", () => {
  const dot = { phase: 0, period: 4000 };
  const values = Array.from({ length: 1000 }, (_, i) => portraitTwinkle(dot, i * 4));
  assert.ok(Math.min(...values) >= 0.86 - 1e-8 && Math.min(...values) < 0.9);
  assert.equal(Math.max(...values), 1);
  assert.ok(values.filter(value => value === 1).length >= 850);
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
