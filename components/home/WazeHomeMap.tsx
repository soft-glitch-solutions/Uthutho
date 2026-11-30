import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { getHomeMapApiKey, STOP_PERIMETER_METERS } from '@/utils/mapConfig';

let WebView: any = null;
if (Platform.OS !== 'web') {
  try {
    WebView = require('react-native-webview').WebView;
  } catch (e) {
    console.warn('WebView could not be loaded dynamically:', e);
  }
}

export interface HomeMapStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  distanceMeters: number;
  walkingMinutes: number;
  isWithinPerimeter: boolean;
  waitingCount: number;
  isSuggested?: boolean;
  routeName?: string;
  journeyStatus?: 'passed' | 'current' | 'upcoming';
}

export interface HomeMapHub {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface MapViewport {
  north: number;
  south: number;
  east: number;
  west: number;
  zoom: number;
  center: { lat: number; lng: number };
}

export interface WazeHomeMapProps {
  userLocation: { lat: number; lng: number } | null;
  userAvatarUrl?: string | null;
  stops: HomeMapStop[];
  hubs?: HomeMapHub[];
  focusLocation?: { latitude: number; longitude: number; label?: string } | null;
  journeyPath?: Array<{ latitude: number; longitude: number }>;
  journeyTransportType?: string | null;
  followUser?: boolean;
  selectedStopId: string | null;
  onSelectStop: (stopId: string) => void;
  onSelectHub?: (hubId: string) => void;
  onViewportChange?: (viewport: MapViewport) => void;
  recenterNonce: number;
  focusStopNonce: number;
  showAllPerimeters: boolean;
}

const UTHUTHO_TEAL = '#1ea2b1';
const UTHUTHO_TEAL_DARK = '#157985';
const READY_GREEN = '#10b981';
const RAIL_PINK = '#d74da7';
const HIGHWAY_ORANGE = '#f18f01';

const WAZE_DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0d1417' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#789096' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0d1417' }] },
  {
    featureType: 'administrative',
    elementType: 'geometry',
    stylers: [{ color: '#24353a' }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#b4c9ce' }],
  },
  {
    featureType: 'landscape.natural',
    elementType: 'geometry',
    stylers: [{ color: '#0f1a1c' }],
  },
  {
    featureType: 'poi',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi.park',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#0d1f1e' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.fill',
    stylers: [{ color: '#1a262a' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#111a1d' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#8ba2a8' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.fill',
    stylers: [{ color: '#233338' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.fill',
    stylers: [{ color: HIGHWAY_ORANGE }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: HIGHWAY_ORANGE }, { lightness: -25 }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry',
    stylers: [{ color: RAIL_PINK }, { visibility: 'on' }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry.fill',
    stylers: [{ color: RAIL_PINK }, { visibility: 'on' }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry.stroke',
    stylers: [{ color: RAIL_PINK }, { visibility: 'on' }],
  },
  {
    featureType: 'transit.station',
    stylers: [{ visibility: 'simplified' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#07181e' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#3b646e' }],
  },
];

const WAZE_LIGHT_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#eef4f5' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#4d6167' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f5f8f9' }] },
  {
    featureType: 'poi',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi.park',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#dceee9' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.fill',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#d5e2e5' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.fill',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.fill',
    stylers: [{ color: HIGHWAY_ORANGE }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: HIGHWAY_ORANGE }, { lightness: 10 }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry',
    stylers: [{ color: RAIL_PINK }, { visibility: 'on' }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry.fill',
    stylers: [{ color: RAIL_PINK }, { visibility: 'on' }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry.stroke',
    stylers: [{ color: RAIL_PINK }, { visibility: 'on' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#c4e6ec' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#4c8590' }],
  },
];

function createUserPinSvg(isDark: boolean): string {
  const ring = isDark ? '#ffffff' : '#172124';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="22" fill="${UTHUTHO_TEAL}" fill-opacity="0.22" />
      <circle cx="24" cy="24" r="14" fill="${UTHUTHO_TEAL}" stroke="${ring}" stroke-width="3.5" />
      <path d="M24 14 L30 28 L24 24.5 L18 28 Z" fill="#ffffff" />
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function createStopPinSvg(options: {
  selected: boolean;
  inside: boolean;
  waitingCount: number;
  isDark: boolean;
  journeyStatus?: HomeMapStop['journeyStatus'];
}): string {
  const { selected, inside, waitingCount, isDark, journeyStatus } = options;
  const fill = journeyStatus === 'current'
    ? HIGHWAY_ORANGE
    : journeyStatus === 'passed'
      ? '#64748b'
      : journeyStatus === 'upcoming'
        ? UTHUTHO_TEAL
        : inside ? READY_GREEN : UTHUTHO_TEAL;
  const stroke = selected ? '#ffffff' : isDark ? '#0d1417' : '#ffffff';
  const size = selected ? 44 : 34;
  const radius = selected ? 16 : 12;
  const badge =
    waitingCount > 0
      ? `<circle cx="${size - 7}" cy="7" r="7" fill="#ef4444" stroke="#ffffff" stroke-width="1.5"/>
         <text x="${size - 7}" y="10" text-anchor="middle" font-family="Arial,sans-serif" font-size="8" font-weight="bold" fill="#ffffff">${waitingCount > 9 ? '9+' : waitingCount}</text>`
      : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size + 8}" viewBox="0 0 ${size} ${size + 8}">
      ${selected ? `<circle cx="${size / 2}" cy="${size / 2}" r="${radius + 5}" fill="${fill}" fill-opacity="0.28" />` : ''}
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${selected ? 3 : 2.2}" />
      <polygon points="${size / 2 - 5},${size / 2 + radius - 3} ${size / 2 + 5},${size / 2 + radius - 3} ${size / 2},${size / 2 + radius + 5}" fill="${fill}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${selected ? 5 : 4}" fill="#ffffff" />
      ${badge}
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function createHubPinSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48"><path d="M20 2C10 2 3 9 3 19c0 12 17 27 17 27s17-15 17-27C37 9 30 2 20 2z" fill="#7c3aed" stroke="#fff" stroke-width="3"/><circle cx="20" cy="19" r="7" fill="#fff"/><path d="M16 19h8M20 15v8" stroke="#7c3aed" stroke-width="2" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// ---------------------------------------------------------------------------
// WEB GOOGLE MAPS IMPLEMENTATION (with automatic Leaflet fallback on auth err)
// ---------------------------------------------------------------------------
const WebGoogleHomeMap: React.FC<WazeHomeMapProps> = ({
  userLocation,
  stops,
  hubs = [],
  focusLocation,
  journeyPath = [],
  journeyTransportType,
  followUser = false,
  selectedStopId,
  onSelectStop,
  onSelectHub,
  onViewportChange,
  recenterNonce,
  focusStopNonce,
  showAllPerimeters,
}) => {
  const { colors, isDark } = useTheme();
  const apiKey = getHomeMapApiKey();

  const mapContainerRef = useRef<any>(null);
  const mapInstanceRef = useRef<any>(null);
  const userMarkerRef = useRef<any>(null);
  const userPulseCircleRef = useRef<any>(null);
  const stopOverlaysRef = useRef<Map<string, { marker: any; circle: any }>>(new Map());
  const hubMarkersRef = useRef<Map<string, any>>(new Map());
  const focusMarkerRef = useRef<any>(null);
  const walkingLineRef = useRef<any>(null);
  const activeJourneyRouteRef = useRef<any>(null);
  const lastFocusKeyRef = useRef<string | null>(null);
  const journeyRouteRequestRef = useRef(0);
  const lastJourneyFitKeyRef = useRef<string | null>(null);
  const markerAnimationFrameRef = useRef<number | null>(null);
  const hasCenteredInitiallyRef = useRef(false);
  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;
  const propsOnSelectHubRef = useRef(onSelectHub);
  propsOnSelectHubRef.current = onSelectHub;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const [mapsReady, setMapsReady] = useState(false);
  const [useFallbackMap, setUseFallbackMap] = useState(false);
  const [googleAuthWarning, setGoogleAuthWarning] = useState<string | null>(null);

  // Load Google Maps JavaScript API on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (!apiKey) {
      setUseFallbackMap(true);
      return;
    }

    const previousAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      console.warn(
        'Google Maps JS auth failure on this origin (' +
          window.location.origin +
          '); switching to fallback map.'
      );
      mapInstanceRef.current = null;
      userMarkerRef.current = null;
      userPulseCircleRef.current = null;
      stopOverlaysRef.current.clear();
      walkingLineRef.current = null;
      setMapsReady(false);
      setGoogleAuthWarning(
        `Google Maps key rejected for ${window.location.origin} — using fallback map`
      );
      setUseFallbackMap(true);
      if (typeof previousAuthFailure === 'function') {
        previousAuthFailure();
      }
    };

    if ((window as any).google?.maps?.Map) {
      setMapsReady(true);
      return;
    }

    const existingScript = document.querySelector('#uthutho-home-gmaps');
    let pollInterval: any = null;
    const loadTimeout = setTimeout(() => {
      if (pollInterval) clearInterval(pollInterval);
      console.warn('Google Maps did not become ready; using the fallback map.');
      setGoogleAuthWarning('Google Maps did not become ready — using fallback map');
      setUseFallbackMap(true);
    }, 15000);

    if (existingScript) {
      pollInterval = setInterval(() => {
        if ((window as any).google?.maps?.Map) {
          clearInterval(pollInterval);
          clearTimeout(loadTimeout);
          setMapsReady(true);
        }
      }, 100);
      return () => {
        clearInterval(pollInterval);
        clearTimeout(loadTimeout);
      };
    }

    const callbackName = 'initUthuthoHomeMap';
    (window as any)[callbackName] = () => {
      clearTimeout(loadTimeout);
      setMapsReady(true);
    };

    const script = document.createElement('script');
    script.id = 'uthutho-home-gmaps';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      clearTimeout(loadTimeout);
      console.warn('Failed to load Google Maps JS script; using fallback map.');
      setGoogleAuthWarning('Google Maps script failed to load — using fallback map');
      setUseFallbackMap(true);
    };
    document.head.appendChild(script);

    return () => {
      if (pollInterval) clearInterval(pollInterval);
      clearTimeout(loadTimeout);
    };
  }, [apiKey]);

  // Initialize Google Map instance once ready
  useEffect(() => {
    if (!mapsReady || useFallbackMap || !mapContainerRef.current || !(window as any).google?.maps) {
      return;
    }
    if (mapInstanceRef.current) return;

    const gmaps = (window as any).google.maps;
    const initialCenter = userLocation
      ? { lat: userLocation.lat, lng: userLocation.lng }
      : focusLocation
        ? { lat: focusLocation.latitude, lng: focusLocation.longitude }
        : { lat: -33.9249, lng: 18.4241 };

    const map = new gmaps.Map(mapContainerRef.current, {
      center: initialCenter,
      zoom: 15,
      styles: isDark ? WAZE_DARK_MAP_STYLE : WAZE_LIGHT_MAP_STYLE,
      disableDefaultUI: true,
      gestureHandling: 'greedy',
      clickableIcons: false,
      backgroundColor: colors.background,
    });

    map.addListener('idle', () => {
      try {
        const bounds = map.getBounds?.();
        const center = map.getCenter?.();
        const zoom = map.getZoom?.() ?? 15;
        if (bounds && center && onViewportChangeRef.current) {
          const ne = bounds.getNorthEast();
          const sw = bounds.getSouthWest();
          onViewportChangeRef.current({
            north: ne.lat(),
            south: sw.lat(),
            east: ne.lng(),
            west: sw.lng(),
            zoom,
            center: { lat: center.lat(), lng: center.lng() },
          });
        }
      } catch {
        // ignore idle bounds error
      }
    });

    mapInstanceRef.current = map;
  }, [mapsReady, useFallbackMap, userLocation, focusLocation]);

  // Sync map theme when dark/light mode changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setOptions({
      styles: isDark ? WAZE_DARK_MAP_STYLE : WAZE_LIGHT_MAP_STYLE,
      backgroundColor: colors.background,
    });
  }, [isDark, colors.background]);

  // Update User Location Marker + Accuracy Halo
  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps || !userLocation) return;

    try {
      const pos = { lat: userLocation.lat, lng: userLocation.lng };

      if (!userMarkerRef.current) {
        userMarkerRef.current = new gmaps.Marker({
          position: pos,
          map,
          title: 'Your Location',
          zIndex: 1000,
          icon: {
            url: createUserPinSvg(isDark),
            scaledSize: new gmaps.Size(48, 48),
            anchor: new gmaps.Point(24, 24),
          },
        });

        userPulseCircleRef.current = new gmaps.Circle({
          map,
          center: pos,
          radius: 25,
          fillColor: UTHUTHO_TEAL,
          fillOpacity: 0.14,
          strokeColor: UTHUTHO_TEAL,
          strokeOpacity: 0.35,
          strokeWeight: 1,
          clickable: false,
          zIndex: 1,
        });
      } else {
        if (markerAnimationFrameRef.current !== null) {
          cancelAnimationFrame(markerAnimationFrameRef.current);
          markerAnimationFrameRef.current = null;
        }
        const previous = userMarkerRef.current.getPosition?.();
        if (followUser && previous) {
          const from = { lat: previous.lat(), lng: previous.lng() };
          const deltaKm = Math.hypot(pos.lat - from.lat, pos.lng - from.lng) * 111;
          if (deltaKm > 0.002 && deltaKm < 2) {
            const startedAt = Date.now();
            const animate = () => {
              const progress = Math.min(1, (Date.now() - startedAt) / 700);
              const eased = 1 - Math.pow(1 - progress, 3);
              const next = {
                lat: from.lat + (pos.lat - from.lat) * eased,
                lng: from.lng + (pos.lng - from.lng) * eased,
              };
              userMarkerRef.current?.setPosition(next);
              userPulseCircleRef.current?.setCenter(next);
              if (progress < 1) markerAnimationFrameRef.current = requestAnimationFrame(animate);
              else markerAnimationFrameRef.current = null;
            };
            markerAnimationFrameRef.current = requestAnimationFrame(animate);
          } else {
            userMarkerRef.current.setPosition(pos);
            userPulseCircleRef.current?.setCenter(pos);
          }
        } else {
          userMarkerRef.current.setPosition(pos);
          userPulseCircleRef.current?.setCenter(pos);
        }
        userMarkerRef.current.setIcon({
          url: createUserPinSvg(isDark),
          scaledSize: new gmaps.Size(48, 48),
          anchor: new gmaps.Point(24, 24),
        });
      }

      if (!hasCenteredInitiallyRef.current) {
        hasCenteredInitiallyRef.current = true;
        map.panTo(pos);
        map.setZoom(followUser ? 17 : 15);
      } else if (followUser) {
        map.panTo(pos);
        if (map.getZoom() !== 17) map.setZoom(17);
      }
    } catch (err) {
      console.warn('Google Maps user marker error, using fallback map:', err);
      setUseFallbackMap(true);
    }
  }, [userLocation, mapsReady, isDark, useFallbackMap, followUser]);

  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;

    const activeIds = new Set(hubs.map((hub) => hub.id));
    hubMarkersRef.current.forEach((marker, id) => {
      if (!activeIds.has(id)) {
        marker.setMap(null);
        hubMarkersRef.current.delete(id);
      }
    });
    hubs.forEach((hub) => {
      const position = { lat: hub.latitude, lng: hub.longitude };
      let marker = hubMarkersRef.current.get(hub.id);
      if (!marker) {
        marker = new gmaps.Marker({
          position,
          map,
          title: `${hub.name} hub`,
          zIndex: 600,
          icon: {
            url: createHubPinSvg(),
            scaledSize: new gmaps.Size(32, 40),
            anchor: new gmaps.Point(16, 38),
          },
        });
        marker.addListener('click', () => {
          propsOnSelectHubRef.current?.(hub.id);
        });
        hubMarkersRef.current.set(hub.id, marker);
      } else {
        marker.setPosition(position);
        marker.setMap(map);
      }
    });
  }, [hubs, mapsReady, useFallbackMap]);

  useEffect(() => {
    if (useFallbackMap || !mapsReady || !focusLocation) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;
    const position = { lat: focusLocation.latitude, lng: focusLocation.longitude };
    if (!focusMarkerRef.current) {
      focusMarkerRef.current = new gmaps.Marker({
        position,
        map,
        title: focusLocation.label || 'Selected location',
        zIndex: 1100,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: HIGHWAY_ORANGE,
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
      });
    } else {
      focusMarkerRef.current.setPosition(position);
      focusMarkerRef.current.setTitle(focusLocation.label || 'Selected location');
      focusMarkerRef.current.setMap(map);
    }
    const focusKey = `${focusLocation.latitude}:${focusLocation.longitude}`;
    if (lastFocusKeyRef.current !== focusKey) {
      lastFocusKeyRef.current = focusKey;
      map.panTo(position);
      map.setZoom(15);
      hasCenteredInitiallyRef.current = true;
    }
  }, [focusLocation, mapsReady, useFallbackMap]);

  // Recenter on user request
  useEffect(() => {
    if (useFallbackMap || recenterNonce === 0) return;
    const map = mapInstanceRef.current;
    if (!map || !userLocation) return;
    try {
      map.panTo({ lat: userLocation.lat, lng: userLocation.lng });
      map.setZoom(16);
    } catch {
      // ignore
    }
  }, [recenterNonce, useFallbackMap]);

  // Focus selected stop + its 500m perimeter
  useEffect(() => {
    if (useFallbackMap || focusStopNonce === 0 || !selectedStopId) return;
    const map = mapInstanceRef.current;
    const stop = stops.find((s) => s.id === selectedStopId);
    if (!map || !stop) return;
    try {
      map.panTo({ lat: stop.latitude, lng: stop.longitude });
      map.setZoom(15);
    } catch {
      // ignore
    }
  }, [focusStopNonce, useFallbackMap]);

  // Render Nearby Stops & 500m Perimeters
  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;

    try {
      const activeIds = new Set(stops.map((s) => s.id));

      // Remove stale overlays
      stopOverlaysRef.current.forEach((overlay, id) => {
        if (!activeIds.has(id)) {
          overlay.marker.setMap(null);
          overlay.circle.setMap(null);
          stopOverlaysRef.current.delete(id);
        }
      });

      stops.forEach((stop, index) => {
        const isSelected = stop.id === selectedStopId;
        const shouldShowCircle =
          isSelected || stop.isWithinPerimeter || (showAllPerimeters && index < 25);

        const perimeterColor = stop.isWithinPerimeter ? READY_GREEN : UTHUTHO_TEAL;
        const circleFillOpacity = isSelected ? 0.16 : stop.isWithinPerimeter ? 0.12 : 0.05;
        const circleStrokeOpacity = isSelected ? 0.9 : stop.isWithinPerimeter ? 0.75 : 0.35;
        const circleStrokeWeight = isSelected ? 2.5 : stop.isWithinPerimeter ? 2 : 1.25;

        const pinUrl = createStopPinSvg({
          selected: isSelected,
          inside: stop.isWithinPerimeter,
          waitingCount: stop.waitingCount,
          isDark,
          journeyStatus: stop.journeyStatus,
        });
        const pinSize = isSelected ? 44 : 34;

        const existing = stopOverlaysRef.current.get(stop.id);
        if (existing) {
          existing.marker.setPosition({ lat: stop.latitude, lng: stop.longitude });
          existing.marker.setZIndex(isSelected ? 900 : stop.isWithinPerimeter ? 700 : 500);
          existing.marker.setIcon({
            url: pinUrl,
            scaledSize: new gmaps.Size(pinSize, pinSize + 8),
            anchor: new gmaps.Point(pinSize / 2, pinSize / 2 + 6),
          });
          existing.circle.setCenter({ lat: stop.latitude, lng: stop.longitude });
          existing.circle.setVisible(shouldShowCircle);
          existing.circle.setOptions({
            fillColor: perimeterColor,
            fillOpacity: circleFillOpacity,
            strokeColor: perimeterColor,
            strokeOpacity: circleStrokeOpacity,
            strokeWeight: circleStrokeWeight,
            zIndex: isSelected ? 50 : 10,
          });
        } else {
          const marker = new gmaps.Marker({
            position: { lat: stop.latitude, lng: stop.longitude },
            map,
            title: stop.name,
            zIndex: isSelected ? 900 : stop.isWithinPerimeter ? 700 : 500,
            icon: {
              url: pinUrl,
              scaledSize: new gmaps.Size(pinSize, pinSize + 8),
              anchor: new gmaps.Point(pinSize / 2, pinSize / 2 + 6),
            },
          });

          marker.addListener('click', () => {
            onSelectStopRef.current(stop.id);
          });

          const circle = new gmaps.Circle({
            map,
            center: { lat: stop.latitude, lng: stop.longitude },
            radius: STOP_PERIMETER_METERS,
            visible: shouldShowCircle,
            fillColor: perimeterColor,
            fillOpacity: circleFillOpacity,
            strokeColor: perimeterColor,
            strokeOpacity: circleStrokeOpacity,
            strokeWeight: circleStrokeWeight,
            clickable: false,
            zIndex: isSelected ? 50 : 10,
          });

          stopOverlaysRef.current.set(stop.id, { marker, circle });
        }
      });

      // Recreate walking connector line cleanly (avoids MVCArray.setAt error if Google Maps aborts)
      if (walkingLineRef.current) {
        walkingLineRef.current.setMap(null);
        walkingLineRef.current = null;
      }

      const selectedStop = stops.find((s) => s.id === selectedStopId);
      if (userLocation && selectedStop) {
        const lineColor = selectedStop.isWithinPerimeter ? READY_GREEN : UTHUTHO_TEAL;
        const path = [
          { lat: userLocation.lat, lng: userLocation.lng },
          { lat: selectedStop.latitude, lng: selectedStop.longitude },
        ];
        walkingLineRef.current = new gmaps.Polyline({
          map,
          path,
          geodesic: true,
          strokeColor: lineColor,
          strokeOpacity: 0.75,
          strokeWeight: 3.5,
          zIndex: 80,
        });
      }

    } catch (err) {
      console.warn('Google Maps overlay error, switching to fallback map:', err);
      setUseFallbackMap(true);
    }
  }, [stops, selectedStopId, userLocation, showAllPerimeters, isDark, mapsReady, useFallbackMap]);

  const journeyPathKey = journeyPath.map((point) => `${point.latitude},${point.longitude}`).join('|');
  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;
    const requestId = ++journeyRouteRequestRef.current;
    const path = journeyPath.map((point) => ({ lat: point.latitude, lng: point.longitude }));
    if (!followUser && path.length > 1 && journeyPathKey !== lastJourneyFitKeyRef.current) {
      lastJourneyFitKeyRef.current = journeyPathKey;
      const bounds = new gmaps.LatLngBounds();
      path.forEach((point) => bounds.extend(point));
      map.fitBounds(bounds, 72);
      hasCenteredInitiallyRef.current = true;
    } else if (path.length < 2) {
      lastJourneyFitKeyRef.current = null;
    }
    if (activeJourneyRouteRef.current) activeJourneyRouteRef.current.setMap(null);
    activeJourneyRouteRef.current = null;
    if (path.length < 2) return;

    const isTrain = (journeyTransportType || '').toLowerCase().includes('train');
    const drawRoute = (points: any[]) => {
      if (requestId !== journeyRouteRequestRef.current || points.length < 2) return;
      activeJourneyRouteRef.current?.setMap(null);
      activeJourneyRouteRef.current = new gmaps.Polyline({
        map,
        path: points,
        geodesic: true,
        strokeColor: isTrain ? RAIL_PINK : UTHUTHO_TEAL,
        strokeOpacity: 0.94,
        strokeWeight: isTrain ? 5 : 6,
        zIndex: 70,
      });
    };
    const requestFallbackRoadGeometry = () => {
      const coordinateString = path.map((point) => `${point.lng},${point.lat}`).join(';');
      fetch(`https://router.project-osrm.org/route/v1/driving/${coordinateString}?overview=full&geometries=geojson&steps=false`)
        .then((response) => response.ok ? response.json() : Promise.reject(new Error('Road router unavailable')))
        .then((result) => {
          const coordinates = result?.routes?.[0]?.geometry?.coordinates;
          if (coordinates?.length > 1) {
            drawRoute(coordinates.map((point: number[]) => ({ lat: point[1], lng: point[0] })));
          }
        })
        .catch(() => {
          // Keep the map free of a misleading straight-line road route when road routing is unavailable.
        });
    };

    if (isTrain) {
      // Train journeys use station order and the map's pink transit-track styling, never car routing.
      drawRoute(path);
      return;
    }

    const service = new gmaps.DirectionsService();
    const routedSegments: any[] = [];
    let segmentStart = 0;
    const requestNextSegment = () => {
      if (requestId !== journeyRouteRequestRef.current) return;
      if (segmentStart >= path.length - 1) {
        drawRoute(routedSegments.length > 1 ? routedSegments : path);
        return;
      }
      const segmentEnd = Math.min(segmentStart + 24, path.length - 1);
      const waypoints = path.slice(segmentStart + 1, segmentEnd).map((location: any) => ({ location, stopover: true }));
      service.route({
        origin: path[segmentStart],
        destination: path[segmentEnd],
        waypoints,
        optimizeWaypoints: false,
        travelMode: gmaps.TravelMode.DRIVING,
      }, (result: any, status: string) => {
        if (status !== 'OK' || !result?.routes?.[0]?.overview_path?.length) {
          requestFallbackRoadGeometry();
          return;
        }
        const segment = result.routes[0].overview_path;
        routedSegments.push(...(routedSegments.length ? segment.slice(1) : segment));
        segmentStart = segmentEnd;
        requestNextSegment();
      });
    };
    requestNextSegment();
    return () => { journeyRouteRequestRef.current += 1; };
  }, [journeyPathKey, journeyTransportType, mapsReady, useFallbackMap, followUser]);

  if (useFallbackMap) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <WazeLeafletMap
          userLocation={userLocation}
          stops={stops}
          hubs={hubs}
          focusLocation={focusLocation}
          journeyPath={journeyPath}
          journeyTransportType={journeyTransportType}
          followUser={followUser}
          selectedStopId={selectedStopId}
          onSelectStop={onSelectStop}
          onSelectHub={onSelectHub}
          onViewportChange={onViewportChange}
          recenterNonce={recenterNonce}
          focusStopNonce={focusStopNonce}
          showAllPerimeters={showAllPerimeters}
        />
        {googleAuthWarning && (
          <View style={styles.authNoticeBadge} pointerEvents="none">
            <Text style={styles.authNoticeText}>{googleAuthWarning}</Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: colors.background,
        }}
      />
      {!mapsReady && (
        <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={UTHUTHO_TEAL} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading live map...
          </Text>
        </View>
      )}
    </View>
  );
};

// ---------------------------------------------------------------------------
// LEAFLET WAZE-STYLED MAP (Mobile fallback until mobile Google key is added,
// and Web fallback if Google auth fails on an unregistered preview origin)
// ---------------------------------------------------------------------------
function buildLeafletHtml(isDark: boolean): string {
  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  const bg = isDark ? '#0d1417' : '#eef4f5';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: ${bg};
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      opacity: 0.55;
      background: transparent !important;
    }
    .waze-user-puck {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: ${UTHUTHO_TEAL};
      border: 3px solid #ffffff;
      box-shadow: 0 0 0 8px rgba(30, 162, 177, 0.25), 0 4px 12px rgba(0,0,0,0.4);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .waze-user-arrow {
      width: 0;
      height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-bottom: 12px solid #ffffff;
      transform: translateY(-1px);
    }
    .stop-pin {
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.35);
      position: relative;
      transition: transform 0.15s ease;
    }
    .stop-pin-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #ffffff;
    }
    .stop-waiting-badge {
      position: absolute;
      top: -6px;
      right: -6px;
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      border-radius: 8px;
      background: #ef4444;
      border: 1.5px solid #ffffff;
      color: #ffffff;
      font-size: 9px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', {
      zoomControl: false,
      attributionControl: true
    }).setView([-33.9249, 18.4241], 14);

    let tileLayer = L.tileLayer('${tileUrl}', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; OSM &copy; CARTO'
    }).addTo(map);

    let userMarker = null;
    let userAccuracy = null;
    let walkingLine = null;
    let journeyLine = null;
    let stopLayers = {};
    let hubLayers = {};
    let focusMarker = null;
    let hasInitialCenter = false;
    let lastFocusKey = null;
    let journeyRouteKey = '';
    let journeyRouteRequest = 0;
    let lastJourneyFitKey = '';
    let userAnimationFrame = null;

    function postToHost(payload) {
      const msg = JSON.stringify(payload);
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(msg);
      } else if (window.parent && window.parent !== window) {
        window.parent.postMessage(msg, '*');
      }
    }

    window.updateMapState = function(state) {
      if (!state) return;

      if (state.userLocation) {
        const ll = [state.userLocation.lat, state.userLocation.lng];
        if (!userMarker) {
          const icon = L.divIcon({
            html: '<div class="waze-user-puck"><div class="waze-user-arrow"></div></div>',
            className: '',
            iconSize: [34, 34],
            iconAnchor: [17, 17]
          });
          userMarker = L.marker(ll, { icon: icon, zIndexOffset: 1000 }).addTo(map);
          userAccuracy = L.circle(ll, {
            radius: 25,
            color: '${UTHUTHO_TEAL}',
            weight: 1,
            opacity: 0.35,
            fillColor: '${UTHUTHO_TEAL}',
            fillOpacity: 0.14
          }).addTo(map);
        } else {
          if (userAnimationFrame !== null) cancelAnimationFrame(userAnimationFrame);
          const previous = userMarker.getLatLng();
          if (state.followUser) {
            const startedAt = Date.now();
            const animate = function() {
              const progress = Math.min(1, (Date.now() - startedAt) / 650);
              const eased = 1 - Math.pow(1 - progress, 3);
              const next = [
                previous.lat + (ll[0] - previous.lat) * eased,
                previous.lng + (ll[1] - previous.lng) * eased
              ];
              userMarker.setLatLng(next);
              userAccuracy.setLatLng(next);
              if (progress < 1) userAnimationFrame = requestAnimationFrame(animate);
              else userAnimationFrame = null;
            };
            userAnimationFrame = requestAnimationFrame(animate);
            map.panTo(ll, { animate: true, duration: 0.65 });
          } else {
            userMarker.setLatLng(ll);
            userAccuracy.setLatLng(ll);
          }
        }

        if (!hasInitialCenter) {
          hasInitialCenter = true;
          map.setView(ll, state.followUser ? 17 : 15, { animate: false });
        } else if (state.followUser) {
          map.setView(ll, 17, { animate: true, duration: 0.6 });
        }
      }

      if (state.focusLocation) {
        const ll = [state.focusLocation.latitude, state.focusLocation.longitude];
        if (!focusMarker) {
          focusMarker = L.circleMarker(ll, {
            radius: 9,
            color: '#ffffff',
            weight: 3,
            fillColor: '${HIGHWAY_ORANGE}',
            fillOpacity: 1
          }).bindTooltip(state.focusLocation.label || 'Selected location').addTo(map);
        } else {
          focusMarker.setLatLng(ll);
          focusMarker.setTooltipContent(state.focusLocation.label || 'Selected location');
        }
        const focusKey = state.focusLocation.latitude + ':' + state.focusLocation.longitude;
        if (lastFocusKey !== focusKey) {
          lastFocusKey = focusKey;
          hasInitialCenter = true;
          map.flyTo(ll, 15, { duration: 0.6 });
        }
      } else if (focusMarker) {
        map.removeLayer(focusMarker);
        focusMarker = null;
      }

      const activeIds = new Set();
      (state.stops || []).forEach((stop, index) => {
        activeIds.add(stop.id);
        const isSelected = stop.id === state.selectedStopId;
        const isInside = !!stop.isWithinPerimeter;
        const color = stop.journeyStatus === 'current' ? '${HIGHWAY_ORANGE}'
          : stop.journeyStatus === 'passed' ? '#64748b'
          : stop.journeyStatus === 'upcoming' ? '${UTHUTHO_TEAL}'
          : isInside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
        const size = isSelected ? 34 : 26;
        const border = isSelected ? '3px solid #ffffff' : '2px solid #ffffff';
        const showCircle = isSelected || isInside || (state.showAllPerimeters && index < 25);

        const badgeHtml = stop.waitingCount > 0
          ? '<div class="stop-waiting-badge">' + (stop.waitingCount > 9 ? '9+' : stop.waitingCount) + '</div>'
          : '';

        const iconHtml = '<div class="stop-pin" style="width:' + size + 'px;height:' + size + 'px;background:' + color + ';border:' + border + ';">' +
          '<div class="stop-pin-dot"></div>' + badgeHtml + '</div>';

        const icon = L.divIcon({
          html: iconHtml,
          className: '',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2]
        });

        if (stopLayers[stop.id]) {
          stopLayers[stop.id].marker.setLatLng([stop.latitude, stop.longitude]);
          stopLayers[stop.id].marker.setIcon(icon);
          stopLayers[stop.id].marker.setZIndexOffset(isSelected ? 900 : isInside ? 700 : 500);
          const circle = stopLayers[stop.id].circle;
          circle.setLatLng([stop.latitude, stop.longitude]);
          circle.setStyle({
            color: color,
            weight: isSelected ? 2.5 : isInside ? 2 : 1.25,
            opacity: showCircle ? (isSelected ? 0.9 : isInside ? 0.75 : 0.35) : 0,
            fillColor: color,
            fillOpacity: showCircle ? (isSelected ? 0.16 : isInside ? 0.12 : 0.05) : 0,
            dashArray: isInside ? null : '6, 6'
          });
        } else {
          const marker = L.marker([stop.latitude, stop.longitude], {
            icon: icon,
            zIndexOffset: isSelected ? 900 : isInside ? 700 : 500
          }).addTo(map);
          marker.on('click', function() {
            postToHost({ type: 'selectStop', stopId: stop.id });
          });

          const circle = L.circle([stop.latitude, stop.longitude], {
            radius: ${STOP_PERIMETER_METERS},
            color: color,
            weight: isSelected ? 2.5 : isInside ? 2 : 1.25,
            opacity: showCircle ? (isSelected ? 0.9 : isInside ? 0.75 : 0.35) : 0,
            fillColor: color,
            fillOpacity: showCircle ? (isSelected ? 0.16 : isInside ? 0.12 : 0.05) : 0,
            dashArray: isInside ? null : '6, 6',
            interactive: false
          }).addTo(map);

          stopLayers[stop.id] = { marker, circle };
        }
      });

      Object.keys(stopLayers).forEach((id) => {
        if (!activeIds.has(id)) {
          map.removeLayer(stopLayers[id].marker);
          map.removeLayer(stopLayers[id].circle);
          delete stopLayers[id];
        }
      });

      const activeHubIds = new Set((state.hubs || []).map((hub) => hub.id));
      (state.hubs || []).forEach((hub) => {
        const ll = [hub.latitude, hub.longitude];
        if (!hubLayers[hub.id]) {
          const icon = L.divIcon({
            className: '',
            html: '<div style="width:22px;height:22px;border-radius:50%;background:#7c3aed;border:3px solid #fff;box-shadow:0 2px 8px #0008;color:#fff;font:bold 13px sans-serif;display:flex;align-items:center;justify-content:center">H</div>',
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          });
          hubLayers[hub.id] = L.marker(ll, { icon }).bindTooltip(hub.name + ' hub').addTo(map);
          hubLayers[hub.id].on('click', function() {
            postToHost({ type: 'selectHub', hubId: hub.id });
          });
        } else {
          hubLayers[hub.id].setLatLng(ll);
        }
      });
      Object.keys(hubLayers).forEach((id) => {
        if (!activeHubIds.has(id)) {
          map.removeLayer(hubLayers[id]);
          delete hubLayers[id];
        }
      });

      const routePoints = (state.journeyPath || []).map((point) => [point.latitude, point.longitude]);
      const isTrainRoute = String(state.journeyTransportType || '').toLowerCase().indexOf('train') >= 0;
      const routeKey = routePoints.map((point) => point.join(',')).join('|') + ':' + (state.journeyTransportType || '');
      if (routeKey !== journeyRouteKey) {
        journeyRouteKey = routeKey;
        if (!state.followUser && routePoints.length > 1 && routeKey !== lastJourneyFitKey) {
          lastJourneyFitKey = routeKey;
          map.fitBounds(L.latLngBounds(routePoints), { padding: [72, 72], maxZoom: 15 });
          hasInitialCenter = true;
        } else if (routePoints.length < 2) {
          lastJourneyFitKey = '';
        }
        const requestId = ++journeyRouteRequest;
        if (journeyLine) {
          map.removeLayer(journeyLine);
          journeyLine = null;
        }
        const showRoute = (latLngs) => {
          if (requestId !== journeyRouteRequest || latLngs.length < 2) return;
          journeyLine = L.polyline(latLngs, {
            color: isTrainRoute ? '${RAIL_PINK}' : '${UTHUTHO_TEAL}',
            weight: 5,
            opacity: 0.92
          }).addTo(map);
        };
        if (routePoints.length > 1 && isTrainRoute) {
          // Do not route a train through roads: use the ordered stations and pink rail styling.
          showRoute(routePoints);
        } else if (routePoints.length > 1) {
          const coordinateString = routePoints.map((point) => point[1] + ',' + point[0]).join(';');
          fetch('https://router.project-osrm.org/route/v1/driving/' + coordinateString + '?overview=full&geometries=geojson&steps=false')
            .then((response) => response.ok ? response.json() : Promise.reject(new Error('Road router unavailable')))
            .then((result) => {
              const geometry = result.routes && result.routes[0] && result.routes[0].geometry;
              if (geometry && geometry.coordinates) {
                showRoute(geometry.coordinates.map((point) => [point[1], point[0]]));
              }
            })
            .catch(() => {});
        }
      }

      const selectedStop = (state.stops || []).find((s) => s.id === state.selectedStopId);
      if (state.userLocation && selectedStop) {
        const pts = [
          [state.userLocation.lat, state.userLocation.lng],
          [selectedStop.latitude, selectedStop.longitude]
        ];
        const lineColor = selectedStop.isWithinPerimeter ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
        if (!walkingLine) {
          walkingLine = L.polyline(pts, {
            color: lineColor,
            weight: 3.5,
            opacity: 0.85,
            dashArray: '8, 8'
          }).addTo(map);
        } else {
          walkingLine.setLatLngs(pts);
          walkingLine.setStyle({ color: lineColor });
        }
      } else if (walkingLine) {
        map.removeLayer(walkingLine);
        walkingLine = null;
      }
    };

    window.recenterMap = function(lat, lng) {
      map.flyTo([lat, lng], 16, { duration: 0.5 });
    };

    window.focusStop = function(lat, lng) {
      map.flyTo([lat, lng], 15, { duration: 0.5 });
    };

    function emitViewport() {
      const b = map.getBounds();
      const c = map.getCenter();
      postToHost({
        type: 'viewport',
        viewport: {
          north: b.getNorth(),
          south: b.getSouth(),
          east: b.getEast(),
          west: b.getWest(),
          zoom: map.getZoom(),
          center: { lat: c.lat, lng: c.lng }
        }
      });
    }

    map.on('moveend', emitViewport);
    setTimeout(function() {
      map.invalidateSize();
      emitViewport();
    }, 120);
    postToHost({ type: 'ready' });
  </script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// MOBILE GOOGLE MAPS WEBVIEW HTML (when mobile Google key is provided)
// ---------------------------------------------------------------------------
function buildMobileGoogleHtml(apiKey: string, isDark: boolean): string {
  const stylesJson = JSON.stringify(isDark ? WAZE_DARK_MAP_STYLE : WAZE_LIGHT_MAP_STYLE);
  const bg = isDark ? '#0d1417' : '#eef4f5';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: ${bg};
    }
  </style>
  <script src="https://maps.googleapis.com/maps/api/js?key=${apiKey}"></script>
</head>
<body>
  <div id="map"></div>
  <script>
    let map = null;
    let userMarker = null;
    let userCircle = null;
    let walkingLine = null;
    let journeyLine = null;
    let stopOverlays = {};
    let hubMarkers = {};
    let focusMarker = null;
    let hasCentered = false;
    let lastFocusKey = null;
    let pendingState = null;
    let journeyRouteKey = '';
    let journeyRouteRequest = 0;
    let lastJourneyFitKey = '';
    let userAnimationFrame = null;

    function postToHost(payload) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }

    function makeUserSvg() {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">' +
        '<circle cx="22" cy="22" r="20" fill="${UTHUTHO_TEAL}" fill-opacity="0.22"/>' +
        '<circle cx="22" cy="22" r="13" fill="${UTHUTHO_TEAL}" stroke="#ffffff" stroke-width="3"/>' +
        '<path d="M22 13 L27 25 L22 22 L17 25 Z" fill="#ffffff"/>' +
        '</svg>';
      return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
    }

    function makeStopSvg(selected, inside, waitingCount, journeyStatus) {
      const fill = journeyStatus === 'current' ? '${HIGHWAY_ORANGE}'
        : journeyStatus === 'passed' ? '#64748b'
        : journeyStatus === 'upcoming' ? '${UTHUTHO_TEAL}'
        : inside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
      const size = selected ? 42 : 32;
      const r = selected ? 15 : 11;
      const badge = waitingCount > 0
        ? '<circle cx="' + (size - 7) + '" cy="7" r="7" fill="#ef4444" stroke="#fff" stroke-width="1.5"/>' +
          '<text x="' + (size - 7) + '" y="10" text-anchor="middle" font-size="8" font-weight="bold" fill="#fff">' +
          (waitingCount > 9 ? '9+' : waitingCount) + '</text>'
        : '';
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + (size + 8) + '" viewBox="0 0 ' + size + ' ' + (size + 8) + '">' +
        (selected ? '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + (r + 5) + '" fill="' + fill + '" fill-opacity="0.25"/>' : '') +
        '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="' + fill + '" stroke="#ffffff" stroke-width="' + (selected ? 3 : 2) + '"/>' +
        '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="4.5" fill="#ffffff"/>' +
        badge + '</svg>';
      return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
    }

    function updateJourneyRoute(state) {
      const points = (state.journeyPath || []).map(function(point) { return { lat: point.latitude, lng: point.longitude }; });
      const key = points.map(function(point) { return point.lat + ',' + point.lng; }).join('|') + ':' + (state.journeyTransportType || '');
      if (key === journeyRouteKey) return;
      journeyRouteKey = key;
      if (!state.followUser && points.length > 1 && key !== lastJourneyFitKey) {
        lastJourneyFitKey = key;
        const bounds = new google.maps.LatLngBounds();
        points.forEach(function(point) { bounds.extend(point); });
        map.fitBounds(bounds, 72);
        hasCentered = true;
      } else if (points.length < 2) {
        lastJourneyFitKey = '';
      }
      const requestId = ++journeyRouteRequest;
      if (journeyLine) journeyLine.setMap(null);
      journeyLine = null;
      if (points.length < 2) return;

      const isTrain = String(state.journeyTransportType || '').toLowerCase().indexOf('train') >= 0;
      const draw = function(path) {
        if (requestId !== journeyRouteRequest || !path || path.length < 2) return;
        if (journeyLine) journeyLine.setMap(null);
        journeyLine = new google.maps.Polyline({
          map: map,
          path: path,
          geodesic: true,
          strokeColor: isTrain ? '${RAIL_PINK}' : '${UTHUTHO_TEAL}',
          strokeOpacity: 0.94,
          strokeWeight: isTrain ? 5 : 6,
          zIndex: 70
        });
      };
      if (isTrain) {
        draw(points);
        return;
      }

      const service = new google.maps.DirectionsService();
      const routed = [];
      let start = 0;
      const next = function() {
        if (requestId !== journeyRouteRequest) return;
        if (start >= points.length - 1) {
          draw(routed.length > 1 ? routed : points);
          return;
        }
        const end = Math.min(start + 24, points.length - 1);
        service.route({
          origin: points[start],
          destination: points[end],
          waypoints: points.slice(start + 1, end).map(function(location) { return { location: location, stopover: true }; }),
          optimizeWaypoints: false,
          travelMode: google.maps.TravelMode.DRIVING
        }, function(result, status) {
          if (status !== 'OK' || !result.routes || !result.routes[0] || !result.routes[0].overview_path) {
            draw(points);
            return;
          }
          const segment = result.routes[0].overview_path;
          routed.push.apply(routed, routed.length ? segment.slice(1) : segment);
          start = end;
          next();
        });
      };
      next();
    }

    function initMap() {
      map = new google.maps.Map(document.getElementById('map'), {
        center: { lat: -33.9249, lng: 18.4241 },
        zoom: 14,
        styles: ${stylesJson},
        disableDefaultUI: true,
        gestureHandling: 'greedy',
        clickableIcons: false
      });
      map.addListener('idle', function() {
        const b = map.getBounds();
        const c = map.getCenter();
        if (b && c) {
          const ne = b.getNorthEast();
          const sw = b.getSouthWest();
          postToHost({
            type: 'viewport',
            viewport: {
              north: ne.lat(),
              south: sw.lat(),
              east: ne.lng(),
              west: sw.lng(),
              zoom: map.getZoom(),
              center: { lat: c.lat(), lng: c.lng() }
            }
          });
        }
      });
      postToHost({ type: 'ready' });
      if (pendingState) {
        window.updateMapState(pendingState);
        pendingState = null;
      }
    }

    window.updateMapState = function(state) {
      if (!map || !window.google) {
        pendingState = state;
        return;
      }
      if (state.userLocation) {
        const pos = { lat: state.userLocation.lat, lng: state.userLocation.lng };
        if (!userMarker) {
          userMarker = new google.maps.Marker({
            position: pos,
            map: map,
            zIndex: 1000,
            icon: {
              url: makeUserSvg(),
              scaledSize: new google.maps.Size(44, 44),
              anchor: new google.maps.Point(22, 22)
            }
          });
          userCircle = new google.maps.Circle({
            map: map,
            center: pos,
            radius: 25,
            fillColor: '${UTHUTHO_TEAL}',
            fillOpacity: 0.14,
            strokeColor: '${UTHUTHO_TEAL}',
            strokeOpacity: 0.35,
            strokeWeight: 1,
            clickable: false
          });
        } else {
          if (userAnimationFrame !== null) cancelAnimationFrame(userAnimationFrame);
          const previous = userMarker.getPosition();
          const from = { lat: previous.lat(), lng: previous.lng() };
          const startedAt = Date.now();
          const animate = function() {
            const progress = Math.min(1, (Date.now() - startedAt) / 650);
            const eased = 1 - Math.pow(1 - progress, 3);
            const next = {
              lat: from.lat + (pos.lat - from.lat) * eased,
              lng: from.lng + (pos.lng - from.lng) * eased
            };
            userMarker.setPosition(next);
            userCircle.setCenter(next);
            if (progress < 1) userAnimationFrame = requestAnimationFrame(animate);
            else userAnimationFrame = null;
          };
          userAnimationFrame = requestAnimationFrame(animate);
          if (state.followUser) map.panTo(pos);
        }
        if (!hasCentered) {
          hasCentered = true;
          map.panTo(pos);
          map.setZoom(state.followUser ? 17 : 15);
        } else if (state.followUser) {
          map.panTo(pos);
          if (map.getZoom() !== 17) map.setZoom(17);
        }
      }

      if (state.focusLocation) {
        const pos = { lat: state.focusLocation.latitude, lng: state.focusLocation.longitude };
        if (!focusMarker) {
          focusMarker = new google.maps.Marker({
            position: pos,
            map: map,
            title: state.focusLocation.label || 'Selected location',
            zIndex: 1100,
            icon: {
              path: google.maps.SymbolPath.CIRCLE,
              scale: 9,
              fillColor: '${HIGHWAY_ORANGE}',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 3
            }
          });
        } else {
          focusMarker.setPosition(pos);
          focusMarker.setTitle(state.focusLocation.label || 'Selected location');
        }
        const focusKey = state.focusLocation.latitude + ':' + state.focusLocation.longitude;
        if (lastFocusKey !== focusKey) {
          lastFocusKey = focusKey;
          hasCentered = true;
          map.panTo(pos);
          map.setZoom(15);
        }
      } else if (focusMarker) {
        focusMarker.setMap(null);
        focusMarker = null;
      }

      const activeIds = new Set();
      (state.stops || []).forEach((stop, index) => {
        activeIds.add(stop.id);
        const isSelected = stop.id === state.selectedStopId;
        const isInside = !!stop.isWithinPerimeter;
        const color = isInside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
        const size = isSelected ? 42 : 32;
        const showCircle = isSelected || isInside || (state.showAllPerimeters && index < 25);

        if (stopOverlays[stop.id]) {
          stopOverlays[stop.id].marker.setPosition({ lat: stop.latitude, lng: stop.longitude });
          stopOverlays[stop.id].marker.setIcon({
            url: makeStopSvg(isSelected, isInside, stop.waitingCount, stop.journeyStatus),
            scaledSize: new google.maps.Size(size, size + 8),
            anchor: new google.maps.Point(size / 2, size / 2 + 4)
          });
          stopOverlays[stop.id].circle.setCenter({ lat: stop.latitude, lng: stop.longitude });
          stopOverlays[stop.id].circle.setVisible(showCircle);
          stopOverlays[stop.id].circle.setOptions({
            fillColor: color,
            fillOpacity: isSelected ? 0.16 : isInside ? 0.12 : 0.05,
            strokeColor: color,
            strokeOpacity: isSelected ? 0.9 : isInside ? 0.75 : 0.35,
            strokeWeight: isSelected ? 2.5 : isInside ? 2 : 1.25
          });
        } else {
          const marker = new google.maps.Marker({
            position: { lat: stop.latitude, lng: stop.longitude },
            map: map,
            zIndex: isSelected ? 900 : isInside ? 700 : 500,
            icon: {
              url: makeStopSvg(isSelected, isInside, stop.waitingCount, stop.journeyStatus),
              scaledSize: new google.maps.Size(size, size + 8),
              anchor: new google.maps.Point(size / 2, size / 2 + 4)
            }
          });
          marker.addListener('click', function() {
            postToHost({ type: 'selectStop', stopId: stop.id });
          });
          const circle = new google.maps.Circle({
            map: map,
            center: { lat: stop.latitude, lng: stop.longitude },
            radius: ${STOP_PERIMETER_METERS},
            visible: showCircle,
            fillColor: color,
            fillOpacity: isSelected ? 0.16 : isInside ? 0.12 : 0.05,
            strokeColor: color,
            strokeOpacity: isSelected ? 0.9 : isInside ? 0.75 : 0.35,
            strokeWeight: isSelected ? 2.5 : isInside ? 2 : 1.25,
            clickable: false
          });
          stopOverlays[stop.id] = { marker, circle };
        }
      });

      Object.keys(stopOverlays).forEach((id) => {
        if (!activeIds.has(id)) {
          stopOverlays[id].marker.setMap(null);
          stopOverlays[id].circle.setMap(null);
          delete stopOverlays[id];
        }
      });

      const activeHubIds = new Set((state.hubs || []).map((hub) => hub.id));
      (state.hubs || []).forEach((hub) => {
        const pos = { lat: hub.latitude, lng: hub.longitude };
        if (!hubMarkers[hub.id]) {
          hubMarkers[hub.id] = new google.maps.Marker({
            position: pos,
            map: map,
            title: hub.name + ' hub',
            zIndex: 600,
            icon: {
              path: google.maps.SymbolPath.CIRCLE,
              scale: 8,
              fillColor: '#7c3aed',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 2
            }
          });
          hubMarkers[hub.id].addListener('click', function() {
            postToHost({ type: 'selectHub', hubId: hub.id });
          });
        } else {
          hubMarkers[hub.id].setPosition(pos);
          hubMarkers[hub.id].setMap(map);
        }
      });
      Object.keys(hubMarkers).forEach((id) => {
        if (!activeHubIds.has(id)) {
          hubMarkers[id].setMap(null);
          delete hubMarkers[id];
        }
      });

      updateJourneyRoute(state);

      const selectedStop = (state.stops || []).find((s) => s.id === state.selectedStopId);
      if (state.userLocation && selectedStop) {
        const path = [
          { lat: state.userLocation.lat, lng: state.userLocation.lng },
          { lat: selectedStop.latitude, lng: selectedStop.longitude }
        ];
        const lineColor = selectedStop.isWithinPerimeter ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
        if (!walkingLine) {
          walkingLine = new google.maps.Polyline({
            map: map,
            path: path,
            strokeColor: lineColor,
            strokeOpacity: 0.85,
            strokeWeight: 3.5
          });
        } else {
          walkingLine.setPath(path);
          walkingLine.setOptions({ strokeColor: lineColor });
          walkingLine.setMap(map);
        }
      } else if (walkingLine) {
        walkingLine.setMap(null);
      }
    };

    window.recenterMap = function(lat, lng) {
      if (map) {
        map.panTo({ lat, lng });
        map.setZoom(16);
      }
    };

    window.focusStop = function(lat, lng) {
      if (map) {
        map.panTo({ lat, lng });
        map.setZoom(15);
      }
    };

    window.onload = initMap;
  </script>
</body>
</html>
`;
}

const WazeLeafletMap: React.FC<WazeHomeMapProps> = ({
  userLocation,
  stops,
  hubs = [],
  focusLocation,
  journeyPath = [],
  journeyTransportType,
  followUser = false,
  selectedStopId,
  onSelectStop,
  onSelectHub,
  onViewportChange,
  recenterNonce,
  focusStopNonce,
  showAllPerimeters,
}) => {
  const { colors, isDark } = useTheme();
  const webViewRef = useRef<any>(null);
  const iframeRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [useMobileLeafletFallback, setUseMobileLeafletFallback] = useState(false);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const onSelectHubRef = useRef(onSelectHub);
  onSelectHubRef.current = onSelectHub;

  const apiKey = getHomeMapApiKey();
  const html = useMemo(() => {
    if (Platform.OS !== 'web' && apiKey && !useMobileLeafletFallback) {
      return buildMobileGoogleHtml(apiKey, isDark);
    }
    return buildLeafletHtml(isDark);
  }, [apiKey, isDark, useMobileLeafletFallback]);

  useEffect(() => {
    setReady(false);
  }, [html]);

  useEffect(() => {
    if (Platform.OS === 'web' || !apiKey || useMobileLeafletFallback || ready) return;
    const timeout = setTimeout(() => {
      console.warn('Google Maps did not become ready in the mobile map; switching to the fallback map.');
      setUseMobileLeafletFallback(true);
    }, 12000);
    return () => clearTimeout(timeout);
  }, [apiKey, ready, useMobileLeafletFallback]);

  // Listen to iframe postMessage when used as web fallback
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handler = (event: MessageEvent) => {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'ready') {
          setReady(true);
        } else if (data?.type === 'selectStop' && data.stopId) {
          onSelectStop(data.stopId);
        } else if (data?.type === 'selectHub' && data.hubId) {
          onSelectHubRef.current?.(data.hubId);
        } else if (data?.type === 'viewport' && data.viewport) {
          onViewportChangeRef.current?.(data.viewport);
        }
      } catch {
        // Ignore unrelated window messages
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onSelectStop]);

  // Push updated stops / user location / selection into the map without reloading HTML
  useEffect(() => {
    if (!ready) return;
    const payload = JSON.stringify({
      userLocation,
      stops,
      hubs,
      focusLocation,
      journeyPath,
      journeyTransportType,
      followUser,
      selectedStopId,
      showAllPerimeters,
    });
    const script = `window.updateMapState && window.updateMapState(${payload}); true;`;

    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.updateMapState?.({
        userLocation,
        stops,
        hubs,
        focusLocation,
        journeyPath,
        journeyTransportType,
        followUser,
        selectedStopId,
        showAllPerimeters,
      });
    } else {
      webViewRef.current?.injectJavaScript(script);
    }
  }, [ready, userLocation, stops, hubs, focusLocation, journeyPath, journeyTransportType, followUser, selectedStopId, showAllPerimeters]);

  useEffect(() => {
    if (!ready || recenterNonce === 0 || !userLocation) return;
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.recenterMap?.(userLocation.lat, userLocation.lng);
    } else {
      webViewRef.current?.injectJavaScript(
        `window.recenterMap && window.recenterMap(${userLocation.lat}, ${userLocation.lng}); true;`
      );
    }
  }, [recenterNonce]);

  useEffect(() => {
    if (!ready || focusStopNonce === 0 || !selectedStopId) return;
    const stop = stops.find((s) => s.id === selectedStopId);
    if (!stop) return;
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.focusStop?.(stop.latitude, stop.longitude);
    } else {
      webViewRef.current?.injectJavaScript(
        `window.focusStop && window.focusStop(${stop.latitude}, ${stop.longitude}); true;`
      );
    }
  }, [focusStopNonce]);

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <iframe
          ref={iframeRef}
          srcDoc={html}
          style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
          title="Uthutho Live Map"
          onLoad={() => setReady(true)}
        />
      </View>
    );
  }

  if (!WebView) {
    return (
      <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
        <Text style={[styles.loadingText, { color: colors.text }]}>
          Map view is unavailable on this device.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <WebView
        key={useMobileLeafletFallback ? 'leaflet-fallback' : 'google-map'}
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html }}
        style={styles.webView}
        javaScriptEnabled
        domStorageEnabled
        onError={() => {
          if (Platform.OS !== 'web' && apiKey && !useMobileLeafletFallback) {
            setUseMobileLeafletFallback(true);
          }
        }}
        onHttpError={(event: any) => {
          if (
            Platform.OS !== 'web' &&
            apiKey &&
            !useMobileLeafletFallback &&
            event.nativeEvent.statusCode >= 400
          ) {
            setUseMobileLeafletFallback(true);
          }
        }}
        onMessage={(event: any) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data?.type === 'ready') {
              setReady(true);
            } else if (data?.type === 'selectStop' && data.stopId) {
              onSelectStop(data.stopId);
            } else if (data?.type === 'selectHub' && data.hubId) {
              onSelectHubRef.current?.(data.hubId);
            } else if (data?.type === 'viewport' && data.viewport) {
              onViewportChangeRef.current?.(data.viewport);
            }
          } catch {
            // ignore
          }
        }}
      />
      {!ready && (
        <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={UTHUTHO_TEAL} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading live map...
          </Text>
        </View>
      )}
    </View>
  );
};

export const WazeHomeMap: React.FC<WazeHomeMapProps> = (props) => {
  if (Platform.OS === 'web') {
    return <WebGoogleHomeMap {...props} />;
  }
  return <WazeLeafletMap {...props} />;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  mapCanvas: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
  },
  authNoticeBadge: {
    position: 'absolute',
    bottom: 6,
    left: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  authNoticeText: {
    color: '#cbd5e1',
    fontSize: 10,
    fontWeight: '600',
  },
});

export default WazeHomeMap;
