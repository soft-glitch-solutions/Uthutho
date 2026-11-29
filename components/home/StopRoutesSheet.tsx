import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Bus,
  ChevronRight,
  Compass,
  MapPin,
  Navigation,
  Route as RouteIcon,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react-native';

import { HomeMapStop } from '@/components/home/WazeHomeMap';
import { useTheme } from '@/context/ThemeContext';
import { supabase } from '@/lib/supabase';
import { STOP_PERIMETER_METERS } from '@/utils/mapConfig';

interface PassingRoute {
  id: string;
  name: string;
  transport_type: string;
  cost: number | null;
  start_point?: string;
  end_point?: string;
  order_number?: number;
  Suggested?: boolean;
  waitingCount: number;
}

interface StopRoutesSheetProps {
  stop: HomeMapStop;
  hasActiveJourney: boolean;
  onClose: () => void;
  onStartJourney: (stop: HomeMapStop) => void;
  onViewStopDetails: (stopId: string) => void;
  onViewRouteDetails: (routeId: string) => void;
  onOpenDirections: (stop: HomeMapStop) => void;
}

const READY_GREEN = '#10b981';

function getTransportIcon(transportType?: string) {
  switch ((transportType || '').toLowerCase()) {
    case 'minibus':
      return require('../../assets/icons/minibus-icon.png');
    case 'bus':
      return require('../../assets/icons/bus-icon.png');
    case 'train':
      return require('../../assets/icons/train-icon.png');
    case 'taxi':
      return require('../../assets/icons/taxi-icon.png');
    default:
      return null;
  }
}

function formatDistanceLabel(distanceMeters: number): string {
  if (distanceMeters < 1000) {
    return `${distanceMeters} m`;
  }
  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

function formatPrice(cost: number | null | undefined): string {
  if (cost === null || cost === undefined || Number.isNaN(Number(cost))) {
    return 'Fare N/A';
  }
  const num = Number(cost);
  if (num <= 0) return 'Free';
  return `R ${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`;
}

export const StopRoutesSheet: React.FC<StopRoutesSheetProps> = ({
  stop,
  hasActiveJourney,
  onClose,
  onStartJourney,
  onViewStopDetails,
  onViewRouteDetails,
  onOpenDirections,
}) => {
  const { colors, isDark } = useTheme();
  const [routes, setRoutes] = useState<PassingRoute[]>([]);
  const [loadingRoutes, setLoadingRoutes] = useState(true);

  useEffect(() => {
    let active = true;

    const loadPassingRoutes = async () => {
      setLoadingRoutes(true);
      try {
        const [routeStopsRes, waitingRes] = await Promise.allSettled([
          supabase
            .from('route_stops')
            .select(
              `
              route_id,
              order_number,
              routes (
                id,
                name,
                transport_type,
                cost,
                start_point,
                end_point,
                Suggested
              )
            `
            )
            .eq('stop_id', stop.id)
            .order('order_number', { ascending: true }),
          supabase
            .from('stop_waiting')
            .select('route_id')
            .eq('stop_id', stop.id)
            .gt('expires_at', new Date().toISOString()),
        ]);

        if (!active) return;

        const routeWaitingMap: Record<string, number> = {};
        if (waitingRes.status === 'fulfilled' && waitingRes.value.data) {
          waitingRes.value.data.forEach((row: any) => {
            if (row.route_id) {
              routeWaitingMap[row.route_id] = (routeWaitingMap[row.route_id] || 0) + 1;
            }
          });
        }

        const uniqueMap = new Map<string, PassingRoute>();

        if (routeStopsRes.status === 'fulfilled' && routeStopsRes.value.data) {
          routeStopsRes.value.data.forEach((item: any) => {
            const r = item.routes;
            if (r && r.id && !uniqueMap.has(r.id)) {
              uniqueMap.set(r.id, {
                id: r.id,
                name: r.name || 'Unnamed Route',
                transport_type: r.transport_type || 'Transport',
                cost: r.cost ?? null,
                start_point: r.start_point,
                end_point: r.end_point,
                order_number: item.order_number,
                Suggested: r.Suggested,
                waitingCount: routeWaitingMap[r.id] || 0,
              });
            }
          });
        }

        // Fallback: check direct stops.route_id relationship if route_stops had no rows
        if (uniqueMap.size === 0) {
          const { data: stopDirect } = await supabase
            .from('stops')
            .select(
              `
              routes (
                id,
                name,
                transport_type,
                cost,
                start_point,
                end_point,
                Suggested
              )
            `
            )
            .eq('id', stop.id)
            .maybeSingle();

          const directRoutes = stopDirect?.routes
            ? Array.isArray(stopDirect.routes)
              ? stopDirect.routes
              : [stopDirect.routes]
            : [];

          directRoutes.forEach((r: any) => {
            if (r && r.id && !uniqueMap.has(r.id)) {
              uniqueMap.set(r.id, {
                id: r.id,
                name: r.name || 'Unnamed Route',
                transport_type: r.transport_type || 'Transport',
                cost: r.cost ?? null,
                start_point: r.start_point,
                end_point: r.end_point,
                Suggested: r.Suggested,
                waitingCount: routeWaitingMap[r.id] || 0,
              });
            }
          });
        }

        if (active) {
          setRoutes(Array.from(uniqueMap.values()));
        }
      } catch (error) {
        console.error('Error loading routes passing stop:', error);
        if (active) setRoutes([]);
      } finally {
        if (active) setLoadingRoutes(false);
      }
    };

    loadPassingRoutes();

    return () => {
      active = false;
    };
  }, [stop.id]);

  const surfaceBg = isDark ? 'rgba(20, 23, 26, 0.98)' : 'rgba(255, 255, 255, 0.98)';

  return (
    <View
      style={[
        styles.sheetContainer,
        {
          backgroundColor: surfaceBg,
          borderColor: stop.isWithinPerimeter ? READY_GREEN : colors.border,
        },
      ]}
    >
      {/* Drag Handle */}
      <View style={styles.handleRow}>
        <View style={[styles.handleBar, { backgroundColor: colors.border }]} />
      </View>

      {/* Stop Header */}
      <View style={styles.headerRow}>
        <View
          style={[
            styles.stopIconBox,
            {
              backgroundColor: stop.isWithinPerimeter
                ? 'rgba(16, 185, 129, 0.16)'
                : `${colors.primary}20`,
            },
          ]}
        >
          <MapPin
            size={20}
            color={stop.isWithinPerimeter ? READY_GREEN : colors.primary}
          />
        </View>

        <View style={styles.titleBlock}>
          <Text style={[styles.stopTitle, { color: colors.text }]} numberOfLines={1}>
            {stop.name}
          </Text>
          <Text style={[styles.stopMeta, { color: colors.textSecondary }]} numberOfLines={1}>
            {formatDistanceLabel(stop.distanceMeters)} · {stop.walkingMinutes} min walk
          </Text>
        </View>

        <View style={[styles.waitingBadge, { backgroundColor: `${colors.primary}20` }]}>
          <Users size={13} color={colors.primary} />
          <Text style={[styles.waitingBadgeText, { color: colors.primary }]}>
            {stop.waitingCount}
          </Text>
        </View>

        <TouchableOpacity
          onPress={onClose}
          style={[styles.closeButton, { backgroundColor: colors.surface }]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <X size={17} color={colors.mutedText} />
        </TouchableOpacity>
      </View>

      {/* Perimeter Status */}
      <View
        style={[
          styles.perimeterBanner,
          {
            backgroundColor: stop.isWithinPerimeter
              ? 'rgba(16, 185, 129, 0.14)'
              : `${colors.primary}15`,
            borderColor: stop.isWithinPerimeter
              ? 'rgba(16, 185, 129, 0.4)'
              : `${colors.primary}35`,
          },
        ]}
      >
        <ShieldCheck
          size={15}
          color={stop.isWithinPerimeter ? READY_GREEN : colors.primary}
        />
        <Text
          style={[
            styles.perimeterText,
            { color: stop.isWithinPerimeter ? READY_GREEN : colors.primary },
          ]}
        >
          {stop.isWithinPerimeter
            ? `Inside ${STOP_PERIMETER_METERS}m perimeter — ready to start your journey`
            : `Walk ${Math.max(1, stop.distanceMeters - STOP_PERIMETER_METERS)}m closer to enter the ${STOP_PERIMETER_METERS}m journey zone`}
        </Text>
      </View>

      {/* Routes Passing This Stop */}
      <View style={styles.routesSectionHeader}>
        <View style={styles.routesHeaderLeft}>
          <RouteIcon size={14} color={colors.primary} />
          <Text style={[styles.routesSectionTitle, { color: colors.text }]}>
            Routes passing here
          </Text>
        </View>
        {!loadingRoutes && (
          <Text style={[styles.routesCountLabel, { color: colors.mutedText }]}>
            {routes.length} {routes.length === 1 ? 'route' : 'routes'}
          </Text>
        )}
      </View>

      {loadingRoutes ? (
        <View style={[styles.routesLoadingBox, { backgroundColor: colors.surface }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.routesLoadingText, { color: colors.textSecondary }]}>
            Loading routes, transport types & fares...
          </Text>
        </View>
      ) : routes.length === 0 ? (
        <View style={[styles.routesEmptyBox, { backgroundColor: colors.surface }]}>
          <Text style={[styles.routesEmptyText, { color: colors.mutedText }]}>
            No routes linked to this stop yet.
          </Text>
        </View>
      ) : (
        <ScrollView
          style={styles.routesList}
          contentContainerStyle={styles.routesListContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {routes.map((route) => {
            const iconSource = getTransportIcon(route.transport_type);
            return (
              <TouchableOpacity
                key={route.id}
                style={[
                  styles.routeRow,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => onViewRouteDetails(route.id)}
              >
                <View style={[styles.transportIconBox, { backgroundColor: `${colors.primary}18` }]}>
                  {iconSource ? (
                    <Image source={iconSource} style={styles.transportIconImg} resizeMode="contain" />
                  ) : (
                    <Bus size={18} color={colors.primary} />
                  )}
                </View>

                <View style={styles.routeInfoCol}>
                  <View style={styles.routeTopLine}>
                    <Text style={[styles.routeName, { color: colors.text }]} numberOfLines={1}>
                      {route.name}
                    </Text>
                  </View>
                  <View style={styles.routeSubLine}>
                    <View style={[styles.typeBadge, { backgroundColor: `${colors.primary}18` }]}>
                      <Text style={[styles.typeBadgeText, { color: colors.primary }]}>
                        {route.transport_type}
                      </Text>
                    </View>
                    {route.start_point && route.end_point ? (
                      <Text
                        style={[styles.routeDirection, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        {route.start_point} → {route.end_point}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.routeRightCol}>
                  <Text style={[styles.priceTag, { color: colors.primary }]}>
                    {formatPrice(route.cost)}
                  </Text>
                  {route.waitingCount > 0 && (
                    <Text style={styles.routeWaiters}>{route.waitingCount} waiting</Text>
                  )}
                </View>

                <ChevronRight size={16} color={colors.mutedText} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[
            styles.primaryBtn,
            {
              backgroundColor: hasActiveJourney
                ? colors.primary
                : stop.isWithinPerimeter
                ? READY_GREEN
                : colors.primary,
            },
          ]}
          onPress={() => onStartJourney(stop)}
        >
          <Navigation size={17} color="#ffffff" />
          <Text style={styles.primaryBtnText}>
            {hasActiveJourney
              ? 'Open Active Journey'
              : stop.isWithinPerimeter
              ? 'Start Journey'
              : 'View Perimeter Zone'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.secondaryBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => onViewStopDetails(stop.id)}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Details</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.directionsBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onPress={() => onOpenDirections(stop)}
          accessibilityLabel="Walking directions to stop"
        >
          <Compass size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  sheetContainer: {
    marginHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 8,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 12,
  },
  handleRow: {
    alignItems: 'center',
    paddingBottom: 2,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stopIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
  },
  stopTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  stopMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  waitingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
  },
  waitingBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perimeterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  perimeterText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  routesSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  routesHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routesSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  routesCountLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  routesLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  routesLoadingText: {
    fontSize: 12,
    fontWeight: '600',
  },
  routesEmptyBox: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  routesEmptyText: {
    fontSize: 12,
    fontWeight: '600',
  },
  routesList: {
    maxHeight: 168,
  },
  routesListContent: {
    gap: 8,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  transportIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportIconImg: {
    width: 24,
    height: 24,
  },
  routeInfoCol: {
    flex: 1,
    gap: 3,
  },
  routeTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routeName: {
    fontSize: 13,
    fontWeight: '800',
    flex: 1,
  },
  routeSubLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  routeDirection: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  routeRightCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  priceTag: {
    fontSize: 14,
    fontWeight: '900',
  },
  routeWaiters: {
    fontSize: 10,
    fontWeight: '700',
    color: READY_GREEN,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 14,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  directionsBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default StopRoutesSheet;
