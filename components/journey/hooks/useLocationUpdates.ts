// components/journey/hooks/useLocationUpdates.ts
import { useState, useEffect, useCallback } from 'react';
import * as Location from 'expo-location';
import { supabase } from '@/lib/supabase';
import { AppState } from 'react-native';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


interface CapturedLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
}

export function useLocationUpdates(
  participantStatus: 'waiting' | 'picked_up' | 'arrived',
  activeJourneyId?: string,
  currentUserId?: string
) {
  const [locationPermission, setLocationPermission] = useState<boolean>(false);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppIsActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  // Check location permission on mount
  useEffect(() => {
    checkLocationPermission();
  }, []);

  // Check location permission
  const checkLocationPermission = useCallback(async () => {
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      setLocationPermission(status === 'granted');
      console.log('Location permission status:', status);
    } catch (error) {
      console.error('Error checking location permission:', error);
      setLocationError('Failed to check location permission');
    }
  }, []);

  // Request location permission
  const requestLocationPermission = useCallback(async () => {
    try {
      console.log('Requesting location permission...');
      const { status } = await Location.requestForegroundPermissionsAsync();
      const granted = status === 'granted';
      setLocationPermission(granted);
      
      if (!granted) {
        Alert.alert(
          'Location Permission Required',
          'Location is used only while your journey is active and the app is in the foreground to record a private trip map. It is not recorded in the background.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => {
              // You might want to use Linking.openSettings() here
              console.log('Open location settings');
            }}
          ]
        );
      }
      
      return granted;
    } catch (error) {
      console.error('Error requesting location permission:', error);
      setLocationError('Failed to request location permission');
      return false;
    }
  }, []);

  // Update location to Supabase
  const updateLocationInDatabase = useCallback(async (location: CapturedLocation) => {
    if (!activeJourneyId || !currentUserId) {
      console.log('Missing journeyId or userId for location update');
      return false;
    }
    if (!appIsActive || participantStatus !== 'picked_up') return false;

    try {
      console.log('Updating location in database:', {
        lat: location.latitude,
        lng: location.longitude,
        journeyId: activeJourneyId,
        userId: currentUserId
      });
      
      const { error } = await supabase
        .from('journey_participants')
        .update({
          latitude: location.latitude,
          longitude: location.longitude,
          last_location_update: new Date().toISOString()
        })
        .eq('journey_id', activeJourneyId)
        .eq('user_id', currentUserId)
        .eq('is_active', true)
        .eq('status', 'picked_up');

      if (error) {
        console.error('Error updating location in database:', error);
        throw error;
      }

      if (location.accuracy === null || location.accuracy <= 100) {
        const speed = Number.isFinite(location.speed) && (location.speed ?? -1) >= 0
          ? location.speed
          : null;
        const movementMode = speed === null
          ? 'unknown'
          : speed >= 3.2
            ? 'vehicle'
            : speed >= 0.6
              ? 'walking'
              : 'stationary';
        const { error: trackError } = await supabase
          .from('journey_track_points')
          .upsert({
            journey_id: activeJourneyId,
            user_id: currentUserId,
            recorded_at: new Date(location.timestamp).toISOString(),
            latitude: location.latitude,
            longitude: location.longitude,
            accuracy_m: location.accuracy,
            altitude_m: location.altitude,
            speed_mps: speed,
            heading_degrees: Number.isFinite(location.heading) && (location.heading ?? -1) >= 0
              ? location.heading
              : null,
            movement_mode: movementMode,
          }, {
            onConflict: 'journey_id,user_id,recorded_at',
            ignoreDuplicates: true,
          });

        if (trackError) {
          console.error('Error saving journey track point:', trackError);
          throw trackError;
        }
      }

      const { error: pingError } = await supabase
        .from('journeys')
        .update({ last_ping_time: new Date().toISOString() })
        .eq('id', activeJourneyId)
        .eq('status', 'in_progress');

      if (pingError) throw pingError;

      console.log('Location updated successfully');
      return true;
    } catch (error) {
      console.error('Failed to update location in database:', error);
      throw error;
    }
  }, [activeJourneyId, currentUserId, appIsActive, participantStatus]);

  // Get current location
  const getCurrentLocation = useCallback(async (): Promise<{
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    speed: number | null;
    heading: number | null;
    timestamp: number;
  } | null> => {
    try {
      setIsUpdatingLocation(true);
      setLocationError(null);
      
      console.log('Getting current location...');
      
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: 5000, // Minimum time interval between updates (ms)
      });
      
      console.log('Location obtained:', {
        lat: location.coords.latitude,
        lng: location.coords.longitude,
        accuracy: location.coords.accuracy
      });
      
      setIsUpdatingLocation(false);
      
      return {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy,
        altitude: location.coords.altitude,
        speed: location.coords.speed,
        heading: location.coords.heading,
        timestamp: location.timestamp,
      };
    } catch (error) {
      console.error('Error getting location:', error);
      setIsUpdatingLocation(false);
      setLocationError('Failed to get current location');
      
      // Check if error is due to permission
      if (error instanceof Error && error.message.includes('permission')) {
        const granted = await requestLocationPermission();
        if (!granted) {
          Alert.alert(
            'Location Error',
            'Location permission is required to update your position.',
            [{ text: 'OK' }]
          );
        }
      }
      
      return null;
    }
  }, [requestLocationPermission]);

  // Update location with retry logic
  const updateLocationWithRetry = useCallback(async (retryCount = 0): Promise<boolean> => {
    const maxRetries = 2;
    
    try {
      if (!appIsActive) return false;

      // Check permission first
      if (!locationPermission) {
        const granted = await requestLocationPermission();
        if (!granted) {
          console.log('Location permission not granted');
          return false;
        }
      }

      // Get current location
      const location = await getCurrentLocation();
      if (!location) {
        console.log('Failed to get location');
        return false;
      }

      // Update in database
      await updateLocationInDatabase(location);
      return true;
      
    } catch (error) {
      console.error('Location update failed:', error);
      
      // Retry logic
      if (retryCount < maxRetries) {
        console.log(`Retrying location update (${retryCount + 1}/${maxRetries})...`);
        // Wait 2 seconds before retry
        await new Promise(resolve => setTimeout(resolve, 2000));
        return updateLocationWithRetry(retryCount + 1);
      }
      
      return false;
    }
  }, [appIsActive, locationPermission, requestLocationPermission, getCurrentLocation, updateLocationInDatabase]);

  // Capture active journeys only while the app is in the foreground.
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let isUpdating = false;

    const startPeriodicUpdates = async () => {
      if (participantStatus === 'picked_up' && activeJourneyId && currentUserId && appIsActive) {
        console.log('Starting periodic location updates for user:', currentUserId);
        
        // First update immediately
        try {
          if (!isUpdating) {
            isUpdating = true;
            await updateLocationWithRetry();
            isUpdating = false;
          }
        } catch (error) {
          console.error('Initial location update failed:', error);
          isUpdating = false;
        }

        // Then set up interval for periodic updates (every 30 seconds)
        intervalId = setInterval(async () => {
          if (!isUpdating) {
            try {
              isUpdating = true;
              console.log('Periodic location update...');
              await updateLocationWithRetry();
            } catch (error) {
              console.error('Periodic location update failed:', error);
            } finally {
              isUpdating = false;
            }
          }
        }, 30000); // 30 seconds
      }
    };

    const stopPeriodicUpdates = () => {
      if (intervalId) {
        console.log('Stopping periodic location updates');
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    startPeriodicUpdates();

    return () => {
      stopPeriodicUpdates();
    };
  }, [participantStatus, activeJourneyId, currentUserId, appIsActive, updateLocationWithRetry]);

  // Clear live location when the user is no longer on board.
  useEffect(() => {
    if (participantStatus !== 'picked_up' && activeJourneyId && currentUserId) {
      console.log('Clearing location data for non-picked_up status');
      
      // Clear location data from database when user is no longer picked_up
      const clearLocationData = async () => {
        try {
          const { error } = await supabase
            .from('journey_participants')
            .update({
              latitude: null,
              longitude: null,
              last_location_update: null
            })
            .eq('journey_id', activeJourneyId)
            .eq('user_id', currentUserId)
            .eq('is_active', true);

          if (error) {
            console.error('Error clearing location data:', error);
          }
        } catch (error) {
          console.error('Failed to clear location data:', error);
        }
      };

      clearLocationData();
    }
  }, [participantStatus, activeJourneyId, currentUserId]);

  return {
    // State
    locationPermission,
    setLocationPermission,
    isUpdatingLocation,
    locationError,
    
    // Functions
    checkLocationPermission,
    requestLocationPermission,
    updateLocationInDatabase,
    getCurrentLocation,
    updateLocationWithRetry,
  };
}