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
  selectedStopId: string | null;
  onSelectStop: (stopId: string) => void;
  onViewportChange?: (viewport: MapViewport) => void;
  recenterNonce: number;
  focusStopNonce: number;
  showAllPerimeters: boolean;
}

const UTHUTHO_TEAL = '#1ea2b1';
const UTHUTHO_TEAL_DARK = '#157985';
const READY_GREEN = '#10b981';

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
    stylers: [{ color: '#1b3d44' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1ea2b1' }, { lightness: -35 }],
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
    stylers: [{ color: '#d8f0f3' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1ea2b1' }, { lightness: 35 }],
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
}): string {
  const { selected, inside, waitingCount, isDark } = options;
  const fill = inside ? READY_GREEN : UTHUTHO_TEAL;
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

// ---------------------------------------------------------------------------
// WEB GOOGLE MAPS IMPLEMENTATION (with automatic Leaflet fallback on auth err)
// ---------------------------------------------------------------------------
const WebGoogleHomeMap: React.FC<WazeHomeMapProps> = ({
  userLocation,
  stops,
  selectedStopId,
  onSelectStop,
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
  const walkingLineRef = useRef<any>(null);
  const hasCenteredInitiallyRef = useRef(false);
  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;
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
    if (existingScript) {
      pollInterval = setInterval(() => {
        if ((window as any).google?.maps?.Map) {
          clearInterval(pollInterval);
          setMapsReady(true);
        }
      }, 100);
      return () => clearInterval(pollInterval);
    }

    const callbackName = 'initUthuthoHomeMap';
    (window as any)[callbackName] = () => {
      setMapsReady(true);
    };

    const script = document.createElement('script');
    script.id = 'uthutho-home-gmaps';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      console.warn('Failed to load Google Maps JS script; using fallback map.');
      setGoogleAuthWarning('Google Maps script failed to load — using fallback map');
      setUseFallbackMap(true);
    };
    document.head.appendChild(script);

    return () => {
      if (pollInterval) clearInterval(pollInterval);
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
  }, [mapsReady, useFallbackMap]);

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
        userMarkerRef.current.setPosition(pos);
        userMarkerRef.current.setIcon({
          url: createUserPinSvg(isDark),
          scaledSize: new gmaps.Size(48, 48),
          anchor: new gmaps.Point(24, 24),
        });
        userPulseCircleRef.current?.setCenter(pos);
      }

      if (!hasCenteredInitiallyRef.current) {
        hasCenteredInitiallyRef.current = true;
        map.panTo(pos);
        map.setZoom(15);
      }
    } catch (err) {
      console.warn('Google Maps user marker error, using fallback map:', err);
      setUseFallbackMap(true);
    }
  }, [userLocation, mapsReady, isDark, useFallbackMap]);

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

  if (useFallbackMap) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <WazeLeafletMap
          userLocation={userLocation}
          stops={stops}
          selectedStopId={selectedStopId}
          onSelectStop={onSelectStop}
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
    let stopLayers = {};
    let hasInitialCenter = false;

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
          userMarker.setLatLng(ll);
          userAccuracy.setLatLng(ll);
        }

        if (!hasInitialCenter) {
          hasInitialCenter = true;
          map.setView(ll, 15, { animate: false });
        }
      }

      const activeIds = new Set();
      (state.stops || []).forEach((stop, index) => {
        activeIds.add(stop.id);
        const isSelected = stop.id === state.selectedStopId;
        const isInside = !!stop.isWithinPerimeter;
        const color = isInside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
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
    let stopOverlays = {};
    let hasCentered = false;
    let pendingState = null;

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

    function makeStopSvg(selected, inside, waitingCount) {
      const fill = inside ? '${READY_GREEN}' : '${UTHUTHO_TEAL}';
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
          userMarker.setPosition(pos);
          userCircle.setCenter(pos);
        }
        if (!hasCentered) {
          hasCentered = true;
          map.panTo(pos);
          map.setZoom(15);
        }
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
            url: makeStopSvg(isSelected, isInside, stop.waitingCount),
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
              url: makeStopSvg(isSelected, isInside, stop.waitingCount),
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
  selectedStopId,
  onSelectStop,
  onViewportChange,
  recenterNonce,
  focusStopNonce,
  showAllPerimeters,
}) => {
  const { colors, isDark } = useTheme();
  const webViewRef = useRef<any>(null);
  const iframeRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const apiKey = getHomeMapApiKey();
  const html = useMemo(() => {
    if (Platform.OS !== 'web' && apiKey) {
      return buildMobileGoogleHtml(apiKey, isDark);
    }
    return buildLeafletHtml(isDark);
  }, [apiKey, isDark]);

  useEffect(() => {
    setReady(false);
  }, [html]);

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
      selectedStopId,
      showAllPerimeters,
    });
    const script = `window.updateMapState && window.updateMapState(${payload}); true;`;

    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.updateMapState?.({
        userLocation,
        stops,
        selectedStopId,
        showAllPerimeters,
      });
    } else {
      webViewRef.current?.injectJavaScript(script);
    }
  }, [ready, userLocation, stops, selectedStopId, showAllPerimeters]);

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
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html }}
        style={styles.webView}
        javaScriptEnabled
        domStorageEnabled
        onMessage={(event: any) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data?.type === 'ready') {
              setReady(true);
            } else if (data?.type === 'selectStop' && data.stopId) {
              onSelectStop(data.stopId);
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
