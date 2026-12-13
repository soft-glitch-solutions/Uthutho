
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Platform,
  Share,
  Dimensions,
  ScrollView,
  Image,
  Linking,
  Animated,
  FlatList,
  TextInput,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  MessageSquare,
  ExternalLink,
  MapPin,
  Newspaper,
  Heart,
  Share2,
  Send,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { FadeInUp } from 'react-native-reanimated';

import { useAuth } from '@/hook/useAuth';
import { useTheme } from '@/context/ThemeContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { useTutorial } from '@/context/TutorialContext';
import { useFeedsData } from '@/hook/useFeedsData';
import { supabase } from '@/lib/supabase';

import type { Community, Post } from '@/types/feeds';
import type { PublicUpdate } from '@/hook/useFeedsData';

import Header from '@/components/feeds/Header';
import CommunityTabs from '@/components/feeds/CommunityTabs';
import PostCreationModal from '@/components/feeds/PostCreationModal';
import EmptyState from '@/components/feeds/EmptyState';
import SkeletonLoader from '@/components/feeds/SkeletonLoader';
import PostCard from '@/components/feeds/PostCard';
import EmptyPosts from '@/components/feeds/EmptyPosts';
import FeedAdBanner from '@/components/ads/FeedAdBanner';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const isDesktop = SCREEN_WIDTH >= 1024;
const IS_SMALL_SCREEN = SCREEN_HEIGHT < 700;

type PostFilter = 'week' | 'today' | 'all';
type MobileFeedRow =
  | { type: 'post'; id: string; post: Post }
  | { type: 'ad'; id: string };

const buildMobileFeedRows = (posts: Post[], includeAds: boolean): MobileFeedRow[] => {
  const rows: MobileFeedRow[] = [];

  posts.forEach((post, index) => {
    rows.push({ type: 'post', id: post.id, post });
    if (includeAds && (index + 1) % 2 === 0) {
      rows.push({ type: 'ad', id: `feed-ad-${post.id}` });
    }
  });

  return rows;
};

type PublicUpdateComment = {
  id: string;
  public_update_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: {
    name: string;
    avatar_url?: string | null;
  };
};

const ALL_COMMUNITY_ID = 'all_communities';

const formatNewsDate = (date?: string | null) => {
  if (!date) return 'Recently published';

  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return 'Recently published';

  return parsed.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const getNewsLocation = (item: PublicUpdate) => {
  return [
    item.suburb,
    item.location_name,
    item.city,
    item.province,
  ].filter((value, index, array) => {
    if (!value) return false;
    return array.indexOf(value) === index;
  }).join(', ');
};

const openArticle = async (url: string) => {
  if (!url) return;

  try {
    await Linking.openURL(url);
  } catch (error) {
    console.error('Could not open public update:', error);
    Alert.alert('Unable to open article', 'Please try again later.');
  }
};

const getProfileName = (profile: any) => {
  if (!profile) return 'Commuter';

  const firstName = profile.first_name || '';
  const lastName = profile.last_name || '';
  const fullName = `${firstName} ${lastName}`.trim();

  return (
    profile.display_name ||
    profile.username ||
    fullName ||
    profile.full_name ||
    'Commuter'
  );
};

// ---------------------------------------------------------
// PUBLIC UPDATE CARD
// Includes likes, comments and sharing.
// ---------------------------------------------------------

const PublicUpdateCard: React.FC<{
  item: PublicUpdate;
  index: number;
  userId: string;
}> = ({ item, index, userId }) => {
  const { colors } = useTheme();

  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [comments, setComments] = useState<PublicUpdateComment[]>([]);
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [loadingInteractions, setLoadingInteractions] = useState(true);
  const [sendingComment, setSendingComment] = useState(false);
  const [liking, setLiking] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);

  const location = getNewsLocation(item);
  const date = formatNewsDate(item.published_at || item.collected_at);

  const loadInteractionCounts = useCallback(async () => {
    try {
      const [likesResult, commentsResult, userLikeResult] = await Promise.all([
        supabase
          .from('public_update_reactions')
          .select('id', { count: 'exact', head: true })
          .eq('public_update_id', item.id)
          .eq('reaction_type', 'like'),

        supabase
          .from('public_update_comments')
          .select('id', { count: 'exact', head: true })
          .eq('public_update_id', item.id),

        userId
          ? supabase
              .from('public_update_reactions')
              .select('id')
              .eq('public_update_id', item.id)
              .eq('user_id', userId)
              .eq('reaction_type', 'like')
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (likesResult.error) throw likesResult.error;
      if (commentsResult.error) throw commentsResult.error;

      setLikeCount(likesResult.count || 0);
      setCommentCount(commentsResult.count || 0);
      setLiked(!!userLikeResult.data);
    } catch (error) {
      console.error('Error loading public update interactions:', error);
    } finally {
      setLoadingInteractions(false);
    }
  }, [item.id, userId]);

  useEffect(() => {
    loadInteractionCounts();
  }, [loadInteractionCounts]);

  const toggleLike = async () => {
    if (!userId) {
      Alert.alert('Sign in required', 'Please sign in to like an update.');
      return;
    }

    if (liking) return;

    const previousLiked = liked;
    const previousCount = likeCount;

    setLiking(true);
    setLiked(!previousLiked);
    setLikeCount(Math.max(0, previousCount + (previousLiked ? -1 : 1)));

    try {
      if (previousLiked) {
        const { error } = await supabase
          .from('public_update_reactions')
          .delete()
          .eq('public_update_id', item.id)
          .eq('user_id', userId)
          .eq('reaction_type', 'like');

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('public_update_reactions')
          .insert({
            public_update_id: item.id,
            user_id: userId,
            reaction_type: 'like',
          });

        if (error) throw error;
      }
    } catch (error: any) {
      setLiked(previousLiked);
      setLikeCount(previousCount);

      if (error?.code === '23505') {
        await loadInteractionCounts();
      } else {
        console.error('Error updating public update like:', error);
        Alert.alert('Unable to update like', 'Please try again.');
      }
    } finally {
      setLiking(false);
    }
  };

  const loadComments = async () => {
    setLoadingComments(true);

    try {
      const { data, error } = await supabase
        .from('public_update_comments')
        .select('id, public_update_id, user_id, content, created_at')
        .eq('public_update_id', item.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const rows = data || [];
      const userIds = [...new Set(rows.map((comment: any) => comment.user_id))];

      let profiles: any[] = [];

      if (userIds.length > 0) {
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .in('id', userIds);

        if (profileError) {
          console.warn('Could not load comment profiles:', profileError);
        } else {
          profiles = profileData || [];
        }
      }

      const mappedComments: PublicUpdateComment[] = rows.map((comment: any) => {
        const profile = profiles.find(
          (entry: any) => entry.id === comment.user_id
        );

        return {
          ...comment,
          profile: {
            name: getProfileName(profile),
            avatar_url: profile?.avatar_url || null,
          },
        };
      });

      setComments(mappedComments);
      setCommentCount(mappedComments.length);
    } catch (error) {
      console.error('Error loading public update comments:', error);
      Alert.alert('Unable to load comments', 'Please try again.');
    } finally {
      setLoadingComments(false);
    }
  };

  const openComments = async () => {
    setCommentsVisible(true);
    await loadComments();
  };

  const submitComment = async () => {
    const content = commentText.trim();

    if (!userId) {
      Alert.alert('Sign in required', 'Please sign in to comment.');
      return;
    }

    if (!content || sendingComment) return;

    setSendingComment(true);

    try {
      const { error } = await supabase
        .from('public_update_comments')
        .insert({
          public_update_id: item.id,
          user_id: userId,
          content,
        });

      if (error) throw error;

      setCommentText('');
      await loadComments();
    } catch (error) {
      console.error('Error posting public update comment:', error);
      Alert.alert('Unable to post comment', 'Please try again.');
    } finally {
      setSendingComment(false);
    }
  };

  const shareUpdate = async () => {
    try {
      const message = `${item.title}\n\n${item.source_url}`;

      await Share.share(
        Platform.OS === 'ios'
          ? { message, url: item.source_url, title: item.title }
          : { message, title: item.title }
      );
    } catch (error) {
      console.error('Error sharing public update:', error);
      Alert.alert('Unable to share', 'Please try again.');
    }
  };

  return (
    <>
      <Reanimated.View
        entering={FadeInUp.delay(Math.min(index, 5) * 70).duration(350)}
        style={[
          styles.newsCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => openArticle(item.source_url)}
        >
          {item.image_url ? (
            <Image
              source={{ uri: item.image_url }}
              style={styles.newsImage}
              resizeMode="cover"
            />
          ) : null}

          <View style={styles.newsContent}>
            <View style={styles.newsMetaRow}>
              <View style={styles.newsCategory}>
                <Text style={styles.newsCategoryText}>
                  {(item.category_id || 'general')
                    .replace(/[_-]/g, ' ')
                    .toUpperCase()}
                </Text>
              </View>

              <Text style={[styles.newsDate, { color: colors.mutedText }]}>
                {date}
              </Text>
            </View>

            <Text
              style={[styles.newsTitle, { color: colors.text }]}
              numberOfLines={3}
            >
              {item.title}
            </Text>

            {!!item.description && (
              <Text
                style={[
                  styles.newsDescription,
                  { color: colors.textSecondary },
                ]}
                numberOfLines={3}
              >
                {item.description}
              </Text>
            )}

            <View style={styles.newsFooter}>
              <View style={styles.newsSource}>
                <Newspaper size={14} color={colors.mutedText} />
                <Text
                  style={[styles.newsSourceText, { color: colors.mutedText }]}
                  numberOfLines={1}
                >
                  {item.source_name || 'News source'}
                </Text>
              </View>

              {!!location && (
                <View style={styles.newsLocation}>
                  <MapPin size={13} color={colors.mutedText} />
                  <Text
                    style={[
                      styles.newsLocationText,
                      { color: colors.mutedText },
                    ]}
                    numberOfLines={1}
                  >
                    {location}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.readArticleRow}>
              <Text style={styles.readArticleText}>Read full article</Text>
              <ExternalLink size={14} color="#1ea2b1" />
            </View>
          </View>
        </TouchableOpacity>

        {/* Public update actions */}
        <View
          style={[
            styles.newsActions,
            { borderTopColor: colors.border },
          ]}
        >
          <TouchableOpacity
            style={styles.newsAction}
            onPress={toggleLike}
            disabled={liking}
            activeOpacity={0.7}
          >
            <Heart
              size={19}
              color={liked ? '#e64d68' : colors.mutedText}
              fill={liked ? '#e64d68' : 'transparent'}
            />
            <Text
              style={[
                styles.newsActionText,
                { color: liked ? '#e64d68' : colors.mutedText },
              ]}
            >
              {loadingInteractions ? 'Like' : likeCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.newsAction}
            onPress={openComments}
            activeOpacity={0.7}
          >
            <MessageSquare size={19} color={colors.mutedText} />
            <Text style={[styles.newsActionText, { color: colors.mutedText }]}>
              {loadingInteractions ? 'Comment' : commentCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.newsAction}
            onPress={shareUpdate}
            activeOpacity={0.7}
          >
            <Share2 size={19} color={colors.mutedText} />
            <Text style={[styles.newsActionText, { color: colors.mutedText }]}>
              Share
            </Text>
          </TouchableOpacity>
        </View>
      </Reanimated.View>

      {/* Comments modal */}
      <Modal
        visible={commentsVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCommentsVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.commentModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.commentModal,
              { backgroundColor: colors.background },
            ]}
          >
            <View
              style={[
                styles.commentModalHeader,
                { borderBottomColor: colors.border },
              ]}
            >
              <View>
                <Text style={[styles.commentModalTitle, { color: colors.text }]}>
                  Comments
                </Text>
                <Text
                  style={[
                    styles.commentModalSubtitle,
                    { color: colors.mutedText },
                  ]}
                >
                  {item.title}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setCommentsVisible(false)}
                style={styles.closeCommentsButton}
              >
                <X size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            {loadingComments ? (
              <View style={styles.commentsLoading}>
                <ActivityIndicator color="#1ea2b1" />
              </View>
            ) : (
              <ScrollView
                style={styles.commentsList}
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                {comments.length === 0 ? (
                  <View style={styles.noComments}>
                    <MessageSquare size={28} color={colors.mutedText} />
                    <Text
                      style={[
                        styles.noCommentsText,
                        { color: colors.mutedText },
                      ]}
                    >
                      No comments yet. Start the conversation.
                    </Text>
                  </View>
                ) : (
                  comments.map((comment) => (
                    <View key={comment.id} style={styles.commentItem}>
                      <Image
                        source={{
                          uri:
                            comment.profile?.avatar_url ||
                            'https://ui-avatars.com/api/?name=U&background=222&color=fff',
                        }}
                        style={styles.commentAvatar}
                      />

                      <View
                        style={[
                          styles.commentBubble,
                          { backgroundColor: colors.card },
                        ]}
                      >
                        <Text
                          style={[
                            styles.commentAuthor,
                            { color: colors.text },
                          ]}
                        >
                          {comment.profile?.name || 'Commuter'}
                        </Text>
                        <Text
                          style={[
                            styles.commentContent,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {comment.content}
                        </Text>
                        <Text
                          style={[
                            styles.commentDate,
                            { color: colors.mutedText },
                          ]}
                        >
                          {formatNewsDate(comment.created_at)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            <View
              style={[
                styles.commentInputRow,
                { borderTopColor: colors.border },
              ]}
            >
              <TextInput
                value={commentText}
                onChangeText={setCommentText}
                placeholder="Write a comment..."
                placeholderTextColor={colors.placeholder}
                style={[
                  styles.commentInput,
                  {
                    backgroundColor: colors.card,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                multiline
                maxLength={1000}
              />

              <TouchableOpacity
                style={[
                  styles.sendCommentButton,
                  (!commentText.trim() || sendingComment) &&
                    styles.sendCommentButtonDisabled,
                ]}
                onPress={submitComment}
                disabled={!commentText.trim() || sendingComment}
              >
                {sendingComment ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Send size={18} color="#fff" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
};

// ---------------------------------------------------------
// PUBLIC UPDATES SECTION
// ---------------------------------------------------------

const PublicUpdatesSection: React.FC<{
  updates: PublicUpdate[];
  loading: boolean;
  userId: string;
  includeAds?: boolean;
}> = ({ updates, loading, userId, includeAds = false }) => {
  const { colors } = useTheme();

  return (
    <View style={styles.publicUpdatesSection}>
      <View style={styles.publicUpdatesHeading}>
        <View style={styles.publicUpdatesHeadingLeft}>
          <View style={styles.publicUpdatesIcon}>
            <Newspaper size={17} color="#1ea2b1" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={[styles.publicUpdatesTitle, { color: colors.text }]}>
              Public Updates
            </Text>
            <Text
              style={[
                styles.publicUpdatesSubtitle,
                { color: colors.mutedText },
              ]}
            >
              Transport and community news
            </Text>
          </View>
        </View>

        {loading && (
          <Text style={[styles.loadingNewsText, { color: colors.mutedText }]}>
            Updating...
          </Text>
        )}
      </View>

      {updates.length > 0 ? (
        <View style={styles.newsList}>
          {updates.map((item, index) => (
            <React.Fragment key={item.id}>
              <PublicUpdateCard item={item} index={index} userId={userId} />
              {includeAds && (index + 1) % 2 === 0 && (
                <FeedAdBanner
                  integrated
                  containerStyle={[
                    styles.newsCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                />
              )}
            </React.Fragment>
          ))}
        </View>
      ) : (
        !loading && (
          <View
            style={[
              styles.emptyNews,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Newspaper size={22} color={colors.mutedText} />
            <Text style={[styles.emptyNewsText, { color: colors.mutedText }]}>
              No public updates for this period.
            </Text>
          </View>
        )
      )}
    </View>
  );
};

// ---------------------------------------------------------
// WEEK FILTER
// ---------------------------------------------------------

const WeekRangeHeader: React.FC<{
  weekRange: string;
  postFilter: PostFilter;
  setPostFilter: (filter: PostFilter) => void;
  isDesktop?: boolean;
}> = ({ weekRange, postFilter, setPostFilter, isDesktop = false }) => {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.weekRangeWrapper,
        isDesktop && styles.weekRangeWrapperDesktop,
        {
          backgroundColor: isDesktop ? colors.card : colors.background,
          borderColor: colors.border,
        },
      ]}
    >
      <Text
        style={[
          styles.weekRangeText,
          isDesktop && styles.weekRangeTextDesktop,
          { color: colors.textSecondary },
        ]}
      >
        {weekRange}
      </Text>

      <View style={[styles.filterButtons, isDesktop && styles.filterButtonsDesktop]}>
        {(['week', 'today', 'all'] as PostFilter[]).map((filter) => (
          <TouchableOpacity
            key={filter}
            onPress={() => setPostFilter(filter)}
          >
            <Text
              style={[
                styles.filterText,
                isDesktop && styles.filterTextDesktop,
                postFilter === filter
                  ? styles.filterTextActive
                  : { color: colors.mutedText },
              ]}
            >
              {filter === 'week'
                ? 'This Week'
                : filter === 'today'
                  ? 'Today'
                  : 'All'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

// ---------------------------------------------------------
// MAIN FEEDS SCREEN
// ---------------------------------------------------------

export default function FeedsScreen() {
  const { colors } = useTheme();
  const { isAdFree } = useSubscription();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { refs } = useTutorial();

  const userId = user?.id ?? '';
  const router = useRouter();
  const params = useLocalSearchParams();

  const viewShotRefs = useRef<Record<string, any>>({});
  const scrollY = useRef(new Animated.Value(0)).current;

  const {
    communities,
    setCommunities,
    selectedCommunity,
    setSelectedCommunity,
    posts,
    newPost,
    setNewPost,
    loading,
    refreshing,
    allCommunities,
    unreadNotifications,
    initialLoadComplete,
    weekRange,
    postFilter,
    setPostFilter,
    sharingPost,
    userProfile,
    publicUpdates,
    loadingPublicUpdates,
    loadFavoriteCommunities,
    onRefresh,
    createPost,
    toggleFavorite,
    toggleReaction,
    sharePost,
    downloadPost,
  } = useFeedsData(userId);

  const mobileFeedRows = useMemo(
    () => buildMobileFeedRows(posts, Platform.OS === 'android' && !isAdFree),
    [isAdFree, posts]
  );

  const [showPostModal, setShowPostModal] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewCommunity, setPreviewCommunity] = useState<Community | null>(null);
  const [isFollowingPreview, setIsFollowingPreview] = useState(false);

  useEffect(() => {
    if (params.previewHub && params.hubName) {
      let hubData: any = null;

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

      setIsFollowingPreview(
        communities.some((community) => community.id === previewComm.id)
      );
    } else {
      setPreviewMode(false);
      setPreviewCommunity(null);
    }
  }, [params, communities, setSelectedCommunity]);

  const followPreviewCommunity = useCallback(async () => {
    if (!previewCommunity) return;

    await toggleFavorite(previewCommunity.id);
    setIsFollowingPreview(true);

    if (userId) {
      await loadFavoriteCommunities(userId);
    }
  }, [previewCommunity, toggleFavorite, userId, loadFavoriteCommunities]);

  const unfollowPreviewCommunity = useCallback(async () => {
    if (!previewCommunity) return;

    await toggleFavorite(previewCommunity.id);
    setIsFollowingPreview(false);

    if (userId) {
      await loadFavoriteCommunities(userId);
    }
  }, [previewCommunity, toggleFavorite, userId, loadFavoriteCommunities]);

  const handleRefresh = useCallback(async () => {
    await onRefresh();
  }, [onRefresh]);

  const handleDownloadPost = useCallback(
    (post: Post) => {
      return downloadPost(post, viewShotRefs.current[post.id]);
    },
    [downloadPost]
  );

  const canPost = !previewMode || isFollowingPreview;

  const showFab =
    !!selectedCommunity &&
    selectedCommunity.id !== ALL_COMMUNITY_ID &&
    canPost &&
    !isDesktop;

  const renderMobileHeader = () => (
    <View style={styles.mobileHeaderContent}>
      <View style={{ height: 160 }} />

      <CommunityTabs
        communities={communities}
        selectedCommunity={selectedCommunity}
        setSelectedCommunity={setSelectedCommunity}
        followerCounts={{}}
        isDesktop={false}
      />

      {!!weekRange && (
        <WeekRangeHeader
          weekRange={weekRange}
          postFilter={postFilter}
          setPostFilter={setPostFilter}
        />
      )}

      {selectedCommunity?.id === ALL_COMMUNITY_ID && !previewMode && (
        <>
          <PublicUpdatesSection
            updates={publicUpdates}
            loading={loadingPublicUpdates}
            userId={userId}
            includeAds={Platform.OS === 'android' && !isAdFree}
          />
        </>
      )}

      {previewMode && !isFollowingPreview ? (
        <View style={styles.previewPostCreation}>
          <MessageSquare size={20} color={colors.mutedText} />
          <Text
            style={[
              styles.previewPostCreationText,
              { color: colors.mutedText },
            ]}
          >
            Follow this community to post and comment
          </Text>
        </View>
      ) : (
        selectedCommunity &&
        selectedCommunity.id !== ALL_COMMUNITY_ID && (
          <TouchableOpacity
            style={[
              styles.mobileComposeBar,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
            onPress={() => setShowPostModal(true)}
            activeOpacity={0.7}
          >
            <Image
              source={{
                uri:
                  userProfile?.avatar_url ||
                  'https://ui-avatars.com/api/?name=U&background=111&color=fff',
              }}
              style={styles.mobileComposeAvatar}
            />

            <View
              style={[
                styles.mobileComposeFakeInput,
                {
                  backgroundColor: colors.inputBackground,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.mobileComposePlaceholder,
                  { color: colors.placeholder },
                ]}
              >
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

  const renderPost = (item: Post, index: number, desktop = false) => (
    <Reanimated.View
      key={item.id}
      entering={FadeInUp.delay(Math.min(index, 5) * 80).duration(400)}
    >
      <PostCard
        post={item}
        userId={userId}
        toggleReaction={toggleReaction}
        sharePost={sharePost}
        downloadPost={handleDownloadPost}
        sharingPost={sharingPost}
        router={router}
        viewShotRef={(ref: any) => {
          viewShotRefs.current[item.id] = ref;
        }}
        disabled={previewMode && !isFollowingPreview}
        isDesktop={desktop}
      />
    </Reanimated.View>
  );

  const hasVisibleFeedData =
    posts.length > 0 ||
    publicUpdates.length > 0 ||
    communities.some((community) => community.id !== 'all_communities');

  if ((!initialLoadComplete || loading) && !hasVisibleFeedData) {
    return <SkeletonLoader isDesktop={isDesktop} />;
  }

  if (communities.length === 0) {
    return (
      <View
        style={[
          styles.container,
          isDesktop && styles.containerDesktop,
          {
            paddingTop: Math.max(insets.top, 8),
            backgroundColor: colors.background,
          },
        ]}
      >
        <EmptyState
          unreadNotifications={unreadNotifications}
          router={router}
          isDesktop={isDesktop}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        isDesktop && styles.containerDesktop,
        {
          paddingTop: Math.max(insets.top, 8),
          backgroundColor: colors.background,
        },
      ]}
    >
      {isDesktop ? (
        <>
          <View
            style={[
              styles.desktopHeaderContainer,
              {
                backgroundColor: colors.background,
                borderBottomColor: colors.border,
              },
            ]}
          >
            <Header
              unreadNotifications={unreadNotifications}
              router={router}
              selectedCommunity={selectedCommunity}
              isDesktop
            />
          </View>

          <View
            style={[
              styles.desktopMainWrapper,
              { backgroundColor: colors.background },
            ]}
          >
            <View
              style={[
                styles.desktopContentWrapper,
                { backgroundColor: colors.background },
              ]}
            >
              <View
                style={[
                  styles.desktopSidebar,
                  {
                    backgroundColor: colors.background,
                    borderRightColor: colors.border,
                  },
                ]}
              >
                <CommunityTabs
                  communities={communities}
                  selectedCommunity={selectedCommunity}
                  setSelectedCommunity={setSelectedCommunity}
                  followerCounts={{}}
                  isDesktop
                />

                <View
                  style={[
                    styles.communityStats,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.communityStatsTitle,
                      { color: colors.text },
                    ]}
                  >
                    Community Stats
                  </Text>

                  <View style={styles.communityStatItem}>
                    <Text
                      style={[
                        styles.communityStatNumber,
                        { color: colors.primary },
                      ]}
                    >
                      {posts.length}
                    </Text>
                    <Text
                      style={[
                        styles.communityStatLabel,
                        { color: colors.mutedText },
                      ]}
                    >
                      Posts This Period
                    </Text>
                  </View>

                  <View style={styles.communityStatItem}>
                    <Text
                      style={[
                        styles.communityStatNumber,
                        { color: colors.primary },
                      ]}
                    >
                      {posts.reduce(
                        (total, post) =>
                          total + (post.post_reactions?.length || 0),
                        0
                      )}
                    </Text>
                    <Text
                      style={[
                        styles.communityStatLabel,
                        { color: colors.mutedText },
                      ]}
                    >
                      Reactions
                    </Text>
                  </View>
                </View>
              </View>

              <View
                style={[
                  styles.desktopMain,
                  { backgroundColor: colors.background },
                ]}
              >
                {!!weekRange && (
                  <WeekRangeHeader
                    weekRange={weekRange}
                    postFilter={postFilter}
                    setPostFilter={setPostFilter}
                    isDesktop
                  />
                )}

                {selectedCommunity?.id === ALL_COMMUNITY_ID && !previewMode && (
                  <PublicUpdatesSection
                    updates={publicUpdates}
                    loading={loadingPublicUpdates}
                    userId={userId}
                  />
                )}

                {selectedCommunity &&
                  selectedCommunity.id !== ALL_COMMUNITY_ID &&
                  canPost && (
                    <TouchableOpacity
                      style={[
                        styles.desktopCreatePostBtn,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.border,
                        },
                      ]}
                      onPress={() => setShowPostModal(true)}
                    >
                      <MessageSquare size={16} color={colors.mutedText} />
                      <Text
                        style={[
                          styles.desktopCreatePostText,
                          { color: colors.mutedText },
                        ]}
                      >
                        What's happening in the community?
                      </Text>
                      <View style={styles.desktopCreatePostAction}>
                        <Text style={styles.desktopCreatePostActionText}>
                          Post
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}

                <ScrollView
                  style={styles.desktopPostsScroll}
                  contentContainerStyle={styles.desktopPostsContent}
                  showsVerticalScrollIndicator={false}
                >
                  {posts.length > 0 ? (
                    posts.map((item, index) => renderPost(item, index, true))
                  ) : (
                    <EmptyPosts
                      title={
                        previewMode && !isFollowingPreview
                          ? 'Follow to See Posts'
                          : selectedCommunity
                            ? 'No Posts Yet'
                            : 'Select a Community'
                      }
                      subtitle={
                        previewMode && !isFollowingPreview
                          ? 'Follow this community to see what people are posting'
                          : selectedCommunity
                            ? 'Be the first to post in this community'
                            : 'Choose a community to see posts'
                      }
                      showAnimation={!!selectedCommunity}
                      isDesktop
                    />
                  )}
                </ScrollView>
              </View>

              <View
                style={[
                  styles.desktopSidebarRight,
                  {
                    backgroundColor: colors.background,
                    borderLeftColor: colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.trendingSection,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.trendingTitle, { color: colors.text }]}>
                    Trending Posts
                  </Text>

                  {posts.slice(0, 3).map((post, index) => (
                    <TouchableOpacity
                      key={post.id}
                      style={styles.trendingPost}
                      onPress={() => router.push(`/post/${post.id}`)}
                    >
                      <Text style={styles.trendingPostIndex}>
                        #{index + 1}
                      </Text>

                      <View style={styles.trendingPostContent}>
                        <Text
                          style={[
                            styles.trendingPostText,
                            { color: colors.textSecondary },
                          ]}
                          numberOfLines={2}
                        >
                          {post.content}
                        </Text>

                        <Text style={styles.trendingPostReactions}>
                          🔥{' '}
                          {post.post_reactions.filter(
                            (reaction) => reaction.reaction_type === 'fire'
                          ).length}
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
            data={mobileFeedRows}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) =>
              item.type === 'ad' ? (
                <FeedAdBanner key={item.id} />
              ) : (
                renderPost(item.post, index, false)
              )
            }
            ListHeaderComponent={renderMobileHeader()}
            ListEmptyComponent={
              <EmptyPosts
                title={
                  previewMode && !isFollowingPreview
                    ? 'Follow to See Posts'
                    : selectedCommunity
                      ? 'No Posts Yet'
                      : 'Select a Community'
                }
                subtitle={
                  previewMode && !isFollowingPreview
                    ? 'Follow this community to see what people are posting'
                    : selectedCommunity
                      ? 'Be the first to post in this community'
                      : 'Choose a community to see posts'
                }
                showAnimation={!!selectedCommunity}
                isDesktop={false}
              />
            }
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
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

      <PostCreationModal
        visible={showPostModal}
        onClose={() => setShowPostModal(false)}
        newPost={newPost}
        setNewPost={setNewPost}
        createPost={async () => {
          await createPost();
          setShowPostModal(false);
        }}
        selectedCommunity={selectedCommunity}
      />
    </View>
  );
}

// ---------------------------------------------------------
// STYLES
// ---------------------------------------------------------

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
    paddingTop: IS_SMALL_SCREEN ? 10 : 20,
    paddingBottom: IS_SMALL_SCREEN ? 8 : 16,
    borderBottomWidth: 1,
  },
  desktopMainWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 1400,
  },
  desktopContentWrapper: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    paddingHorizontal: 24,
  },
  desktopSidebar: {
    width: 280,
    paddingRight: 24,
    borderRightWidth: 1,
    paddingTop: 24,
    paddingBottom: 24,
  },
  desktopMain: {
    flex: 1,
    maxWidth: 680,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 24,
  },
  desktopSidebarRight: {
    width: 300,
    paddingLeft: 24,
    borderLeftWidth: 1,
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
  mobileHeaderContent: {
    paddingBottom: 8,
  },
  mobileComposeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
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
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  mobileComposePlaceholder: {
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
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 16,
    gap: 12,
  },
  desktopCreatePostText: {
    flex: 1,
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
    borderRadius: 12,
    padding: IS_SMALL_SCREEN ? 10 : 16,
    marginTop: IS_SMALL_SCREEN ? 12 : 24,
    borderWidth: 1,
  },
  communityStatsTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
  },
  communityStatItem: {
    marginBottom: 12,
  },
  communityStatNumber: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  communityStatLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  trendingSection: {
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
  },
  trendingTitle: {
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
    width: '100%',
  },
  weekRangeWrapperDesktop: {
    paddingHorizontal: 12,
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  weekRangeText: {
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
  },
  previewPostCreation: {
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
    fontSize: 13,
    textAlign: 'center',
  },
  previewContent: {
    paddingTop: 0,
  },

  // Public updates
  publicUpdatesSection: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 8,
  },
  publicUpdatesHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  publicUpdatesHeadingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  publicUpdatesIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(30,162,177,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  publicUpdatesTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  publicUpdatesSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  loadingNewsText: {
    fontSize: 11,
  },
  newsList: {
    gap: 12,
  },
  newsCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  newsImage: {
    width: '100%',
    height: 175,
    backgroundColor: '#222',
  },
  newsContent: {
    padding: 14,
  },
  newsMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 9,
    gap: 8,
  },
  newsCategory: {
    backgroundColor: 'rgba(30,162,177,0.13)',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  newsCategoryText: {
    color: '#1ea2b1',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  newsDate: {
    fontSize: 11,
  },
  newsTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    marginBottom: 7,
  },
  newsDescription: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  newsFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  newsSource: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '55%',
  },
  newsSourceText: {
    fontSize: 11,
    flexShrink: 1,
  },
  newsLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  newsLocationText: {
    fontSize: 11,
    flexShrink: 1,
  },
  readArticleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 13,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#444',
  },
  readArticleText: {
    color: '#1ea2b1',
    fontSize: 12,
    fontWeight: '700',
  },
  newsActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  newsAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    flex: 1,
    paddingVertical: 3,
  },
  newsActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyNews: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyNewsText: {
    fontSize: 12,
    textAlign: 'center',
  },

  // Comments modal
  commentModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  commentModal: {
    height: '78%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  commentModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  commentModalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  commentModalSubtitle: {
    fontSize: 11,
    marginTop: 4,
    maxWidth: SCREEN_WIDTH * 0.7,
  },
  closeCommentsButton: {
    padding: 6,
  },
  commentsLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  commentsList: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  noComments: {
    flex: 1,
    minHeight: 180,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  noCommentsText: {
    fontSize: 13,
    textAlign: 'center',
  },
  commentItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 16,
  },
  commentAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#222',
  },
  commentBubble: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
  },
  commentAuthor: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
  },
  commentContent: {
    fontSize: 13,
    lineHeight: 19,
  },
  commentDate: {
    fontSize: 10,
    marginTop: 7,
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  commentInput: {
    flex: 1,
    maxHeight: 100,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 13,
  },
  sendCommentButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#1ea2b1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCommentButtonDisabled: {
    opacity: 0.45,
  },
});
