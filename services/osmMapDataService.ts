import { supabase } from '@/lib/supabase';

// ============================================================
// TYPES
// ============================================================

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface OsmAmenityPin {
  id: string;
  kind: 'restroom' | 'wifi';
  name: string;
  subtitle: string;
  latitude: number;
  longitude: number;
}

export interface OsmViewportData {
  amenities: OsmAmenityPin[];
  incidents: RoadIncidentPin[];
}

export interface RoadIncidentPin {
  id: string;
  kind: 'closure' | 'accident' | 'hazard';
  title: string;
  description: string;
  roadName?: string;
  latitude: number;
  longitude: number;
  severity: 'high' | 'medium';
  source: 'Community Report' | 'Live Traffic';
  reportedAt?: string;
}

interface OsmCacheEntry {
  bounds: GeoBounds;
  fetchedAt: number;
  data: OsmViewportData;
}

const OSM_API_URL = 'https://overpass-api.de/api/interpreter';
const OSM_CACHE_TTL_MS = 15 * 60 * 1000;
const OSM_CACHE_MAX_ENTRIES = 8;
const OSM_MAX_RESULTS = 120;
const COMMUNITY_INCIDENT_CACHE_TTL_MS = 30_000;
const osmViewportCache = new Map<string, OsmCacheEntry>();
let communityIncidentCache: {
  fetchedAt: number;
  incidents: RoadIncidentPin[];
} | null = null;

function isValidBounds(bounds: GeoBounds): boolean {
  return (
    Number.isFinite(bounds.north) &&
    Number.isFinite(bounds.south) &&
    Number.isFinite(bounds.east) &&
    Number.isFinite(bounds.west) &&
    bounds.north > bounds.south &&
    bounds.east > bounds.west &&
    bounds.north <= 90 &&
    bounds.south >= -90 &&
    bounds.east <= 180 &&
    bounds.west >= -180
  );
}

function boundsContain(outer: GeoBounds, inner: GeoBounds): boolean {
  return (
    outer.north >= inner.north &&
    outer.south <= inner.south &&
    outer.east >= inner.east &&
    outer.west <= inner.west
  );
}

function expandBounds(bounds: GeoBounds): GeoBounds {
  const latPadding = Math.max(0.01, (bounds.north - bounds.south) * 0.2);
  const lngPadding = Math.max(0.01, (bounds.east - bounds.west) * 0.2);
  return {
    north: Math.min(90, bounds.north + latPadding),
    south: Math.max(-90, bounds.south - latPadding),
    east: Math.min(180, bounds.east + lngPadding),
    west: Math.max(-180, bounds.west - lngPadding),
  };
}

function filterOsmData(data: OsmViewportData, bounds: GeoBounds): OsmViewportData {
  return {
    amenities: data.amenities.filter(
      (item) =>
        item.latitude >= bounds.south &&
        item.latitude <= bounds.north &&
        item.longitude >= bounds.west &&
        item.longitude <= bounds.east
    ),
    incidents: data.incidents.filter(
      (item) =>
        item.latitude >= bounds.south &&
        item.latitude <= bounds.north &&
        item.longitude >= bounds.west &&
        item.longitude <= bounds.east
    ),
  };
}

function filterCommunityIncidents(
  incidents: RoadIncidentPin[],
  bounds: GeoBounds
): RoadIncidentPin[] {
  const padding = 0.08;
  return incidents.filter(
    (incident) =>
      incident.latitude >= bounds.south - padding &&
      incident.latitude <= bounds.north + padding &&
      incident.longitude >= bounds.west - padding &&
      incident.longitude <= bounds.east + padding
  );
}

function getAmenityKind(tags: Record<string, string>): OsmAmenityPin['kind'] | null {
  if (tags.amenity === 'toilets') return 'restroom';
  if (tags.internet_access === 'wlan' || tags.amenity === 'internet_cafe') return 'wifi';
  return null;
}

export async function fetchOsmViewportData(bounds: GeoBounds): Promise<OsmViewportData> {
  if (!isValidBounds(bounds)) {
    throw new Error('Cannot load map amenities for invalid map bounds.');
  }
  if (bounds.north - bounds.south > 0.7 || bounds.east - bounds.west > 0.7) {
    throw new Error('Zoom in to load restroom and Wi-Fi locations.');
  }

  const now = Date.now();
  for (const [key, entry] of osmViewportCache) {
    if (now - entry.fetchedAt > OSM_CACHE_TTL_MS) {
      osmViewportCache.delete(key);
      continue;
    }
    if (boundsContain(entry.bounds, bounds)) {
      return filterOsmData(entry.data, bounds);
    }
  }

  const queryBounds = expandBounds(bounds);
  const bbox = `${queryBounds.south},${queryBounds.west},${queryBounds.north},${queryBounds.east}`;
  const query = `[out:json][timeout:12];(node["amenity"="toilets"](${bbox});way["amenity"="toilets"](${bbox});node["internet_access"="wlan"](${bbox});way["internet_access"="wlan"](${bbox});node["amenity"="internet_cafe"](${bbox});way["amenity"="internet_cafe"](${bbox}););out center ${OSM_MAX_RESULTS};`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(OSM_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`OpenStreetMap returned HTTP ${response.status}.`);
    }

    const result = await response.json();
    if (!Array.isArray(result?.elements)) {
      throw new Error('OpenStreetMap returned an invalid amenities response.');
    }

    const amenities = result.elements
      .map((element: any): OsmAmenityPin | null => {
        const tags = element?.tags;
        if (!tags || typeof tags !== 'object') return null;
        const kind = getAmenityKind(tags);
        if (!kind) return null;

        const latitude = Number(element.lat ?? element.center?.lat);
        const longitude = Number(element.lon ?? element.center?.lon);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

        return {
          id: `osm-${element.type}-${element.id}`,
          kind,
          name: String(tags.name || (kind === 'restroom' ? 'Public restroom' : 'Wi-Fi access')),
          subtitle: String(
            tags.description ||
              (kind === 'restroom' ? 'Public restroom' : 'Wi-Fi hotspot')
          ),
          latitude,
          longitude,
        };
      })
      .filter((item: OsmAmenityPin | null): item is OsmAmenityPin => item !== null)
      .slice(0, OSM_MAX_RESULTS);

    const data: OsmViewportData = { amenities, incidents: [] };
    const cacheKey = `${queryBounds.south}:${queryBounds.west}:${queryBounds.north}:${queryBounds.east}`;
    osmViewportCache.set(cacheKey, { bounds: queryBounds, fetchedAt: now, data });
    while (osmViewportCache.size > OSM_CACHE_MAX_ENTRIES) {
      const oldestKey = osmViewportCache.keys().next().value;
      if (oldestKey === undefined) break;
      osmViewportCache.delete(oldestKey);
    }

    return filterOsmData(data, bounds);
  } finally {
    clearTimeout(timeout);
  }
}

// ============================================================
// COMMUNITY ROAD INCIDENT DETECTION
// ============================================================

const ACCIDENT_REGEX =
  /\b(accident|crash|collision|pileup|hit\s+and\s+run|overturned|breakdown|stalled)\b/i;

const CLOSURE_REGEX =
  /\b(road\s*closed|closure|closed|blocked|roadblock|protest|strike|shutdown|diversion|detour|flooded|sinkhole)\b/i;

const HAZARD_REGEX =
  /\b(traffic|jam|gridlock|congestion|delay|delays|roadworks|pothole|police|checkpoint)\b/i;

// ============================================================
// FETCH COMMUNITY INCIDENTS FROM SUPABASE
// ============================================================

export async function fetchCommunityRoadIncidents(
  bounds?: GeoBounds
): Promise<RoadIncidentPin[]> {
  try {
    if (
      communityIncidentCache &&
      Date.now() - communityIncidentCache.fetchedAt < COMMUNITY_INCIDENT_CACHE_TTL_MS
    ) {
      return bounds
        ? filterCommunityIncidents(communityIncidentCache.incidents, bounds)
        : communityIncidentCache.incidents;
    }

    const since = new Date(
      Date.now() - 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const [
      stopPostsRes,
      hubPostsRes,
    ] = await Promise.allSettled([
      supabase
        .from('stop_posts')
        .select(
          'id, content, created_at, stop_id, stops(id, name, latitude, longitude)'
        )
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(40),

      supabase
        .from('hub_posts')
        .select(
          'id, content, created_at, hub_id, hubs(id, name, latitude, longitude)'
        )
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

    const incidents: RoadIncidentPin[] = [];

    const processPost = (
      post: any,
      place: any,
      prefix: string
    ) => {
      const content = String(
        post?.content || ''
      ).trim();

      if (!content || !place) return;

      const lat = Number(place.latitude);
      const lng = Number(place.longitude);

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return;
      }

      let kind: RoadIncidentPin['kind'] | null = null;

      if (ACCIDENT_REGEX.test(content)) {
        kind = 'accident';
      } else if (CLOSURE_REGEX.test(content)) {
        kind = 'closure';
      } else if (HAZARD_REGEX.test(content)) {
        kind = 'hazard';
      }

      if (!kind) return;

      const labelPrefix =
        kind === 'accident'
          ? 'Reported Accident'
          : kind === 'closure'
            ? 'Reported Closure'
            : 'Commuter Traffic Alert';

      incidents.push({
        id: `community-${prefix}-${post.id}`,
        kind,
        title: `${labelPrefix}${
          place.name ? ` · ${place.name}` : ''
        }`,
        description: content,
        roadName: place.name || undefined,
        latitude: lat,
        longitude: lng,
        severity:
          kind === 'accident' || kind === 'closure'
            ? 'high'
            : 'medium',
        source: 'Community Report',
        reportedAt: post.created_at,
      });
    };

    // --------------------------------------------------------
    // STOP POSTS
    // --------------------------------------------------------

    if (
      stopPostsRes.status === 'fulfilled' &&
      stopPostsRes.value.data
    ) {
      for (const row of stopPostsRes.value.data as any[]) {
        processPost(row, row.stops, 'stop');
      }
    }

    // --------------------------------------------------------
    // HUB POSTS
    // --------------------------------------------------------

    if (
      hubPostsRes.status === 'fulfilled' &&
      hubPostsRes.value.data
    ) {
      for (const row of hubPostsRes.value.data as any[]) {
        processPost(row, row.hubs, 'hub');
      }
    }

    communityIncidentCache = {
      fetchedAt: Date.now(),
      incidents: incidents.slice(0, 80),
    };
    return bounds
      ? filterCommunityIncidents(communityIncidentCache.incidents, bounds)
      : communityIncidentCache.incidents;

  } catch (error) {
    console.warn(
      'Error loading community road incidents:',
      error
    );

    return [];
  }
}