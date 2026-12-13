// RootLayout.tsx - UPDATED VERSION WITH WEB SUPPORT
import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SystemUI from 'expo-system-ui';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { SubscriptionProvider } from '../context/SubscriptionContext';
import { MapSkinProvider } from '../context/MapSkinContext';

import { WaitingProvider } from '../context/WaitingContext';
import { LanguageProvider } from '../context/LanguageContext';
import { supabase } from '../lib/supabase';
import NetworkGate from '@/components/NetworkGate';
import WebInstallBanner from '@/components/WebInstallBanner';
import { AppAlertHost } from '@/components/ui/AppAlert';

// Only import native modules on native platforms
let Linking: any = null;
let Notifications: any = null;

if (Platform.OS !== 'web') {
  Linking = require('expo-linking');

  if (Constants.executionEnvironment !== 'storeClient') {
    Notifications = require('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }
}

// Make sure this matches your app.json scheme
const DEEP_LINK_SCHEME = 'uthutho';

export default function RootLayout() {
  const router = useRouter();

  // Deep link handling for OAuth and password reset
  useEffect(() => {
    // Only setup deep linking on native platforms
    if (Platform.OS === 'web') {
      // For web, handle URL params directly
      const handleWebAuth = async () => {
        const url = window.location.href;
        if (url.includes('auth/callback')) {
          console.log('[Web] Processing OAuth callback');

          // Parse URL parameters
          const hashParams = new URLSearchParams(window.location.hash.substring(1));
          const searchParams = new URLSearchParams(window.location.search);

          const access_token = hashParams.get('access_token') || searchParams.get('access_token');
          const refresh_token = hashParams.get('refresh_token') || searchParams.get('refresh_token');
          const error_description = hashParams.get('error_description') || searchParams.get('error_description');

          if (error_description) {
            console.error('[Web] OAuth error:', error_description);
            router.replace('/auth');
            return;
          }

          if (access_token && refresh_token) {
            console.log('[Web] Setting session from tokens');
            const { error } = await supabase.auth.setSession({
              access_token,
              refresh_token,
            });

            if (error) {
              console.error('[Web] Error setting session:', error);
              router.replace('/auth');
              return;
            }

            console.log('[Web] OAuth successful, redirecting to home');
            router.replace('/(app)/(tabs)/home');
          }
        }
      };

      handleWebAuth();
      return;
    }

    // Native platform deep linking
    const handleDeepLink = async (url: string) => {
      console.log('[DeepLink] Handling URL:', url);

      try {
        // Handle OAuth callbacks
        if (url.includes('auth/callback')) {
          console.log('[DeepLink] Processing OAuth callback');

          // Parse URL parameters manually
          const urlObj = new URL(url);
          const hashParams = new URLSearchParams(urlObj.hash.substring(1));
          const searchParams = new URLSearchParams(urlObj.search);

          const access_token = hashParams.get('access_token') || searchParams.get('access_token');
          const refresh_token = hashParams.get('refresh_token') || searchParams.get('refresh_token');
          const error_description = hashParams.get('error_description') || searchParams.get('error_description');

          if (error_description) {
            console.error('[DeepLink] OAuth error:', error_description);
            router.replace('/auth');
            return;
          }

          if (access_token && refresh_token) {
            console.log('[DeepLink] Setting session from tokens');
            const { error } = await supabase.auth.setSession({
              access_token,
              refresh_token,
            });

            if (error) {
              console.error('[DeepLink] Error setting session:', error);
              router.replace('/auth');
              return;
            }

            console.log('[DeepLink] OAuth successful, redirecting to home');
            router.replace('/(app)/(tabs)/home');
            return;
          } else {
            console.log('[DeepLink] No tokens found in URL');
            router.replace('/auth');
          }
        }

        // Password reset flow
        if (url.includes('reset-password')) {
          const urlObj = new URL(url);
          const access_token =
            urlObj.searchParams.get('access_token') ||
            new URLSearchParams(urlObj.hash.replace('#', '')).get('access_token');
          const refresh_token =
            urlObj.searchParams.get('refresh_token') ||
            new URLSearchParams(urlObj.hash.replace('#', '')).get('refresh_token');

          if (access_token && refresh_token) {
            router.replace({
              pathname: '/reset-password',
              params: { access_token, refresh_token },
            });
          }
        }
      } catch (error) {
        console.error('[DeepLink] Error handling URL:', error);
        router.replace('/auth');
      }
    };

    if (Linking) {
      const subscription = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));

      // Handle initial URL when app is launched from a deep link
      Linking.getInitialURL().then((url) => {
        if (url) handleDeepLink(url);
      });

      return () => subscription.remove();
    }
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <MapSkinProvider>
          <SubscriptionProvider>
            <RootLayoutContent />
          </SubscriptionProvider>
        </MapSkinProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function RootLayoutContent() {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    if (Platform.OS !== 'web') {
      SystemUI.setBackgroundColorAsync(colors.background).catch((error) => {
        console.warn('Could not update the system background color:', error);
      });
    }
  }, [colors.background]);

  return (

    <WaitingProvider>
      <LanguageProvider>
        <NetworkGate>
          <WebInstallBanner />
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'fade',
              gestureEnabled: true,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="index" options={{ gestureEnabled: false }} />
            <Stack.Screen name="onboarding/index" options={{ gestureEnabled: false }} />
            <Stack.Screen name="confirmation/index" options={{ gestureEnabled: false }} />
            <Stack.Screen name="auth/index" options={{ gestureEnabled: false }} />
            <Stack.Screen name="reset-password" options={{ gestureEnabled: false }} />
            <Stack.Screen name="auth/callback" options={{ gestureEnabled: false }} />
            <Stack.Screen name="(app)" options={{ gestureEnabled: false }} />
          </Stack>
          <AppAlertHost />
        </NetworkGate>
      </LanguageProvider>
    </WaitingProvider>

  );
}