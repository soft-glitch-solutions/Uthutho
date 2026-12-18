import { Tabs } from 'expo-router';
import { House, User, Rss, Gamepad2, WalletCards, Search, Map } from 'lucide-react-native';
import { View, Text, Dimensions, Pressable, Image, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  interpolate,
  Extrapolate,
  FadeIn,
  FadeInUp,
  ZoomIn,
  BounceIn,
  SlideInLeft,
} from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useNotifications } from '../../../hook/useNotifications';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LoginStreakPopup } from '@/components/LoginStreakTracker';
import { useRouter, useNavigation } from 'expo-router';
import { gifPrefetchService } from '@/services/gifPrefetchService';
import { TutorialProvider, useTutorial } from '@/context/TutorialContext';
import AppTutorial, { shouldShowTutorial } from '@/components/AppTutorial';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const IS_SMALL_SCREEN = SCREEN_HEIGHT < 700;
const TAB_COUNT = 4;
const TAB_BAR_MARGIN = IS_SMALL_SCREEN ? 12 : 20;
const TAB_BAR_WIDTH = SCREEN_WIDTH - (TAB_BAR_MARGIN * 2);

// Check if desktop
const isDesktop = SCREEN_WIDTH >= 1024;

// GifPrefetchService is now imported from @/services/gifPrefetchService

// Animated Components
const AnimatedView = Animated.createAnimatedComponent(View);
const AnimatedText = Animated.createAnimatedComponent(Text);

// Floating Background Indicator for Mobile
const FloatingBackground = ({ activeIndex, colors }) => {
  const translateX = useSharedValue(0);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateX: translateX.value },
        { scale: scale.value }
      ],
    };
  });

  useEffect(() => {
    const tabWidth = TAB_BAR_WIDTH / TAB_COUNT;
    translateX.value = withSpring(activeIndex * tabWidth, {
      damping: 15,
      stiffness: 120,
      mass: 0.8,
    });
  }, [activeIndex]);

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 0,
          width: TAB_BAR_WIDTH / TAB_COUNT,
          height: IS_SMALL_SCREEN ? 65 : 70,
          backgroundColor: colors.primary,
          borderRadius: 16,
          shadowColor: colors.primary,
          shadowOffset: {
            width: 0,
            height: 6,
          },
          shadowOpacity: 0.3,
          shadowRadius: 12,
          elevation: 12,
          zIndex: 0,
        },
        animatedStyle,
      ]}
    />
  );
};

// Animated Tab Icon with Floating Effect for Mobile
const FloatingTabIcon = ({ color, size, focused, children, notificationCount = 0, index, colors }) => {
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const iconAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateY: translateY.value },
        { scale: scale.value }
      ],
      opacity: opacity.value,
    };
  });

  const badgeAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        {
          scale: interpolate(
            translateY.value,
            [0, -8],
            [0.8, 1.2],
            Extrapolate.CLAMP
          )
        }
      ],
    };
  });

  useEffect(() => {
    if (focused) {
      translateY.value = withSpring(-8, {
        damping: 12,
        stiffness: 140,
        mass: 0.7,
      });
      scale.value = withSpring(1.2, {
        damping: 12,
        stiffness: 140,
        mass: 0.7,
      });
    } else {
      translateY.value = withSpring(0, {
        damping: 12,
        stiffness: 140,
        mass: 0.7,
      });
      scale.value = withSpring(1, {
        damping: 12,
        stiffness: 140,
        mass: 0.7,
      });
    }
  }, [focused, index]);

  return (
    <AnimatedView style={{ position: 'relative', alignItems: 'center' }}>
      <AnimatedView style={iconAnimatedStyle}>
        {children}
      </AnimatedView>

      {notificationCount > 0 && (
        <AnimatedView
          style={[
            {
              position: 'absolute',
              top: -6,
              right: -8,
              backgroundColor: '#ef4444',
              borderRadius: 10,
              minWidth: 18,
              height: 18,
              justifyContent: 'center',
              alignItems: 'center',
              borderWidth: 2,
              borderColor: colors.background,
              zIndex: 10,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.3,
              shadowRadius: 3,
              elevation: 4,
            },
            badgeAnimatedStyle
          ]}
        >
          <Text style={{ color: 'white', fontSize: 9, fontWeight: 'bold' }}>
            {notificationCount > 9 ? '9+' : notificationCount}
          </Text>
        </AnimatedView>
      )}
    </AnimatedView>
  );
};

// Desktop Top Navigation Bar
const DesktopTopNavBar = ({ state, descriptors, navigation, colors, unreadCount }) => {
  const router = useRouter();
  const openSidebar = () => {
    navigation.toggleDrawer();
  };

  return (
    <AnimatedView
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 60,
        backgroundColor: colors.card || 'rgba(30, 30, 30, 0.95)',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        shadowColor: '#000',
        shadowOffset: {
          width: 0,
          height: 2,
        },
        shadowOpacity: 0.1,
        shadowRadius: 8,
        elevation: 4,
        borderBottomWidth: 1,
        borderBottomColor: colors.border || 'rgba(255, 255, 255, 0.1)',
        zIndex: 1000,
      }}
    >
      {/* App Logo/Brand */}
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flex: 1,
      }}>
        <Pressable
          onPress={openSidebar}
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <Image
            source={require('../../../assets/uthutho-logo.png')}
            style={{ width: 30, height: 30, marginRight: 8 }}
          />
          <Text style={{
            fontSize: 24,
            fontWeight: 'bold',
            color: colors.primary,
            letterSpacing: -0.5
          }}>
            Uthutho
          </Text>
        </Pressable>
      </View>

      {/* Navigation Items */}
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        flex: 2,
      }}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          if (options.href === null || !options.tabBarIcon) return null;

          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          const IconComponent = options.tabBarIcon;

          // Get notification count for feeds tab
          const notificationCount = route.name === 'feeds' ? unreadCount : 0;

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={onLongPress}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 8,
                backgroundColor: isFocused ? colors.primary : 'transparent',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                position: 'relative',
              }}
            >
              <IconComponent
                color={isFocused ? '#ffffff' : colors.text}
                size={18}
                focused={isFocused}
              />

              <Text style={{
                fontSize: 14,
                fontWeight: '600',
                color: isFocused ? '#ffffff' : colors.text,
              }}>
                {options.title || route.name}
              </Text>

              {notificationCount > 0 && (
                <View
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: -2,
                    backgroundColor: '#ef4444',
                    borderRadius: 8,
                    minWidth: 16,
                    height: 16,
                    justifyContent: 'center',
                    alignItems: 'center',
                    borderWidth: 2,
                    borderColor: colors.card,
                    zIndex: 10,
                  }}
                >
                  <Text style={{
                    color: 'white',
                    fontSize: 8,
                    fontWeight: 'bold',
                    lineHeight: 12,
                  }}>
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      {/* Search Icon instead of Profile Icon */}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flex: 1 }}>
        <Pressable
          onPress={() => router.push('/favorites')}
          style={{
            padding: 8,
            borderRadius: 20,
            backgroundColor: colors.primary + '20',
          }}
        >
          <Search size={20} color={colors.primary} />
        </Pressable>
      </View>
    </AnimatedView>
  );
};

// Custom Floating Tab Bar for Mobile
const FloatingTabBar = ({ state, descriptors, navigation, colors, unreadCount }) => {
  const { refs } = useTutorial();
  const isHomeTab = state.routes[state.index]?.name === 'home';
  const isDarkTheme = colors.background === '#000000';
  const tabBarBackground = isHomeTab
    ? isDarkTheme
      ? 'rgba(18, 22, 24, 0.82)'
      : 'rgba(255, 255, 255, 0.82)'
    : colors.card;
  const activeTabIndex =
    state.routes
      .slice(0, state.index + 1)
      .filter((route) => {
        const { options } = descriptors[route.key];
        return options.href !== null && Boolean(options.tabBarIcon);
      }).length - 1;

  return (
    <AnimatedView
      style={{
        position: 'absolute',
        bottom: IS_SMALL_SCREEN ? 15 : 25,
        left: TAB_BAR_MARGIN,
        right: TAB_BAR_MARGIN,
        width: TAB_BAR_WIDTH,
        height: IS_SMALL_SCREEN ? 65 : 70,
        backgroundColor: tabBarBackground || 'rgba(30, 30, 30, 0.95)',
        borderRadius: 25,
        flexDirection: 'row',
        shadowColor: '#000',
        shadowOffset: {
          width: 0,
          height: 10,
        },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 10,
        borderWidth: 1,
        borderColor: colors.border || 'rgba(255, 255, 255, 0.1)',
        overflow: 'hidden',
      }}
    >
      {/* Floating Background Indicator */}
      <FloatingBackground activeIndex={activeTabIndex} colors={colors} />

      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        if (options.href === null || !options.tabBarIcon) return null;

        const isFocused = state.index === index;

        // Match refs to tab names
        let tabRef = null;
        if (route.name === 'home') tabRef = refs.homeTabRef;
        if (route.name === 'feeds') tabRef = refs.feedsTabRef;
        if (route.name === 'tracker') tabRef = refs.trackerTabRef;
        if (route.name === 'services') tabRef = refs.servicesTabRef;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };

        const onLongPress = () => {
          navigation.emit({
            type: 'tabLongPress',
            target: route.key,
          });
        };

        const IconComponent = options.tabBarIcon;

        // Get notification count for feeds tab
        const notificationCount = route.name === 'feeds' ? unreadCount : 0;

        return (
          <Pressable
            key={route.key}
            ref={tabRef}
            onPress={onPress}
            onLongPress={onLongPress}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 10,
            }}
          >
            <AnimatedView
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                flex: 1,
                width: '100%',
              }}
            >
              <FloatingTabIcon
                color={isFocused ? '#ffffff' : colors.text}
                size={22}
                focused={isFocused}
                notificationCount={notificationCount}
                index={index}
                colors={colors}
              >
                <IconComponent
                  color={isFocused ? '#ffffff' : colors.text}
                  size={22}
                  focused={isFocused}
                />
              </FloatingTabIcon>

              <AnimatedText
                style={{
                  fontSize: 11,
                  fontWeight: '600',
                  marginTop: 4,
                  color: isFocused ? '#ffffff' : colors.text,
                }}
              >
                {options.title || route.name}
              </AnimatedText>
            </AnimatedView>
          </Pressable>
        );
      })}
    </AnimatedView>
  );
};

export default function EnhancedTabLayout() {
  const { unreadCount } = useNotifications();
  const { colors } = useTheme();
  const [userId, setUserId] = useState<string | null>(null);
  const { showTutorial, setShowTutorial, showStreakOverlay, setShowStreakOverlay } = useTutorial();

  // ========== START GIF PREFETCHING WHEN APP LOADS ==========
  useEffect(() => {
    // Start prefetching GIFs immediately when the tab layout mounts
    // This ensures GIFs are downloading while user navigates
    gifPrefetchService.startPrefetching();
  }, []);

  const checkTutorial = async () => {
    const needsTutorial = await shouldShowTutorial();
    if (needsTutorial) {
      setTimeout(() => setShowTutorial(true), 2500);
    }
  };
  // ========== END GIF PREFETCHING ==========

  // checkAndShowStreakOverlay is now called from home.tsx sequence


  const checkAndShowStreakOverlay = async () => {
    try {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        console.log('No user found for streak overlay');
        return;
      }

      setUserId(user.id);

      // Check if we've shown the overlay today
      const today = new Date().toISOString().split('T')[0];
      const shownKey = `streakOverlayShown_${user.id}_${today}`;
      const hasShownToday = await AsyncStorage.getItem(shownKey);

      console.log('Streak overlay check:', { userId: user.id, today, hasShownToday });

      if (!hasShownToday) {
        // Small delay to let the app load first
        setTimeout(() => {
          setShowStreakOverlay(true);
          AsyncStorage.setItem(shownKey, 'true');
        }, 1500);
      }
    } catch (error) {
      console.error('Error checking streak overlay:', error);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Tabs
        tabBar={(props) =>
          isDesktop ?
            <DesktopTopNavBar {...props} colors={colors} unreadCount={unreadCount} />
            : <FloatingTabBar {...props} colors={colors} unreadCount={unreadCount} />
        }
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.text,
          tabBarStyle: {
            display: 'none', // Hide default tab bar
          },
          headerShown: false,
          // Bound tab scenes so content never renders behind the desktop top bar or mobile floating tab bar
          sceneStyle: {
            paddingTop: isDesktop ? 60 : 0,
            paddingBottom: isDesktop ? 0 : (IS_SMALL_SCREEN ? 92 : 108),
            backgroundColor: colors.background,
          },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            sceneStyle: {
              paddingTop: isDesktop ? 60 : 0,
              paddingBottom: 0,
              backgroundColor: colors.background,
            },
            tabBarIcon: ({ color, size, focused }) => (
              <Map color={color} size={size} />
            ),
          }}
        />

        <Tabs.Screen
          name="feeds"
          options={{
            title: 'Feeds',
            tabBarIcon: ({ color, size, focused }) => (
              <Rss color={color} size={size} />
            ),
          }}
        />

        <Tabs.Screen
          name="services"
          options={{
            title: 'Extra',
            tabBarIcon: ({ color, size, focused }) => (
              <Gamepad2 color={color} size={size} />
            ),
          }}
        />

        <Tabs.Screen
          name="game"
          options={{
            href: null,
          }}
        />

        <Tabs.Screen
          name="tracker"
          options={{
            title: 'Cards',
            tabBarIcon: ({ color, size, focused }) => (
              <WalletCards color={color} size={size} />
            ),
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            href: null,
          }}
        />
      </Tabs>

      {/* Login Streak Tracker - Shows across all tabs */}

      <AppTutorial
        visible={showTutorial}
        onClose={() => setShowTutorial(false)}
      />

    </View>
  );
}

export default function TabLayoutWrapper() {
  return (
    <TutorialProvider>
      <EnhancedTabLayout />
    </TutorialProvider>
  );
}