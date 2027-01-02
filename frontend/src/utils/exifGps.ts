export interface ExifGpsCoords {
  lat: number;
  lng: number;
}

function parseRationalOrNumber(token: unknown): number | null {
  if (typeof token === "number") {
    return Number.isFinite(token) ? token : null;
  }
  if (typeof token === "string") {
    const trimmed = token.trim();
    if (!trimmed) return null;
    if (trimmed.includes("/")) {
      const [numStr, denStr] = trimmed.split("/");
      const num = Number(numStr);
      const den = Number(denStr);
      if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
        return num / den;
      }
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseCoordinateValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;

  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }

  if (Array.isArray(raw)) {
    if (raw.length === 0) return null;
    const deg = parseRationalOrNumber(raw[0]);
    const min = raw.length > 1 ? parseRationalOrNumber(raw[1]) ?? 0 : 0;
    const sec = raw.length > 2 ? parseRationalOrNumber(raw[2]) ?? 0 : 0;
    if (deg === null) return null;
    const sign = deg < 0 ? -1 : 1;
    return sign * (Math.abs(deg) + Math.abs(min) / 60 + Math.abs(sec) / 3600);
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    // DMS format like "35/1,39/1,3420/100" or "35, 39, 34.2"
    if (trimmed.includes(",")) {
      const parts = trimmed.split(",").map((p) => p.trim());
      return parseCoordinateValue(parts);
    }
    return parseRationalOrNumber(trimmed);
  }

  return null;
}

function applyHemisphereRef(value: number, ref: unknown, negativeRefs: string[]): number {
  if (typeof ref === "string") {
    const normalized = ref.trim().toUpperCase();
    if (negativeRefs.includes(normalized)) {
      return -Math.abs(value);
    }
  }
  return value;
}

/**
 * Extracts validated WGS84 GPS coordinates from an Expo ImagePicker EXIF dictionary.
 * Handles numeric decimal degrees (iOS/Android), rational strings, and DMS arrays/strings.
 */
export function extractGpsFromExif(
  exif: Record<string, unknown> | null | undefined
): ExifGpsCoords | null {
  if (!exif || typeof exif !== "object") return null;

  const rawLat = exif.GPSLatitude ?? exif.gpsLatitude ?? exif.latitude;
  const rawLng = exif.GPSLongitude ?? exif.gpsLongitude ?? exif.longitude;
  const latRef = exif.GPSLatitudeRef ?? exif.gpsLatitudeRef;
  const lngRef = exif.GPSLongitudeRef ?? exif.gpsLongitudeRef;

  const parsedLat = parseCoordinateValue(rawLat);
  const parsedLng = parseCoordinateValue(rawLng);
  if (parsedLat === null || parsedLng === null) return null;

  const lat = applyHemisphereRef(parsedLat, latRef, ["S", "SOUTH"]);
  const lng = applyHemisphereRef(parsedLng, lngRef, ["W", "WEST"]);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  // Filter out Null Island (0, 0) written by some cameras without GPS lock
  if (Math.abs(lat) < 0.00001 && Math.abs(lng) < 0.00001) return null;

  return {
    lat: Math.round(lat * 1_000_000) / 1_000_000,
    lng: Math.round(lng * 1_000_000) / 1_000_000,
  };
}

export function formatCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lngDir = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}
