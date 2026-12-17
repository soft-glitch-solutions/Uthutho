import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronRight,
  CloudSun,
  Bus,
  Footprints,
  Gamepad2,
  Menu,
  Navigation,
  Search,
  Toilet,
  Train,
  TriangleAlert,
  User,
  Wifi,
  X,
} from 'lucide-react-native';

import ScreenTransition from '@/components/ScreenTransition';
import WaitingDrawer from '@/components/WaitingDrawer';
import SimpleDebugPanel from '@/components/debug/SimpleDebugPanel';
import RateTripModal from '@/components/home/RateTripModal';
import SearchOverlay from '@/components/home/SearchOverlay';
import StopRoutesSheet from '@/components/home/StopRoutesSheet';
import HomeMapControls, {
  HomeMapLayerToggles,
  HomeMapQuickDestinations,
} from '@/components/home/HomeMapControls';
import WazeHomeMap, { HomeMapHub, HomeMapStop, MapViewport } from '@/components/home/WazeHomeMap';
import { useJourneyContext } from '@/context/JourneyContext';
import { useJourneyData } from '@/components/journey/hooks/useJourneyData';
import { useJourneyActions } from '@/components/journey/hooks/useJourneyActions';
import { useLocationUpdates } from '@/components/journey/hooks/useLocationUpdates';
import { useTheme } from '@/context/ThemeContext';
import { useTutorial } from '@/context/TutorialContext';
import { supabase } from '@/lib/supabase';
import {
  fetchCommunityRoadIncidents,
  fetchOsmViewportData,
  type GeoBounds,
  type OsmAmenityPin,
  type RoadIncidentPin,
} from '@/services/osmMapDataService';
import { findTransitRouteOptions, TransitRouteSearchResult } from '@/services/routePlanningService';
import { calculateDistance } from '@/utils/distance';
import { STOP_PERIMETER_KM, STOP_PERIMETER_METERS } from '@/utils/mapConfig';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const isDesktop = SCREEN_WIDTH >= 1024;
const READY_GREEN = '#10b981';
const HOME_MAP_CACHE_KEY = '@uthutho/home-map-cache-v1';
const HOME_MAP_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHED_HOME_STOPS = 300;
const MAX_CACHED_HOME_HUBS = 100;
const MAX_CACHED_MAP_BOUNDS = 12;

interface HomeMapCacheSnapshot {
  version: 1;
  savedAt: number;
  stops: any[];
  hubs: HomeMapHub[];
  coveredBounds: GeoBounds[];
}

interface SavedMapDestination {
  label: string;
  address: string;
  latitude: number;
  longitude: number;
}

function parseSavedMapDestination(value: unknown): SavedMapDestination | null {
  if (typeof value !== 'string') return null;

  try {
    const parsed = JSON.parse(value);
    const latitude = Number(parsed?.latitude);
    const longitude = Number(parsed?.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    return {
      label: String(parsed.label || parsed.address || 'Saved location'),
      address: String(parsed.fullAddress || parsed.address || parsed.label || ''),
      latitude,
      longitude,
    };
  } catch (error) {
    console.warn('Could not read a saved map destination:', error);
    return null;
  }
}

function isValidGeoBounds(bounds: GeoBounds): boolean {
  return (
    Number.isFinite(bounds.north) &&
    Number.isFinite(bounds.south) &&
    Number.isFinite(bounds.east) &&
    Number.isFinite(bounds.west) &&
    bounds.north > bounds.south &&
    bounds.east > bounds.west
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

function padGeoBounds(bounds: GeoBounds): GeoBounds {
  const latPadding = Math.max(0.015, (bounds.north - bounds.south) * 0.2);
  const lngPadding = Math.max(0.015, (bounds.east - bounds.west) * 0.2);
  return {
    north: Math.min(90, bounds.north + latPadding),
    south: Math.max(-90, bounds.south - latPadding),
    east: Math.min(180, bounds.east + lngPadding),
    west: Math.max(-180, bounds.west - lngPadding),
  };
}

function getNearbyGeoBounds(latitude: number, longitude: number): GeoBounds {
  const radius = 0.02;
  return {
    north: Math.min(90, latitude + radius),
    south: Math.max(-90, latitude - radius),
    east: Math.min(180, longitude + radius),
    west: Math.max(-180, longitude - radius),
  };
}

interface LocationCoords {
  lat: number;
  lng: number;
  speed: number | null;
  accuracy: number | null;
  heading: number | null;
  timestamp: number;
}

type JourneyFeedbackTopic = 'stop_safety' | 'transport_cleanliness' | 'fare_accuracy';

interface JourneyFeedbackPrompt {
  topic: JourneyFeedbackTopic;
  question: string;
  answers: Array<{ value: string; label: string }>;
}

const JOURNEY_FEEDBACK_PROMPTS: Record<JourneyFeedbackTopic, JourneyFeedbackPrompt> = {
  stop_safety: {
    topic: 'stop_safety',
    question: 'How safe do you feel at this stop?',
    answers: [
      { value: 'safe', label: 'Safe' },
      { value: 'okay', label: 'Okay' },
      { value: 'unsafe', label: 'Unsafe' },
    ],
  },
  transport_cleanliness: {
    topic: 'transport_cleanliness',
    question: 'How clean is your transport?',
    answers: [
      { value: 'clean', label: 'Clean' },
      { value: 'needs_cleaning', label: 'Could be cleaner' },
      { value: 'dirty', label: 'Dirty' },
    ],
  },
  fare_accuracy: {
    topic: 'fare_accuracy',
    question: 'Was the listed fare correct?',
    answers: [
      { value: 'correct', label: 'Yes' },
      { value: 'incorrect', label: 'No' },
      { value: 'not_sure', label: 'Not sure' },
    ],
  },
};

function formatDistanceLabel(distanceMeters: number): string {
  if (distanceMeters < 1000) {
    return `${distanceMeters} m`;
  }
  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams();
  const { colors, isDark } = useTheme();
  const { setShowTutorial } = useTutorial();
  const { activeJourney, loading: journeyLoading, refreshActiveJourney } = useJourneyContext();
  const journeyData = useJourneyData();
  const journeyDataRef = useRef(journeyData);
  journeyDataRef.current = journeyData;
  const {
    locationPermission,
    setLocationPermission,
    isUpdatingLocation,
  } = useLocationUpdates(
    journeyData.participantStatus,
    activeJourney?.id,
    journeyData.currentUserId
  );
  const journeyActions = useJourneyActions(
    journeyData.currentUserId,
    journeyData.participantStatus,
    journeyData.setParticipantStatus,
    locationPermission,
    setLocationPermission,
    activeJourney,
    refreshActiveJourney,
    journeyData.loadOtherPassengers,
    journeyData.loadJourneyStops,
    journeyData.setUserStopName
  );

  const [userLocation, setUserLocation] = useState<LocationCoords | null>(null);
  const userLocationRef = useRef<LocationCoords | null>(null);
  userLocationRef.current = userLocation;
  const [journeyDistanceKm, setJourneyDistanceKm] = useState(0);
  const [journeyMovementMode, setJourneyMovementMode] = useState<'walking' | 'vehicle' | 'stationary'>('stationary');
  const [isJourneyActionLoading, setIsJourneyActionLoading] = useState(false);
  const [answeredJourneyFeedback, setAnsweredJourneyFeedback] = useState<JourneyFeedbackTopic[]>([]);
  const [journeyFeedbackLoading, setJourneyFeedbackLoading] = useState(false);
  const [journeyFeedbackError, setJourneyFeedbackError] = useState(false);
  const [submittingFeedbackTopic, setSubmittingFeedbackTopic] = useState<JourneyFeedbackTopic | null>(null);
  const [stopSafetySummary, setStopSafetySummary] = useState<{
    reportCount: number;
    safeCount: number;
    concernCount: number;
  } | null>(null);
  const [stopSafetyRefreshNonce, setStopSafetyRefreshNonce] = useState(0);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(true);

  const [userProfile, setUserProfile] = useState<any>(null);
  const [savedDestinations, setSavedDestinations] = useState<{
    home: SavedMapDestination | null;
    work: SavedMapDestination | null;
  }>({ home: null, work: null });
  const [searchedLocation, setSearchedLocation] = useState<{ latitude: number; longitude: number; name: string; fullAddress: string } | null>(null);
  const [transitSearchResult, setTransitSearchResult] = useState<TransitRouteSearchResult | null>(null);
  const [selectedTransitRouteId, setSelectedTransitRouteId] = useState<string | null>(null);
  const [transitRoutesLoading, setTransitRoutesLoading] = useState(false);
  const [transitRoutesError, setTransitRoutesError] = useState<string | null>(null);
  const [weather, setWeather] = useState<{ temperature: number; apparentTemperature: number; label: string } | null>(null);
  const [selectedHub, setSelectedHub] = useState<HomeMapHub | null>(null);
  const [hubRoutes, setHubRoutes] = useState<any[]>([]);
  const [hubRoutesLoading, setHubRoutesLoading] = useState(false);
  const [rawStops, setRawStops] = useState<any[]>([]);
  const [rawHubs, setRawHubs] = useState<HomeMapHub[]>([]);
  const [mapCacheHydrated, setMapCacheHydrated] = useState(false);
  const [waitingCounts, setWaitingCounts] = useState<Record<string, number>>({});
  const [isStopsLoading, setIsStopsLoading] = useState(true);
  const [viewport, setViewport] = useState<MapViewport | null>(null);
  const viewportRef = useRef<MapViewport | null>(null);
  const stopsCacheRef = useRef<Map<string, any>>(new Map());
  const hubsCacheRef = useRef<Map<string, HomeMapHub>>(new Map());
  const coveredMapBoundsRef = useRef<GeoBounds[]>([]);
  const mapCacheWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewportFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousJourneyLocationRef = useRef<LocationCoords | null>(null);
  const refreshJourneyRef = useRef(refreshActiveJourney);
  refreshJourneyRef.current = refreshActiveJourney;

  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedAmenityId, setSelectedAmenityId] = useState<string | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [isCardDismissed, setIsCardDismissed] = useState(true);
  const [showAllPerimeters, setShowAllPerimeters] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
  const [showStopsOnMap, setShowStopsOnMap] = useState(false);
  const [showHubsOnMap, setShowHubsOnMap] = useState(false);
  const [showRestrooms, setShowRestrooms] = useState(false);
  const [showWifi, setShowWifi] = useState(false);
  const [showIncidents, setShowIncidents] = useState(false);
  const [osmAmenities, setOsmAmenities] = useState<OsmAmenityPin[]>([]);
  const [osmIncidents, setOsmIncidents] = useState<RoadIncidentPin[]>([]);
  const [communityIncidents, setCommunityIncidents] = useState<RoadIncidentPin[]>([]);
  const [isLayersLoading, setIsLayersLoading] = useState(false);
  const osmFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledSearchParamRef = useRef<string | null>(null);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [focusStopNonce, setFocusStopNonce] = useState(0);

  const [isSearchOverlayVisible, setIsSearchOverlayVisible] = useState(false);
  const [searchBarY, setSearchBarY] = useState(80);
  const searchPillRef = useRef<View>(null);

  const [waitingDrawerStop, setWaitingDrawerStop] = useState<HomeMapStop | null>(null);
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [journeyRatingId, setJourneyRatingId] = useState<string | null>(null);

  // Fetch user profile
  const fetchUserProfile = useCallback(async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) {
        router.replace('/auth');
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('first_name, points, avatar_url, home, work')
        .eq('id', userId)
        .single();

      if (!error && data) {
        setUserProfile(data);
        setSavedDestinations({
          home: parseSavedMapDestination(data.home),
          work: parseSavedMapDestination(data.work),
        });
      }
    } catch (error) {
      console.error('Error loading user profile:', error);
    }
  }, [router]);

  const persistHomeMapCache = useCallback(() => {
    if (mapCacheWriteTimerRef.current) {
      clearTimeout(mapCacheWriteTimerRef.current);
    }

    mapCacheWriteTimerRef.current = setTimeout(() => {
      const snapshot: HomeMapCacheSnapshot = {
        version: 1,
        savedAt: Date.now(),
        stops: Array.from(stopsCacheRef.current.values()),
        hubs: Array.from(hubsCacheRef.current.values()),
        coveredBounds: coveredMapBoundsRef.current,
      };
      void AsyncStorage.setItem(HOME_MAP_CACHE_KEY, JSON.stringify(snapshot)).catch((error) => {
        console.error('Could not save the home map cache:', error);
      });
    }, 250);
  }, []);

  useEffect(() => {
    let active = true;

    const hydrateMapCache = async () => {
      try {
        const serialized = await AsyncStorage.getItem(HOME_MAP_CACHE_KEY);
        if (serialized) {
          const snapshot = JSON.parse(serialized) as Partial<HomeMapCacheSnapshot>;
          if (snapshot.version === 1 && Array.isArray(snapshot.stops) && Array.isArray(snapshot.hubs)) {
            const stops = snapshot.stops
              .filter((stop) =>
                stop?.id &&
                Number.isFinite(Number(stop.latitude)) &&
                Number.isFinite(Number(stop.longitude))
              )
              .slice(-MAX_CACHED_HOME_STOPS);
            const hubs = snapshot.hubs
              .filter((hub) =>
                hub?.id &&
                Number.isFinite(Number(hub.latitude)) &&
                Number.isFinite(Number(hub.longitude))
              )
              .slice(-MAX_CACHED_HOME_HUBS)
              .map((hub) => ({
                id: String(hub.id),
                name: String(hub.name || 'Transport hub'),
                latitude: Number(hub.latitude),
                longitude: Number(hub.longitude),
              }));

            const mergedStops = new Map(stops.map((stop) => [String(stop.id), stop]));
            stopsCacheRef.current.forEach((stop, id) => mergedStops.set(id, stop));
            while (mergedStops.size > MAX_CACHED_HOME_STOPS) {
              const oldestId = mergedStops.keys().next().value;
              if (oldestId === undefined) break;
              mergedStops.delete(oldestId);
            }
            stopsCacheRef.current = mergedStops;

            const mergedHubs = new Map(hubs.map((hub) => [hub.id, hub]));
            hubsCacheRef.current.forEach((hub, id) => mergedHubs.set(id, hub));
            while (mergedHubs.size > MAX_CACHED_HOME_HUBS) {
              const oldestId = mergedHubs.keys().next().value;
              if (oldestId === undefined) break;
              mergedHubs.delete(oldestId);
            }
            hubsCacheRef.current = mergedHubs;

            const isFresh =
              Number.isFinite(Number(snapshot.savedAt)) &&
              Date.now() - Number(snapshot.savedAt) < HOME_MAP_CACHE_TTL_MS;
            const savedCoverage =
              isFresh && Array.isArray(snapshot.coveredBounds)
                ? snapshot.coveredBounds
                    .filter(isValidGeoBounds)
                    .slice(0, MAX_CACHED_MAP_BOUNDS)
                : [];
            coveredMapBoundsRef.current = [
              ...coveredMapBoundsRef.current,
              ...savedCoverage,
            ].slice(0, MAX_CACHED_MAP_BOUNDS);

            if (active) {
              setRawStops(Array.from(mergedStops.values()));
              setRawHubs(Array.from(mergedHubs.values()));
              if (mergedStops.size > 0 || mergedHubs.size > 0) {
                setIsStopsLoading(false);
              }
            }
          }
        }
      } catch (error) {
        console.error('Could not restore the home map cache:', error);
      } finally {
        if (active) setMapCacheHydrated(true);
      }
    };

    void hydrateMapCache();
    return () => {
      active = false;
    };
  }, []);

  const mergeStopsIntoCache = useCallback((rows: any[]) => {
    if (!rows || rows.length === 0) return;
    const cache = stopsCacheRef.current;
    rows.forEach((row) => {
      if (row?.id) {
        cache.set(row.id, row);
      }
    });
    while (cache.size > MAX_CACHED_HOME_STOPS) {
      const oldestId = cache.keys().next().value;
      if (oldestId === undefined) break;
      cache.delete(oldestId);
    }
    setRawStops(Array.from(cache.values()));
    persistHomeMapCache();
  }, [persistHomeMapCache]);

  // Fetch stops within a bounding box (used both initially and as user zooms out / pans)
  const fetchStopsInBounds = useCallback(
    async (bounds?: GeoBounds) => {
      const currentUserLocation = userLocationRef.current;
      const requestedBounds =
        bounds ??
        (currentUserLocation
          ? viewportRef.current ?? getNearbyGeoBounds(currentUserLocation.lat, currentUserLocation.lng)
          : undefined);
      if (!requestedBounds) {
        setIsStopsLoading(false);
        return false;
      }
      if (coveredMapBoundsRef.current.some((covered) => boundsContain(covered, requestedBounds))) {
        return false;
      }

      const queryBounds = padGeoBounds(requestedBounds);
      const hasCachedMapData =
        Array.from(stopsCacheRef.current.values()).some((stop) => {
          const latitude = Number(stop.latitude);
          const longitude = Number(stop.longitude);
          return (
            latitude >= queryBounds.south &&
            latitude <= queryBounds.north &&
            longitude >= queryBounds.west &&
            longitude <= queryBounds.east
          );
        }) ||
        Array.from(hubsCacheRef.current.values()).some(
          (hub) =>
            hub.latitude >= queryBounds.south &&
            hub.latitude <= queryBounds.north &&
            hub.longitude >= queryBounds.west &&
            hub.longitude <= queryBounds.east
        );
      if (!hasCachedMapData) setIsStopsLoading(true);
      try {
        let stopsQuery = supabase
          .from('stops')
          .select('id, name, latitude, longitude, image_url, routes(name)');

        stopsQuery = stopsQuery
          .gte('latitude', queryBounds.south)
          .lte('latitude', queryBounds.north)
          .gte('longitude', queryBounds.west)
          .lte('longitude', queryBounds.east)
          .limit(180);

        let hubsQuery = supabase
          .from('hubs')
          .select('id, name, latitude, longitude')
          .gte('latitude', queryBounds.south)
          .lte('latitude', queryBounds.north)
          .gte('longitude', queryBounds.west)
          .lte('longitude', queryBounds.east)
          .limit(100);

        const [stopsRes, hubsRes] = await Promise.allSettled([stopsQuery, hubsQuery]);
        const stopsSucceeded = stopsRes.status === 'fulfilled' && !stopsRes.value.error;
        const hubsSucceeded = hubsRes.status === 'fulfilled' && !hubsRes.value.error;

        if (stopsRes.status === 'rejected') {
          console.error('Could not load map stops:', stopsRes.reason);
        } else if (stopsRes.value.error) {
          console.error('Could not load map stops:', stopsRes.value.error);
        }

        if (hubsRes.status === 'rejected') {
          console.error('Could not load map hubs:', hubsRes.reason);
        } else if (hubsRes.value.error) {
          console.error('Could not load map hubs:', hubsRes.value.error);
        }

        if (stopsRes.status === 'fulfilled' && stopsSucceeded && stopsRes.value.data) {
          mergeStopsIntoCache(stopsRes.value.data);
        }

        if (hubsRes.status === 'fulfilled' && hubsSucceeded && hubsRes.value.data) {
          hubsRes.value.data.forEach((hub: any) => {
            if (hub?.id && Number.isFinite(Number(hub.latitude)) && Number.isFinite(Number(hub.longitude))) {
              hubsCacheRef.current.set(hub.id, {
                id: hub.id,
                name: hub.name || 'Transport hub',
                latitude: Number(hub.latitude),
                longitude: Number(hub.longitude),
              });
            }
          });
          while (hubsCacheRef.current.size > MAX_CACHED_HOME_HUBS) {
            const oldestId = hubsCacheRef.current.keys().next().value;
            if (oldestId === undefined) break;
            hubsCacheRef.current.delete(oldestId);
          }
          setRawHubs(Array.from(hubsCacheRef.current.values()));
          persistHomeMapCache();
        }

        if (
          stopsSucceeded &&
          hubsSucceeded &&
          !coveredMapBoundsRef.current.some((covered) => boundsContain(covered, queryBounds))
        ) {
          coveredMapBoundsRef.current = [queryBounds, ...coveredMapBoundsRef.current]
            .slice(0, MAX_CACHED_MAP_BOUNDS);
          persistHomeMapCache();
        }
        return stopsSucceeded && hubsSucceeded;
      } catch (error) {
        console.error('Error fetching map stops and hubs:', error);
        return false;
      } finally {
        if (!hasCachedMapData) setIsStopsLoading(false);
      }
    },
    [mergeStopsIntoCache, persistHomeMapCache]
  );

  const fetchWaitingCounts = useCallback(async () => {
    const stopIds = Array.from(stopsCacheRef.current.keys());
    if (!stopIds.length) {
      setWaitingCounts({});
      return;
    }

    try {
      const { data, error } = await supabase
        .from('stop_waiting')
        .select('stop_id')
        .in('stop_id', stopIds)
        .gt('expires_at', new Date().toISOString());
      if (error) throw error;

      const counts: Record<string, number> = {};
      data?.forEach((row: any) => {
        if (row.stop_id) counts[row.stop_id] = (counts[row.stop_id] || 0) + 1;
      });
      setWaitingCounts(counts);
    } catch (error) {
      console.error('Error fetching stop waiting counts:', error);
    }
  }, []);

  const fetchStopsAndWaiting = useCallback(async (
    bounds?: GeoBounds,
    forceWaitingRefresh = false
  ) => {
    const fetchedStops = await fetchStopsInBounds(bounds ?? viewportRef.current ?? undefined);
    if (fetchedStops || forceWaitingRefresh) await fetchWaitingCounts();
  }, [fetchStopsInBounds, fetchWaitingCounts]);

  const scheduleWaitingCountRefresh = useCallback(() => {
    if (waitingRefreshTimerRef.current) return;
    waitingRefreshTimerRef.current = setTimeout(() => {
      waitingRefreshTimerRef.current = null;
      void fetchWaitingCounts();
    }, 500);
  }, [fetchWaitingCounts]);

  const fetchMapLayersInBounds = useCallback(async (bounds: GeoBounds) => {
    const loadAmenities = showRestrooms || showWifi;
    const loadIncidents = showIncidents;
    if (!loadAmenities && !loadIncidents) return;

    setIsLayersLoading(true);
    try {
      const [osmRes, communityRes] = await Promise.allSettled([
        loadAmenities
          ? fetchOsmViewportData(bounds)
          : Promise.resolve({ amenities: [], incidents: [] }),
        loadIncidents ? fetchCommunityRoadIncidents(bounds) : Promise.resolve([]),
      ]);
      if (osmRes.status === 'fulfilled') {
        setOsmAmenities(osmRes.value.amenities);
        setOsmIncidents(osmRes.value.incidents);
      } else {
        console.error('Could not load map amenities:', osmRes.reason);
      }
      if (communityRes.status === 'fulfilled') {
        setCommunityIncidents(communityRes.value);
      } else {
        console.error('Could not load map incidents:', communityRes.reason);
      }
    } finally {
      setIsLayersLoading(false);
    }
  }, [showIncidents, showRestrooms, showWifi]);

  // Request & watch live GPS location (uses browser Geolocation on web to avoid expo-location removeSubscription bug)
  const startLocationTracking = useCallback(async (): Promise<(() => void) | null> => {
    setIsLocating(true);
    setLocationError(null);
    let nearbyStopsRequested = false;
    const requestNearbyStops = (latitude: number, longitude: number) => {
      if (nearbyStopsRequested) return;
      nearbyStopsRequested = true;
      void fetchStopsAndWaiting(getNearbyGeoBounds(latitude, longitude), true);
    };

    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setLocationError('Geolocation is not supported in this browser.');
        setIsLocating(false);
        setIsStopsLoading(false);
        return null;
      }

      return new Promise((resolve) => {
        let resolved = false;
        let watchId: number | null = null;

        const stopWatch = () => {
          if (watchId !== null) {
            try {
              navigator.geolocation.clearWatch(watchId);
            } catch {
              // ignore
            }
            watchId = null;
          }
        };

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserLocation({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              speed: pos.coords.speed,
              accuracy: pos.coords.accuracy,
              heading: pos.coords.heading,
              timestamp: pos.timestamp,
            });
            requestNearbyStops(pos.coords.latitude, pos.coords.longitude);
            setIsLocating(false);
            watchId = navigator.geolocation.watchPosition(
              (update) => {
                setUserLocation({
                  lat: update.coords.latitude,
                  lng: update.coords.longitude,
                  speed: update.coords.speed,
                  accuracy: update.coords.accuracy,
                  heading: update.coords.heading,
                  timestamp: update.timestamp,
                });
              },
              () => {
                // Keep last known position if watch tick fails
              },
              { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
            );
            if (!resolved) {
              resolved = true;
              resolve(stopWatch);
            }
          },
          () => {
            setLocationError('Enable location access to see stops and journey perimeters around you.');
            setIsLocating(false);
            setIsStopsLoading(false);
            if (!resolved) {
              resolved = true;
              resolve(null);
            }
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
        );
      });
    }

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationError('Enable location access to see stops and journey perimeters around you.');
        setIsLocating(false);
        setIsStopsLoading(false);
        return null;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setUserLocation({
        lat: current.coords.latitude,
        lng: current.coords.longitude,
        speed: current.coords.speed,
        accuracy: current.coords.accuracy,
        heading: current.coords.heading,
        timestamp: current.timestamp,
      });
      requestNearbyStops(current.coords.latitude, current.coords.longitude);
      setIsLocating(false);

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 10,
          timeInterval: 5000,
        },
        (loc) => {
          setUserLocation({
            lat: loc.coords.latitude,
            lng: loc.coords.longitude,
            speed: loc.coords.speed,
            accuracy: loc.coords.accuracy,
            heading: loc.coords.heading,
            timestamp: loc.timestamp,
          });
        }
      );

      return () => {
        try {
          subscription?.remove?.();
        } catch {
          // ignore
        }
      };
    } catch (error) {
      console.error('Error tracking location:', error);
      setLocationError('Unable to detect your location right now.');
      setIsLocating(false);
      setIsStopsLoading(false);
      return null;
    }
  }, [fetchStopsAndWaiting]);

  useFocusEffect(useCallback(() => {
    if (!mapCacheHydrated) return;

    fetchUserProfile();

    let stopTracking: (() => void) | null = null;
    let isMounted = true;

    startLocationTracking().then((cleanup) => {
      if (!isMounted && cleanup) {
        cleanup();
        return;
      }
      stopTracking = cleanup;
    });

    const waitingChannel = supabase
      .channel('home_stop_waiting_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stop_waiting' },
        () => {
          scheduleWaitingCountRefresh();
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      stopTracking?.();
      if (waitingRefreshTimerRef.current) {
        clearTimeout(waitingRefreshTimerRef.current);
        waitingRefreshTimerRef.current = null;
      }
      if (viewportFetchTimerRef.current) {
        clearTimeout(viewportFetchTimerRef.current);
        viewportFetchTimerRef.current = null;
      }
      if (osmFetchTimerRef.current) {
        clearTimeout(osmFetchTimerRef.current);
        osmFetchTimerRef.current = null;
      }
      supabase.removeChannel(waitingChannel);
    };
  }, [
    fetchUserProfile,
    fetchStopsAndWaiting,
    mapCacheHydrated,
    scheduleWaitingCountRefresh,
    startLocationTracking,
  ]));

  useEffect(() => {
    setJourneyDistanceKm(0);
    setJourneyMovementMode('stationary');
    previousJourneyLocationRef.current = null;
    if (activeJourney?.id) {
      setSelectedStopId(null);
      setIsCardDismissed(true);
      setSearchedLocation(null);
    }
  }, [activeJourney?.id]);

  useEffect(() => {
    if (!activeJourney || !userLocation) {
      previousJourneyLocationRef.current = null;
      setJourneyMovementMode('stationary');
      return;
    }
    const previous = previousJourneyLocationRef.current;
    let speedMetersPerSecond = userLocation.speed ?? -1;
    if (previous) {
      const segmentKm = calculateDistance(previous.lat, previous.lng, userLocation.lat, userLocation.lng);
      const elapsedSeconds = (userLocation.timestamp - previous.timestamp) / 1000;
      // Ignore GPS jitter and implausible jumps; count only actual movement segments.
      if (segmentKm >= 0.008 && segmentKm <= 1.5) {
        setJourneyDistanceKm((distance) => distance + segmentKm);
      }
      if (speedMetersPerSecond < 0 && elapsedSeconds > 0) {
        speedMetersPerSecond = (segmentKm * 1000) / elapsedSeconds;
      } else if (speedMetersPerSecond < 0.7 && segmentKm >= 0.003 && elapsedSeconds > 0) {
        speedMetersPerSecond = (segmentKm * 1000) / elapsedSeconds;
      }
    }
    if (
      Number.isFinite(speedMetersPerSecond) &&
      speedMetersPerSecond >= 0 &&
      (userLocation.accuracy === null || userLocation.accuracy <= 50)
    ) {
      setJourneyMovementMode(
        speedMetersPerSecond >= 3.2
          ? 'vehicle'
          : speedMetersPerSecond >= 0.6
            ? 'walking'
            : 'stationary'
      );
    }
    previousJourneyLocationRef.current = userLocation;
  }, [activeJourney?.id, userLocation]);

  useEffect(() => {
    if (!activeJourney?.id) return;
    const channel = supabase
      .channel(`home-active-journey-${activeJourney.id}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'journeys', filter: `id=eq.${activeJourney.id}`,
      }, () => refreshJourneyRef.current?.())
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'stop_waiting', filter: `journey_id=eq.${activeJourney.id}`,
      }, () => {
        refreshJourneyRef.current?.();
        journeyDataRef.current.loadOtherPassengers();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeJourney?.id]);

  useEffect(() => {
    if (!activeJourney?.id) {
      setAnsweredJourneyFeedback([]);
      setJourneyFeedbackLoading(false);
      setJourneyFeedbackError(false);
      return;
    }
    if (!journeyData.currentUserId) {
      setJourneyFeedbackLoading(true);
      return;
    }

    let active = true;
    setJourneyFeedbackLoading(true);
    setJourneyFeedbackError(false);
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('journey_feedback')
          .select('topic')
          .eq('journey_id', activeJourney.id)
          .eq('user_id', journeyData.currentUserId);
        if (error) throw error;
        if (active) {
          setAnsweredJourneyFeedback(
            (data || [])
              .map((row: { topic: string }) => row.topic)
              .filter((topic: string): topic is JourneyFeedbackTopic =>
                topic === 'stop_safety' ||
                topic === 'transport_cleanliness' ||
                topic === 'fare_accuracy'
              )
          );
        }
      } catch (error) {
        console.error('Error loading journey check-ins:', error);
        if (active) setJourneyFeedbackError(true);
      } finally {
        if (active) setJourneyFeedbackLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [activeJourney?.id, journeyData.currentUserId]);

  // Check for pending journey rating
  useEffect(() => {
    const checkForRating = async () => {
      try {
        if (params.showRatingForJourney) {
          setJourneyRatingId(params.showRatingForJourney as string);
          setShowRatingModal(true);
          await AsyncStorage.setItem('handled_rating_param', params.showRatingForJourney as string);
          return;
        }
        const pendingRating = await AsyncStorage.getItem('pending_journey_rating');
        if (pendingRating) {
          await AsyncStorage.removeItem('pending_journey_rating');
          setJourneyRatingId(pendingRating);
          setShowRatingModal(true);
        }
      } catch (error) {
        console.error('Error checking rating modal:', error);
      }
    };
    checkForRating();
  }, [params.showRatingForJourney]);

  // Compute enriched stops for the map (expands as you zoom out) and sorted nearest chips
  const allEnrichedStops: HomeMapStop[] = useMemo(() => {
    if (rawStops.length === 0) return [];
    const origin = searchedLocation
      ? { lat: searchedLocation.latitude, lng: searchedLocation.longitude }
      : userLocation || viewport?.center || { lat: -33.9249, lng: 18.4241 };

    return rawStops
      .filter(
        (s) =>
          typeof s.latitude === 'number' &&
          typeof s.longitude === 'number' &&
          !isNaN(s.latitude) &&
          !isNaN(s.longitude)
      )
      .map((s) => {
        const distanceKm = calculateDistance(origin.lat, origin.lng, s.latitude, s.longitude);
        const distanceMeters = Math.round(distanceKm * 1000);
        const walkingMinutes = Math.max(1, Math.round(distanceKm / 0.0833));
        const routeObj = Array.isArray(s.routes) ? s.routes[0] : s.routes;

        return {
          id: s.id,
          name: s.name,
          latitude: s.latitude,
          longitude: s.longitude,
          distanceKm,
          distanceMeters,
          walkingMinutes,
          isWithinPerimeter: !!userLocation && distanceKm <= STOP_PERIMETER_KM,
          waitingCount: waitingCounts[s.id] || 0,
          routeName: routeObj?.name,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [rawStops, userLocation, searchedLocation, viewport?.center, waitingCounts]);

  // Stops displayed on the map: dynamically includes stops in the zoomed/panned viewport
  const mapStops: HomeMapStop[] = useMemo(() => {
    if (!viewport) {
      return allEnrichedStops.slice(0, 40);
    }
    const latMargin = Math.max(0.01, (viewport.north - viewport.south) * 0.25);
    const lngMargin = Math.max(0.01, (viewport.east - viewport.west) * 0.25);
    const inView = allEnrichedStops.filter(
      (s) =>
        s.latitude >= viewport.south - latMargin &&
        s.latitude <= viewport.north + latMargin &&
        s.longitude >= viewport.west - lngMargin &&
        s.longitude <= viewport.east + lngMargin
    );
    return inView.slice(0, 60);
  }, [allEnrichedStops, viewport]);

  const journeyStopsForMap: HomeMapStop[] = useMemo(() => {
    if (!activeJourney?.stops?.length) return [];
    const orderedStops = [...activeJourney.stops]
      .filter((stop: any) => Number.isFinite(Number(stop.latitude)) && Number.isFinite(Number(stop.longitude)))
      .sort((a: any, b: any) => Number(a.order_number) - Number(b.order_number));
    if (!orderedStops.length) return [];
    const sequence = Number(activeJourney.current_stop_sequence) || Number(orderedStops[0].order_number) || 0;
    const currentStop = orderedStops.find((stop: any) => Number(stop.order_number) === sequence) ||
      orderedStops.find((stop: any) => Number(stop.order_number) > sequence) || orderedStops[0];
    const origin = userLocation || { lat: Number(currentStop.latitude), lng: Number(currentStop.longitude) };
    return orderedStops.map((stop: any) => {
      const latitude = Number(stop.latitude);
      const longitude = Number(stop.longitude);
      const order = Number(stop.order_number);
      const distanceKm = calculateDistance(origin.lat, origin.lng, latitude, longitude);
      return {
        id: stop.id,
        name: stop.name,
        latitude,
        longitude,
        distanceKm,
        distanceMeters: Math.round(distanceKm * 1000),
        walkingMinutes: Math.max(1, Math.round(distanceKm / 0.0833)),
        isWithinPerimeter: false,
        waitingCount: journeyData.otherPassengers.filter((passenger) => passenger.stop_id === stop.id).length,
        journeyStatus: order < Number(currentStop.order_number) ? 'passed' as const
          : order === Number(currentStop.order_number) ? 'current' as const : 'upcoming' as const,
      };
    });
  }, [activeJourney?.id, activeJourney?.stops, activeJourney?.current_stop_sequence, userLocation, journeyData.otherPassengers]);

  const journeyPath = useMemo(
    () => journeyStopsForMap
      .filter((stop) => stop.journeyStatus !== 'passed')
      .map(({ latitude, longitude }) => ({ latitude, longitude })),
    [journeyStopsForMap]
  );
  const mapHubs: HomeMapHub[] = useMemo(() => {
    if (!viewport) return rawHubs.slice(0, 60);
    const latMargin = Math.max(0.01, (viewport.north - viewport.south) * 0.25);
    const lngMargin = Math.max(0.01, (viewport.east - viewport.west) * 0.25);
    return rawHubs.filter((hub) =>
      hub.latitude >= viewport.south - latMargin &&
      hub.latitude <= viewport.north + latMargin &&
      hub.longitude >= viewport.west - lngMargin &&
      hub.longitude <= viewport.east + lngMargin
    ).slice(0, 40);
  }, [rawHubs, viewport]);
  const displayedHubs = activeJourney
    ? []
    : showHubsOnMap
      ? mapHubs
      : selectedHub
        ? [selectedHub]
        : [];

  const nearbyStops: HomeMapStop[] = useMemo(
    () => activeJourney ? journeyStopsForMap : allEnrichedStops.slice(0, 12),
    [activeJourney?.id, journeyStopsForMap, allEnrichedStops]
  );
  const currentJourneyStop = journeyStopsForMap.find((stop) => stop.journeyStatus === 'current');
  const upcomingJourneyStops = journeyStopsForMap.filter((stop) => stop.journeyStatus === 'upcoming');
  const journeyFeedbackPrompt = useMemo(() => {
    if (!activeJourney || journeyData.participantStatus === 'arrived') return null;
    const topic = journeyData.participantStatus === 'waiting'
      ? 'stop_safety'
      : !answeredJourneyFeedback.includes('transport_cleanliness')
        ? 'transport_cleanliness'
        : 'fare_accuracy';
    if (answeredJourneyFeedback.includes(topic)) return null;
    return JOURNEY_FEEDBACK_PROMPTS[topic];
  }, [activeJourney?.id, journeyData.participantStatus, answeredJourneyFeedback]);
  const safetyCheckStopId = journeyData.participantStatus === 'waiting'
    ? journeyData.userStopId || currentJourneyStop?.id || null
    : null;

  useEffect(() => {
    if (!activeJourney?.id || !safetyCheckStopId || journeyData.participantStatus !== 'waiting') {
      setStopSafetySummary(null);
      return;
    }

    let active = true;
    setStopSafetySummary(null);
    void (async () => {
      try {
        const { data, error } = await supabase
          .rpc('get_stop_safety_summary', { target_stop_id: safetyCheckStopId });
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        if (!active || !row) return;
        setStopSafetySummary({
          reportCount: Number(row.report_count) || 0,
          safeCount: Number(row.safe_count) || 0,
          concernCount: Number(row.concern_count) || 0,
        });
      } catch (error) {
        console.error('Error loading stop safety reports:', error);
        if (active) setStopSafetySummary(null);
      }
    })();

    return () => {
      active = false;
    };
  }, [activeJourney?.id, safetyCheckStopId, journeyData.participantStatus, stopSafetyRefreshNonce]);

  const allIncidents = useMemo(() => {
    const merged = new Map<string, RoadIncidentPin>();
    for (const item of communityIncidents) merged.set(item.id, item);
    for (const item of osmIncidents) merged.set(item.id, item);
    return Array.from(merged.values());
  }, [communityIncidents, osmIncidents]);

  const restroomCount = useMemo(
    () => osmAmenities.filter((a) => a.kind === 'restroom').length,
    [osmAmenities]
  );
  const wifiCount = useMemo(
    () => osmAmenities.filter((a) => a.kind === 'wifi').length,
    [osmAmenities]
  );
  const incidentCount = allIncidents.length;

  const displayedAmenities = useMemo(
    () =>
      activeJourney
        ? []
        : osmAmenities.filter(
            (a) => (a.kind === 'restroom' && showRestrooms) || (a.kind === 'wifi' && showWifi)
          ).slice(0, 40),
    [activeJourney, osmAmenities, showRestrooms, showWifi]
  );

  const displayedIncidents = useMemo(
    () => (showIncidents ? allIncidents.slice(0, 30) : []),
    [allIncidents, showIncidents]
  );

  const selectedAmenity = useMemo(
    () => osmAmenities.find((a) => a.id === selectedAmenityId) || null,
    [osmAmenities, selectedAmenityId]
  );

  const selectedIncident = useMemo(
    () => allIncidents.find((i) => i.id === selectedIncidentId) || null,
    [allIncidents, selectedIncidentId]
  );

  const stopsNearDestination = useMemo(() => {
    if (!searchedLocation) return [];
    return allEnrichedStops.filter((s) => s.distanceKm <= 3).slice(0, 6);
  }, [allEnrichedStops, searchedLocation]);

  const selectedStop = useMemo(
    () =>
      journeyStopsForMap.find((s) => s.id === selectedStopId) ||
      allEnrichedStops.find((s) => s.id === selectedStopId) ||
      null,
    [allEnrichedStops, journeyStopsForMap, selectedStopId]
  );

  const displayedStops = useMemo(() => {
    if (activeJourney) return journeyStopsForMap;

    const visibleStops = showStopsOnMap
      ? mapStops
      : searchedLocation
        ? stopsNearDestination
        : userLocation
          ? nearbyStops
          : [];
    const stopsById = new Map(visibleStops.map((stop) => [stop.id, stop]));
    if (selectedStop) stopsById.set(selectedStop.id, selectedStop);
    return Array.from(stopsById.values()).slice(0, showStopsOnMap ? 60 : 8);
  }, [
    activeJourney,
    journeyStopsForMap,
    mapStops,
    nearbyStops,
    searchedLocation,
    selectedStop,
    showStopsOnMap,
    stopsNearDestination,
    userLocation,
  ]);

  const stopsInsidePerimeterCount = useMemo(
    () => allEnrichedStops.filter((s) => s.isWithinPerimeter).length,
    [allEnrichedStops]
  );

  const handleViewportChange = useCallback(
    (nextViewport: MapViewport) => {
      if (!isFocused || activeJourney?.id) return;
      viewportRef.current = nextViewport;
      setViewport(nextViewport);
      if (viewportFetchTimerRef.current) {
        clearTimeout(viewportFetchTimerRef.current);
        viewportFetchTimerRef.current = null;
      }
      if ((showStopsOnMap || showHubsOnMap) && (userLocation || searchedLocation)) {
        viewportFetchTimerRef.current = setTimeout(() => {
          void fetchStopsAndWaiting(nextViewport);
        }, 280);
      }

      if (osmFetchTimerRef.current) {
        clearTimeout(osmFetchTimerRef.current);
      }
      if (showRestrooms || showWifi || showIncidents) {
        osmFetchTimerRef.current = setTimeout(() => {
          void fetchMapLayersInBounds(nextViewport);
        }, 650);
      }
    },
    [
      fetchStopsAndWaiting,
      fetchMapLayersInBounds,
      activeJourney?.id,
      isFocused,
      showIncidents,
      showRestrooms,
      showWifi,
      showStopsOnMap,
      showHubsOnMap,
      userLocation,
      searchedLocation,
    ]
  );

  useEffect(() => {
    if ((!showStopsOnMap && !showHubsOnMap) || (!userLocation && !searchedLocation)) return;
    if (viewportRef.current) {
      void fetchStopsAndWaiting(viewportRef.current);
    } else {
      void fetchStopsAndWaiting();
    }
  }, [fetchStopsAndWaiting, searchedLocation, showHubsOnMap, showStopsOnMap, userLocation]);

  useEffect(() => {
    return () => {
      if (viewportFetchTimerRef.current) {
        clearTimeout(viewportFetchTimerRef.current);
      }
      if (osmFetchTimerRef.current) {
        clearTimeout(osmFetchTimerRef.current);
      }
    };
  }, []);

  const handleSelectStop = useCallback((stopId: string) => {
    setSelectedAmenityId(null);
    setSelectedIncidentId(null);
    setSelectedStopId(stopId);
    setIsCardDismissed(false);
    setFocusStopNonce((n) => n + 1);
  }, []);

  const handleSelectAmenity = useCallback((amenityId: string) => {
    setIsCardDismissed(true);
    setSelectedIncidentId(null);
    setSelectedAmenityId(amenityId);
  }, []);

  const handleSelectIncident = useCallback((incidentId: string) => {
    setIsCardDismissed(true);
    setSelectedAmenityId(null);
    setSelectedIncidentId(incidentId);
  }, []);

  const handleSelectHub = useCallback((hubId: string) => {
    const hub = rawHubs.find((item) => item.id === hubId);
    if (hub) setSelectedHub(hub);
  }, [rawHubs]);

  const handleAddressSelected = useCallback((address: { latitude: number; longitude: number; name: string; fullAddress: string; stopId?: string }) => {
    setSelectedAmenityId(null);
    setSelectedIncidentId(null);

    const bounds: GeoBounds = {
      north: address.latitude + 0.055,
      south: address.latitude - 0.055,
      east: address.longitude + 0.055,
      west: address.longitude - 0.055,
    };

    if (address.stopId) {
      setSearchedLocation(null);
      setTransitSearchResult(null);
      setSelectedTransitRouteId(null);
      setTransitRoutesError(null);
      void fetchStopsAndWaiting(bounds);
      if (showRestrooms || showWifi || showIncidents) {
        void fetchMapLayersInBounds(bounds);
      }
      setSelectedStopId(address.stopId);
      setIsCardDismissed(false);
      setFocusStopNonce((n) => n + 1);
      return;
    }

    setSearchedLocation({
      latitude: address.latitude,
      longitude: address.longitude,
      name: address.name,
      fullAddress: address.fullAddress,
    });
    setTransitSearchResult(null);
    setSelectedTransitRouteId(null);
    setTransitRoutesError(null);
    setSelectedStopId(null);
    setIsCardDismissed(true);
    void fetchStopsAndWaiting(bounds);
    if (showRestrooms || showWifi || showIncidents) {
      void fetchMapLayersInBounds(bounds);
    }
  }, [
    fetchStopsAndWaiting,
    fetchMapLayersInBounds,
    showIncidents,
    showRestrooms,
    showWifi,
  ]);

  const handleSavedDestinationPress = useCallback((kind: 'home' | 'work') => {
    const destination = savedDestinations[kind];
    if (!destination) {
      setIsSearchOverlayVisible(true);
      return;
    }

    handleAddressSelected({
      latitude: destination.latitude,
      longitude: destination.longitude,
      name: destination.label,
      fullAddress: destination.address,
    });
  }, [handleAddressSelected, savedDestinations]);

  // Support navigating directly to Home focused on a searched Google Place or stop
  useEffect(() => {
    const lat = Number(params.searchLat);
    const lng = Number(params.searchLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const searchStopId = typeof params.searchStopId === 'string' ? params.searchStopId : undefined;
    const searchName = typeof params.searchName === 'string' && params.searchName ? params.searchName : 'Selected location';
    const searchAddress = typeof params.searchAddress === 'string' && params.searchAddress ? params.searchAddress : searchName;
    const key = `${lat}:${lng}:${searchStopId || searchName}`;
    if (lastHandledSearchParamRef.current === key) return;
    lastHandledSearchParamRef.current = key;

    handleAddressSelected({
      latitude: lat,
      longitude: lng,
      name: searchName,
      fullAddress: searchAddress,
      stopId: searchStopId,
    });
  }, [params.searchLat, params.searchLng, params.searchName, params.searchAddress, params.searchStopId, handleAddressSelected]);

  useEffect(() => {
    const layersEnabled = showRestrooms || showWifi || showIncidents;
    if (!layersEnabled) {
      if (osmFetchTimerRef.current) clearTimeout(osmFetchTimerRef.current);
      setOsmAmenities([]);
      setOsmIncidents([]);
      setCommunityIncidents([]);
      return;
    }

    const bounds = viewportRef.current ?? (
      userLocation
        ? {
            north: userLocation.lat + 0.035,
            south: userLocation.lat - 0.035,
            east: userLocation.lng + 0.035,
            west: userLocation.lng - 0.035,
          }
        : null
    );
    if (bounds) void fetchMapLayersInBounds(bounds);
  }, [
    fetchMapLayersInBounds,
    showIncidents,
    showRestrooms,
    showWifi,
    userLocation,
  ]);

  const searchedLatitude = searchedLocation?.latitude;
  const searchedLongitude = searchedLocation?.longitude;
  const userLatitude = userLocation?.lat;
  const userLongitude = userLocation?.lng;

  useEffect(() => {
    if (
      searchedLatitude === undefined ||
      searchedLongitude === undefined ||
      userLatitude === undefined ||
      userLongitude === undefined
    ) {
      setTransitRoutesLoading(false);
      setTransitSearchResult(null);
      return;
    }

    let active = true;
    setTransitRoutesLoading(true);
    setTransitRoutesError(null);
    findTransitRouteOptions(
      { latitude: userLatitude, longitude: userLongitude },
      { latitude: searchedLatitude, longitude: searchedLongitude }
    )
      .then((result) => {
        if (!active) return;
        setTransitSearchResult(result);
        setSelectedTransitRouteId(result.options[0]?.id || null);
      })
      .catch((error) => {
        console.error('Error finding transit routes:', error);
        if (active) setTransitRoutesError('Could not load nearby public transport routes.');
      })
      .finally(() => {
        if (active) setTransitRoutesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [searchedLatitude, searchedLongitude, userLatitude, userLongitude]);

  const selectedTransitRoute = useMemo(
    () => transitSearchResult?.options.find((option) => option.id === selectedTransitRouteId) || null,
    [transitSearchResult, selectedTransitRouteId]
  );

  const handleClearSearchedLocation = () => {
    setSearchedLocation(null);
    setTransitSearchResult(null);
    setSelectedTransitRouteId(null);
    setTransitRoutesError(null);
  };

  const handleOpenTransitDirections = () => {
    if (!searchedLocation || !userLocation) return;
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    url.searchParams.set('origin', `${userLocation.lat},${userLocation.lng}`);
    url.searchParams.set('destination', `${searchedLocation.latitude},${searchedLocation.longitude}`);
    url.searchParams.set('travelmode', 'transit');
    const type = selectedTransitRoute?.transportType.toLowerCase() || '';
    if (type.includes('train') || type.includes('rail')) {
      url.searchParams.set('transit_mode', 'train');
    } else if (type.includes('bus')) {
      url.searchParams.set('transit_mode', 'bus');
    }
    Linking.openURL(url.toString()).catch(() => {
      Alert.alert('Directions Unavailable', 'Could not open Google Maps transit directions.');
    });
  };

  const weatherLatitude = searchedLocation?.latitude ?? userLocation?.lat;
  const weatherLongitude = searchedLocation?.longitude ?? userLocation?.lng;

  useEffect(() => {
    let active = true;
    const origin = Number.isFinite(weatherLatitude) && Number.isFinite(weatherLongitude)
      ? { latitude: weatherLatitude as number, longitude: weatherLongitude as number }
      : null;
    if (!origin) return;
    const loadWeather = async () => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${origin.latitude}&longitude=${origin.longitude}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`;
        const response = await fetch(url);
        const data = await response.json();
        const current = data?.current;
        if (!active || !current) return;
        const code = Number(current.weather_code);
        const label = code === 0 ? 'Clear' : code < 3 ? 'Partly cloudy' : code < 50 ? 'Cloudy' : code < 70 ? 'Rain' : code < 80 ? 'Snow' : code < 90 ? 'Showers' : 'Thunderstorms';
        setWeather({ temperature: Math.round(current.temperature_2m), apparentTemperature: Math.round(current.apparent_temperature), label });
      } catch {
        if (active) setWeather(null);
      }
    };
    loadWeather();
    return () => { active = false; };
  }, [Math.round((weatherLatitude ?? 0) * 100) / 100, Math.round((weatherLongitude ?? 0) * 100) / 100]);

  useEffect(() => {
    if (!selectedHub) {
      setHubRoutes([]);
      return;
    }
    let active = true;
    setHubRoutesLoading(true);
    supabase
      .from('routes')
      .select('id, name, start_point, end_point, transport_type')
      .eq('hub_id', selectedHub.id)
      .then(({ data, error }) => {
        if (!active) return;
        setHubRoutes(error ? [] : data || []);
        setHubRoutesLoading(false);
      });
    return () => { active = false; };
  }, [selectedHub]);

  const openWalkingDirections = useCallback((latitude: number, longitude: number) => {
    const url = Platform.select({
      ios: `maps://app?daddr=${latitude},${longitude}&dirflg=w`,
      android: `google.navigation:q=${latitude},${longitude}&mode=w`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=walking`,
    });
    if (url) {
      Linking.openURL(url).catch(() => {
        Alert.alert('Navigation Unavailable', 'Could not open external map directions.');
      });
    }
  }, []);

  const handleOpenDirections = (stop: HomeMapStop) => {
    openWalkingDirections(stop.latitude, stop.longitude);
  };

  const handleSearchOverlayClose = useCallback(() => {
    setIsSearchOverlayVisible(false);
  }, []);

  const handleSearchPress = () => {
    if (searchPillRef.current) {
      searchPillRef.current.measureInWindow((_x, y) => {
        setSearchBarY(y);
        setIsSearchOverlayVisible(true);
      });
    } else {
      setIsSearchOverlayVisible(true);
    }
  };

  const handleStartJourneyPress = (stop: HomeMapStop) => {
    if (activeJourney) {
      setSelectedStopId(stop.id);
      setFocusStopNonce((n) => n + 1);
      setIsCardDismissed(true);
      return;
    }
    if (!stop.isWithinPerimeter) {
      setFocusStopNonce((n) => n + 1);
      Alert.alert(
        'Move Into Stop Perimeter',
        `You are ${formatDistanceLabel(stop.distanceMeters)} from ${stop.name}. Step inside the ${STOP_PERIMETER_METERS}m perimeter ring on the map to start a journey.`
      );
      return;
    }
    setWaitingDrawerStop(stop);
  };

  const handleJourneyProgress = async () => {
    if (isJourneyActionLoading) return;
    setIsJourneyActionLoading(true);
    try {
      await journeyActions.updateParticipantStatus(
        journeyData.participantStatus === 'waiting' ? 'picked_up' : 'arrived'
      );
    } finally {
      setIsJourneyActionLoading(false);
    }
  };

  const handleOpenGoogleNavigation = async () => {
    const destination = journeyPath[journeyPath.length - 1];
    if (!destination) {
      Alert.alert('Navigation unavailable', 'This route does not have a mapped destination yet.');
      return;
    }

    const url = `https://www.google.com/maps/dir/?api=1&destination=${destination.latitude},${destination.longitude}&travelmode=driving&dir_action=navigate`;
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('Could not open Google Maps navigation:', error);
      Alert.alert('Google Maps unavailable', 'Unable to open turn-by-turn navigation right now.');
    }
  };

  const handleJourneyFeedback = async (answer: string) => {
    if (
      !activeJourney?.id ||
      !journeyData.currentUserId ||
      !journeyFeedbackPrompt ||
      submittingFeedbackTopic
    ) return;

    const topic = journeyFeedbackPrompt.topic;
    setSubmittingFeedbackTopic(topic);
    try {
      const { error } = await supabase.from('journey_feedback').insert({
        journey_id: activeJourney.id,
        user_id: journeyData.currentUserId,
        stop_id: topic === 'stop_safety' ? safetyCheckStopId : null,
        topic,
        answer,
      });
      if (error) throw error;

      setAnsweredJourneyFeedback((current) => [...current, topic]);
      if (topic === 'stop_safety') {
        setStopSafetyRefreshNonce((value) => value + 1);
      }
    } catch (error) {
      console.error('Error saving journey check-in:', error);
      Alert.alert('Check-in not saved', 'Please try again when you have a connection.');
    } finally {
      setSubmittingFeedbackTopic(null);
    }
  };

  const handleRefreshAll = () => {
    if (showStopsOnMap || showHubsOnMap || searchedLocation) {
      void fetchStopsAndWaiting(undefined, true);
    } else {
      void fetchWaitingCounts();
    }
    if (showRestrooms || showWifi || showIncidents) {
      if (viewportRef.current) {
        void fetchMapLayersInBounds(viewportRef.current);
      } else if (userLocation) {
        void fetchMapLayersInBounds({
          north: userLocation.lat + 0.035,
          south: userLocation.lat - 0.035,
          east: userLocation.lng + 0.035,
          west: userLocation.lng - 0.035,
        });
      }
    }
    refreshActiveJourney?.();
    if (!userLocation) {
      startLocationTracking();
    } else {
      setRecenterNonce((n) => n + 1);
    }
  };

  const handleRatingSubmitted = (_journeyId: string, rating: number) => {
    setShowRatingModal(false);
    setJourneyRatingId(null);
    AsyncStorage.removeItem('pending_journey_rating').catch(console.error);
    AsyncStorage.removeItem('handled_rating_param').catch(console.error);
    Alert.alert('Thanks for Your Feedback!', `You rated your trip ${rating} stars!`);
  };

  const topOverlayOffset = isDesktop ? 16 : Math.max(insets.top + 8, 14);
  const surfaceBg = isDark ? 'rgba(22, 24, 26, 0.94)' : 'rgba(255, 255, 255, 0.96)';

  return (
    <ScreenTransition>
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {/* Full-screen Waze-inspired Map */}
        <View style={styles.mapLayer}>
          <WazeHomeMap
            userLocation={userLocation}
            userAvatarUrl={userProfile?.avatar_url}
            stops={displayedStops}
            hubs={displayedHubs}
            amenities={displayedAmenities}
            incidents={displayedIncidents}
            journeyPath={activeJourney ? journeyPath : selectedTransitRoute?.path || []}
            journeyTransportType={activeJourney?.routes?.transport_type || selectedTransitRoute?.transportType || null}
            followUser={!!activeJourney}
            navigationMode={journeyData.participantStatus === 'picked_up'}
            focusLocation={!activeJourney && searchedLocation ? {
              latitude: searchedLocation.latitude,
              longitude: searchedLocation.longitude,
              label: searchedLocation.name,
            } : null}
            selectedStopId={activeJourney
              ? selectedStopId ||
                (journeyData.participantStatus === 'waiting'
                  ? currentJourneyStop?.id
                  : upcomingJourneyStops[0]?.id || currentJourneyStop?.id) ||
                journeyStopsForMap[0]?.id ||
                null
              : selectedStopId}
            selectedAmenityId={selectedAmenityId}
            selectedIncidentId={selectedIncidentId}
            onSelectStop={handleSelectStop}
            onSelectHub={handleSelectHub}
            onSelectAmenity={handleSelectAmenity}
            onSelectIncident={handleSelectIncident}
            onViewportChange={handleViewportChange}
            recenterNonce={recenterNonce}
            focusStopNonce={focusStopNonce}
            showAllPerimeters={activeJourney ? false : showAllPerimeters}
            showTraffic={showTraffic}
          />
        </View>

        {/* Top Floating Waze-style Search, Menu & Points Pill */}
        <View
          style={[
            styles.topHudWrapper,
            { top: topOverlayOffset },
            isDesktop && styles.topHudDesktop,
          ]}
          pointerEvents="box-none"
        >
          <View
            ref={searchPillRef}
            style={[
              styles.searchPill,
              {
                backgroundColor: surfaceBg,
                borderColor: colors.border,
              },
            ]}
          >
            <Pressable
              onPress={() => navigation.toggleDrawer?.()}
              onLongPress={() => setShowDebugPanel(true)}
              delayLongPress={1500}
              style={[styles.menuButton, { backgroundColor: `${colors.primary}18` }]}
            >
              <Menu size={20} color={colors.primary} />
            </Pressable>

            <Pressable onPress={handleSearchPress} style={styles.searchTrigger}>

              <Text
                style={[styles.searchPlaceholder, { color: colors.placeholder }]}
                numberOfLines={1}
              >
                {searchedLocation?.name || 'Where to? Search places or stops...'}
              </Text>
            </Pressable>

            {searchedLocation && (
              <Pressable
                onPress={handleClearSearchedLocation}
                style={styles.clearSearchButton}
                accessibilityLabel="Clear destination"
              >
                <X size={17} color={colors.mutedText} />
              </Pressable>
            )}

            <Pressable
              onPress={() => router.push('/profile')}
              style={[styles.profileChip, { borderColor: colors.border }]}
            >
              <Text style={[styles.pointsBadgeText, { color: colors.primary }]}>
                {userProfile?.points ?? 0} TP
              </Text>
              {userProfile?.avatar_url ? (
                <Image
                  source={{ uri: userProfile.avatar_url }}
                  style={[styles.avatarMini, { borderColor: colors.primary }]}
                />
              ) : (
                <View style={[styles.avatarMiniPlaceholder, { backgroundColor: colors.primary }]}>
                  <User size={14} color="#ffffff" />
                </View>
              )}
            </Pressable>
          </View>

          {!activeJourney && (
            <HomeMapQuickDestinations
              surfaceBg={surfaceBg}
              borderColor={colors.border}
              textColor={colors.text}
              homeLabel={savedDestinations.home?.label}
              workLabel={savedDestinations.work?.label}
              onPressHome={() => handleSavedDestinationPress('home')}
              onPressWork={() => handleSavedDestinationPress('work')}
            />
          )}

          {/* Status Strip: Perimeter Ready Count / Active Journey */}
          {!journeyLoading && activeJourney ? (
            <Pressable
              style={[styles.activeJourneyPill, { backgroundColor: colors.primary }]}
              onPress={() => setRecenterNonce((n) => n + 1)}
            >
              <View style={styles.liveDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.activeJourneyTitle} numberOfLines={1}>
                  Active Journey · {activeJourney.routes?.name || 'In Progress'}
                </Text>
                <Text style={styles.activeJourneySub}>
                  {journeyMovementMode === 'vehicle'
                    ? 'On vehicle'
                    : journeyMovementMode === 'walking'
                      ? 'Walking'
                      : 'Stopped'} · {currentJourneyStop?.name || 'En route'} · {journeyDistanceKm.toFixed(1)} km
                </Text>
              </View>
              <ChevronRight size={18} color="#ffffff" />
            </Pressable>
          ) : (
            <View
              style={[
                styles.perimeterLegendPill,
                { backgroundColor: surfaceBg, borderColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: stopsInsidePerimeterCount > 0 ? READY_GREEN : colors.primary },
                ]}
              />
              <Text style={[styles.legendText, { color: colors.text }]} numberOfLines={1}>
                {searchedLocation
                  ? `Showing stops near ${searchedLocation.name}`
                    : !activeJourney && !showStopsOnMap
                    ? 'Stops hidden - Tap All stops to show map stops'
                  : isLocating
                  ? 'Finding your GPS location...'
                  : locationError
                  ? locationError
                  : stopsInsidePerimeterCount > 0
                  ? `${stopsInsidePerimeterCount} stop${stopsInsidePerimeterCount > 1 ? 's' : ''} inside ${STOP_PERIMETER_METERS}m start zone`
                  : displayedStops.length > 0
                  ? `${displayedStops.length} stops in view · Zoom out for more · ${STOP_PERIMETER_METERS}m start zone`
                  : isStopsLoading
                  ? 'Loading stops in area...'
                  : 'Zoom out or pan to discover stops'}
              </Text>
              {locationError && (
                <TouchableOpacity
                  onPress={startLocationTracking}
                  style={[styles.retryChip, { backgroundColor: colors.primary }]}
                >
                  <Text style={styles.retryChipText}>Retry</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {weather && (
            <View style={[styles.weatherPill, { backgroundColor: surfaceBg, borderColor: colors.border }]}>
              <CloudSun size={16} color={colors.primary} />
              <Text style={[styles.weatherText, { color: colors.text }]}>
                {weather.temperature}° · {weather.label} · feels {weather.apparentTemperature}°
              </Text>
            </View>
          )}

          <HomeMapLayerToggles
            surfaceBg={surfaceBg}
            borderColor={colors.border}
            textColor={colors.text}
            showTraffic={showTraffic}
            showStops={showStopsOnMap}
            showHubs={showHubsOnMap}
            showRestrooms={showRestrooms}
            showWifi={showWifi}
            showIncidents={showIncidents}
            restroomCount={restroomCount}
            wifiCount={wifiCount}
            incidentCount={incidentCount}
            onToggleTraffic={() => setShowTraffic((prev) => !prev)}
            onToggleStops={() => setShowStopsOnMap((previous) => !previous)}
            onToggleHubs={() => setShowHubsOnMap((previous) => !previous)}
            onToggleRestrooms={() => setShowRestrooms((prev) => !prev)}
            onToggleWifi={() => setShowWifi((prev) => !prev)}
            onToggleIncidents={() => setShowIncidents((prev) => !prev)}
          />
        </View>

        <HomeMapControls
          surfaceBg={surfaceBg}
          borderColor={colors.border}
          textColor={colors.text}
          accentColor={colors.primary}
          top={topOverlayOffset + 204}
          showAllPerimeters={showAllPerimeters}
          isRefreshing={isStopsLoading || isLayersLoading}
          onShowLegend={() => Alert.alert(
            'Map legend',
            activeJourney
              ? 'Orange pin: current route stop\nTeal pin: upcoming stop\nGray pin: passed stop\nTraffic overlay: green smooth, amber moderate, red heavy\nRed/Orange triangles: accidents, road closures & commuter alerts'
              : 'Teal pin: public transport stop (green ring = 100m start zone)\nPurple pin: transport hub — tap to see its routes\nOrange dot: searched Google Place\nIndigo WC pin: OpenStreetMap restroom\nCyan WiFi pin: OpenStreetMap WiFi location\nRed/Orange triangle: road closure, roadworks or accident\nTraffic overlay: green smooth, amber moderate, red delayed'
          )}
          onRecenter={() => setRecenterNonce((n) => n + 1)}
          onTogglePerimeters={() => setShowAllPerimeters((prev) => !prev)}
          onRefresh={handleRefreshAll}
        />

        {/* Bottom Floating Waze-style Stop Dock */}
        <View
          style={[
            styles.bottomDock,
            isDesktop && styles.bottomDockDesktop,
            !isDesktop && { bottom: SCREEN_HEIGHT < 700 ? 92 : 107 },
          ]}
          pointerEvents="box-none"
        >
          {activeJourney && (
            <View style={[styles.journeyNavCard, { backgroundColor: surfaceBg, borderColor: colors.border }]}>
              <View style={styles.journeyNavHeader}>
                <View style={[styles.journeyModeIcon, { backgroundColor: `${colors.primary}15` }]}>
                  {journeyMovementMode === 'walking' ? (
                    <Footprints size={18} color={colors.primary} />
                  ) : journeyMovementMode === 'vehicle' ? (
                    <Bus size={18} color={colors.primary} />
                  ) : (
                    <Navigation size={18} color={colors.primary} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.destinationEyebrow, { color: colors.primary }]}>
                    {journeyMovementMode === 'vehicle'
                      ? 'ON YOUR WAY'
                      : journeyMovementMode === 'walking'
                        ? 'WALKING TO YOUR ROUTE'
                        : 'JOURNEY ACTIVE'}
                  </Text>
                  <Text style={[styles.destinationTitle, { color: colors.text }]} numberOfLines={1}>
                    {activeJourney.routes?.name || 'Your journey'}
                  </Text>
                </View>
                <Text style={[styles.journeyStopCount, { color: colors.mutedText }]}>
                  {journeyStopsForMap.filter((stop) => stop.journeyStatus !== 'passed').length} stops left
                </Text>
              </View>

              <Text style={[styles.destinationDetail, { color: colors.text }]} numberOfLines={1}>
                {journeyData.participantStatus === 'waiting'
                  ? `Next: board at ${journeyData.userStopName || currentJourneyStop?.name || 'your selected stop'}`
                  : `Next stop: ${upcomingJourneyStops[0]?.name || currentJourneyStop?.name || 'Destination'}`}
              </Text>

              {journeyData.participantStatus === 'waiting' && (stopSafetySummary?.reportCount || 0) > 0 && (
                <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>
                  Recent commuter reports: {stopSafetySummary?.safeCount} felt safe, {stopSafetySummary?.concernCount} reported concerns out of {stopSafetySummary?.reportCount} (last 90 days).
                </Text>
              )}

              {journeyStopsForMap.some((stop) => stop.waitingCount > 0) && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.journeyPings}
                >
                  {journeyStopsForMap
                    .filter((stop) => stop.waitingCount > 0 && stop.journeyStatus !== 'passed')
                    .map((stop) => (
                      <View key={stop.id} style={[styles.journeyPing, { backgroundColor: `${colors.primary}12` }]}>
                        <View style={[styles.journeyPingDot, { backgroundColor: colors.primary }]}>
                          <Text style={styles.journeyPingCount}>{stop.waitingCount}</Text>
                        </View>
                        <Text style={[styles.journeyPingName, { color: colors.text }]} numberOfLines={1}>
                          {stop.name}
                        </Text>
                      </View>
                    ))}
                </ScrollView>
              )}

              {journeyFeedbackLoading ? (
                <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>Loading your quick check-in...</Text>
              ) : journeyFeedbackError ? (
                <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>Quick check-in is temporarily unavailable.</Text>
              ) : journeyFeedbackPrompt ? (
                <View style={[styles.journeyFeedbackBox, { borderTopColor: colors.border }]}>
                  <Text style={[styles.destinationEyebrow, { color: colors.primary }]}>ONE-TAP CHECK-IN</Text>
                  <Text style={[styles.journeyFeedbackQuestion, { color: colors.text }]}>
                    {journeyFeedbackPrompt.question}
                  </Text>
                  <View style={styles.journeyFeedbackAnswers}>
                    {journeyFeedbackPrompt.answers.map((answer) => (
                      <TouchableOpacity
                        key={answer.value}
                        onPress={() => handleJourneyFeedback(answer.value)}
                        disabled={submittingFeedbackTopic !== null}
                        style={[styles.journeyFeedbackAnswer, { backgroundColor: `${colors.primary}14`, borderColor: colors.border }]}
                      >
                        {submittingFeedbackTopic === journeyFeedbackPrompt.topic ? (
                          <ActivityIndicator size="small" color={colors.primary} />
                        ) : (
                          <Text style={[styles.journeyFeedbackAnswerText, { color: colors.text }]} numberOfLines={2}>
                            {answer.label}
                          </Text>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={styles.journeyNavFooter}>
                <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>
                  {isUpdatingLocation ? 'Updating your live location...' : 'Map follows your location'}
                </Text>
                {journeyData.participantStatus !== 'arrived' && (
                  <TouchableOpacity
                    onPress={handleJourneyProgress}
                    disabled={isJourneyActionLoading}
                    style={[styles.googleDirectionsButton, styles.journeyActionButton, { backgroundColor: colors.primary }]}
                  >
                    {isJourneyActionLoading ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Text style={styles.googleDirectionsText}>
                        {journeyData.participantStatus === 'waiting' ? "I've boarded" : "I've arrived"}
                      </Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>

              {(journeyData.participantStatus === 'waiting' ||
                (journeyData.participantStatus === 'picked_up' && !journeyData.isDriver)) && (
                <View style={styles.journeyToolsRow}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => router.push('/game')}
                    style={[styles.journeyToolButton, { borderColor: colors.border, backgroundColor: `${colors.primary}12` }]}
                  >
                    <Gamepad2 size={15} color={colors.primary} />
                    <Text style={[styles.journeyToolText, { color: colors.primary }]}>Play Routes</Text>
                  </TouchableOpacity>
                  {journeyData.participantStatus === 'picked_up' && (
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={handleOpenGoogleNavigation}
                      style={[styles.journeyToolButton, { borderColor: colors.border, backgroundColor: colors.primary }]}
                    >
                      <Navigation size={15} color="#ffffff" />
                      <Text style={[styles.journeyToolText, { color: '#ffffff' }]}>Google navigation</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          )}

          {searchedLocation && (
            <View style={[styles.destinationCard, { backgroundColor: surfaceBg, borderColor: colors.border }]}>
              <View style={styles.destinationHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.destinationEyebrow, { color: colors.primary }]}>YOUR TRIP</Text>
                  <Text style={[styles.destinationTitle, { color: colors.text }]} numberOfLines={1}>
                    Your location <Text style={{ color: colors.mutedText }}>to</Text> {searchedLocation.name}
                  </Text>
                </View>
                <Pressable onPress={handleClearSearchedLocation} accessibilityLabel="Clear trip">
                  <X size={19} color={colors.mutedText} />
                </Pressable>
              </View>

              {transitRoutesLoading ? (
                <View style={styles.transitLoading}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={[styles.destinationDetail, { color: colors.mutedText }]}>Finding nearby public transport...</Text>
                </View>
              ) : transitRoutesError ? (
                <Text style={[styles.destinationDetail, { color: colors.mutedText }]}>{transitRoutesError}</Text>
              ) : !userLocation ? (
                <Text style={[styles.destinationDetail, { color: colors.mutedText }]}>
                  Turn on location access to find your closest stop and routes.
                </Text>
              ) : transitSearchResult?.options.length ? (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.routeOptions}>
                    {transitSearchResult.options.map((option) => {
                      const isSelected = option.id === selectedTransitRouteId;
                      const isTrain = /train|rail|tram|metro/i.test(option.transportType);
                      const ModeIcon = isTrain ? Train : Bus;
                      return (
                        <TouchableOpacity
                          key={option.id}
                          onPress={() => setSelectedTransitRouteId(option.id)}
                          style={[
                            styles.routeOption,
                            {
                              backgroundColor: isSelected ? colors.primary : `${colors.primary}12`,
                              borderColor: isSelected ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <ModeIcon size={15} color={isSelected ? '#ffffff' : colors.primary} />
                          <Text style={[styles.routeOptionText, { color: isSelected ? '#ffffff' : colors.text }]} numberOfLines={1}>
                            {option.transportType} · {option.routeName}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {selectedTransitRoute && (
                    <View style={styles.tripSteps}>
                      <Text style={[styles.destinationDetail, { color: colors.text }]} numberOfLines={1}>
                        Walk {formatDistanceLabel(selectedTransitRoute.originDistanceKm * 1000)} to {selectedTransitRoute.originStop.name}
                      </Text>
                      <Text style={[styles.destinationDetail, { color: colors.text }]} numberOfLines={1}>
                        Take {selectedTransitRoute.routeName} to {selectedTransitRoute.destinationStop.name}
                        {selectedTransitRoute.cost > 0 ? ` · R${selectedTransitRoute.cost.toFixed(2)}` : ''}
                      </Text>
                      <Text style={[styles.destinationDetail, { color: colors.text }]} numberOfLines={1}>
                        Walk {formatDistanceLabel(selectedTransitRoute.destinationDistanceKm * 1000)} to your destination
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>
                    Stops and routes are from Uthutho’s route data. Live arrival times are not available.
                  </Text>
                </>
              ) : (
                <View>
                  <Text style={[styles.destinationDetail, { color: colors.text }]}>
                    No recorded bus, train or taxi route connects this location directly.
                  </Text>
                  {transitSearchResult?.closestOriginStop && (
                    <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>
                      Closest stop to you: {transitSearchResult.closestOriginStop.name} · {formatDistanceLabel(transitSearchResult.closestOriginStop.distanceKm * 1000)}
                    </Text>
                  )}
                  {transitSearchResult?.closestDestinationStop && (
                    <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>
                      Closest stop to your destination: {transitSearchResult.closestDestinationStop.name} · {formatDistanceLabel(transitSearchResult.closestDestinationStop.distanceKm * 1000)}
                    </Text>
                  )}
                </View>
              )}

              {stopsNearDestination.length > 0 && (
                <View style={styles.nearbyDestStopsBox}>
                  <Text style={[styles.nearbyDestStopsLabel, { color: colors.mutedText }]}>
                    STOPS NEAR {searchedLocation.name.toUpperCase()} ({stopsNearDestination.length})
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.routeOptions}>
                    {stopsNearDestination.map((stop) => (
                      <TouchableOpacity
                        key={`dest-stop-${stop.id}`}
                        onPress={() => handleSelectStop(stop.id)}
                        style={[
                          styles.nearbyDestChip,
                          {
                            backgroundColor: stop.id === selectedStopId ? colors.primary : `${colors.primary}12`,
                            borderColor: stop.id === selectedStopId ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Bus size={13} color={stop.id === selectedStopId ? '#ffffff' : colors.primary} />
                        <Text
                          style={[
                            styles.routeOptionText,
                            { color: stop.id === selectedStopId ? '#ffffff' : colors.text },
                          ]}
                          numberOfLines={1}
                        >
                          {stop.name} · {formatDistanceLabel(stop.distanceMeters)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

            </View>
          )}

          {/* OpenStreetMap Restroom / WiFi Pin Details Sheet */}
          {selectedAmenity && (
            <View
              style={[
                styles.infoPinCard,
                {
                  backgroundColor: surfaceBg,
                  borderColor: selectedAmenity.kind === 'wifi' ? '#06b6d4' : '#6366f1',
                },
              ]}
            >
              <View style={styles.destinationHeader}>
                <View
                  style={[
                    styles.infoPinIconBox,
                    { backgroundColor: selectedAmenity.kind === 'wifi' ? '#06b6d41f' : '#6366f11f' },
                  ]}
                >
                  {selectedAmenity.kind === 'wifi' ? (
                    <Wifi size={18} color="#06b6d4" />
                  ) : (
                    <Toilet size={18} color="#6366f1" />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.destinationEyebrow,
                      { color: selectedAmenity.kind === 'wifi' ? '#06b6d4' : '#6366f1' },
                    ]}
                  >
                    OPENSTREETMAP · {selectedAmenity.kind === 'wifi' ? 'WIFI LOCATION' : 'PUBLIC RESTROOM'}
                  </Text>
                  <Text style={[styles.destinationTitle, { color: colors.text }]} numberOfLines={1}>
                    {selectedAmenity.name}
                  </Text>
                  <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]} numberOfLines={2}>
                    {selectedAmenity.subtitle}
                    {userLocation
                      ? ` · ${formatDistanceLabel(
                          Math.round(
                            calculateDistance(
                              userLocation.lat,
                              userLocation.lng,
                              selectedAmenity.latitude,
                              selectedAmenity.longitude
                            ) * 1000
                          )
                        )} away`
                      : ''}
                  </Text>
                </View>
                <Pressable onPress={() => setSelectedAmenityId(null)} accessibilityLabel="Close amenity card">
                  <X size={19} color={colors.mutedText} />
                </Pressable>
              </View>

              <TouchableOpacity
                onPress={() => openWalkingDirections(selectedAmenity.latitude, selectedAmenity.longitude)}
                style={[
                  styles.googleDirectionsButton,
                  { backgroundColor: selectedAmenity.kind === 'wifi' ? '#06b6d4' : '#6366f1' },
                ]}
              >
                <Text style={styles.googleDirectionsText}>Walk to {selectedAmenity.kind === 'wifi' ? 'WiFi spot' : 'restroom'}</Text>
                <Navigation size={15} color="#ffffff" />
              </TouchableOpacity>
            </View>
          )}

          {/* Road Closure / Accident Alert Details Sheet */}
          {selectedIncident && (
            <View
              style={[
                styles.infoPinCard,
                {
                  backgroundColor: surfaceBg,
                  borderColor:
                    selectedIncident.kind === 'accident'
                      ? '#ef4444'
                      : selectedIncident.kind === 'closure'
                        ? '#f97316'
                        : '#eab308',
                },
              ]}
            >
              <View style={styles.destinationHeader}>
                <View
                  style={[
                    styles.infoPinIconBox,
                    {
                      backgroundColor:
                        selectedIncident.kind === 'accident' ? '#ef444420' : '#f9731620',
                    },
                  ]}
                >
                  <TriangleAlert
                    size={18}
                    color={selectedIncident.kind === 'accident' ? '#ef4444' : '#f97316'}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.destinationEyebrow,
                      { color: selectedIncident.kind === 'accident' ? '#ef4444' : '#f97316' },
                    ]}
                  >
                    {selectedIncident.source.toUpperCase()} · {selectedIncident.kind.toUpperCase()}
                  </Text>
                  <Text style={[styles.destinationTitle, { color: colors.text }]} numberOfLines={1}>
                    {selectedIncident.title}
                  </Text>
                  <Text style={[styles.destinationDetail, { color: colors.text }]} numberOfLines={3}>
                    {selectedIncident.description}
                  </Text>
                  {userLocation && (
                    <Text style={[styles.transitDisclaimer, { color: colors.mutedText }]}>
                      {formatDistanceLabel(
                        Math.round(
                          calculateDistance(
                            userLocation.lat,
                            userLocation.lng,
                            selectedIncident.latitude,
                            selectedIncident.longitude
                          ) * 1000
                        )
                      )}{' '}
                      from your location
                    </Text>
                  )}
                </View>
                <Pressable onPress={() => setSelectedIncidentId(null)} accessibilityLabel="Close alert card">
                  <X size={19} color={colors.mutedText} />
                </Pressable>
              </View>
            </View>
          )}

          {/* Nearby Stop Quick Chips */}
          {nearbyStops.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScrollContent}
            >
              {nearbyStops.slice(0, 8).map((stop) => {
                const isSelected = stop.id === selectedStopId;
                const badgeColor = stop.isWithinPerimeter ? READY_GREEN : colors.primary;
                return (
                  <TouchableOpacity
                    key={stop.id}
                    onPress={() => handleSelectStop(stop.id)}
                    style={[
                      styles.stopChip,
                      {
                        backgroundColor: isSelected ? badgeColor : surfaceBg,
                        borderColor: isSelected ? badgeColor : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.chipDot,
                        { backgroundColor: isSelected ? '#ffffff' : badgeColor },
                      ]}
                    />
                    <Text
                      style={[
                        styles.chipName,
                        { color: isSelected ? '#ffffff' : colors.text },
                      ]}
                      numberOfLines={1}
                    >
                      {stop.name}
                    </Text>
                    <Text
                      style={[
                        styles.chipDist,
                        { color: isSelected ? 'rgba(255,255,255,0.9)' : colors.mutedText },
                      ]}
                    >
                      {formatDistanceLabel(stop.distanceMeters)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Selected Stop Routes & Journey Modal Sheet */}
          {selectedStop && !isCardDismissed && (
            <StopRoutesSheet
              stop={selectedStop}
              hasActiveJourney={!!activeJourney}
              onClose={() => setIsCardDismissed(true)}
              onStartJourney={handleStartJourneyPress}
              onViewStopDetails={(stopId) => router.push(`/stop-details?stopId=${stopId}`)}
              onViewRouteDetails={(routeId) => router.push(`/route-details?routeId=${routeId}`)}
              onOpenDirections={handleOpenDirections}
            />
          )}
        </View>

        {/* Journey Start / Waiting Route Picker Drawer */}
        {waitingDrawerStop && (
          <WaitingDrawer
            visible={!!waitingDrawerStop}
            onClose={() => setWaitingDrawerStop(null)}
            stopId={waitingDrawerStop.id}
            stopName={waitingDrawerStop.name}
            onWaitingSet={() => {
              setWaitingDrawerStop(null);
              void fetchStopsAndWaiting(undefined, true);
              refreshActiveJourney?.();
            }}
          />
        )}

        <Modal visible={!!selectedHub} transparent animationType="slide" onRequestClose={() => setSelectedHub(null)}>
          <Pressable style={styles.hubModalBackdrop} onPress={() => setSelectedHub(null)}>
            <Pressable style={[styles.hubModalCard, { backgroundColor: colors.card }]} onPress={() => {}}>
              <View style={styles.hubModalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.hubModalEyebrow, { color: colors.primary }]}>TRANSPORT HUB</Text>
                  <Text style={[styles.hubModalTitle, { color: colors.text }]}>{selectedHub?.name}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedHub(null)} style={styles.hubModalClose}>
                  <Text style={{ color: colors.text, fontSize: 22 }}>×</Text>
                </TouchableOpacity>
              </View>
              {hubRoutesLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
              ) : hubRoutes.length ? (
                <ScrollView style={{ maxHeight: 300 }}>
                  {hubRoutes.map((route) => (
                    <TouchableOpacity
                      key={route.id}
                      style={[styles.hubRouteItem, { borderTopColor: colors.border }]}
                      onPress={() => {
                        setSelectedHub(null);
                        router.push(`/route-details?routeId=${route.id}`);
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.hubRouteTitle, { color: colors.text }]}>{route.name}</Text>
                        <Text style={[styles.hubRouteSub, { color: colors.mutedText }]} numberOfLines={1}>
                          {route.start_point || selectedHub?.name} → {route.end_point || 'Route destination'}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={colors.primary} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : (
                <Text style={[styles.hubRouteSub, { color: colors.mutedText, paddingVertical: 18 }]}>No routes are linked to this hub yet.</Text>
              )}
            </Pressable>
          </Pressable>
        </Modal>

        {isSearchOverlayVisible && (
          <SearchOverlay
            visible
            onClose={handleSearchOverlayClose}
            initialY={searchBarY}
            onAddressSelected={handleAddressSelected}
          />
        )}

        <SimpleDebugPanel
          visible={showDebugPanel}
          onClose={() => setShowDebugPanel(false)}
          onShowTutorial={() => {
            setShowDebugPanel(false);
            setShowTutorial(true);
          }}
        />

        <RateTripModal
          visible={showRatingModal}
          onClose={() => {
            setShowRatingModal(false);
            setJourneyRatingId(null);
            AsyncStorage.removeItem('handled_rating_param').catch(console.error);
          }}
          journeyId={journeyRatingId}
          onRatingSubmitted={handleRatingSubmitted}
        />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  mapLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  topHudWrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    gap: 10,
    zIndex: 20,
  },
  topHudDesktop: {
    left: 24,
    right: undefined,
    width: 440,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 28,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 10,
  },
  menuButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  clearSearchButton: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPlaceholder: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  profileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 10,
    borderLeftWidth: 1,
  },
  pointsBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  avatarMini: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  avatarMiniPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeJourneyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 8,
  },
  liveDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ffffff',
  },
  activeJourneyTitle: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  activeJourneySub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  perimeterLegendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 6,
  },
  weatherPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 6,
  },
  weatherText: { fontSize: 12, fontWeight: '700' },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  legendText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  retryChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  retryChipText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  hubModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  hubModalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
  },
  hubModalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  hubModalEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 4 },
  hubModalTitle: { fontSize: 21, fontWeight: '800' },
  hubModalClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  hubRouteItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth },
  hubRouteTitle: { fontSize: 15, fontWeight: '700' },
  hubRouteSub: { fontSize: 12, marginTop: 4 },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    gap: 10,
    zIndex: 20,
  },
  bottomDockDesktop: {
    left: 24,
    right: undefined,
    width: 440,
    bottom: 24,
  },
  destinationCard: {
    marginHorizontal: 14,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    gap: 9,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 9,
    elevation: 8,
  },
  journeyNavCard: {
    marginHorizontal: 14,
    padding: 13,
    borderRadius: 20,
    borderWidth: 1,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 9,
    elevation: 8,
  },
  journeyNavHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  journeyModeIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  journeyStopCount: {
    fontSize: 10,
    fontWeight: '700',
  },
  journeyPings: {
    gap: 7,
    paddingVertical: 2,
  },
  journeyPing: {
    maxWidth: 170,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 5,
    paddingRight: 9,
    paddingVertical: 4,
    borderRadius: 14,
  },
  journeyPingDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  journeyPingCount: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  journeyPingName: {
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
  },
  journeyFeedbackBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 5,
  },
  journeyFeedbackQuestion: {
    fontSize: 13,
    fontWeight: '700',
  },
  journeyFeedbackAnswers: {
    flexDirection: 'row',
    gap: 6,
  },
  journeyFeedbackAnswer: {
    minHeight: 34,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  journeyFeedbackAnswerText: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  journeyNavFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  journeyToolsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  journeyToolButton: {
    flex: 1,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  journeyToolText: {
    fontSize: 11,
    fontWeight: '800',
  },
  journeyActionButton: {
    minWidth: 112,
    minHeight: 34,
    justifyContent: 'center',
  },
  destinationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  destinationEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  destinationTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  destinationDetail: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  transitLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  routeOptions: {
    gap: 8,
    paddingVertical: 2,
  },
  routeOption: {
    minHeight: 36,
    maxWidth: 230,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1,
  },
  routeOptionText: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
  },
  tripSteps: {
    gap: 3,
  },
  transitDisclaimer: {
    fontSize: 10,
    lineHeight: 14,
  },
  googleDirectionsButton: {
    minHeight: 38,
    borderRadius: 14,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  googleDirectionsText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  chipsScrollContent: {
    paddingHorizontal: 14,
    gap: 8,
  },
  stopChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 210,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 5,
  },
  chipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chipName: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  chipDist: {
    fontSize: 11,
    fontWeight: '700',
  },
  nearbyDestStopsBox: {
    gap: 5,
    marginTop: 2,
  },
  nearbyDestStopsLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  nearbyDestChip: {
    minHeight: 32,
    maxWidth: 210,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  infoPinCard: {
    marginHorizontal: 14,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 10,
  },
  infoPinIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
