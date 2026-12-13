import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  ScrollView,
  Animated,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  TextInput,
  FlatList,
  ActivityIndicator,
  Image,
} from 'react-native';
import {
  Share2,
  Bell,
  CheckCircle2,
  Users,
  Zap,
  MessageCircle,
  Send,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CircleDollarSign,
  ThumbsUp,
  ThumbsDown,
  CheckCheck,
  Check,
  Star,
  MapPin,
  Clock,
  Wifi,
  Circle,
  Navigation,
  Bus,
  Train,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { VerticalRouteTimeline } from '@/components/journey/VerticalRouteTimeline';
import { ConnectionError } from '@/components/journey/ConnectionError';
import { JourneyStop, Passenger } from '@/types/journey';
import { JourneyChat } from './JourneyChat';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


const BRAND = '#1ea2b1';
const ORANGE = '#f97316';
const GREEN = '#22c55e';
const RED = '#ef4444';
const CARD_BG = '#141414';
const CARD_BG2 = '#1a1a1a';
const BORDER = '#242424';
const TEXT_DIM = '#666';
const TEXT_MID = '#999';

const { width: SW } = Dimensions.get('window');

function normalizeTransportType(type: unknown): string {
  if (typeof type === 'string') return type.trim().toLowerCase();
  if (type && typeof type === 'object') {
    const value = (type as any).transport_type ?? (type as any).name ?? '';
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
  }
  return '';
}

function getTransportLabel(type: unknown) {
  switch (normalizeTransportType(type)) {
    case 'train': return 'Train';
    case 'bus': return 'Bus';
    case 'minibus': return 'Minibus';
    default: return 'Taxi';
  }
}

function getSeatCapacity(type: unknown) {
  switch (normalizeTransportType(type)) {
    case 'train': return 200;
    case 'bus': return 60;
    case 'minibus': return 18;
    default: return 16;
  }
}

function getTransportIcon(type: unknown, size: number, color: string) {
  switch (normalizeTransportType(type)) {
    case 'train': return <Train size={size} color={color} />;
    case 'bus':
    case 'minibus': return <Bus size={size} color={color} />;
    default: return <Navigation size={size} color={color} />;
  }
}

function getSeatColor(left: number, total: number) {
  const pct = left / total;
  if (pct > 0.5) return GREEN;
  if (pct > 0.2) return ORANGE;
  return RED;
}

interface InfoTabProps {
  fadeAnim: Animated.Value;
  activeJourney: any;
  journeyStops: JourneyStop[];
  userStopName: string;
  currentUserId: string;
  otherPassengers: Passenger[];
  participantStatus: 'waiting' | 'picked_up' | 'arrived';
  onStopPress: (stop: JourneyStop) => void;
  onPickedUp: () => void;
  onArrived: () => void;
  onNotifyAhead: () => void;
  onShare: () => void;
  onCompleteJourney?: () => void;
  userProfile: any;
  waitingTime: number;
  isUpdatingLocation: boolean;
  connectionError: boolean;
  hasDriverInJourney: boolean;
  isDriver: boolean;
  onlineCount: number;
  showChatAtBottom?: boolean;
  chatMessages?: any[];
  newMessage?: string;
  setNewMessage?: (message: string) => void;
  onSendMessage?: (message: string) => Promise<void>;
  onNavigateToStopDetails?: (stopId: string) => void;
}

export const InfoTab: React.FC<InfoTabProps> = ({
  fadeAnim,
  activeJourney,
  journeyStops,
  userStopName,
  currentUserId,
  otherPassengers,
  participantStatus,
  onStopPress,
  onPickedUp,
  onArrived,
  onNotifyAhead,
  onShare,
  onCompleteJourney,
  userProfile,
  waitingTime,
  isUpdatingLocation,
  connectionError,
  hasDriverInJourney,
  isDriver,
  onlineCount,
  chatMessages = [],
  newMessage = '',
  setNewMessage = () => {},
  onSendMessage = async () => {},
}) => {
  const router = useRouter();
  const [chatOpen, setChatOpen] = useState(false);
  const [priceVote, setPriceVote] = useState<'up' | 'down' | null>(null);
  const [seatVote, setSeatVote] = useState<'ok' | 'full' | null>(null);
  const [priceFeedbackDone, setPriceFeedbackDone] = useState(false);
  const [seatFeedbackDone, setSeatFeedbackDone] = useState(false);
  const chatAnim = useRef(new Animated.Value(0)).current;

  const transportType = activeJourney?.routes?.transport_type || 'taxi';
  const routeName = activeJourney?.routes?.name || '';
  const startPoint = activeJourney?.routes?.start_point || '';
  const endPoint = activeJourney?.routes?.end_point || '';
  const totalSeats = getSeatCapacity(transportType);
  const takenSeats = otherPassengers.length;
  const seatsLeft = Math.max(0, totalSeats - takenSeats);
  const seatColor = getSeatColor(seatsLeft, totalSeats);

  const getEstimatedArrival = () => {
    if (!activeJourney || journeyStops.length === 0) return '—';
    const remaining = journeyStops.filter(s => !s.passed).length;
    return `${remaining * 3} min`;
  };

  const handleNavigateToStopDetails = (stopId: string) => {
    router.push(`/stop-details?stopId=${stopId}`);
  };

  const toggleChat = () => {
    setChatOpen(prev => {
      Animated.spring(chatAnim, {
        toValue: prev ? 0 : 1,
        useNativeDriver: false,
        tension: 80,
        friction: 12,
      }).start();
      return !prev;
    });
  };

  const handlePriceVote = (vote: 'up' | 'down') => {
    setPriceVote(vote);
    setTimeout(() => setPriceFeedbackDone(true), 600);
  };

  const handleSeatVote = (vote: 'ok' | 'full') => {
    setSeatVote(vote);
    setTimeout(() => setSeatFeedbackDone(true), 600);
  };

  const pointsForTrip = 25 + (participantStatus === 'picked_up' ? 10 : 0) + (participantStatus === 'arrived' ? 15 : 0);

  const chatHeight = chatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 360],
  });

  return (
    <Animated.View style={[{ flex: 1, opacity: fadeAnim }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >

        {connectionError && (
          <View style={{ marginBottom: 12 }}>
            <ConnectionError />
          </View>
        )}

        {/* ── ROUTE HEADER CARD ── */}
        <View style={styles.routeCard}>
          <View style={styles.routeCardTop}>
            <View style={styles.transportBadge}>
              {getTransportIcon(transportType, 13, BRAND)}
              <Text style={styles.transportBadgeText}>
                {getTransportLabel(transportType)} · {totalSeats} seats
              </Text>
            </View>

            <View style={[styles.seatChip, { borderColor: seatColor }]}>
              <Users size={11} color={seatColor} />
              <Text style={[styles.seatChipText, { color: seatColor }]}>
                {seatsLeft} left
              </Text>
            </View>
          </View>

          <Text style={styles.routeName}>
            Route {routeName || `${startPoint} — ${endPoint}`}
          </Text>
          {endPoint ? (
            <Text style={styles.routeSub}>Heading to {endPoint}</Text>
          ) : null}

          {/* capacity bar */}
          <View style={styles.capacityBarBg}>
            <View
              style={[
                styles.capacityBarFill,
                {
                  width: `${Math.min(100, (takenSeats / totalSeats) * 100)}%` as any,
                  backgroundColor: seatColor,
                },
              ]}
            />
          </View>
          <Text style={styles.capacityLabel}>
            {takenSeats}/{totalSeats} passengers
          </Text>
        </View>

        {/* ── ACTION BUTTONS ── */}
        <View style={styles.actionsRow}>
          {participantStatus === 'waiting' && (
            <TouchableOpacity style={styles.primaryBtn} onPress={onPickedUp}>
              <CheckCircle2 size={15} color="#000" />
              <Text style={styles.primaryBtnText}>Picked Up</Text>
            </TouchableOpacity>
          )}
          {participantStatus === 'picked_up' && (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: ORANGE }]}
              onPress={onArrived}
            >
              <MapPin size={15} color="#fff" />
              <Text style={[styles.primaryBtnText, { color: '#fff' }]}>Arrived</Text>
            </TouchableOpacity>
          )}
          {participantStatus === 'arrived' && (
            <View style={[styles.primaryBtn, { backgroundColor: '#1a1a1a' }]}>
              <CheckCircle2 size={15} color={GREEN} />
              <Text style={[styles.primaryBtnText, { color: GREEN }]}>You've Arrived</Text>
            </View>
          )}

          {participantStatus !== 'arrived' && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={onNotifyAhead}>
              <Bell size={14} color={BRAND} />
              <Text style={styles.secondaryBtnText}>Notify Ahead</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.iconBtn} onPress={onShare}>
            <Share2 size={17} color={BRAND} />
          </TouchableOpacity>
        </View>

        {/* ── STAT PILLS ── */}
        <View style={styles.statRow}>
          <View style={styles.statPill}>
            <Clock size={13} color={TEXT_MID} />
            <Text style={styles.statPillText}>{waitingTime || '—'} min wait</Text>
          </View>
          <View style={styles.statPill}>
            <Wifi size={13} color={GREEN} />
            <Text style={[styles.statPillText, { color: GREEN }]}>{onlineCount} online</Text>
          </View>
          <View style={styles.statPill}>
            <MapPin size={13} color={TEXT_MID} />
            <Text style={styles.statPillText}>{getEstimatedArrival()} away</Text>
          </View>
        </View>

        {/* ── VERTICAL ROUTE TIMELINE ── */}
        <View style={styles.sectionCard}>
          <VerticalRouteTimeline
            stops={journeyStops}
            currentUserStopName={userStopName}
            currentUserId={currentUserId}
            passengers={otherPassengers}
            transportType={transportType}
            currentStopSequence={activeJourney?.current_stop_sequence || 0}
            participantStatus={participantStatus}
            onStopPress={onStopPress}
            onNavigateToStopDetails={handleNavigateToStopDetails}
            userProfile={userProfile}
          />
        </View>

        {/* ── GAMIFICATION: POINTS BANNER ── */}
        <View style={styles.pointsBanner}>
          <View style={styles.pointsBannerLeft}>
            <Zap size={18} color="#facc15" fill="#facc15" />
            <View>
              <Text style={styles.pointsBannerTitle}>+{pointsForTrip} pts this trip</Text>
              <Text style={styles.pointsBannerSub}>
                {participantStatus === 'waiting'
                  ? 'Get picked up to unlock bonus points'
                  : participantStatus === 'picked_up'
                  ? 'Mark arrived to claim your reward'
                  : 'All points claimed — great trip!'}
              </Text>
            </View>
          </View>
          <Star size={22} color="#facc15" fill={participantStatus === 'arrived' ? '#facc15' : 'transparent'} />
        </View>

        {/* ── GAMIFICATION: SEAT AVAILABILITY CHECK ── */}
        {!seatFeedbackDone ? (
          <View style={styles.feedbackCard}>
            <View style={styles.feedbackCardHeader}>
              <Users size={15} color={BRAND} />
              <Text style={styles.feedbackCardTitle}>Is the taxi full?</Text>
            </View>
            <Text style={styles.feedbackCardSub}>
              Help other commuters know if there's space
            </Text>
            <View style={styles.feedbackBtnRow}>
              <TouchableOpacity
                style={[
                  styles.feedbackBtn,
                  seatVote === 'ok' && styles.feedbackBtnActive,
                ]}
                onPress={() => handleSeatVote('ok')}
              >
                <ThumbsUp
                  size={15}
                  color={seatVote === 'ok' ? '#000' : BRAND}
                  fill={seatVote === 'ok' ? '#000' : 'transparent'}
                />
                <Text
                  style={[
                    styles.feedbackBtnText,
                    seatVote === 'ok' && styles.feedbackBtnTextActive,
                  ]}
                >
                  Still space
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.feedbackBtn,
                  styles.feedbackBtnDanger,
                  seatVote === 'full' && styles.feedbackBtnDangerActive,
                ]}
                onPress={() => handleSeatVote('full')}
              >
                <AlertCircle
                  size={15}
                  color={seatVote === 'full' ? '#fff' : RED}
                />
                <Text
                  style={[
                    styles.feedbackBtnTextDanger,
                    seatVote === 'full' && { color: '#fff' },
                  ]}
                >
                  It's full
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={[styles.feedbackCard, styles.feedbackDone]}>
            <CheckCircle2 size={16} color={GREEN} />
            <Text style={styles.feedbackDoneText}>Thanks for the update!</Text>
          </View>
        )}

        {/* ── GAMIFICATION: PRICE CHECK ── */}
        {!priceFeedbackDone ? (
          <View style={styles.feedbackCard}>
            <View style={styles.feedbackCardHeader}>
              <CircleDollarSign size={15} color="#facc15" />
              <Text style={styles.feedbackCardTitle}>Is the fare correct?</Text>
            </View>
            <Text style={styles.feedbackCardSub}>
              Flag incorrect pricing to protect fellow commuters
            </Text>
            <View style={styles.feedbackBtnRow}>
              <TouchableOpacity
                style={[
                  styles.feedbackBtn,
                  priceVote === 'up' && styles.feedbackBtnActive,
                ]}
                onPress={() => handlePriceVote('up')}
              >
                <ThumbsUp
                  size={15}
                  color={priceVote === 'up' ? '#000' : BRAND}
                  fill={priceVote === 'up' ? '#000' : 'transparent'}
                />
                <Text
                  style={[
                    styles.feedbackBtnText,
                    priceVote === 'up' && styles.feedbackBtnTextActive,
                  ]}
                >
                  Correct price
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.feedbackBtn,
                  styles.feedbackBtnDanger,
                  priceVote === 'down' && styles.feedbackBtnDangerActive,
                ]}
                onPress={() => handlePriceVote('down')}
              >
                <ThumbsDown
                  size={15}
                  color={priceVote === 'down' ? '#fff' : RED}
                />
                <Text
                  style={[
                    styles.feedbackBtnTextDanger,
                    priceVote === 'down' && { color: '#fff' },
                  ]}
                >
                  Overcharging
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={[styles.feedbackCard, styles.feedbackDone]}>
            <CheckCircle2 size={16} color={GREEN} />
            <Text style={styles.feedbackDoneText}>
              {priceVote === 'up' ? "Great — fare confirmed!" : "Reported — we'll look into it."}
            </Text>
          </View>
        )}

        {/* ── NO DRIVER WARNING ── */}
        {!hasDriverInJourney && !isDriver && (
          <View style={styles.noDriverBanner}>
            <AlertCircle size={14} color="#fca5a5" />
            <Text style={styles.noDriverText}>No driver assigned to this journey yet</Text>
          </View>
        )}

        {/* ── DRIVER COMPLETE JOURNEY ── */}
        {isDriver && participantStatus === 'arrived' && onCompleteJourney && (
          <View style={styles.completeCard}>
            <TouchableOpacity
              style={styles.completeBtn}
              onPress={() =>
                Alert.alert(
                  'Complete Journey',
                  'End the journey for all passengers?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Complete', style: 'destructive', onPress: onCompleteJourney },
                  ]
                )
              }
            >
              <CheckCircle2 size={16} color="#000" />
              <Text style={styles.completeBtnText}>Complete Journey</Text>
            </TouchableOpacity>
            <Text style={styles.completeNote}>
              This ends the journey for all passengers.
            </Text>
          </View>
        )}

        {/* ── CHAT TOGGLE ── */}
        <TouchableOpacity style={styles.chatToggle} onPress={toggleChat} activeOpacity={0.8}>
          <View style={styles.chatToggleLeft}>
            <MessageCircle size={16} color={BRAND} />
            <Text style={styles.chatToggleText}>Journey Chat</Text>
            {onlineCount > 0 && (
              <View style={styles.onlineDot}>
                <Circle size={6} color={GREEN} fill={GREEN} />
                <Text style={styles.onlineLabel}>{onlineCount}</Text>
              </View>
            )}
            {chatMessages.length > 0 && (
              <View style={styles.msgBadge}>
                <Text style={styles.msgBadgeText}>{chatMessages.length}</Text>
              </View>
            )}
          </View>
          {chatOpen ? (
            <ChevronUp size={18} color={TEXT_MID} />
          ) : (
            <ChevronDown size={18} color={TEXT_MID} />
          )}
        </TouchableOpacity>

        <Animated.View style={[styles.chatPanel, { maxHeight: chatHeight, overflow: 'hidden' }]}>
          <View style={{ height: 360 }}>
            <JourneyChat
              messages={chatMessages}
              newMessage={newMessage}
              setNewMessage={setNewMessage}
              onSendMessage={onSendMessage}
              currentUserId={currentUserId}
              onlineCount={onlineCount}
            />
          </View>
        </Animated.View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 24,
    gap: 12,
  },

  /* route card */
  routeCard: {
    backgroundColor: CARD_BG,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: BORDER,
  },
  routeCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  transportBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: `${BRAND}18`,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  transportBadgeText: {
    color: BRAND,
    fontSize: 12,
    fontWeight: '600',
  },
  seatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  seatChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  routeName: {
    fontSize: 20,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: -0.4,
    marginBottom: 3,
  },
  routeSub: {
    fontSize: 13,
    color: TEXT_MID,
    marginBottom: 14,
  },
  capacityBarBg: {
    height: 4,
    backgroundColor: '#2a2a2a',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 5,
  },
  capacityBarFill: {
    height: 4,
    borderRadius: 4,
  },
  capacityLabel: {
    fontSize: 11,
    color: TEXT_DIM,
  },

  /* action buttons */
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND,
    borderRadius: 12,
    paddingVertical: 12,
  },
  primaryBtnText: {
    color: '#000',
    fontWeight: '800',
    fontSize: 13,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: BRAND,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    color: BRAND,
    fontWeight: '700',
    fontSize: 13,
  },
  iconBtn: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* stat pills */
  statRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: CARD_BG,
    borderRadius: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: BORDER,
  },
  statPillText: {
    fontSize: 11,
    color: TEXT_MID,
    fontWeight: '600',
  },

  /* section card around timeline */
  sectionCard: {
    backgroundColor: CARD_BG,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    paddingVertical: 4,
  },

  /* points banner */
  pointsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1a1400',
    borderWidth: 1,
    borderColor: '#3a2e00',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  pointsBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  pointsBannerTitle: {
    color: '#facc15',
    fontWeight: '800',
    fontSize: 14,
    marginBottom: 1,
  },
  pointsBannerSub: {
    color: '#a89a40',
    fontSize: 11,
  },

  /* feedback cards */
  feedbackCard: {
    backgroundColor: CARD_BG,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 8,
  },
  feedbackCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  feedbackCardTitle: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  feedbackCardSub: {
    color: TEXT_MID,
    fontSize: 11,
    lineHeight: 16,
  },
  feedbackBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  feedbackBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: BRAND,
    borderRadius: 10,
    paddingVertical: 10,
  },
  feedbackBtnActive: {
    backgroundColor: BRAND,
    borderColor: BRAND,
  },
  feedbackBtnText: {
    color: BRAND,
    fontWeight: '700',
    fontSize: 12,
  },
  feedbackBtnTextActive: {
    color: '#000',
  },
  feedbackBtnDanger: {
    borderColor: RED,
  },
  feedbackBtnDangerActive: {
    backgroundColor: RED,
    borderColor: RED,
  },
  feedbackBtnTextDanger: {
    color: RED,
    fontWeight: '700',
    fontSize: 12,
  },
  feedbackDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  feedbackDoneText: {
    color: GREEN,
    fontWeight: '600',
    fontSize: 13,
  },

  /* no driver */
  noDriverBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2d0000',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#5a1010',
  },
  noDriverText: {
    color: '#fca5a5',
    fontSize: 12,
    fontWeight: '600',
  },

  /* complete journey */
  completeCard: {
    backgroundColor: CARD_BG,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 10,
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: BRAND,
    borderRadius: 12,
    paddingVertical: 14,
  },
  completeBtnText: {
    color: '#000',
    fontWeight: '800',
    fontSize: 14,
  },
  completeNote: {
    color: TEXT_MID,
    fontSize: 11,
    textAlign: 'center',
    fontStyle: 'italic',
  },

  /* chat toggle */
  chatToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: CARD_BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  chatToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatToggleText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  onlineDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginLeft: 4,
  },
  onlineLabel: {
    color: GREEN,
    fontSize: 11,
    fontWeight: '600',
  },
  msgBadge: {
    backgroundColor: BRAND,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  msgBadgeText: {
    color: '#000',
    fontSize: 10,
    fontWeight: '800',
  },
  chatPanel: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: BORDER,
  },
});
