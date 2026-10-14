import { useEffect, useState } from "react";

/**
 * Appearance preference: follow the system, or override it.
 *
 * Apple's own apps follow the system by default and still let you choose,
 * because the system setting is about the whole device — a reader reviewing a
 * report at night on a light-forced phone has no other way to fix that.
 *
 * The `<meta name="theme-color">` is rewritten here rather than left to a
 * media query: a chosen mode has to reach the browser chrome too, and a
 * media-matched pair cannot be retargeted without rewriting the attributes.
 */
export type ThemeMode = "system" | "light" | "dark";

const KEY = "cw_theme";
/* Kept in step with --color-page in index.css by hand: the browser chrome
   reads this meta tag rather than the document background, so a page that
   has moved its wash to a new value while this still names the old one
   flashes the previous colour for the length of the first frame. */
const LIGHT = "#eef1f7";
const DARK = "#0a0d14";

export function useTheme(): [ThemeMode, (mode: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(() => {
    if (typeof window === "undefined") return "system";
    try {
      const stored = window.localStorage.getItem(KEY);
      return stored === "light" || stored === "dark" ? stored : "system";
    } catch {
      return "system";
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    const query = window.matchMedia("(prefers-color-scheme: dark)");

    const apply = () => {
      if (mode === "system") root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", mode);

      const dark = mode === "dark" || (mode === "system" && query.matches);
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? DARK : LIGHT);
    };

    apply();
    // "System" is a promise to keep following the device, including when it
    // changes while the page is open.
    query.addEventListener("change", apply);
    try {
      window.localStorage.setItem(KEY, mode);
    } catch {
      /* storage unavailable; the choice simply will not survive a reload */
    }
    return () => query.removeEventListener("change", apply);
  }, [mode]);

  return [mode, setMode];
}
