"use client";

import { useEffect, useRef } from "react";
import {
  avatarBounds,
  containRect,
  createPhotoDots,
  DOT_RADIUS,
  dotPosition,
  ENTRY_DURATION_MS,
  portraitPulse,
  samplePhoto,
  type ContainRect,
  type PhotoDot,
  type PhotoSample,
} from "./particle-field";
import type { InlinePortraitBridge } from "./portrait-inline";

type DotBackgroundProps = {
  src?: string | null;
  maskSrc?: string | null;
};

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

function isSlowConnection(): boolean {
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  return Boolean(conn && (conn.saveData || /(?:^|-)2g$/i.test(conn.effectiveType || "")));
}

export default function DotBackground({ src = null, maskSrc = null }: DotBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;

    const bridge: InlinePortraitBridge | undefined = window.__mizuPortrait;
    const staticAlreadyVisible = Boolean(bridge?.staticPainted);
    if (bridge) {
      bridge.hydrated = true;
      bridge.staticPainted = false;
      bridge.cleanup?.();
    }

    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const instantShow = staticAlreadyVisible || motion.matches || isSlowConnection();

    let width = 0, height = 0;
    let photoDots: PhotoDot[] = [];
    let photo: PhotoSample | undefined;
    let progress = instantShow ? 1 : 0;
    let target = 0;
    let frame = 0, previous = 0, lastPaint = 0;
    let disposed = false;
    let scrollFade = 1;
    let photoLayer: HTMLCanvasElement | undefined, photoLayerDark = false;
    let retryTimer = 0;

    const imageLayer = () => {
      if (photoLayer && photoLayerDark === theme.matches) return photoLayer;
      const layer = document.createElement("canvas");
      layer.width = canvas.width;
      layer.height = canvas.height;
      const source = layer.getContext("2d");
      if (!source) return undefined;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      source.setTransform(scale, 0, 0, scale, 0, 0);
      source.fillStyle = theme.matches ? "#f5f5f5" : "#1f1f1f";
      for (const dot of photoDots) {
        source.globalAlpha = theme.matches ? dot.darkOpacity : dot.lightOpacity;
        source.beginPath();
        source.arc(dot.targetX, dot.targetY, DOT_RADIUS, 0, Math.PI * 2);
        source.fill();
      }
      photoLayer = layer;
      photoLayerDark = theme.matches;
      return layer;
    };

    const paint = (time: number) => {
      context.clearRect(0, 0, width, height);
      const amount = progress * scrollFade;
      if (!photo || amount <= 0 || photoDots.length === 0) return;

      context.fillStyle = theme.matches ? "#f5f5f5" : "#1f1f1f";
      const draw = (x: number, y: number, alpha: number) => {
        context.globalAlpha = alpha;
        context.beginPath();
        context.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
        context.fill();
      };

      // Cache the assembled image; redraw only its brief twinkle dips.
      const layer = amount === 1 ? imageLayer() : undefined;
      if (layer) {
        context.drawImage(layer, 0, 0, width, height);
        if (!motion.matches) {
          context.globalCompositeOperation = "destination-out";
          for (const dot of photoDots) {
            const dip = 1 - portraitPulse(dot, time);
            if (dip > 0) draw(dot.targetX, dot.targetY, dip);
          }
          context.globalCompositeOperation = "source-over";
        }
      } else {
        // Every portrait particle starts outside the viewport and flies
        // straight offscreen as the user scrolls down.
        for (const dot of photoDots) {
          const position = dotPosition(dot, amount);
          if (
            position.x < -DOT_RADIUS ||
            position.y < -DOT_RADIUS ||
            position.x > width + DOT_RADIUS ||
            position.y > height + DOT_RADIUS
          ) {
            continue;
          }
          const opacity =
            (theme.matches ? dot.darkOpacity : dot.lightOpacity) *
            (motion.matches ? 1 : portraitPulse(dot, time));
          if (opacity <= 0.004) continue;
          draw(position.x, position.y, opacity * (0.45 + 0.55 * position.amount));
        }
      }
      context.globalAlpha = 1;
    };

    const tick = (time: number) => {
      const elapsed = previous ? Math.min(time - previous, 64) : 0;
      previous = time;
      progress = motion.matches ? target : Math.min(target, progress + elapsed / ENTRY_DURATION_MS);
      const animating = progress < target || (scrollFade > 0 && scrollFade < 1);
      // Run at native display refresh while moving; settle to 30 fps for idle twinkle.
      if (animating || time - lastPaint >= 1000 / 30 - 0.5 || motion.matches) {
        paint(time);
        lastPaint = time;
      }
      const active = Boolean(photo) && (scrollFade > 0 || progress < target);
      frame = !motion.matches && !document.hidden && active ? requestAnimationFrame(tick) : 0;
    };
    const start = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
      lastPaint = 0;
      if (!document.hidden && photo) {
        if (motion.matches) {
          progress = target;
          paint(performance.now());
        } else if (scrollFade > 0 || progress < target) {
          frame = requestAnimationFrame(tick);
        } else {
          paint(performance.now());
        }
      }
    };
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      const bounds = avatarBounds(width, height);
      if (photo) photoDots = createPhotoDots(photo, bounds, width, height);
      photoLayer = undefined;
      scrollFade = Math.max(0, 1 - window.scrollY / (height * 0.7));
      paint(performance.now());
      start();
    };
    const scroll = () => {
      scrollFade = Math.max(0, 1 - window.scrollY / (height * 0.7));
      if (motion.matches || scrollFade === 0) {
        paint(performance.now());
      } else if (frame === 0 && photo && !document.hidden) {
        start();
      }
    };
    const visibility = () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
      else start();
    };
    const refresh = () => {
      photoLayer = undefined;
      paint(performance.now());
      start();
    };
    resize();

    const readPixels = (sourceImage: HTMLImageElement, rect: ContainRect) => {
      const source = document.createElement("canvas");
      source.width = source.height = rect.size;
      const sourceContext = source.getContext("2d", { willReadFrequently: true });
      if (!sourceContext) throw new Error("Canvas unavailable");
      sourceContext.clearRect(0, 0, rect.size, rect.size);
      sourceContext.drawImage(sourceImage, rect.x, rect.y, rect.width, rect.height);
      return sourceContext.getImageData(0, 0, rect.size, rect.size).data;
    };

    const activateSample = (sourceImage: HTMLImageElement, maskImage: HTMLImageElement | null) => {
      if (disposed || photo || !sourceImage.naturalWidth) return;
      try {
        const rect = containRect(sourceImage.naturalWidth, sourceImage.naturalHeight);
        const imagePixels = readPixels(sourceImage, rect);
        const maskPixels = maskImage && maskImage.naturalWidth ? readPixels(maskImage, rect) : null;
        photo = samplePhoto(imagePixels, maskPixels, rect.size);
        photoDots = createPhotoDots(photo, avatarBounds(width, height), width, height);
        photoLayer = undefined;
        target = 1;
        if (instantShow) {
          progress = 1;
          paint(performance.now());
        }
        start();
      } catch {
        photo = undefined;
      }
    };

    let image: HTMLImageElement | null = null;
    let mask: HTMLImageElement | null = null;
    let maskFailed = false;
    let retries = 0;

    const loadNetworkPortrait = () => {
      if (disposed || photo || !src) return;
      image = new Image();
      mask = maskSrc ? new Image() : null;
      const onReady = () => {
        if (!image || !image.naturalWidth) return;
        if (mask && !maskFailed && !mask.naturalWidth) return;
        activateSample(image, mask && !maskFailed ? mask : null);
      };
      if (/^https?:\/\//i.test(src)) image.crossOrigin = "anonymous";
      image.onload = onReady;
      image.onerror = () => {
        if (disposed || photo || retries >= 3) return;
        retries++;
        retryTimer = window.setTimeout(loadNetworkPortrait, 700 * retries);
      };
      image.src = src;

      if (mask && maskSrc) {
        if (/^https?:\/\//i.test(maskSrc)) mask.crossOrigin = "anonymous";
        mask.onload = onReady;
        mask.onerror = () => {
          maskFailed = true;
          onReady();
        };
        mask.src = maskSrc;
      }
    };

    // Fast path: reuse the precomputed inline PNG already embedded in index.html
    // (zero image network requests; renders immediately even offline).
    let inlineImage: HTMLImageElement | null = null;
    if (bridge?.inlineSrc) {
      inlineImage = bridge.img ?? new Image();
      if (inlineImage.complete && inlineImage.naturalWidth > 0) {
        activateSample(inlineImage, null);
      } else {
        const currentInline = inlineImage;
        currentInline.onload = () => activateSample(currentInline, null);
        currentInline.onerror = loadNetworkPortrait;
        if (!currentInline.src) currentInline.src = bridge.inlineSrc;
      }
    } else {
      loadNetworkPortrait();
    }

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    theme.addEventListener("change", refresh);
    motion.addEventListener("change", refresh);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      if (retryTimer) clearTimeout(retryTimer);
      if (inlineImage) {
        inlineImage.onload = null;
        inlineImage.onerror = null;
      }
      if (image) {
        image.onload = null;
        image.onerror = null;
      }
      if (mask) {
        mask.onload = null;
        mask.onerror = null;
      }
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
      theme.removeEventListener("change", refresh);
      motion.removeEventListener("change", refresh);
    };
  }, [src, maskSrc]);

  return <canvas ref={canvasRef} className="dot-background" id="avatar-dots" aria-hidden="true" />;
}
