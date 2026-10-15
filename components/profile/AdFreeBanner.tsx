import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BadgeCheck, ShieldOff, Sparkles } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';
import { useSubscription } from '@/context/SubscriptionContext';

export function AdFreeBanner() {
  const { colors } = useTheme();
  const {
    isAdFree,
    isConfigured,
    isLoading,
    isPurchasing,
    isRestoring,
    monthlyPackage,
    purchase,
    restore,
  } = useSubscription();

  const isWeb = Platform.OS === 'web';
  const price = monthlyPackage?.product.priceString;

  const handlePurchase = async () => {
    if (!monthlyPackage) return;
    try {
      await purchase(monthlyPackage);
    } catch (error) {
      if ((error as { userCancelled?: boolean })?.userCancelled) return;
      Alert.alert(
        'Purchase unavailable',
        error instanceof Error
          ? error.message
          : 'Please try again in a moment.',
      );
    }
  };

  const handleRestore = async () => {
    try {
      const info = await restore();
      if (!info.entitlements.active.ad_free) {
        Alert.alert(
          'No subscription found',
          'There is no active ad-free subscription to restore for this store account.',
        );
      }
    } catch (error) {
      Alert.alert(
        'Restore failed',
        error instanceof Error
          ? error.message
          : 'Please try restoring your subscription again.',
      );
    }
  };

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
              {isAdFree ? 'Ad-free is active' : 'Go ad-free'}
            </Text>
            {!isAdFree && <Sparkles size={15} color={colors.primary} />}
          </View>
          <Text style={[styles.description, { color: '#a9b2b3' }]}>
            {isAdFree
              ? 'Your feed is clear of ads. Thanks for supporting Uthutho.'
              : isWeb
                ? 'Subscribe in the Uthutho app for iOS or Android.'
                : isLoading
                  ? 'Checking the monthly plan…'
                  : price
                    ? `${price} per month · No ads in your feed`
                    : 'A monthly ad-free plan is not available right now.'}
          </Text>
        </View>
      </View>

      {!isAdFree && !isWeb && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={
            price ? `Subscribe for ${price} per month` : 'Ad-free plan unavailable'
          }
          disabled={!isConfigured || !monthlyPackage || isLoading || isPurchasing}
          onPress={handlePurchase}
          style={[
            styles.subscribeButton,
            { backgroundColor: colors.primary },
            (!isConfigured || !monthlyPackage || isLoading || isPurchasing) &&
              styles.disabledButton,
          ]}
          testID="subscribe-ad-free-button"
        >
          {isPurchasing ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Text style={styles.subscribeButtonText}>
              {isLoading
                ? 'Loading'
                : price
                  ? `Subscribe · ${price}/mo`
                  : 'Unavailable'}
            </Text>
          )}
        </TouchableOpacity>
      )}

      {!isAdFree && !isWeb && price && (
        <Text style={[styles.renewalNote, { color: '#7f8a8b' }]}>
          Renews monthly. Cancel anytime in your store settings.
        </Text>
      )}

      {!isAdFree && !isWeb && isConfigured && (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={isRestoring || isLoading}
          onPress={handleRestore}
          style={styles.restoreButton}
          testID="restore-ad-free-button"
        >
          {isRestoring ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={[styles.restoreText, { color: colors.primary }]}>
              Restore purchases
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
  renewalNote: {
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 8,
  },
  restoreButton: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  restoreText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
