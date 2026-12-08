// OpenFreeMap tile configuration.
// Tile host: https://openfreemap.org — free, no API key required.
// Contract: DO NOT use Google Maps or Mapbox cloud tiles.

export const OPENFREEMAP_STYLE_LIGHT =
  process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT ?? "https://tiles.openfreemap.org/styles/positron";

export const OPENFREEMAP_STYLE_DARK =
  process.env.NEXT_PUBLIC_MAP_STYLE_DARK ?? "https://tiles.openfreemap.org/styles/dark";

/**
 * Return the appropriate OpenFreeMap style URL for the current theme.
 * Pass `isDark = true` when `next-themes` resolves to "dark".
 */
export function getMapStyle(isDark = false): string {
  return isDark ? OPENFREEMAP_STYLE_DARK : OPENFREEMAP_STYLE_LIGHT;
}

/** Default map center (Karachi — FoodGo primary city) */
export const DEFAULT_MAP_CENTER = { lng: 67.0099, lat: 24.8607 } as const;

/** Default zoom for fleet overview */
export const DEFAULT_FLEET_ZOOM = 12;

/**
 * Spread onto every rider <Map>: keep the map north-up. MapLibre enables
 * right-drag / two-finger rotation by default and our maps hide the compass
 * (`showCompass={false}`), so a stray twist left the map rotated with no way
 * back — and every rider's heading chevron (drawn in screen space, 0° = up)
 * then pointed off by the map's bearing.
 */
export const NORTH_UP_MAP_PROPS = {
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  onLoad: (e: { target: { touchZoomRotate: { disableRotation: () => void } } }) =>
    e.target.touchZoomRotate.disableRotation(),
} as const;

/** How many seconds before a rider marker is considered stale and faded */
export const RIDER_STALE_SECONDS = 30;
