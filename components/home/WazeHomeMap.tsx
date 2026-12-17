import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { MAP_SKIN_OPTIONS, useMapSkin } from '@/context/MapSkinContext';
import { getHomeMapApiKey, STOP_PERIMETER_METERS } from '@/utils/mapConfig';
import type { OsmAmenityPin, RoadIncidentPin } from '@/services/osmMapDataService';
import { getRoadRouteGeometry } from '@/services/roadRouteService';
import {
  MapView,
  Marker,
  Circle,
  Polyline,
  PROVIDER_GOOGLE,
} from './MapComponents';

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
  userLocation: { lat: number; lng: number; heading?: number | null } | null;
  userAvatarUrl?: string | null;
  stops: HomeMapStop[];
  hubs?: HomeMapHub[];
  amenities?: OsmAmenityPin[];
  incidents?: RoadIncidentPin[];
  focusLocation?: { latitude: number; longitude: number; label?: string } | null;
  journeyPath?: Array<{ latitude: number; longitude: number }>;
  journeyTransportType?: string | null;
  followUser?: boolean;
  navigationMode?: boolean;
  selectedStopId: string | null;
  selectedAmenityId?: string | null;
  selectedIncidentId?: string | null;
  onSelectStop: (stopId: string) => void;
  onSelectHub?: (hubId: string) => void;
  onSelectAmenity?: (amenityId: string) => void;
  onSelectIncident?: (incidentId: string) => void;
  onViewportChange?: (viewport: MapViewport) => void;
  recenterNonce: number;
  focusStopNonce: number;
  showAllPerimeters: boolean;
  showTraffic?: boolean;
}

const UTHUTHO_TEAL = '#1ea2b1';
const UTHUTHO_TEAL_DARK = '#157985';
const READY_GREEN = '#10b981';
const RAIL_PINK = '#d74da7';
const HIGHWAY_ORANGE = '#f18f01';

function getStopMarkerSize(zoom: number, selected: boolean): number {
  const normalSize = Math.max(12, Math.min(34, 12 + (zoom - 8) * 3));
  return Math.round(Math.min(selected ? 44 : 34, normalSize + (selected ? 8 : 0)));
}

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

function getMapStyles(mapSkin: string, isDark: boolean) {
  const skin = MAP_SKIN_OPTIONS.find((option) => option.id === mapSkin);
  if (!skin) return isDark ? WAZE_DARK_MAP_STYLE : WAZE_LIGHT_MAP_STYLE;
  const palette = isDark ? skin.dark : skin.light;
  return [
    { elementType: 'geometry', stylers: [{ color: palette.land }] },
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: palette.label }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: palette.labelStroke }] },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    { featureType: 'poi.park', stylers: [{ visibility: 'on' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: palette.park }] },
    { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: palette.road }] },
    { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: palette.roadStroke }] },
    {
      featureType: 'road.arterial',
      elementType: 'geometry.fill',
      stylers: [{ color: palette.arterial }],
    },
    {
      featureType: 'road.highway',
      elementType: 'geometry.fill',
      stylers: [{ color: palette.highway }],
    },
    {
      featureType: 'road.highway',
      elementType: 'geometry.stroke',
      stylers: [{ color: palette.highway }, { lightness: isDark ? -25 : 10 }],
    },
    { featureType: 'transit.line', elementType: 'geometry', stylers: [{ color: palette.transit }] },
    {
      featureType: 'transit.line',
      elementType: 'geometry.fill',
      stylers: [{ color: palette.transit }, { visibility: 'on' }],
    },
    {
      featureType: 'transit.line',
      elementType: 'geometry.stroke',
      stylers: [{ color: palette.transit }, { visibility: 'on' }],
    },
    { featureType: 'transit.station', stylers: [{ visibility: 'simplified' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: palette.water }] },
    { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: palette.waterLabel }] },
  ];
}

function createUserPinSvg(isDark: boolean): string {
  const ring = isDark ? '#ffffff' : '#172124';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="22" fill="${UTHUTHO_TEAL}" fill-opacity="0.22" />
      <circle cx="24" cy="24" r="14" fill="${UTHUTHO_TEAL}" stroke="${ring}" stroke-width="3.5" />
      <path d="M24 14 L30 28 L24 24.5 L18 28 Z" fill="#ffffff" />
      <circle cx="24" cy="23.5" r="3" fill="${HIGHWAY_ORANGE}" stroke="#ffffff" stroke-width="1" />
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
  size?: number;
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
  const size = options.size ?? (selected ? 44 : 34);
  const radius = size * 0.36;
  const badge =
    waitingCount > 0 && size >= 24
      ? `<circle cx="${size - 7}" cy="7" r="7" fill="#ef4444" stroke="#ffffff" stroke-width="1.5"/>
         <text x="${size - 7}" y="10" text-anchor="middle" font-family="Arial,sans-serif" font-size="8" font-weight="bold" fill="#ffffff">${waitingCount > 9 ? '9+' : waitingCount}</text>`
      : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size + 8}" viewBox="0 0 ${size} ${size + 8}">
      ${selected ? `<circle cx="${size / 2}" cy="${size / 2}" r="${radius + 5}" fill="${fill}" fill-opacity="0.28" />` : ''}
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${selected ? 3 : 2.2}" />
      <polygon points="${size / 2 - 5},${size / 2 + radius - 3} ${size / 2 + 5},${size / 2 + radius - 3} ${size / 2},${size / 2 + radius + 5}" fill="${fill}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${Math.max(2.5, size * 0.12)}" fill="#ffffff" />
      ${badge}
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function createHubPinSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48"><path d="M20 2C10 2 3 9 3 19c0 12 17 27 17 27s17-15 17-27C37 9 30 2 20 2z" fill="#7c3aed" stroke="#fff" stroke-width="3"/><circle cx="20" cy="19" r="7" fill="#fff"/><path d="M16 19h8M20 15v8" stroke="#7c3aed" stroke-width="2" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function createAmenityPinSvg(kind: 'restroom' | 'wifi', selected: boolean): string {
  const bg = kind === 'wifi' ? '#06b6d4' : '#6366f1';
  const size = selected ? 36 : 28;
  const glyph =
    kind === 'wifi'
      ? `<path d="M8.5 14.5a8 8 0 0 1 11 0M11 17.2a4.5 4.5 0 0 1 6 0M14 20h.01" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" />`
      : `<text x="14" y="17.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="10.5" font-weight="800" fill="#ffffff">WC</text>`;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28">
      <circle cx="14" cy="14" r="12" fill="${bg}" stroke="#ffffff" stroke-width="${selected ? 2.8 : 2}" />
      ${glyph}
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function createIncidentPinSvg(kind: RoadIncidentPin['kind'], selected: boolean): string {
  const fill = kind === 'accident' ? '#ef4444' : kind === 'closure' ? '#f97316' : '#eab308';
  const size = selected ? 40 : 32;
  const symbol =
    kind === 'closure'
      ? `<rect x="8" y="14" width="16" height="4.5" rx="2" fill="#ffffff" />`
      : `<path d="M16 10.5v7.5" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="21.5" r="1.6" fill="#ffffff"/>`;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
      <path d="M16 3 L29 26 A2 2 0 0 1 27.2 29 H4.8 A2 2 0 0 1 3 26 Z" fill="${fill}" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round" />
      ${symbol}
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const WebGoogleHomeMap: React.FC<WazeHomeMapProps> = ({
  userLocation,
  stops,
  hubs = [],
  amenities = [],
  incidents = [],
  focusLocation,
  journeyPath = [],
  journeyTransportType,
  followUser = false,
  selectedStopId,
  selectedAmenityId = null,
  selectedIncidentId = null,
  onSelectStop,
  onSelectHub,
  onSelectAmenity,
  onSelectIncident,
  onViewportChange,
  recenterNonce,
  focusStopNonce,
  showAllPerimeters,
  showTraffic = false,
}) => {
  const { colors, isDark } = useTheme();
  const { mapSkin } = useMapSkin();
  const mapStyles = useMemo(() => getMapStyles(mapSkin, isDark), [mapSkin, isDark]);
  const apiKey = getHomeMapApiKey();

  const mapContainerRef = useRef<any>(null);
  const mapInstanceRef = useRef<any>(null);
  const trafficLayerRef = useRef<any>(null);
  const userMarkerRef = useRef<any>(null);
  const userPulseCircleRef = useRef<any>(null);
  const stopOverlaysRef = useRef<Map<string, { marker: any; circle: any }>>(new Map());
  const hubMarkersRef = useRef<Map<string, any>>(new Map());
  const amenityMarkersRef = useRef<Map<string, any>>(new Map());
  const incidentMarkersRef = useRef<Map<string, any>>(new Map());
  const focusMarkerRef = useRef<any>(null);
  const focusCircleRef = useRef<any>(null);
  const walkingLineRef = useRef<any>(null);
  const walkingRouteRequestRef = useRef(0);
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
  const onSelectAmenityRef = useRef(onSelectAmenity);
  onSelectAmenityRef.current = onSelectAmenity;
  const onSelectIncidentRef = useRef(onSelectIncident);
  onSelectIncidentRef.current = onSelectIncident;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const [mapsReady, setMapsReady] = useState(false);
  const [useFallbackMap, setUseFallbackMap] = useState(false);
  const [googleAuthWarning, setGoogleAuthWarning] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState(15);
  const selectedStopForRoute = stops.find((stop) => stop.id === selectedStopId) || null;
  const walkingRouteKey =
    userLocation && selectedStopForRoute
      ? `${userLocation.lat},${userLocation.lng}:${selectedStopForRoute.latitude},${selectedStopForRoute.longitude}`
      : '';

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
      trafficLayerRef.current = null;
      userMarkerRef.current = null;
      userPulseCircleRef.current = null;
      stopOverlaysRef.current.clear();
      hubMarkersRef.current.clear();
      amenityMarkersRef.current.clear();
      incidentMarkersRef.current.clear();
      focusMarkerRef.current = null;
      focusCircleRef.current = null;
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
      styles: mapStyles,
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
        setMapZoom((previousZoom) => previousZoom === zoom ? previousZoom : zoom);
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
  }, [mapsReady, useFallbackMap, userLocation, focusLocation, mapStyles]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setOptions({
      styles: mapStyles,
      backgroundColor: colors.background,
    });
  }, [mapStyles, colors.background]);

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
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps?.TrafficLayer) return;

    try {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = new gmaps.TrafficLayer();
      }
      trafficLayerRef.current.setMap(showTraffic ? map : null);
    } catch (err) {
      console.warn('Could not toggle Google Maps traffic layer:', err);
    }
  }, [showTraffic, mapsReady, useFallbackMap]);

  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;

    try {
      const activeIds = new Set(amenities.map((a) => a.id));
      amenityMarkersRef.current.forEach((marker, id) => {
        if (!activeIds.has(id)) {
          marker.setMap(null);
          amenityMarkersRef.current.delete(id);
        }
      });

      amenities.forEach((item) => {
        const isSelected = item.id === selectedAmenityId;
        const size = isSelected ? 36 : 28;
        const icon = {
          url: createAmenityPinSvg(item.kind, isSelected),
          scaledSize: new gmaps.Size(size, size),
          anchor: new gmaps.Point(size / 2, size / 2),
        };
        const position = { lat: item.latitude, lng: item.longitude };
        const existing = amenityMarkersRef.current.get(item.id);
        if (existing) {
          existing.setPosition(position);
          existing.setIcon(icon);
          existing.setZIndex(isSelected ? 920 : 420);
          existing.setMap(map);
        } else {
          const marker = new gmaps.Marker({
            position,
            map,
            title: `${item.kind === 'wifi' ? 'WiFi' : 'Restroom'}: ${item.name}`,
            zIndex: isSelected ? 920 : 420,
            icon,
          });
          marker.addListener('click', () => {
            onSelectAmenityRef.current?.(item.id);
          });
          amenityMarkersRef.current.set(item.id, marker);
        }
      });
    } catch (err) {
      console.warn('Error updating OSM amenity markers:', err);
    }
  }, [amenities, selectedAmenityId, mapsReady, useFallbackMap]);

  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;

    try {
      const activeIds = new Set(incidents.map((inc) => inc.id));
      incidentMarkersRef.current.forEach((marker, id) => {
        if (!activeIds.has(id)) {
          marker.setMap(null);
          incidentMarkersRef.current.delete(id);
        }
      });

      incidents.forEach((incident) => {
        const isSelected = incident.id === selectedIncidentId;
        const size = isSelected ? 40 : 32;
        const icon = {
          url: createIncidentPinSvg(incident.kind, isSelected),
          scaledSize: new gmaps.Size(size, size),
          anchor: new gmaps.Point(size / 2, size - 4),
        };
        const position = { lat: incident.latitude, lng: incident.longitude };
        const existing = incidentMarkersRef.current.get(incident.id);
        if (existing) {
          existing.setPosition(position);
          existing.setIcon(icon);
          existing.setZIndex(isSelected ? 940 : 650);
          existing.setMap(map);
        } else {
          const marker = new gmaps.Marker({
            position,
            map,
            title: incident.title,
            zIndex: isSelected ? 940 : 650,
            icon,
          });
          marker.addListener('click', () => {
            onSelectIncidentRef.current?.(incident.id);
          });
          incidentMarkersRef.current.set(incident.id, marker);
        }
      });
    } catch (err) {
      console.warn('Error updating road incident markers:', err);
    }
  }, [incidents, selectedIncidentId, mapsReady, useFallbackMap]);

  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;

    if (!focusLocation) {
      if (focusMarkerRef.current) {
        focusMarkerRef.current.setMap(null);
        focusMarkerRef.current = null;
      }
      if (focusCircleRef.current) {
        focusCircleRef.current.setMap(null);
        focusCircleRef.current = null;
      }
      lastFocusKeyRef.current = null;
      return;
    }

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

    if (!focusCircleRef.current) {
      focusCircleRef.current = new gmaps.Circle({
        map,
        center: position,
        radius: 1200,
        fillColor: HIGHWAY_ORANGE,
        fillOpacity: 0.06,
        strokeColor: HIGHWAY_ORANGE,
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        clickable: false,
        zIndex: 5,
      });
    } else {
      focusCircleRef.current.setCenter(position);
      focusCircleRef.current.setMap(map);
    }

    const focusKey = `${focusLocation.latitude}:${focusLocation.longitude}`;
    if (lastFocusKeyRef.current !== focusKey) {
      lastFocusKeyRef.current = focusKey;
      map.panTo(position);
      map.setZoom(15);
      hasCenteredInitiallyRef.current = true;
    }
  }, [focusLocation, mapsReady, useFallbackMap]);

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

  useEffect(() => {
    if (useFallbackMap || !mapsReady) return;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;
    if (!map || !gmaps) return;

    try {
      const activeIds = new Set(stops.map((s) => s.id));

      stopOverlaysRef.current.forEach((overlay, id) => {
        if (!activeIds.has(id)) {
          overlay.marker.setMap(null);
          overlay.circle.setMap(null);
          stopOverlaysRef.current.delete(id);
        }
      });

      stops.forEach((stop, index) => {
        const isSelected = stop.id === selectedStopId;
        const pinSize = getStopMarkerSize(mapZoom, isSelected);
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
          size: pinSize,
        });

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

    } catch (err) {
      console.warn('Google Maps overlay error, switching to fallback map:', err);
      setUseFallbackMap(true);
    }
  }, [stops, selectedStopId, userLocation, showAllPerimeters, isDark, mapZoom, mapsReady, useFallbackMap]);

  useEffect(() => {
    const requestId = ++walkingRouteRequestRef.current;
    const map = mapInstanceRef.current;
    const gmaps = (window as any).google?.maps;

    if (walkingLineRef.current) {
      walkingLineRef.current.setMap(null);
      walkingLineRef.current = null;
    }
    if (
      useFallbackMap ||
      !mapsReady ||
      !map ||
      !gmaps ||
      !userLocation ||
      !selectedStopForRoute
    ) {
      return;
    }

    getRoadRouteGeometry(
      { latitude: userLocation.lat, longitude: userLocation.lng },
      {
        latitude: selectedStopForRoute.latitude,
        longitude: selectedStopForRoute.longitude,
      },
      'WALKING'
    )
      .then((route) => {
        if (requestId !== walkingRouteRequestRef.current || !route || route.points.length < 2) {
          return;
        }
        walkingLineRef.current = new gmaps.Polyline({
          map,
          path: route.points.map((point) => ({
            lat: point.latitude,
            lng: point.longitude,
          })),
          strokeColor: selectedStopForRoute.isWithinPerimeter ? READY_GREEN : UTHUTHO_TEAL,
          strokeOpacity: 0.75,
          strokeWeight: 3.5,
          zIndex: 80,
        });
      })
      .catch((error: unknown) => {
        if (requestId === walkingRouteRequestRef.current) {
          console.warn('Could not load a road route to the selected stop:', error);
        }
      });

    return () => {
      if (requestId === walkingRouteRequestRef.current) {
        walkingRouteRequestRef.current += 1;
      }
    };
  }, [
    mapsReady,
    selectedStopForRoute?.isWithinPerimeter,
    useFallbackMap,
    walkingRouteKey,
  ]);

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
        .catch(() => { });
    };

    if (isTrain) {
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
          amenities={amenities}
          incidents={incidents}
          focusLocation={focusLocation}
          journeyPath={journeyPath}
          journeyTransportType={journeyTransportType}
          followUser={followUser}
          selectedStopId={selectedStopId}
          selectedAmenityId={selectedAmenityId}
          selectedIncidentId={selectedIncidentId}
          onSelectStop={onSelectStop}
          onSelectHub={onSelectHub}
          onSelectAmenity={onSelectAmenity}
          onSelectIncident={onSelectIncident}
          onViewportChange={onViewportChange}
          recenterNonce={recenterNonce}
          focusStopNonce={focusStopNonce}
          showAllPerimeters={showAllPerimeters}
          showTraffic={showTraffic}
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

function buildLeafletHtml(isDark: boolean, darkBackground: string, lightBackground: string): string {
  const tileUrl = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  const bg = isDark ? darkBackground : lightBackground;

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
      position: relative;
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
    .waze-user-dot {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 7px;
      height: 7px;
      border: 1px solid #ffffff;
      border-radius: 50%;
      background: ${HIGHWAY_ORANGE};
      z-index: 1;
      transform: translate(-50%, -50%);
    }
    .stop-pin {
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.35);
      position: relative;
      transform: scale(var(--stop-pin-scale, 1));
      transform-origin: center;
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
    let walkingRouteKey = '';
    let walkingRouteRequest = 0;
    let journeyLine = null;
    let stopLayers = {};
    let hubLayers = {};
    let amenityLayers = {};
    let incidentLayers = {};
    let focusMarker = null;
    let focusCircle = null;
    let hasInitialCenter = false;
    let lastFocusKey = null;
    let journeyRouteKey = '';
    let journeyRouteRequest = 0;
    let lastJourneyFitKey = '';
    let userAnimationFrame = null;

    function updateStopPinScale() {
      const scale = Math.max(0.45, Math.min(1.25, 0.45 + (map.getZoom() - 8) * 0.1));
      document.documentElement.style.setProperty('--stop-pin-scale', String(scale));
    }

    map.on('zoomend', updateStopPinScale);
    updateStopPinScale();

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
            html: '<div class="waze-user-puck"><div class="waze-user-arrow"></div><div class="waze-user-dot"></div></div>',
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
        if (!focusCircle) {
          focusCircle = L.circle(ll, {
            radius: 1200,
            color: '${HIGHWAY_ORANGE}',
            weight: 1.5,
            opacity: 0.45,
            fillColor: '${HIGHWAY_ORANGE}',
            fillOpacity: 0.06,
            interactive: false
          }).addTo(map);
        } else {
          focusCircle.setLatLng(ll);
        }
        const focusKey = state.focusLocation.latitude + ':' + state.focusLocation.longitude;
        if (lastFocusKey !== focusKey) {
          lastFocusKey = focusKey;
          hasInitialCenter = true;
          map.flyTo(ll, 15, { duration: 0.6 });
        }
      } else {
        if (focusMarker) {
          map.removeLayer(focusMarker);
          focusMarker = null;
        }
        if (focusCircle) {
          map.removeLayer(focusCircle);
          focusCircle = null;
        }
        lastFocusKey = null;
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

      const activeAmenityIds = new Set((state.amenities || []).map((a) => a.id));
      (state.amenities || []).forEach((item) => {
        const ll = [item.latitude, item.longitude];
        const isSelected = item.id === state.selectedAmenityId;
        const size = isSelected ? 32 : 26;
        const bg = item.kind === 'wifi' ? '#06b6d4' : '#6366f1';
        const inner = item.kind === 'wifi'
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>'
          : '<span style="color:#fff;font:800 10px sans-serif">WC</span>';
        const icon = L.divIcon({
          className: '',
          html: '<div style="width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:' + bg + ';border:' + (isSelected ? '3px' : '2px') + ' solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center">' + inner + '</div>',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2]
        });
        if (!amenityLayers[item.id]) {
          amenityLayers[item.id] = L.marker(ll, { icon, zIndexOffset: isSelected ? 920 : 420 })
            .bindTooltip(item.name)
            .addTo(map);
          amenityLayers[item.id].on('click', function() {
            postToHost({ type: 'selectAmenity', amenityId: item.id });
          });
        } else {
          amenityLayers[item.id].setLatLng(ll);
          amenityLayers[item.id].setIcon(icon);
          amenityLayers[item.id].setZIndexOffset(isSelected ? 920 : 420);
        }
      });
      Object.keys(amenityLayers).forEach((id) => {
        if (!activeAmenityIds.has(id)) {
          map.removeLayer(amenityLayers[id]);
          delete amenityLayers[id];
        }
      });

      const activeIncidentIds = new Set((state.incidents || []).map((inc) => inc.id));
      (state.incidents || []).forEach((inc) => {
        const ll = [inc.latitude, inc.longitude];
        const isSelected = inc.id === state.selectedIncidentId;
        const size = isSelected ? 34 : 28;
        const fill = inc.kind === 'accident' ? '#ef4444' : inc.kind === 'closure' ? '#f97316' : '#eab308';
        const glyph = inc.kind === 'closure'
          ? '<rect x="8" y="14" width="16" height="4.5" rx="2" fill="#fff"/>'
          : '<path d="M16 10.5v7.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="21.5" r="1.6" fill="#fff"/>';
        const icon = L.divIcon({
          className: '',
          html: '<svg width="' + size + '" height="' + size + '" viewBox="0 0 32 32"><path d="M16 3 L29 26 A2 2 0 0 1 27.2 29 H4.8 A2 2 0 0 1 3 26 Z" fill="' + fill + '" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>' + glyph + '</svg>',
          iconSize: [size, size],
          iconAnchor: [size / 2, size - 4]
        });
        if (!incidentLayers[inc.id]) {
          incidentLayers[inc.id] = L.marker(ll, { icon, zIndexOffset: isSelected ? 940 : 650 })
            .bindTooltip(inc.title)
            .addTo(map);
          incidentLayers[inc.id].on('click', function() {
            postToHost({ type: 'selectIncident', incidentId: inc.id });
          });
        } else {
          incidentLayers[inc.id].setLatLng(ll);
          incidentLayers[inc.id].setIcon(icon);
          incidentLayers[inc.id].setZIndexOffset(isSelected ? 940 : 650);
        }
      });
      Object.keys(incidentLayers).forEach((id) => {
        if (!activeIncidentIds.has(id)) {
          map.removeLayer(incidentLayers[id]);
          delete incidentLayers[id];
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
      const selectedRouteKey = state.userLocation && selectedStop
        ? [state.userLocation.lat, state.userLocation.lng, selectedStop.latitude, selectedStop.longitude]
          .map(function(value) { return Number(value).toFixed(3); }).join(':')
        : '';
      if (selectedRouteKey !== walkingRouteKey) {
        walkingRouteKey = selectedRouteKey;
        const requestId = ++walkingRouteRequest;
        if (walkingLine) {
          map.removeLayer(walkingLine);
          walkingLine = null;
        }
        if (selectedRouteKey && state.userLocation && selectedStop) {
          const coordinateString = state.userLocation.lng + ',' + state.userLocation.lat + ';' +
            selectedStop.longitude + ',' + selectedStop.latitude;
          fetch('https://router.project-osrm.org/route/v1/driving/' + coordinateString + '?overview=full&geometries=geojson&steps=false')
            .then(function(response) {
              return response.ok ? response.json() : Promise.reject(new Error('Road router unavailable'));
            })
            .then(function(result) {
              const coordinates = result.routes && result.routes[0] && result.routes[0].geometry && result.routes[0].geometry.coordinates;
              if (requestId !== walkingRouteRequest || !coordinates || coordinates.length < 2) return;
              const points = coordinates.map(function(point) { return [point[1], point[0]]; });
              const lineColor = selectedStop.isWithinPerimeter ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
              walkingLine = L.polyline(points, {
                color: lineColor,
                weight: 3.5,
                opacity: 0.85,
                dashArray: '8, 8'
              }).addTo(map);
            })
            .catch(function(error) {
              if (requestId === walkingRouteRequest) console.warn('Could not route to selected stop:', error);
            });
        }
      } else if (walkingLine && selectedStop) {
        walkingLine.setStyle({
          color: selectedStop.isWithinPerimeter ? '${READY_GREEN}' : '${UTHUTHO_TEAL}'
        });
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

function buildMobileGoogleHtml(
  apiKey: string,
  isDark: boolean,
  mapStyles: ReturnType<typeof getMapStyles>,
  background: string
): string {
  const stylesJson = JSON.stringify(mapStyles);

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
      background: ${background};
    }
  </style>
  <script src="https://maps.googleapis.com/maps/api/js?key=${apiKey}"></script>
</head>
<body>
  <div id="map"></div>
  <script>
    let map = null;
    let trafficLayer = null;
    let userMarker = null;
    let userCircle = null;
    let walkingLine = null;
    let walkingRouteKey = '';
    let walkingRouteRequest = 0;
    let journeyLine = null;
    let stopOverlays = {};
    let hubMarkers = {};
    let amenityMarkers = {};
    let incidentMarkers = {};
    let focusMarker = null;
    let focusCircle = null;
    let hasCentered = false;
    let lastFocusKey = null;
    let pendingState = null;
    let lastMapState = null;
    let lastMarkerZoom = 14;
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

    function makeStopSvg(selected, inside, waitingCount, journeyStatus, sizeOverride) {
      const fill = journeyStatus === 'current' ? '${HIGHWAY_ORANGE}'
        : journeyStatus === 'passed' ? '#64748b'
        : journeyStatus === 'upcoming' ? '${UTHUTHO_TEAL}'
        : inside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
      const size = sizeOverride || (selected ? 42 : 32);
      const r = size * 0.36;
      const badge = waitingCount > 0 && size >= 24
        ? '<circle cx="' + (size - 7) + '" cy="7" r="7" fill="#ef4444" stroke="#fff" stroke-width="1.5"/>' +
          '<text x="' + (size - 7) + '" y="10" text-anchor="middle" font-size="8" font-weight="bold" fill="#fff">' +
          (waitingCount > 9 ? '9+' : waitingCount) + '</text>'
        : '';
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + (size + 8) + '" viewBox="0 0 ' + size + ' ' + (size + 8) + '">' +
        (selected ? '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + (r + 5) + '" fill="' + fill + '" fill-opacity="0.25"/>' : '') +
        '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" fill="' + fill + '" stroke="#ffffff" stroke-width="' + (selected ? 3 : 2) + '"/>' +
        '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + Math.max(2.5, size * 0.12) + '" fill="#ffffff"/>' +
        badge + '</svg>';
      return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
    }

    function getStopMarkerSize(zoom, selected) {
      const normalSize = Math.max(12, Math.min(32, 12 + (zoom - 8) * 2.5));
      return Math.round(Math.min(selected ? 42 : 32, normalSize + (selected ? 8 : 0)));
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

    function makeAmenitySvg(kind, selected) {
      const bg = kind === 'wifi' ? '#06b6d4' : '#6366f1';
      const size = selected ? 34 : 28;
      const glyph = kind === 'wifi'
        ? '<path d="M8.5 14.5a8 8 0 0 1 11 0M11 17.2a4.5 4.5 0 0 1 6 0M14 20h.01" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/>'
        : '<text x="14" y="17.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="10.5" font-weight="800" fill="#fff">WC</text>';
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 28 28">' +
        '<circle cx="14" cy="14" r="12" fill="' + bg + '" stroke="#ffffff" stroke-width="' + (selected ? 2.8 : 2) + '"/>' +
        glyph + '</svg>';
      return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
    }

    function makeIncidentSvg(kind, selected) {
      const fill = kind === 'accident' ? '#ef4444' : kind === 'closure' ? '#f97316' : '#eab308';
      const size = selected ? 38 : 30;
      const glyph = kind === 'closure'
        ? '<rect x="8" y="14" width="16" height="4.5" rx="2" fill="#fff"/>'
        : '<path d="M16 10.5v7.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="21.5" r="1.6" fill="#fff"/>';
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 32 32">' +
        '<path d="M16 3 L29 26 A2 2 0 0 1 27.2 29 H4.8 A2 2 0 0 1 3 26 Z" fill="' + fill + '" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>' +
        glyph + '</svg>';
      return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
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
      trafficLayer = new google.maps.TrafficLayer();
      map.addListener('idle', function() {
        const b = map.getBounds();
        const c = map.getCenter();
        const zoom = map.getZoom() || 14;
        if (zoom !== lastMarkerZoom && lastMapState) {
          lastMarkerZoom = zoom;
          window.updateMapState(lastMapState);
        }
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
      lastMapState = state;
      if (trafficLayer) {
        trafficLayer.setMap(state.showTraffic ? map : null);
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
        if (!focusCircle) {
          focusCircle = new google.maps.Circle({
            map: map,
            center: pos,
            radius: 1200,
            fillColor: '${HIGHWAY_ORANGE}',
            fillOpacity: 0.06,
            strokeColor: '${HIGHWAY_ORANGE}',
            strokeOpacity: 0.45,
            strokeWeight: 1.5,
            clickable: false
          });
        } else {
          focusCircle.setCenter(pos);
          focusCircle.setMap(map);
        }
        const focusKey = state.focusLocation.latitude + ':' + state.focusLocation.longitude;
        if (lastFocusKey !== focusKey) {
          lastFocusKey = focusKey;
          hasCentered = true;
          map.panTo(pos);
          map.setZoom(15);
        }
      } else {
        if (focusMarker) {
          focusMarker.setMap(null);
          focusMarker = null;
        }
        if (focusCircle) {
          focusCircle.setMap(null);
          focusCircle = null;
        }
        lastFocusKey = null;
      }

      const activeIds = new Set();
      (state.stops || []).forEach((stop, index) => {
        activeIds.add(stop.id);
        const isSelected = stop.id === state.selectedStopId;
        const isInside = !!stop.isWithinPerimeter;
        const color = isInside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
        const size = getStopMarkerSize(map.getZoom() || 14, isSelected);
        const showCircle = isSelected || isInside || (state.showAllPerimeters && index < 25);

        if (stopOverlays[stop.id]) {
          stopOverlays[stop.id].marker.setPosition({ lat: stop.latitude, lng: stop.longitude });
          stopOverlays[stop.id].marker.setIcon({
            url: makeStopSvg(isSelected, isInside, stop.waitingCount, stop.journeyStatus, size),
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
              url: makeStopSvg(isSelected, isInside, stop.waitingCount, stop.journeyStatus, size),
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

      const activeAmenityIds = new Set((state.amenities || []).map((a) => a.id));
      (state.amenities || []).forEach((item) => {
        const isSelected = item.id === state.selectedAmenityId;
        const size = isSelected ? 34 : 28;
        const pos = { lat: item.latitude, lng: item.longitude };
        const icon = {
          url: makeAmenitySvg(item.kind, isSelected),
          scaledSize: new google.maps.Size(size, size),
          anchor: new google.maps.Point(size / 2, size / 2)
        };
        if (!amenityMarkers[item.id]) {
          amenityMarkers[item.id] = new google.maps.Marker({
            position: pos,
            map: map,
            title: item.name,
            zIndex: isSelected ? 920 : 420,
            icon: icon
          });
          amenityMarkers[item.id].addListener('click', function() {
            postToHost({ type: 'selectAmenity', amenityId: item.id });
          });
        } else {
          amenityMarkers[item.id].setPosition(pos);
          amenityMarkers[item.id].setIcon(icon);
          amenityMarkers[item.id].setMap(map);
        }
      });
      Object.keys(amenityMarkers).forEach((id) => {
        if (!activeAmenityIds.has(id)) {
          amenityMarkers[id].setMap(null);
          delete amenityMarkers[id];
        }
      });

      const activeIncidentIds = new Set((state.incidents || []).map((inc) => inc.id));
      (state.incidents || []).forEach((inc) => {
        const isSelected = inc.id === state.selectedIncidentId;
        const size = isSelected ? 38 : 30;
        const pos = { lat: inc.latitude, lng: inc.longitude };
        const icon = {
          url: makeIncidentSvg(inc.kind, isSelected),
          scaledSize: new google.maps.Size(size, size),
          anchor: new google.maps.Point(size / 2, size - 4)
        };
        if (!incidentMarkers[inc.id]) {
          incidentMarkers[inc.id] = new google.maps.Marker({
            position: pos,
            map: map,
            title: inc.title,
            zIndex: isSelected ? 940 : 650,
            icon: icon
          });
          incidentMarkers[inc.id].addListener('click', function() {
            postToHost({ type: 'selectIncident', incidentId: inc.id });
          });
        } else {
          incidentMarkers[inc.id].setPosition(pos);
          incidentMarkers[inc.id].setIcon(icon);
          incidentMarkers[inc.id].setMap(map);
        }
      });
      Object.keys(incidentMarkers).forEach((id) => {
        if (!activeIncidentIds.has(id)) {
          incidentMarkers[id].setMap(null);
          delete incidentMarkers[id];
        }
      });

      updateJourneyRoute(state);

      const selectedStop = (state.stops || []).find((s) => s.id === state.selectedStopId);
      const selectedRouteKey = state.userLocation && selectedStop
        ? [state.userLocation.lat, state.userLocation.lng, selectedStop.latitude, selectedStop.longitude]
          .map(function(value) { return Number(value).toFixed(3); }).join(':')
        : '';
      if (selectedRouteKey !== walkingRouteKey) {
        walkingRouteKey = selectedRouteKey;
        const requestId = ++walkingRouteRequest;
        if (walkingLine) {
          walkingLine.setMap(null);
          walkingLine = null;
        }
        if (selectedRouteKey && state.userLocation && selectedStop) {
          const coordinateString = state.userLocation.lng + ',' + state.userLocation.lat + ';' +
            selectedStop.longitude + ',' + selectedStop.latitude;
          fetch('https://router.project-osrm.org/route/v1/driving/' + coordinateString + '?overview=full&geometries=geojson&steps=false')
            .then(function(response) {
              return response.ok ? response.json() : Promise.reject(new Error('Road router unavailable'));
            })
            .then(function(result) {
              const coordinates = result.routes && result.routes[0] && result.routes[0].geometry && result.routes[0].geometry.coordinates;
              if (requestId !== walkingRouteRequest || !coordinates || coordinates.length < 2) return;
              const path = coordinates.map(function(point) { return { lat: point[1], lng: point[0] }; });
              const lineColor = selectedStop.isWithinPerimeter ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
              walkingLine = new google.maps.Polyline({
                map: map,
                path: path,
                strokeColor: lineColor,
                strokeOpacity: 0.85,
                strokeWeight: 3.5
              });
            })
            .catch(function(error) {
              if (requestId === walkingRouteRequest) console.warn('Could not route to selected stop:', error);
            });
        }
      } else if (walkingLine && selectedStop) {
        walkingLine.setOptions({
          strokeColor: selectedStop.isWithinPerimeter ? '${READY_GREEN}' : '${UTHUTHO_TEAL}'
        });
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
  amenities = [],
  incidents = [],
  focusLocation,
  journeyPath = [],
  journeyTransportType,
  followUser = false,
  selectedStopId,
  selectedAmenityId = null,
  selectedIncidentId = null,
  onSelectStop,
  onSelectHub,
  onSelectAmenity,
  onSelectIncident,
  onViewportChange,
  recenterNonce,
  focusStopNonce,
  showAllPerimeters,
  showTraffic = false,
}) => {
  const { colors, isDark } = useTheme();
  const { mapSkin } = useMapSkin();
  const mapStyles = useMemo(() => getMapStyles(mapSkin, isDark), [mapSkin, isDark]);
  const webViewRef = useRef<any>(null);
  const iframeRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [useMobileLeafletFallback, setUseMobileLeafletFallback] = useState(false);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const onSelectHubRef = useRef(onSelectHub);
  onSelectHubRef.current = onSelectHub;
  const onSelectAmenityRef = useRef(onSelectAmenity);
  onSelectAmenityRef.current = onSelectAmenity;
  const onSelectIncidentRef = useRef(onSelectIncident);
  onSelectIncidentRef.current = onSelectIncident;

  const apiKey = getHomeMapApiKey();
  const html = useMemo(() => {
    if (Platform.OS !== 'web' && apiKey && !useMobileLeafletFallback) {
      const skin = MAP_SKIN_OPTIONS.find((option) => option.id === mapSkin) || MAP_SKIN_OPTIONS[0];
      return buildMobileGoogleHtml(
        apiKey,
        isDark,
        mapStyles,
        isDark ? skin.dark.land : skin.light.land
      );
    }
    const skin = MAP_SKIN_OPTIONS.find((option) => option.id === mapSkin) || MAP_SKIN_OPTIONS[0];
    return buildLeafletHtml(isDark, skin.dark.land, skin.light.land);
  }, [apiKey, isDark, mapSkin, mapStyles, useMobileLeafletFallback]);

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
        } else if (data?.type === 'selectAmenity' && data.amenityId) {
          onSelectAmenityRef.current?.(data.amenityId);
        } else if (data?.type === 'selectIncident' && data.incidentId) {
          onSelectIncidentRef.current?.(data.incidentId);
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

  useEffect(() => {
    if (!ready) return;
    const statePayload = {
      userLocation,
      stops,
      hubs,
      amenities,
      incidents,
      focusLocation,
      journeyPath,
      journeyTransportType,
      followUser,
      selectedStopId,
      selectedAmenityId,
      selectedIncidentId,
      showAllPerimeters,
      showTraffic,
    };
    const payload = JSON.stringify(statePayload);
    const script = `window.updateMapState && window.updateMapState(${payload}); true;`;

    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.updateMapState?.(statePayload);
    } else {
      webViewRef.current?.injectJavaScript(script);
    }
  }, [
    ready,
    userLocation,
    stops,
    hubs,
    amenities,
    incidents,
    focusLocation,
    journeyPath,
    journeyTransportType,
    followUser,
    selectedStopId,
    selectedAmenityId,
    selectedIncidentId,
    showAllPerimeters,
    showTraffic,
  ]);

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
            } else if (data?.type === 'selectAmenity' && data.amenityId) {
              onSelectAmenityRef.current?.(data.amenityId);
            } else if (data?.type === 'selectIncident' && data.incidentId) {
              onSelectIncidentRef.current?.(data.incidentId);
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

const NativeMobileHomeMap: React.FC<WazeHomeMapProps> = ({
  userLocation,
  stops,
  hubs = [],
  amenities = [],
  incidents = [],
  focusLocation,
  journeyPath = [],
  journeyTransportType,
  followUser = false,
  navigationMode = false,
  selectedStopId,
  selectedAmenityId = null,
  selectedIncidentId = null,
  onSelectStop,
  onSelectHub,
  onSelectAmenity,
  onSelectIncident,
  onViewportChange,
  recenterNonce,
  focusStopNonce,
  showAllPerimeters,
  showTraffic = false,
}) => {
  const { colors, isDark } = useTheme();
  const { mapSkin } = useMapSkin();
  const mapStyles = useMemo(() => getMapStyles(mapSkin, isDark), [mapSkin, isDark]);
  const mapRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [mapZoom, setMapZoom] = useState(15);
  const [selectedStopRoute, setSelectedStopRoute] = useState<
    Array<{ latitude: number; longitude: number }>
  >([]);
  const lastFocusKeyRef = useRef<string | null>(null);
  const lastJourneyFitKeyRef = useRef<string | null>(null);
  const hasCenteredOnUserRef = useRef(false);
  const walkingRouteRequestRef = useRef(0);
  const selectedStop = stops.find((stop) => stop.id === selectedStopId) || null;

  useEffect(() => {
    const requestId = ++walkingRouteRequestRef.current;
    if (!userLocation || !selectedStop) {
      setSelectedStopRoute([]);
      return;
    }

    getRoadRouteGeometry(
      { latitude: userLocation.lat, longitude: userLocation.lng },
      { latitude: selectedStop.latitude, longitude: selectedStop.longitude },
      'WALKING'
    )
      .then((route) => {
        if (requestId === walkingRouteRequestRef.current) {
          setSelectedStopRoute(route?.points || []);
        }
      })
      .catch((error: unknown) => {
        if (requestId === walkingRouteRequestRef.current) {
          setSelectedStopRoute([]);
          console.warn('Could not load a road route to the selected stop:', error);
        }
      });

    return () => {
      if (requestId === walkingRouteRequestRef.current) {
        walkingRouteRequestRef.current += 1;
      }
    };
  }, [
    selectedStop?.latitude,
    selectedStop?.longitude,
    userLocation?.lat,
    userLocation?.lng,
  ]);

  const initialRegion = useMemo(() => {
    const center = userLocation
      ? { latitude: userLocation.lat, longitude: userLocation.lng }
      : focusLocation
        ? { latitude: focusLocation.latitude, longitude: focusLocation.longitude }
        : { latitude: -33.9249, longitude: 18.4241 };
    return {
      ...center,
      latitudeDelta: navigationMode ? 0.008 : 0.05,
      longitudeDelta: navigationMode ? 0.008 : 0.05,
    };
  }, [userLocation, focusLocation, navigationMode]);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const map = mapRef.current;

    if (followUser && userLocation) {
      hasCenteredOnUserRef.current = true;
      if (navigationMode && typeof map.animateCamera === 'function') {
        map.animateCamera(
          {
            center: { latitude: userLocation.lat, longitude: userLocation.lng },
            heading: Number.isFinite(userLocation.heading) ? userLocation.heading : 0,
            pitch: 48,
            zoom: 18,
          },
          { duration: 450 }
        );
        return;
      }
      map.animateToRegion(
        {
          latitude: userLocation.lat,
          longitude: userLocation.lng,
          latitudeDelta: navigationMode ? 0.006 : 0.015,
          longitudeDelta: navigationMode ? 0.006 : 0.015,
        },
        400
      );
      return;
    }

    if (focusLocation) {
      const key = `${focusLocation.latitude}:${focusLocation.longitude}`;
      if (lastFocusKeyRef.current === key) return;
      lastFocusKeyRef.current = key;
      map.animateToRegion(
        {
          latitude: focusLocation.latitude,
          longitude: focusLocation.longitude,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03,
        },
        400
      );
      return;
    }

    if (journeyPath.length > 1) {
      const key = journeyPath.map((p) => `${p.latitude},${p.longitude}`).join('|');
      if (lastJourneyFitKeyRef.current === key) return;
      lastJourneyFitKeyRef.current = key;
      map.fitToCoordinates(
        journeyPath.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        {
          edgePadding: { top: 80, right: 60, bottom: 160, left: 60 },
          animated: true,
        }
      );
      return;
    }

    if (userLocation && !hasCenteredOnUserRef.current) {
      hasCenteredOnUserRef.current = true;
      map.animateToRegion(
        {
          latitude: userLocation.lat,
          longitude: userLocation.lng,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03,
        },
        450
      );
    }
  }, [ready, userLocation, focusLocation, journeyPath, followUser, navigationMode]);

  useEffect(() => {
    if (!ready || recenterNonce === 0 || !userLocation || !mapRef.current) return;
    mapRef.current.animateToRegion(
      {
        latitude: userLocation.lat,
        longitude: userLocation.lng,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      },
      350
    );
  }, [recenterNonce, ready]);

  useEffect(() => {
    if (!ready || focusStopNonce === 0 || !selectedStopId || !mapRef.current) return;
    const stop = stops.find((s) => s.id === selectedStopId);
    if (!stop) return;
    mapRef.current.animateToRegion(
      {
        latitude: stop.latitude,
        longitude: stop.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      },
      350
    );
  }, [focusStopNonce, ready]);

  const handleRegionChangeComplete = (region: any) => {
    const zoom = Math.round(Math.log2(360 / region.longitudeDelta));
    setMapZoom((previousZoom) => previousZoom === zoom ? previousZoom : zoom);
    onViewportChange?.({
      north: region.latitude + region.latitudeDelta / 2,
      south: region.latitude - region.latitudeDelta / 2,
      east: region.longitude + region.longitudeDelta / 2,
      west: region.longitude - region.longitudeDelta / 2,
      zoom,
      center: { lat: region.latitude, lng: region.longitude },
    });
  };

  if (!MapView || !Marker) {
    return (
      <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
        <Text style={[styles.loadingText, { color: colors.text }]}>
          Map view is unavailable on this device.
        </Text>
      </View>
    );
  }

  const journeyIsTrain = (journeyTransportType || '').toLowerCase().includes('train');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <MapView
        ref={mapRef}
        style={styles.mapCanvas}
        provider={PROVIDER_GOOGLE}
        initialRegion={initialRegion}
        showsUserLocation={!!userLocation}
        showsMyLocationButton={false}
        showsCompass={navigationMode}
        rotateEnabled={navigationMode}
        pitchEnabled={navigationMode}
        toolbarEnabled={false}
        loadingEnabled
        onMapReady={() => setReady(true)}
        onRegionChangeComplete={handleRegionChangeComplete}
        showsTraffic={!!showTraffic}
        customMapStyle={mapStyles}
      >
        {userLocation && (
          <Circle
            center={{ latitude: userLocation.lat, longitude: userLocation.lng }}
            radius={25}
            fillColor="rgba(30, 162, 177, 0.14)"
            strokeColor="rgba(30, 162, 177, 0.35)"
            strokeWidth={1}
          />
        )}

        {stops.map((stop, index) => {
          const isSelected = stop.id === selectedStopId;
          const shouldShowCircle =
            isSelected || stop.isWithinPerimeter || (showAllPerimeters && index < 25);
          if (!shouldShowCircle) return null;
          const perimeterColor = stop.isWithinPerimeter ? READY_GREEN : UTHUTHO_TEAL;
          return (
            <Circle
              key={`perimeter-${stop.id}`}
              center={{ latitude: stop.latitude, longitude: stop.longitude }}
              radius={STOP_PERIMETER_METERS}
              fillColor={
                stop.isWithinPerimeter
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'rgba(30, 162, 177, 0.08)'
              }
              strokeColor={perimeterColor}
              strokeWidth={isSelected ? 2.5 : stop.isWithinPerimeter ? 2 : 1.25}
            />
          );
        })}

        {selectedStopRoute.length > 1 && selectedStop && (
          <Polyline
            coordinates={selectedStopRoute}
            strokeColor={selectedStop.isWithinPerimeter ? READY_GREEN : UTHUTHO_TEAL}
            strokeWidth={3.5}
            lineDashPattern={[8, 8]}
          />
        )}

        {journeyPath.length > 1 && (
          <Polyline
            coordinates={journeyPath.map((p) => ({
              latitude: p.latitude,
              longitude: p.longitude,
            }))}
            strokeColor={journeyIsTrain ? RAIL_PINK : UTHUTHO_TEAL}
            strokeWidth={journeyIsTrain ? 5 : 6}
          />
        )}

        {focusLocation && (
          <>
            <Circle
              center={{
                latitude: focusLocation.latitude,
                longitude: focusLocation.longitude,
              }}
              radius={1200}
              fillColor="rgba(241, 143, 1, 0.06)"
              strokeColor="rgba(241, 143, 1, 0.45)"
              strokeWidth={1.5}
            />
            <Marker
              coordinate={{
                latitude: focusLocation.latitude,
                longitude: focusLocation.longitude,
              }}
              title={focusLocation.label || 'Selected location'}
              pinColor={HIGHWAY_ORANGE}
            />
          </>
        )}

        {hubs.map((hub) => (
          <Marker
            key={`hub-${hub.id}`}
            coordinate={{ latitude: hub.latitude, longitude: hub.longitude }}
            title={`${hub.name} hub`}
            pinColor="#7c3aed"
            onPress={() => onSelectHub?.(hub.id)}
          />
        ))}

        {amenities.map((item) => (
          <Marker
            key={`amenity-${item.id}`}
            coordinate={{ latitude: item.latitude, longitude: item.longitude }}
            title={item.name}
            pinColor={
              item.id === selectedAmenityId
                ? '#0ea5e9'
                : item.kind === 'wifi'
                  ? '#06b6d4'
                  : '#6366f1'
            }
            onPress={() => onSelectAmenity?.(item.id)}
          />
        ))}

        {incidents.map((incident) => (
          <Marker
            key={`incident-${incident.id}`}
            coordinate={{ latitude: incident.latitude, longitude: incident.longitude }}
            title={incident.title}
            pinColor={
              incident.id === selectedIncidentId
                ? '#facc15'
                : incident.kind === 'accident'
                  ? '#ef4444'
                  : incident.kind === 'closure'
                    ? '#f97316'
                    : '#eab308'
            }
            onPress={() => onSelectIncident?.(incident.id)}
          />
        ))}

        {stops.map((stop) => {
          const isSelected = stop.id === selectedStopId;
          const markerSize = getStopMarkerSize(mapZoom, isSelected);
          const pinColor =
            stop.journeyStatus === 'current'
              ? HIGHWAY_ORANGE
              : stop.journeyStatus === 'passed'
                ? '#64748b'
                : stop.journeyStatus === 'upcoming'
                  ? UTHUTHO_TEAL
                  : stop.isWithinPerimeter
                    ? READY_GREEN
                    : UTHUTHO_TEAL;
          return (
            <Marker
              key={`stop-${stop.id}`}
              coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
              title={stop.name}
              description={
                stop.waitingCount > 0
                  ? `${stop.waitingCount} waiting • ${stop.walkingMinutes} min walk`
                  : `${stop.walkingMinutes} min walk`
              }
              anchor={{ x: 0.5, y: 0.5 }}
              zIndex={isSelected ? 900 : stop.isWithinPerimeter ? 700 : 500}
              onPress={() => onSelectStop(stop.id)}
            >
              <View
                style={{
                  width: markerSize,
                  height: markerSize,
                  borderRadius: markerSize / 2,
                  backgroundColor: pinColor,
                  borderWidth: markerSize < 20 ? 1 : 2,
                  borderColor: '#ffffff',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: Math.max(3, markerSize * 0.24),
                    height: Math.max(3, markerSize * 0.24),
                    borderRadius: markerSize,
                    backgroundColor: '#ffffff',
                  }}
                />
                <View
                  style={{
                    position: 'absolute',
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: HIGHWAY_ORANGE,
                    borderWidth: 1,
                    borderColor: '#ffffff',
                  }}
                />
              </View>
            </Marker>
          );
        })}

        {userLocation && (
          <Marker
            coordinate={{ latitude: userLocation.lat, longitude: userLocation.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            zIndex={1000}
            title="Your Location"
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: UTHUTHO_TEAL,
                borderWidth: 3,
                borderColor: '#ffffff',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: 0,
                  height: 0,
                  borderLeftWidth: 6,
                  borderRightWidth: 6,
                  borderBottomWidth: 12,
                  borderLeftColor: 'transparent',
                  borderRightColor: 'transparent',
                  borderBottomColor: '#ffffff',
                  transform: [{ translateY: -1 }],
                }}
              />
            </View>
          </Marker>
        )}
      </MapView>
    </View>
  );
};

export const WazeHomeMap: React.FC<WazeHomeMapProps> = (props) => {
  const [navigationPath, setNavigationPath] = useState<Array<{ latitude: number; longitude: number }>>([]);
  const originLatitude = props.journeyPath?.[0]?.latitude;
  const originLongitude = props.journeyPath?.[0]?.longitude;
  const destinationLatitude = props.journeyPath && props.journeyPath.length > 1
    ? props.journeyPath[props.journeyPath.length - 1].latitude
    : undefined;
  const destinationLongitude = props.journeyPath && props.journeyPath.length > 1
    ? props.journeyPath[props.journeyPath.length - 1].longitude
    : undefined;

  useEffect(() => {
    if (
      !props.navigationMode ||
      typeof originLatitude !== 'number' ||
      !Number.isFinite(originLatitude) ||
      typeof originLongitude !== 'number' ||
      !Number.isFinite(originLongitude) ||
      typeof destinationLatitude !== 'number' ||
      !Number.isFinite(destinationLatitude) ||
      typeof destinationLongitude !== 'number' ||
      !Number.isFinite(destinationLongitude)
    ) {
      setNavigationPath([]);
      return;
    }

    let active = true;
    setNavigationPath([]);
    void getRoadRouteGeometry(
      { latitude: originLatitude, longitude: originLongitude },
      { latitude: destinationLatitude, longitude: destinationLongitude },
      'DRIVING'
    )
      .then((route) => {
        if (active) setNavigationPath(route?.points || []);
      })
      .catch((error: unknown) => {
        if (active) {
          setNavigationPath([]);
          console.warn('Could not load the road route for journey navigation:', error);
        }
      });

    return () => {
      active = false;
    };
  }, [
    props.navigationMode,
    originLatitude,
    originLongitude,
    destinationLatitude,
    destinationLongitude,
  ]);

  const mapProps = props.navigationMode
    ? { ...props, journeyPath: navigationPath }
    : props;

  if (Platform.OS === 'web') {
    return <WebGoogleHomeMap {...mapProps} />;
  }
  if (MapView && Marker) {
    return <NativeMobileHomeMap {...mapProps} />;
  }
  return <WazeLeafletMap {...mapProps} />;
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