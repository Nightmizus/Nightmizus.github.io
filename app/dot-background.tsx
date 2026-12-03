"use client";

import { useEffect, useRef } from "react";
import { avatarBounds, createDots, createPhotoDots, DOT_RADIUS, dotPosition, idlePulse, portraitPulse, samplePhoto, type Dot, type PhotoDot, type PhotoSample } from "./particle-field";

export default function DotBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0;
    let dots: Dot[] = [], photoDots: PhotoDot[] = [];
    let photo: PhotoSample | undefined;
    let progress = 0, target = 0;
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
      const draw = (x: number, y: number, alpha: number) => {
        context.globalAlpha = alpha;
        context.beginPath();
        context.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
        context.fill();
      };
      const backgroundAlpha = (dot: Dot) => {
        const pulse = idlePulse(dot, motion.matches ? 0 : time, true, width, height);
        return 0.09 + pulse * (dot.peak - 0.09);
      };
      if (!photo || amount === 0) {
        for (const dot of dots) draw(dot.x, dot.y, backgroundAlpha(dot));
      } else {
        // Cache the assembled image; redraw only its brief twinkle dips.
        const layer = amount === 1 ? imageLayer() : undefined;
        if (layer) {
          context.drawImage(layer, 0, 0, width, height);
          if (!motion.matches) {
            context.globalCompositeOperation = "destination-out";
            for (const dot of photoDots) if (dot.selected) {
              const dip = 1 - portraitPulse(dot, time);
              if (dip > 0) draw(dot.targetX, dot.targetY, dip);
            }
            context.globalCompositeOperation = "source-over";
          }
        }
        for (let i = 0; i < photoDots.length; i++) {
          const dot = photoDots[i];
          if (!dot.selected) {
            draw(dot.x, dot.y, backgroundAlpha(dot));
          } else if (!layer) {
            // The opening assembles the image directly. Missing particles start
            // outside the viewport and fly in; scrolling returns them home.
            const position = dotPosition(dot, amount);
            if (position.x < -DOT_RADIUS || position.y < -DOT_RADIUS || position.x > width + DOT_RADIUS || position.y > height + DOT_RADIUS) continue;
            const baseAlpha = i < dots.length ? backgroundAlpha(dot) : 0.25;
            const opacity = (theme.matches ? dot.darkOpacity : dot.lightOpacity) * (motion.matches ? 1 : portraitPulse(dot, time));
            draw(position.x, position.y, baseAlpha + (opacity - baseAlpha) * position.amount);
          }
        }
      }
      context.globalAlpha = 1;
    };

    const tick = (time: number) => {
      const elapsed = previous ? Math.min(time - previous, 64) : 0;
      previous = time;
      progress = motion.matches ? target : Math.min(target, progress + elapsed / 2300);
      // Allow timestamp rounding to maintain 30 fps on 60 Hz displays.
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
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      const bounds = avatarBounds(width, height);
      dots = createDots(width, height, bounds);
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
      if (disposed || photo || !image.naturalWidth || !mask.naturalWidth) return;
      try {
        const size = image.naturalWidth;
        photo = samplePhoto(pixels(image, size), pixels(mask, size), size);
        photoDots = createPhotoDots(dots, photo, avatarBounds(width, height), width, height);
        photoLayer = undefined;
        target = 1;
        start();
      } catch {
        // Keep the background waves if the decorative image cannot be read.
        photo = undefined;
      }
    };
    image.onload = mask.onload = preparePhoto;
    image.src = "/mizu-avatar.jpg";
    mask.src = "/mizu-avatar-mask.png";

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    theme.addEventListener("change", start);
    motion.addEventListener("change", start);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      image.onload = mask.onload = null;
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
      theme.removeEventListener("change", start);
      motion.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={canvasRef} className="dot-background" id="avatar-dots" aria-hidden="true" />;
}
