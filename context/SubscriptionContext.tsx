import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import Purchases, {
  CustomerInfo,
  PurchasesOfferings,
  PurchasesPackage,
} from 'react-native-purchases';
import { supabase } from '@/lib/supabase';

export const AD_FREE_ENTITLEMENT = 'ad_free';

interface SubscriptionContextValue {
  isAdFree: boolean;
  isConfigured: boolean;
  isLoading: boolean;
  isPurchasing: boolean;
  isRestoring: boolean;
  monthlyPackage: PurchasesPackage | null;
  purchase: (packageToPurchase: PurchasesPackage) => Promise<CustomerInfo>;
  restore: () => Promise<CustomerInfo>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

function getRevenueCatApiKey() {
  if (__DEV__ && process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY) {
    return process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
  }

  if (Platform.OS === 'ios') {
    return process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
  }

  if (Platform.OS === 'android') {
    return process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
  }

  return undefined;
}

export function SubscriptionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [offerings, setOfferings] = useState<PurchasesOfferings | null>(null);
  const [isConfigured, setIsConfigured] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    let mounted = true;
    let customerInfoListener:
      | ((info: CustomerInfo) => void)
      | undefined;
    let authSubscription:
      | ReturnType<typeof supabase.auth.onAuthStateChange>['data']['subscription']
      | undefined;

    const syncRevenueCatUser = async (userId: string | null) => {
      if (!(await Purchases.isConfigured())) return;

      const currentAppUserId = await Purchases.getAppUserID();
      let info: CustomerInfo;

      if (userId && currentAppUserId !== userId) {
        const loginResult = await Purchases.logIn(userId);
        info = loginResult.customerInfo;
      } else if (
        !userId &&
        currentAppUserId &&
        !currentAppUserId.startsWith('$RCAnonymousID')
      ) {
        info = await Purchases.logOut();
      } else {
        info = await Purchases.getCustomerInfo();
      }

      if (mounted) setCustomerInfo(info);
    };

    const initialize = async () => {
      if (Platform.OS === 'web') {
        setIsLoading(false);
        return;
      }

      try {
        const apiKey = getRevenueCatApiKey();
        if (!apiKey) {
          console.warn('[RevenueCat] Public API key is not configured.');
          return;
        }

        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        if (!(await Purchases.isConfigured())) {
          Purchases.setLogLevel(__DEV__ ? Purchases.LOG_LEVEL.DEBUG : Purchases.LOG_LEVEL.ERROR);
          Purchases.configure({
            apiKey,
            ...(session?.user.id ? { appUserID: session.user.id } : {}),
          });
        } else if (session?.user.id) {
          await syncRevenueCatUser(session.user.id);
        }

        if (!mounted) return;
        setIsConfigured(true);

        customerInfoListener = (info) => {
          if (mounted) setCustomerInfo(info);
        };
        Purchases.addCustomerInfoUpdateListener(customerInfoListener);

        const [info, currentOfferings] = await Promise.all([
          Purchases.getCustomerInfo(),
          Purchases.getOfferings(),
        ]);
        if (mounted) {
          setCustomerInfo(info);
          setOfferings(currentOfferings);
        }

        const authResult = supabase.auth.onAuthStateChange((_event, nextSession) => {
          void Promise.resolve()
            .then(() => syncRevenueCatUser(nextSession?.user.id ?? null))
            .catch((error) => {
              console.error('[RevenueCat] Could not update the signed-in customer:', error);
            });
        });
        authSubscription = authResult.data.subscription;
      } catch (error) {
        console.error('[RevenueCat] Initialization failed:', error);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void initialize();

    return () => {
      mounted = false;
      if (customerInfoListener) {
        Purchases.removeCustomerInfoUpdateListener(customerInfoListener);
      }
      authSubscription?.unsubscribe();
    };
  }, []);

  const monthlyPackage = useMemo(() => {
    const packages = offerings?.current?.availablePackages ?? [];
    return (
      packages.find(
        (item) =>
          item.packageType === Purchases.PACKAGE_TYPE.MONTHLY ||
          item.identifier === '$rc_monthly',
      ) ?? null
    );
  }, [offerings]);

  const purchase = useCallback(
    async (packageToPurchase: PurchasesPackage) => {
      setIsPurchasing(true);
      try {
        const result = await Purchases.purchasePackage(packageToPurchase);
        setCustomerInfo(result.customerInfo);
        return result.customerInfo;
      } finally {
        setIsPurchasing(false);
      }
    },
    [],
  );

  const restore = useCallback(async () => {
    setIsRestoring(true);
    try {
      const info = await Purchases.restorePurchases();
      setCustomerInfo(info);
      return info;
    } finally {
      setIsRestoring(false);
    }
  }, []);

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      isAdFree:
        customerInfo?.entitlements.active[AD_FREE_ENTITLEMENT] !== undefined,
      isConfigured,
      isLoading,
      isPurchasing,
      isRestoring,
      monthlyPackage,
      purchase,
      restore,
    }),
    [
      customerInfo,
      isConfigured,
      isLoading,
      isPurchasing,
      isRestoring,
      monthlyPackage,
      purchase,
      restore,
    ],
  );

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within SubscriptionProvider.');
  }
  return context;
}
