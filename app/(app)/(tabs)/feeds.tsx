// screens/FeedsScreen.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Platform,
  Share,
  Dimensions,
  ScrollView,
  Image,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Users, MessageSquare } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hook/useAuth';
import * as FileSystem from 'expo-file-system';
import { captureRef } from 'react-native-view-shot';
import { Animated } from 'react-native';
import Reanimated, { FadeInUp, SlideInUp } from 'react-native-reanimated';
import { useTutorial } from '@/context/TutorialContext';
import { useTheme } from '@/context/ThemeContext';


// Import components (Remove AddCommunityScreen import)
import Header from '@/components/feeds/Header';
import CommunityTabs from '@/components/feeds/CommunityTabs';
import PostCreationModal from '@/components/feeds/PostCreationModal';
import EmptyState from '@/components/feeds/EmptyState';
import SkeletonLoader from '@/components/feeds/SkeletonLoader';
import PostCard from '@/components/feeds/PostCard';
import EmptyPosts from '@/components/feeds/EmptyPosts';
import TransportNewsSection from '@/components/feeds/TransportNewsSection';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const isDesktop = SCREEN_WIDTH >= 1024;
const IS_SMALL_SCREEN = SCREEN_HEIGHT < 700;

const ALL_COMMUNITY: Community = {
  id: 'all_communities',
  name: 'All',
  type: 'hub', // dummy
  latitude: 0,
  longitude: 0,
};

// Define basic types locally to avoid import issues
interface Community {
  id: string;
  name: string;
  type: 'hub' | 'stop';
  latitude: number;
  longitude: number;
  address?: string;
  image?: string;
}

interface UserProfile {
  first_name: string;
  last_name: string;
  selected_title: string;
  avatar_url?: string;
}

interface PostReaction {
  id: string;
  reaction_type: string;
  user_id: string;
  post_hub_id?: string;
  post_stop_id?: string;
}

interface PostComment {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  profiles: UserProfile;
}

interface Post {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  hub_id?: string;
  stop_id?: string;
  profiles: UserProfile;
  post_reactions: PostReaction[];
  post_comments: PostComment[];
}

type PostFilter = 'week' | 'today' | 'all';

const WeekRangeHeader: React.FC<{
  weekRange: string;
  postFilter: PostFilter;
  setPostFilter: (filter: PostFilter) => void;
  isDesktop?: boolean;
}> = ({ weekRange, postFilter, setPostFilter, isDesktop = false }) => {
  const { colors } = useTheme();

  return (
    <View style={[
      styles.weekRangeWrapper,
      isDesktop && styles.weekRangeWrapperDesktop,
      { backgroundColor: isDesktop ? colors.card : colors.background, borderColor: colors.border },
    ]}>
      <Text style={[styles.weekRangeText, isDesktop && styles.weekRangeTextDesktop, { color: colors.textSecondary }]}>{weekRange}</Text>
      <View style={[styles.filterButtons, isDesktop && styles.filterButtonsDesktop]}>
        <TouchableOpacity onPress={() => setPostFilter('week')}>
          <Text style={[
            styles.filterText,
            isDesktop && styles.filterTextDesktop,
            postFilter === 'week' ? styles.filterTextActive : { color: colors.mutedText }
          ]}>
            This Week
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setPostFilter('today')}>
          <Text style={[
            styles.filterText,
            isDesktop && styles.filterTextDesktop,
            postFilter === 'today' ? styles.filterTextActive : { color: colors.mutedText }
          ]}>
            Today
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setPostFilter('all')}>
          <Text style={[
            styles.filterText,
            isDesktop && styles.filterTextDesktop,
            postFilter === 'all' ? styles.filterTextActive : { color: colors.mutedText }
          ]}>
            All
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// PreviewHeader has been replaced by CommunityHero for a more premium experience


import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function FeedsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { refs } = useTutorial();
  const userId = user?.id ?? '';
  const router = useRouter();
  const params = useLocalSearchParams();
  const viewShotRefs = useRef<Record<string, any>>({});

  // State (Remove showAddCommunity state)
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [newPost, setNewPost] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Remove: const [showAddCommunity, setShowAddCommunity] = useState(false);
  const [allCommunities, setAllCommunities] = useState<Community[]>([]);
  // Remove: const [searchQuery, setSearchQuery] = useState('');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [weekRange, setWeekRange] = useState('');
  const [postFilter, setPostFilter] = useState<PostFilter>('week');
  const [sharingPost, setSharingPost] = useState(false);
  const [showPostModal, setShowPostModal] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Preview state
  const scrollY = useRef(new Animated.Value(0)).current;
  const [previewMode, setPreviewMode] = useState(false);
  const [previewCommunity, setPreviewCommunity] = useState<Community | null>(null);
  const [isFollowingPreview, setIsFollowingPreview] = useState(false);

  // UUID validation
  const isValidUUID = (str: string): boolean => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
  };

  // Get current week range
  const getCurrentWeekRange = () => {
    const now = new Date();
    const day = now.getDay();
    const diffToMonday = (day + 6) % 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - diffToMonday);
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    return { monday, sunday };
  };

  // Fetch user profile for avatar
  useEffect(() => {
    if (userId) {
      loadUserProfile();
    }
  }, [userId]);

  const loadUserProfile = async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('first_name, last_name, selected_title, avatar_url')
        .eq('id', userId)
        .single();

      if (error) throw error;
      if (data) {
        setUserProfile(data as UserProfile);
      }
    } catch (error) {
      console.error('Error loading user profile in Feeds:', error);
    }
  };

  // Check for preview parameters
  useEffect(() => {
    if (params.previewHub && params.hubName) {
      let hubData = null;
      if (params.hubData) {
        try {
          hubData = JSON.parse(params.hubData as string);
        } catch (error) {
          console.error('Error parsing hub data:', error);
        }
      }

      const previewComm: Community = {
        id: params.previewHub as string,
        name: params.hubName as string,
        type: (params.hubType as 'hub' | 'stop') || 'hub',
        latitude: hubData?.latitude || 0,
        longitude: hubData?.longitude || 0,
        address: hubData?.address,
        image: hubData?.image || hubData?.image_url,
      };

      setPreviewCommunity(previewComm);
      setPreviewMode(true);
      setSelectedCommunity(previewComm);

      // Check if user is already following this community
      checkIfFollowingPreview(previewComm.id);
    } else {
      setPreviewMode(false);
      setPreviewCommunity(null);
    }
  }, [params]);

  const checkIfFollowingPreview = (communityId: string) => {
    // Use existing favorites check logic
    const isFav = communities.some(community => community.id === communityId);
    setIsFollowingPreview(isFav);
  };

  const followPreviewCommunity = async () => {
    if (!previewCommunity) return;

    try {
      await toggleFavorite(previewCommunity.id);
      setIsFollowingPreview(true);

      // Refresh communities to include the new one
      if (user?.id) {
        await loadFavoriteCommunities(user.id);
      }

      Alert.alert('Success', `You're now following ${previewCommunity.name}!`, [
        { text: 'OK', onPress: () => setPreviewMode(false) }
      ]);

    } catch (error) {
      console.error('Error following community:', error);
      Alert.alert('Error', 'Failed to follow community. Please try again.');
    }
  };

  const unfollowPreviewCommunity = async () => {
    if (!previewCommunity) return;

    try {
      await toggleFavorite(previewCommunity.id);
      setIsFollowingPreview(false);

      // Refresh communities
      if (user?.id) {
        await loadFavoriteCommunities(user.id);
      }

      Alert.alert('Success', `You've unfollowed ${previewCommunity.name}`);

    } catch (error) {
      console.error('Error unfollowing community:', error);
      Alert.alert('Error', 'Failed to unfollow community. Please try again.');
    }
  };

  // Data loading functions
  const loadFavoriteCommunities = useCallback(async (uid: string) => {
    if (!uid || !isValidUUID(uid)) return;

    try {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('favorites')
        .eq('id', uid)
        .single();

      if (error) throw error;

      const favorites = (profile?.favorites ?? []) as Array<string | { id: string; type?: 'hub' | 'stop' }>;
      const favoriteIds = favorites
        .map((f) => (typeof f === 'string' ? f : f?.id))
        .filter((id): id is string => !!id && isValidUUID(id));

      if (favoriteIds.length === 0) {
        setCommunities([]);
        setSelectedCommunity(null);
        return;
      }

      const [{ data: hubs }, { data: stops }] = await Promise.all([
        supabase.from('hubs').select('id, name, latitude, longitude, address, image').in('id', favoriteIds),
        supabase.from('stops').select('id, name, latitude, longitude, image_url').in('id', favoriteIds),
      ]);

      const allFavorites: Community[] = [
        ALL_COMMUNITY,
        ...(hubs || []).map((hub) => ({ ...hub, type: 'hub' as const })),
        ...(stops || []).map((stop) => ({ ...stop, type: 'stop' as const, image: stop.image_url })),
      ];

      setCommunities(allFavorites);

      // Set selected community if it exists in the new list, otherwise use ALL
      setSelectedCommunity(current => {
        if (current && allFavorites.find(c => c.id === current.id)) {
          return current;
        }
        return ALL_COMMUNITY;
      });

    } catch (error) {
      console.error('Error loading favorite communities:', error);
    }
  }, []);

  const loadAllCommunities = useCallback(async () => {
    try {
      const [{ data: hubs }, { data: stops }] = await Promise.all([
        supabase.from('hubs').select('id, name, latitude, longitude, address, image'),
        supabase.from('stops').select('id, name, latitude, longitude, image_url'),
      ]);

      const all: Community[] = [
        ...(hubs || []).map((hub) => ({ ...hub, type: 'hub' as const })),
        ...(stops || []).map((stop) => ({ ...stop, type: 'stop' as const, image: stop.image_url })),
      ];

      all.sort((a, b) => a.name.localeCompare(b.name));
      setAllCommunities(all);
    } catch (error) {
      console.error('Error loading all communities:', error);
    }
  }, []);

  const loadNotificationCount = useCallback(async (uid: string) => {
    if (!uid || !isValidUUID(uid)) return;

    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('id')
        .eq('user_id', uid)
        .eq('is_read', false);

      if (!error) {
        setUnreadNotifications(data?.length || 0);
      }
    } catch (error) {
      console.error('Error loading notification count:', error);
    }
  }, []);

  const loadCommunityPosts = useCallback(async (community: Community | null) => {
    if (!community) {
      setPosts([]);
      return;
    }

    try {
      let monday: Date | undefined;
      let sunday: Date | undefined;
      let todayStart: Date | undefined;
      let todayEnd: Date | undefined;

      if (postFilter === 'week') {
        const { monday: m, sunday: s } = getCurrentWeekRange();
        monday = m;
        sunday = s;
        setWeekRange(
          `${monday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} - ${sunday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
        );
      } else if (postFilter === 'today') {
        todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        todayEnd = new Date();
        todayEnd.setHours(23, 59, 59, 999);
        setWeekRange('Today');
      } else {
        setWeekRange('All Posts');
      }

      const baseSelect = `
        *,
        profiles(*),
        post_reactions(*),
        post_comments(*, profiles(*))
      `;

      let postsWithProfiles: any[] = [];

      if (community.id === 'all_communities') {
        // General discovery feed — fetch all recent public posts from both tables.
        // Separate hub IDs from stop IDs so each query only gets valid IDs.
        const hubIds = communities.filter(c => c.id !== 'all_communities' && c.type === 'hub').map(c => c.id);
        const stopIds = communities.filter(c => c.id !== 'all_communities' && c.type === 'stop').map(c => c.id);

        // Always fetch globally (no ID filter) so the feed feels general even if
        // the user has no favorites yet. Fall back to a favorites-scoped query only
        // when favorites exist, to keep results relevant.
        const [hubRes, stopRes] = await Promise.all([
          hubIds.length > 0
            ? supabase.from('hub_posts').select(baseSelect).in('hub_id', hubIds).order('created_at', { ascending: false }).limit(30)
            : supabase.from('hub_posts').select(baseSelect).order('created_at', { ascending: false }).limit(30),
          stopIds.length > 0
            ? supabase.from('stop_posts').select(baseSelect).in('stop_id', stopIds).order('created_at', { ascending: false }).limit(30)
            : supabase.from('stop_posts').select(baseSelect).order('created_at', { ascending: false }).limit(30),
        ]);

        const combined = [...(hubRes.data || []), ...(stopRes.data || [])];
        combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        postsWithProfiles = combined.map((post: any) => ({
          ...post,
          profiles: post.profiles || { first_name: 'Unknown', last_name: '', avatar_url: 'https://via.placeholder.com/40x40/333333/ffffff?text=U' },
        }));
      } else {
        const table = community.type === 'hub' ? 'hub_posts' : 'stop_posts';
        const communityIdField = community.type === 'hub' ? 'hub_id' : 'stop_id';

        let query = supabase.from(table).select(baseSelect).eq(communityIdField, community.id);

        if (postFilter === 'week' && monday && sunday) {
          query = query.gte('created_at', monday.toISOString()).lte('created_at', sunday.toISOString());
        } else if (postFilter === 'today' && todayStart && todayEnd) {
          query = query.gte('created_at', todayStart.toISOString()).lte('created_at', todayEnd.toISOString());
        }

        query = query.order('created_at', { ascending: false });

        const { data, error } = await query;
        if (error) throw error;

        postsWithProfiles = (data || []).map((post: any) => ({
          ...post,
          profiles: post.profiles || { first_name: 'Unknown', last_name: '', avatar_url: 'https://via.placeholder.com/40x40/333333/ffffff?text=U' },
        }));
      }

      // Format reactions and comments for all posts
      const finalPosts = postsWithProfiles.map(post => ({
        ...post,
        post_reactions: (post.post_reactions || []).map((reaction: any) => ({
          id: reaction.id,
          reaction_type: reaction.reaction_type,
          user_id: reaction.user_id,
          post_hub_id: reaction.post_hub_id,
          post_stop_id: reaction.post_stop_id,
        })),
        post_comments: (post.post_comments || []).map((comment: any) => ({
          ...comment,
          profiles: comment.profiles || { first_name: 'Unknown', last_name: '', avatar_url: 'https://via.placeholder.com/40x40/333333/ffffff?text=U' },
        })),
      }));

      setPosts(finalPosts);
    } catch (error) {
      console.error('Error loading posts:', error);
      setPosts([]);
    }
  }, [postFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (isValidUUID(userId)) {
        await loadFavoriteCommunities(userId);
      }
      await loadCommunityPosts(selectedCommunity);
    } catch (error) {
      console.error('Error refreshing:', error);
    } finally {
      setRefreshing(false);
    }
  }, [userId, selectedCommunity, loadFavoriteCommunities, loadCommunityPosts]);

  const createPost = useCallback(async () => {
    if (!newPost.trim() || !selectedCommunity || !isValidUUID(userId)) return;

    try {
      const postData: any = {
        content: newPost.trim(),
        user_id: userId,
        ...(selectedCommunity.type === 'hub'
          ? { hub_id: selectedCommunity.id }
          : { stop_id: selectedCommunity.id }),
      };

      const table = selectedCommunity.type === 'hub' ? 'hub_posts' : 'stop_posts';
      const { error } = await supabase.from(table).insert([postData]);

      if (error) throw error;

      setNewPost('');
      await loadCommunityPosts(selectedCommunity);
    } catch (error) {
      console.error('Error creating post:', error);
      Alert.alert('Error', 'Failed to create post');
    }
  }, [newPost, selectedCommunity, userId, loadCommunityPosts]);

  const toggleFavorite = useCallback(async (communityId: string) => {
    if (!isValidUUID(userId)) return;

    try {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('favorites')
        .eq('id', userId)
        .single();

      if (error) throw error;

      const currentFavorites: any[] = profile?.favorites || [];
      const isFav = currentFavorites.some((f) => (typeof f === 'string' ? f === communityId : f?.id === communityId));

      let newFavorites: any[];
      if (isFav) {
        newFavorites = currentFavorites.filter((f) => (typeof f === 'string' ? f !== communityId : f?.id !== communityId));
      } else {
        const found = allCommunities.find((c) => c.id === communityId);
        newFavorites = [
          ...currentFavorites,
          { id: communityId, name: found?.name ?? 'Unknown', type: found?.type ?? 'hub' },
        ];
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ favorites: newFavorites })
        .eq('id', userId);

      if (updateError) throw updateError;

      await loadFavoriteCommunities(userId);
    } catch (error) {
      console.error('Error toggling favorite:', error);
    }
  }, [userId, allCommunities, loadFavoriteCommunities]);

  const toggleReaction = useCallback(async (postId: string, reactionType: string) => {
    if (!isValidUUID(userId)) return;

    try {
      const post = posts.find(p => p.id === postId);
      if (!post) return;

      const existingReaction = post.post_reactions
        .find(r => r.user_id === userId && r.reaction_type === reactionType);

      if (existingReaction) {
        // Delete reaction - use the reaction ID for precise deletion
        const { error: deleteError } = await supabase
          .from('post_reactions')
          .delete()
          .eq('id', existingReaction.id);

        if (deleteError) throw deleteError;
      } else {
        // Insert new reaction
        const reactionData: any = {
          user_id: userId,
          reaction_type: reactionType,
        };

        // Use the correct column names from your schema
        if (post.hub_id) {
          reactionData.post_hub_id = postId;
        } else if (post.stop_id) {
          reactionData.post_stop_id = postId;
        } else {
          console.error('Post has neither hub_id nor stop_id');
          return;
        }

        const { error: insertError } = await supabase
          .from('post_reactions')
          .insert([reactionData]);

        // Handle the specific trigger error gracefully
        if (insertError) {
          if (insertError.code === '42703' && insertError.message?.includes('username')) {
            // Trigger error, but the reaction was likely created successfully
            console.warn('Trigger error (username column), but reaction was created');
            // Continue to refresh posts anyway - the reaction worked
          } else {
            throw insertError;
          }
        }
      }

      await loadCommunityPosts(selectedCommunity);
    } catch (error) {
      console.error('Error toggling reaction:', error);
      // Don't show alert for the specific trigger error
      if (!(error as any)?.message?.includes('username')) {
        Alert.alert('Error', 'Failed to toggle reaction');
      }
    }
  }, [userId, posts, selectedCommunity, loadCommunityPosts]);

  const sharePost = useCallback(async (post: Post) => {
    try {
      setSharingPost(true);

      const communityName = selectedCommunity?.name || "Uthutho Community";
      const userName = `${post.profiles.first_name} ${post.profiles.last_name}`;
      const shareUrl = `https://mobile.uthutho.co.za/post/${post.id}`;

      const message = `Check out ${userName}'s post in ${communityName} on Uthutho:\n\n"${post.content}"\n\n${shareUrl}`;

      if (Platform.OS === 'web') {
        if (navigator.share) {
          await navigator.share({
            title: `Post from ${communityName}`,
            text: message,
            url: shareUrl,
          });
        } else {
          await navigator.clipboard.writeText(shareUrl);
          Alert.alert('Link copied', 'Post link has been copied to your clipboard');
        }
      } else {
        // Use React Native's Share API for mobile
        try {
          const result = await Share.share({
            message: message,
            title: `Post from ${communityName}`,
          });

          if (result.action === Share.sharedAction) {
            console.log('Post shared successfully');
          } else if (result.action === Share.dismissedAction) {
            console.log('Share dismissed');
          }
        } catch (shareError) {
          console.error('Error sharing:', shareError);
          // Fallback to alert if sharing fails
          Alert.alert(
            'Share Post',
            `${message}`,
            [{ text: 'OK' }]
          );
        }
      }
    } catch (error) {
      console.error('Error sharing post:', error);
      Alert.alert('Error', 'Failed to share post');
    } finally {
      setSharingPost(false);
    }
  }, [selectedCommunity]);

  const downloadPost = useCallback(async (post: Post) => {
    try {
      setSharingPost(true);

      const viewShotRef = viewShotRefs.current[post.id];
      if (!viewShotRef) throw new Error('Capture failed');

      const uri = await captureRef(viewShotRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });

      await Share.share({
        title: 'Uthutho Post',
        message: 'Shared from Uthutho',
        url: uri,
      });

    } catch (error) {
      console.error('Error sharing post image:', error);
      Alert.alert('Error', 'Could not share post');
    } finally {
      setSharingPost(false);
    }
  }, []);


  // Load initial data
  useEffect(() => {
    loadAllCommunities();
  }, []);

  // Initialize user data
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      if (userId) {
        try {
          await Promise.all([
            loadFavoriteCommunities(userId),
            loadNotificationCount(userId),
          ]);
        } catch (error) {
          console.error('Error initializing feeds:', error);
        }
      }

      setTimeout(() => {
        if (mounted) {
          setInitialLoadComplete(true);
          setLoading(false);
        }
      }, 500);
    };

    init();

    return () => {
      mounted = false;
    };
  }, [userId]);

  // Load posts when selected community or filter changes
  useEffect(() => {
    if (selectedCommunity) {
      loadCommunityPosts(selectedCommunity);
    }
  }, [selectedCommunity, postFilter]);

  const canPost = !previewMode || isFollowingPreview;
  const showFab = selectedCommunity && selectedCommunity.id !== 'all_communities' && canPost && !isDesktop;

  const renderMobileHeader = () => {
    return (
      <View style={styles.mobileHeaderContent}>
        <View style={{ height: 160 }} /> {/* Spacer for fixed header */}
        <CommunityTabs
          communities={communities}
          selectedCommunity={selectedCommunity}
          setSelectedCommunity={setSelectedCommunity}
          followerCounts={{}}
          isDesktop={false}
        />
        {weekRange && (
          <WeekRangeHeader
            weekRange={weekRange}
            postFilter={postFilter}
            setPostFilter={setPostFilter}
            isDesktop={false}
          />
        )}
        {selectedCommunity?.id === 'all_communities' && !previewMode && (
          <TransportNewsSection communities={allCommunities} postFilter={postFilter} />
        )}
        {previewMode && !isFollowingPreview ? (
          <View style={styles.previewPostCreation}>
            <MessageSquare size={20} color={colors.mutedText} />
            <Text style={[styles.previewPostCreationText, { color: colors.mutedText }]}>
              Follow this community to post and comment
            </Text>
          </View>
        ) : (
          selectedCommunity && selectedCommunity.id !== 'all_communities' && (
            <TouchableOpacity
              style={[styles.mobileComposeBar, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => setShowPostModal(true)}
              activeOpacity={0.7}
            >
              <Image
                source={{ uri: userProfile?.avatar_url || 'https://ui-avatars.com/api/?name=U&background=111&color=fff' }}
                style={styles.mobileComposeAvatar}
              />
              <View style={[styles.mobileComposeFakeInput, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
                <Text style={[styles.mobileComposePlaceholder, { color: colors.placeholder }]}>
                  What's happening in {selectedCommunity.name}?
                </Text>
              </View>
              <View style={styles.mobileComposeBtn}>
                <Text style={styles.mobileComposeBtnText}>Post</Text>
              </View>
            </TouchableOpacity>
          )
        )}
      </View>
    );
  };

  // Show loading state
  if (!initialLoadComplete || loading) {
    return <SkeletonLoader isDesktop={isDesktop} />;
  }

  // Show empty state if no communities
  if (communities.length === 0) {
    return (
      <View style={[styles.container, isDesktop && styles.containerDesktop, { paddingTop: Math.max(insets.top, 8), backgroundColor: colors.background }]}>
        <EmptyState
          unreadNotifications={unreadNotifications}
          router={router}
          isDesktop={isDesktop}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, isDesktop && styles.containerDesktop, { paddingTop: Math.max(insets.top, 8), backgroundColor: colors.background }]}>
      {isDesktop ? (
        <>
          {/* Desktop Header */}
          <View style={[styles.desktopHeaderContainer, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
            <Header
              unreadNotifications={unreadNotifications}
              router={router}
              selectedCommunity={selectedCommunity}
              isDesktop={isDesktop}
            />
          </View>

          {/* Desktop main content */}
            <View style={[styles.desktopMainWrapper, { backgroundColor: colors.background }]}>
            <View style={[styles.desktopContentWrapper, { backgroundColor: colors.background }]}>
              {/* Left sidebar - Community tabs */}
              <View style={[styles.desktopSidebar, { backgroundColor: colors.background, borderRightColor: colors.border }]}>
                <CommunityTabs
                  communities={communities}
                  selectedCommunity={selectedCommunity}
                  setSelectedCommunity={setSelectedCommunity}
                  followerCounts={{}}
                  isDesktop={isDesktop}
                />

                {/* Desktop community stats */}
                <View style={[styles.communityStats, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.communityStatsTitle, { color: colors.text }]}>Community Stats</Text>
                  <View style={styles.communityStatItem}>
                    <Text style={[styles.communityStatNumber, { color: colors.primary }]}>{posts.length}</Text>
                    <Text style={[styles.communityStatLabel, { color: colors.mutedText }]}>Posts This Week</Text>
                  </View>
                  <View style={styles.communityStatItem}>
                    <Text style={[styles.communityStatNumber, { color: colors.primary }]}>
                      {posts.reduce((acc, post) => acc + (post.post_reactions?.length || 0), 0)}
                    </Text>
                    <Text style={[styles.communityStatLabel, { color: colors.mutedText }]}>Reactions</Text>
                  </View>
                </View>
              </View>

              {/* Main feed area */}
              <View style={[styles.desktopMain, { backgroundColor: colors.background }]}>
                {/* Right sidebar - Trending/Recent activity */}

                {weekRange && (
                  <WeekRangeHeader
                    weekRange={weekRange}
                    postFilter={postFilter}
                    setPostFilter={setPostFilter}
                    isDesktop={isDesktop}
                  />
                )}
                {selectedCommunity?.id === 'all_communities' && !previewMode && (
                  <TransportNewsSection communities={allCommunities} postFilter={postFilter} />
                )}

                {/* Desktop post creation button */}
                {selectedCommunity && selectedCommunity.id !== 'all_communities' && canPost && (
                  <TouchableOpacity
                    style={[styles.desktopCreatePostBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                    onPress={() => setShowPostModal(true)}
                  >
                    <MessageSquare size={16} color={colors.mutedText} />
                    <Text style={[styles.desktopCreatePostText, { color: colors.mutedText }]}>What's happening in the community?</Text>
                    <View style={styles.desktopCreatePostAction}>
                      <Text style={styles.desktopCreatePostActionText}>Post</Text>
                    </View>
                  </TouchableOpacity>
                )}

                <ScrollView
                  style={styles.desktopPostsScroll}
                  contentContainerStyle={styles.desktopPostsContent}
                  showsVerticalScrollIndicator={false}
                >
                  {posts.length > 0 ? (
                    posts.map((item, index) => (
                      <Reanimated.View
                        key={item.id}
                        entering={FadeInUp.delay(index * 100).duration(500)}
                      >
                        <PostCard
                          post={item}
                          userId={userId}
                          toggleReaction={toggleReaction}
                          sharePost={sharePost}
                          downloadPost={downloadPost}
                          sharingPost={sharingPost}
                          router={router}
                          viewShotRef={(ref: any) => {
                            viewShotRefs.current[item.id] = ref;
                          }}
                          disabled={previewMode && !isFollowingPreview}
                          isDesktop={isDesktop}
                        />
                      </Reanimated.View>
                    ))
                  ) : (
                    <EmptyPosts
                      title={
                        previewMode && !isFollowingPreview
                          ? "Follow to See Posts"
                          : selectedCommunity ? "No Posts Yet" : "Select a Community"
                      }
                      subtitle={
                        previewMode && !isFollowingPreview
                          ? "Follow this community to see what people are posting"
                          : selectedCommunity
                            ? "Be the first to post in this community"
                            : "Choose a community to see posts"
                      }
                      showAnimation={!!selectedCommunity}
                      isDesktop={isDesktop}
                    />
                  )}
                </ScrollView>
              </View>

              {/* Right sidebar - Trending/Recent activity */}
              <View style={[styles.desktopSidebarRight, { backgroundColor: colors.background, borderLeftColor: colors.border }]}>
                <View style={[styles.trendingSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.trendingTitle, { color: colors.text }]}>Trending Posts</Text>
                  {posts.slice(0, 3).map((post, index) => (
                    <TouchableOpacity
                      key={post.id}
                      style={styles.trendingPost}
                      onPress={() => router.push(`/post/${post.id}`)}
                    >
                      <Text style={styles.trendingPostIndex}>#{index + 1}</Text>
                      <View style={styles.trendingPostContent}>
                        <Text style={[styles.trendingPostText, { color: colors.textSecondary }]} numberOfLines={2}>
                          {post.content}
                        </Text>
                        <Text style={[styles.trendingPostReactions, { color: colors.mutedText }]}>
                          🔥 {post.post_reactions.filter(r => r.reaction_type === 'fire').length}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>
          </View>
        </>
      ) : (
        // Mobile layout
        <>
          <View style={styles.mobileHeaderWrapper} ref={refs.feedsContentRef}>
            <Header
              unreadNotifications={unreadNotifications}
              router={router}
              selectedCommunity={selectedCommunity}
              scrollY={scrollY}
              isDesktop={false}
            />
          </View>

          <Animated.FlatList
            data={posts}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => (
              <Reanimated.View
                entering={FadeInUp.delay(index * 100).duration(500)}
              >
                <PostCard
                  post={item}
                  userId={userId}
                  toggleReaction={toggleReaction}
                  sharePost={sharePost}
                  downloadPost={downloadPost}
                  sharingPost={sharingPost}
                  router={router}
                  viewShotRef={(ref: any) => {
                    viewShotRefs.current[item.id] = ref;
                  }}
                  disabled={previewMode && !isFollowingPreview}
                  isDesktop={false}
                />
              </Reanimated.View>
            )}
            ListHeaderComponent={renderMobileHeader()}
            ListEmptyComponent={
              <EmptyPosts
                title={
                  previewMode && !isFollowingPreview
                    ? "Follow to See Posts"
                    : selectedCommunity ? "No Posts Yet" : "Select a Community"
                }
                subtitle={
                  previewMode && !isFollowingPreview
                    ? "Follow this community to see what people are posting"
                    : selectedCommunity
                      ? "Be the first to post in this community"
                      : "Choose a community to see posts"
                }
                showAnimation={!!selectedCommunity}
                isDesktop={false}
              />
            }
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#1ea2b1"
                colors={['#1ea2b1']}
                progressViewOffset={160}
              />
            }
            contentContainerStyle={[
              styles.postsListContent,
              previewMode && styles.previewContent,
              { backgroundColor: colors.background },
            ]}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { y: scrollY } } }],
              { useNativeDriver: false }
            )}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
          />

          {/* Floating Action Button */}
          {showFab && (
            <TouchableOpacity
              style={styles.fab}
              onPress={() => setShowPostModal(true)}
              activeOpacity={0.85}
            >
              <View style={styles.fabInner}>
                <MessageSquare size={22} color="#ffffff" />
              </View>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* Post Creation Modal */}
      <PostCreationModal
        visible={showPostModal}
        onClose={() => setShowPostModal(false)}
        newPost={newPost}
        setNewPost={setNewPost}
        createPost={createPost}
        selectedCommunity={selectedCommunity}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    width: '100%',
  },
  containerDesktop: {
    width: '100%',
    alignItems: 'center',
  },
  desktopHeaderContainer: {
    width: '100%',
    backgroundColor: '#000000',
    paddingTop: IS_SMALL_SCREEN ? 10 : 20,
    paddingBottom: IS_SMALL_SCREEN ? 8 : 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
  },
  desktopMainWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 1400,
    backgroundColor: '#000000',
  },
  desktopContentWrapper: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    backgroundColor: '#000000',
    paddingHorizontal: 24,
  },
  desktopSidebar: {
    width: 280,
    paddingRight: 24,
    borderRightWidth: 1,
    borderRightColor: '#333333',
    backgroundColor: '#000000',
    paddingTop: 24,
    paddingBottom: 24,
  },
  desktopMain: {
    flex: 1,
    maxWidth: 680,
    backgroundColor: '#000000',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 24,
  },
  mobileHeaderContent: {

    paddingBottom: 8,
  },
  mobileComposeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 12,
    backgroundColor: '#111111',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#222222',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  mobileComposeAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#222',
  },
  mobileComposeFakeInput: {
    flex: 1,
  },
  mobileComposePlaceholder: {
    color: '#555555',
    fontSize: 14,
  },
  mobileComposeBtn: {
    backgroundColor: '#1ea2b1',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  mobileComposeBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  desktopSidebarRight: {
    width: 300,
    paddingLeft: 24,
    borderLeftWidth: 1,
    borderLeftColor: '#333333',
    backgroundColor: '#000000',
    paddingTop: 24,
    paddingBottom: 24,
  },
  desktopPostsScroll: {
    flex: 1,
  },
  desktopPostsContent: {
    paddingBottom: 40,
  },
  mobileHeaderWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  fab: {
    position: 'absolute',
    bottom: 32,
    right: 20,
    zIndex: 20,
    shadowColor: '#1ea2b1',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 10,
  },
  fabInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1ea2b1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  desktopCreatePostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111111',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 16,
    gap: 12,
  },
  desktopCreatePostText: {
    flex: 1,
    color: '#555555',
    fontSize: 14,
  },
  desktopCreatePostAction: {
    backgroundColor: '#1ea2b1',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  desktopCreatePostActionText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  communityStats: {
    backgroundColor: '#111111',
    borderRadius: 12,
    padding: IS_SMALL_SCREEN ? 10 : 16,
    marginTop: IS_SMALL_SCREEN ? 12 : 24,
    borderWidth: 1,
    borderColor: '#333333',
  },
  communityStatsTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
  },
  communityStatItem: {
    marginBottom: 12,
  },
  communityStatNumber: {
    color: '#1ea2b1',
    fontSize: 18,
    fontWeight: 'bold',
  },
  communityStatLabel: {
    color: '#CCCCCC',
    fontSize: 12,
    marginTop: 2,
  },
  trendingSection: {
    backgroundColor: '#111111',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#333333',
  },
  trendingTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  trendingPost: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
  },
  trendingPostIndex: {
    color: '#1ea2b1',
    fontSize: 14,
    fontWeight: 'bold',
    marginRight: 8,
    minWidth: 24,
  },
  trendingPostContent: {
    flex: 1,
  },
  trendingPostText: {
    color: '#CCCCCC',
    fontSize: 12,
    lineHeight: 16,
  },
  trendingPostReactions: {
    color: '#ff7b25',
    fontSize: 11,
    marginTop: 4,
  },
  weekRangeWrapper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
    backgroundColor: '#0a0a0a',
    width: '100%',
  },
  weekRangeWrapperDesktop: {
    paddingHorizontal: 0,
    marginBottom: 16,
    backgroundColor: '#111111',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333333',
  },
  weekRangeText: {
    color: '#CCCCCC',
    fontSize: 14,
    fontWeight: '500',
  },
  weekRangeTextDesktop: {
    fontSize: 13,
  },
  filterButtons: {
    flexDirection: 'row',
    gap: 16,
  },
  filterButtonsDesktop: {
    gap: 12,
  },
  filterText: {
    color: '#666666',
    fontSize: 14,
    fontWeight: '500',
  },
  filterTextDesktop: {
    fontSize: 13,
  },
  filterTextActive: {
    color: '#1ea2b1',
    fontWeight: '600',
  },
  postsListContent: {
    paddingBottom: 24,
    flexGrow: 1,
    backgroundColor: '#000000',
  },
  // Preview styles
  previewHeader: {
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
    paddingHorizontal: 16,
    paddingVertical: 20,
    width: '100%',
  },
  previewHeaderDesktop: {
    paddingHorizontal: 0,
    paddingVertical: 16,
    marginBottom: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#333333',
    backgroundColor: '#111111',
    width: '100%',
  },
  previewHeaderContent: {
    marginBottom: 16,
  },
  previewHeaderContentDesktop: {
    marginBottom: 12,
  },
  previewTitle: {
    color: '#CCCCCC',
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 4,
  },
  previewTitleDesktop: {
    fontSize: 13,
  },
  previewCommunityName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  previewCommunityNameDesktop: {
    fontSize: 18,
  },
  previewDescription: {
    color: '#CCCCCC',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  previewDescriptionDesktop: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  followButton: {
    backgroundColor: '#1ea2b1',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  followButtonDesktop: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  followButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  previewPostCreation: {
    backgroundColor: '#111111',
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  previewPostCreationText: {
    color: '#555555',
    fontSize: 13,
    textAlign: 'center',
  },
  mobileComposeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 12,
    backgroundColor: '#111111',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#222222',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  mobileComposeAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#222',
  },
  mobileComposeFakeInput: {
    flex: 1,
  },
  mobileComposePlaceholder: {
    color: '#555555',
    fontSize: 14,
  },
  mobileComposeBtn: {
    backgroundColor: '#1ea2b1',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  mobileComposeBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  previewContent: {
    paddingTop: 0,
  },
});