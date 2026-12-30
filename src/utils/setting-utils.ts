import {
	AUTO_MODE,
	DARK_MODE,
	DEFAULT_THEME,
	LIGHT_MODE,
} from "@constants/constants.ts";
import { expressiveCodeConfig } from "@/config";
import type { LIGHT_DARK_MODE } from "@/types/config";
import { normalizeHue } from "./theme-preferences.ts";

export function getDefaultHue(): number {
	const fallback = 247;
	const configCarrier = document.getElementById("config-carrier");
	return normalizeHue(configCarrier?.dataset.hue, fallback);
}

export function getHue(): number {
	let stored: string | null = null;
	try { stored = localStorage.getItem("hue"); } catch { /* optional preference */ }
	return normalizeHue(stored, getDefaultHue());
}

export function setHue(hue: number): void {
	hue = normalizeHue(hue, getDefaultHue());
	try { localStorage.setItem("hue", String(hue)); } catch { /* apply anyway */ }
	const r = document.querySelector(":root") as HTMLElement;
	if (!r) {
		return;
	}
	r.style.setProperty("--hue", String(hue));
}

export function applyThemeToDocument(theme: LIGHT_DARK_MODE) {
	switch (theme) {
		case LIGHT_MODE:
			document.documentElement.classList.remove("dark");
			break;
		case DARK_MODE:
			document.documentElement.classList.add("dark");
			break;
		case AUTO_MODE:
			if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
				document.documentElement.classList.add("dark");
			} else {
				document.documentElement.classList.remove("dark");
			}
			break;
	}

	// Native controls switch immediately, including before late CSS arrives.
	document.documentElement.style.colorScheme = document.documentElement.classList.contains("dark") ? "dark" : "light";

	// Set the theme for Expressive Code
	document.documentElement.setAttribute(
		"data-theme",
		expressiveCodeConfig.theme,
	);
}

export function setTheme(theme: LIGHT_DARK_MODE): void {
	try { localStorage.setItem("theme", theme); } catch { /* apply anyway */ }
	applyThemeToDocument(theme);
}

export function getStoredTheme(): LIGHT_DARK_MODE {
	try {
		const stored = localStorage.getItem("theme");
		if (stored === LIGHT_MODE || stored === DARK_MODE || stored === AUTO_MODE) return stored;
	} catch { /* use the configured default */ }
	return DEFAULT_THEME;
}
