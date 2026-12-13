import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

const AD_FREE_PASS_STORAGE_KEY = '@uthutho/ad-free-pass-expires-at-v1';
const AD_FREE_PASS_DURATION_MS = 24 * 60 * 60 * 1000;

interface SubscriptionContextValue {
  isAdFree: boolean;
  isLoading: boolean;
  passExpiresAt: number | null;
  remainingPassMs: number;
  grantAdFreePass: () => Promise<void>;
  disableAdFreePass: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: React.PropsWithChildren) {
  const [passExpiresAt, setPassExpiresAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const passExpiresAtRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    const restorePass = async () => {
      try {
        const storedExpiry = await AsyncStorage.getItem(AD_FREE_PASS_STORAGE_KEY);
        const expiry = storedExpiry ? Number(storedExpiry) : null;

        if (expiry !== null && Number.isFinite(expiry) && expiry > Date.now()) {
          passExpiresAtRef.current = expiry;
          if (active) setPassExpiresAt(expiry);
        } else if (storedExpiry) {
          await AsyncStorage.removeItem(AD_FREE_PASS_STORAGE_KEY);
        }
      } catch (error) {
        console.error('Could not restore the ad-free pass:', error);
      } finally {
        if (active) {
          setNow(Date.now());
          setIsLoading(false);
        }
      }
    };

    void restorePass();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const refreshClock = () => setNow(Date.now());
    const appStateSubscription = AppState.addEventListener('change', refreshClock);
    const interval = setInterval(refreshClock, 60_000);

    return () => {
      appStateSubscription.remove();
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!passExpiresAt || passExpiresAt > now) return;
    passExpiresAtRef.current = null;
    setPassExpiresAt(null);
    void AsyncStorage.removeItem(AD_FREE_PASS_STORAGE_KEY).catch((error) => {
      console.error('Could not clear the expired ad-free pass:', error);
    });
  }, [now, passExpiresAt]);

  const grantAdFreePass = useCallback(async () => {
    if (passExpiresAtRef.current && passExpiresAtRef.current > Date.now()) {
      throw new Error('Your ad-free pass is already active.');
    }

    const expiry = Date.now() + AD_FREE_PASS_DURATION_MS;
    await AsyncStorage.setItem(AD_FREE_PASS_STORAGE_KEY, String(expiry));
    passExpiresAtRef.current = expiry;
    setPassExpiresAt(expiry);
    setNow(Date.now());
  }, []);

  const disableAdFreePass = useCallback(async () => {
    await AsyncStorage.removeItem(AD_FREE_PASS_STORAGE_KEY);
    passExpiresAtRef.current = null;
    setPassExpiresAt(null);
    setNow(Date.now());
  }, []);

  const value = useMemo(() => {
    const remainingPassMs = Math.max(0, (passExpiresAt ?? 0) - now);
    return {
      isAdFree: remainingPassMs > 0,
      isLoading,
      passExpiresAt,
      remainingPassMs,
      grantAdFreePass,
      disableAdFreePass,
    };
  }, [disableAdFreePass, grantAdFreePass, isLoading, now, passExpiresAt]);

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a SubscriptionProvider.');
  }
  return context;
}