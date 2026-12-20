import { useEffect, useState } from "react";

export type Theme = "dark" | "light";
function storedTheme(): Theme {
  try {
    const value = localStorage.getItem("triage-theme");
    if (value === "dark" || value === "light") return value;
  } catch {
    return "dark";
  }
  return "dark";
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(storedTheme);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("triage-theme", theme);
    } catch {
      // The in-memory theme still works when storage is unavailable.
    }
  }, [theme]);
  return {
    theme,
    toggleTheme: () =>
      setTheme((value) => (value === "dark" ? "light" : "dark")),
  };
}
