import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Modal,
  ScrollView,
} from 'react-native';
import { supabase } from '@/lib/supabase';
import { useWaiting } from '@/context/WaitingContext';
import { Square, Hand, X, AlertTriangle, Trash2, Bug } from "lucide-react-native";
import WaitingDrawer from '@/components/WaitingDrawer';
import { useJourneyContext } from '@/context/JourneyContext';
import { getCurrentLocation, isWithinRadius } from '@/utils/location';
import SimpleDebugPanel from '@/components/debug/SimpleDebugPanel';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


interface StopBlockProps {
  stopId: string;
  stopName: string;
  stopLocation: {
    latitude: number;
    longitude: number;
  };
  colors: {
    text: string;
    background: string;
    primary: string;
  };
  radius?: number;
  variant?: 'default' | 'compact';
  // Debug props (optional)
  debugMode?: boolean;
  onDebugWaitingDrawerRequest?: () => void;
}

const StopBlock = ({ 
  stopId, 
  stopName, 
  stopLocation, 
  colors, 
  radius = 0.5,
  variant = 'default',
  debugMode = false,
  onDebugWaitingDrawerRequest 
}: StopBlockProps) => {
  const {
    waitingStatus,
    setWaitingStatus,
    autoDeleteCountdown,
    setAutoDeleteCountdown,
  } = useWaiting();

  const [isClose, setIsClose] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [hasActiveJourney, setHasActiveJourney] = useState(false);
  const [isCheckingJourney, setIsCheckingJourney] = useState(true);
  const [locationLoading, setLocationLoading] = useState(true);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [journeyToCancel, setJourneyToCancel] = useState<any>(null);
  const [cancelling, setCancelling] = useState(false);
  const [isMarkingPickedUp, setIsMarkingPickedUp] = useState(false);
  
  // Debug state
  const [debugPanelVisible, setDebugPanelVisible] = useState(false);
  const [debugWaitingDrawerVisible, setDebugWaitingDrawerVisible] = useState(false);
  const [debugWelcomeVisible, setDebugWelcomeVisible] = useState(false);
  
  const { activeJourney, loading: journeyLoading, refreshActiveJourney } = useJourneyContext();
  const waitingStatusRef = useRef(waitingStatus);
  waitingStatusRef.current = waitingStatus;
  
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const checkIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoDeleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    
    animation.start();
    
    return () => {
      animation.stop();
    };
  }, [shimmerAnim]);

  const shimmerTranslate = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-100, 100],
  });

  const shimmerOpacity = shimmerAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.3, 0.7, 0.3],
  });

  // Get user location only once
  useEffect(() => {
    let mounted = true;
    
    const checkLocation = async () => {
      if (!mounted) return;
      
      setLocationLoading(true);
      try {
        const location = await getCurrentLocation();
        if (mounted && location) {
          const close = isWithinRadius(
            location.latitude,
            location.longitude,
            stopLocation.latitude,
            stopLocation.longitude,
            radius
          );
          setIsClose(close);
        }
      } catch (error) {
        console.error('Error checking location:', error);
      } finally {
        if (mounted) {
          setLocationLoading(false);
        }
      }
    };

    checkLocation();
    
    // Check location periodically instead of watching
    const locationInterval = setInterval(checkLocation, 120000);
    
    return () => {
      mounted = false;
      clearInterval(locationInterval);
    };
  }, [stopLocation, radius]);

  useEffect(() => {
    if (!journeyLoading) {
      const hasJourney = !!activeJourney;
      setHasActiveJourney(hasJourney);
      setIsCheckingJourney(false);
      if (hasJourney) {
        setJourneyToCancel(activeJourney);
      }
    }
  }, [journeyLoading, activeJourney]);

  const checkActiveJourneyParticipation = useCallback(async () => {
    try {
      setIsCheckingJourney(true);
      const session = await supabase.auth.getSession();
      const userId = session.data.session?.user.id;
      
      if (!userId) {
        setHasActiveJourney(false);
        setIsCheckingJourney(false);
        return;
      }

      if (!activeJourney) {
        const { data, error } = await supabase
          .from('journey_participants')
          .select(`
            id,
            journeys!inner(
              id,
              status,
              last_ping_time,
              routes!inner(
                name,
                start_point,
                end_point
              )
            )
          `)
          .eq('user_id', userId)
          .eq('is_active', true)
          .eq('journeys.status', 'in_progress')
          .gte('journeys.last_ping_time', new Date(Date.now() - 30 * 60 * 1000).toISOString())
          .maybeSingle();

        if (error) {
          console.error('Error checking active journey participation:', error);
        } else if (data) {
          setHasActiveJourney(true);
          setJourneyToCancel(data.journeys);
        }
      }
    } catch (error) {
      console.error('Error checking journey participation:', error);
    } finally {
      setIsCheckingJourney(false);
    }
  }, [activeJourney]);

  useEffect(() => {
    checkActiveJourneyParticipation();
    
    checkIntervalRef.current = setInterval(() => {
      checkActiveJourneyParticipation();
    }, 120000);
    
    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
    };
  }, [checkActiveJourneyParticipation]);

  useEffect(() => {
    return () => {
      // Clean up all intervals and timers
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
      if (autoDeleteTimerRef.current) {
        clearTimeout(autoDeleteTimerRef.current);
        autoDeleteTimerRef.current = null;
      }
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
    };
  }, []);

  const handleMarkAsWaiting = useCallback(() => {
    if (hasActiveJourney) {
      Alert.alert(
        "Active Journey",
        "You are currently participating in an active journey. Complete or cancel your current journey before starting a new one.",
        [
          { text: "OK", style: "cancel" },
          { 
            text: "Cancel Journey", 
            style: "destructive",
            onPress: () => setShowCancelModal(true)
          }
        ]
      );
      return;
    }
    setShowDrawer(true);
  }, [hasActiveJourney]);

  const handleCancelJourney = useCallback(async () => {
    if (!journeyToCancel) return;
    
    setCancelling(true);
    try {
      const session = await supabase.auth.getSession();
      const userId = session.data.session?.user.id;
      
      if (!userId) {
        Alert.alert('Error', 'User not found');
        return;
      }

      const { error: waitingError } = await supabase
        .from('stop_waiting')
        .delete()
        .eq('user_id', userId)
        .eq('journey_id', journeyToCancel.id);

      if (waitingError) throw waitingError;

      const { error: participantError } = await supabase
        .from('journey_participants')
        .update({
          is_active: false,
          left_at: new Date().toISOString(),
          status: 'arrived',
        })
        .eq('user_id', userId)
        .eq('journey_id', journeyToCancel.id)
        .eq('is_active', true);

      if (participantError) throw participantError;

      const { data: remainingParticipants, error: checkError } = await supabase
        .from('journey_participants')
        .select('id')
        .eq('journey_id', journeyToCancel.id)
        .eq('is_active', true);

      if (checkError) throw checkError;

      if (!remainingParticipants || remainingParticipants.length === 0) {
        const { error: updateError } = await supabase
          .from('journeys')
          .update({
            status: 'cancelled',
            last_ping_time: new Date().toISOString(),
          })
          .eq('id', journeyToCancel.id);

        if (updateError) throw updateError;
      }

      const { data: driverData } = await supabase
        .from('drivers')
        .select('id')
        .eq('user_id', userId)
        .eq('is_verified', true)
        .eq('is_active', true)
        .maybeSingle();

      if (driverData) {
        const { error: driverJourneyError } = await supabase
          .from('driver_journeys')
          .update({
            status: 'cancelled',
            completed_at: new Date().toISOString()
          })
          .eq('driver_id', driverData.id)
          .eq('journey_id', journeyToCancel.id)
          .eq('status', 'active');

        if (driverJourneyError) throw driverJourneyError;
      }

      if (refreshActiveJourney) {
        await refreshActiveJourney();
      }

      setHasActiveJourney(false);
      setJourneyToCancel(null);
      setShowCancelModal(false);
      if (waitingStatus?.journeyId === journeyToCancel.id) {
        if (autoDeleteTimerRef.current) clearTimeout(autoDeleteTimerRef.current);
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        autoDeleteTimerRef.current = null;
        countdownIntervalRef.current = null;
        setWaitingStatus(null);
        setAutoDeleteCountdown(30 * 60);
      }
      

      setTimeout(() => {
        checkActiveJourneyParticipation();
      }, 500);

    } catch (error) {
      console.error('Error cancelling journey:', error);
      Alert.alert('Error', 'Failed to cancel journey. Please try again.');
    } finally {
      setCancelling(false);
    }
  }, [
    autoDeleteTimerRef,
    checkActiveJourneyParticipation,
    countdownIntervalRef,
    journeyToCancel,
    refreshActiveJourney,
    setAutoDeleteCountdown,
    setWaitingStatus,
    waitingStatus?.journeyId,
  ]);

  const deleteWaitingStatus = useCallback(async () => {
    try {
      if (autoDeleteTimerRef.current) clearTimeout(autoDeleteTimerRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      autoDeleteTimerRef.current = null;
      countdownIntervalRef.current = null;

      const userId = (await supabase.auth.getSession()).data.session?.user.id;
      const currentWaitingStatus = waitingStatusRef.current;
      if (!userId) throw new Error('You need to sign in again before clearing this journey.');
      if (!currentWaitingStatus?.journeyId) {
        throw new Error('The active journey could not be found.');
      }

      const journeyId = currentWaitingStatus.journeyId;
      const { error: participantError } = await supabase
        .from('journey_participants')
        .update({
          is_active: false,
          left_at: new Date().toISOString(),
          status: 'arrived',
        })
        .eq('journey_id', journeyId)
        .eq('user_id', userId)
        .eq('is_active', true);

      if (participantError) throw participantError;

      const { error: waitingError } = await supabase
        .from('stop_waiting')
        .delete()
        .eq('stop_id', currentWaitingStatus.stopId)
        .eq('user_id', userId)
        .eq('journey_id', journeyId);

      if (waitingError) throw waitingError;

      const { data: activeParticipants, error: participantsError } = await supabase
        .from('journey_participants')
        .select('id')
        .eq('journey_id', journeyId)
        .eq('is_active', true);

      if (participantsError) throw participantsError;
      if (!activeParticipants?.length) {
        const { error: journeyError } = await supabase
          .from('journeys')
          .update({
            status: 'cancelled',
            last_ping_time: new Date().toISOString(),
          })
          .eq('id', journeyId);

        if (journeyError) throw journeyError;
      }

      setWaitingStatus(null);
      setAutoDeleteCountdown(30 * 60);
      setHasActiveJourney(false);
      setJourneyToCancel(null);
      await refreshActiveJourney?.();
    } catch (error) {
      console.error('Error expiring waiting journey:', error);
      Alert.alert('Error', 'Could not clear your expired waiting status. Please try again.');
    }
  }, [
    refreshActiveJourney,
    setAutoDeleteCountdown,
    setWaitingStatus,
  ]);

  const startAutoDeleteTimer = useCallback((createdAt: string) => {
    if (autoDeleteTimerRef.current) {
      clearTimeout(autoDeleteTimerRef.current);
      autoDeleteTimerRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    const elapsedSeconds = (Date.now() - new Date(createdAt).getTime()) / 1000;
    const remainingSeconds = 30 * 60 - elapsedSeconds;

    if (remainingSeconds > 0) {
      setAutoDeleteCountdown(Math.floor(remainingSeconds));
      autoDeleteTimerRef.current = setTimeout(deleteWaitingStatus, remainingSeconds * 1000);
      countdownIntervalRef.current = setInterval(() => {
        setAutoDeleteCountdown((previous) => Math.max(0, previous - 1));
      }, 1000);
    } else {
      void deleteWaitingStatus();
    }
  }, [deleteWaitingStatus, setAutoDeleteCountdown]);

  const handleWaitingSet = useCallback((status: {
    journeyId: string;
    stopId: string;
    createdAt: string;
    routeId: string;
    transportType: string;
  }) => {
    setWaitingStatus(status);
    startAutoDeleteTimer(status.createdAt);
    setHasActiveJourney(true);
    if (activeJourney) setJourneyToCancel(activeJourney);
  }, [activeJourney, setWaitingStatus, startAutoDeleteTimer]);

  const handlePickedUp = useCallback(async () => {
    if (!waitingStatus?.journeyId || !waitingStatus.routeId || isMarkingPickedUp) return;

    setIsMarkingPickedUp(true);
    try {
      const userId = (await supabase.auth.getSession()).data.session?.user.id;
      if (!userId) throw new Error('You need to sign in again before boarding.');

      const { data: routeStop, error: routeStopError } = await supabase
        .from('route_stops')
        .select('order_number')
        .eq('route_id', waitingStatus.routeId)
        .eq('stop_id', waitingStatus.stopId)
        .maybeSingle();

      if (routeStopError) throw routeStopError;
      if (!routeStop) throw new Error('Your boarding stop was not found on this route.');

      const { data: participant, error: participantError } = await supabase
        .from('journey_participants')
        .update({ status: 'picked_up' })
        .eq('journey_id', waitingStatus.journeyId)
        .eq('user_id', userId)
        .eq('is_active', true)
        .select('id')
        .maybeSingle();

      if (participantError) throw participantError;
      if (!participant) throw new Error('Your active journey participant could not be found.');

      if (autoDeleteTimerRef.current) clearTimeout(autoDeleteTimerRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      autoDeleteTimerRef.current = null;
      countdownIntervalRef.current = null;

      const { data: updatedJourney, error: journeyError } = await supabase
        .from('journeys')
        .update({
          current_stop_sequence: routeStop.order_number,
          last_ping_time: new Date().toISOString(),
        })
        .eq('id', waitingStatus.journeyId)
        .eq('status', 'in_progress')
        .select('id')
        .maybeSingle();

      if (journeyError) throw journeyError;
      if (!updatedJourney) throw new Error('This journey is no longer in progress.');

      const { error: waitingError } = await supabase
        .from('stop_waiting')
        .delete()
        .eq('stop_id', waitingStatus.stopId)
        .eq('user_id', userId)
        .eq('journey_id', waitingStatus.journeyId);

      if (waitingError) throw waitingError;

      setWaitingStatus(null);
      setAutoDeleteCountdown(30 * 60);
      await refreshActiveJourney?.();
    } catch (error) {
      console.error('Error marking journey participant as picked up:', error);
      Alert.alert(
        'Could not update journey',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setIsMarkingPickedUp(false);
    }
  }, [
    autoDeleteTimerRef,
    countdownIntervalRef,
    isMarkingPickedUp,
    refreshActiveJourney,
    setAutoDeleteCountdown,
    setWaitingStatus,
    waitingStatus,
  ]);

  const formatCountdown = useCallback((seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds < 10 ? '0' : ''}${remainingSeconds}`;
  }, []);

  // Debug functions
  const handleShowDebugPanel = useCallback(() => {
    if (debugMode && onDebugWaitingDrawerRequest) {
      onDebugWaitingDrawerRequest();
    } else {
      setDebugPanelVisible(true);
    }
  }, [debugMode, onDebugWaitingDrawerRequest]);

  const handleShowWaitingDrawer = useCallback(() => {
    if (debugMode) {
      setDebugWaitingDrawerVisible(true);
    } else {
      setShowDrawer(true);
    }
  }, [debugMode]);

  const handleCloseWaitingDrawer = useCallback(() => {
    if (debugMode) {
      setDebugWaitingDrawerVisible(false);
    } else {
      setShowDrawer(false);
    }
  }, [debugMode]);

  const renderCancelModal = useCallback(() => (
    <Modal
      visible={showCancelModal}
      transparent
      animationType="fade"
      onRequestClose={() => !cancelling && setShowCancelModal(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View style={styles.warningIcon}>
              <AlertTriangle size={32} color="#f50b0bff" />
            </View>
            <Text style={styles.modalTitle}>Cancel Journey</Text>
            <TouchableOpacity 
              style={styles.closeButton}
              onPress={() => !cancelling && setShowCancelModal(false)}
              disabled={cancelling}
            >
              <X size={24} color="#666666" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            <Text style={styles.modalWarning}>
              Are you sure you want to cancel your active journey?
            </Text>
            
            {journeyToCancel && (
              <View style={styles.journeyDetails}>
                <Text style={styles.detailTitle}>Journey Details:</Text>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>Route:</Text>
                  <Text style={styles.detailValue}>
                    {journeyToCancel.routes?.name || 'Unknown Route'}
                  </Text>
                </View>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>From:</Text>
                  <Text style={styles.detailValue}>
                    {journeyToCancel.routes?.start_point || 'Unknown'}
                  </Text>
                </View>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>To:</Text>
                  <Text style={styles.detailValue}>
                    {journeyToCancel.routes?.end_point || 'Unknown'}
                  </Text>
                </View>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>Status:</Text>
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusText}>Active</Text>
                  </View>
                </View>
              </View>
            )}

            <View style={styles.warningBox}>
              <AlertTriangle size={20} color="#f59e0b" />
              <Text style={styles.warningText}>
                This action will remove you from the active journey. Any progress will be lost.
              </Text>
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity 
              style={[styles.cancelButton, cancelling && styles.buttonDisabled]}
              onPress={() => !cancelling && setShowCancelModal(false)}
              disabled={cancelling}
            >
              <Text style={styles.cancelButtonText}>Keep Journey</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.confirmButton, cancelling && styles.buttonDisabled]}
              onPress={handleCancelJourney}
              disabled={cancelling}
            >
              {cancelling ? (
                <Text style={styles.confirmButtonText}>Cancelling...</Text>
              ) : (
                <>
                  <Trash2 size={20} color="#ffffff" />
                  <Text style={styles.confirmButtonText}>Cancel Journey</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  ), [showCancelModal, cancelling, journeyToCancel, handleCancelJourney]);

  if (locationLoading || isCheckingJourney) {
    return (
      <View style={styles.container}>
        <View style={[styles.skeletonContainer, { opacity: 0.8 }]}>
          <View style={[
            variant === 'compact' ? styles.compactButton : styles.skeletonButton, 
            { backgroundColor: variant === 'compact' ? '#10b981' : colors.primary }
          ]}>
            {variant === 'compact' ? (
              <View style={styles.compactSkeletonContent}>
                <View style={[styles.compactSkeletonIcon, { backgroundColor: '#ffffff', opacity: 0.3 }]} />
                <View style={[styles.compactSkeletonText, { backgroundColor: '#ffffff', opacity: 0.3 }]} />
              </View>
            ) : (
              <View style={styles.skeletonContent}>
                <View style={[styles.skeletonIcon, { backgroundColor: colors.text }]} />
                <View style={[styles.skeletonText, { backgroundColor: colors.text, width: 100 }]} />
              </View>
            )}
            <Animated.View
              style={[
                styles.shimmer,
                {
                  backgroundColor: variant === 'compact' ? '#ffffff' : colors.text,
                  opacity: shimmerOpacity,
                  transform: [{ translateX: shimmerTranslate }, { skewX: '-20deg' }],
                },
              ]}
            />
          </View>
          {variant !== 'compact' && (
            <View style={styles.skeletonHint}>
              <View style={[styles.skeletonHintLine, { backgroundColor: colors.text, width: '60%' }]} />
            </View>
          )}
        </View>
      </View>
    );
  }

  if (!isClose && !debugMode) {
    return null;
  }

  const isWaiting = waitingStatus?.stopId === stopId;
  const shouldShowDrawer = showDrawer || (debugMode && debugWaitingDrawerVisible);

  return (
    <View style={styles.container}>
      {debugMode && (
        <TouchableOpacity
          style={styles.debugButton}
          onPress={handleShowDebugPanel}
        >
          <Bug size={16} color="#ffffff" />
          <Text style={styles.debugButtonText}>Debug</Text>
        </TouchableOpacity>
      )}

      {isWaiting && (
        <Text style={[styles.countdownText, { color: colors.text }]}>
          Stop will be removed in {formatCountdown(autoDeleteCountdown)}
        </Text>
      )}
      
      {isWaiting ? (
        <TouchableOpacity
          style={[
            variant === 'compact' ? styles.compactButton : styles.button, 
            { backgroundColor: '#ef4444' },
            variant === 'compact' && styles.compactButtonWithShadow
          ]}
          onPress={handlePickedUp}
          disabled={isMarkingPickedUp}
        >
          <Square size={variant === 'compact' ? 24 : 20} color="white" />
          <Text style={variant === 'compact' ? styles.compactButtonText : styles.buttonText}>
            {isMarkingPickedUp ? 'Updating...' : variant === 'compact' ? 'On board' : "I'm on board"}
          </Text>
        </TouchableOpacity>
      ) : (
        <>
          {hasActiveJourney ? (
            <TouchableOpacity
              style={[
                variant === 'compact' ? styles.compactButton : styles.button, 
                { backgroundColor: '#f51b0bff' },
                variant === 'compact' && styles.compactButtonWithShadow
              ]}
              onPress={() => setShowCancelModal(true)}
            >
              <Trash2 size={variant === 'compact' ? 24 : 20} color="white" />
              <Text style={variant === 'compact' ? styles.compactButtonText : styles.buttonText}>
                {variant === 'compact' ? 'Cancel' : 'Cancel Journey'}
              </Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                style={[
                  variant === 'compact' ? styles.compactButton : styles.button, 
                  { backgroundColor: '#10b981' },
                  variant === 'compact' && styles.compactButtonWithShadow
                ]}
                onPress={handleShowWaitingDrawer}
              >
                <Hand size={variant === 'compact' ? 28 : 20} color="white" />
                <Text style={variant === 'compact' ? styles.compactButtonText : styles.buttonText}>Waiting</Text>
              </TouchableOpacity>
              
              <WaitingDrawer
                visible={shouldShowDrawer}
                onClose={handleCloseWaitingDrawer}
                stopId={stopId}
                stopName={stopName}
                onWaitingSet={(status) => {
                  handleWaitingSet(status);
                  handleCloseWaitingDrawer();
                }}
              />
            </>
          )}
        </>
      )}

      {/* Debug Panel */}
      <SimpleDebugPanel
        visible={debugPanelVisible}
        onClose={() => setDebugPanelVisible(false)}
        onShowWaitingDrawer={() => {
          setDebugPanelVisible(false);
          setTimeout(() => {
            setDebugWaitingDrawerVisible(true);
          }, 300);
        }}
      />

      {renderCancelModal()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
    position: 'relative',
  },
  skeletonContainer: {
    gap: 8,
  },
  skeletonButton: {
    borderRadius: 8,
    padding: 12,
    minHeight: 50,
    position: 'relative',
    overflow: 'hidden',
  },
  skeletonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  skeletonIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    opacity: 0.7,
  },
  skeletonText: {
    height: 16,
    borderRadius: 4,
    opacity: 0.7,
  },
  skeletonHint: {
    alignItems: 'center',
  },
  skeletonHintLine: {
    height: 12,
    borderRadius: 4,
    opacity: 0.5,
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  countdownText: {
    fontSize: 14,
    marginBottom: 10,
    textAlign: 'center',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 8,
    gap: 8,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  compactButton: {
    width: 70,
    height: 80,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  compactButtonWithShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 10,
  },
  compactButtonText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  compactSkeletonContent: {
    alignItems: 'center',
    gap: 6,
  },
  compactSkeletonIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  compactSkeletonText: {
    width: 40,
    height: 10,
    borderRadius: 4,
  },
  // Debug button styles
  debugButton: {
    position: 'absolute',
    top: -25,
    right: 0,
    backgroundColor: '#1ea2b1',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
    zIndex: 10,
  },
  debugButtonText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    borderRadius: 20,
    width: '100%',
    maxWidth: 400,
    maxHeight: '80%',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#333333',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333333',
  },
  warningIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#f59e0b20',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  modalTitle: {
    flex: 1,
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#333333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: {
    padding: 24,
    paddingTop: 16,
  },
  modalWarning: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 24,
    textAlign: 'center',
    lineHeight: 26,
  },
  journeyDetails: {
    backgroundColor: '#222222',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#333333',
  },
  detailTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 12,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailLabel: {
    fontSize: 14,
    color: '#666666',
    width: 60,
    marginRight: 8,
  },
  detailValue: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '500',
    flex: 1,
  },
  statusBadge: {
    backgroundColor: '#f59e0b30',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  statusText: {
    color: '#f59e0b',
    fontSize: 12,
    fontWeight: '600',
  },
  warningBox: {
    flexDirection: 'row',
    backgroundColor: '#f59e0b10',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#f59e0b30',
    gap: 12,
    alignItems: 'flex-start',
  },
  warningText: {
    flex: 1,
    fontSize: 14,
    color: '#f59e0b',
    lineHeight: 20,
  },
  modalFooter: {
    flexDirection: 'row',
    padding: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#333333',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#333333',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  confirmButton: {
    flex: 1,
    backgroundColor: '#ef4444',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  confirmButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});

export default React.memo(StopBlock);