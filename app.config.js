require('dotenv/config');

module.exports = ({ config }) => {
  const googleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const googlePlacesApiKey = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY || googleMapsApiKey;

  if (process.env.EAS_BUILD_PLATFORM === 'android' && !googleMapsApiKey) {
    throw new Error(
      'GOOGLE_MAPS_ANDROID_API_KEY must be configured in the selected EAS environment.'
    );
  }

  const android = config.android || {};
  const androidConfig = android.config || {};

  return {
    ...config,
    extra: {
      ...(config.extra || {}),
      ...(googlePlacesApiKey ? { googlePlacesApiKey } : {}),
    },
    android: {
      ...android,
      config: {
        ...androidConfig,
        ...(googleMapsApiKey
          ? {
              googleMaps: {
                ...androidConfig.googleMaps,
                apiKey: googleMapsApiKey,
              },
            }
          : {}),
      },
    },
  };
};
