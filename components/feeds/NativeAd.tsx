import React from 'react';

// The feed currently has a web-only ad placeholder. Keep native feed rendering
// safe until a native ad provider is configured for iOS and Android.
export default function NativeAd() {
  return null;
}
