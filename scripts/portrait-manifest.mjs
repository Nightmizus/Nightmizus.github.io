import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

export const SUPPORTED_IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".svg",
];

export const INLINE_PORTRAIT_SIZE = 128;
const INLINE_LUMINANCE_LEVELS = 64;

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

function resolvePortraitPaths(rootDir = process.cwd()) {
  const publicDir = resolve(rootDir, "public");
  const portraitDir = join(publicDir, "portrait");

  if (existsSync(portraitDir)) {
    const entries = readdirSync(portraitDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);
    const { imageFile, maskFile } = resolvePortraitFiles(entries);

    if (imageFile) {
      const imagePath = join(portraitDir, imageFile);
      const maskPath = maskFile ? join(portraitDir, maskFile) : null;
      const src = versionedUrl("/portrait", imageFile, imagePath);
      const maskSrc = maskFile && maskPath ? versionedUrl("/portrait", maskFile, maskPath) : null;
      return { src, maskSrc, iconSrc: src, imagePath, maskPath };
    }
  }

  const legacyImage = join(publicDir, "mizu-avatar.jpg");
  if (existsSync(legacyImage)) {
    const legacyMask = join(publicDir, "mizu-avatar-mask.png");
    const hasLegacyMask = existsSync(legacyMask);
    const src = versionedUrl("", "mizu-avatar.jpg", legacyImage);
    const maskSrc = hasLegacyMask ? versionedUrl("", "mizu-avatar-mask.png", legacyMask) : null;
    return {
      src,
      maskSrc,
      iconSrc: src,
      imagePath: legacyImage,
      maskPath: hasLegacyMask ? legacyMask : null,
    };
  }

  return {
    src: null,
    maskSrc: null,
    iconSrc: "/favicon.svg",
    imagePath: null,
    maskPath: null,
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBytes = Buffer.from(type, "ascii");
  const body = Buffer.concat([typeBytes, data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, checksum]);
}

/**
 * Encode a deterministic 8-bit indexed PNG where index 0 is transparent and
 * indices 1..levels map evenly across grayscale luminance 0..255 with alpha=255.
 */
export function encodeIndexedGrayscalePng(size, indices, levels = INLINE_LUMINANCE_LEVELS) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // indexed color

  const plte = Buffer.alloc((levels + 1) * 3);
  const trns = Buffer.alloc(levels + 1, 255);
  trns[0] = 0;
  for (let i = 1; i <= levels; i++) {
    const v = Math.round(((i - 1) / (levels - 1)) * 255);
    plte[i * 3] = v;
    plte[i * 3 + 1] = v;
    plte[i * 3 + 2] = v;
  }

  // PNG Sub filter per scanline yields compact deflate compression.
  const raw = Buffer.alloc(size * (size + 1));
  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size + 1);
    raw[rowOffset] = 1;
    for (let x = 0; x < size; x++) {
      const current = indices[y * size + x];
      const previous = x > 0 ? indices[y * size + x - 1] : 0;
      raw[rowOffset + 1 + x] = (current - previous) & 0xff;
    }
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("PLTE", plte),
    pngChunk("tRNS", trns),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function rgbDistanceSq(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr + dg * dg + db * db;
}

function estimateCoverage(pixels, size) {
  const total = size * size;
  const coverage = new Float32Array(total);
  if (size <= 0) return coverage;

  let minX = size, minY = size, maxX = -1, maxY = -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (pixels[(y * size + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return coverage;

  const drawWidth = maxX - minX + 1;
  const drawHeight = maxY - minY + 1;
  const boxArea = drawWidth * drawHeight;

  let transparentInside = 0;
  let transparentPerimeter = 0;
  const perimeterIndices = [];

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * size + x;
      const alpha = pixels[idx * 4 + 3];
      coverage[idx] = alpha / 255;
      if (alpha < 240) transparentInside++;
      if (x === minX || x === maxX || y === minY || y === maxY) {
        perimeterIndices.push(idx);
        if (alpha < 240) transparentPerimeter++;
      }
    }
  }

  if (
    transparentInside / boxArea >= 0.05 ||
    (perimeterIndices.length > 0 && transparentPerimeter / perimeterIndices.length >= 0.05)
  ) {
    return coverage;
  }

  const bins = new Map();
  for (const idx of perimeterIndices) {
    const p = idx * 4;
    const key = ((pixels[p] >> 4) << 8) | ((pixels[p + 1] >> 4) << 4) | (pixels[p + 2] >> 4);
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }

  let bestKey = 0;
  let bestCount = -1;
  for (const key of bins.keys()) {
    const br = (key >> 8) & 15;
    const bg = (key >> 4) & 15;
    const bb = key & 15;
    let count = 0;
    for (let dr = -1; dr <= 1; dr++) {
      const nr = br + dr;
      if (nr < 0 || nr > 15) continue;
      for (let dg = -1; dg <= 1; dg++) {
        const ng = bg + dg;
        if (ng < 0 || ng > 15) continue;
        for (let db = -1; db <= 1; db++) {
          const nb = bb + db;
          if (nb < 0 || nb > 15) continue;
          count += bins.get((nr << 8) | (ng << 4) | nb) ?? 0;
        }
      }
    }
    if (count > bestCount) {
      bestCount = count;
      bestKey = key;
    }
  }

  const centerR = ((bestKey >> 8) & 15) * 16 + 8;
  const centerG = ((bestKey >> 4) & 15) * 16 + 8;
  const centerB = (bestKey & 15) * 16 + 8;
  let sumR = 0, sumG = 0, sumB = 0, nearCount = 0;
  for (const idx of perimeterIndices) {
    const p = idx * 4;
    if (rgbDistanceSq(pixels[p], pixels[p + 1], pixels[p + 2], centerR, centerG, centerB) <= 36 * 36) {
      sumR += pixels[p];
      sumG += pixels[p + 1];
      sumB += pixels[p + 2];
      nearCount++;
    }
  }

  const bgR = nearCount > 0 ? sumR / nearCount : centerR;
  const bgG = nearCount > 0 ? sumG / nearCount : centerG;
  const bgB = nearCount > 0 ? sumB / nearCount : centerB;

  let borderMatches = 0;
  for (const idx of perimeterIndices) {
    const p = idx * 4;
    if (rgbDistanceSq(pixels[p], pixels[p + 1], pixels[p + 2], bgR, bgG, bgB) <= 36 * 36) {
      borderMatches++;
    }
  }
  const borderMatchRatio = perimeterIndices.length > 0 ? borderMatches / perimeterIndices.length : 0;

  const corners = [
    minY * size + minX,
    minY * size + maxX,
    maxY * size + minX,
    maxY * size + maxX,
  ];
  let cornerMatches = 0;
  for (const idx of corners) {
    const p = idx * 4;
    if (rgbDistanceSq(pixels[p], pixels[p + 1], pixels[p + 2], bgR, bgG, bgB) <= 44 * 44) {
      cornerMatches++;
    }
  }

  if (borderMatchRatio >= 0.28 && cornerMatches >= 2 && drawWidth >= 4 && drawHeight >= 4) {
    const bgMask = new Uint8Array(total);
    const queue = new Int32Array(boxArea);
    let head = 0;
    let tail = 0;

    for (const idx of perimeterIndices) {
      if (bgMask[idx]) continue;
      const p = idx * 4;
      if (rgbDistanceSq(pixels[p], pixels[p + 1], pixels[p + 2], bgR, bgG, bgB) <= 40 * 40) {
        bgMask[idx] = 1;
        queue[tail++] = idx;
      }
    }

    const floodBgSq = 46 * 46;
    const floodStepSq = 22 * 22;
    while (head < tail) {
      const idx = queue[head++];
      const x = idx % size;
      const y = (idx - x) / size;
      const p = idx * 4;
      const pr = pixels[p], pg = pixels[p + 1], pb = pixels[p + 2];

      const tryNeighbor = (nx, ny) => {
        const nIdx = ny * size + nx;
        if (bgMask[nIdx]) return;
        const np = nIdx * 4;
        const nr = pixels[np], ng = pixels[np + 1], nb = pixels[np + 2];
        if (
          rgbDistanceSq(nr, ng, nb, bgR, bgG, bgB) <= floodBgSq &&
          rgbDistanceSq(nr, ng, nb, pr, pg, pb) <= floodStepSq
        ) {
          bgMask[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      };

      if (x > minX) tryNeighbor(x - 1, y);
      if (x < maxX) tryNeighbor(x + 1, y);
      if (y > minY) tryNeighbor(x, y - 1);
      if (y < maxY) tryNeighbor(x, y + 1);
    }

    const fgRatio = (boxArea - tail) / boxArea;
    if (fgRatio >= 0.08 && fgRatio <= 0.985) {
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const idx = y * size + x;
          if (bgMask[idx]) {
            coverage[idx] = 0;
            continue;
          }
          const touchesBg =
            (x > minX && bgMask[idx - 1]) ||
            (x < maxX && bgMask[idx + 1]) ||
            (y > minY && bgMask[idx - size]) ||
            (y < maxY && bgMask[idx + size]);
          if (touchesBg) {
            const p = idx * 4;
            const dist = Math.sqrt(rgbDistanceSq(pixels[p], pixels[p + 1], pixels[p + 2], bgR, bgG, bgB));
            if (dist < 56) {
              const t = Math.max(0, Math.min(1, (dist - 24) / 32));
              coverage[idx] *= t * t * (3 - 2 * t);
            }
          }
        }
      }
      return coverage;
    }
  }

  const shortSide = Math.min(drawWidth, drawHeight);
  const radius = shortSide * 0.1;
  const feather = Math.max(2, shortSide * 0.045);
  const halfW = drawWidth / 2;
  const halfH = drawHeight / 2;
  for (let y = minY; y <= maxY; y++) {
    const dy = Math.max(0, Math.abs((y - minY + 0.5) - halfH) - (halfH - radius));
    for (let x = minX; x <= maxX; x++) {
      const dx = Math.max(0, Math.abs((x - minX + 0.5) - halfW) - (halfW - radius));
      const distOutside = Math.hypot(dx, dy) - radius;
      const t = Math.max(0, Math.min(1, -distOutside / feather));
      coverage[y * size + x] *= t * t * (3 - 2 * t);
    }
  }
  return coverage;
}

/**
 * Precompute a compact (~8 KB) 128x128 grayscale + alpha cutout PNG data URI
 * so the dot-matrix renders instantly with zero image network requests.
 */
export async function buildInlinePortraitData(imagePath, maskPath = null, size = INLINE_PORTRAIT_SIZE) {
  if (!imagePath || !existsSync(imagePath)) return null;
  try {
    const { default: sharp } = await import("sharp");
    const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
    const imagePixels = await sharp(imagePath)
      .resize(size, size, { fit: "contain", background: transparent })
      .ensureAlpha()
      .raw()
      .toBuffer();

    let coverage;
    if (maskPath && existsSync(maskPath)) {
      const maskPixels = await sharp(maskPath)
        .resize(size, size, { fit: "contain", background: transparent })
        .greyscale()
        .raw()
        .toBuffer();
      coverage = new Float32Array(size * size);
      for (let i = 0; i < size * size; i++) {
        coverage[i] = (maskPixels[i] / 255) * (imagePixels[i * 4 + 3] / 255);
      }
    } else {
      coverage = estimateCoverage(imagePixels, size);
    }

    const indices = new Uint8Array(size * size);
    for (let i = 0; i < size * size; i++) {
      if (coverage[i] >= 0.5) {
        const lum =
          (imagePixels[i * 4] * 0.2126 +
            imagePixels[i * 4 + 1] * 0.7152 +
            imagePixels[i * 4 + 2] * 0.0722) /
          255;
        indices[i] = 1 + Math.round(lum * (INLINE_LUMINANCE_LEVELS - 1));
      }
    }

    const png = encodeIndexedGrayscalePng(size, indices, INLINE_LUMINANCE_LEVELS);
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

function readExistingManifest(outputPath) {
  if (!existsSync(outputPath)) return null;
  try {
    return JSON.parse(readFileSync(outputPath, "utf8"));
  } catch {
    return null;
  }
}

function writeManifestIfChanged(outputPath, manifest) {
  const nextContent = `${JSON.stringify(manifest, null, 2)}\n`;
  const currentContent = existsSync(outputPath) ? readFileSync(outputPath, "utf8") : null;
  if (currentContent !== nextContent) {
    writeFileSync(outputPath, nextContent, "utf8");
  }
}

export function buildPortraitManifest(rootDir = process.cwd()) {
  const { src, maskSrc, iconSrc } = resolvePortraitPaths(rootDir);
  return { src, maskSrc, iconSrc };
}

export function syncPortraitManifest(rootDir = process.cwd()) {
  const outputPath = resolve(rootDir, "app", "portrait.generated.json");
  const base = buildPortraitManifest(rootDir);
  const existing = readExistingManifest(outputPath);

  // Preserve precomputed inlineSrc when the source files have not changed.
  const preservedInline =
    existing &&
    existing.src === base.src &&
    existing.maskSrc === base.maskSrc &&
    typeof existing.inlineSrc === "string"
      ? existing.inlineSrc
      : null;

  const manifest = preservedInline ? { ...base, inlineSrc: preservedInline } : base;
  writeManifestIfChanged(outputPath, manifest);
  return manifest;
}

export async function syncPortraitManifestAsync(rootDir = process.cwd()) {
  const outputPath = resolve(rootDir, "app", "portrait.generated.json");
  const { src, maskSrc, iconSrc, imagePath, maskPath } = resolvePortraitPaths(rootDir);
  const existing = readExistingManifest(outputPath);

  let inlineSrc = null;
  if (src) {
    if (
      existing &&
      existing.src === src &&
      existing.maskSrc === maskSrc &&
      typeof existing.inlineSrc === "string" &&
      existing.inlineSrc.startsWith("data:image/png;base64,")
    ) {
      inlineSrc = existing.inlineSrc;
    } else {
      inlineSrc = await buildInlinePortraitData(imagePath, maskPath);
    }
  }

  const manifest = inlineSrc ? { src, maskSrc, iconSrc, inlineSrc } : { src, maskSrc, iconSrc };
  writeManifestIfChanged(outputPath, manifest);
  return manifest;
}

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  syncPortraitManifestAsync().then((manifest) => {
    const inlineInfo = manifest.inlineSrc
      ? `inline=${Math.round(manifest.inlineSrc.length / 1024)}KB`
      : "inline=none";
    console.log(
      `[portrait] src=${manifest.src ?? "none"} mask=${manifest.maskSrc ?? "auto"} icon=${manifest.iconSrc} ${inlineInfo}`,
    );
  });
}
