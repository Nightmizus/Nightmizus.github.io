"use client";

import { useEffect, useRef } from "react";
import { assignAvatar, avatarBounds, portraitOpacity, portraitTwinkle, createDots, DOT_RADIUS, dotPosition, idlePulse, sampleAvatar, type AvatarSample, type Dot } from "./particle-field";

export default function DotBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0;
    let dots: Dot[] = [];
    let avatar: AvatarSample | undefined;
    let progress = 0, target = 0, frame = 0, previous = 0, lastPaint = 0;
    let disposed = false;
    let scrollFade = 1;
    const portraitLayer = document.createElement("canvas");
    const portraitContext = portraitLayer.getContext("2d");
    let cachedTheme: boolean | undefined;

    const cachePortrait = () => {
      if (!portraitContext || !avatar) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      portraitLayer.width = canvas.width;
      portraitLayer.height = canvas.height;
      portraitContext.setTransform(scale, 0, 0, scale, 0, 0);
      portraitContext.fillStyle = theme.matches ? "#ffffff" : "#000000";
      for (const dot of dots) {
        if (!dot.selected) continue;
        portraitContext.globalAlpha = portraitOpacity(dot, theme.matches);
        portraitContext.beginPath();
        portraitContext.arc(dot.targetX, dot.targetY, DOT_RADIUS, 0, Math.PI * 2);
        portraitContext.fill();
      }
      cachedTheme = theme.matches;
    };

    const paint = (time: number) => {
      context.clearRect(0, 0, width, height);
      context.fillStyle = theme.matches ? "#ffffff" : "#000000";
      const amount = progress * scrollFade;
      const settled = amount === 1 && portraitContext && avatar;
      if (settled) {
        if (cachedTheme !== theme.matches) cachePortrait();
        // Cache only the same fixed-size dots, never the source bitmap. Once
        // assembled, redraw the small flashing subset rather than the whole photo.
        context.drawImage(portraitLayer, 0, 0, width, height);
        if (!motion.matches) {
          context.globalCompositeOperation = "destination-out";
          for (const dot of dots) {
            if (!dot.selected) continue;
            const dip = 1 - portraitTwinkle(dot, time);
            if (dip <= 0) continue;
            context.globalAlpha = dip;
            context.beginPath();
            context.arc(dot.targetX, dot.targetY, DOT_RADIUS, 0, Math.PI * 2);
            context.fill();
          }
          context.globalCompositeOperation = "source-over";
          context.globalAlpha = 1;
        }
      }
      for (const dot of dots) {
        if (settled && dot.selected) continue;
        const position = dotPosition(dot, amount);
        const pulse = idlePulse(dot, motion.matches ? 0 : time, true, width, height);
        const baseAlpha = 0.09 + pulse * (dot.peak - 0.09);
        const portraitAlpha = portraitOpacity(dot, theme.matches) * (motion.matches ? 1 : portraitTwinkle(dot, time));
        context.globalAlpha = baseAlpha + (portraitAlpha - baseAlpha) * position.amount;
        context.beginPath();
        context.arc(position.x, position.y, DOT_RADIUS, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    };

    const tick = (time: number) => {
      const elapsed = previous ? Math.min(time - previous, 64) : 0;
      previous = time;
      if (motion.matches) progress = target;
      else if (progress !== target) {
        const step = elapsed / 2300;
        progress = target > progress ? Math.min(target, progress + step) : Math.max(target, progress - step);
      }
      if (time - lastPaint >= 1000 / 30 || motion.matches) {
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
      if (avatar) { assignAvatar(dots, avatar, bounds); cachePortrait(); }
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

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      try {
        const source = document.createElement("canvas");
        source.width = source.height = 256;
        const sourceContext = source.getContext("2d", { willReadFrequently: true });
        if (!sourceContext) throw new Error("Canvas unavailable");
        sourceContext.drawImage(image, 0, 0, 256, 256);
        avatar = sampleAvatar(sourceContext.getImageData(0, 0, 256, 256).data, 256);
        assignAvatar(dots, avatar, avatarBounds(width, height));
        cachePortrait();
        target = 1;
        start();
      } catch {
        // Keep the background waves if the decorative portrait cannot be read.
        avatar = undefined;
      }
    };
    image.src = "/mizu-avatar.jpg";

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    theme.addEventListener("change", start);
    motion.addEventListener("change", start);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      image.onload = null;
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
      theme.removeEventListener("change", start);
      motion.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={canvasRef} className="dot-background" id="avatar-dots" aria-hidden="true" />;
}
