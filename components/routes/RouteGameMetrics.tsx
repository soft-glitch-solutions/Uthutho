import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

interface RouteGameMetricsProps {
  fuel: number;
  cash: number;
  streak: number;
  streakPopping: boolean;
  active: boolean;
}

function FlameIcon({
  color,
  rotation,
  scale,
  yOffset,
}: {
  color: string;
  rotation: number;
  scale: number;
  yOffset: number;
}) {
  return (
    <View style={{ transform: [{ translateY: yOffset }, { rotate: `${rotation}deg` }, { scale }] }}>
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12.6 2.5C12.8 6.4 9.8 8.4 8.2 10.6C6.9 12.4 7.1 14.9 8.8 16.4C8.4 14.6 9.3 13 10.8 12C10.5 14.5 11.9 16.2 14.1 16.5C15.9 16.7 17.2 15.3 17.2 13.4C17.2 10.2 14.5 7.4 12.6 2.5Z"
          fill={color}
        />
        <Path
          d="M12 21.5C16.1 21.5 19.2 18.6 19.2 14.6C19.2 10.1 15.3 6.2 12.4 2.5C12.5 5.9 10.3 8.1 8.6 10.3C6.6 12.8 6.5 16.7 8.9 19.2C9.8 20.1 10.9 20.7 12 21.5Z"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

function RouteGameMetrics({ fuel, cash, streak, streakPopping, active }: RouteGameMetricsProps) {
  const [clock, setClock] = useState(0);

  useEffect(() => {
    if (!active) return;
    let frameId = 0;
    let lastPaint = 0;
    const paint = (time: number) => {
      if (time - lastPaint >= 1000 / 20) {
        lastPaint = time;
        setClock(time / 1000);
      }
      frameId = requestAnimationFrame(paint);
    };
    frameId = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frameId);
  }, [active]);

  const clampedFuel = Math.max(0, Math.min(100, fuel));
  const fuelColor =
    clampedFuel <= 20 ? '#ff6b72' : clampedFuel <= 40 ? '#f59e0b' : '#1ea2b1';
  const intensity = Math.min(1, Math.max(0, (streak - 1) / 5));
  const burning = streak >= 2;
  const pulseScale = burning
    ? 1 + Math.sin(clock * (7 + intensity * 7)) * (0.02 + intensity * 0.03)
    : 1;
  const flameRotation = burning
    ? Math.sin(clock * (11 + intensity * 8)) * (8 + intensity * 12)
    : 0;
  const flameScale = burning
    ? 1 + Math.abs(Math.cos(clock * 9)) * (0.14 + intensity * 0.18)
    : 1;

  return (
    <View style={styles.metricsBar}>
      <View style={[styles.metricCard, styles.fuelCard, { borderColor: fuelColor }]}>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: `${clampedFuel}%`,
            backgroundColor: fuelColor,
            opacity: 0.25,
          }}
        >
          <Svg
            viewBox="0 0 120 14"
            preserveAspectRatio="none"
            style={{
              position: 'absolute',
              top: -5,
              left: -4,
              right: -4,
              height: 8,
              transform: [{ translateX: Math.sin(clock * 4.5) * 3 }],
            }}
          >
            <Path
              d="M0,7 Q15,1 30,7 T60,7 T90,7 T120,7 L120,14 L0,14 Z"
              fill={fuelColor}
              fillOpacity={0.85}
            />
          </Svg>
        </View>
        <Text style={styles.metricLabel}>FUEL</Text>
        <Text style={[styles.metricValue, { color: clampedFuel <= 20 ? '#ff858b' : clampedFuel <= 40 ? '#fbbf24' : '#ffffff' }]}>
          {clampedFuel}%
        </Text>
      </View>

      <View style={styles.metricCard}>
        <Text style={styles.metricLabel}>CASH</Text>
        <Text style={[styles.metricValue, styles.cashValue]}>R{cash}</Text>
      </View>

      <View
        style={[
          styles.metricCard,
          burning && styles.streakBurning,
          { transform: [{ scale: streakPopping ? pulseScale * 1.1 : pulseScale }] },
        ]}
      >
        <Text style={styles.metricLabel}>
          {streak >= 4 ? 'BLAZING' : burning ? 'BURNING' : 'STREAK'}
        </Text>
        <View style={styles.streakRow}>
          <FlameIcon
            color={streak >= 3 ? '#fde047' : burning ? '#1ea2b1' : '#777777'}
            rotation={flameRotation}
            scale={flameScale}
            yOffset={burning ? -Math.abs(Math.sin(clock * 10)) * 1.5 : 0}
          />
          <Text
            style={[
              styles.metricValue,
              { color: streak >= 3 ? '#fde047' : burning ? '#67e8f9' : '#ffffff' },
            ]}
          >
            {streak}
          </Text>
        </View>
      </View>
    </View>
  );
}

export default React.memo(RouteGameMetrics);

const styles = StyleSheet.create({
  metricsBar: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#111111',
    borderWidth: 1.5,
    borderColor: '#222222',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 2,
  },
  fuelCard: {
    backgroundColor: '#0a1315',
  },
  streakBurning: {
    borderColor: '#1ea2b1',
    backgroundColor: '#141718',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: '#888888',
  },
  metricValue: {
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 24,
    letterSpacing: -0.5,
    color: '#ffffff',
  },
  cashValue: {
    color: '#1ea2b1',
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
});
