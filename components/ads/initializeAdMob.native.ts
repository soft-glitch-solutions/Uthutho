import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type AdMobSdk = typeof import('react-native-google-mobile-ads');

let sdkPromise: Promise<AdMobSdk> | null = null;
let initialization: Promise<unknown> | null = null;

export function isAdMobSupported(): boolean {
  const isExpoGo =
    Constants.executionEnvironment === 'storeClient' ||
    Constants.appOwnership === 'expo';

  return Platform.OS === 'android' && !isExpoGo;
}

export function loadAdMobSdk(): Promise<AdMobSdk | null> {
  if (!isAdMobSupported()) {
    return Promise.resolve(null);
  }

  if (!sdkPromise) {
    sdkPromise = import('react-native-google-mobile-ads').catch(
      (error: unknown) => {
        sdkPromise = null;
        throw error;
      }
    );
  }

  return sdkPromise;
}

export function initializeAdMob(): Promise<unknown | null> {
  if (!isAdMobSupported()) {
    return Promise.resolve(null);
  }

  if (!initialization) {
    initialization = loadAdMobSdk()
      .then((sdk) => {
        if (!sdk) return null;
        return sdk.default().initialize();
      })
      .catch((error: unknown) => {
        initialization = null;
        throw error;
      });
  }

  return initialization;
}
