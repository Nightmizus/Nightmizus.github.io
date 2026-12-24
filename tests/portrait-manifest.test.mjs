import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildInlinePortraitData,
  buildPortraitManifest,
  resolvePortraitFiles,
  syncPortraitManifest,
  syncPortraitManifestAsync,
} from "../scripts/portrait-manifest.mjs";

test("resolvePortraitFiles picks any single image and ignores docs and dotfiles", () => {
  assert.deepEqual(
    resolvePortraitFiles(["README.md", ".DS_Store", "notes.txt", "my-photo.webp"]),
    { imageFile: "my-photo.webp", maskFile: null },
  );
});

test("resolvePortraitFiles prefers portrait.<ext> over other images", () => {
  assert.deepEqual(
    resolvePortraitFiles(["alpha.jpg", "portrait.png", "zeta.webp"]),
    { imageFile: "portrait.png", maskFile: null },
  );
});

test("resolvePortraitFiles pairs <stem>-mask only with matching image and falls back to generic mask", () => {
  assert.deepEqual(
    resolvePortraitFiles(["mizu-avatar.jpg", "mizu-avatar-mask.png"]),
    { imageFile: "mizu-avatar.jpg", maskFile: "mizu-avatar-mask.png" },
  );
  // Replacing the image while leaving an old stem-specific mask behind must not apply the stale mask.
  assert.deepEqual(
    resolvePortraitFiles(["new-avatar.jpg", "mizu-avatar-mask.png"]),
    { imageFile: "new-avatar.jpg", maskFile: null },
  );
  assert.deepEqual(
    resolvePortraitFiles(["new-avatar.png", "mask.png"]),
    { imageFile: "new-avatar.png", maskFile: "mask.png" },
  );
});

test("syncPortraitManifest writes versioned encoded URLs and updates when the image changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "portrait-manifest-"));
  try {
    mkdirSync(join(dir, "public", "portrait"), { recursive: true });
    mkdirSync(join(dir, "app"), { recursive: true });

    writeFileSync(join(dir, "public", "portrait", "主页 头像.png"), Buffer.from("image-v1"));
    const first = syncPortraitManifest(dir);
    assert.match(first.src, /^\/portrait\/%E4%B8%BB%E9%A1%B5%20%E5%A4%B4%E5%83%8F\.png\?v=[0-9a-f]{8}$/);
    assert.equal(first.maskSrc, null);
    assert.equal(first.iconSrc, first.src);

    // Replacing contents under the exact same filename changes the version hash for cache busting.
    writeFileSync(join(dir, "public", "portrait", "主页 头像.png"), Buffer.from("image-v2"));
    const second = syncPortraitManifest(dir);
    assert.notEqual(second.src, first.src);

    const written = JSON.parse(readFileSync(join(dir, "app", "portrait.generated.json"), "utf8"));
    assert.deepEqual(written, second);

    // Empty portrait directory falls back cleanly without failing.
    rmSync(join(dir, "public", "portrait", "主页 头像.png"));
    assert.deepEqual(buildPortraitManifest(dir), {
      src: null,
      maskSrc: null,
      iconSrc: "/favicon.svg",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("buildInlinePortraitData produces a compact PNG data URI for the real portrait and sync preserves it", async () => {
  const inlineSrc = await buildInlinePortraitData(
    join(process.cwd(), "public", "portrait", "mizu-avatar.jpg"),
    join(process.cwd(), "public", "portrait", "mizu-avatar-mask.png"),
  );
  assert.ok(inlineSrc && inlineSrc.startsWith("data:image/png;base64,"));
  assert.ok(inlineSrc.length < 20000, "inline portrait stays compact for direct HTML embedding");

  const manifest = await syncPortraitManifestAsync(process.cwd());
  assert.equal(manifest.inlineSrc, inlineSrc);
  const syncResult = syncPortraitManifest(process.cwd());
  assert.equal(syncResult.inlineSrc, inlineSrc, "syncPortraitManifest preserves precomputed inlineSrc");
});
