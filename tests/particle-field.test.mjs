import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/particle-field.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { assignAvatar, avatarBounds, contourAlpha, createDots, DOT_RADIUS, dotPosition, idlePulse, participation, sampleAvatar } =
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
      { x1: 0, y1: 0, x2: 1, y2: 0, length: 1, weight: 1, opacity: 0.82 },
      { x1: 1, y1: 0, x2: 1, y2: 1, length: 1, weight: 1, opacity: 0.82 },
      { x1: 1, y1: 1, x2: 0, y2: 1, length: 1, weight: 1, opacity: 0.82 },
      { x1: 0, y1: 1, x2: 0, y2: 0, length: 1, weight: 1, opacity: 0.82 },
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
      assert.ok(segment.opacity > 0 && segment.opacity <= 1 && segment.weight > 0);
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
  const segments = Array.from({ length: 32 }, (_, i) => ({ x1: 0, y1: (i + 0.5) / 32, x2: 1, y2: (i + 0.5) / 32, length: 1, weight: 1, opacity: 0.82 }));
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

test("a single straight idle band moves slowly down the screen; random mode stays independent", () => {
  const dot = { x: 150, y: 200, phase: 0, period: 4000 };
  assert.equal(idlePulse(dot, 0, true, 800), 1);
  assert.equal(idlePulse({ ...dot, x: 1400, phase: 2 }, 0, true, 800), 1, "all columns share the same horizontal wavefront");
  assert.ok(idlePulse(dot, 1000, true, 800) > 0.7, "the band moves gently over one second");
  assert.equal(idlePulse({ ...dot, y: 424 }, 8000, true, 800), 1, "the crest moves down 224 pixels over eight seconds");
  assert.equal(idlePulse(dot, 8000, true, 800), 0, "no repeated wave crests remain behind the band");
  assert.equal(idlePulse({ ...dot, y: 600 }, 0, true, 800), 0);
  assert.ok(Math.abs(idlePulse(dot, 1040 / 0.028, true, 800) - 1) < 1e-8, "the single band loops after clearing the viewport");
  assert.notEqual(idlePulse(dot, 0, false, 800), idlePulse({ ...dot, phase: 2 }, 0, false, 800));
});

test("important contours receive more dots and brighter base opacity than secondary lines", () => {
  const bounds = avatarBounds(1024, 768), dots = createDots(1024, 768, bounds);
  const count = dots.length;
  assignAvatar(dots, { length: 2, segments: [
    { x1: 0, y1: 0.25, x2: 1, y2: 0.25, length: 1, weight: 2, opacity: 0.95 },
    { x1: 0, y1: 0.75, x2: 1, y2: 0.75, length: 1, weight: 0.5, opacity: 0.3 },
  ] }, bounds);
  const main = dots.filter(dot => dot.selected && dot.opacity === 0.95);
  const secondary = dots.filter(dot => dot.selected && dot.opacity === 0.3);
  assert.ok(Math.abs(main.length / secondary.length - 4) < 0.02);
  assert.equal(main.length + secondary.length, dots.filter(dot => dot.selected).length);
  assert.equal(dots.length, count);
  for (const dot of main) assert.equal(dot.targetY, bounds.y + bounds.size * 0.25);
  for (const dot of secondary) assert.equal(dot.targetY, bounds.y + bounds.size * 0.75);
});

test("twinkling preserves each contour dot's own opacity with only brief dips", () => {
  for (const opacity of [0.3, 0.6, 0.95]) {
    const dot = { phase: 0, period: 4000, opacity };
    const values = Array.from({ length: 1000 }, (_, i) => contourAlpha(dot, i * 4));
    assert.ok(Math.min(...values) >= opacity * 0.42 - 1e-8 && Math.min(...values) < opacity * 0.5);
    assert.equal(Math.max(...values), opacity);
    assert.ok(values.filter(value => value === opacity).length >= 850);
    assert.ok(values.filter(value => value < opacity * 0.7).length < 100);
  }
});
