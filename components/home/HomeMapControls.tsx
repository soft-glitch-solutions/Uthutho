import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  Activity,
  BriefcaseBusiness,
  Bus,
  Home,
  Info,
  LocateFixed,
  MapPin,
  MoreHorizontal,
  Radar,
  RefreshCw,
  Toilet,
  TriangleAlert,
  Wifi,
} from 'lucide-react-native';

interface HomeMapControlsProps {
  surfaceBg: string;
  borderColor: string;
  textColor: string;
  accentColor: string;
  top: number;
  showAllPerimeters: boolean;
  isRefreshing: boolean;
  onShowLegend: () => void;
  onRecenter: () => void;
  onTogglePerimeters: () => void;
  onRefresh: () => void;
}

export default function HomeMapControls({
  surfaceBg,
  borderColor,
  textColor,
  accentColor,
  top,
  showAllPerimeters,
  isRefreshing,
  onShowLegend,
  onRecenter,
  onTogglePerimeters,
  onRefresh,
}: HomeMapControlsProps) {
  const [showMoreControls, setShowMoreControls] = useState(false);

  return (
    <View style={[styles.rightControls, { top }]} pointerEvents="box-none">
      <ControlButton
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        onPress={onRecenter}
        accessibilityLabel="Recenter on my location"
      >
        <LocateFixed size={20} color={accentColor} />
      </ControlButton>
      <View style={styles.moreControlsWrap}>
        <ControlButton
          surfaceBg={surfaceBg}
          borderColor={borderColor}
          onPress={() => setShowMoreControls((visible) => !visible)}
          accessibilityLabel={showMoreControls ? 'Hide map options' : 'Show map options'}
        >
          <MoreHorizontal size={20} color={textColor} />
        </ControlButton>
        {showMoreControls && (
          <View style={styles.moreControls}>
            <ControlButton
              surfaceBg={surfaceBg}
              borderColor={borderColor}
              onPress={onShowLegend}
              accessibilityLabel="Map legend information"
            >
              <Info size={20} color={accentColor} />
            </ControlButton>
            <ControlButton
              surfaceBg={showAllPerimeters ? '#10b981' : surfaceBg}
              borderColor={showAllPerimeters ? '#10b981' : borderColor}
              onPress={onTogglePerimeters}
              accessibilityLabel="Toggle 100m start perimeters"
            >
              <Radar size={20} color={showAllPerimeters ? '#ffffff' : textColor} />
            </ControlButton>
            <ControlButton
              surfaceBg={surfaceBg}
              borderColor={borderColor}
              onPress={onRefresh}
              accessibilityLabel="Refresh stops and location"
            >
              {isRefreshing ? (
                <ActivityIndicator size="small" color={accentColor} />
              ) : (
                <RefreshCw size={18} color={textColor} />
              )}
            </ControlButton>
          </View>
        )}
      </View>
    </View>
  );
}

interface HomeMapQuickDestinationsProps {
  surfaceBg: string;
  borderColor: string;
  textColor: string;
  homeLabel?: string;
  workLabel?: string;
  onPressHome: () => void;
  onPressWork: () => void;
}

export function HomeMapQuickDestinations({
  surfaceBg,
  borderColor,
  textColor,
  homeLabel,
  workLabel,
  onPressHome,
  onPressWork,
}: HomeMapQuickDestinationsProps) {
  return (
    <View style={styles.destinationRow}>
      <DestinationButton
        icon={<Home size={15} color="#1ea2b1" />}
        title="Home"
        subtitle={homeLabel || 'Set address'}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onPressHome}
      />
      <DestinationButton
        icon={<BriefcaseBusiness size={15} color="#f18f01" />}
        title="Work"
        subtitle={workLabel || 'Set address'}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onPressWork}
      />
    </View>
  );
}

function DestinationButton({
  icon,
  title,
  subtitle,
  surfaceBg,
  borderColor,
  textColor,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  surfaceBg: string;
  borderColor: string;
  textColor: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${subtitle}`}
      onPress={onPress}
      style={[styles.destinationButton, { backgroundColor: surfaceBg, borderColor }]}
    >
      {icon}
      <View style={styles.destinationText}>
        <Text style={[styles.destinationTitle, { color: textColor }]}>{title}</Text>
        <Text style={[styles.destinationSubtitle, { color: textColor }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

interface HomeMapLayerTogglesProps {
  surfaceBg: string;
  borderColor: string;
  textColor: string;
  showTraffic: boolean;
  showStops: boolean;
  showHubs: boolean;
  showRestrooms: boolean;
  showWifi: boolean;
  showIncidents: boolean;
  restroomCount: number;
  wifiCount: number;
  incidentCount: number;
  onToggleTraffic: () => void;
  onToggleStops: () => void;
  onToggleHubs: () => void;
  onToggleRestrooms: () => void;
  onToggleWifi: () => void;
  onToggleIncidents: () => void;
}

export function HomeMapLayerToggles({
  surfaceBg,
  borderColor,
  textColor,
  showTraffic,
  showStops,
  showHubs,
  showRestrooms,
  showWifi,
  showIncidents,
  restroomCount,
  wifiCount,
  incidentCount,
  onToggleTraffic,
  onToggleStops,
  onToggleHubs,
  onToggleRestrooms,
  onToggleWifi,
  onToggleIncidents,
}: HomeMapLayerTogglesProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.layerBarContent}
    >
      <LayerToggle
        label="All stops"
        color="#1ea2b1"
        active={showStops}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onToggleStops}
        icon={<MapPin size={13} color={showStops ? '#ffffff' : '#1ea2b1'} />}
      />
      <LayerToggle
        label="All hubs"
        color="#8b5cf6"
        active={showHubs}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onToggleHubs}
        icon={<Bus size={13} color={showHubs ? '#ffffff' : '#8b5cf6'} />}
      />
      <LayerToggle
        label="Traffic"
        color="#10b981"
        active={showTraffic}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onToggleTraffic}
        icon={<Activity size={13} color={showTraffic ? '#ffffff' : '#10b981'} />}
      />
      <LayerToggle
        label={`Restrooms${restroomCount > 0 ? ` (${restroomCount})` : ''}`}
        color="#6366f1"
        active={showRestrooms}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onToggleRestrooms}
        icon={<Toilet size={13} color={showRestrooms ? '#ffffff' : '#6366f1'} />}
      />
      <LayerToggle
        label={`WiFi${wifiCount > 0 ? ` (${wifiCount})` : ''}`}
        color="#06b6d4"
        active={showWifi}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onToggleWifi}
        icon={<Wifi size={13} color={showWifi ? '#ffffff' : '#06b6d4'} />}
      />
      <LayerToggle
        label={`Alerts${incidentCount > 0 ? ` (${incidentCount})` : ''}`}
        color="#ef4444"
        active={showIncidents}
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        textColor={textColor}
        onPress={onToggleIncidents}
        icon={<TriangleAlert size={13} color={showIncidents ? '#ffffff' : '#ef4444'} />}
      />
    </ScrollView>
  );
}

interface LayerToggleProps {
  label: string;
  color: string;
  active: boolean;
  surfaceBg: string;
  borderColor: string;
  textColor: string;
  onPress: () => void;
  icon: React.ReactNode;
}

function LayerToggle({
  label,
  color,
  active,
  surfaceBg,
  borderColor,
  textColor,
  onPress,
  icon,
}: LayerToggleProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.layerChip,
        {
          backgroundColor: active ? color : surfaceBg,
          borderColor: active ? color : borderColor,
        },
      ]}
    >
      {icon}
      <Text style={[styles.layerChipText, { color: active ? '#ffffff' : textColor }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

interface ControlButtonProps {
  surfaceBg: string;
  borderColor: string;
  accessibilityLabel: string;
  onPress: () => void;
  children: React.ReactNode;
}

function ControlButton({
  surfaceBg,
  borderColor,
  accessibilityLabel,
  onPress,
  children,
}: ControlButtonProps) {
  return (
    <TouchableOpacity
      style={[styles.mapControlBtn, { backgroundColor: surfaceBg, borderColor }]}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  layerBarContent: {
    gap: 7,
    paddingVertical: 1,
  },
  layerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 5,
    elevation: 4,
  },
  layerChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rightControls: {
    position: 'absolute',
    right: 14,
    gap: 9,
    zIndex: 20,
  },
  moreControlsWrap: {
    alignItems: 'flex-end',
    gap: 8,
  },
  moreControls: {
    gap: 8,
    alignItems: 'flex-end',
  },
  destinationRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  destinationButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    borderRadius: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 5,
    elevation: 4,
  },
  destinationText: {
    flex: 1,
    minWidth: 0,
  },
  destinationTitle: {
    fontSize: 11,
    fontWeight: '800',
  },
  destinationSubtitle: {
    fontSize: 10,
    opacity: 0.7,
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
});
