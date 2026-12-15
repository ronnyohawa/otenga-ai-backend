/** The Otenga backend's base URL from VITE_API_URL, without a trailing slash; null when unset. */
export function getApiBaseUrl(): string | null {
  const value: unknown = import.meta.env["VITE_API_URL"];
  if (typeof value !== "string" || value.trim() === "") return null;
  return value.trim().replace(/\/+$/, "");
}
