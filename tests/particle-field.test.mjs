import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/particle-field.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { assignAvatar, avatarBounds, createDots, dotPosition, participation, sampleAvatar } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("participation includes the whole portrait and falls smoothly with distance", () => {
  const bounds = { x: 200, y: 100, size: 300 };
  for (const [x, y] of [[200, 100], [500, 400], [350, 250]]) {
    assert.equal(participation(x, y, bounds), 1);
  }
  let previous = 1;
  for (let offset = 1; offset <= 300; offset++) {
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
  const avatar = { size: 16, luminance: new Float32Array(256).fill(0.6), mask: new Uint8Array(256).fill(1) };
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
      targets.add(`${dot.targetX},${dot.targetY}`);
    } else {
      assert.deepEqual(dotPosition(dot, 0.5), home);
      assert.deepEqual(dotPosition(dot, 1), home);
    }
  });
  assert.equal(targets.size, dots.filter(dot => dot.selected).length);
});

test("background removal preserves enclosed white details", () => {
  const pixels = new Uint8ClampedArray(5 * 5 * 4).fill(255);
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) {
    if (x === 2 && y === 2) continue;
    const index = (y * 5 + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = 80;
  }
  const avatar = sampleAvatar(pixels, 5);
  assert.equal(avatar.mask[0], 0);
  assert.equal(avatar.mask[12], 1);
  assert.equal(avatar.luminance[12], 1);
  assert.equal(avatar.mask.reduce((sum, value) => sum + value, 0), 9);
});
