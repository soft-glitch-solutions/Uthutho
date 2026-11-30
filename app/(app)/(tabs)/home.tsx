import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronRight,
  CloudSun,
  Bus,
  Info,
  LocateFixed,
  Menu,
  Radar,
  RefreshCw,
  Search,
  Train,
  User,
  X,
} from 'lucide-react-native';

import ScreenTransition from '@/components/ScreenTransition';
import WaitingDrawer from '@/components/WaitingDrawer';
import SimpleDebugPanel from '@/components/debug/SimpleDebugPanel';
import RateTripModal from '@/components/home/RateTripModal';
import SearchOverlay from '@/components/home/SearchOverlay';
import StopRoutesSheet from '@/components/home/StopRoutesSheet';
import WazeHomeMap, { HomeMapHub, HomeMapStop, MapViewport } from '@/components/home/WazeHomeMap';
import { useJourneyContext } from '@/context/JourneyContext';
import { useTheme } from '@/context/ThemeContext';
import { useTutorial } from '@/context/TutorialContext';
import { supabase } from '@/lib/supabase';
import { findTransitRouteOptions, TransitRouteSearchResult } from '@/services/routePlanningService';
import { calculateDistance } from '@/utils/distance';
import { STOP_PERIMETER_KM, STOP_PERIMETER_METERS } from '@/utils/mapConfig';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const isDesktop = SCREEN_WIDTH >= 1024;
const READY_GREEN = '#10b981';

interface LocationCoords {
  lat: number;
  lng: number;
}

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
  const params = useLocalSearchParams();
  const { colors, isDark } = useTheme();
  const { setShowTutorial } = useTutorial();
  const { activeJourney, loading: journeyLoading, refreshActiveJourney } = useJourneyContext();

  const [userLocation, setUserLocation] = useState<LocationCoords | null>(null);
  const [journeyDistanceKm, setJourneyDistanceKm] = useState(0);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(true);

  const [userProfile, setUserProfile] = useState<any>(null);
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
  const [waitingCounts, setWaitingCounts] = useState<Record<string, number>>({});
  const [isStopsLoading, setIsStopsLoading] = useState(true);
  const [viewport, setViewport] = useState<MapViewport | null>(null);
  const stopsCacheRef = useRef<Map<string, any>>(new Map());
  const hubsCacheRef = useRef<Map<string, HomeMapHub>>(new Map());
  const viewportFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousJourneyLocationRef = useRef<LocationCoords | null>(null);
  const refreshJourneyRef = useRef(refreshActiveJourney);
  refreshJourneyRef.current = refreshActiveJourney;

  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [isCardDismissed, setIsCardDismissed] = useState(true);
  const [showAllPerimeters, setShowAllPerimeters] = useState(true);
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
        .select('first_name, points, avatar_url')
        .eq('id', userId)
        .single();

      if (!error && data) {
        setUserProfile(data);
      }
    } catch (error) {
      console.error('Error loading user profile:', error);
    }
  }, [router]);

  const mergeStopsIntoCache = useCallback((rows: any[]) => {
    if (!rows || rows.length === 0) return;
    const cache = stopsCacheRef.current;
    rows.forEach((row) => {
      if (row?.id) {
        cache.set(row.id, row);
      }
    });
    setRawStops(Array.from(cache.values()));
  }, []);

  // Fetch stops within a bounding box (used both initially and as user zooms out / pans)
  const fetchStopsInBounds = useCallback(
    async (bounds?: { north: number; south: number; east: number; west: number }) => {
      setIsStopsLoading(true);
      try {
        let stopsQuery = supabase
          .from('stops')
          .select('id, name, latitude, longitude, image_url, routes(name)');

        if (bounds) {
          const latPad = Math.max(0.015, (bounds.north - bounds.south) * 0.2);
          const lngPad = Math.max(0.015, (bounds.east - bounds.west) * 0.2);
          stopsQuery = stopsQuery
            .gte('latitude', bounds.south - latPad)
            .lte('latitude', bounds.north + latPad)
            .gte('longitude', bounds.west - lngPad)
            .lte('longitude', bounds.east + lngPad)
            .limit(180);
        } else {
          stopsQuery = stopsQuery.limit(200);
        }

        let hubsQuery = supabase
          .from('hubs')
          .select('id, name, latitude, longitude');
        if (bounds) {
          const latPad = Math.max(0.015, (bounds.north - bounds.south) * 0.2);
          const lngPad = Math.max(0.015, (bounds.east - bounds.west) * 0.2);
          hubsQuery = hubsQuery
            .gte('latitude', bounds.south - latPad)
            .lte('latitude', bounds.north + latPad)
            .gte('longitude', bounds.west - lngPad)
            .lte('longitude', bounds.east + lngPad)
            .limit(100);
        } else {
          hubsQuery = hubsQuery.limit(100);
        }

        const [stopsRes, hubsRes, waitingRes] = await Promise.allSettled([
          stopsQuery,
          hubsQuery,
          supabase
            .from('stop_waiting')
            .select('stop_id')
            .gt('expires_at', new Date().toISOString()),
        ]);

        if (stopsRes.status === 'fulfilled' && stopsRes.value.data) {
          mergeStopsIntoCache(stopsRes.value.data);
        }

        if (hubsRes.status === 'fulfilled' && hubsRes.value.data) {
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
          setRawHubs(Array.from(hubsCacheRef.current.values()));
        }

        if (waitingRes.status === 'fulfilled' && waitingRes.value.data) {
          const counts: Record<string, number> = {};
          waitingRes.value.data.forEach((row: any) => {
            if (row.stop_id) {
              counts[row.stop_id] = (counts[row.stop_id] || 0) + 1;
            }
          });
          setWaitingCounts(counts);
        }
      } catch (error) {
        console.error('Error fetching stops/waiting data:', error);
      } finally {
        setIsStopsLoading(false);
      }
    },
    [mergeStopsIntoCache]
  );

  const fetchStopsAndWaiting = useCallback(() => {
    return fetchStopsInBounds(viewport ?? undefined);
  }, [fetchStopsInBounds, viewport]);

  // Request & watch live GPS location (uses browser Geolocation on web to avoid expo-location removeSubscription bug)
  const startLocationTracking = useCallback(async (): Promise<(() => void) | null> => {
    setIsLocating(true);
    setLocationError(null);

    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setLocationError('Geolocation is not supported in this browser.');
        setIsLocating(false);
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
            });
            setIsLocating(false);
            watchId = navigator.geolocation.watchPosition(
              (update) => {
                setUserLocation({
                  lat: update.coords.latitude,
                  lng: update.coords.longitude,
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
        return null;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setUserLocation({
        lat: current.coords.latitude,
        lng: current.coords.longitude,
      });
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
      return null;
    }
  }, []);

  useEffect(() => {
    fetchUserProfile();
    fetchStopsAndWaiting();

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
          fetchStopsAndWaiting();
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      stopTracking?.();
      supabase.removeChannel(waitingChannel);
    };
  }, [fetchUserProfile, fetchStopsAndWaiting, startLocationTracking]);

  useEffect(() => {
    setJourneyDistanceKm(0);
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
      return;
    }
    const previous = previousJourneyLocationRef.current;
    if (previous) {
      const segmentKm = calculateDistance(previous.lat, previous.lng, userLocation.lat, userLocation.lng);
      // Ignore GPS jitter and implausible jumps; count only actual movement segments.
      if (segmentKm >= 0.008 && segmentKm <= 1.5) {
        setJourneyDistanceKm((distance) => distance + segmentKm);
      }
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
      }, () => refreshJourneyRef.current?.())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeJourney?.id]);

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
    return inView.slice(0, 120);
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
        waitingCount: waitingCounts[stop.id] || 0,
        journeyStatus: order < Number(currentStop.order_number) ? 'passed' as const
          : order === Number(currentStop.order_number) ? 'current' as const : 'upcoming' as const,
      };
    });
  }, [activeJourney?.id, activeJourney?.stops, activeJourney?.current_stop_sequence, userLocation, waitingCounts]);

  const journeyPath = useMemo(
    () => journeyStopsForMap.map(({ latitude, longitude }) => ({ latitude, longitude })),
    [journeyStopsForMap]
  );
  const displayedStops = activeJourney ? journeyStopsForMap : mapStops;

  const mapHubs: HomeMapHub[] = useMemo(() => {
    if (!viewport) return rawHubs.slice(0, 60);
    const latMargin = Math.max(0.01, (viewport.north - viewport.south) * 0.25);
    const lngMargin = Math.max(0.01, (viewport.east - viewport.west) * 0.25);
    return rawHubs.filter((hub) =>
      hub.latitude >= viewport.south - latMargin &&
      hub.latitude <= viewport.north + latMargin &&
      hub.longitude >= viewport.west - lngMargin &&
      hub.longitude <= viewport.east + lngMargin
    ).slice(0, 80);
  }, [rawHubs, viewport]);
  const displayedHubs = activeJourney ? [] : mapHubs;

  const nearbyStops: HomeMapStop[] = useMemo(
    () => activeJourney ? journeyStopsForMap : allEnrichedStops.slice(0, 12),
    [activeJourney?.id, journeyStopsForMap, allEnrichedStops]
  );

  const selectedStop = useMemo(
    () =>
      journeyStopsForMap.find((s) => s.id === selectedStopId) ||
      allEnrichedStops.find((s) => s.id === selectedStopId) ||
      null,
    [allEnrichedStops, journeyStopsForMap, selectedStopId]
  );

  const stopsInsidePerimeterCount = useMemo(
    () => allEnrichedStops.filter((s) => s.isWithinPerimeter).length,
    [allEnrichedStops]
  );

  const handleViewportChange = useCallback(
    (nextViewport: MapViewport) => {
      setViewport(nextViewport);
      if (activeJourney) return;
      if (viewportFetchTimerRef.current) {
        clearTimeout(viewportFetchTimerRef.current);
      }
      viewportFetchTimerRef.current = setTimeout(() => {
        fetchStopsInBounds(nextViewport);
      }, 280);
    },
    [fetchStopsInBounds, activeJourney?.id]
  );

  useEffect(() => {
    return () => {
      if (viewportFetchTimerRef.current) {
        clearTimeout(viewportFetchTimerRef.current);
      }
    };
  }, []);

  const handleSelectStop = useCallback((stopId: string) => {
    setSelectedStopId(stopId);
    setIsCardDismissed(false);
    setFocusStopNonce((n) => n + 1);
  }, []);

  const handleSelectHub = useCallback((hubId: string) => {
    const hub = rawHubs.find((item) => item.id === hubId);
    if (hub) setSelectedHub(hub);
  }, [rawHubs]);

  const handleAddressSelected = useCallback((address: { latitude: number; longitude: number; name: string; fullAddress: string }) => {
    setSearchedLocation(address);
    setTransitSearchResult(null);
    setSelectedTransitRouteId(null);
    setTransitRoutesError(null);
    setSelectedStopId(null);
    setIsCardDismissed(true);
    fetchStopsInBounds({
      north: address.latitude + 0.06,
      south: address.latitude - 0.06,
      east: address.longitude + 0.06,
      west: address.longitude - 0.06,
    });
  }, [fetchStopsInBounds]);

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

  const handleOpenDirections = (stop: HomeMapStop) => {
    const url = Platform.select({
      ios: `maps://app?daddr=${stop.latitude},${stop.longitude}&dirflg=w`,
      android: `google.navigation:q=${stop.latitude},${stop.longitude}&mode=w`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${stop.latitude},${stop.longitude}&travelmode=walking`,
    });
    if (url) {
      Linking.openURL(url).catch(() => {
        Alert.alert('Navigation Unavailable', 'Could not open external map directions.');
      });
    }
  };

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
      router.push('/journey');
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

  const handleRefreshAll = () => {
    fetchStopsAndWaiting();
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
            journeyPath={activeJourney ? journeyPath : selectedTransitRoute?.path || []}
            journeyTransportType={activeJourney?.routes?.transport_type || selectedTransitRoute?.transportType || null}
            followUser={!!activeJourney}
            focusLocation={!activeJourney && searchedLocation ? {
              latitude: searchedLocation.latitude,
              longitude: searchedLocation.longitude,
              label: searchedLocation.name,
            } : null}
            selectedStopId={activeJourney
              ? selectedStopId || journeyStopsForMap.find((stop) => stop.journeyStatus === 'current')?.id || journeyStopsForMap[0]?.id || null
              : selectedStopId}
            onSelectStop={handleSelectStop}
            onSelectHub={handleSelectHub}
            onViewportChange={handleViewportChange}
            recenterNonce={recenterNonce}
            focusStopNonce={focusStopNonce}
            showAllPerimeters={activeJourney ? false : showAllPerimeters}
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
              <Search size={18} color={colors.primary} />
              <Text
                style={[styles.searchPlaceholder, { color: colors.placeholder }]}
                numberOfLines={1}
              >
                {searchedLocation?.name || 'Where to? Search stops...'}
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

          {/* Status Strip: Perimeter Ready Count / Active Journey */}
          {!journeyLoading && activeJourney ? (
            <Pressable
              style={[styles.activeJourneyPill, { backgroundColor: colors.primary }]}
              onPress={() => router.push('/journey')}
            >
              <View style={styles.liveDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.activeJourneyTitle} numberOfLines={1}>
                  Active Journey · {activeJourney.routes?.name || 'In Progress'}
                </Text>
                <Text style={styles.activeJourneySub}>
                  {journeyStopsForMap.find((stop) => stop.journeyStatus === 'current')?.name || 'En route'} · {journeyDistanceKm.toFixed(1)} km tracked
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
        </View>

        {/* Right Floating Waze Map Controls */}
        <View
          style={[
            styles.rightControls,
            { top: topOverlayOffset + 116 },
          ]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            style={[styles.mapControlBtn, { backgroundColor: surfaceBg, borderColor: colors.border }]}
            onPress={() => Alert.alert(
              'Map legend',
              activeJourney
                ? 'Orange pin: current route stop\nBlue pin: upcoming stop\nGray pin: passed stop\nTeal line: bus/taxi route routed along roads\nPink line: train route and railway indication\nYour marker follows your live phone location.'
                : 'Blue pin: public transport stop\nPurple pin: transport hub — tap to see its routes\nOrange dot: searched location\nGreen ring: stop start zone\nPink line: rail indication\nOrange road: highway\nTraffic colors are off; the current map feed cannot show red-only traffic.'
            )}
            accessibilityLabel="Map legend information"
          >
            <Info size={20} color={colors.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mapControlBtn, { backgroundColor: surfaceBg, borderColor: colors.border }]}
            onPress={() => setRecenterNonce((n) => n + 1)}
            accessibilityLabel="Recenter on my location"
          >
            <LocateFixed size={20} color={colors.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.mapControlBtn,
              {
                backgroundColor: showAllPerimeters ? colors.primary : surfaceBg,
                borderColor: showAllPerimeters ? colors.primary : colors.border,
              },
            ]}
            onPress={() => setShowAllPerimeters((prev) => !prev)}
            accessibilityLabel="Toggle 100m start perimeters"
          >
            <Radar size={20} color={showAllPerimeters ? '#ffffff' : colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mapControlBtn, { backgroundColor: surfaceBg, borderColor: colors.border }]}
            onPress={handleRefreshAll}
            accessibilityLabel="Refresh stops and location"
          >
            {isStopsLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <RefreshCw size={18} color={colors.text} />
            )}
          </TouchableOpacity>
        </View>

        {/* Bottom Floating Waze-style Stop Dock */}
        <View
          style={[
            styles.bottomDock,
            isDesktop && styles.bottomDockDesktop,
          ]}
          pointerEvents="box-none"
        >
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

              {userLocation && (
                <TouchableOpacity
                  onPress={handleOpenTransitDirections}
                  style={[styles.googleDirectionsButton, { backgroundColor: colors.primary }]}
                >
                  <Text style={styles.googleDirectionsText}>Open transit directions in Google Maps</Text>
                  <ChevronRight size={17} color="#ffffff" />
                </TouchableOpacity>
              )}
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
              fetchStopsAndWaiting();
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

        <SearchOverlay
          visible={isSearchOverlayVisible}
          onClose={() => setIsSearchOverlayVisible(false)}
          initialY={searchBarY}
          onAddressSelected={handleAddressSelected}
        />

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
  rightControls: {
    position: 'absolute',
    right: 14,
    gap: 10,
    zIndex: 20,
  },
  mapControlBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 7,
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
  stopCard: {
    marginHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 12,
  },
  stopCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stopCardIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopCardTitleBlock: {
    flex: 1,
  },
  stopCardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  stopCardMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  waitingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
  },
  waitingPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  dismissBtn: {
    padding: 4,
  },
  perimeterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  perimeterBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryActionText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryActionBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  directionsIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
