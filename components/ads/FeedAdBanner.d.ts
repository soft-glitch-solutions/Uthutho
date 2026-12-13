declare module '@/components/ads/FeedAdBanner' {
  import type { ComponentType } from 'react';

  const FeedAdBanner: ComponentType<
    import('./FeedAdBanner.types').FeedAdBannerProps
  >;
  export default FeedAdBanner;
}
