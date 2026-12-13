import React, { useEffect, useState } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import type { FeedAdBannerProps } from './FeedAdBanner.types';
import type { AdMobSdk } from './initializeAdMob.native';
import {
  initializeAdMob,
  isAdMobSupported,
  loadAdMobSdk,
} from './initializeAdMob.native';
import { useSubscription } from '@/context/SubscriptionContext';

const DEVELOPMENT_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';
const productionBannerId = process.env.EXPO_PUBLIC_ADMOB_FEED_BANNER_ID;
let warnedMissingProductionId = false;

export default function FeedAdBanner({
  containerStyle,
  integrated = false,
  size = 'large',
  width,
}: FeedAdBannerProps) {
  const { isAdFree, isLoading } = useSubscription();
  const [adsSdk, setAdsSdk] = useState<AdMobSdk | null>(null);
  const adUnitId = __DEV__ ? DEVELOPMENT_BANNER_ID : productionBannerId;
  const adsSupported = isAdMobSupported();

  useEffect(() => {
    if (!adsSupported || isAdFree || isLoading || !adUnitId) return;

    let active = true;
    loadAdMobSdk()
      .then(async (sdk) => {
        if (!sdk) return;
        await initializeAdMob();
        if (active) setAdsSdk(sdk);
      })
      .catch((error: unknown) => {
        console.error('Could not initialize AdMob for the feed:', error);
      });

    return () => {
      active = false;
    };
  }, [adUnitId, adsSupported, isAdFree, isLoading]);

  if (!adsSupported || isAdFree || isLoading) return null;

  if (!adUnitId) {
    if (!warnedMissingProductionId) {
      warnedMissingProductionId = true;
      console.warn('Set EXPO_PUBLIC_ADMOB_FEED_BANNER_ID to enable production feed ads.');
    }
    return null;
  }

  const BannerAd = adsSdk?.BannerAd;
  if (!BannerAd || !adsSdk) return null;

  return (
    <View
      style={[
        styles.container,
        size === 'small' && styles.smallContainer,
        integrated && styles.integratedContainer,
        integrated && size === 'small' && styles.integratedSmallContainer,
        containerStyle,
      ]}
    >
      <Text
        style={[
          styles.label,
          size === 'small' && styles.smallLabel,
          integrated && styles.integratedLabel,
        ]}
      >
        Sponsored
      </Text>
      <BannerAd
        unitId={adUnitId}
        size={
          size === 'small'
            ? adsSdk.BannerAdSize.ANCHORED_ADAPTIVE_BANNER
            : adsSdk.BannerAdSize.LARGE_BANNER
        }
        width={size === 'small' ? width ?? Dimensions.get('window').width - 48 : undefined}
        onAdFailedToLoad={(error) => console.warn('Feed banner failed to load:', error)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
    minHeight: 112,
  },
  integratedContainer: {
    marginHorizontal: 0,
    marginTop: 0,
    marginBottom: 0,
    minHeight: 136,
    paddingTop: 12,
    paddingBottom: 8,
  },
  smallContainer: {
    minHeight: 70,
    marginTop: 8,
    marginBottom: 8,
  },
  integratedSmallContainer: {
    minHeight: 62,
    paddingTop: 4,
    paddingBottom: 4,
  },
  label: {
    alignSelf: 'flex-start',
    color: '#8b8b8b',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  smallLabel: {
    alignSelf: 'center',
  },
  integratedLabel: {
    marginHorizontal: 14,
  },
});
