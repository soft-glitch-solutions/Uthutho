require('dotenv/config');

module.exports = ({ config }) => {
  const googleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

  if (process.env.EAS_BUILD_PLATFORM === 'android' && !googleMapsApiKey) {
    throw new Error(
      'GOOGLE_MAPS_ANDROID_API_KEY must be configured in the selected EAS environment.'
    );
  }

  const android = config.android || {};
  const androidConfig = android.config || {};

  return {
    ...config,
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
