import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AdMobSdk } from './initializeAdMob.native';
import {
  initializeAdMob,
  isAdMobSupported,
  loadAdMobSdk,
} from './initializeAdMob.native';

const DEVELOPMENT_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';
const productionBannerId = process.env.EXPO_PUBLIC_ADMOB_FEED_BANNER_ID;
let warnedMissingProductionId = false;

export default function FeedAdBanner() {
  const [adsSdk, setAdsSdk] = useState<AdMobSdk | null>(null);
  const adUnitId = __DEV__ ? DEVELOPMENT_BANNER_ID : productionBannerId;
  const adsSupported = isAdMobSupported();

  useEffect(() => {
    if (!adsSupported || !adUnitId) return;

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
  }, [adUnitId, adsSupported]);

  if (!adsSupported) return null;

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
    <View style={styles.container}>
      <Text style={styles.label}>Sponsored</Text>
      <BannerAd
        unitId={adUnitId}
        size={adsSdk.BannerAdSize.LARGE_BANNER}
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
  label: {
    alignSelf: 'flex-start',
    color: '#8b8b8b',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
});
