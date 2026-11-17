import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ExternalLink, MapPin, RefreshCw } from "lucide-react-native";
import * as Location from "expo-location";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/context/ThemeContext";

type FeedCommunity = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  address?: string;
};

type TransportNewsItem = {
  id: string;
  source_kind: "x" | "news" | "operator";
  source_name: string;
  source_handle: string | null;
  source_url: string;
  item_url: string;
  operator_name: string | null;
  area_name: string;
  headline: string | null;
  content: string;
  published_at: string | null;
  created_at: string;
};

type PostFilter = "week" | "today" | "all";

interface TransportNewsSectionProps {
  communities: FeedCommunity[];
  postFilter: PostFilter;
}

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latDistance = radians(lat2 - lat1);
  const lonDistance = radians(lon2 - lon1);
  const value =
    Math.sin(latDistance / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(lonDistance / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function findNearestCommunity(
  latitude: number,
  longitude: number,
  communities: FeedCommunity[],
) {
  let nearest: { community: FeedCommunity; distance: number } | null = null;
  for (const community of communities) {
    if (!Number.isFinite(community.latitude) || !Number.isFinite(community.longitude)) continue;
    const distance = distanceKm(latitude, longitude, community.latitude, community.longitude);
    if (!nearest || distance < nearest.distance) nearest = { community, distance };
  }
  return nearest && nearest.distance <= 35 ? nearest.community : null;
}

function normalizeArea(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function isAreaRelevant(newsArea: string, selectedArea: string | null) {
  const area = normalizeArea(newsArea);
  if (!selectedArea || !area) return true;
  if (["westerncape", "capetown", "southafrica"].includes(area)) return true;
  const selected = normalizeArea(selectedArea);
  return area.includes(selected) || selected.includes(area);
}

function timeLabel(dateString: string | null, fallback: string) {
  const date = new Date(dateString || fallback);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

function NativeLocationButton({
  communities,
  onArea,
}: {
  communities: FeedCommunity[];
  onArea: (area: string | null, message?: string) => void;
}) {
  const { colors } = useTheme();
  const [permission, requestPermission] = Location.useForegroundPermissions();
  const [busy, setBusy] = useState(false);

  const readLocation = useCallback(async () => {
    setBusy(true);
    try {
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Low,
      });
      const nearest = findNearestCommunity(
        position.coords.latitude,
        position.coords.longitude,
        communities,
      );
      onArea(
        nearest?.name ?? null,
        nearest ? undefined : "No nearby transport stop or hub was found.",
      );
    } catch {
      onArea(null, "Could not get your location. You can still browse Western Cape updates.");
    } finally {
      setBusy(false);
    }
  }, [communities, onArea]);

  useEffect(() => {
    if (permission?.granted) void readLocation();
  }, [permission?.granted, readLocation]);

  const handlePress = async () => {
    if (permission?.granted) {
      await readLocation();
      return;
    }
    const result = await requestPermission();
    if (result.granted) {
      await readLocation();
    } else {
      onArea(
        null,
        result.canAskAgain
          ? "Location is off. You can still browse Western Cape updates."
          : "Allow location in device settings to filter updates near you.",
      );
    }
  };

  const handleSettings = async () => {
    try {
      await Linking.openSettings();
    } catch {
      onArea(null, "Open your device settings to enable location.");
    }
  };

  if (!permission) return null;
  const settingsRequired = permission.status === "denied" && !permission.canAskAgain;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={settingsRequired ? handleSettings : handlePress}
      disabled={busy}
      style={[styles.areaButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <MapPin size={14} color="#1ea2b1" />
      <Text style={[styles.areaButtonText, { color: colors.textSecondary }]}>
        {busy ? "Finding nearby area…" : settingsRequired ? "Open location settings" : "Use my area"}
      </Text>
    </Pressable>
  );
}

function WebLocationButton({
  communities,
  onArea,
}: {
  communities: FeedCommunity[];
  onArea: (area: string | null, message?: string) => void;
}) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);

  const handlePress = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      onArea(null, "Location is unavailable in this browser. Showing Western Cape updates.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const nearest = findNearestCommunity(coords.latitude, coords.longitude, communities);
        onArea(
          nearest?.name ?? null,
          nearest ? undefined : "No nearby transport stop or hub was found.",
        );
        setBusy(false);
      },
      () => {
        onArea(null, "Location is off. You can still browse Western Cape updates.");
        setBusy(false);
      },
      { enableHighAccuracy: false, maximumAge: 300_000, timeout: 12_000 },
    );
  };

  return (
    <Pressable
      accessibilityRole="button"
      onPress={handlePress}
      disabled={busy}
      style={[styles.areaButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <MapPin size={14} color="#1ea2b1" />
      <Text style={[styles.areaButtonText, { color: colors.textSecondary }]}>{busy ? "Finding nearby area…" : "Use my area"}</Text>
    </Pressable>
  );
}

export default function TransportNewsSection({
  communities,
  postFilter,
}: TransportNewsSectionProps) {
  const { colors } = useTheme();
  const [items, setItems] = useState<TransportNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nearbyArea, setNearbyArea] = useState<string | null>(null);
  const [areaMessage, setAreaMessage] = useState<string | null>(null);

  const loadNews = useCallback(async () => {
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from("transport_news")
        .select(
          "id,source_kind,source_name,source_handle,source_url,item_url,operator_name,area_name,headline,content,published_at,created_at",
        )
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      setItems((data ?? []) as TransportNewsItem[]);
    } catch (error) {
      console.error("[transport-news] Could not load saved updates:", error);
      setLoadError("Transport updates couldn't load. Please try again later.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  const setArea = useCallback((area: string | null, message?: string) => {
    setNearbyArea(area);
    setAreaMessage(message ?? null);
  }, []);

  const visibleItems = useMemo(() => {
    const now = Date.now();
    return items.filter((item) => {
      const date = new Date(item.published_at || item.created_at).getTime();
      if (postFilter === "today" && now - date > 24 * 60 * 60 * 1000) return false;
      if (postFilter === "week" && now - date > 7 * 24 * 60 * 60 * 1000) return false;
      return isAreaRelevant(item.area_name, nearbyArea);
    });
  }, [items, nearbyArea, postFilter]);

  const openSource = async (url: string) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") throw new Error("Unsupported source link");
      await Linking.openURL(parsed.toString());
    } catch (error) {
      console.error("[transport-news] Could not open source link:", error);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await loadNews();
  };

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.headingGroup}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Transport updates</Text>
          <Text style={[styles.sectionSubtitle, { color: colors.mutedText }]}>
            {nearbyArea ? `Near ${nearbyArea}` : "Western Cape"}
          </Text>
        </View>
        <View style={styles.headerActions}>
          {Platform.OS === "web" ? (
            <WebLocationButton communities={communities} onArea={setArea} />
          ) : (
            <NativeLocationButton communities={communities} onArea={setArea} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh transport updates"
            onPress={refresh}
            disabled={refreshing}
            style={[styles.refreshButton, { borderColor: colors.border }]}
          >
            <RefreshCw size={15} color={refreshing ? "#666" : "#1ea2b1"} />
          </Pressable>
        </View>
      </View>

      {areaMessage ? <Text style={[styles.helperText, { color: colors.textSecondary }]}>{areaMessage}</Text> : null}
      {loading ? <Text style={[styles.helperText, { color: colors.textSecondary }]}>Loading saved updates…</Text> : null}
      {loadError ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{loadError}</Text>
      ) : !loading && visibleItems.length === 0 ? (
        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
          No saved updates for this area yet. Updates are collected periodically.
        </Text>
      ) : (
        visibleItems.slice(0, 12).map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="link"
            accessibilityLabel={`Open source: ${item.source_name}`}
            onPress={() => void openSource(item.item_url)}
            style={[styles.newsCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <View style={styles.newsHeader}>
              <View style={styles.publisherGroup}>
                {item.source_kind === "x" ? (
                  <Text style={styles.xMark}>X</Text>
                ) : null}
                <Text style={styles.publisherName} numberOfLines={1}>
                  {item.source_name}
                </Text>
              </View>
              <Text style={[styles.newsTime, { color: colors.mutedText }]}>
                {timeLabel(item.published_at, item.created_at)}
              </Text>
            </View>
            <Text style={[styles.areaLabel, { color: colors.mutedText }]}>
              {item.area_name || "Western Cape"}
              {item.operator_name ? ` · ${item.operator_name}` : ""}
            </Text>
            {item.headline ? <Text style={[styles.headline, { color: colors.text }]}>{item.headline}</Text> : null}
            {item.content && item.content !== item.headline ? (
              <Text style={[styles.newsContent, { color: colors.textSecondary }]} numberOfLines={5}>
                {item.content}
              </Text>
            ) : null}
            <View style={styles.sourceLink}>
              <Text style={styles.sourceLinkText}>View source</Text>
              <ExternalLink size={13} color="#1ea2b1" />
            </View>
          </Pressable>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  headingGroup: {
    flex: 1,
  },
  sectionTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "700",
  },
  sectionSubtitle: {
    color: "#8a8a8a",
    fontSize: 12,
    marginTop: 3,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  areaButton: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#2b5559",
    backgroundColor: "#111b1c",
  },
  areaButtonText: {
    color: "#a9dfe2",
    fontSize: 11,
    fontWeight: "600",
  },
  refreshButton: {
    height: 34,
    width: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#333",
  },
  helperText: {
    color: "#8a8a8a",
    fontSize: 13,
    lineHeight: 18,
    paddingVertical: 10,
  },
  errorText: {
    color: "#ff9e9e",
    fontSize: 13,
    lineHeight: 18,
    paddingVertical: 10,
  },
  newsCard: {
    marginBottom: 9,
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#303030",
    backgroundColor: "#171717",
  },
  newsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  publisherGroup: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 7,
  },
  xMark: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#555",
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  publisherName: {
    color: "#1ea2b1",
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  newsTime: {
    color: "#777",
    fontSize: 11,
  },
  areaLabel: {
    color: "#b4b4b4",
    fontSize: 11,
    marginTop: 5,
    marginBottom: 6,
  },
  headline: {
    color: "#f1f1f1",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  },
  newsContent: {
    color: "#c7c7c7",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },
  sourceLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    marginTop: 10,
  },
  sourceLinkText: {
    color: "#1ea2b1",
    fontSize: 12,
    fontWeight: "600",
  },
});
