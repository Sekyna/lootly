"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
const KEY = "lootly-theme";

/** Runs before paint (inlined in <head>) so the saved theme never flashes. Dark by default. */
export const themeBootScript = `try{if(localStorage.getItem("${KEY}")==="light")document.documentElement.classList.add("light")}catch(e){}`;

const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.classList.contains("light") ? "light" : "dark");

export function setTheme(t: Theme) {
  document.documentElement.classList.toggle("light", t === "light");
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f7f6fb" : "#07070c");
  listeners.forEach((l) => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, read, () => "dark");
}

export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button onClick={() => setTheme(next)} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}
      className="focus-ring rounded-lg p-2 text-ink-300 ring-1 ring-ink-600 transition-colors hover:bg-ink-800 hover:text-ink-100">
      {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
