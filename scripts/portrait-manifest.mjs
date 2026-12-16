import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SUPPORTED_IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".svg",
];

const EXTENSION_SET = new Set(SUPPORTED_IMAGE_EXTENSIONS);
const MASK_PATTERN = /(?:^mask$|[-_]mask$)/i;

function isSupportedImage(filename) {
  if (!filename || filename.startsWith(".")) return false;
  return EXTENSION_SET.has(extname(filename).toLowerCase());
}

function stemOf(filename) {
  return basename(filename, extname(filename));
}

function isMaskFile(filename) {
  return MASK_PATTERN.test(stemOf(filename));
}

function compareNames(a, b) {
  return a.localeCompare(b, "en", { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * Resolve the active homepage portrait image and optional mask from filenames
 * inside `public/portrait/`.
 *
 * Priority:
 * 1. A file whose stem is `portrait` (case-insensitive), if present.
 * 2. Otherwise the first non-mask image sorted alphabetically.
 *
 * Mask priority (optional):
 * 1. `<imageStem>-mask.<ext>` or `<imageStem>_mask.<ext>` (case-insensitive).
 * 2. Generic `mask.<ext>` (case-insensitive).
 * 3. `null` (client auto-extracts coverage from alpha / uniform background / vignette).
 */
export function resolvePortraitFiles(entries) {
  const images = [];
  const masks = [];

  for (const entry of entries) {
    if (!isSupportedImage(entry)) continue;
    if (isMaskFile(entry)) masks.push(entry);
    else images.push(entry);
  }

  images.sort(compareNames);
  masks.sort(compareNames);

  if (images.length === 0) {
    return { imageFile: null, maskFile: null };
  }

  const preferred = images.find((file) => stemOf(file).toLowerCase() === "portrait");
  const imageFile = preferred ?? images[0];
  const imageStemLower = stemOf(imageFile).toLowerCase();

  const pairedMask = masks.find((file) => {
    const maskStem = stemOf(file).toLowerCase();
    return maskStem === `${imageStemLower}-mask` || maskStem === `${imageStemLower}_mask`;
  });
  const genericMask = masks.find((file) => stemOf(file).toLowerCase() === "mask");

  return {
    imageFile,
    maskFile: pairedMask ?? genericMask ?? null,
  };
}

function versionedUrl(prefix, filename, filePath) {
  const hash = createHash("sha256").update(readFileSync(filePath)).digest("hex").slice(0, 8);
  return `${prefix}/${encodeURIComponent(filename)}?v=${hash}`;
}

export function buildPortraitManifest(rootDir = process.cwd()) {
  const publicDir = resolve(rootDir, "public");
  const portraitDir = join(publicDir, "portrait");

  if (existsSync(portraitDir)) {
    const entries = readdirSync(portraitDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);
    const { imageFile, maskFile } = resolvePortraitFiles(entries);

    if (imageFile) {
      const src = versionedUrl("/portrait", imageFile, join(portraitDir, imageFile));
      const maskSrc = maskFile
        ? versionedUrl("/portrait", maskFile, join(portraitDir, maskFile))
        : null;
      return { src, maskSrc, iconSrc: src };
    }
  }

  // Legacy fallback if files were left directly in public/
  const legacyImage = join(publicDir, "mizu-avatar.jpg");
  if (existsSync(legacyImage)) {
    const legacyMask = join(publicDir, "mizu-avatar-mask.png");
    const src = versionedUrl("", "mizu-avatar.jpg", legacyImage);
    const maskSrc = existsSync(legacyMask)
      ? versionedUrl("", "mizu-avatar-mask.png", legacyMask)
      : null;
    return { src, maskSrc, iconSrc: src };
  }

  return {
    src: null,
    maskSrc: null,
    iconSrc: "/favicon.svg",
  };
}

export function syncPortraitManifest(rootDir = process.cwd()) {
  const manifest = buildPortraitManifest(rootDir);
  const outputPath = resolve(rootDir, "app", "portrait.generated.json");
  const nextContent = `${JSON.stringify(manifest, null, 2)}\n`;

  const currentContent = existsSync(outputPath) ? readFileSync(outputPath, "utf8") : null;
  if (currentContent !== nextContent) {
    writeFileSync(outputPath, nextContent, "utf8");
  }
  return manifest;
}

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const manifest = syncPortraitManifest();
  console.log(
    `[portrait] src=${manifest.src ?? "none"} mask=${manifest.maskSrc ?? "auto"} icon=${manifest.iconSrc}`,
  );
}
