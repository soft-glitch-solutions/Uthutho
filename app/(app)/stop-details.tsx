import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  FlatList,
  Linking,
  Platform,
  Dimensions,
  Animated,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import StopBlock from '../../components/stop/StopBlock';
import {
  Plus,
  Map,
  Share2,
  Clock,
  Users,
  Bookmark,
  BookmarkCheck,
  ArrowLeft,
  Navigation,
  CircleAlert as AlertCircle,
  Shield,
  MessageSquare,
  Trophy,
  Route as RouteIcon,
  Calendar,
  MessageCircle
} from 'lucide-react-native';
import * as Sharing from 'expo-sharing';
import { formatTimeAgo } from '../../components/utils';
import SuggestRouteForStopModal from '../../components/home/SuggestRouteForStopModal';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


const ORANGE = '#f97316';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const isDesktop = SCREEN_WIDTH >= 1024;

const WHATSAPP_NUMBER = '+27698826640'; // WhatsApp number for reporting

interface StopInfo {
  last_updated: string;
  avg_wait_time: string;
  busyness_level: number;
  safety_level: number;
  total_waiting: number;
  waiting_users: Array<{
    id: string;
    user_id: string;
    route_id: string;
    transport_type: string;
    created_at: string;
    profiles: {
      first_name: string;
      last_name: string;
      avatar_url: string;
    };
    routes: {
      name: string;
      transport_type: string;
    };
  }>;
}

interface Route {
  id: string;
  name: string;
  transport_type: string;
  cost: number;
  start_point: string;
  end_point: string;
  created_at: string;
  updated_at: string;
  order_number?: number;
  Suggested?: boolean;
}

interface Post {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  profiles: {
    first_name: string;
    last_name: string;
    avatar_url: string;
    selected_title?: string;
  };
}

interface Stop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  image_url?: string;
}

// WhatsApp reporting function
const reportStopOnWhatsApp = (stopName: string, stopId: string) => {
  const message = `Hi! I want to report an issue with the stop "${stopName}".`;
  const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  Linking.openURL(url).catch(err => {
    console.error('Failed to open WhatsApp:', err);
    Alert.alert('Error', 'Could not open WhatsApp. Please make sure WhatsApp is installed.');
  });
};

// Skeleton Loading Component
const SkeletonLoader = ({ colors }) => {
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header Skeleton */}
      <View style={[styles.animatedHeader, { height: 300, backgroundColor: colors.card }]}>
        <View style={styles.headerOverlay} />
        <View style={styles.fixedHeaderActions}>
          <View style={[styles.glassIconButton, { backgroundColor: 'rgba(255,255,255,0.1)' }]} />
          <View style={[styles.glassIconButton, { backgroundColor: 'rgba(255,255,255,0.1)' }]} />
        </View>
      </View>

      <ScrollView style={styles.container}>
        <View style={{ marginTop: 300 }}>
          <View style={styles.content}>
            <View style={[styles.skeletonTextLarge, { backgroundColor: colors.card, width: '40%', height: 16, marginBottom: 8 }]} />
            <View style={[styles.skeletonTextLarge, { backgroundColor: colors.card, width: '80%', height: 32, marginBottom: 16 }]} />
            
            <View style={styles.followerContainer}>
              <View style={[styles.skeletonCircleSmall, { backgroundColor: colors.card }]} />
              <View style={[styles.skeletonTextSmall, { backgroundColor: colors.card, width: 100 }]} />
            </View>

            <View style={styles.actionButtons}>
              <View style={[styles.actionButton, { backgroundColor: colors.card, height: 56 }]} />
              <View style={[styles.actionButton, { backgroundColor: colors.card, height: 56 }]} />
            </View>

            <View style={[styles.skeletonCard, { backgroundColor: colors.card, height: 150, marginTop: 20 }]} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

export default function StopDetailsScreen() {
  const { stopId } = useLocalSearchParams();
  const { colors } = useTheme();
  const router = useRouter();

  const [stopDetails, setStopDetails] = useState<Stop | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFavorite, setIsFavorite] = useState(false);
  const [newPostContent, setNewPostContent] = useState('');
  const [showAddPost, setShowAddPost] = useState(false);
  const [stopInfo, setStopInfo] = useState<StopInfo | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [showSuggestRouteModal, setShowSuggestRouteModal] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [followerCount, setFollowerCount] = useState(0);
  const [activeTab, setActiveTab] = useState<'activity' | 'routes'>('activity');
  const scrollY = useRef(new Animated.Value(0)).current;

  const HEADER_MAX_HEIGHT = 300;
  const HEADER_MIN_HEIGHT = Platform.OS === 'ios' ? 70 : 60;
  const HEADER_SCROLL_DISTANCE = HEADER_MAX_HEIGHT - HEADER_MIN_HEIGHT;

  // Filter posts to only show from this week
  const getThisWeeksPosts = () => {
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    return posts.filter(post => new Date(post.created_at) >= oneWeekAgo);
  };

  const thisWeeksPosts = getThisWeeksPosts();

  useEffect(() => {
    if (stopId) {
      fetchStopDetails();
      loadStopInfo();
      loadStopRoutes();
      loadStopPosts();
      loadFollowerCount();
      checkIfFavorite();

      const subscription = supabase
        .channel('stop_waiting_changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'stop_waiting',
            filter: `stop_id=eq.${stopId}`
          },
          () => {
            loadStopInfo();
          }
        )
        .subscribe();

      return () => {
        subscription.unsubscribe();
      };
    }
  }, [stopId]);

  const checkIfFavorite = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profile } = await supabase
        .from('profiles')
        .select('favorites')
        .eq('id', user.id)
        .single();

      if (profile?.favorites) {
        const isStopFavorite = profile.favorites.some(
          (fav: any) => fav.id === stopId && fav.type === 'stop'
        );
        setIsFavorite(isStopFavorite);
      }
    } catch (error) {
      console.error('Error checking favorite status:', error);
    }
  };

  const loadStopInfo = async () => {
    try {
      const { data: waitingData, error } = await supabase
        .from('stop_waiting')
        .select(`
          *,
          profiles:user_id (first_name, last_name, avatar_url),
          routes:route_id (name, transport_type)
        `)
        .eq('stop_id', stopId)
        .gt('expires_at', new Date().toISOString());

      if (error) throw error;

      const totalWaiting = waitingData?.length || 0;

      let busynessLevel = 1;
      if (totalWaiting >= 10) busynessLevel = 5;
      else if (totalWaiting >= 7) busynessLevel = 4;
      else if (totalWaiting >= 4) busynessLevel = 3;
      else if (totalWaiting >= 2) busynessLevel = 2;
      else busynessLevel = 1;

      let avgWaitTime = '5-10 minutes';
      if (waitingData && waitingData.length > 0) {
        const now = new Date();
        const waitTimes = waitingData.map(waiting => {
          const waitStart = new Date(waiting.created_at);
          return Math.floor((now - waitStart) / (1000 * 60));
        });

        const avgWait = waitTimes.reduce((a, b) => a + b, 0) / waitTimes.length;
        const minWait = Math.max(5, Math.floor(avgWait));
        const maxWait = Math.max(10, Math.floor(avgWait) + 5);
        avgWaitTime = `${minWait}-${maxWait} minutes`;
      }

      setStopInfo({
        last_updated: 'Just now',
        avg_wait_time: avgWaitTime,
        busyness_level: busynessLevel,
        safety_level: 4,
        total_waiting: totalWaiting,
        waiting_users: waitingData || []
      });
    } catch (error) {
      console.error('Error loading stop info:', error);
      setStopInfo({
        last_updated: 'Unknown',
        avg_wait_time: '5-10 minutes',
        busyness_level: 1,
        safety_level: 4,
        total_waiting: 0,
        waiting_users: []
      });
    }
  };

  const loadStopRoutes = async () => {
    try {
      const { data: routeStops, error: routeStopsError } = await supabase
        .from('route_stops')
        .select(`
          route_id,
          order_number,
          routes (
            id,
            name,
            transport_type,
            cost,
            start_point,
            end_point,
            created_at,
            updated_at,
            Suggested
          )
        `)
        .eq('stop_id', stopId)
        .order('order_number', { ascending: true });

      if (routeStopsError) throw routeStopsError;

      const formattedRoutes: Route[] = (routeStops || []).map(routeStop => ({
        ...routeStop.routes,
        order_number: routeStop.order_number
      }));

      setRoutes(formattedRoutes);
    } catch (error) {
      console.error('Error loading stop routes:', error);
      setRoutes([]);
    }
  };

  const loadStopPosts = async () => {
    try {
      const { data, error } = await supabase
        .from('stop_posts')
        .select(`
          *,
          profiles (first_name, last_name, avatar_url, selected_title)
        `)
        .eq('stop_id', stopId)
        .order('created_at', { ascending: false })
        .limit(10);

      if (!error) {
        setPosts(data || []);
      }
    } catch (error) {
      console.error('Error loading stop posts:', error);
    }
  };

  const loadFollowerCount = async () => {
    try {
      const { data, error } = await supabase
        .from('favorites')
        .select('id')
        .eq('entity_type', 'stop')
        .eq('entity_id', stopId);

      if (!error) {
        setFollowerCount(data?.length || 0);
      }
    } catch (error) {
      console.error('Error loading follower count:', error);
    }
  };

  const fetchStopDetails = async () => {
    try {
      const { data, error } = await supabase
        .from('stops')
        .select('*')
        .eq('id', stopId)
        .single();

      if (error) throw error;
      setStopDetails(data);
    } catch (error) {
      console.error('Error fetching stop details:', error);
      Alert.alert('Error', 'Failed to fetch stop details.');
    } finally {
      setIsLoading(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !stopDetails) return;

      const { data: profile } = await supabase
        .from('profiles')
        .select('favorites')
        .eq('id', user.id)
        .single();

      let favorites = profile?.favorites || [];
      const favoriteItem = {
        id: stopDetails.id,
        name: stopDetails.name,
        type: 'stop' as const,
      };

      if (isFavorite) {
        favorites = favorites.filter((fav: any) => !(fav.id === stopDetails.id && fav.type === 'stop'));
      } else {
        favorites = [...favorites, favoriteItem];
      }

      const { error } = await supabase
        .from('profiles')
        .update({ favorites })
        .eq('id', user.id);

      if (!error) {
        setIsFavorite(!isFavorite);
        setFollowerCount(prev => isFavorite ? prev - 1 : prev + 1);
      }
    } catch (error) {
      console.error('Error toggling favorite:', error);
    }
  };

  const openInMaps = () => {
    if (!stopDetails) return;
    const lat = stopDetails.latitude;
    const long = stopDetails.longitude;
    const url = `https://www.google.com/maps/search/?api=1&query=${lat},${long}`;
    Linking.openURL(url).catch((err) => console.error('Error opening map:', err));
  };

  const navigateToRoute = (routeId: string) => {
    router.push(`/route-details?routeId=${routeId}`);
  };

  const handleAddPost = async () => {
    try {
      const userId = (await supabase.auth.getSession()).data.session?.user.id;
      if (!userId) return;

      const { error } = await supabase
        .from('stop_posts')
        .insert({
          stop_id: stopId,
          user_id: userId,
          content: newPostContent,
        });

      if (error) throw error;
      Alert.alert('Success', 'Post added!');
      setNewPostContent('');
      setShowAddPost(false);
      loadStopPosts();
    } catch (error) {
      console.error('Error adding post:', error);
      Alert.alert('Error', 'Failed to add post');
    }
  };

  const handleReportStop = () => {
    if (!stopDetails) return;
    reportStopOnWhatsApp(stopDetails.name, stopDetails.id);
  };

  const renderWaitingUser = ({ item }) => (
    <View style={[styles.waitingUser, isDesktop && styles.waitingUserDesktop, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[styles.userInfo, isDesktop && styles.userInfoDesktop]}>
        <Text style={[styles.userName, isDesktop && styles.userNameDesktop, { color: colors.text }]}>
          {item.profiles.first_name} {item.profiles.last_name}
        </Text>
        <Text style={[styles.waitingFor, isDesktop && styles.waitingForDesktop, { color: colors.text }]}>
          Waiting for {item.routes?.name || item.transport_type}
        </Text>
      </View>
      <Text style={[styles.waitingTime, isDesktop && styles.waitingTimeDesktop, { color: colors.primary }]}>
        {formatTimeAgo(item.created_at)}
      </Text>
    </View>
  );

  const renderPost = (post: Post) => (
    <TouchableOpacity
      style={[styles.postItem, isDesktop && styles.postItemDesktop, { backgroundColor: colors.card }]}
      onPress={() => router.push(`/stop-post-details?postId=${post.id}`)}
    >
      <View style={[styles.postHeader, isDesktop && styles.postHeaderDesktop]}>
        <Image
          source={{ uri: post.profiles.avatar_url || 'https://via.placeholder.com/50' }}
          style={[styles.avatar, isDesktop && styles.avatarDesktop]}
        />
        <View style={[styles.postHeaderText, isDesktop && styles.postHeaderTextDesktop]}>
          <Text style={[styles.userName, isDesktop && styles.userNameDesktop, { color: colors.text }]}>
            {post.profiles.first_name} {post.profiles.last_name}
          </Text>
          {post.profiles.selected_title && (
            <Text style={[styles.selectedTitle, isDesktop && styles.selectedTitleDesktop, { color: colors.primary }]}>
              {post.profiles.selected_title}
            </Text>
          )}
          <Text style={[styles.postTime, isDesktop && styles.postTimeDesktop, { color: colors.text }]}>
            {formatTimeAgo(post.created_at)}
          </Text>
        </View>
      </View>
      <Text style={[styles.postContent, isDesktop && styles.postContentDesktop, { color: colors.text }]}>{post.content}</Text>
      <TouchableOpacity
        style={[styles.shareButton, isDesktop && styles.shareButtonDesktop]}
        onPress={() => Sharing.shareAsync({ message: post.content })}
      >
        <Share2 size={16} color={colors.primary} />
        <Text style={[styles.shareButtonText, isDesktop && styles.shareButtonTextDesktop, { color: colors.primary }]}>Share</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );

  const renderRoute = (route: Route) => {
    const isSuggested = !!route.Suggested;
    return (
      <TouchableOpacity
        key={route.id}
        style={[
          styles.routeItem,
          isDesktop && styles.routeItemDesktop,
          { backgroundColor: colors.card, borderColor: isSuggested ? ORANGE : colors.border },
          isSuggested && { borderLeftWidth: 3, backgroundColor: `${ORANGE}08` },
        ]}
        onPress={() => navigateToRoute(route.id)}
      >
        {isSuggested && (
          <View style={{ flexDirection: 'row', marginBottom: 6 }}>
            <View style={{ backgroundColor: `${ORANGE}18`, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: `${ORANGE}40`, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <RouteIcon size={10} color={ORANGE} />
              <Text style={{ color: ORANGE, fontSize: 10, fontWeight: '700' }}>Community Suggested</Text>
            </View>
          </View>
        )}
        <View style={[styles.routeInfo, isDesktop && styles.routeInfoDesktop]}>
          <Text style={[styles.routeName, isDesktop && styles.routeNameDesktop, { color: colors.text }]}>{route.name}</Text>
          <Text style={[styles.routeDestination, isDesktop && styles.routeDestinationDesktop, { color: colors.text }]}>
            {route.start_point} → {route.end_point}
          </Text>
          <View style={[styles.routeDetails, isDesktop && styles.routeDetailsDesktop]}>
            <Text style={[styles.routeType, isDesktop && styles.routeTypeDesktop, { color: isSuggested ? ORANGE : colors.primary, backgroundColor: isSuggested ? `${ORANGE}20` : `${colors.primary}20` }]}>
              {route.transport_type}
            </Text>
            <Text style={[styles.routeCost, isDesktop && styles.routeCostDesktop, { color: isSuggested ? ORANGE : colors.primary }]}>R {route.cost}</Text>
            <Text style={[styles.stopNumber, isDesktop && styles.stopNumberDesktop, { color: colors.text }]}>
              Stop #{route.order_number}
            </Text>
          </View>
        </View>
        <View style={[styles.routeArrow, isDesktop && styles.routeArrowDesktop]}>
          <Text style={[styles.routeArrowText, isDesktop && styles.routeArrowTextDesktop, { color: colors.text }]}>›</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderTabContent = () => {
    if (activeTab === 'activity') {
      return (
        <View style={[styles.tabContent, isDesktop && styles.tabContentDesktop]}>
          {showAddPost && (
            <View style={[styles.addPostContainer, isDesktop && styles.addPostContainerDesktop, { backgroundColor: colors.card }]}>
              <TextInput
                style={[styles.input, isDesktop && styles.inputDesktop, { color: colors.text, borderColor: colors.border }]}
                placeholder="Share what's happening at this stop..."
                placeholderTextColor={colors.text}
                value={newPostContent}
                onChangeText={setNewPostContent}
                multiline
              />
              <TouchableOpacity
                style={[styles.postButton, isDesktop && styles.postButtonDesktop, { backgroundColor: colors.primary }]}
                onPress={handleAddPost}
              >
                <Text style={[styles.postButtonText, isDesktop && styles.postButtonTextDesktop]}>Post</Text>
              </TouchableOpacity>
            </View>
          )}

          {thisWeeksPosts.length > 0 ? (
            <FlatList
              data={thisWeeksPosts}
              renderItem={({ item }) => renderPost(item)}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              showsVerticalScrollIndicator={false}
            />
          ) : (
            <View style={[styles.emptyState, isDesktop && styles.emptyStateDesktop]}>
              <Calendar size={isDesktop ? 32 : 24} color={colors.text} />
              <Text style={[styles.emptyStateText, isDesktop && styles.emptyStateTextDesktop, { color: colors.text }]}>
                No activity this week
              </Text>
              <Text style={[styles.emptyStateSubtext, isDesktop && styles.emptyStateSubtextDesktop, { color: colors.text }]}>
                Be the first to post an update about this stop
              </Text>
            </View>
          )}
        </View>
      );
    } else {
      return (
        <View style={[styles.tabContent, isDesktop && styles.tabContentDesktop]}>
          {routes.length > 0 ? (
            <FlatList
              data={routes}
              renderItem={({ item }) => renderRoute(item)}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              showsVerticalScrollIndicator={false}
            />
          ) : (
            <View style={[styles.emptyState, isDesktop && styles.emptyStateDesktop]}>
              <RouteIcon size={isDesktop ? 32 : 24} color={colors.text} />
              <Text style={[styles.emptyStateText, isDesktop && styles.emptyStateTextDesktop, { color: colors.text }]}>
                No routes yet
              </Text>
              <Text style={[styles.emptyStateSubtext, isDesktop && styles.emptyStateSubtextDesktop, { color: colors.text }]}>
                Be the first to suggest a route for this stop
              </Text>
              <TouchableOpacity
                style={{ marginTop: 12, backgroundColor: `${ORANGE}18`, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: `${ORANGE}40`, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                onPress={() => setShowSuggestRouteModal(true)}
              >
                <RouteIcon size={14} color={ORANGE} />
                <Text style={{ color: ORANGE, fontWeight: '700', fontSize: 14 }}>Suggest a Route</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      );
    }
  };

  if (isLoading) {
    return <SkeletonLoader colors={colors} />;
  }

  if (!stopDetails) {
    return (
      <View style={[styles.container, isDesktop && styles.containerDesktop, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorText, isDesktop && styles.errorTextDesktop, { color: colors.text }]}>
          Failed to load stop details.
        </Text>
        <TouchableOpacity style={[styles.backButton, isDesktop && styles.backButtonDesktop]} onPress={() => router.back()}>
          <Text style={[styles.backButtonText, isDesktop && styles.backButtonTextDesktop]}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Desktop Layout
  if (isDesktop) {
    return (
      <>
      <ScrollView style={[styles.container, styles.containerDesktop, { backgroundColor: colors.background }]}>
        <View style={styles.desktopWrapper}>
          {/* Left Column - Stop Info */}
          <View style={styles.desktopLeftColumn}>
            {/* Branded Header */}
            <View style={styles.brandedHeaderDesktop}>
              <View style={styles.headerTop}>
                <View style={styles.headerActions}>
                  <TouchableOpacity style={styles.backIconButton} onPress={() => router.back()}>
                    <ArrowLeft size={20} color="#FFF" />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.backIconButton} onPress={toggleFavorite}>
                    {isFavorite ? (
                      <BookmarkCheck size={20} color="#1ea2b1" fill="#1ea2b1" />
                    ) : (
                      <Bookmark size={20} color="#ffffff" />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.headerContent}>
                <Text style={styles.readyText}>Move Smarter</Text>
                <Text style={styles.headingText}>{stopDetails.name}</Text>
              </View>
            </View>

            {/* Stop Image */}
            <View style={[styles.imageContainer, styles.imageContainerDesktop]}>
              {stopDetails?.image_url ? (
                <Image
                  source={{ uri: stopDetails.image_url }}
                  style={styles.image}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.imagePlaceholder, styles.imagePlaceholderDesktop, { backgroundColor: colors.card }]}>
                  <Text style={[styles.hubName, styles.hubNameDesktop, { color: colors.text }]}>{stopDetails.name}</Text>
                </View>
              )}
            </View>

            {/* Stop Info */}
            <View style={[styles.infoSection, styles.infoSectionDesktop]}>

              {/* Follower Count */}
              <View style={[styles.followerContainer, styles.followerContainerDesktop]}>
                <Users size={16} color={colors.primary} />
                <Text style={[styles.followerText, styles.followerTextDesktop, { color: colors.primary }]}>
                  {followerCount} {followerCount === 1 ? 'follower' : 'followers'}
                </Text>
              </View>

              {/* Routes Count */}
              <View style={[styles.followerContainer, styles.followerContainerDesktop, { marginBottom: 0 }]}>
                <RouteIcon size={16} color={colors.primary} />
                <Text style={[styles.followerText, styles.followerTextDesktop, { color: colors.primary }]}>
                  {routes.length} {routes.length === 1 ? 'route' : 'routes'} pass here
                </Text>
              </View>

              {/* Real-time Waiting Information */}
              <View style={[styles.waitingCountContainer, styles.waitingCountContainerDesktop]}>
                <View style={[styles.waitingCountBadge, styles.waitingCountBadgeDesktop, { backgroundColor: `${colors.primary}20` }]}>
                  <Users size={20} color={colors.primary} />
                  <Text style={[styles.waitingCountText, styles.waitingCountTextDesktop, { color: colors.primary }]}>
                    {stopInfo?.total_waiting || 0} people waiting now
                  </Text>
                </View>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={[styles.actionButtons, styles.actionButtonsDesktop]}>
              <TouchableOpacity
                style={[styles.actionButton, styles.actionButtonDesktop, { backgroundColor: colors.primary }]}
                onPress={openInMaps}
              >
                <Navigation size={20} color="#ffffff" />
                <Text style={[styles.actionButtonText, styles.actionButtonTextDesktop]}>Directions</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionButton, styles.actionButtonDesktop, { backgroundColor: colors.primary }]}
                onPress={() => {
                  if (isFavorite) {
                    router.push('/(tabs)/feeds');
                  } else {
                    router.push(`/community-preview?communityId=${stopDetails.id}&communityType=stop&communityName=${encodeURIComponent(stopDetails.name)}`);
                  }
                }}
              >
                <MessageSquare size={20} color="#ffffff" />
                <Text style={[styles.actionButtonText, styles.actionButtonTextDesktop]}>
                  {isFavorite ? 'View Posts' : 'Preview Posts'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Leaderboard Button */}
            <View style={[styles.section, styles.sectionDesktop]}>
              <TouchableOpacity
                style={[styles.leaderboardButton, styles.leaderboardButtonDesktop, { backgroundColor: colors.primary }]}
                onPress={() => router.push(`/FilteredLeaderboard?entityId=${stopId}&entityType=stop&name=${encodeURIComponent(stopDetails.name)}`)}
              >
                <Trophy size={20} color="#ffffff" />
                <Text style={[styles.leaderboardButtonText, styles.leaderboardButtonTextDesktop]}>Leaderboard</Text>
              </TouchableOpacity>
            </View>

            {/* Report Stop Button */}
            <TouchableOpacity
              style={[styles.reportStopButton, styles.reportStopButtonDesktop, { backgroundColor: '#25D366' }]}
              onPress={handleReportStop}
            >
              <MessageCircle size={20} color="#ffffff" />
              <Text style={[styles.reportStopButtonText, styles.reportStopButtonTextDesktop]}>Report Stop</Text>
            </TouchableOpacity>

            {/* Stop Information Card */}
            <View style={[styles.section, styles.sectionDesktop]}>
              <View style={[styles.infoCard, styles.infoCardDesktop, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.infoRow, styles.infoRowDesktop]}>
                  <Clock size={16} color={colors.primary} />
                  <Text style={[styles.infoLabel, styles.infoLabelDesktop, { color: colors.text }]}>Last Updated:</Text>
                  <Text style={[styles.infoValue, styles.infoValueDesktop, { color: colors.text }]}>{stopInfo?.last_updated || 'Unknown'}</Text>
                </View>
                <View style={[styles.infoRow, styles.infoRowDesktop]}>
                  <Users size={16} color={colors.primary} />
                  <Text style={[styles.infoLabel, styles.infoLabelDesktop, { color: colors.text }]}>Avg. Wait Time:</Text>
                  <Text style={[styles.infoValue, styles.infoValueDesktop, { color: colors.text }]}>{stopInfo?.avg_wait_time || 'Unknown'}</Text>
                </View>
                <View style={[styles.infoRow, styles.infoRowDesktop]}>
                  <AlertCircle size={16} color={colors.primary} />
                  <Text style={[styles.infoLabel, styles.infoLabelDesktop, { color: colors.text }]}>Busyness Level:</Text>
                  <View style={[styles.busynessMeter, styles.busynessMeterDesktop]}>
                    {[1, 2, 3, 4, 5].map((level) => (
                      <View
                        key={level}
                        style={[
                          styles.busynessDot,
                          level <= (stopInfo?.busyness_level || 0)
                            ? [styles.busynessDotActive, { backgroundColor: colors.primary }]
                            : [styles.busynessDotInactive, { backgroundColor: colors.border }]
                        ]}
                      />
                    ))}
                    <Text style={[styles.busynessText, styles.busynessTextDesktop, { color: colors.text }]}>
                      {stopInfo?.busyness_level || 0}/5
                    </Text>
                  </View>
                </View>
                <View style={[styles.infoRow, styles.infoRowDesktop]}>
                  <Shield size={16} color={colors.primary} />
                  <Text style={[styles.infoLabel, styles.infoLabelDesktop, { color: colors.text }]}>Safety Rating:</Text>
                  <Text style={[styles.infoValue, styles.infoValueDesktop, { color: colors.text }]}>{stopInfo?.safety_level || 0}/5</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Right Column - Content */}
          <View style={styles.desktopRightColumn}>
            {/* Tab Selectors */}
            <View style={[styles.tabContainer, styles.tabContainerDesktop]}>
              <TouchableOpacity
                style={[
                  styles.tab,
                  styles.tabDesktop,
                  activeTab === 'activity' && [styles.activeTab, { backgroundColor: colors.primary }]
                ]}
                onPress={() => setActiveTab('activity')}
              >
                <MessageSquare size={16} color={activeTab === 'activity' ? '#ffffff' : colors.text} />
                <Text style={[
                  styles.tabText,
                  styles.tabTextDesktop,
                  { color: activeTab === 'activity' ? '#ffffff' : colors.text }
                ]}>
                  Recent Activity ({thisWeeksPosts.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.tab,
                  styles.tabDesktop,
                  activeTab === 'routes' && [styles.activeTab, { backgroundColor: colors.primary }]
                ]}
                onPress={() => setActiveTab('routes')}
              >
                <RouteIcon size={16} color={activeTab === 'routes' ? '#ffffff' : colors.text} />
                <Text style={[
                  styles.tabText,
                  styles.tabTextDesktop,
                  { color: activeTab === 'routes' ? '#ffffff' : colors.text }
                ]}>
                  Routes ({routes.length})
                </Text>
              </TouchableOpacity>
            </View>

            {/* Tab Content */}
            {renderTabContent()}
          </View>
        </View>
      </ScrollView>
      <SuggestRouteForStopModal
        visible={showSuggestRouteModal}
        onClose={() => setShowSuggestRouteModal(false)}
        stopId={stopId as string || ''}
        stopName={stopDetails?.name || ''}
        onSuccess={() => { setShowSuggestRouteModal(false); loadStopRoutes(); }}
      />
    </>
    );
  }

  const headerTranslateY = scrollY.interpolate({
    inputRange: [0, HEADER_SCROLL_DISTANCE],
    outputRange: [0, -HEADER_SCROLL_DISTANCE],
    extrapolate: 'clamp',
  });

  const imageScale = scrollY.interpolate({
    inputRange: [-HEADER_MAX_HEIGHT, 0],
    outputRange: [2, 1],
    extrapolateLeft: 'extend',
    extrapolateRight: 'clamp',
  });

  const headerOpacity = scrollY.interpolate({
    inputRange: [0, HEADER_SCROLL_DISTANCE / 2, HEADER_SCROLL_DISTANCE],
    outputRange: [0, 0, 1],
    extrapolate: 'clamp',
  });

  const brandOpacity = scrollY.interpolate({
    inputRange: [0, HEADER_SCROLL_DISTANCE / 2],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  // Mobile Layout
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Animated.ScrollView
        style={styles.container}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true }
        )}
      >
        <View style={{ marginTop: HEADER_MAX_HEIGHT }}>
          <View style={styles.content}>
            {/* Stop Info Header */}
            <View style={styles.infoSection}>
              <Text style={styles.readyText}>Move Smarter</Text>
              <Text style={[styles.headingText, { color: colors.text }]}>{stopDetails.name}</Text>
              
              {/* Follower Count */}
              <View style={styles.followerContainer}>
                <Users size={16} color={colors.primary} />
                <Text style={[styles.followerText, { color: colors.primary }]}>
                  {followerCount} {followerCount === 1 ? 'follower' : 'followers'}
                </Text>
              </View>

              {/* Routes Count */}
              <View style={[styles.followerContainer, { marginBottom: 0 }]}>
                <RouteIcon size={16} color={colors.primary} />
                <Text style={[styles.followerText, { color: colors.primary }]}>
                  {routes.length} {routes.length === 1 ? 'route' : 'routes'} pass here
                </Text>
              </View>

              {/* Real-time Waiting Information */}
              <View style={styles.waitingCountContainer}>
                <View style={[styles.waitingCountBadge, { backgroundColor: `${colors.primary}20` }]}>
                  <Users size={20} color={colors.primary} />
                  <Text style={[styles.waitingCountText, { color: colors.primary }]}>
                    {stopInfo?.total_waiting || 0} people waiting now
                  </Text>
                </View>
              </View>
            </View>

        {/* Action Buttons */}
        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.primary }]}
            onPress={openInMaps}
          >
            <Navigation size={20} color="#ffffff" />
            <Text style={styles.actionButtonText}>Directions</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.primary }]}
            onPress={() => {
              if (isFavorite) {
                // If it's a favorite, go to feeds
                router.push('/(tabs)/feeds');
              } else {
                // If it's NOT a favorite, go to preview
                router.push(`/community-preview?communityId=${stopDetails.id}&communityType=stop&communityName=${encodeURIComponent(stopDetails.name)}`);
              }
            }}
          >
            <MessageSquare size={20} color="#ffffff" />
            <Text style={styles.actionButtonText}>
              {isFavorite ? 'View Posts' : 'Preview Posts'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Leaderboard Button */}
        <View style={styles.section}>
          <TouchableOpacity
            style={[styles.leaderboardButton, { backgroundColor: colors.primary }]}
            onPress={() => router.push(`/FilteredLeaderboard?entityId=${stopId}&entityType=stop&name=${encodeURIComponent(stopDetails.name)}`)}
          >
            <Trophy size={20} color="#ffffff" />
            <Text style={styles.leaderboardButtonText}>Leaderboard</Text>
          </TouchableOpacity>
        </View>

        {/* Report Stop Button */}
        <TouchableOpacity
          style={[styles.reportStopButton, { backgroundColor: '#25D366' }]}
          onPress={handleReportStop}
        >
          <MessageCircle size={20} color="#ffffff" />
          <Text style={styles.reportStopButtonText}>Report Stop</Text>
        </TouchableOpacity>

        {/* Stop Information Card */}
        <View style={styles.section}>
          <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.infoRow}>
              <Clock size={16} color={colors.primary} />
              <Text style={[styles.infoLabel, { color: colors.text }]}>Last Updated:</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>{stopInfo?.last_updated || 'Unknown'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Users size={16} color={colors.primary} />
              <Text style={[styles.infoLabel, { color: colors.text }]}>Avg. Wait Time:</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>{stopInfo?.avg_wait_time || 'Unknown'}</Text>
            </View>
            <View style={styles.infoRow}>
              <AlertCircle size={16} color={colors.primary} />
              <Text style={[styles.infoLabel, { color: colors.text }]}>Busyness Level:</Text>
              <View style={styles.busynessMeter}>
                {[1, 2, 3, 4, 5].map((level) => (
                  <View
                    key={level}
                    style={[
                      styles.busynessDot,
                      level <= (stopInfo?.busyness_level || 0)
                        ? [styles.busynessDotActive, { backgroundColor: colors.primary }]
                        : [styles.busynessDotInactive, { backgroundColor: colors.border }]
                    ]}
                  />
                ))}
                <Text style={[styles.busynessText, { color: colors.text }]}>
                  {stopInfo?.busyness_level || 0}/5
                </Text>
              </View>
            </View>
            <View style={styles.infoRow}>
              <Shield size={16} color={colors.primary} />
              <Text style={[styles.infoLabel, { color: colors.text }]}>Safety Rating:</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>{stopInfo?.safety_level || 0}/5</Text>
            </View>
          </View>
        </View>

        {/* Tab Selectors */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[
              styles.tab,
              activeTab === 'activity' && [styles.activeTab, { backgroundColor: colors.primary }]
            ]}
            onPress={() => setActiveTab('activity')}
          >
            <MessageSquare size={16} color={activeTab === 'activity' ? '#ffffff' : colors.text} />
            <Text style={[
              styles.tabText,
              { color: activeTab === 'activity' ? '#ffffff' : colors.text }
            ]}>
              Recent Activity ({thisWeeksPosts.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tab,
              activeTab === 'routes' && [styles.activeTab, { backgroundColor: colors.primary }]
            ]}
            onPress={() => setActiveTab('routes')}
          >
            <RouteIcon size={16} color={activeTab === 'routes' ? '#ffffff' : colors.text} />
            <Text style={[
              styles.tabText,
              { color: activeTab === 'routes' ? '#ffffff' : colors.text }
            ]}>
              Routes ({routes.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Tab Content */}
        {renderTabContent()}
      </View>
    </View>
  </Animated.ScrollView>

  {/* Animated Sticky Header Image */}
  <Animated.View
    style={[
      styles.animatedHeader,
      {
        height: HEADER_MAX_HEIGHT,
        transform: [{ translateY: headerTranslateY }],
      },
    ]}
  >
    <Animated.Image
      source={stopDetails.image_url ? { uri: stopDetails.image_url } : require('@/assets/images/school-header.jpg')}
      style={[
        styles.headerImage,
        {
          transform: [{ scale: imageScale }],
        },
      ]}
      resizeMode="cover"
    />
    <View style={styles.headerOverlay} />



    {/* Sticky Title (Visible when collapsed) */}
    <Animated.View style={[styles.stickyTitleContainer, { opacity: headerOpacity }]}>
      <Text style={styles.stickyTitle} numberOfLines={1}>{stopDetails.name}</Text>
    </Animated.View>

    {/* Fixed Back/Favorite Buttons */}
    <View style={styles.fixedHeaderActions}>
      <TouchableOpacity style={styles.glassIconButton} onPress={() => router.back()}>
        <ArrowLeft size={20} color="#FFF" />
      </TouchableOpacity>
      <TouchableOpacity style={styles.glassIconButton} onPress={toggleFavorite}>
        {isFavorite ? (
          <BookmarkCheck size={20} color="#1ea2b1" fill="#1ea2b1" />
        ) : (
          <Bookmark size={20} color="#ffffff" />
        )}
      </TouchableOpacity>
    </View>
  </Animated.View>
  <SuggestRouteForStopModal
    visible={showSuggestRouteModal}
    onClose={() => setShowSuggestRouteModal(false)}
    stopId={typeof stopId === 'string' ? stopId : (stopId?.[0] || '')}
    stopName={stopDetails?.name || ''}
    onSuccess={() => { setShowSuggestRouteModal(false); loadStopRoutes(); }}
  />
</View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  containerDesktop: {
    width: '100%',
  },

  // Desktop layout
  desktopWrapper: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    paddingTop: 24,
    maxWidth: 1200,
    alignSelf: 'center',
    width: '100%',
  },
  desktopLeftColumn: {
    width: '45%',
    paddingRight: 24,
  },
  desktopRightColumn: {
    width: '55%',
    paddingLeft: 24,
  },

  // Header
  headerDesktop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 24,
    backgroundColor: 'transparent',
  },
  backButtonDesktop: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  favoriteButtonDesktop: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },

  // Image
  imageContainerDesktop: {
    height: 280,
    marginBottom: 24,
  },
  imagePlaceholderDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Info Section
  infoSectionDesktop: {
    marginBottom: 24,
  },
  hubNameDesktop: {
    fontSize: 32,
    marginBottom: 12,
  },

  // Follower container
  followerContainerDesktop: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
  },
  followerTextDesktop: {
    fontSize: 15,
    marginLeft: 6,
  },

  // Waiting count
  waitingCountContainerDesktop: {
    marginBottom: 24,
  },
  waitingCountBadgeDesktop: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
  },
  waitingCountTextDesktop: {
    fontSize: 15,
    marginLeft: 8,
  },

  // Action buttons
  actionButtonsDesktop: {
    marginBottom: 24,
    gap: 16,
  },
  actionButtonDesktop: {
    paddingVertical: 14,
    borderRadius: 10,
  },
  actionButtonTextDesktop: {
    fontSize: 15,
    marginLeft: 10,
  },

  // Leaderboard Button
  leaderboardButton: {
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  leaderboardButtonDesktop: {
    paddingVertical: 14,
    borderRadius: 10,
    marginBottom: 16,
  },
  leaderboardButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  leaderboardButtonTextDesktop: {
    fontSize: 15,
    marginLeft: 10,
  },

  // Report Stop Button
  reportStopButton: {
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  reportStopButtonDesktop: {
    paddingVertical: 14,
    borderRadius: 10,
    marginBottom: 24,
  },
  reportStopButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  reportStopButtonTextDesktop: {
    fontSize: 15,
    marginLeft: 10,
  },

  // Section
  sectionDesktop: {
    marginBottom: 24,
  },

  // Info Card
  infoCardDesktop: {
    padding: 20,
    borderRadius: 12,
  },
  infoRowDesktop: {
    marginBottom: 14,
  },
  infoLabelDesktop: {
    fontSize: 15,
    marginLeft: 10,
  },
  infoValueDesktop: {
    fontSize: 15,
  },

  // Busyness meter
  busynessMeterDesktop: {
    gap: 6,
  },
  busynessTextDesktop: {
    fontSize: 15,
    marginLeft: 10,
  },

  // Tab container
  tabContainerDesktop: {
    marginBottom: 24,
    borderRadius: 10,
    padding: 6,
  },
  tabDesktop: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  tabTextDesktop: {
    fontSize: 13,
  },

  // Tab content
  tabContentDesktop: {
    minHeight: 300,
  },

  // Empty state
  emptyStateDesktop: {
    paddingVertical: 60,
  },
  emptyStateTextDesktop: {
    fontSize: 18,
    marginTop: 16,
  },
  emptyStateSubtextDesktop: {
    fontSize: 15,
    maxWidth: 400,
  },

  // Post item
  postItemDesktop: {
    padding: 18,
    borderRadius: 10,
    marginBottom: 10,
  },
  postHeaderDesktop: {
    marginBottom: 14,
  },
  avatarDesktop: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 14,
  },
  postHeaderTextDesktop: {
    flex: 1,
  },
  userNameDesktop: {
    fontSize: 15,
  },
  selectedTitleDesktop: {
    fontSize: 13,
    marginTop: 2,
  },
  postTimeDesktop: {
    fontSize: 12,
    marginTop: 2,
  },
  postContentDesktop: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 14,
  },
  shareButtonDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  shareButtonTextDesktop: {
    fontSize: 13,
    marginLeft: 6,
  },

  // Route item
  routeItemDesktop: {
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  routeInfoDesktop: {
    flex: 1,
  },
  routeNameDesktop: {
    fontSize: 15,
  },
  routeDestinationDesktop: {
    fontSize: 13,
  },
  routeDetailsDesktop: {
    gap: 10,
  },
  routeTypeDesktop: {
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  routeCostDesktop: {
    fontSize: 13,
  },
  stopNumberDesktop: {
    fontSize: 11,
  },
  routeArrowDesktop: {
    marginLeft: 8,
  },
  routeArrowTextDesktop: {
    fontSize: 22,
  },

  // Add post container
  addPostContainerDesktop: {
    padding: 18,
    borderRadius: 10,
    marginBottom: 16,
  },
  inputDesktop: {
    padding: 12,
    fontSize: 15,
    minHeight: 100,
  },
  postButtonDesktop: {
    padding: 14,
    borderRadius: 8,
  },
  postButtonTextDesktop: {
    fontSize: 15,
  },

  // Waiting user
  waitingUserDesktop: {
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  userInfoDesktop: {
    flex: 1,
  },
  userNameDesktop: {
    fontSize: 15,
  },
  waitingForDesktop: {
    fontSize: 13,
  },
  waitingTimeDesktop: {
    fontSize: 13,
  },

  // Error
  errorTextDesktop: {
    fontSize: 20,
  },
  backButtonTextDesktop: {
    fontSize: 15,
  },

  // Keep all existing mobile styles below
  content: {
    padding: 20,
  },
  animatedHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#000',
    overflow: 'hidden',
    zIndex: 10,
  },
  headerImage: {
    width: '100%',
    height: '100%',
  },
  headerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  stickyTitleContainer: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 60,
  },
  stickyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFF',
    fontStyle: 'italic',
  },
  fixedHeaderActions: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 55 : 35,
    right: 20,
    flexDirection: 'row',
    gap: 12,
    zIndex: 20,
  },
  glassIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  imageContainer: {
    display: 'none',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
  },
  infoSection: {
    marginBottom: 20,
  },
  readyText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#1ea2b1',
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 8,
  },
  headingText: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#FFF',
    marginBottom: 16,
    letterSpacing: -1,
  },
  followerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    alignSelf: 'flex-start',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(30, 162, 177, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(30, 162, 177, 0.2)',
  },
  followerText: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  waitingCountContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  waitingCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  waitingCountText: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  actionButtons: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 12,
  },
  actionButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  infoCard: {
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  infoLabel: {
    fontSize: 14,
    marginLeft: 8,
    flex: 1,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  busynessMeter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  busynessDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 1,
  },
  busynessDotActive: {},
  busynessDotInactive: {},
  busynessText: {
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 8,
  },
  waitingUser: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 4,
  },
  waitingFor: {
    fontSize: 14,
  },
  waitingTime: {
    fontSize: 14,
  },
  // Tab Styles
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 8,
  },
  activeTab: {
    backgroundColor: '#1ea2b1',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
  },
  tabContent: {
    minHeight: 200,
  },
  // Post Styles
  postItem: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  postHeader: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 12,
  },
  postHeaderText: {
    flex: 1,
  },
  selectedTitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  postTime: {
    fontSize: 12,
    marginTop: 2,
  },
  postContent: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  shareButtonText: {
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 4,
  },
  // Route Styles
  routeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  routeInfo: {
    flex: 1,
  },
  routeName: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 4,
  },
  routeDestination: {
    fontSize: 14,
    marginBottom: 8,
  },
  routeDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  routeType: {
    fontSize: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  routeCost: {
    fontSize: 14,
    fontWeight: '500',
  },
  stopNumber: {
    fontSize: 12,
  },
  routeArrow: {
    marginLeft: 12,
  },
  routeArrowText: {
    fontSize: 24,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyStateText: {
    fontSize: 16,
    marginTop: 12,
    textAlign: 'center',
  },
  emptyStateSubtext: {
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
    maxWidth: 300,
  },
  addPostContainer: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
    fontSize: 16,
    minHeight: 80,
  },
  postButton: {
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
  },
  postButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  // Skeleton styles
  skeletonCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  skeletonImage: {
    height: 200,
    borderRadius: 16,
    marginBottom: 20,
  },
  skeletonTextLarge: {
    height: 28,
    width: '70%',
    borderRadius: 8,
    marginBottom: 12,
  },
  skeletonTextMedium: {
    height: 16,
    width: '50%',
    borderRadius: 4,
    marginBottom: 8,
  },
  skeletonTextSmall: {
    height: 12,
    width: '30%',
    borderRadius: 4,
    marginBottom: 4,
  },
  skeletonBadge: {
    height: 32,
    width: 150,
    borderRadius: 20,
    marginBottom: 20,
  },
  skeletonCard: {
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
  },
  skeletonInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  skeletonCircleSmall: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  skeletonActionButtons: {
    flexDirection: 'row',
    marginBottom: 20,
    gap: 12,
  },
  skeletonButton: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    marginBottom: 16,
  },
  skeletonTabContainer: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },
  skeletonTab: {
    flex: 1,
    height: 44,
    borderRadius: 8,
  },
  skeletonTabContent: {
    minHeight: 200,
  },
  skeletonPost: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  skeletonPostHeader: {
    flexDirection: 'row',
    marginBottom: 12,
    gap: 12,
  },
  skeletonInfoSection: {
    marginBottom: 20,
  },
  errorText: {
    textAlign: 'center',
    fontSize: 16,
  },
  backButtonText: {
    color: '#1ea2b1',
    fontSize: 16,
    fontWeight: '600',
  },
});