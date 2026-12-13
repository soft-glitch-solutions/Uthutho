import React from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BadgeCheck, ShieldOff, Sparkles } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { useGameRewardedAd } from '@/components/ads/useGameRewardedAd';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


const formatRemainingTime = (milliseconds: number) => {
  const totalMinutes = Math.ceil(milliseconds / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
};

export function AdFreeBanner() {
  const { colors } = useTheme();
  const { isAdFree, isLoading, remainingPassMs, grantAdFreePass } = useSubscription();
  const isAndroid = Platform.OS === 'android';

  const handleAdError = (error: Error) => {
    Alert.alert(
      'Video unavailable',
      error.message || 'The rewarded video could not be played. Please try again later.',
    );
  };
  const {
    activeAction,
    adsAvailable,
    showRewardedAd,
  } = useGameRewardedAd(handleAdError);
  const isOpeningVideo = activeAction === 'adFreePass';

  const handleWatchAd = () => {
    showRewardedAd('adFreePass', () => {
      void grantAdFreePass()
        .then(() => {
          Alert.alert(
            'Ad-free pass activated',
            'You have 24 hours without ads. Thanks for supporting Uthutho.',
          );
        })
        .catch((error: unknown) => {
          console.error('Could not activate the ad-free pass:', error);
          Alert.alert(
            'Could not activate pass',
            'The video completed, but the pass could not be saved. Please try again.',
          );
        });
    });
  };

  const description = isLoading
    ? 'Checking your ad-free pass…'
    : isAdFree
      ? `Enjoy an ad-free experience for ${formatRemainingTime(remainingPassMs)}.`
      : isAndroid
        ? 'Watch one short rewarded video to get 24 hours without ads.'
        : 'Rewarded ad-free passes are available in the Android app.';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
      testID="ad-free-subscription-banner"
    >
      <View style={styles.copy}>
        <View style={[styles.iconWrap, { backgroundColor: `${colors.primary}20` }]}>
          {isAdFree ? (
            <BadgeCheck size={21} color={colors.primary} />
          ) : (
            <ShieldOff size={21} color={colors.primary} />
          )}
        </View>
        <View style={styles.textBlock}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: colors.text }]}>
              {isAdFree ? 'Ad-free pass active' : 'Go ad-free'}
            </Text>
            {!isAdFree && <Sparkles size={15} color={colors.primary} />}
          </View>
          <Text style={[styles.description, { color: '#a9b2b3' }]}>
            {description}
          </Text>
        </View>
      </View>

      {!isAdFree && isAndroid && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Watch one rewarded video for 24 hours ad-free"
          disabled={!adsAvailable || isLoading || isOpeningVideo}
          onPress={handleWatchAd}
          style={[
            styles.subscribeButton,
            { backgroundColor: colors.primary },
            (!adsAvailable || isLoading || isOpeningVideo) && styles.disabledButton,
          ]}
          testID="watch-ad-free-video-button"
        >
          {isOpeningVideo ? (
            <View style={styles.loadingButtonContent}>
              <ActivityIndicator size="small" color="#ffffff" />
              <Text style={styles.subscribeButtonText}>Loading video…</Text>
            </View>
          ) : (
            <Text style={styles.subscribeButtonText}>
              {isLoading
                ? 'Checking pass…'
                : adsAvailable
                  ? 'Watch 1 video · 24 hours ad-free'
                  : 'Video unavailable in this build'}
            </Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 18,
    marginHorizontal: 24,
    marginBottom: 24,
    padding: 16,
  },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
  },
  subscribeButton: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    paddingHorizontal: 16,
  },
  disabledButton: {
    opacity: 0.55,
  },
  subscribeButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  loadingButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
