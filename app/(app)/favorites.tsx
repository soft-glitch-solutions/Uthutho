import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Dimensions,
  Platform,
  SafeAreaView,
  Animated,
  Easing
} from 'react-native';
import {
  Search,
  MapPin,
  Navigation,
  Bookmark,
  BookmarkCheck,
  Users,
  Clock,
  DollarSign,
  ArrowLeft,
  X,
  Mic,
  Star,
  Map,
  Home,
  Briefcase,
  History,
  Settings,
  ChevronRight,
  Bus,
  Zap
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useFavorites, FavoriteItem } from '@/hook/useFavorites';
import { useAuth } from '@/hook/useAuth';
import { useTheme } from '@/context/ThemeContext';
import { searchAddresses } from '@/services/addressAutocomplete';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


const { width: SCREEN_WIDTH } = Dimensions.get('window');
const isDesktop = SCREEN_WIDTH >= 1024;

interface SearchResult {
  id: string;
  name: string;
  type: 'route' | 'stop' | 'hub' | 'nearby_spot' | 'address';
  data: any;
  distance?: number;
  coords?: { latitude: number; longitude: number };
  contextTitle?: string;
}

// Skeleton Loading Component
const SkeletonLoader = ({ isDesktop: propIsDesktop = false }) => {
  const desktopMode = isDesktop || propIsDesktop;

  return (
    <View style={[styles.skeletonContainer, desktopMode && styles.skeletonContainerDesktop]}>
      {[1, 2, 3, 4, 5].map((item) => (
        <View key={item} style={[styles.skeletonCard, desktopMode && styles.skeletonCardDesktop]}>
          <View style={[styles.skeletonHeader, desktopMode && styles.skeletonHeaderDesktop]}>
            <View style={[styles.skeletonIcon, desktopMode && styles.skeletonIconDesktop]} />
            <View style={[styles.skeletonTextContainer, desktopMode && styles.skeletonTextContainerDesktop]}>
              <View style={[styles.skeletonLine, styles.skeletonTitle, desktopMode && styles.skeletonTitleDesktop]} />
              <View style={[styles.skeletonLine, styles.skeletonSubtitle, desktopMode && styles.skeletonSubtitleDesktop]} />
            </View>
            <View style={[styles.skeletonFavorite, desktopMode && styles.skeletonFavoriteDesktop]} />
          </View>
          <View style={[styles.skeletonMeta, desktopMode && styles.skeletonMetaDesktop]}>
            <View style={[styles.skeletonTag, desktopMode && styles.skeletonTagDesktop]} />
            <View style={[styles.skeletonRouteInfo, desktopMode && styles.skeletonRouteInfoDesktop]} />
          </View>
        </View>
      ))}
    </View>
  );
};

// Follow Button Component
const FollowButton = ({
  isFollowing,
  onToggle,
  loading,
  followerCount,
  isDesktop = false
}: {
  isFollowing: boolean;
  onToggle: () => void;
  loading: boolean;
  followerCount: number;
  isDesktop?: boolean;
}) => {
  return (
    <TouchableOpacity
      style={[
        styles.followButton,
        isDesktop && styles.followButtonDesktop,
        isFollowing && styles.followingButton,
        loading && styles.followButtonLoading,
      ]}
      onPress={onToggle}
      disabled={loading}
    >
      {loading ? (
        <View style={styles.followButtonLoadingContent}>
          <Text style={[
            styles.followButtonText,
            isFollowing && styles.followingButtonText,
            isDesktop && styles.followButtonTextDesktop,
          ]}>
            {isFollowing ? '...' : '...'}
          </Text>
        </View>
      ) : (
        <View style={styles.followButtonContent}>
          {isFollowing ? (
            <>
              <BookmarkCheck size={isDesktop ? 14 : 16} color="#ffffff" />
              <Text style={[
                styles.followButtonText,
                styles.followingButtonText,
                isDesktop && styles.followButtonTextDesktop,
              ]}>
                Following
              </Text>
            </>
          ) : (
            <>
              <Star size={isDesktop ? 14 : 16} color="#1ea2b1" />
              <Text style={[
                styles.followButtonText,
                isDesktop && styles.followButtonTextDesktop,
              ]}>
                Follow
              </Text>
            </>
          )}
        </View>
      )}
    </TouchableOpacity>
  );
};

// Header Component with Back Button
const HeaderWithBack = ({
  onBack,
  title = "Explore Communities",
  subtitle = "Discover and follow routes, stops, and hubs in your community",
  isDesktop = false
}: {
  onBack?: () => void;
  title?: string;
  subtitle?: string;
  isDesktop?: boolean;
}) => {
  const router = useRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      router.back();
    }
  };

  return (
    <View style={[styles.headerContainer, isDesktop && styles.headerContainerDesktop]}>
      {/* Top Row: Back Button + Title on same line */}
      <View style={[styles.headerTopRow, isDesktop && styles.headerTopRowDesktop]}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <ArrowLeft size={24} color="#ffffff" />
        </TouchableOpacity>

        <View style={[styles.headerTitleContainer, isDesktop && styles.headerTitleContainerDesktop]}>
          <Text style={[styles.headerTitle, isDesktop && styles.headerTitleDesktop]}>
            {title}
          </Text>
        </View>
      </View>

      {/* Subtitle below */}
      <Text style={[styles.headerSubtitle, isDesktop && styles.headerSubtitleDesktop]}>
        {subtitle}
      </Text>
    </View>
  );
};

export default function SearchScreen() {
  const sectionAnims = React.useRef([
    new Animated.Value(0), // Opacity for entire container
    new Animated.Value(140), // Search bar travel (Start at Home's relative position)
    new Animated.Value(200), // Shortcuts
    new Animated.Value(220), // Recent Destinations
    new Animated.Value(240), // Suggested Routes
    new Animated.Value(20), // Container slight slide
  ]).current;

  useFocusEffect(
    useCallback(() => {
      // Reset values to create the "moving up" starting point
      sectionAnims[0].setValue(0);   // Opacity
      sectionAnims[1].setValue(140); // Search bar traveler
      sectionAnims[2].setValue(200); // Shortcuts
      sectionAnims[3].setValue(220); // Recents
      sectionAnims[4].setValue(240); // Suggested
      sectionAnims[5].setValue(20);  // Container

      Animated.parallel([
        // Fast opacity entry for the bar continuity
        Animated.timing(sectionAnims[0], { toValue: 1, duration: 250, useNativeDriver: true }),
        
        // The Search Bar "Moves Up" to its locked-in position
        Animated.spring(sectionAnims[1], { 
          toValue: 0, 
          tension: 40, 
          friction: 9, 
          useNativeDriver: true 
        }),

        Animated.spring(sectionAnims[5], { toValue: 0, tension: 50, friction: 8, useNativeDriver: true }),
        
        // Staggered entry for discovery sections following the bar
        Animated.stagger(60, [
          Animated.spring(sectionAnims[2], { toValue: 0, tension: 35, friction: 8, useNativeDriver: true }),
          Animated.spring(sectionAnims[3], { toValue: 0, tension: 35, friction: 8, useNativeDriver: true }),
          Animated.spring(sectionAnims[4], { toValue: 0, tension: 35, friction: 8, useNativeDriver: true }),
        ])
      ]).start();

      return () => {};
    }, [])
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'route' | 'stop' | 'hub' | 'nearby_spot'>('all');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [recommendedNearby, setRecommendedNearby] = useState<SearchResult[]>([]);
  const [isLoadingRecommended, setIsLoadingRecommended] = useState(false);
  const [favoritesCountMap, setFavoritesCountMap] = useState<Record<string, number>>({});
  const [togglingFavorites, setTogglingFavorites] = useState<Record<string, boolean>>({});
  const router = useRouter();
  const { favorites, addToFavorites, removeFromFavorites, isFavorite } = useFavorites();
  const { user } = useAuth();
  const { colors } = useTheme();

  const filters = [
    { key: 'all', label: 'All', icon: Search },
    { key: 'route', label: 'Routes', icon: Navigation },
    { key: 'stop', label: 'Stops', icon: MapPin },
    { key: 'hub', label: 'Hubs', icon: MapPin },
    { key: 'nearby_spot', label: 'Nearby', icon: MapPin },
  ];

  useEffect(() => {
    getCurrentLocation();
  }, []);

  useEffect(() => {
    if (searchQuery.length > 2) {
      performSearch();
    } else {
      setSearchResults([]);
      loadRecommendedNearby();
    }
  }, [searchQuery, selectedFilter]);

  useEffect(() => {
    if (userLocation) {
      loadRecommendedNearby();
    }
  }, [userLocation]);

  const getCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const location = await Location.getCurrentPositionAsync({});
        setUserLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        });
      }
    } catch (error) {
      console.error('Error getting location:', error);
    }
  };

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Earth's radius in kilometers
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const loadRecommendedNearby = async () => {
    if (!userLocation) return;

    setIsLoadingRecommended(true);
    try {
      const results: SearchResult[] = [];

      // Get nearby stops with distance calculation
      const { data: stops } = await supabase
        .from('stops')
        .select('*');

      if (stops) {
        stops.forEach(stop => {
          const distance = calculateDistance(
            userLocation.latitude,
            userLocation.longitude,
            stop.latitude,
            stop.longitude
          );

          results.push({
            id: stop.id,
            name: stop.name,
            type: 'stop',
            data: stop,
            distance,
          });
        });
      }

      // Get nearby hubs with distance calculation
      const { data: hubs } = await supabase
        .from('hubs')
        .select('*');

      if (hubs) {
        hubs.forEach(hub => {
          const distance = calculateDistance(
            userLocation.latitude,
            userLocation.longitude,
            hub.latitude,
            hub.longitude
          );

          results.push({
            id: hub.id,
            name: hub.name,
            type: 'hub',
            data: hub,
            distance,
          });
        });
      }

      // Get routes
      const { data: routes } = await supabase
        .from('routes')
        .select('*')
        .limit(8);

      if (routes) {
        routes.forEach(route => {
          results.push({
            id: route.id,
            name: route.name,
            type: 'route',
            data: route,
          });
        });
      }

      // Sort by distance (where available)
      const sortedResults = results.sort((a, b) => {
        if (a.distance !== undefined && b.distance !== undefined) {
          return a.distance - b.distance;
        }
        return 0;
      });

      setRecommendedNearby(sortedResults.slice(0, 8));
      populateFollowerCounts(sortedResults);
    } catch (error) {
      console.error('Error loading recommended nearby:', error);
    } finally {
      setIsLoadingRecommended(false);
    }
  };

  const performSearch = async () => {
    setLoading(true);
    const results: SearchResult[] = [];

    try {
      // Search routes
      if (selectedFilter === 'all' || selectedFilter === 'route') {
        const { data: routes } = await supabase
          .from('routes')
          .select('*')
          .or(`name.ilike.%${searchQuery}%,start_point.ilike.%${searchQuery}%,end_point.ilike.%${searchQuery}%`)
          .limit(10);

        if (routes) {
          routes.forEach(route => {
            results.push({
              id: route.id,
              name: route.name,
              type: 'route',
              data: route,
            });
          });
        }
      }

      // Search stops
      if (selectedFilter === 'all' || selectedFilter === 'stop') {
        const { data: stops } = await supabase
          .from('stops')
          .select('*')
          .ilike('name', `%${searchQuery}%`)
          .limit(10);

        if (stops) {
          stops.forEach(stop => {
            let distance;
            if (userLocation) {
              distance = calculateDistance(
                userLocation.latitude,
                userLocation.longitude,
                stop.latitude,
                stop.longitude
              );
            }

            results.push({
              id: stop.id,
              name: stop.name,
              type: 'stop',
              data: stop,
              distance,
            });
          });
        }
      }

      // Search hubs
      if (selectedFilter === 'all' || selectedFilter === 'hub') {
        const { data: hubs } = await supabase
          .from('hubs')
          .select('*')
          .or(`name.ilike.%${searchQuery}%,address.ilike.%${searchQuery}%`)
          .limit(10);

        if (hubs) {
          hubs.forEach(hub => {
            let distance;
            if (userLocation) {
              distance = calculateDistance(
                userLocation.latitude,
                userLocation.longitude,
                hub.latitude,
                hub.longitude
              );
            }

            results.push({
              id: hub.id,
              name: hub.name,
              type: 'hub',
              data: hub,
              distance,
            });
          });
        }
      }

      // Search nearby spots
      if (selectedFilter === 'all' || selectedFilter === 'nearby_spot') {
        const { data: nearbySpots } = await supabase
          .from('nearby_spots')
          .select('*')
          .or(`name.ilike.%${searchQuery}%,description.ilike.%${searchQuery}%,category.ilike.%${searchQuery}%`)
          .limit(10);

        if (nearbySpots) {
          nearbySpots.forEach(spot => {
            let distance;
            if (userLocation) {
              distance = calculateDistance(
                userLocation.latitude,
                userLocation.longitude,
                spot.latitude,
                spot.longitude
              );
            }

            results.push({
              id: spot.id,
              name: spot.name,
              type: 'nearby_spot',
              data: spot,
              distance,
            });
          });
        }
      }

      // 5. Search for Physical Addresses via Google Places
      if (selectedFilter === 'all' || selectedFilter === 'nearby_spot') {
        try {
          const placeMatches = await searchAddresses(searchQuery, {
            limit: 4,
            userLat: userLocation?.latitude,
            userLon: userLocation?.longitude,
          });
          if (placeMatches.length > 0) {
            placeMatches.forEach((place) => {
              results.push({
                id: `address-${place.id}`,
                name: place.label,
                type: 'address',
                data: {
                  ...place,
                  street: place.address,
                  city: place.city || '',
                },
                coords: { latitude: place.latitude, longitude: place.longitude },
                distance: place.distance,
              });
            });

            const first = placeMatches[0];
            // Find transit stops near the top searched place
            const { data: nearbyStops } = await supabase
              .from('stops')
              .select('*')
              .gte('latitude', first.latitude - 0.05)
              .lte('latitude', first.latitude + 0.05)
              .gte('longitude', first.longitude - 0.05)
              .lte('longitude', first.longitude + 0.05)
              .limit(60);

            if (nearbyStops) {
              const matchedStops: SearchResult[] = [];
              nearbyStops.forEach((stop) => {
                const distance = calculateDistance(
                  first.latitude,
                  first.longitude,
                  stop.latitude,
                  stop.longitude
                );

                if (distance < 5) {
                  matchedStops.push({
                    id: `nearby-stop-${stop.id}`,
                    name: stop.name,
                    type: 'stop',
                    data: stop,
                    distance,
                    coords: { latitude: stop.latitude, longitude: stop.longitude },
                    contextTitle: `Near ${first.label}`
                  });
                }
              });

              results.push(...matchedStops.sort((a, b) => (a.distance || 0) - (b.distance || 0)).slice(0, 4));
            }
          }
        } catch (error) {
          console.warn('Google Places search error:', error);
        }
      }

      // Sort results
      // Keep exact name matches higher if possible, but sort by distance where it makes sense
      results.sort((a, b) => {
        // Address results should probably stay near the top
        if (a.type === 'address' && b.type !== 'address') return -1;
        if (b.type === 'address' && a.type !== 'address') return 1;
        
        // Then sort by distance if available
        if (a.distance !== undefined && b.distance !== undefined) {
          return a.distance - b.distance;
        }
        return 0;
      });

      setSearchResults(results);
      populateFollowerCounts(results);
    } catch (error) {
      console.error('Search error:', error);
      Alert.alert('Error', 'Failed to search. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFavoriteToggle = async (result: SearchResult) => {
    if (!user) {
      Alert.alert('Login Required', 'Please login to save favorites.');
      return;
    }

    // Map result.type to your favorites entity_type
    if (result.type === 'address' || result.type === 'nearby_spot') {
      Alert.alert('Coming Soon', 'Saving addresses and spots to favorites is not yet supported.');
      return;
    }

    const entityType: 'route' | 'hub' | 'stop' = result.type as 'route' | 'hub' | 'stop';

    const id = result.id;
    const isFav = isFavorite(id);
    const delta = isFav ? -1 : 1;

    // Set loading state
    setTogglingFavorites(prev => ({ ...prev, [id]: true }));

    // Optimistic UI update
    setFavoritesCountMap(prev => ({
      ...prev,
      [id]: Math.max(0, (prev[id] || 0) + delta)
    }));

    try {
      if (isFav) {
        const { error: favErr } = await supabase.rpc('remove_favorite', {
          p_user_id: user.id,
          p_entity_type: entityType,
          p_entity_id: id,
        });
        if (favErr) throw favErr;

        const { error: bumpErr } = await supabase.rpc('bump_favorites_count', {
          p_user_id: user.id,
          p_delta: -1,
        });
        if (bumpErr) console.warn('bump_favorites_count failed:', bumpErr);

        await removeFromFavorites(id);
      } else {
        const { error: favErr } = await supabase.rpc('add_favorite', {
          p_user_id: user.id,
          p_entity_type: entityType,
          p_entity_id: id,
        });
        if (favErr) throw favErr;

        const { error: bumpErr } = await supabase.rpc('bump_favorites_count', {
          p_user_id: user.id,
          p_delta: 1,
        });
        if (bumpErr) console.warn('bump_favorites_count failed:', bumpErr);

        await addToFavorites({
          id,
          type: entityType,
          name: result.name,
          data: result.data
        });
      }
    } catch (e) {
      // Revert optimistic change on error
      setFavoritesCountMap(prev => ({
        ...prev,
        [id]: Math.max(0, (prev[id] || 0) - delta)
      }));
      console.error('Favorite toggle failed:', e);
      Alert.alert('Error', 'Could not update favorites. Please try again.');
    } finally {
      setTogglingFavorites(prev => ({ ...prev, [id]: false }));
    }
  };

  const getResultIcon = (type: string) => {
    switch (type) {
      case 'route': return Navigation;
      case 'stop': return MapPin;
      case 'hub': return MapPin;
      case 'nearby_spot': return MapPin;
      case 'address': return Map;
      default: return MapPin;
    }
  };

  const getResultSubtitle = (result: SearchResult) => {
    if (result.contextTitle) {
      return `${result.contextTitle} • ${result.distance?.toFixed(1)}km away`;
    }

    switch (result.type) {
      case 'route':
        return `${result.data.start_point} → ${result.data.end_point} • R${result.data.cost}`;
      case 'stop':
        return result.distance ? `${result.distance.toFixed(1)}km away` : 'Transport Stop';
      case 'hub':
        return `${result.data.address || 'Transport Hub'}${result.distance ? ` • ${result.distance.toFixed(1)}km away` : ''}`;
      case 'nearby_spot':
        return `${result.data.category || 'Point of Interest'}${result.distance ? ` • ${result.distance.toFixed(1)}km away` : ''}`;
      case 'address':
        return `${result.data.street || ''} ${result.data.city || 'Location'}`;
      default:
        return '';
    }
  };

  const renderResultItem = (result: SearchResult) => {
    const IconComponent = getResultIcon(result.type);
    const isResultFavorite = isFavorite(result.id);
    const followerCount = favoritesCountMap[result.id] || 0;
    const isLoading = togglingFavorites[result.id] || false;

    const handlePress = () => {
      // Navigate to appropriate detail screen based on type
      switch (result.type) {
        case 'hub':
          router.push(`/hub/${result.id}`);
          break;
        case 'route':
          router.push(`/route-details?routeId=${result.id}`);
          break;
        case 'stop':
          router.push(`/stop-details?stopId=${result.data?.id || result.id}`);
          break;
        case 'nearby_spot':
          // You might want to create a nearby-spot-details screen
          router.push(`/nearby/${result.id}`);
          break;
        case 'address':
          router.push({
            pathname: '/(app)/(tabs)/home',
            params: {
              searchLat: String(result.coords?.latitude ?? ''),
              searchLng: String(result.coords?.longitude ?? ''),
              searchName: result.name,
              searchAddress: result.data?.street || result.name,
            }
          });
          break;
        default:
          console.warn('Unknown result type:', result.type);
      }
    };

    return (
      <TouchableOpacity
        key={result.id}
        style={[styles.resultCard, isDesktop && styles.resultCardDesktop]}
        onPress={handlePress}
      >
        <View style={[styles.resultHeader, isDesktop && styles.resultHeaderDesktop]}>
          <View style={[styles.resultInfo, isDesktop && styles.resultInfoDesktop]}>
            <View style={[styles.resultIconContainer, isDesktop && styles.resultIconContainerDesktop]}>
              <IconComponent size={isDesktop ? 16 : 18} color="#1ea2b1" />
            </View>
            <View style={[styles.resultDetails, isDesktop && styles.resultDetailsDesktop]}>
              <Text style={[styles.resultTitle, isDesktop && styles.resultTitleDesktop]} numberOfLines={1}>
                {result.name}
              </Text>
              <Text style={[styles.resultSubtitle, isDesktop && styles.resultSubtitleDesktop]} numberOfLines={2}>
                {getResultSubtitle(result)}
              </Text>
            </View>
          </View>

          {result.type !== 'nearby_spot' && (
            <FollowButton
              isFollowing={isResultFavorite}
              onToggle={() => handleFavoriteToggle(result)}
              loading={isLoading}
              followerCount={followerCount}
              isDesktop={isDesktop}
            />
          )}
        </View>

        <View style={[styles.resultMeta, isDesktop && styles.resultMetaDesktop]}>
          <View style={[styles.resultType, isDesktop && styles.resultTypeDesktop]}>
            <Text style={[styles.resultTypeText, isDesktop && styles.resultTypeTextDesktop]}>
              {result.type.charAt(0).toUpperCase() + result.type.slice(1).replace('_', ' ')}
            </Text>
          </View>

          {result.type !== 'nearby_spot' && followerCount > 0 && (
            <View style={[styles.followerCountContainer, isDesktop && styles.followerCountContainerDesktop]}>
              <Users size={isDesktop ? 12 : 14} color="#1ea2b1" />
              <Text style={[styles.followersText, isDesktop && styles.followersTextDesktop]}>
                {followerCount}
              </Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const populateFollowerCounts = async (items: SearchResult[]) => {
    const byType: Record<'route' | 'hub' | 'stop', string[]> = { route: [], hub: [], stop: [] };
    items.forEach(r => {
      if (r.type === 'route' || r.type === 'hub' || r.type === 'stop') {
        byType[r.type].push(r.id);
      }
    });

    const newMap: Record<string, number> = {};
    const fetchType = async (type: 'route' | 'hub' | 'stop') => {
      if (!byType[type].length) return;
      const { data } = await supabase
        .from('favorites')
        .select('entity_id')
        .eq('entity_type', type)
        .in('entity_id', byType[type]);
      (data || []).forEach(f => {
        newMap[f.entity_id] = (newMap[f.entity_id] || 0) + 1;
      });
    };

    await Promise.all([
      fetchType('route'),
      fetchType('hub'),
      fetchType('stop')
    ]);
    setFavoritesCountMap(prev => ({ ...prev, ...newMap }));
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDesktop && styles.safeAreaDesktop]}>
      <Animated.View 
        style={[
          styles.container, 
          isDesktop && styles.containerDesktop,
          {
            opacity: sectionAnims[0],
            transform: [{ translateY: sectionAnims[1] }]
          }
        ]}
      >
        {/* Desktop layout with centered content */}
        {isDesktop ? (
          <ScrollView
            style={styles.desktopScrollWrapper}
            contentContainerStyle={styles.desktopScrollContent}
            showsVerticalScrollIndicator={true}
          >
            <View style={styles.desktopContentWrapper}>
              {/* Search Input */}
              <View style={[styles.searchContainer, isDesktop && styles.searchContainerDesktop]}>
                <View style={[styles.searchInputContainer, isDesktop && styles.searchInputContainerDesktop]}>
                  <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
                    <ArrowLeft size={isDesktop ? 18 : 20} color="#888888" />
                  </TouchableOpacity>
                  <TextInput
                    style={[styles.searchInput, isDesktop && styles.searchInputDesktop]}
                    placeholder="Search for a destination"
                    placeholderTextColor="#888888"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    autoFocus={!isDesktop}
                  />
                  {searchQuery.length > 0 ? (
                    <TouchableOpacity
                      onPress={() => setSearchQuery('')}
                      style={styles.clearSearchButton}
                    >
                      <X size={isDesktop ? 16 : 18} color="#888888" />
                    </TouchableOpacity>
                  ) : (
                    <Mic size={isDesktop ? 18 : 20} color={colors.primary} />
                  )}
                </View>
              </View>

              <View style={[styles.tabsWrapper, isDesktop && styles.tabsWrapperDesktop]}>
                <ScrollView
                  horizontal={!isDesktop}
                  showsHorizontalScrollIndicator={!isDesktop}
                  contentContainerStyle={[styles.filtersContainer, isDesktop && styles.filtersContainerDesktop]}
                >
                  {filters.map((item) => (
                    <TouchableOpacity
                      key={item.key}
                      style={[
                        styles.filterTab,
                        isDesktop && styles.filterTabDesktop,
                        selectedFilter === item.key && styles.activeFilterTab
                      ]}
                      onPress={() => setSelectedFilter(item.key as any)}
                    >
                      <item.icon size={isDesktop ? 14 : 16} color={selectedFilter === item.key ? '#FFFFFF' : '#888888'} />
                      <Text style={[
                        styles.filterText,
                        isDesktop && styles.filterTextDesktop,
                        selectedFilter === item.key && styles.activeFilterText
                      ]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Search Results */}
              <ScrollView
                style={[styles.resultsContainer, isDesktop && styles.resultsContainerDesktop]}
                contentContainerStyle={[styles.resultsContent, isDesktop && styles.resultsContentDesktop]}
                showsVerticalScrollIndicator={isDesktop}
              >
                {loading ? (
                  <SkeletonLoader isDesktop={isDesktop} />
                ) : searchResults.length > 0 ? (
                  <View style={styles.desktopResultsGrid}>
                    {searchResults.map((result, index) => (
                      <View key={result.id} style={[
                        styles.desktopResultColumn,
                        index % 2 === 0 ? styles.desktopResultLeft : styles.desktopResultRight
                      ]}>
                        {renderResultItem(result)}
                      </View>
                    ))}
                  </View>
                ) : searchQuery.length > 2 ? (
                  <View style={[styles.noResultsContainer, isDesktop && styles.noResultsContainerDesktop]}>
                    <Search size={isDesktop ? 40 : 48} color="#333333" />
                    <Text style={[styles.noResultsTitle, isDesktop && styles.noResultsTitleDesktop]}>No results found</Text>
                    <Text style={[styles.noResultsText, isDesktop && styles.noResultsTextDesktop]}>
                      Try searching with different keywords or check your spelling.
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.emptyStateContainer, isDesktop && styles.emptyStateContainerDesktop]}>
                    <Text style={[styles.recommendedTitle, isDesktop && styles.recommendedTitleDesktop]}>
                      Recommended Nearby
                    </Text>
                    {isLoadingRecommended ? (
                      <SkeletonLoader isDesktop={isDesktop} />
                    ) : recommendedNearby.length > 0 ? (
                      <View style={styles.desktopResultsGrid}>
                        {recommendedNearby.map((result, index) => (
                          <View key={result.id} style={[
                            styles.desktopResultColumn,
                            index % 2 === 0 ? styles.desktopResultLeft : styles.desktopResultRight
                          ]}>
                            {renderResultItem(result)}
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={[styles.loadingRecommended, isDesktop && styles.loadingRecommendedDesktop]}>
                        <Text style={[styles.loadingRecommendedText, isDesktop && styles.loadingRecommendedTextDesktop]}>
                          No nearby locations found
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </ScrollView>
            </View>
          </ScrollView>
        ) : (
          // Mobile layout
          <ScrollView
            style={styles.resultsContainer}
            contentContainerStyle={styles.resultsContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Header Section */}
            <Animated.View style={[styles.customHeader, { transform: [{ translateY: sectionAnims[1] }] }]}>
              <View style={styles.headerRow}>
                <TouchableOpacity onPress={() => router.back()} style={styles.backIconButton}>
                  <ArrowLeft size={24} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.largeTitle}>Where to?</Text>
                <TouchableOpacity style={styles.settingsButton}>
                  <Settings size={22} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Search Input */}
              <View style={styles.searchBarWrapper}>
                <Search size={22} color="#888888" style={styles.searchBarIcon} />
                <TextInput
                  style={styles.premiumSearchInput}
                  placeholder="Search destinations, stations"
                  placeholderTextColor="#888888"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoFocus={false}
                />
              </View>
            </Animated.View>

            {searchQuery.length > 0 ? (
              <View style={styles.searchResultsWrapper}>
                {loading ? <SkeletonLoader /> : searchResults.length > 0 ? searchResults.map(renderResultItem) : (
                  <View style={styles.noResultsContainer}>
                    <Search size={48} color="#333333" />
                    <Text style={styles.noResultsTitle}>No results found</Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.defaultContent}>
                {/* Shortcuts Section */}
                <Animated.View style={{ transform: [{ translateY: sectionAnims[2] }] }}>
                  <View style={styles.shortcutsGrid}>
                    <TouchableOpacity style={styles.shortcutCard}>
                      <View style={styles.shortcutIconBox}>
                        <Home size={22} color="#1ea2b1" />
                      </View>
                      <View>
                        <Text style={styles.shortcutTitle}>HOME</Text>
                        <Text style={styles.shortcutSubtitle}>Set address</Text>
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.shortcutCard}>
                      <View style={[styles.shortcutIconBox, { backgroundColor: 'rgba(245, 158, 11, 0.1)' }]}>
                        <Briefcase size={22} color="#f59e0b" />
                      </View>
                      <View>
                        <Text style={styles.shortcutTitle}>WORK</Text>
                        <Text style={styles.shortcutSubtitle}>Sandton Central</Text>
                      </View>
                    </TouchableOpacity>
                  </View>
                </Animated.View>

                {/* Recent Destinations */}
                <Animated.View style={[styles.sectionWrapper, { transform: [{ translateY: sectionAnims[3] }] }]}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Recent Destinations</Text>
                    <TouchableOpacity>
                      <Text style={styles.clearAllText}>Clear all</Text>
                    </TouchableOpacity>
                  </View>
                  {[
                    { id: 'rec1', title: 'Cape Town International Airport', sub: 'Matroosfontein, Cape Town' },
                    { id: 'rec2', title: 'V&A Waterfront', sub: 'Breakwater Blvd, Cape Town' },
                    { id: 'rec3', title: 'Gautrain Sandton Station', sub: 'West St & Rivonia Rd, Sandton' },
                  ].map((item) => (
                    <TouchableOpacity key={item.id} style={styles.recentItem}>
                      <View style={styles.recentIconBox}>
                        <History size={18} color="#888888" />
                      </View>
                      <View style={styles.recentTextContainer}>
                        <Text style={styles.recentTitle}>{item.title}</Text>
                        <Text style={styles.recentSubtitle}>{item.sub}</Text>
                      </View>
                      <ChevronRight size={18} color="#444444" />
                    </TouchableOpacity>
                  ))}
                </Animated.View>

                {/* Suggested Routes */}
                <Animated.View style={[styles.sectionWrapper, { transform: [{ translateY: sectionAnims[4] }] }]}>
                  <Text style={styles.sectionTitle}>Suggested Routes</Text>
                  <TouchableOpacity style={styles.suggestedCard}>
                    <View style={styles.suggestedHeader}>
                      <View style={styles.fastestBadge}>
                        <Zap size={10} color="#1ea2b1" style={{ marginRight: 4 }} />
                        <Text style={styles.fastestText}>FASTEST</Text>
                      </View>
                      <Bus size={22} color="#FFFFFF" />
                    </View>
                    <Text style={styles.suggestedTitle}>Sea Point Promenade</Text>
                    <Text style={styles.suggestedSubtitle}>22 min via M6 Coastal Route</Text>
                  </TouchableOpacity>
                </Animated.View>
              </View>
            )}
          </ScrollView>
        )}
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  safeAreaDesktop: {
    backgroundColor: '#000000',
  },

  // Header Styles
  headerContainer: {
    paddingTop: Platform.OS === 'ios' ? 12 : 30,
    paddingHorizontal: 20,
    paddingBottom: 20,
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
  },
  headerContainerDesktop: {
    paddingHorizontal: 32,
    paddingTop: 16,
    paddingBottom: 20,
    borderBottomWidth: 0,
    backgroundColor: 'transparent',
  },

  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTopRowDesktop: {
    marginBottom: 16,
  },

  backButton: {
    backgroundColor: '#1a1a1a',
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },

  headerTitleContainer: {
    flex: 1,
    alignItems: 'flex-end',
  },
  headerTitleContainerDesktop: {
    paddingRight: 40,
  },

  headerTitle: {
    fontSize: 25,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerTitleDesktop: {
    fontSize: 24,
  },

  headerSubtitle: {
    fontSize: 16,
    color: '#888888',
    lineHeight: 22,
  },
  headerSubtitleDesktop: {
    fontSize: 18,
    textAlign: 'right',
    lineHeight: 24,
  },

  // Clear Search Button
  clearSearchButton: {
    padding: 4,
    marginLeft: 8,
  },

  // Base styles
  container: {
    flex: 1,
    backgroundColor: '#000000',
    width: '100%',
  },
  containerDesktop: {
    width: '100%',
  },

  // Desktop wrapper styles
  desktopScrollWrapper: {
    flex: 1,
    width: '100%',
  },
  desktopScrollContent: {
    flexGrow: 1,
    width: '100%',
  },
  desktopContentWrapper: {
    width: '100%',
    maxWidth: 1200,
    alignSelf: 'center',
  },

  searchContainer: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 44 : 34,
    paddingBottom: 16,
    width: '100%',
    backgroundColor: '#000000',
  },
  searchContainerDesktop: {
    paddingHorizontal: 32,
    paddingTop: 20,
    paddingBottom: 20,
  },



  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1D1E',
    borderRadius: 28,
    paddingHorizontal: 20,
    height: 56,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  searchInputContainerDesktop: {
    borderRadius: 28,
    paddingHorizontal: 20,
    height: 56,
    maxWidth: 800,
    alignSelf: 'center',
    width: '100%',
  },

  searchInput: {
    flex: 1,
    marginLeft: 12,
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: 'System',
  },
  searchInputDesktop: {
    marginLeft: 10,
    fontSize: 15,
  },

  tabsWrapper: {
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
    backgroundColor: '#000000',
    width: '100%',
  },
  tabsWrapperDesktop: {
    borderBottomWidth: 0,
    paddingHorizontal: 32,
    marginBottom: 16,
  },

  filtersContainer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  filtersContainerDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 0,
    paddingVertical: 0,
    gap: 8,
    maxWidth: 800,
    alignSelf: 'center',
    width: '100%',
  },

  filterTab: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#333333',
  },
  filterTabDesktop: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginRight: 0,
  },

  activeFilterTab: {
    backgroundColor: '#1ea2b1',
    borderColor: '#1ea2b1',
  },

  filterText: {
    color: '#888888',
    fontSize: 15,
    marginLeft: 6,
    fontWeight: '500',
  },
  filterTextDesktop: {
    fontSize: 13,
    marginLeft: 4,
  },

  activeFilterText: {
    color: '#FFFFFF',
  },

  resultsContainer: {
    flex: 1,
    width: '100%',
  },
  resultsContainerDesktop: {
    paddingHorizontal: 32,
  },

  resultsContent: {
    padding: 20,
    paddingBottom: 120,
    width: '100%',
  },
  resultsContentDesktop: {
    padding: 0,
    paddingBottom: 40,
  },

  desktopResultsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    width: '100%',
  },

  desktopResultColumn: {
    width: '48%',
    minWidth: 280,
  },

  desktopResultLeft: {},
  desktopResultRight: {},

  resultCard: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333333',
    width: '100%',
  },
  resultCardDesktop: {
    padding: 12,
    marginBottom: 16,
    borderRadius: 10,
  },

  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  resultHeaderDesktop: {
    marginBottom: 10,
  },

  resultInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    marginRight: 12,
  },
  resultInfoDesktop: {
    alignItems: 'center',
  },

  resultIconContainer: {
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  resultIconContainerDesktop: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 10,
  },

  resultDetails: {
    flex: 1,
  },
  resultDetailsDesktop: {},

  resultTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
    lineHeight: 20,
  },
  resultTitleDesktop: {
    fontSize: 15,
    marginBottom: 3,
  },

  resultSubtitle: {
    color: '#888888',
    fontSize: 14,
    lineHeight: 18,
  },
  resultSubtitleDesktop: {
    fontSize: 13,
    lineHeight: 16,
  },

  resultMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resultMetaDesktop: {
    marginTop: 2,
  },

  resultType: {
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  resultTypeDesktop: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },

  resultTypeText: {
    color: '#1ea2b1',
    fontSize: 12,
    fontWeight: '600',
  },
  resultTypeTextDesktop: {
    fontSize: 11,
  },

  // Follow Button Styles
  followButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    borderWidth: 1,
    borderColor: '#1ea2b1',
    minWidth: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },
  followButtonDesktop: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    minWidth: 70,
  },

  followingButton: {
    backgroundColor: '#1ea2b1',
    borderColor: '#1ea2b1',
  },

  followButtonLoading: {
    opacity: 0.7,
  },

  followButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },

  followButtonLoadingContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  followButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1ea2b1',
  },
  followButtonTextDesktop: {
    fontSize: 13,
  },

  followingButtonText: {
    color: '#ffffff',
  },

  followerCountContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  followerCountContainerDesktop: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
  },

  followersText: {
    color: '#1ea2b1',
    fontSize: 12,
    fontWeight: '600',
  },
  followersTextDesktop: {
    fontSize: 11,
  },

  noResultsContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  noResultsContainerDesktop: {
    paddingVertical: 80,
  },

  noResultsTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 20,
    marginBottom: 8,
    textAlign: 'center',
  },
  noResultsTitleDesktop: {
    fontSize: 24,
    marginTop: 24,
    marginBottom: 12,
  },

  noResultsText: {
    color: '#888888',
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 300,
  },
  noResultsTextDesktop: {
    fontSize: 18,
    lineHeight: 24,
    maxWidth: 400,
  },

  emptyStateContainer: {
    flex: 1,
  },
  emptyStateContainerDesktop: {
    paddingTop: 8,
  },

  recommendedTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  recommendedTitleDesktop: {
    fontSize: 22,
    marginBottom: 24,
  },

  loadingRecommended: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  loadingRecommendedDesktop: {
    paddingVertical: 80,
  },

  loadingRecommendedText: {
    color: '#888888',
    fontSize: 16,
  },
  loadingRecommendedTextDesktop: {
    fontSize: 18,
  },

  // Skeleton Loading Styles
  skeletonContainer: {
    flex: 1,
  },
  skeletonContainerDesktop: {},

  skeletonCard: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333333',
  },
  skeletonCardDesktop: {
    padding: 12,
    marginBottom: 16,
    borderRadius: 10,
  },

  skeletonHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  skeletonHeaderDesktop: {
    marginBottom: 10,
  },

  skeletonIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#333333',
  },
  skeletonIconDesktop: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },

  skeletonTextContainer: {
    flex: 1,
    marginLeft: 12,
  },
  skeletonTextContainerDesktop: {
    marginLeft: 10,
  },

  skeletonLine: {
    backgroundColor: '#333333',
    borderRadius: 4,
    marginBottom: 8,
  },

  skeletonTitle: {
    height: 20,
    width: '70%',
  },
  skeletonTitleDesktop: {
    height: 18,
  },

  skeletonSubtitle: {
    height: 16,
    width: '50%',
  },
  skeletonSubtitleDesktop: {
    height: 14,
  },

  skeletonFavorite: {
    width: 80,
    height: 32,
    borderRadius: 20,
    backgroundColor: '#333333',
  },
  skeletonFavoriteDesktop: {
    width: 70,
    height: 28,
    borderRadius: 16,
  },

  skeletonMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  skeletonMetaDesktop: {
    marginTop: 2,
  },

  skeletonTag: {
    width: 70,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#333333',
  },
  skeletonTagDesktop: {
    width: 60,
    height: 20,
    borderRadius: 5,
  },

  skeletonRouteInfo: {
    width: 50,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#333333',
  },
  skeletonRouteInfoDesktop: {
    width: 40,
    height: 18,
    borderRadius: 9,
  },

  // Premium Redesign Styles
  customHeader: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  backIconButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  largeTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
    flex: 1,
    marginLeft: 8,
  },
  settingsButton: {
    width: 40,
    height: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1D1E',
    borderRadius: 16,
    height: 54,
    paddingHorizontal: 16,
  },
  searchBarIcon: {
    marginRight: 12,
  },
  premiumSearchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
  },
  defaultContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  shortcutsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 32,
  },
  shortcutCard: {
    backgroundColor: '#1A1D1E',
    borderRadius: 20,
    padding: 20,
    width: '48%',
    flexDirection: 'column',
    justifyContent: 'center',
  },
  shortcutIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  shortcutTitle: {
    color: '#888888',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
    marginBottom: 4,
  },
  shortcutSubtitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  sectionWrapper: {
    marginBottom: 32,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  clearAllText: {
    color: '#1ea2b1',
    fontSize: 14,
    fontWeight: '600',
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  recentIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1A1D1E',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  recentTextContainer: {
    flex: 1,
  },
  recentTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 4,
  },
  recentSubtitle: {
    color: '#888888',
    fontSize: 14,
  },
  suggestedCard: {
    backgroundColor: '#1A1D1E',
    borderRadius: 24,
    padding: 24,
    marginTop: 10,
  },
  suggestedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  fastestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  fastestText: {
    color: '#1ea2b1',
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  suggestedTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  suggestedSubtitle: {
    color: '#888888',
    fontSize: 15,
  },
  searchResultsWrapper: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
});