"use client";

import { useEffect, useRef, useState } from "react";
import { assignAvatar, avatarBounds, createDots, dotPosition, sampleAvatar, type AvatarSample, type Dot } from "./particle-field";

export default function DotBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const toggleRef = useRef<(active: boolean) => void>(() => {});
  const [active, setActive] = useState(false);
  const [imageState, setImageState] = useState<"loading" | "ready" | "error">("loading");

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

    const paint = (time: number) => {
      context.clearRect(0, 0, width, height);
      context.fillStyle = theme.matches ? "#f5f5f5" : "#1f1f1f";
      const amount = progress * scrollFade;
      for (const dot of dots) {
        const position = dotPosition(dot, amount);
        const pulse = motion.matches ? 0.5 : (1 + Math.sin(time / dot.period * Math.PI * 2 + dot.phase)) / 2;
        const baseAlpha = 0.09 + pulse * (dot.peak - 0.09);
        const shade = theme.matches ? dot.luminance ** 1.15 : (1 - dot.luminance) ** 0.8;
        const portraitAlpha = 0.06 + shade * 0.94;
        context.globalAlpha = baseAlpha + (portraitAlpha - baseAlpha) * position.amount;
        const radius = 1.1 + (dot.radius - 1.1) * position.amount;
        context.beginPath();
        context.arc(position.x, position.y, radius, 0, Math.PI * 2);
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
      if (avatar) assignAvatar(dots, avatar, bounds);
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
    toggleRef.current = (assembled) => { target = assembled ? 1 : 0; start(); };
    resize();

    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      try {
        const source = document.createElement("canvas");
        source.width = source.height = 192;
        const sourceContext = source.getContext("2d", { willReadFrequently: true });
        if (!sourceContext) throw new Error("Canvas unavailable");
        sourceContext.drawImage(image, 0, 0, 192, 192);
        avatar = sampleAvatar(sourceContext.getImageData(0, 0, 192, 192).data, 192);
        assignAvatar(dots, avatar, avatarBounds(width, height));
        setImageState("ready");
        start();
      } catch { setImageState("error"); }
    };
    image.onerror = () => { if (!disposed) setImageState("error"); };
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
      image.onerror = null;
      toggleRef.current = () => {};
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
      theme.removeEventListener("change", start);
      motion.removeEventListener("change", start);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="dot-background" id="avatar-dots" aria-hidden="true" />
      <div className="dot-controls">
        <button
          type="button"
          className="avatar-test-button"
          aria-pressed={active}
          aria-controls="avatar-dots"
          disabled={imageState !== "ready"}
          onClick={() => {
            const next = !active;
            setActive(next);
            toggleRef.current(next);
          }}
        >
          {imageState === "loading" ? "Loading avatar…" : active ? "Reset dots" : "Test avatar"}
        </button>
        <span role="status" className={imageState === "error" ? "avatar-error" : "sr-only"}>
          {imageState === "error" ? "Avatar could not be loaded. Reload to try again." : active ? "The background dots are forming my avatar." : ""}
        </span>
      </div>
    </>
  );
}
