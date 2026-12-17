import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from './useAuth';
import { calculateDistance } from '@/utils/distance';

export interface Journey {
  id: string;
  route_id: string;
  current_stop_sequence: number;
  status: 'in_progress' | 'completed' | 'cancelled';
  last_ping_time: string;
  started_at: string | null;
  created_at: string;
  has_driver?: boolean | null;
  routes: {
    name: string;
    transport_type: string;
    start_point: string;
    end_point: string;
  };
  stops: Array<{
    id: string;
    name: string;
    order_number: number;
    latitude?: number;
    longitude?: number;
  }>;
  driver_journeys?: {
    driver_id: string;
    status: string;
    drivers: {
      user_id: string;
      profiles: {
        first_name: string;
        last_name: string;
      };
    };
  }[];
}

export function useJourney() {
  const [activeJourney, setActiveJourney] = useState<Journey | null>(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const isLoadingJourneyRef = useRef(false);
  const isCompletingJourneyRef = useRef(false);

  // Helper function to properly complete a journey
  const completeJourneyProperly = async (journeyId: string, routeId?: string) => {
    try {
      // If routeId is not provided, fetch it
      let targetRouteId = routeId;
      if (!targetRouteId) {
        const { data: journeyData, error: fetchError } = await supabase
          .from('journeys')
          .select('route_id, current_stop_sequence')
          .eq('id', journeyId)
          .single();

        if (fetchError) {
          console.error('Error fetching journey:', fetchError);
          return false;
        }
        targetRouteId = journeyData.route_id;
      }

      // Get total number of stops for this route
      const { data: routeStops, error: stopsError } = await supabase
        .from('route_stops')
        .select('order_number')
        .eq('route_id', targetRouteId);

      if (stopsError) {
        console.error('Error fetching route stops:', stopsError);
        return false;
      }

      const finalStopSequence = Math.max(
        1,
        ...(routeStops || []).map((stop) => stop.order_number)
      );

      const { error: updateError } = await supabase
        .from('journeys')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          current_stop_sequence: finalStopSequence
        })
        .eq('id', journeyId);

      if (updateError) {
        console.error('Error completing journey:', updateError);
        return false;
      }

      console.log(`✅ Journey ${journeyId} completed at stop ${finalStopSequence}`);
      return true;
    } catch (error) {
      console.error('Error in completeJourneyProperly:', error);
      return false;
    }
  };

  const checkAndUpdateJourneyCompletion = async (journeyId: string) => {
    try {
      const { data: activeParticipants, error: participantsError } = await supabase
        .from('journey_participants')
        .select('id, status, is_active')
        .eq('journey_id', journeyId)
        .eq('is_active', true)
        .neq('status', 'arrived');

      if (participantsError) {
        console.error('Error checking active participants:', participantsError);
        return;
      }

      // If no active participants, mark journey as completed
      if (!activeParticipants || activeParticipants.length === 0) {
        await completeJourneyProperly(journeyId);
      }
    } catch (error) {
      console.error('Error in checkAndUpdateJourneyCompletion:', error);
    }
  };

  // Function to save completed journey to history
  const saveJourneyToHistory = async (
    userId: string,
    journey: Journey,
    rideDuration: number
  ) => {
    console.log('📝 Starting saveJourneyToHistory', { userId, journeyId: journey?.id, rideDuration });
    
    try {
      // First, check if we have journey data with routes
      if (!journey || !journey.id) {
        console.error('❌ Invalid journey object:', journey);
        return false;
      }

      // Use the journey data we already have from activeJourney
      // journey already contains routes info from your useJourney hook
      const routeName = journey.routes?.name || 'Unknown Route';
      const transportType = journey.routes?.transport_type || 'Unknown';
      const startPoint = journey.routes?.start_point;
      const endPoint = journey.routes?.end_point;

      const { data: existingTrip, error: existingTripError } = await supabase
        .from('completed_journeys')
        .select('id')
        .eq('user_id', userId)
        .eq('journey_id', journey.id)
        .maybeSingle();

      if (existingTripError) throw existingTripError;

      const { data: participants, error: participantsError } = await supabase
        .from('journey_participants')
        .select('user_id, joined_at')
        .eq('journey_id', journey.id)
        .eq('is_active', true);

      if (participantsError) throw participantsError;

      const participant = participants?.find((item) => item.user_id === userId);
      const startedAt =
        participant?.joined_at || journey.started_at || journey.created_at;
      const isDriver = journey.driver_journeys?.some(
        (driverJourney) => driverJourney.drivers?.user_id === userId
      ) || false;
      const passengerCount = Math.max(1, participants?.length || 0);

      if (existingTrip) {
        const { error: relinkError } = await supabase
          .from('journey_track_points')
          .update({ completed_journey_id: existingTrip.id })
          .eq('journey_id', journey.id)
          .eq('user_id', userId)
          .is('completed_journey_id', null);

        if (relinkError) throw relinkError;
        return true;
      }

      if (!participant) {
        throw new Error('Active journey participant was not found.');
      }

      // Calculate metrics
      const pointsEarned = isDriver ? 10 : 5; // Drivers get more points
      const co2Saved = rideDuration > 0 ? (rideDuration / 60) * 2.5 : 0; // 2.5kg CO2 per hour saved

      const { data: trackPoints, error: trackError } = await supabase
        .from('journey_track_points')
        .select('latitude, longitude, recorded_at')
        .eq('journey_id', journey.id)
        .eq('user_id', userId)
        .order('recorded_at', { ascending: true });

      if (trackError) throw trackError;

      const validTrackPoints = (trackPoints || []).filter((point) =>
        Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
      );
      const trackedDistanceKm = validTrackPoints.slice(1).reduce((distance, point, index) => {
        const previous = validTrackPoints[index];
        return distance + calculateDistance(
          previous.latitude,
          previous.longitude,
          point.latitude,
          point.longitude
        );
      }, 0);

      console.log('📊 Saving with data:', {
        pointsEarned,
        co2Saved,
        passengerCount,
        isDriver,
        trackPointCount: validTrackPoints.length,
        trackedDistanceKm,
      });

      // Save to completed_journeys
      const { data: completedTrip, error: saveError } = await supabase
        .from('completed_journeys')
        .insert({
          user_id: userId,
          journey_id: journey.id,
          route_name: routeName,
          transport_type: transportType,
          start_point: startPoint,
          end_point: endPoint,
          started_at: startedAt,
          completed_at: new Date().toISOString(),
          duration_seconds: rideDuration,
          points_earned: pointsEarned,
          co2_saved_kg: parseFloat(co2Saved.toFixed(2)),
          passenger_count: passengerCount,
          was_driving: isDriver,
          distance_km: validTrackPoints.length > 1 ? Number(trackedDistanceKm.toFixed(2)) : null,
          track_point_count: validTrackPoints.length,
          tracking_started_at: validTrackPoints[0]?.recorded_at || null,
          tracking_ended_at: validTrackPoints[validTrackPoints.length - 1]?.recorded_at || null,
        })
        .select('id')
        .single();

      if (saveError) {
        console.error('❌ Error saving journey to history:', saveError);
        console.error('Full error details:', JSON.stringify(saveError, null, 2));
        return false;
      }

      if (validTrackPoints.length > 0) {
        const { error: linkError } = await supabase
          .from('journey_track_points')
          .update({ completed_journey_id: completedTrip.id })
          .eq('journey_id', journey.id)
          .eq('user_id', userId)
          .is('completed_journey_id', null);

        if (linkError) {
          console.error('❌ Error linking route points to completed trip:', linkError);
          return false;
        }
      }

      console.log('✅ Journey saved to completed_journeys table');

      // Update user's total trips count in profiles
      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('total_trips')
          .eq('id', userId)
          .single();

        if (profile) {
          await supabase
            .from('profiles')
            .update({ 
              total_trips: (profile.total_trips || 0) + 1 
            })
            .eq('id', userId);
          console.log('✅ Updated user total_trips');
        }
      } catch (profileError) {
        console.warn('⚠️ Could not update user total_trips:', profileError);
        // Don't fail the whole operation if this fails
      }

      return true;
    } catch (error) {
      console.error('❌ Unexpected error in saveJourneyToHistory:', error);
      return false;
    }
  };

  useEffect(() => {
    if (user) {
      void (async () => {
        await cleanupStaleJourneyParticipants();
        await loadActiveJourney();
      })();
      
      const subscription = supabase
        .channel('user_journey')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'stop_waiting',
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            loadActiveJourney();
          }
        )
        .subscribe();

      return () => {
        subscription.unsubscribe();
      };
    }
  }, [user?.id]);

  // Driver assignment function using driver_journeys table
  const checkAndAssignJourneyDriver = async (journeyId: string) => {
    try {
      const { data: existingDriverJourney, error: existingError } = await supabase
        .from('driver_journeys')
        .select(`
          driver_id,
          status,
          drivers (
            user_id,
            profiles (
              first_name,
              last_name
            )
          )
        `)
        .eq('journey_id', journeyId)
        .eq('status', 'active')
        .maybeSingle();

      if (existingError) {
        console.error('Error checking existing driver journey:', existingError);
        return;
      }

      if (existingDriverJourney) {
        await updateJourneyWithDriver(journeyId);
        return;
      }

      const { data: participants, error } = await supabase
        .from('journey_participants')
        .select(`
          user_id,
          profiles (
            first_name,
            last_name
          )
        `)
        .eq('journey_id', journeyId)
        .eq('is_active', true);

      if (error) {
        console.error('Error checking journey participants:', error);
        return;
      }

      if (!participants || participants.length === 0) {
        return;
      }

      const participantUserIds = participants.map(p => p.user_id);

      const { data: drivers, error: driversError } = await supabase
        .from('drivers')
        .select(`
          id,
          user_id,
          profiles (
            first_name,
            last_name
          )
        `)
        .in('user_id', participantUserIds)
        .eq('is_verified', true)
        .eq('is_active', true)
        .limit(1);

      if (driversError) {
        console.error('Error checking drivers:', driversError);
        return;
      }

      if (drivers && drivers.length > 0) {
        const driver = drivers[0];
        await createDriverJourney(journeyId, driver);
      }
    } catch (error) {
      console.error('Error in checkAndAssignJourneyDriver:', error);
    }
  };

  const createDriverJourney = async (journeyId: string, driverParticipant: any) => {
    try {
      const { data: journey, error: journeyError } = await supabase
        .from('journeys')
        .select('route_id, current_stop_sequence')
        .eq('id', journeyId)
        .single();

      if (journeyError) {
        console.error('Error getting journey details:', journeyError);
        return;
      }

      const { data: firstStop, error: stopError } = await supabase
        .from('route_stops')
        .select('stop_id')
        .eq('route_id', journey.route_id)
        .eq('order_number', journey.current_stop_sequence)
        .maybeSingle();

      if (stopError) {
        console.error('Error getting current route stop:', stopError);
        return;
      }
      if (!firstStop) {
        console.error('The current journey stop was not found on the route.');
        return;
      }

      const { error: createError } = await supabase
        .from('driver_journeys')
        .insert({
          driver_id: driverParticipant.drivers.id,
          journey_id: journeyId,
          route_id: journey.route_id,
          current_stop_id: firstStop.stop_id,
          status: 'active'
        });

      if (createError) {
        console.error('Error creating driver journey:', createError);
        return;
      }

      await updateJourneyWithDriver(journeyId);
      await notifyPassengersDriverJoined(journeyId, driverParticipant.profiles);

      console.log('Driver journey created for:', driverParticipant.user_id);
    } catch (error) {
      console.error('Error in createDriverJourney:', error);
    }
  };

  const updateJourneyWithDriver = async (journeyId: string) => {
    try {
      const { error: updateError } = await supabase
        .from('journeys')
        .update({
          has_driver: true
        })
        .eq('id', journeyId);

      if (updateError) {
        console.error('Error updating journey with driver:', updateError);
      }
    } catch (error) {
      console.error('Error in updateJourneyWithDriver:', error);
    }
  };

  const notifyPassengersDriverJoined = async (journeyId: string, driverProfile: any) => {
    try {
      const { data: passengers, error } = await supabase
        .from('journey_participants')
        .select('user_id')
        .eq('journey_id', journeyId)
        .eq('is_active', true)
        .neq('user_id', user?.id);

      if (error || !passengers) return;

      const driverName = `${driverProfile.first_name} ${driverProfile.last_name}`;
      const notifications = passengers.map(passenger => ({
        user_id: passenger.user_id,
        type: 'driver_joined',
        title: 'Driver Joined! 🎉',
        message: `${driverName} has joined as your driver`,
        data: { 
          journey_id: journeyId,
          driver_name: driverName
        }
      }));

      await supabase
        .from('notifications')
        .insert(notifications);

    } catch (error) {
      console.error('Error notifying passengers:', error);
    }
  };

  const cleanupStaleJourneyParticipants = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Clean up journeys older than 1 day
      const cutoffDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      
      // Using a different approach - get all active participants first
      const { data: activeParticipants, error: fetchError } = await supabase
        .from('journey_participants')
        .select('id, status, journey:journeys(id, status, last_ping_time)')
        .eq('user_id', user.id)
        .eq('is_active', true);

      if (fetchError) {
        console.error('Error fetching active participants:', fetchError);
        return;
      }

      if (!activeParticipants) return;

      const staleParticipants: { id: string; journeyId: string }[] = [];
      for (const participant of activeParticipants) {
        const journey = Array.isArray(participant.journey)
          ? participant.journey[0]
          : participant.journey;
        if (!journey) continue;

        let isStale =
          journey.status !== 'in_progress' || 
          (journey.last_ping_time && new Date(journey.last_ping_time) < new Date(cutoffDate));

        if (!isStale && participant.status === 'waiting') {
          const { data: waitingEntry, error: waitingError } = await supabase
            .from('stop_waiting')
            .select('id')
            .eq('user_id', user.id)
            .eq('journey_id', journey.id)
            .gt('expires_at', new Date().toISOString())
            .limit(1)
            .maybeSingle();

          if (waitingError) {
            console.error('Error checking journey waiting expiry:', waitingError);
            continue;
          }
          isStale = !waitingEntry;
        }

        if (isStale) {
          staleParticipants.push({ id: participant.id, journeyId: journey.id });
        }
      }

      if (staleParticipants.length > 0) {
        const { error: updateError } = await supabase
          .from('journey_participants')
          .update({ 
            is_active: false,
            left_at: new Date().toISOString(),
            status: 'arrived'
          })
          .in('id', staleParticipants.map((participant) => participant.id));

        if (updateError) {
          console.error('Error cleaning up stale participants:', updateError);
        } else {
          console.log(`Cleaned up ${staleParticipants.length} stale journey participants`);
          for (const participant of staleParticipants) {
            const { error: waitingCleanupError } = await supabase
              .from('stop_waiting')
              .delete()
              .eq('user_id', user.id)
              .eq('journey_id', participant.journeyId);

            if (waitingCleanupError) {
              console.error('Error clearing stale waiting entry:', waitingCleanupError);
            }
          }

          const journeyIds = [...new Set(staleParticipants.map((participant) => participant.journeyId))];
          for (const journeyId of journeyIds) {
            const { data: remainingParticipants, error: remainingError } = await supabase
              .from('journey_participants')
              .select('id')
              .eq('journey_id', journeyId)
              .eq('is_active', true);

            if (remainingError) {
              console.error('Error checking remaining journey participants:', remainingError);
              continue;
            }
            if (remainingParticipants?.length) continue;

            const { error: cancelError } = await supabase
              .from('journeys')
              .update({
                status: 'cancelled',
                last_ping_time: new Date().toISOString(),
              })
              .eq('id', journeyId)
              .eq('status', 'in_progress');

            if (cancelError) {
              console.error('Error cancelling empty stale journey:', cancelError);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error in cleanupStaleJourneyParticipants:', error);
    }
  };

  // Helper function to check stop_waiting
  const checkStopWaiting = async (userId: string) => {
    try {
      console.log('🔍 Checking stop_waiting for user:', userId);
      
      const { data: waitingData, error: waitingError } = await supabase
        .from('stop_waiting')
        .select(`
          *,
          journeys!inner (
            *,
            routes (
              name,
              transport_type,
              start_point,
              end_point
            )
          )
        `)
        .eq('user_id', userId)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();

      if (waitingError) {
        if (waitingError.code === 'PGRST116') {
          console.log('⏳ No active stop_waiting found');
        } else {
          console.error('Error checking stop_waiting:', waitingError);
        }
        setActiveJourney(null);
        setLoading(false);
        return;
      }

      if (waitingData?.journeys) {
        console.log('✅ Found journey via stop_waiting:', waitingData.journeys.id);
        
        // Load stops
        const { data: routeStops } = await supabase
          .from('route_stops')
          .select(`
            stops (*),
            order_number
          `)
          .eq('route_id', waitingData.journeys.route_id)
          .order('order_number', { ascending: true });

        const processedStops = (routeStops || []).map(routeStop => ({
          ...routeStop.stops,
          order_number: routeStop.order_number
        }));

        const journeyWithStops = {
          ...waitingData.journeys,
          stops: processedStops,
          driver_journeys: []
        };

        setActiveJourney(journeyWithStops);
        await checkAndAssignJourneyDriver(waitingData.journeys.id);
      } else {
        setActiveJourney(null);
      }
      
      setLoading(false);
    } catch (error) {
      console.error('Error in checkStopWaiting:', error);
      setActiveJourney(null);
      setLoading(false);
    }
  };

  const loadActiveJourney = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    if (isLoadingJourneyRef.current) return;
    isLoadingJourneyRef.current = true;

    try {
      console.log('🔄 Loading active journey for user:', user.id);

      // SIMPLIFIED: Direct query to find active journey
      const { data: activeJourneys, error: journeyError } = await supabase
        .from('journeys')
        .select(`
          *,
          routes (
            name,
            transport_type,
            start_point,
            end_point
          ),
          journey_participants!inner (
            id,
            user_id,
            is_active,
            status
          )
        `)
        .eq('status', 'in_progress')
        .eq('journey_participants.user_id', user.id)
        .eq('journey_participants.is_active', true)
        .order('created_at', { ascending: false })
        .limit(1);

      if (journeyError) {
        console.error('❌ Error loading active journeys:', journeyError);
        setActiveJourney(null);
        setLoading(false);
        return;
      }

      console.log('🔍 Found journeys:', activeJourneys?.length || 0);

      if (!activeJourneys || activeJourneys.length === 0) {
        console.log('⚠️ No active journeys found via participants');
        // Check stop_waiting as fallback
        await checkStopWaiting(user.id);
        return;
      }

      const journey = activeJourneys[0];
      console.log('✅ Found active journey via participants:', journey.id);

      // Load stops for this journey
      const { data: routeStops, error: stopsError } = await supabase
        .from('route_stops')
        .select(`
          stops (*),
          order_number
        `)
        .eq('route_id', journey.route_id)
        .order('order_number', { ascending: true });

      if (stopsError) {
        console.error('Error loading route stops:', stopsError);
      }

      const processedStops = (routeStops || []).map(routeStop => ({
        ...routeStop.stops,
        order_number: routeStop.order_number
      }));

      // Load driver information if exists
      let driverInfo = null;
      if (journey.has_driver) {
        const { data: driverJourney } = await supabase
          .from('driver_journeys')
          .select(`
            driver_id,
            status,
            drivers (
              user_id,
              profiles (
                first_name,
                last_name
              )
            )
          `)
          .eq('journey_id', journey.id)
          .eq('status', 'active')
          .maybeSingle();

        driverInfo = driverJourney;
      }

      const journeyWithStops = {
        ...journey,
        stops: processedStops,
        driver_journeys: driverInfo ? [driverInfo] : []
      };

      console.log('🎯 Setting active journey with stops:', processedStops.length);
      setActiveJourney(journeyWithStops);
      
      // Check and assign driver if needed
      await checkAndAssignJourneyDriver(journey.id);
      
      setLoading(false);

    } catch (error) {
      console.error('💥 Error loading active journey:', error);
      setActiveJourney(null);
      setLoading(false);
    } finally {
      isLoadingJourneyRef.current = false;
    }
  };

  const createOrJoinJourney = async (stopId: string, routeId: string, transportType: string, specificJourneyId?: string) => {
    if (!user) return { success: false, error: 'User not authenticated' };

    try {
      await cleanupStaleJourneyParticipants();

      const { data: routeStop, error: routeStopError } = await supabase
        .from('route_stops')
        .select('order_number')
        .eq('route_id', routeId)
        .eq('stop_id', stopId)
        .maybeSingle();

      if (routeStopError) throw routeStopError;
      if (!routeStop) {
        throw new Error('The selected stop is not part of this route.');
      }

      const stopSequence = routeStop.order_number;
      const { data: existingWaiting, error: waitingError } = await supabase
        .from('stop_waiting')
        .select('journey_id, created_at, stop_id, route_id, transport_type')
        .eq('user_id', user.id)
        .gt('expires_at', new Date().toISOString())
        .limit(1)
        .maybeSingle();

      if (waitingError) throw waitingError;

      if (existingWaiting) {
        return {
          success: true,
          journeyId: existingWaiting.journey_id,
          createdAt: existingWaiting.created_at,
          stopId: existingWaiting.stop_id,
          routeId: existingWaiting.route_id || routeId,
          transportType: existingWaiting.transport_type || transportType,
        };
      }

      const activeSince = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      let journeyId: string | null = null;

      if (specificJourneyId) {
        const { data: selectedJourney, error: selectedJourneyError } = await supabase
          .from('journeys')
          .select('id')
          .eq('id', specificJourneyId)
          .eq('route_id', routeId)
          .eq('status', 'in_progress')
          .lte('current_stop_sequence', stopSequence)
          .gte('last_ping_time', activeSince)
          .maybeSingle();

        if (selectedJourneyError) throw selectedJourneyError;
        if (!selectedJourney) {
          throw new Error('This journey has already passed the selected stop.');
        }
        journeyId = selectedJourney.id;
      } else {
        const { data: journeys, error: journeyError } = await supabase
          .from('journeys')
          .select('id, journey_participants!inner(is_active)')
          .eq('route_id', routeId)
          .eq('status', 'in_progress')
          .eq('journey_participants.is_active', true)
          .lte('current_stop_sequence', stopSequence)
          .gte('last_ping_time', activeSince)
          .order('last_ping_time', { ascending: false })
          .limit(1);

        if (journeyError) throw journeyError;
        journeyId = journeys?.[0]?.id ?? null;
      }

      if (journeyId) {
        const { error: participantError } = await supabase
          .from('journey_participants')
          .upsert({
            journey_id: journeyId,
            user_id: user.id,
            is_active: true,
            status: 'waiting',
            joined_at: new Date().toISOString(),
            left_at: null,
          }, {
            onConflict: 'journey_id,user_id',
          });

        if (participantError) throw participantError;

        const { error: pingError } = await supabase
          .from('journeys')
          .update({ last_ping_time: new Date().toISOString() })
          .eq('id', journeyId);

        if (pingError) throw pingError;
      } else {
        const { data: newJourney, error: insertError } = await supabase
          .from('journeys')
          .insert({
            route_id: routeId,
            current_stop_sequence: stopSequence,
            status: 'in_progress',
            last_ping_time: new Date().toISOString(),
            started_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        if (insertError) throw insertError;
        journeyId = newJourney.id;

        const { error: participantError } = await supabase
          .from('journey_participants')
          .upsert({
            journey_id: journeyId,
            user_id: user.id,
            is_active: true,
            status: 'waiting',
            joined_at: new Date().toISOString(),
            left_at: null,
          }, {
            onConflict: 'journey_id,user_id',
          });

        if (participantError) throw participantError;
      }

      if (!journeyId) {
        throw new Error('Could not create or select a journey.');
      }

      const { data: waitingEntry, error: waitingUpsertError } = await supabase
        .from('stop_waiting')
        .upsert({
          user_id: user.id,
          journey_id: journeyId,
          stop_id: stopId,
          route_id: routeId,
          transport_type: transportType,
          expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          created_at: new Date().toISOString()
        }, {
          onConflict: 'user_id,stop_id'
        })
        .select('created_at')
        .single();

      if (waitingUpsertError) {
        console.error('Error creating stop_waiting:', waitingUpsertError);
        throw waitingUpsertError;
      }

      await checkAndAssignJourneyDriver(journeyId);
      await loadActiveJourney();

      return {
        success: true,
        journeyId,
        createdAt: waitingEntry.created_at,
        stopId,
        routeId,
        transportType,
      };
    } catch (error) {
      console.error('💥 Error in createOrJoinJourney:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Could not start or join the journey.',
      };
    }
  };

  const updateDriverCurrentStop = async (driverId: string, journeyId: string, stopId: string) => {
    try {
      const routeId = activeJourney?.id === journeyId ? activeJourney.route_id : null;
      if (!routeId) throw new Error('The active route could not be found.');

      const { data: currentStop, error: currentStopError } = await supabase
        .from('route_stops')
        .select('order_number')
        .eq('route_id', routeId)
        .eq('stop_id', stopId)
        .maybeSingle();

      if (currentStopError) throw currentStopError;
      if (!currentStop) return;

      const { data: nextStop, error: nextStopError } = await supabase
        .from('route_stops')
        .select('stop_id')
        .eq('route_id', routeId)
        .eq('order_number', currentStop.order_number + 1)
        .maybeSingle();

      if (nextStopError) throw nextStopError;

      const { error } = await supabase
        .from('driver_journeys')
        .update({
          current_stop_id: stopId,
          next_stop_id: nextStop?.stop_id || null
        })
        .eq('driver_id', driverId)
        .eq('journey_id', journeyId)
        .eq('status', 'active');

      if (error) {
        throw error;
      }

      const { error: journeyError } = await supabase
        .from('journeys')
        .update({
          current_stop_sequence: currentStop.order_number,
          last_ping_time: new Date().toISOString(),
        })
        .eq('id', journeyId)
        .eq('status', 'in_progress');

      if (journeyError) throw journeyError;
    } catch (error) {
      console.error('Error in updateDriverCurrentStop:', error);
    }
  };

  const completeDriverJourney = async (driverId: string, journeyId: string) => {
    try {
      const { error } = await supabase
        .from('driver_journeys')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString()
        })
        .eq('driver_id', driverId)
        .eq('journey_id', journeyId);

      if (error) {
        console.error('Error completing driver journey:', error);
      }
    } catch (error) {
      console.error('Error in completeDriverJourney:', error);
    }
  };

  const completeJourney = async () => {
    if (isCompletingJourneyRef.current) {
      return { success: false, error: 'Journey completion is already in progress.' };
    }

    console.log('🚀 Starting completeJourney', { 
      activeJourneyId: activeJourney?.id, 
      userId: user?.id,
      journeyCreatedAt: activeJourney?.created_at
    });

    if (!activeJourney?.id || !user?.id) {
      console.log('❌ Missing activeJourney or user');
      return { success: false, error: 'Missing activeJourney or user' };
    }

    isCompletingJourneyRef.current = true;
    try {
      // 🔥 FIXED: Calculate rideDuration from user's participation time
      let rideDuration = 0;
      try {
        console.log('📊 Calculating ride duration...');
        
        const { data: participantData, error: participantError } = await supabase
          .from('journey_participants')
          .select('joined_at')
          .eq('user_id', user.id)
          .eq('journey_id', activeJourney.id)
          .maybeSingle();

        if (participantError) throw participantError;
        const startTime =
          participantData?.joined_at ||
          activeJourney.started_at ||
          activeJourney.created_at;
        const startedAt = new Date(startTime).getTime();
        if (!Number.isFinite(startedAt)) {
          throw new Error('Journey start time is invalid.');
        }
        rideDuration = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      } catch (durationError) {
        console.error('❌ Duration calculation error:', durationError);
        return {
          success: false,
          error: 'Could not determine the journey duration. Please try again.',
        };
      }

      console.log('🎯 Final rideDuration to use:', rideDuration, 'seconds');

      const currentDriverJourney = activeJourney.driver_journeys?.find(
        (driverJourney) => driverJourney.drivers?.user_id === user.id
      );
      if (currentDriverJourney) {
        console.log('✅ Driver completing their driver journey...');
        await completeDriverJourney(currentDriverJourney.driver_id, activeJourney.id);
      }

      // 🔥 Save journey to history FIRST
      console.log('📝 Saving journey to history...');
      const savedToHistory = await saveJourneyToHistory(user.id, activeJourney, rideDuration);
      console.log('✅ Journey saved to history:', savedToHistory);
      if (!savedToHistory) {
        return {
          success: false,
          error: 'Your journey could not be saved. Please try again before finishing.',
        };
      }

      // Deactivate user in journey_participants
      console.log('👥 Deactivating in journey_participants...');
      const { error: deactivateError } = await supabase
        .from('journey_participants')
        .update({ 
          is_active: false,
          left_at: new Date().toISOString(),
          status: 'arrived'
        })
        .eq('journey_id', activeJourney.id)
        .eq('user_id', user.id);

      if (deactivateError) {
        console.error('❌ Error deactivating journey participant:', deactivateError.message);
        return { success: false, error: 'Could not end your active journey.' };
      }
      console.log('✅ Deactivated from journey participants');

      // Remove the waiting row only after deactivation so its realtime event cannot reload this journey.
      console.log('🗑️ Removing from stop_waiting...');
      const { error: deleteError } = await supabase
        .from('stop_waiting')
        .delete()
        .eq('user_id', user.id)
        .eq('journey_id', activeJourney.id);

      if (deleteError) {
        console.error('❌ Could not delete from stop_waiting:', deleteError.message);
        return { success: false, error: 'Could not finish clearing your waiting status.' };
      }
      console.log('✅ Removed from stop_waiting');

      setActiveJourney(null);

      // Update user points and trips
      let newTrips: number | null = null;
      try {
        console.log('🏆 Updating user points and trips...');
        
        // Try RPC function first
        const { data: rpcData, error: rpcErr } = await supabase
          .rpc('increment_trip', { user_id: user.id, ride_time: rideDuration });

        if (rpcErr) {
          console.warn('⚠️ RPC increment_trip failed, falling back:', rpcErr.message);
          throw rpcErr;
        }

        console.log('📊 RPC result:', rpcData);

        if (Array.isArray(rpcData) && rpcData.length > 0) {
          newTrips = rpcData[0].new_trips ?? rpcData[0].cur_trips ?? null;
        } else if (rpcData && typeof rpcData === 'object') {
          newTrips = (rpcData as any).new_trips ?? null;
        }

        // Add points (10 points per journey)
        const { error: pointsError } = await supabase.rpc('increment_points', {
          user_id: user.id,
          points_to_add: 10,
        });

        if (pointsError) {
          console.error('❌ Error adding points:', pointsError.message);
        } else {
          console.log('✅ Added 10 points to user');
        }
      } catch (rpcFallbackErr) {
        console.warn('⚠️ RPC increment_trip failed, falling back to manual update...');

        const { data: profile, error: profileErr } = await supabase
          .from('profiles')
          .select('trips, total_ride_time, points')
          .eq('id', user.id)
          .single();
        
        if (profileErr) {
          console.error('❌ Error fetching profile:', profileErr.message);
        } else {
          const nextTrips = (profile?.trips ?? 0) + 1;
          const nextTotal = (profile?.total_ride_time ?? 0) + rideDuration;
          const nextPoints = (profile?.points ?? 0) + 10;

          const { error: updateErr } = await supabase
            .from('profiles')
            .update({ 
              trips: nextTrips, 
              total_ride_time: nextTotal, 
              points: nextPoints 
            })
            .eq('id', user.id);
          
          if (updateErr) {
            console.error('❌ Error updating profile:', updateErr.message);
          } else {
            newTrips = nextTrips;
            console.log('✅ Updated trips, total_ride_time, and points manually');
          }
        }
      }

      // Check if ANY users are still active in this journey
      console.log('🔍 Checking for other active participants...');
      const { data: activeParticipants, error: participantsError } = await supabase
        .from('journey_participants')
        .select('id, user_id')
        .eq('journey_id', activeJourney.id)
        .eq('is_active', true);

      if (participantsError) {
        console.error('❌ Error checking active participants:', participantsError.message);
      } else {
        console.log(`👥 Active participants remaining: ${activeParticipants?.length || 0}`);
      }

      // Also check stop_waiting for this journey
      console.log('🔍 Checking for waiting users...');
      const { data: waitingUsers, error: waitingError } = await supabase
        .from('stop_waiting')
        .select('id, user_id')
        .eq('journey_id', activeJourney.id);

      if (waitingError) {
        console.error('❌ Error checking waiting users:', waitingError.message);
      } else {
        console.log(`⏳ Waiting users remaining: ${waitingUsers?.length || 0}`);
      }

      // Check if journey should be marked as completed
      const hasActiveParticipants = activeParticipants && activeParticipants.length > 0;
      const hasWaitingUsers = waitingUsers && waitingUsers.length > 0;

      // 🔥 Mark journey as completed if no active participants
      if (!hasActiveParticipants && !hasWaitingUsers) {
        console.log('🏁 No active participants or waiting users, marking journey as completed...');
        await completeJourneyProperly(activeJourney.id, activeJourney.route_id);
      } else {
        console.log(`⚠️ Journey still has ${activeParticipants?.length || 0} active participants and ${waitingUsers?.length || 0} waiting users - not marking as completed`);
      }

      // Also update driver_journeys if driver exists
      // Store journey info before clearing
      const completedJourneyInfo = {
        id: activeJourney.id,
        routeName: activeJourney.routes?.name,
        transportType: activeJourney.routes?.transport_type,
        startPoint: activeJourney.routes?.start_point,
        endPoint: activeJourney.routes?.end_point,
        stops: activeJourney.stops || [],
        driverName: activeJourney.driver_journeys?.[0]?.drivers?.profiles 
          ? `${activeJourney.driver_journeys[0].drivers.profiles.first_name} ${activeJourney.driver_journeys[0].drivers.profiles.last_name}`
          : null,
        createdAt: activeJourney.created_at,
        currentStopSequence: activeJourney.current_stop_sequence || 0
      };

      console.log('🎉 Journey completion result:', {
        success: true,
        rideDuration,
        newTrips,
        savedToHistory,
        journeyInfo: completedJourneyInfo
      });

      return { 
        success: true, 
        rideDuration, 
        newTrips, 
        savedToHistory,
        journeyId: completedJourneyInfo.id,
        routeName: completedJourneyInfo.routeName,
        transportType: completedJourneyInfo.transportType,
        startPoint: completedJourneyInfo.startPoint,
        endPoint: completedJourneyInfo.endPoint,
        stopsCount: completedJourneyInfo.stops.length,
        driverName: completedJourneyInfo.driverName,
        startedAt: completedJourneyInfo.createdAt,
        currentStop: completedJourneyInfo.currentStopSequence
      };
    } catch (err: any) {
      console.error('💥 Error completing journey:', err);
      return { success: false, error: err?.message ?? String(err) };
    } finally {
      isCompletingJourneyRef.current = false;
    }
  };

  return {
    activeJourney,
    loading,
    createOrJoinJourney,
    completeJourney,
    refreshActiveJourney: loadActiveJourney,
    cleanupStaleJourneyParticipants,
    checkAndAssignJourneyDriver,
    updateDriverCurrentStop,
    completeDriverJourney,
    checkAndUpdateJourneyCompletion,
  };
}