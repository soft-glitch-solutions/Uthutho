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