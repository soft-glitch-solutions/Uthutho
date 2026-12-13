import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * Web-only JavaScript Maps demo key (HTTP referrer restricted to web origins).
 * Do NOT reuse this key on Android or iOS native builds.
 */
const WEB_DEMO_GOOGLE_MAPS_KEY = 'AIzaSyCNhnn5T_4Hq2ZRwK6JTBC0ju0anA99jA4';

/**
 * Radius around a stop (in kilometers / meters) within which a commuter
 * can start a journey (100 m tight perimeter around each stop).
 */
export const STOP_PERIMETER_KM = 0.1;
export const STOP_PERIMETER_METERS = STOP_PERIMETER_KM * 1000;

/**
 * Returns the Google Maps API key for the current platform.
 * - Web: uses dedicated web map env var if provided, otherwise the web-only demo key.
 *   (Does not let EXPO_PUBLIC_WEB_GOOGLE_PLACES_API_KEY override the web map key.)
 * - Native (Android / iOS): strictly uses a mobile-specific key when configured,
 *   returning an empty string when none is provided so mobile falls back cleanly.
 */
export function getHomeMapApiKey(): string {
  if (Platform.OS === 'web') {
    return (
      process.env.EXPO_PUBLIC_WEB_GOOGLE_MAPS_API_KEY ||
      WEB_DEMO_GOOGLE_MAPS_KEY
    );
  }

  return (
    process.env.EXPO_PUBLIC_MOBILE_GOOGLE_MAPS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ||
    (typeof Constants.expoConfig?.extra?.googlePlacesApiKey === 'string'
      ? Constants.expoConfig.extra.googlePlacesApiKey
      : '') ||
    ''
  );
}
