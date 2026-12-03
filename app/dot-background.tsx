"use client";

import { useEffect, useRef, useState } from "react";
import { assignAvatar, avatarBounds, contourAlpha, createDots, createPhotoDots, DOT_RADIUS, dotPosition, idlePulse, sampleAvatar, samplePhoto, type AvatarSample, type Dot, type PhotoDot, type PhotoSample } from "./particle-field";

export default function DotBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const switchRef = useRef<((photo: boolean) => void) | null>(null);
  const [photoMode, setPhotoMode] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0;
    let dots: Dot[] = [], photoDots: PhotoDot[] = [];
    let avatar: AvatarSample | undefined, photo: PhotoSample | undefined;
    let progress = 0, target = 0, photoProgress = 0, photoTarget = 0;
    let frame = 0, previous = 0, lastPaint = 0;
    let disposed = false;
    let scrollFade = 1;
    let photoLayer: HTMLCanvasElement | undefined, photoLayerDark = false;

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
      for (const dot of photoDots) if (dot.selected) {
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
      context.fillStyle = theme.matches ? "#f5f5f5" : "#1f1f1f";
      const amount = progress * scrollFade;
      const mix = photoProgress * photoProgress * (3 - 2 * photoProgress);
      const draw = (x: number, y: number, alpha: number) => {
        context.globalAlpha = alpha;
        context.beginPath();
        context.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
        context.fill();
      };
      const imageAlpha = (dot: PhotoDot) => {
        const opacity = theme.matches ? dot.darkOpacity : dot.lightOpacity;
        return opacity * (motion.matches ? 1 : contourAlpha(dot, time) / dot.opacity);
      };
      // Once assembled, reuse the exact fixed-radius image and redraw only
      // the brief twinkle dips. Moving dots still follow their individual paths.
      const layer = mix === 1 && amount === 1 ? imageLayer() : undefined;
      if (layer) {
        context.drawImage(layer, 0, 0, width, height);
        if (!motion.matches) {
          context.globalCompositeOperation = "destination-out";
          for (const dot of photoDots) if (dot.selected) {
            const dip = 1 - contourAlpha(dot, time) / dot.opacity;
            if (dip > 0) draw(dot.targetX, dot.targetY, dip);
          }
          context.globalCompositeOperation = "source-over";
        }
        for (const dot of photoDots) if (!dot.selected) {
          const pulse = idlePulse(dot, motion.matches ? 0 : time, true, width, height);
          draw(dot.x, dot.y, 0.09 + pulse * (dot.peak - 0.09));
        }
        context.globalAlpha = 1;
        return;
      }
      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        const position = dotPosition(dot, amount);
        const pulse = idlePulse(dot, motion.matches ? 0 : time, true, width, height);
        const baseAlpha = 0.09 + pulse * (dot.peak - 0.09);
        const portraitAlpha = motion.matches ? dot.opacity : contourAlpha(dot, time);
        const alpha = baseAlpha + (portraitAlpha - baseAlpha) * position.amount;
        if (mix > 0 && photoDots[i]) {
          const imageDot = photoDots[i], imagePosition = dotPosition(imageDot, amount);
          const nextAlpha = baseAlpha + (imageAlpha(imageDot) - baseAlpha) * imagePosition.amount;
          draw(position.x + (imagePosition.x - position.x) * mix, position.y + (imagePosition.y - position.y) * mix, alpha + (nextAlpha - alpha) * mix);
        } else draw(position.x, position.y, alpha);
      }
      // Supplemental particles have real offscreen homes. They travel in when
      // switching to image mode and return outside when switching back/scrolling.
      if (mix > 0) for (let i = dots.length; i < photoDots.length; i++) {
        const dot = photoDots[i], position = dotPosition(dot, amount);
        const x = dot.x + (position.x - dot.x) * mix;
        const y = dot.y + (position.y - dot.y) * mix;
        if (x < -DOT_RADIUS || y < -DOT_RADIUS || x > width + DOT_RADIUS || y > height + DOT_RADIUS) continue;
        draw(x, y, 0.25 + (imageAlpha(dot) - 0.25) * position.amount * mix);
      }
      context.globalAlpha = 1;
    };

    const advance = (value: number, destination: number, step: number) => destination > value ? Math.min(destination, value + step) : Math.max(destination, value - step);
    const tick = (time: number) => {
      const elapsed = previous ? Math.min(time - previous, 64) : 0;
      previous = time;
      progress = motion.matches ? target : advance(progress, target, elapsed / 2300);
      photoProgress = motion.matches ? photoTarget : advance(photoProgress, photoTarget, elapsed / 2300);
      // RAF timestamps can land just below 33.333 ms; tolerate rounding so a
      // 60 Hz display does not unnecessarily skip the next frame and run at 20 Hz.
      if (time - lastPaint >= 1000 / 30 - 0.5 || motion.matches) {
        paint(time);
        lastPaint = time;
      }
      frame = !motion.matches && !document.hidden ? requestAnimationFrame(tick) : 0;
    };
    const start = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    switchRef.current = (enabled) => {
      photoTarget = enabled && photo ? 1 : 0;
      start();
    };
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      const bounds = avatarBounds(width, height);
      dots = createDots(width, height, bounds);
      if (avatar) assignAvatar(dots, avatar, bounds);
      if (photo) photoDots = createPhotoDots(dots, photo, bounds, width, height);
      photoLayer = undefined;
      scrollFade = Math.max(0, 1 - window.scrollY / (height * 0.7));
      paint(performance.now());
      start();
    };
    const scroll = () => {
      scrollFade = Math.max(0, 1 - window.scrollY / (height * 0.7));
      if (motion.matches) paint(performance.now());
    };
    const visibility = () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
      else start();
    };
    resize();

    const image = new Image(), mask = new Image();
    const pixels = (image: HTMLImageElement, size: number) => {
      const source = document.createElement("canvas");
      source.width = source.height = size;
      const sourceContext = source.getContext("2d", { willReadFrequently: true });
      if (!sourceContext) throw new Error("Canvas unavailable");
      sourceContext.drawImage(image, 0, 0, size, size);
      return sourceContext.getImageData(0, 0, size, size).data;
    };
    const preparePhoto = () => {
      if (disposed || !avatar || !image.naturalWidth || !mask.naturalWidth) return;
      try {
        const size = image.naturalWidth;
        photo = samplePhoto(pixels(image, size), pixels(mask, size), size);
        photoDots = createPhotoDots(dots, photo, avatarBounds(width, height), width, height);
        photoLayer = undefined;
        setStatus("ready");
      } catch {
        setStatus("unavailable");
      }
    };
    image.onload = () => {
      if (disposed) return;
      try {
        avatar = sampleAvatar(pixels(image, 256), 256);
        if (!avatar.segments.length) throw new Error("Avatar has no contours");
        assignAvatar(dots, avatar, avatarBounds(width, height));
        target = 1;
        preparePhoto();
        start();
      } catch {
        // Keep the background waves if the decorative portrait cannot be read.
        avatar = undefined;
        setStatus("unavailable");
      }
    };
    const unavailable = () => { if (!disposed) setStatus("unavailable"); };
    image.onerror = unavailable;
    mask.onload = preparePhoto;
    mask.onerror = unavailable;
    image.src = "/mizu-avatar.jpg";
    mask.src = "/mizu-avatar-mask.png";

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    theme.addEventListener("change", start);
    motion.addEventListener("change", start);
    return () => {
      disposed = true;
      switchRef.current = null;
      cancelAnimationFrame(frame);
      image.onload = image.onerror = mask.onload = mask.onerror = null;
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
      theme.removeEventListener("change", start);
      motion.removeEventListener("change", start);
    };
  }, []);

  return <>
    <canvas ref={canvasRef} className="dot-background" id="avatar-dots" aria-hidden="true" />
    <button type="button" className="portrait-debug" disabled={status !== "ready"} aria-label="Toggle portrait image" aria-pressed={photoMode} aria-controls="avatar-dots" onClick={() => {
      const next = !photoMode;
      setPhotoMode(next);
      switchRef.current?.(next);
    }}>
      Debug: {status === "ready" ? photoMode ? "image" : "contour" : status}
    </button>
  </>;
}
