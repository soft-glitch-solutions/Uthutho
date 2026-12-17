import React, { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useGameRewardedAd } from '@/components/ads/useGameRewardedAd';

export interface ArcadeMetric {
  label: string;
  value: string | number;
}

export function ArcadeShell({
  title,
  eyebrow,
  accent,
  children,
}: {
  title: string;
  eyebrow: string;
  accent: string;
  children: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to services"
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <ArrowLeft color="#f4f7f8" size={20} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={[styles.eyebrow, { color: accent }]}>{eyebrow}</Text>
            <Text style={styles.title}>{title}</Text>
          </View>
          <View style={[styles.accentMark, { backgroundColor: accent }]} />
        </View>
        {children}
      </View>
    </SafeAreaView>
  );
}

export function ArcadeHud({
  metrics,
  accent,
}: {
  metrics: ArcadeMetric[];
  accent: string;
}) {
  return (
    <View style={styles.metrics}>
      {metrics.map((metric, index) => (
        <React.Fragment key={metric.label}>
          {index > 0 ? <View style={styles.metricDivider} /> : null}
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>{metric.label}</Text>
            <Text style={[styles.metricValue, index === 0 ? { color: accent } : null]}>
              {metric.value}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

export function ArcadeReadyPanel({
  title,
  instructions,
  accent,
  onStart,
}: {
  title: string;
  instructions: string;
  accent: string;
  onStart: () => void;
}) {
  return (
    <View style={styles.overlay}>
      <View style={styles.panel}>
        <Text style={[styles.panelEyebrow, { color: accent }]}>READY WHEN YOU ARE</Text>
        <Text style={styles.panelTitle}>{title}</Text>
        <Text style={styles.panelCopy}>{instructions}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onStart}
          style={[styles.primaryButton, { backgroundColor: accent }]}
        >
          <Text style={styles.primaryButtonText}>START GAME</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ArcadeGameOver({
  title = 'GAME OVER',
  score,
  bestScore,
  summary,
  accent,
  retryLabel = 'PLAY AGAIN',
  rewardLabel,
  rewardUsed,
  adsAvailable,
  adLoading,
  adMessage,
  onRetry,
  onWatchAd,
}: {
  title?: string;
  score: number;
  bestScore: number;
  summary: string;
  accent: string;
  retryLabel?: string;
  rewardLabel?: string;
  rewardUsed?: boolean;
  adsAvailable: boolean;
  adLoading: boolean;
  adMessage: string | null;
  onRetry: () => void;
  onWatchAd?: () => void;
}) {
  return (
    <View style={styles.overlay}>
      <View style={styles.panel}>
        <Text style={[styles.panelEyebrow, { color: accent }]}>RUN COMPLETE</Text>
        <Text style={styles.panelTitle}>{title}</Text>
        <Text style={styles.panelCopy}>{summary}</Text>
        <View style={styles.finalScores}>
          <View>
            <Text style={styles.metricLabel}>SCORE</Text>
            <Text style={[styles.finalScore, { color: accent }]}>{score}</Text>
          </View>
          <View style={styles.finalDivider} />
          <View>
            <Text style={styles.metricLabel}>BEST</Text>
            <Text style={styles.finalScore}>{bestScore}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={[styles.primaryButton, { backgroundColor: accent }]}
        >
          <Text style={styles.primaryButtonText}>{retryLabel}</Text>
        </Pressable>
        {adsAvailable && onWatchAd && rewardLabel && !rewardUsed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={rewardLabel}
            disabled={adLoading}
            onPress={onWatchAd}
            style={[styles.rewardButton, adLoading ? styles.disabledButton : null]}
          >
            <Text style={styles.rewardButtonText}>
              {adLoading ? 'LOADING REWARDED AD…' : rewardLabel}
            </Text>
          </Pressable>
        ) : null}
        {rewardUsed ? <Text style={styles.rewardUsed}>REWARDED CONTINUE USED</Text> : null}
        {adMessage ? <Text style={styles.adMessage}>{adMessage}</Text> : null}
      </View>
    </View>
  );
}

export function useArcadeRewardedAd() {
  const [adMessage, setAdMessage] = useState<string | null>(null);
  const onAdError = useCallback((error: Error) => {
    console.error('Arcade rewarded ad failed:', error);
    setAdMessage('Rewarded ad unavailable. Please try again later.');
  }, []);
  const ad = useGameRewardedAd(onAdError);
  const clearAdMessage = useCallback(() => setAdMessage(null), []);

  return { ...ad, adMessage, clearAdMessage };
}

export function useArcadeBestScore(storageKey: string, score: number) {
  const [bestScore, setBestScore] = useState(0);
  const [storageLoaded, setStorageLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey)
      .then((savedValue) => {
        if (!active || savedValue === null) return;
        const savedScore = Number(savedValue);
        if (Number.isFinite(savedScore) && savedScore > 0) setBestScore(savedScore);
      })
      .catch((error: unknown) => {
        if (active) console.error('Could not load arcade best score:', error);
      })
      .finally(() => {
        if (active) setStorageLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (!storageLoaded || score <= bestScore) return;
    setBestScore(score);
    AsyncStorage.setItem(storageKey, String(score)).catch((error: unknown) => {
      console.error('Could not save arcade best score:', error);
    });
  }, [bestScore, score, storageKey, storageLoaded]);

  return bestScore;
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#070a0d',
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    flex: 1,
    maxWidth: 520,
    paddingHorizontal: 18,
    paddingTop: 10,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 13,
    marginBottom: 15,
  },
  backButton: {
    alignItems: 'center',
    backgroundColor: '#10161b',
    borderColor: '#26323a',
    borderRadius: 14,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 2,
  },
  title: {
    color: '#f4f7f8',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  accentMark: {
    borderRadius: 5,
    height: 10,
    width: 10,
  },
  metrics: {
    alignItems: 'center',
    backgroundColor: '#10161b',
    borderColor: '#202a31',
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 13,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  metricLabel: {
    color: '#8b9aa3',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  metricValue: {
    color: '#f4f7f8',
    fontSize: 18,
    fontWeight: '900',
    minHeight: 21,
  },
  metricDivider: {
    backgroundColor: '#27323a',
    height: 30,
    marginHorizontal: 10,
    width: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: 'rgba(5, 8, 10, 0.76)',
    justifyContent: 'center',
    padding: 18,
    zIndex: 2,
  },
  panel: {
    alignItems: 'center',
    backgroundColor: 'rgba(16, 22, 27, 0.98)',
    borderColor: '#2a3740',
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 340,
    padding: 22,
    width: '100%',
  },
  panelEyebrow: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.8,
  },
  panelTitle: {
    color: '#f4f7f8',
    fontSize: 25,
    fontWeight: '900',
    marginTop: 9,
    textAlign: 'center',
  },
  panelCopy: {
    color: '#8b9aa3',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    textAlign: 'center',
  },
  finalScores: {
    alignItems: 'center',
    backgroundColor: '#0c1217',
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    marginTop: 16,
    padding: 12,
    width: '100%',
  },
  finalScore: {
    color: '#f4f7f8',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  finalDivider: {
    backgroundColor: '#27323a',
    height: 34,
    width: 1,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 12,
    justifyContent: 'center',
    marginTop: 17,
    minHeight: 48,
    paddingHorizontal: 20,
    width: '100%',
  },
  primaryButtonText: {
    color: '#071014',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  rewardButton: {
    alignItems: 'center',
    backgroundColor: '#16252e',
    borderColor: '#2f5263',
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 9,
    minHeight: 45,
    paddingHorizontal: 14,
    width: '100%',
  },
  rewardButtonText: {
    color: '#b5e7ff',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  disabledButton: {
    opacity: 0.65,
  },
  rewardUsed: {
    color: '#758794',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 12,
  },
  adMessage: {
    color: '#ff9c91',
    fontSize: 11,
    marginTop: 10,
    textAlign: 'center',
  },
});
