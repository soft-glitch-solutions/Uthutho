
// hooks/useFeedsData.ts

import { useState, useCallback, useEffect, useRef } from 'react';
import {
  Platform,
  Share as RNShare,
} from 'react-native';
import { supabase } from '@/lib/supabase';
import { captureRef } from 'react-native-view-shot';
import { Community, Post } from '@/types/feeds';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


export interface PublicUpdate {
  id: string;
  source_id: string | null;
  title: string;
  description: string | null;
  source_name: string | null;
  source_url: string;
  image_url: string | null;
  category_id: string;
  location_name: string | null;
  city: string | null;
  suburb: string | null;
  province: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  published_at: string | null;
  collected_at: string;
  expires_at: string | null;
  status: string;
  is_verified: boolean;
}

export interface UserProfile {
  first_name: string;
  last_name: string;
  selected_title: string;
  avatar_url?: string;
}

type PostFilter = 'week' | 'today' | 'all';

const ALL_COMMUNITY: Community = {
  id: 'all_communities',
  name: 'All',
  type: 'hub',
  latitude: 0,
  longitude: 0,
};

const DEFAULT_PROFILE = {
  first_name: 'Unknown',
  last_name: '',
  avatar_url: 'https://via.placeholder.com/40x40/333333/ffffff?text=U',
};

const isValidUUIDValue = (str: string): boolean => {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  return uuidRegex.test(str);
};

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

const getFilterDateRange = (filter: PostFilter) => {
  if (filter === 'week') {
    return getCurrentWeekRange();
  }

  if (filter === 'today') {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    return {
      monday: todayStart,
      sunday: todayEnd,
    };
  }

  return null;
};

export const useFeedsData = (userId: string) => {
  // Community feed state
  const [communities, setCommunities] = useState<Community[]>([
    ALL_COMMUNITY,
  ]);
  const [selectedCommunity, setSelectedCommunity] =
    useState<Community | null>(ALL_COMMUNITY);

  const [posts, setPosts] = useState<Post[]>([]);
  const [newPost, setNewPost] = useState('');

  // Public news feed state
  const [publicUpdates, setPublicUpdates] = useState<PublicUpdate[]>([]);
  const [loadingPublicUpdates, setLoadingPublicUpdates] = useState(false);

  // General feed state
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddCommunity, setShowAddCommunity] = useState(false);
  const [allCommunities, setAllCommunities] = useState<Community[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [checkingFavorites, setCheckingFavorites] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [weekRange, setWeekRange] = useState('');
  const [postFilter, setPostFilter] = useState<PostFilter>('week');
  const [followerCounts, setFollowerCounts] = useState<Record<string, number>>({});
  const [sharingPost, setSharingPost] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Keep the latest selected community available to async callbacks.
  const selectedCommunityRef = useRef<Community | null>(ALL_COMMUNITY);

  useEffect(() => {
    selectedCommunityRef.current = selectedCommunity;
  }, [selectedCommunity]);

  const isValidUUID = useCallback((str: string) => {
    return isValidUUIDValue(str);
  }, []);

  // ---------------------------------------------------------
  // USER PROFILE
  // ---------------------------------------------------------

  const loadUserProfile = useCallback(async () => {
    if (!userId || !isValidUUID(userId)) return;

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
      console.error('Error loading user profile:', error);
    }
  }, [userId, isValidUUID]);

  // ---------------------------------------------------------
  // FAVORITE COMMUNITIES
  // ---------------------------------------------------------

  const loadFavoriteCommunities = useCallback(
    async (uid: string): Promise<Community[]> => {
      if (!uid || !isValidUUID(uid)) {
        setCheckingFavorites(false);
        return [ALL_COMMUNITY];
      }

      setCheckingFavorites(true);

      try {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('favorites')
          .eq('id', uid)
          .single();

        if (error) throw error;

        const favorites = (profile?.favorites ?? []) as Array<
          string | { id: string; type?: 'hub' | 'stop' }
        >;

        const favoriteIds = favorites
          .map((favorite) =>
            typeof favorite === 'string' ? favorite : favorite?.id
          )
          .filter(
            (id): id is string => !!id && isValidUUIDValue(id)
          );

        let favoriteCommunities: Community[] = [];

        if (favoriteIds.length > 0) {
          const [{ data: hubs, error: hubsError }, { data: stops, error: stopsError }] =
            await Promise.all([
              supabase
                .from('hubs')
                .select('id, name, latitude, longitude, address, image')
                .in('id', favoriteIds),

              supabase
                .from('stops')
                .select('id, name, latitude, longitude, image_url')
                .in('id', favoriteIds),
            ]);

          if (hubsError) throw hubsError;
          if (stopsError) throw stopsError;

          favoriteCommunities = [
            ...(hubs || []).map((hub) => ({
              ...hub,
              type: 'hub' as const,
            })),

            ...(stops || []).map((stop) => ({
              ...stop,
              type: 'stop' as const,
              image: stop.image_url,
            })),
          ];
        }

        const updatedCommunities = [
          ALL_COMMUNITY,
          ...favoriteCommunities,
        ];

        setCommunities(updatedCommunities);

        setSelectedCommunity((current) => {
          if (
            current &&
            updatedCommunities.some((community) => community.id === current.id)
          ) {
            return current;
          }

          return ALL_COMMUNITY;
        });

        return updatedCommunities;
      } catch (error) {
        console.error('Error loading favorite communities:', error);
        return [ALL_COMMUNITY];
      } finally {
        setCheckingFavorites(false);
      }
    },
    [isValidUUID]
  );

  // ---------------------------------------------------------
  // ALL COMMUNITIES
  // ---------------------------------------------------------

  const loadAllCommunities = useCallback(async () => {
    try {
      const [
        { data: hubs, error: hubsError },
        { data: stops, error: stopsError },
      ] = await Promise.all([
        supabase
          .from('hubs')
          .select('id, name, latitude, longitude, address, image'),

        supabase
          .from('stops')
          .select('id, name, latitude, longitude, image_url'),
      ]);

      if (hubsError) throw hubsError;
      if (stopsError) throw stopsError;

      const all: Community[] = [
        ...(hubs || []).map((hub) => ({
          ...hub,
          type: 'hub' as const,
        })),

        ...(stops || []).map((stop) => ({
          ...stop,
          type: 'stop' as const,
          image: stop.image_url,
        })),
      ];

      all.sort((a, b) => a.name.localeCompare(b.name));

      setAllCommunities(all);
    } catch (error) {
      console.error('Error loading all communities:', error);
    }
  }, []);

  // ---------------------------------------------------------
  // NOTIFICATIONS
  // ---------------------------------------------------------

  const loadNotificationCount = useCallback(
    async (uid: string) => {
      if (!uid || !isValidUUID(uid)) return;

      try {
        const { data, error } = await supabase
          .from('notifications')
          .select('id')
          .eq('user_id', uid)
          .eq('is_read', false);

        if (error) throw error;

        setUnreadNotifications(data?.length || 0);
      } catch (error) {
        console.error('Error loading notification count:', error);
      }
    },
    [isValidUUID]
  );

  // ---------------------------------------------------------
  // PUBLIC UPDATES / TRANSPORT NEWS
  // ---------------------------------------------------------

  const loadPublicUpdates = useCallback(async () => {
    try {
      setLoadingPublicUpdates(true);

      const now = new Date().toISOString();

      const { data, error } = await supabase
        .from('public_updates')
        .select(`
          id,
          source_id,
          title,
          description,
          source_name,
          source_url,
          image_url,
          category_id,
          location_name,
          city,
          suburb,
          province,
          country,
          latitude,
          longitude,
          published_at,
          collected_at,
          expires_at,
          status,
          is_verified
        `)
        .eq('status', 'published')
        .or(`expires_at.is.null,expires_at.gt.${now}`)
        .order('published_at', {
          ascending: false,
          nullsFirst: false,
        })
        .limit(50);

      if (error) throw error;

      let updates = (data || []) as PublicUpdate[];

      // Use published_at when available, otherwise collected_at.
      // This also allows articles without a publication date to appear.
      updates = updates.sort((a, b) => {
        const dateA = new Date(
          a.published_at || a.collected_at
        ).getTime();

        const dateB = new Date(
          b.published_at || b.collected_at
        ).getTime();

        return dateB - dateA;
      });

      // Apply the same time filter as the community feed.
      if (postFilter !== 'all') {
        const range = getFilterDateRange(postFilter);

        if (range) {
          const start = range.monday.getTime();
          const end = range.sunday.getTime();

          updates = updates.filter((update) => {
            const date = new Date(
              update.published_at || update.collected_at
            ).getTime();

            return date >= start && date <= end;
          });
        }
      }

      setPublicUpdates(updates);
    } catch (error) {
      console.error('Error loading public updates:', error);
      setPublicUpdates([]);
    } finally {
      setLoadingPublicUpdates(false);
    }
  }, [postFilter]);

  // ---------------------------------------------------------
  // COMMUNITY POSTS
  // ---------------------------------------------------------

  const loadCommunityPosts = useCallback(
    async (community: Community | null) => {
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
          const range = getCurrentWeekRange();

          monday = range.monday;
          sunday = range.sunday;

          setWeekRange(
            `${monday.toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })} - ${sunday.toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}`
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
          const hubIds = communities
            .filter(
              (item) =>
                item.id !== 'all_communities' && item.type === 'hub'
            )
            .map((item) => item.id);

          const stopIds = communities
            .filter(
              (item) =>
                item.id !== 'all_communities' && item.type === 'stop'
            )
            .map((item) => item.id);

          const [hubRes, stopRes] = await Promise.all([
            hubIds.length > 0
              ? supabase
                  .from('hub_posts')
                  .select(baseSelect)
                  .in('hub_id', hubIds)
                  .order('created_at', { ascending: false })
                  .limit(30)
              : supabase
                  .from('hub_posts')
                  .select(baseSelect)
                  .order('created_at', { ascending: false })
                  .limit(30),

            stopIds.length > 0
              ? supabase
                  .from('stop_posts')
                  .select(baseSelect)
                  .in('stop_id', stopIds)
                  .order('created_at', { ascending: false })
                  .limit(30)
              : supabase
                  .from('stop_posts')
                  .select(baseSelect)
                  .order('created_at', { ascending: false })
                  .limit(30),
          ]);

          if (hubRes.error) throw hubRes.error;
          if (stopRes.error) throw stopRes.error;

          const combined = [
            ...(hubRes.data || []),
            ...(stopRes.data || []),
          ];

          combined.sort(
            (a, b) =>
              new Date(b.created_at).getTime() -
              new Date(a.created_at).getTime()
          );

          postsWithProfiles = combined.map((post: any) => ({
            ...post,
            profiles: post.profiles || DEFAULT_PROFILE,
          }));

          // Apply week/today filters to the combined discovery feed.
          if (postFilter === 'week' && monday && sunday) {
            postsWithProfiles = postsWithProfiles.filter((post) => {
              const date = new Date(post.created_at).getTime();

              return (
                date >= monday!.getTime() &&
                date <= sunday!.getTime()
              );
            });
          } else if (
            postFilter === 'today' &&
            todayStart &&
            todayEnd
          ) {
            postsWithProfiles = postsWithProfiles.filter((post) => {
              const date = new Date(post.created_at).getTime();

              return (
                date >= todayStart!.getTime() &&
                date <= todayEnd!.getTime()
              );
            });
          }
        } else {
          const table =
            community.type === 'hub' ? 'hub_posts' : 'stop_posts';

          const communityIdField =
            community.type === 'hub' ? 'hub_id' : 'stop_id';

          let query = supabase
            .from(table)
            .select(baseSelect)
            .eq(communityIdField, community.id);

          if (postFilter === 'week' && monday && sunday) {
            query = query
              .gte('created_at', monday.toISOString())
              .lte('created_at', sunday.toISOString());
          } else if (
            postFilter === 'today' &&
            todayStart &&
            todayEnd
          ) {
            query = query
              .gte('created_at', todayStart.toISOString())
              .lte('created_at', todayEnd.toISOString());
          }

          query = query.order('created_at', {
            ascending: false,
          });

          const { data, error } = await query;

          if (error) throw error;

          postsWithProfiles = (data || []).map((post: any) => ({
            ...post,
            profiles: post.profiles || DEFAULT_PROFILE,
          }));
        }

        const finalPosts = postsWithProfiles.map((post: any) => ({
          ...post,

          post_reactions: (post.post_reactions || []).map(
            (reaction: any) => ({
              id: reaction.id,
              reaction_type: reaction.reaction_type,
              user_id: reaction.user_id,
              post_hub_id: reaction.post_hub_id,
              post_stop_id: reaction.post_stop_id,
            })
          ),

          post_comments: (post.post_comments || []).map(
            (comment: any) => ({
              ...comment,
              profiles: comment.profiles || DEFAULT_PROFILE,
            })
          ),
        }));

        setPosts(finalPosts as Post[]);
      } catch (error) {
        console.error('Error loading posts:', error);
        setPosts([]);
      }
    },
    [postFilter, communities]
  );

  // ---------------------------------------------------------
  // REFRESH
  // ---------------------------------------------------------

  const onRefresh = useCallback(async () => {
    setRefreshing(true);

    try {
      const tasks: Promise<any>[] = [
        loadAllCommunities(),
        loadPublicUpdates(),
      ];

      if (userId && isValidUUID(userId)) {
        tasks.push(
          loadFavoriteCommunities(userId),
          loadNotificationCount(userId),
          loadUserProfile()
        );
      }

      await Promise.all(tasks);

      const currentCommunity = selectedCommunityRef.current;

      await loadCommunityPosts(
        currentCommunity || ALL_COMMUNITY
      );
    } catch (error) {
      console.error('Error refreshing feeds:', error);
    } finally {
      setRefreshing(false);
    }
  }, [
    userId,
    isValidUUID,
    loadAllCommunities,
    loadPublicUpdates,
    loadFavoriteCommunities,
    loadNotificationCount,
    loadUserProfile,
    loadCommunityPosts,
  ]);

  // ---------------------------------------------------------
  // CREATE POST
  // ---------------------------------------------------------

  const createPost = useCallback(async () => {
    if (
      !newPost.trim() ||
      !selectedCommunity ||
      selectedCommunity.id === 'all_communities' ||
      !isValidUUID(userId)
    ) {
      return;
    }

    try {
      const postData: any = {
        content: newPost.trim(),
        user_id: userId,

        ...(selectedCommunity.type === 'hub'
          ? { hub_id: selectedCommunity.id }
          : { stop_id: selectedCommunity.id }),
      };

      const table =
        selectedCommunity.type === 'hub'
          ? 'hub_posts'
          : 'stop_posts';

      const { error } = await supabase
        .from(table)
        .insert([postData]);

      if (error) throw error;

      setNewPost('');

      await loadCommunityPosts(selectedCommunity);
    } catch (error) {
      console.error('Error creating post:', error);
      Alert.alert('Error', 'Failed to create post');
    }
  }, [
    newPost,
    selectedCommunity,
    userId,
    isValidUUID,
    loadCommunityPosts,
  ]);

  // ---------------------------------------------------------
  // TOGGLE FAVORITE
  // ---------------------------------------------------------

  const toggleFavorite = useCallback(
    async (communityId: string) => {
      if (!isValidUUID(userId)) return;

      try {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('favorites')
          .eq('id', userId)
          .single();

        if (error) throw error;

        const currentFavorites: any[] = profile?.favorites || [];

        const isFavorite = currentFavorites.some((favorite) =>
          typeof favorite === 'string'
            ? favorite === communityId
            : favorite?.id === communityId
        );

        let newFavorites: any[];

        if (isFavorite) {
          newFavorites = currentFavorites.filter((favorite) =>
            typeof favorite === 'string'
              ? favorite !== communityId
              : favorite?.id !== communityId
          );
        } else {
          const found = allCommunities.find(
            (community) => community.id === communityId
          );

          newFavorites = [
            ...currentFavorites,
            {
              id: communityId,
              name: found?.name ?? 'Unknown',
              type: found?.type ?? 'hub',
            },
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
    },
    [
      userId,
      allCommunities,
      isValidUUID,
      loadFavoriteCommunities,
    ]
  );

  // ---------------------------------------------------------
  // TOGGLE REACTION
  // ---------------------------------------------------------

  const toggleReaction = useCallback(
    async (postId: string, reactionType: string) => {
      if (!isValidUUID(userId)) return;

      try {
        const post = posts.find((item) => item.id === postId);

        if (!post) return;

        const existingReaction = post.post_reactions.find(
          (reaction: any) =>
            reaction.user_id === userId &&
            reaction.reaction_type === reactionType
        );

        if (existingReaction) {
          const { error: deleteError } = await supabase
            .from('post_reactions')
            .delete()
            .eq('id', existingReaction.id);

          if (deleteError) throw deleteError;
        } else {
          const reactionData: any = {
            user_id: userId,
            reaction_type: reactionType,
          };

          if (post.hub_id) {
            reactionData.post_hub_id = postId;
          } else if (post.stop_id) {
            reactionData.post_stop_id = postId;
          } else {
            console.error(
              'Post has neither hub_id nor stop_id'
            );
            return;
          }

          const { error: insertError } = await supabase
            .from('post_reactions')
            .insert([reactionData]);

          if (insertError) {
            if (
              insertError.code === '42703' &&
              insertError.message?.includes('username')
            ) {
              console.warn(
                'Reaction trigger returned a username column error.'
              );
            } else {
              throw insertError;
            }
          }
        }

        await loadCommunityPosts(
          selectedCommunityRef.current
        );
      } catch (error) {
        console.error('Error toggling reaction:', error);

        if (!(error as any)?.message?.includes('username')) {
          Alert.alert('Error', 'Failed to toggle reaction');
        }
      }
    },
    [
      userId,
      isValidUUID,
      posts,
      loadCommunityPosts,
    ]
  );

  // ---------------------------------------------------------
  // SHARE POST
  // ---------------------------------------------------------

  const sharePost = useCallback(
    async (post: Post) => {
      try {
        setSharingPost(true);

        const communityName =
          selectedCommunityRef.current?.name ||
          'Uthutho Community';

        const userName =
          `${post.profiles.first_name} ${post.profiles.last_name}`.trim();

        const shareUrl =
          `https://mobile.uthutho.co.za/post/${post.id}`;

        const message =
          `Check out ${userName}'s post in ${communityName} on Uthutho:\n\n` +
          `"${post.content}"\n\n${shareUrl}`;

        if (Platform.OS === 'web') {
          if (
            typeof navigator !== 'undefined' &&
            navigator.share
          ) {
            await navigator.share({
              title: `Post from ${communityName}`,
              text: message,
              url: shareUrl,
            });
          } else if (
            typeof navigator !== 'undefined' &&
            navigator.clipboard
          ) {
            await navigator.clipboard.writeText(shareUrl);

            Alert.alert(
              'Link copied',
              'Post link has been copied to your clipboard'
            );
          } else {
            Alert.alert('Share Post', message);
          }
        } else {
          try {
            const result = await RNShare.share({
              message,
              title: `Post from ${communityName}`,
            });

            if (result.action === RNShare.sharedAction) {
              console.log('Post shared successfully');
            }
          } catch (shareError) {
            console.error('Error sharing:', shareError);

            Alert.alert('Share Post', message, [
              { text: 'OK' },
            ]);
          }
        }
      } catch (error) {
        console.error('Error sharing post:', error);
        Alert.alert('Error', 'Failed to share post');
      } finally {
        setSharingPost(false);
      }
    },
    []
  );

  // ---------------------------------------------------------
  // DOWNLOAD / SHARE POST IMAGE
  // ---------------------------------------------------------

  // Pass the captured ViewShot ref as the second argument.
  const downloadPost = useCallback(
    async (post: Post, viewShotRef?: any) => {
      try {
        setSharingPost(true);

        if (!viewShotRef) {
          throw new Error('Post image reference is missing');
        }

        const uri = await captureRef(viewShotRef, {
          format: 'png',
          quality: 1,
          result: 'tmpfile',
        });

        if (Platform.OS === 'web') {
          if (
            typeof navigator !== 'undefined' &&
            navigator.share
          ) {
            await navigator.share({
              title: 'Uthutho Post',
              text: 'Shared from Uthutho',
              url: uri,
            });
          } else {
            Alert.alert(
              'Post image ready',
              'Your browser does not support sharing this image.'
            );
          }

          return;
        }

        await RNShare.share({
          title: 'Uthutho Post',
          message: 'Shared from Uthutho',
          url: uri,
        });
      } catch (error) {
        console.error('Error sharing post image:', error);

        Alert.alert(
          'Save Post',
          'Could not share this post image. Please try again.'
        );
      } finally {
        setSharingPost(false);
      }
    },
    []
  );

  // ---------------------------------------------------------
  // INITIAL DATA LOADING
  // ---------------------------------------------------------

  useEffect(() => {
    let mounted = true;
    setPosts([]);
    setCommunities([ALL_COMMUNITY]);
    setSelectedCommunity(ALL_COMMUNITY);
    setAllCommunities([]);
    setUserProfile(null);
    setUnreadNotifications(0);

    const initialize = async () => {
      setLoading(true);

      try {
        const tasks: Promise<any>[] = [
          loadAllCommunities(),
        ];

        if (userId && isValidUUIDValue(userId)) {
          tasks.push(
            loadFavoriteCommunities(userId),
            loadNotificationCount(userId),
            loadUserProfile()
          );
        }

        await Promise.all(tasks);
      } catch (error) {
        console.error('Error initializing feeds:', error);
      } finally {
        if (mounted) {
          setInitialLoadComplete(true);
          setLoading(false);
        }
      }
    };

    initialize();

    return () => {
      mounted = false;
    };
  }, [
    userId,
    loadAllCommunities,
    loadFavoriteCommunities,
    loadNotificationCount,
    loadUserProfile,
  ]);

  // ---------------------------------------------------------
  // RELOAD WHEN COMMUNITY OR FILTER CHANGES
  // ---------------------------------------------------------

  useEffect(() => {
    if (selectedCommunity) {
      loadCommunityPosts(selectedCommunity);
    }
  }, [selectedCommunity, postFilter, loadCommunityPosts]);

  // Public updates follow the same selected time filter.
  useEffect(() => {
    loadPublicUpdates();
  }, [loadPublicUpdates]);

  // ---------------------------------------------------------
  // RETURN
  // ---------------------------------------------------------

  return {
    // Community state
    communities,
    selectedCommunity,
    posts,
    newPost,
    allCommunities,

    // Public news state
    publicUpdates,
    loadingPublicUpdates,

    // General state
    loading,
    refreshing,
    showAddCommunity,
    searchQuery,
    checkingFavorites,
    unreadNotifications,
    initialLoadComplete,
    weekRange,
    postFilter,
    followerCounts,
    sharingPost,
    userProfile,

    // Setters
    setCommunities,
    setPosts,
    setNewPost,
    setSearchQuery,
    setShowAddCommunity,
    setSelectedCommunity,
    setPostFilter,
    setInitialLoadComplete,
    setLoading,
    setRefreshing,
    setPublicUpdates,

    // Loading functions
    loadUserProfile,
    loadFavoriteCommunities,
    loadAllCommunities,
    loadNotificationCount,
    loadCommunityPosts,
    loadPublicUpdates,

    // Actions
    onRefresh,
    createPost,
    toggleFavorite,
    toggleReaction,
    sharePost,
    downloadPost,

    // Utilities
    isValidUUID,
  };
};
