import React, { useEffect, useRef } from 'react';
import { useTheme } from '@/context/ThemeContext';

const ADSENSE_CLIENT_ID = 'ca-pub-1853756758292263';
const ADSENSE_SLOT_ID = '3917169982';
const ADSENSE_SCRIPT_ID = 'uthutho-adsense-script';

type AdsenseWindow = Window & {
  adsbygoogle?: Array<Record<string, unknown>>;
};

export default function NativeAdWeb() {
  const { colors } = useTheme();
  const slotRef = useRef<HTMLElement | null>(null);
  const requestStarted = useRef(false);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof document === 'undefined' ||
      requestStarted.current
    ) {
      return;
    }

    requestStarted.current = true;

    let script = document.getElementById(
      ADSENSE_SCRIPT_ID,
    ) as HTMLScriptElement | null;

    if (!script) {
      script = document.createElement('script');
      script.id = ADSENSE_SCRIPT_ID;
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`;
      script.crossOrigin = 'anonymous';
      document.head.appendChild(script);
    }

    const adsenseWindow = window as AdsenseWindow;
    adsenseWindow.adsbygoogle = adsenseWindow.adsbygoogle || [];

    window.requestAnimationFrame(() => {
      if (!slotRef.current || slotRef.current.getBoundingClientRect().width === 0) {
        return;
      }

      try {
        adsenseWindow.adsbygoogle?.push({});
      } catch (error) {
        console.warn('[AdSense] Could not request the feed banner.', error);
      }
    });
  }, []);

  return React.createElement(
    'div',
    {
      'data-testid': 'adsense-feed-banner',
      'aria-label': 'Advertisement',
      style: {
        width: '100%',
        maxWidth: 360,
        minHeight: 76,
        margin: '12px auto',
        padding: '6px 8px',
        boxSizing: 'border-box',
        borderRadius: 10,
        backgroundColor: colors.card,
      },
    },
    React.createElement(
      'div',
      {
        style: {
          marginBottom: 2,
          color: colors.text,
          fontSize: 10,
          opacity: 0.65,
        },
      },
      'Advertisement',
    ),
    React.createElement('ins', {
      ref: slotRef,
      className: 'adsbygoogle',
      style: {
        display: 'block',
        width: '100%',
        minHeight: 50,
      },
      'data-ad-client': ADSENSE_CLIENT_ID,
      'data-ad-slot': ADSENSE_SLOT_ID,
      'data-ad-format': 'horizontal',
      'data-full-width-responsive': 'true',
    } as any),
  );
}
