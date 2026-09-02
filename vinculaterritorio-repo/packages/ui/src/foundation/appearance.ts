/**
 * Tanda 0 — aparición (tema + densidad).
 *
 * Defaults provisionales hasta decisión humana:
 * - P-17: ¿tema por prefers-color-scheme o persistido en el perfil?
 * - P-18: ¿densidad por defecto de un usuario nuevo?
 *
 * Este módulo NO cierra P-17 ni P-18. No lee prefers-color-scheme.
 * localStorage es preferencia de dispositivo, no de perfil.
 */

export type VtTheme = "light" | "dark";
export type VtDensity = "comfortable" | "compact";

/** TBD P-17: claro hasta que Product+UX elijan sistema vs perfil. */
export const DEFAULT_THEME: VtTheme = "light";

/** TBD P-18: comfortable (valores de :root en tokens.css). */
export const DEFAULT_DENSITY: VtDensity = "comfortable";

export const APPEARANCE_STORAGE_THEME = "vt-appearance-theme";
export const APPEARANCE_STORAGE_DENSITY = "vt-appearance-density";

export function parseTheme(value: string | null | undefined): VtTheme | null {
  return value === "light" || value === "dark" ? value : null;
}

export function parseDensity(
  value: string | null | undefined
): VtDensity | null {
  return value === "comfortable" || value === "compact" ? value : null;
}

export function applyAppearance(theme: VtTheme, density: VtDensity): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-vt-theme", theme);
  root.setAttribute("data-vt-density", density);
}

export function readStoredTheme(): VtTheme | null {
  try {
    return parseTheme(localStorage.getItem(APPEARANCE_STORAGE_THEME));
  } catch {
    return null;
  }
}

export function readStoredDensity(): VtDensity | null {
  try {
    return parseDensity(localStorage.getItem(APPEARANCE_STORAGE_DENSITY));
  } catch {
    return null;
  }
}

export function persistTheme(theme: VtTheme): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_THEME, theme);
  } catch {
    /* quota / modo privado: la sesión sigue con el atributo DOM */
  }
}

export function persistDensity(density: VtDensity): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_DENSITY, density);
  } catch {
    /* quota / modo privado: la sesión sigue con el atributo DOM */
  }
}

export function readDomTheme(): VtTheme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  return parseTheme(document.documentElement.getAttribute("data-vt-theme")) ?? DEFAULT_THEME;
}

export function readDomDensity(): VtDensity {
  if (typeof document === "undefined") return DEFAULT_DENSITY;
  return (
    parseDensity(document.documentElement.getAttribute("data-vt-density")) ??
    DEFAULT_DENSITY
  );
}

/**
 * Corre antes de paint para evitar flash claro→oscuro.
 * No consulta prefers-color-scheme (eso cerraría P-17).
 */
export const APPEARANCE_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_THEME)});var d=localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_DENSITY)});var h=document.documentElement;if(t==="dark"||t==="light")h.setAttribute("data-vt-theme",t);if(d==="compact"||d==="comfortable")h.setAttribute("data-vt-density",d);}catch(e){}})();`;
