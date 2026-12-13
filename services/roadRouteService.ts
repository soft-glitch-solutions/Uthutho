import { Platform } from 'react-native';
import { getHomeMapApiKey } from '@/utils/mapConfig';

export interface RoutePoint {
  latitude: number;
  longitude: number;
}

export interface RoadRouteGeometry {
  points: RoutePoint[];
  distance: number;
  duration: number;
  polyline: string;
}

type TravelMode = 'DRIVING' | 'WALKING' | 'TRANSIT';

interface RouteCacheEntry {
  cachedAt: number;
  route: RoadRouteGeometry | null;
}

interface GoogleDirectionsResponse {
  status?: string;
  routes?: {
    overview_polyline?: { points?: string };
    legs?: { distance?: { value?: number }; duration?: { value?: number } }[];
  }[];
}

interface OpenRoadResponse {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: number[][] };
  }[];
}

const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ROUTE_CACHE_ENTRIES = 24;
const routeCache = new Map<string, RouteCacheEntry>();

function decodePolyline(encoded: string): RoutePoint[] {
  const points: RoutePoint[] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    latitude += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    longitude += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({
      latitude: latitude / 100_000,
      longitude: longitude / 100_000,
    });
  }

  return points;
}

function makeRouteKey(
  origin: RoutePoint,
  destination: RoutePoint,
  mode: TravelMode
): string {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return [
    mode,
    round(origin.latitude),
    round(origin.longitude),
    round(destination.latitude),
    round(destination.longitude),
  ].join(':');
}

function cacheRoute(key: string, route: RoadRouteGeometry | null) {
  routeCache.set(key, { cachedAt: Date.now(), route });
  while (routeCache.size > MAX_ROUTE_CACHE_ENTRIES) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey === undefined) break;
    routeCache.delete(oldestKey);
  }
}

async function getGoogleRoute(
  origin: RoutePoint,
  destination: RoutePoint,
  mode: TravelMode,
  apiKey: string
): Promise<RoadRouteGeometry | null> {
  const params = new URLSearchParams({
    origin: `${origin.latitude},${origin.longitude}`,
    destination: `${destination.latitude},${destination.longitude}`,
    mode: mode.toLowerCase(),
    key: apiKey,
  });
  const response = await fetch(
    `https://maps.googleapis.com/maps/api/directions/json?${params.toString()}`
  );
  if (!response.ok) {
    throw new Error(`Google Directions returned HTTP ${response.status}.`);
  }

  const result = (await response.json()) as GoogleDirectionsResponse;
  if (result?.status === 'ZERO_RESULTS') return null;
  if (result?.status !== 'OK') {
    throw new Error(`Google Directions returned ${String(result?.status || 'an invalid response')}.`);
  }

  const route = result.routes?.[0];
  const encoded = route?.overview_polyline?.points;
  if (!encoded) return null;

  const legs = Array.isArray(route.legs) ? route.legs : [];
  return {
    points: decodePolyline(encoded),
    distance: legs.reduce((total, leg) => total + Number(leg.distance?.value || 0), 0) / 1000,
    duration: legs.reduce((total, leg) => total + Number(leg.duration?.value || 0), 0) / 60,
    polyline: encoded,
  };
}

async function getOpenRoadRoute(
  origin: RoutePoint,
  destination: RoutePoint
): Promise<RoadRouteGeometry | null> {
  const coordinates = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const response = await fetch(
    `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`
  );
  if (!response.ok) {
    throw new Error(`Road router returned HTTP ${response.status}.`);
  }

  const result = (await response.json()) as OpenRoadResponse;
  const route = result?.routes?.[0];
  if (result?.code !== 'Ok' || !Array.isArray(route?.geometry?.coordinates)) return null;

  return {
    points: route.geometry.coordinates.map((coordinate) => ({
      latitude: coordinate[1],
      longitude: coordinate[0],
    })),
    distance: Number(route.distance || 0) / 1000,
    duration: Number(route.duration || 0) / 60,
    polyline: '',
  };
}

export async function getRoadRouteGeometry(
  origin: RoutePoint,
  destination: RoutePoint,
  mode: TravelMode = 'DRIVING'
): Promise<RoadRouteGeometry | null> {
  const coordinates = [origin.latitude, origin.longitude, destination.latitude, destination.longitude];
  if (!coordinates.every(Number.isFinite)) {
    throw new Error('Cannot route between invalid map coordinates.');
  }

  const key = makeRouteKey(origin, destination, mode);
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.cachedAt < ROUTE_CACHE_TTL_MS) {
    return cached.route;
  }
  if (cached) routeCache.delete(key);

  const apiKey = getHomeMapApiKey();
  let route: RoadRouteGeometry | null = null;
  let googleError: unknown;

  if (apiKey && Platform.OS !== 'web') {
    try {
      route = await getGoogleRoute(origin, destination, mode, apiKey);
    } catch (error) {
      googleError = error;
      console.warn('Google Directions unavailable; trying road routing fallback:', error);
    }
  }

  if (!route) {
    try {
      route = await getOpenRoadRoute(origin, destination);
    } catch (error) {
      if (googleError) {
        throw new Error(
          `Could not load a road route. Google Directions failed and the road-routing fallback failed: ${error instanceof Error ? error.message : String(error)}`
        );
      }
      throw error;
    }
  }

  cacheRoute(key, route);
  return route;
}
