import { useEffect, useRef, useState } from "react";
import { MeshGradient } from "@paper-design/shaders-react";
import { useTheme, type Palette } from "@/lib/theme-context";

const PALETTE_SHADER: Record<Palette, { light: string[]; dark: string[] }> = {
  sunset: {
    light: ["#ffffff", "#fff1e6", "#ffd9b3", "#ffe8c7", "#ffffff"],
    dark:  ["#1a0f08", "#3a1d0a", "#c2410c", "#f59e0b", "#1a0f08"],
  },
  violet: {
    light: ["#ffffff", "#ede9fe", "#c4b5fd", "#a5f3fc", "#ffffff"],
    dark:  ["#0b0a14", "#2a1a52", "#7c3aed", "#22d3ee", "#0b0a14"],
  },
  graphite: {
    light: ["#ffffff", "#f5f5f7", "#e5e5ea", "#f0f0f3", "#ffffff"],
    dark:  ["#0a0a0a", "#1c1c1e", "#2c2c2e", "#3a3a3c", "#0a0a0a"],
  },
  forest: {
    light: ["#ffffff", "#ecfdf5", "#a7f3d0", "#d1fae5", "#ffffff"],
    dark:  ["#04140d", "#0a2e1f", "#10b981", "#22d3ee", "#04140d"],
  },
};

export function ShaderBackground({ forceDark, palette: paletteOverride }: { forceDark?: boolean; palette?: Palette } = {}) {
  const { theme, palette: themePalette } = useTheme();
  const palette = paletteOverride ?? themePalette;
  const isDark = forceDark ?? theme === "dark";
  const cfg = PALETTE_SHADER.graphite; // black and white only
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(m.matches);
    const onChange = () => setReduced(m.matches);
    m.addEventListener("change", onChange);
    return () => m.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: "100px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className="absolute inset-0 -z-10 overflow-hidden bg-background"
      style={{ contain: "strict" }}
    >
      {visible && !reduced && (
        <MeshGradient
          className="absolute inset-0 h-full w-full"
          style={{ opacity: isDark ? 0.7 : 0.85 }}
          colors={isDark ? cfg.dark : cfg.light}
          speed={0.35}
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "radial-gradient(ellipse at top, transparent 30%, var(--background) 85%)"
            : "radial-gradient(ellipse at top, transparent 40%, var(--background) 90%)",
        }}
      />
    </div>
  );
}
