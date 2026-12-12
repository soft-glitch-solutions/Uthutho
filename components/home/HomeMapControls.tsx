import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Activity, Info, LocateFixed, Radar, RefreshCw, Toilet, TriangleAlert, Wifi } from 'lucide-react-native';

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
  return (
    <View style={[styles.rightControls, { top }]} pointerEvents="box-none">
      <ControlButton
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        onPress={onShowLegend}
        accessibilityLabel="Map legend information"
      >
        <Info size={20} color={accentColor} />
      </ControlButton>
      <ControlButton
        surfaceBg={surfaceBg}
        borderColor={borderColor}
        onPress={onRecenter}
        accessibilityLabel="Recenter on my location"
      >
        <LocateFixed size={20} color={accentColor} />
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
  );
}

interface HomeMapLayerTogglesProps {
  surfaceBg: string;
  borderColor: string;
  textColor: string;
  showTraffic: boolean;
  showRestrooms: boolean;
  showWifi: boolean;
  showIncidents: boolean;
  restroomCount: number;
  wifiCount: number;
  incidentCount: number;
  onToggleTraffic: () => void;
  onToggleRestrooms: () => void;
  onToggleWifi: () => void;
  onToggleIncidents: () => void;
}

export function HomeMapLayerToggles({
  surfaceBg,
  borderColor,
  textColor,
  showTraffic,
  showRestrooms,
  showWifi,
  showIncidents,
  restroomCount,
  wifiCount,
  incidentCount,
  onToggleTraffic,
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
});
