import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Mode = "light" | "dark";
export type Palette = "sunset" | "violet" | "graphite" | "forest";

export const PALETTES: { id: Palette; name: string; description: string; swatch: string[] }[] = [
  { id: "sunset",   name: "Sunset",   description: "Warm orange & amber",  swatch: ["#fff4e6", "#ffd9a8", "#ff9b3d", "#c2410c"] },
  { id: "violet",   name: "Violet",   description: "Electric purple & cyan", swatch: ["#ede9fe", "#c4b5fd", "#7c3aed", "#22d3ee"] },
  { id: "graphite", name: "Graphite", description: "Monochrome Apple",     swatch: ["#f5f5f7", "#d2d2d7", "#86868b", "#1d1d1f"] },
  { id: "forest",   name: "Forest",   description: "Calm pine & moss",     swatch: ["#ecfdf5", "#a7f3d0", "#10b981", "#064e3b"] },
];

interface ThemeCtx {
  theme: Mode;
  palette: Palette;
  setTheme: (t: Mode) => void;
  setPalette: (p: Palette) => void;
  toggle: () => void;
}

const Ctx = createContext<ThemeCtx | undefined>(undefined);

const MODE_KEY = "skedjual-theme";
const PALETTE_KEY = "skedjual-palette";

function applyPalette(root: HTMLElement, palette: Palette) {
  if (palette === "sunset") root.removeAttribute("data-palette");
  else root.setAttribute("data-palette", palette);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Mode>("light");
  const [palette, setPaletteState] = useState<Palette>("graphite");

  useEffect(() => {
    const storedMode = (typeof localStorage !== "undefined" && localStorage.getItem(MODE_KEY)) as Mode | null;
    const storedPalette = (typeof localStorage !== "undefined" && localStorage.getItem(PALETTE_KEY)) as Palette | null;
    const initialMode: Mode = storedMode ?? "light";
    const initialPalette: Palette = storedPalette ?? "graphite";
    setThemeState(initialMode);
    setPaletteState(initialPalette);
    document.documentElement.classList.toggle("dark", initialMode === "dark");
    applyPalette(document.documentElement, initialPalette);
  }, []);

  const setTheme = (t: Mode) => {
    setThemeState(t);
    document.documentElement.classList.toggle("dark", t === "dark");
    try { localStorage.setItem(MODE_KEY, t); } catch {}
  };

  const setPalette = (p: Palette) => {
    setPaletteState(p);
    applyPalette(document.documentElement, p);
    try { localStorage.setItem(PALETTE_KEY, p); } catch {}
  };

  const toggle = () => setTheme(theme === "dark" ? "light" : "dark");

  return <Ctx.Provider value={{ theme, palette, setTheme, setPalette, toggle }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
