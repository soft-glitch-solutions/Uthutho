import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

let WebView: any = null;
if (Platform.OS !== 'web') {
  try {
    WebView = require('react-native-webview').WebView;
  } catch (error) {
    console.warn('Trip track map WebView is unavailable:', error);
  }
}

export interface TripTrackPoint {
  id: string;
  latitude: number;
  longitude: number;
  recorded_at: string;
  movement_mode: 'walking' | 'vehicle' | 'stationary' | 'unknown' | null;
}

export interface SquadCoverageCell {
  latitude: number;
  longitude: number;
  trip_count: number;
  member_count: number;
}

interface TripTrackMapProps {
  mode: 'track' | 'coverage';
  trackPoints?: TripTrackPoint[];
  coverageCells?: SquadCoverageCell[];
  height?: number;
}

function createMapHtml(mode: TripTrackMapProps['mode'], trackPoints: TripTrackPoint[], coverageCells: SquadCoverageCell[]) {
  const data = JSON.stringify({
    mode,
    trackPoints: trackPoints.filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)),
    coverageCells: coverageCells.filter((cell) => Number.isFinite(cell.latitude) && Number.isFinite(cell.longitude)),
  });

  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <style>html,body,#map{height:100%;width:100%;margin:0;background:#101719} .leaflet-container{font-family:Arial,sans-serif}</style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const data = ${data};
    const map = L.map('map', { zoomControl: true, attributionControl: true }).setView([-33.9249, 18.4241], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    if (data.mode === 'track' && data.trackPoints.length) {
      const points = data.trackPoints.map(point => [point.latitude, point.longitude]);
      for (let index = 1; index < points.length; index += 1) {
        const mode = data.trackPoints[index].movement_mode || data.trackPoints[index - 1].movement_mode;
        const color = mode === 'walking' ? '#f97316' : mode === 'stationary' ? '#718096' : '#1ea2b1';
        L.polyline([points[index - 1], points[index]], { color, weight: 5, opacity: 0.9 }).addTo(map);
      }
      L.circleMarker(points[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#10b981', fillOpacity: 1 })
        .bindTooltip('Trip start').addTo(map);
      if (points.length > 1) {
        L.circleMarker(points[points.length - 1], { radius: 7, color: '#fff', weight: 2, fillColor: '#f97316', fillOpacity: 1 })
          .bindTooltip('Trip end').addTo(map);
        map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 16 });
      } else {
        map.setView(points[0], 15);
      }
    } else if (data.mode === 'coverage' && data.coverageCells.length) {
      const bounds = L.latLngBounds([]);
      data.coverageCells.forEach(cell => {
        const halfCell = 0.005;
        const rectangleBounds = [
          [cell.latitude - halfCell, cell.longitude - halfCell],
          [cell.latitude + halfCell, cell.longitude + halfCell]
        ];
        const intensity = Math.min(1, Math.max(0.25, cell.member_count / 4));
        L.rectangle(rectangleBounds, {
          color: '#1ea2b1',
          weight: 1,
          fillColor: '#1ea2b1',
          fillOpacity: 0.2 + intensity * 0.35
        }).bindPopup(
          cell.trip_count + ' completed trips from ' + cell.member_count +
          (cell.member_count === 1 ? ' squad member' : ' squad members')
        ).addTo(map);
        bounds.extend(rectangleBounds);
      });
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
    }

    setTimeout(() => map.invalidateSize(), 150);
  </script>
</body>
</html>`;
}

export default function TripTrackMap({
  mode,
  trackPoints = [],
  coverageCells = [],
  height = 260,
}: TripTrackMapProps) {
  const html = useMemo(
    () => createMapHtml(mode, trackPoints, coverageCells),
    [mode, trackPoints, coverageCells]
  );

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { height }]}>
        <iframe
          title={mode === 'track' ? 'Trip route map' : 'Squad area coverage map'}
          srcDoc={html}
          style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
        />
      </View>
    );
  }

  if (!WebView) {
    return (
      <View style={[styles.unavailable, { height }]}>
        <Text style={styles.unavailableText}>Map preview is unavailable on this device.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { height }]}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={styles.webView}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: '#101719',
  },
  webView: {
    flex: 1,
    backgroundColor: '#101719',
  },
  unavailable: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#101719',
    borderRadius: 16,
  },
  unavailableText: {
    color: '#8a9a9e',
    fontSize: 13,
  },
});
