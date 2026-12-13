import type { GameAdAction } from './useGameRewardedAd.native';

export function useGameRewardedAd(_onAdError: (error: Error) => void) {
  return {
    activeAction: null,
    adsAvailable: false,
    showRewardedAd: (_action: GameAdAction, _onRewardEarned: () => void) => {},
  };
}
