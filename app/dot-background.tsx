import type { CSSProperties } from "react";

const spacing = 28;
const columns = 12;

// Fixed phases keep the server-rendered pattern stable and avoid synchronized pulses.
const dots = Array.from({ length: columns * columns }, (_, index) => {
  const seed = ((index + 1) * 2654435761) >>> 0;

  return {
    x: (index % columns) * spacing + spacing / 2,
    y: Math.floor(index / columns) * spacing + spacing / 2,
    duration: 8 + (seed % 101) / 10,
    delay: -((seed >>> 8) % 180) / 10,
    peak: 0.1 + ((seed >>> 16) % 11) / 100,
  };
});

export default function DotBackground() {
  return (
    <svg className="dot-background" aria-hidden="true" focusable="false">
      <defs>
        <pattern
          id="homepage-dots"
          width={spacing * columns}
          height={spacing * columns}
          patternUnits="userSpaceOnUse"
        >
          {dots.map((dot, index) => (
            <circle
              key={index}
              className="background-dot"
              cx={dot.x}
              cy={dot.y}
              r="1"
              fill="currentColor"
              style={{
                "--dot-duration": `${dot.duration}s`,
                "--dot-delay": `${dot.delay}s`,
                "--dot-peak": dot.peak,
              } as CSSProperties}
            />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#homepage-dots)" />
    </svg>
  );
}
