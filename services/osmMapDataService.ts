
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
  isFree?: boolean;
  wheelchair?: boolean;
  ssid?: string;
  openingHours?: string;
  operator?: string;
  source: 'OpenStreetMap';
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
  source: 'OpenStreetMap' | 'Community Report' | 'Live Traffic';
  reportedAt?: string;
}

export interface OsmViewportLayerData {
  amenities: OsmAmenityPin[];
  incidents: RoadIncidentPin[];
}

// ============================================================
// OVERPASS CONFIGURATION
// ============================================================

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const MAX_BBOX_SPAN_DEG = 0.11;

const CACHE_TTL_MS = 5 * 60 * 1000;

// Allow enough time for Overpass to process and return data.
const REQUEST_TIMEOUT_MS = 25000;

// Server-side Overpass query timeout.
const OVERPASS_QUERY_TIMEOUT_SECONDS = 20;

// ============================================================
// CACHE
// ============================================================

interface CachedTile {
  fetchedAt: number;
  data: OsmViewportLayerData;
}

const osmTileCache = new Map<string, CachedTile>();

const inFlightRequests = new Map<
  string,
  Promise<OsmViewportLayerData>
>();

// ============================================================
// DEFAULT DATA
// ============================================================

function emptyOsmData(): OsmViewportLayerData {
  return {
    amenities: [],
    incidents: [],
  };
}

// ============================================================
// BOUNDS HANDLING
// ============================================================

function clampBounds(bounds: GeoBounds): GeoBounds {
  const centerLat = (bounds.north + bounds.south) / 2;
  const centerLng = (bounds.east + bounds.west) / 2;

  const halfLat = Math.min(
    Math.max((bounds.north - bounds.south) / 2, 0.015),
    MAX_BBOX_SPAN_DEG / 2
  );

  const halfLng = Math.min(
    Math.max((bounds.east - bounds.west) / 2, 0.015),
    MAX_BBOX_SPAN_DEG / 2
  );

  return {
    north: centerLat + halfLat,
    south: centerLat - halfLat,
    east: centerLng + halfLng,
    west: centerLng - halfLng,
  };
}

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

// ============================================================
// CACHE KEY
// ============================================================

function getCacheKey(bounds: GeoBounds): string {
  // Quantize coordinates to approximately 2.2km grid cells.
  // This allows nearby map movements to reuse cached data.

  const q = (n: number) =>
    (Math.round(n * 50) / 50).toFixed(2);

  return [
    q(bounds.south),
    q(bounds.west),
    q(bounds.north),
    q(bounds.east),
  ].join(',');
}

// ============================================================
// OVERPASS QUERY
// ============================================================

function buildOverpassQuery(bounds: GeoBounds): string {
  const bbox = [
    bounds.south.toFixed(5),
    bounds.west.toFixed(5),
    bounds.north.toFixed(5),
    bounds.east.toFixed(5),
  ].join(',');

  return `
[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_SECONDS}];

(
  // Public restrooms
  node["amenity"="toilets"](${bbox});
  way["amenity"="toilets"](${bbox});

  // Public Wi-Fi
  node["internet_access"~"^(wlan|yes|public)$"](${bbox});
  way["internet_access"~"^(wlan|yes|public)$"](${bbox});

  node["wifi"="yes"](${bbox});
  way["wifi"="yes"](${bbox});

  node["amenity"="internet_cafe"](${bbox});
  way["amenity"="internet_cafe"](${bbox});

  // Roadworks and construction
  way["highway"="construction"](${bbox});
  way["highway"="road_works"](${bbox});
  node["highway"="road_works"](${bbox});
  way["construction"="road"](${bbox});
  node["construction"="road"](${bbox});

  // Road access restrictions
  way["highway"]["access"="no"]["foot"!="yes"]["motor_vehicle"!="yes"](${bbox});

  // Mapped hazards
  node["hazard"](${bbox});
  way["hazard"](${bbox});
);

out center;
`.trim();
}

// ============================================================
// OSM DATA PARSING
// ============================================================

function parseOsmElements(elements: any[]): OsmViewportLayerData {
  const amenitiesMap = new Map<string, OsmAmenityPin>();
  const incidentsMap = new Map<string, RoadIncidentPin>();

  for (const el of elements || []) {
    const tags: Record<string, string> = el?.tags || {};

    const lat = Number(el?.lat ?? el?.center?.lat);
    const lon = Number(el?.lon ?? el?.center?.lon);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      continue;
    }

    const osmKey = `${el.type || 'node'}-${el.id}`;

    // --------------------------------------------------------
    // 1. PUBLIC RESTROOMS
    // --------------------------------------------------------

    if (tags.amenity === 'toilets') {
      const feeTag = (tags.fee || '').toLowerCase();

      const isFree =
        feeTag === 'no'
          ? true
          : feeTag === 'yes'
            ? false
            : undefined;

      const wheelchair =
        (tags.wheelchair || '').toLowerCase() === 'yes';

      const parts: string[] = [];

      if (isFree === true) {
        parts.push('Free entry');
      } else if (isFree === false) {
        parts.push(
          tags.charge ? `Fee: ${tags.charge}` : 'Paid entry'
        );
      }

      if (wheelchair) {
        parts.push('Wheelchair accessible');
      }

      if (tags.opening_hours) {
        parts.push(tags.opening_hours);
      }

      if (!parts.length && tags.operator) {
        parts.push(tags.operator);
      }

      amenitiesMap.set(`restroom:${osmKey}`, {
        id: `osm-restroom-${osmKey}`,
        kind: 'restroom',
        name:
          tags.name ||
          tags.description ||
          'Public Restroom',
        subtitle:
          parts.join(' · ') ||
          'OpenStreetMap public toilet',
        latitude: lat,
        longitude: lon,
        isFree,
        wheelchair,
        openingHours: tags.opening_hours,
        operator: tags.operator,
        source: 'OpenStreetMap',
      });
    }

    // --------------------------------------------------------
    // 2. WIFI HOTSPOTS
    // --------------------------------------------------------

    const internetAccess = (
      tags.internet_access || ''
    ).toLowerCase();

    const isWifi =
      internetAccess === 'wlan' ||
      internetAccess === 'yes' ||
      internetAccess === 'public' ||
      (tags.wifi || '').toLowerCase() === 'yes' ||
      tags.amenity === 'internet_cafe';

    if (isWifi) {
      const feeTag = (
        tags['internet_access:fee'] ||
        tags.fee ||
        ''
      ).toLowerCase();

      const isFree =
        feeTag === 'no'
          ? true
          : feeTag === 'yes'
            ? false
            : undefined;

      const ssid =
        tags['internet_access:ssid'] ||
        tags.ssid;

      const venueType =
        tags.amenity ||
        tags.shop ||
        tags.tourism ||
        tags.office;

      const parts: string[] = [];

      if (ssid) {
        parts.push(`SSID: ${ssid}`);
      }

      if (isFree === true) {
        parts.push('Free WiFi');
      } else if (isFree === false) {
        parts.push('Paid WiFi');
      }

      if (venueType) {
        parts.push(venueType.replace(/_/g, ' '));
      }

      if (tags.opening_hours) {
        parts.push(tags.opening_hours);
      }

      amenitiesMap.set(`wifi:${osmKey}`, {
        id: `osm-wifi-${osmKey}`,
        kind: 'wifi',
        name:
          tags.name ||
          (ssid ? `WiFi (${ssid})` : 'WiFi Hotspot'),
        subtitle:
          parts.join(' · ') ||
          'OpenStreetMap WiFi location',
        latitude: lat,
        longitude: lon,
        isFree,
        ssid,
        openingHours: tags.opening_hours,
        operator:
          tags['internet_access:operator'] ||
          tags.operator,
        source: 'OpenStreetMap',
      });
    }

    // --------------------------------------------------------
    // 3. ROAD CLOSURES / ROADWORKS / HAZARDS
    // --------------------------------------------------------

    const isRoadClosureOrWork =
      tags.highway === 'construction' ||
      tags.highway === 'road_works' ||
      tags.construction === 'road' ||
      Boolean(tags.hazard) ||
      (
        Boolean(tags.highway) &&
        tags.access === 'no' &&
        tags.motor_vehicle !== 'yes'
      );

    if (isRoadClosureOrWork) {
      const isHazard = Boolean(tags.hazard);

      const roadName =
        tags.name ||
        tags.ref ||
        tags['addr:street'] ||
        undefined;

      const kind: RoadIncidentPin['kind'] =
        isHazard ? 'hazard' : 'closure';

      const title = isHazard
        ? `Road Hazard: ${(tags.hazard || '').replace(/_/g, ' ')}`
        : (
            tags.highway === 'construction' ||
            tags.highway === 'road_works' ||
            tags.construction
          )
            ? `Roadworks${roadName ? ` · ${roadName}` : ''}`
            : `Road Closed${roadName ? ` · ${roadName}` : ''}`;

      const descParts: string[] = [];

      if (roadName) {
        descParts.push(roadName);
      }

      if (tags.note) {
        descParts.push(tags.note);
      }

      if (tags.description) {
        descParts.push(tags.description);
      }

      if (
        tags.construction &&
        tags.construction !== 'yes'
      ) {
        descParts.push(
          `Type: ${tags.construction.replace(/_/g, ' ')}`
        );
      }

      incidentsMap.set(`incident:${osmKey}`, {
        id: `osm-incident-${osmKey}`,
        kind,
        title,
        description:
          descParts.join(' · ') ||
          'Mapped closure or roadworks on OpenStreetMap',
        roadName,
        latitude: lat,
        longitude: lon,
        severity:
          tags.access === 'no' || tags.hazard
            ? 'high'
            : 'medium',
        source: 'OpenStreetMap',
      });
    }
  }

  return {
    amenities: Array.from(amenitiesMap.values()),
    incidents: Array.from(incidentsMap.values()),
  };
}

// ============================================================
// OVERPASS REQUEST
// ============================================================

async function requestOverpass(
  endpoint: string,
  query: string
): Promise<OsmViewportLayerData> {
  const controller = new AbortController();

  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type':
          'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Overpass HTTP ${response.status}: ${endpoint}`
      );
    }

    const json = await response.json();

    if (!json || !Array.isArray(json.elements)) {
      throw new Error('Invalid Overpass API response');
    }

    return parseOsmElements(json.elements);
  } finally {
    // Keep the timeout active until the response body is parsed.
    clearTimeout(timeoutId);
  }
}

// ============================================================
// MAIN VIEWPORT DATA FUNCTION
// ============================================================

export async function fetchOsmViewportData(
  bounds: GeoBounds
): Promise<OsmViewportLayerData> {
  if (!isValidBounds(bounds)) {
    console.warn('Invalid map bounds supplied to Overpass');
    return emptyOsmData();
  }

  const clamped = clampBounds(bounds);
  const cacheKey = getCacheKey(clamped);

  // ----------------------------------------------------------
  // 1. CHECK CACHE
  // ----------------------------------------------------------

  const cached = osmTileCache.get(cacheKey);

  if (
    cached &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return cached.data;
  }

  // ----------------------------------------------------------
  // 2. CHECK EXISTING REQUEST
  // ----------------------------------------------------------

  const existingRequest = inFlightRequests.get(cacheKey);

  if (existingRequest) {
    return existingRequest;
  }

  // ----------------------------------------------------------
  // 3. REQUEST DATA WITH AUTOMATIC FALLBACK
  // ----------------------------------------------------------

  const requestPromise = (async (): Promise<OsmViewportLayerData> => {
    const query = buildOverpassQuery(clamped);

    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        console.info(`Fetching OSM data from ${endpoint}`);

        const parsed = await requestOverpass(
          endpoint,
          query
        );

        // Save successful response in memory.
        osmTileCache.set(cacheKey, {
          fetchedAt: Date.now(),
          data: parsed,
        });

        console.info(
          `OSM data loaded: ${parsed.amenities.length} amenities, ${parsed.incidents.length} incidents`
        );

        return parsed;

      } catch (error) {
        console.warn(
          `Overpass endpoint failed: ${endpoint}`,
          error
        );

        // Continue to the next endpoint.
      }
    }

    // --------------------------------------------------------
    // 4. FALLBACK TO STALE CACHE
    // --------------------------------------------------------

    if (cached) {
      console.warn(
        'All Overpass servers unavailable. Using stale cached data.'
      );

      return cached.data;
    }

    // --------------------------------------------------------
    // 5. NO DATA AVAILABLE
    // --------------------------------------------------------

    console.warn(
      'All Overpass servers unavailable and no cached data exists.'
    );

    return emptyOsmData();
  })();

  // Register the request to prevent duplicate calls.
  inFlightRequests.set(cacheKey, requestPromise);

  try {
    return await requestPromise;
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

// ============================================================
// OPTIONAL CACHE MANAGEMENT
// ============================================================

export function clearOsmCache(): void {
  osmTileCache.clear();
}

export function getOsmCacheSize(): number {
  return osmTileCache.size;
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

      // Filter by map bounds.
      if (bounds) {
        const pad = 0.08;

        if (
          lat < bounds.south - pad ||
          lat > bounds.north + pad ||
          lng < bounds.west - pad ||
          lng > bounds.east + pad
        ) {
          return;
        }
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

    return incidents;

  } catch (error) {
    console.warn(
      'Error loading community road incidents:',
      error
    );

    return [];
  }
}
