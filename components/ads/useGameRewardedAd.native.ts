import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdMobSdk } from './initializeAdMob.native';
import {
  initializeAdMob,
  isAdMobSupported,
  loadAdMobSdk,
} from './initializeAdMob.native';

export type GameAdAction =
  | 'detour'
  | 'fuel'
  | 'rush'
  | 'nextRoute'
  | 'adFreePass'
  | 'arcadeExtraLife'
  | 'arcadeExtraTime';
type RewardedAdInstance = ReturnType<
  AdMobSdk['RewardedAd']['createForAdRequest']
>;

const GAME_REWARDED_AD_UNIT_ID = 'ca-app-pub-1853756758292263/9151297983';

export function useGameRewardedAd(onAdError: (error: Error) => void) {
  const adsSupported = isAdMobSupported();
  const [activeAction, setActiveAction] = useState<GameAdAction | null>(null);
  const [adsAvailable, setAdsAvailable] = useState(adsSupported);
  const adRef = useRef<RewardedAdInstance | null>(null);
  const pendingRewardRef = useRef<(() => void) | null>(null);
  const activeActionRef = useRef<GameAdAction | null>(null);
  const showRequestedRef = useRef(false);
  const loadedRef = useRef(false);
  const loadingRef = useRef(false);
  const onAdErrorRef = useRef(onAdError);
  const loadAdRef = useRef<(() => void) | null>(null);
  const showLoadedAdRef = useRef<(() => void) | null>(null);
  onAdErrorRef.current = onAdError;

  useEffect(() => {
    if (!adsSupported) {
      pendingRewardRef.current = null;
      activeActionRef.current = null;
      showRequestedRef.current = false;
      loadedRef.current = false;
      loadingRef.current = false;
      setActiveAction(null);
      setAdsAvailable(false);
      return;
    }

    let active = true;
    const unsubscribe: Array<() => void> = [];

    const handleAdError = (error: unknown) => {
      const requestedByUser = pendingRewardRef.current !== null;
      const adError = error instanceof Error ? error : new Error(String(error));
      pendingRewardRef.current = null;
      activeActionRef.current = null;
      showRequestedRef.current = false;
      loadedRef.current = false;
      loadingRef.current = false;
      setActiveAction(null);

      if (requestedByUser) {
        onAdErrorRef.current(adError);
      } else {
        console.error('Could not load the game rewarded ad:', adError);
      }
    };

    void (async () => {
      const sdk = await loadAdMobSdk();
      if (!sdk) return;

      await initializeAdMob();
      if (!active) return;

      const adUnitId = __DEV__
        ? sdk.TestIds.REWARDED
        : GAME_REWARDED_AD_UNIT_ID;
      const ad = sdk.RewardedAd.createForAdRequest(adUnitId);
      adRef.current = ad;
      setAdsAvailable(true);

      const showLoadedAd = () => {
        if (
          !loadedRef.current ||
          !pendingRewardRef.current ||
          showRequestedRef.current
        ) {
          return;
        }

        showRequestedRef.current = true;
        void ad.show().catch(handleAdError);
      };
      showLoadedAdRef.current = showLoadedAd;

      unsubscribe.push(
        ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => {
          loadedRef.current = true;
          loadingRef.current = false;
          showLoadedAd();
        }),
        ad.addAdEventListener(
          sdk.RewardedAdEventType.EARNED_REWARD,
          () => {
            const grantReward = pendingRewardRef.current;
            pendingRewardRef.current = null;
            grantReward?.();
          }
        ),
        ad.addAdEventListener(sdk.AdEventType.CLOSED, () => {
          pendingRewardRef.current = null;
          activeActionRef.current = null;
          showRequestedRef.current = false;
          loadedRef.current = false;
          setActiveAction(null);
          loadAdRef.current?.();
        }),
        ad.addAdEventListener(sdk.AdEventType.ERROR, handleAdError)
      );

      loadAdRef.current = () => {
        if (!active || loadingRef.current) return;
        loadedRef.current = false;
        loadingRef.current = true;
        ad.load();
      };
      loadAdRef.current();
    })().catch((error: unknown) => {
      if (!active) return;
      setAdsAvailable(false);
      handleAdError(error);
    });

    return () => {
      active = false;
      unsubscribe.forEach((removeListener) => removeListener());
      adRef.current = null;
      loadAdRef.current = null;
      showLoadedAdRef.current = null;
    };
  }, [adsSupported]);

  const showRewardedAd = useCallback(
    (action: GameAdAction, onRewardEarned: () => void) => {
      if (!adsSupported || activeActionRef.current) return;

      activeActionRef.current = action;
      pendingRewardRef.current = onRewardEarned;
      showRequestedRef.current = false;
      setActiveAction(action);

      if (loadedRef.current) {
        showLoadedAdRef.current?.();
      } else if (!loadingRef.current) {
        loadAdRef.current?.();
      }
    },
    [adsSupported]
  );

  return {
    activeAction,
    adsAvailable: adsSupported && adsAvailable,
    showRewardedAd,
  };
}
