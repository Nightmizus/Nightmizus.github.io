import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/particle-field.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { avatarBounds, containRect, createPhotoDots, dotPosition, ENTRY_DURATION_MS, MAX_SAMPLE_SIZE, PHOTO_SPACING, portraitPulse, samplePhoto } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("portrait dots have a short dim interval and stay bright for most of each cycle", () => {
  const dot = { phase: 0, period: 4000 };
  const values = Array.from({ length: 1000 }, (_, i) => portraitPulse(dot, i * 16));
  assert.ok(Math.min(...values) >= 0.34 / 0.82 - 1e-8 && Math.min(...values) < 0.5);
  assert.equal(Math.max(...values), 1);
  assert.ok(values.filter(value => value === 1).length >= 850);
  assert.ok(values.filter(value => value < 0.6 / 0.82).length < 100);
  assert.equal(portraitPulse(dot, 4000), 1, "the portrait stays bright between dips");
  assert.ok(portraitPulse(dot, 8000) < 0.5, "the dim point arrives halfway through the sixteen-second cycle");
  assert.equal(portraitPulse(dot, 16000), 1);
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

test("every portrait dot starts outside the viewport, assembles cleanly on a fixed lattice, and flies directly offscreen", () => {
  const sample = photoFixture();
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const bounds = avatarBounds(width, height);
    const dots = createPhotoDots(sample, bounds, width, height);
    assert.deepEqual(dots, createPhotoDots(sample, bounds, width, height), "generation is deterministic");
    assert.ok(dots.length > 1000);

    let left = 0, right = 0, top = 0, bottom = 0;
    for (const dot of dots) {
      const outside = dot.x < -20 || dot.y < -20 || dot.x > width + 20 || dot.y > height + 20;
      assert.ok(outside, "every particle home lies strictly outside the screen");
      if (dot.x < 0) left++;
      if (dot.x > width) right++;
      if (dot.y < 0) top++;
      if (dot.y > height) bottom++;

      const col = (dot.targetX - bounds.x) / PHOTO_SPACING - 0.5;
      const row = (dot.targetY - bounds.y) / PHOTO_SPACING - 0.5;
      assert.ok(Math.abs(col - Math.round(col)) < 1e-8);
      assert.ok(Math.abs(row - Math.round(row)) < 1e-8);
      const u = (dot.targetX - bounds.x) / bounds.size, v = (dot.targetY - bounds.y) / bounds.size;
      assert.ok(Math.hypot(u - 0.5, v - 0.5) < 0.43, "transparent corners never become a square portrait");
      assert.ok(dot.darkOpacity >= 0 && dot.darkOpacity <= 1 && dot.lightOpacity >= 0 && dot.lightOpacity <= 1);

      const offscreen = dotPosition(dot, 0);
      assert.equal(offscreen.x, dot.x);
      assert.equal(offscreen.y, dot.y);
      assert.equal(offscreen.amount, 0);

      const formed = dotPosition(dot, 1);
      assert.ok(Math.abs(formed.x - dot.targetX) < 1e-8 && Math.abs(formed.y - dot.targetY) < 1e-8);
      assert.equal(formed.amount, 1);
    }

    assert.ok(left > 0 && right > 0 && top > 0 && bottom > 0, "particles disperse off all four screen edges");
  }
});

test("opening entry is fast and arrives mostly within the first half of the duration", () => {
  assert.ok(ENTRY_DURATION_MS <= 1000, "entry duration stays under one second");
  const bounds = avatarBounds(1440, 900);
  const dots = createPhotoDots(photoFixture(), bounds, 1440, 900);
  const meanEarly =
    dots.reduce((sum, dot) => sum + dotPosition(dot, 0.35).amount, 0) / dots.length;
  assert.ok(meanEarly > 0.55, "ease-out entry brings most dots into view quickly");
});

test("neighboring portrait dots fly independently instead of moving in blocks", () => {
  const width = 1440, height = 900, bounds = avatarBounds(width, height);
  const dots = createPhotoDots(photoFixture(), bounds, width, height);
  let pairs = 0, clustered = 0, synchronized = 0;
  for (let i = 1; i < dots.length; i++) {
    const prev = dots[i - 1], curr = dots[i];
    if (Math.abs(prev.targetY - curr.targetY) > 1e-6 || Math.abs(curr.targetX - prev.targetX - PHOTO_SPACING) > 1e-6) continue;
    pairs++;
    if (Math.hypot(prev.x - curr.x, prev.y - curr.y) < bounds.size * 0.2) clustered++;
    if (Math.abs(prev.delay - curr.delay) < 0.01) synchronized++;
  }
  assert.ok(pairs > 1000);
  assert.ok(clustered / pairs < 0.15, "adjacent portrait dots fly off to independent offscreen origins");
  assert.ok(synchronized / pairs < 0.2, "neighbors leave and arrive at staggered times");
});

test("image mode uses luminance only for opacity, retaining both pale and dark foreground", () => {
  const sample = photoFixture(), bounds = { x: 0, y: 0, size: 160 };
  const dots = createPhotoDots(sample, bounds, 400, 400);
  const left = dots.filter(dot => dot.targetX < 60), right = dots.filter(dot => dot.targetX > 100);
  const mean = (items, field) => items.reduce((sum, dot) => sum + dot[field], 0) / items.length;
  assert.ok(mean(left, "lightOpacity") > mean(right, "lightOpacity"));
  assert.ok(mean(left, "darkOpacity") < mean(right, "darkOpacity"));
  const blank = { ...sample, coverage: new Float32Array(sample.size * sample.size) };
  assert.deepEqual(createPhotoDots(blank, bounds, 400, 400), []);
});

test("containRect preserves aspect ratio and caps oversized images", () => {
  assert.deepEqual(containRect(400, 400), { size: 400, x: 0, y: 0, width: 400, height: 400 });
  assert.deepEqual(containRect(800, 400, 400), { size: 400, x: 0, y: 100, width: 400, height: 200 });
  assert.deepEqual(containRect(300, 600, 400), { size: 400, x: 100, y: 0, width: 200, height: 400 });
  const capped = containRect(4000, 2000);
  assert.equal(capped.size, MAX_SAMPLE_SIZE);
  assert.equal(capped.width, MAX_SAMPLE_SIZE);
  assert.equal(capped.height, MAX_SAMPLE_SIZE / 2);
});

test("samplePhoto without explicit mask preserves alpha cutouts", () => {
  const size = 48;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const inside = Math.hypot(x - size / 2, y - size / 2) < size * 0.35;
    pixels[i] = 180;
    pixels[i + 1] = 180;
    pixels[i + 2] = 180;
    pixels[i + 3] = inside ? 255 : 0;
  }
  const sample = samplePhoto(pixels, null, size);
  assert.equal(sample.coverage[0], 0);
  assert.equal(sample.coverage[(size / 2) * size + (size / 2)], 1);
});

test("samplePhoto without explicit mask removes uniform light or dark backgrounds", () => {
  for (const [bg, fg] of [[252, 40], [12, 220]]) {
    const size = 48;
    const pixels = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const inside = Math.hypot(x - size / 2, y - size / 2) < size * 0.3;
      const v = inside ? fg : bg;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = v;
      pixels[i + 3] = 255;
    }
    const sample = samplePhoto(pixels, undefined, size);
    assert.equal(sample.coverage[0], 0, `corner background (${bg}) is removed`);
    assert.equal(sample.coverage[(size / 2) * size + (size / 2)], 1, `center subject (${fg}) is kept`);
  }
});

test("samplePhoto without explicit mask retains full-bleed multi-color scenes with soft corners", () => {
  const size = 64;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    pixels[i] = Math.round((x / (size - 1)) * 255);
    pixels[i + 1] = Math.round((y / (size - 1)) * 255);
    pixels[i + 2] = Math.round(((x + y) / (2 * (size - 1))) * 255);
    pixels[i + 3] = 255;
  }
  const sample = samplePhoto(pixels, null, size);
  assert.equal(sample.coverage[(size / 2) * size + (size / 2)], 1, "center of full-bleed photo stays opaque");
  assert.ok(sample.coverage[0] < 0.2, "outer corner feathers smoothly");
});
