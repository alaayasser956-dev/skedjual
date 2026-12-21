import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Mode = "light" | "dark";
export type Palette = "sunset" | "violet" | "graphite" | "forest";

// Skedjual is black and white only (with a dark mode). The other palettes were removed.
export const PALETTES: { id: Palette; name: string; description: string; swatch: string[] }[] = [
  { id: "graphite", name: "Graphite", description: "Black and white", swatch: ["#f5f5f7", "#d2d2d7", "#86868b", "#1d1d1f"] },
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

function applyPalette(root: HTMLElement, _palette: Palette) {
  root.setAttribute("data-palette", "graphite");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Mode>("light");
  const [palette, setPaletteState] = useState<Palette>("graphite");

  useEffect(() => {
    const storedMode = (typeof localStorage !== "undefined" && localStorage.getItem(MODE_KEY)) as Mode | null;
    const initialMode: Mode = storedMode ?? "light";
    const initialPalette: Palette = "graphite";
    try { localStorage.removeItem(PALETTE_KEY); } catch {}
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

  const setPalette = (_p: Palette) => {
    setPaletteState("graphite");
    applyPalette(document.documentElement, "graphite");
  };

  const toggle = () => setTheme(theme === "dark" ? "light" : "dark");

  return <Ctx.Provider value={{ theme, palette, setTheme, setPalette, toggle }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
