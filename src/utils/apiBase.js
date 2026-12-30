const PRODUCTION_API_ORIGIN = "https://student-query-portal-three.vercel.app";

/**
 * Resolves relative `/api/...` routes to the deployed Vercel origin when running
 * inside a native Capacitor Android/iOS shell, while keeping relative paths on web.
 */
export function apiUrl(path) {
  if (!path || typeof path !== "string") return path;
  if (/^https?:\/\//i.test(path)) return path;
  const isNative =
    typeof window !== "undefined" &&
    Boolean(window.Capacitor?.isNativePlatform?.());
  const base =
    import.meta.env?.VITE_API_BASE_URL ||
    (isNative ? PRODUCTION_API_ORIGIN : "");
  return `${base}${path}`;
}
