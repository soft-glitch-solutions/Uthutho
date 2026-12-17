// services/addressAutocomplete.ts
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getHomeMapApiKey } from '@/utils/mapConfig';

export interface AddressSuggestion {
  id: string;
  label: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  type: 'address' | 'poi' | 'transport';
  distance?: number;
}

function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg: number): number {
  return deg * (Math.PI / 180);
}

// Get the appropriate Google Places API key based on platform
export const getGooglePlacesApiKey = (): string => {
  if (Platform.OS === 'web') {
    return process.env.EXPO_PUBLIC_WEB_GOOGLE_PLACES_API_KEY || getHomeMapApiKey() || '';
  }
  const configuredPlacesKey = Constants.expoConfig?.extra?.googlePlacesApiKey;
  return process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ||
    (typeof configuredPlacesKey === 'string' ? configuredPlacesKey : '');
};

// Global references for Google Maps API (web only)
let googleMapsLoaded = false;
let loadingPromise: Promise<void> | null = null;

// Load Google Maps API (only for web)
const loadGoogleMapsAPI = (): Promise<void> => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return Promise.resolve();
  }

  // The home map loads Maps JS with Places; reuse it instead of requiring a second key/script.
  if ((window as any).google?.maps?.places) {
    googleMapsLoaded = true;
    return Promise.resolve();
  }

  if (googleMapsLoaded && (window as any).google?.maps) {
    return Promise.resolve();
  }

  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = new Promise((resolve, reject) => {
    const apiKey = getGooglePlacesApiKey();

    if (!apiKey) {
      loadingPromise = null;
      reject(new Error('Google Places API key missing for web'));
      return;
    }

    // Reuse existing script injected by WazeHomeMap or a prior autocomplete call
    const existingScript =
      document.getElementById('uthutho-home-gmaps') ||
      document.getElementById('google-maps-api');

    if (existingScript) {
      let attempts = 0;
      const checkInterval = setInterval(() => {
        attempts += 1;
        if ((window as any).google?.maps?.places) {
          clearInterval(checkInterval);
          googleMapsLoaded = true;
          resolve();
        } else if (attempts > 100) {
          clearInterval(checkInterval);
          loadingPromise = null;
          reject(new Error('Timed out waiting for Google Maps Places API'));
        }
      }, 100);
      return;
    }

    const callbackName = 'initGoogleMaps_' + Date.now();
    (window as any)[callbackName] = () => {
      delete (window as any)[callbackName];
      googleMapsLoaded = true;
      resolve();
    };

    const script = document.createElement('script');
    script.id = 'google-maps-api';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      delete (window as any)[callbackName];
      loadingPromise = null;
      reject(new Error('Failed to load Google Maps API'));
    };

    document.head.appendChild(script);
  });

  return loadingPromise;
};

async function searchWebPlacesModern(
  query: string,
  limit: number,
  options?: { countryCode?: string; userLat?: number; userLon?: number }
): Promise<AddressSuggestion[] | null> {
  const placesLib = (window as any).google?.maps?.places;
  if (!placesLib?.AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
    return null;
  }

  try {
    const req: any = {
      input: query,
      includedRegionCodes: [(options?.countryCode || 'za').toLowerCase()],
    };
    if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
      req.locationBias = {
        center: { lat: options!.userLat!, lng: options!.userLon! },
        radius: 50000,
      };
    }

    const { suggestions } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
    if (!suggestions?.length) return [];

    const resolved = await Promise.all(
      suggestions.slice(0, limit).map(async (item: any): Promise<AddressSuggestion | null> => {
        const pred = item?.placePrediction;
        if (!pred?.toPlace) return null;
        try {
          const place = pred.toPlace();
          await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
          const lat = typeof place.location?.lat === 'function' ? place.location.lat() : place.location?.lat;
          const lng = typeof place.location?.lng === 'function' ? place.location.lng() : place.location?.lng;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

          const distance =
            Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)
              ? calculateDistance(options!.userLat!, options!.userLon!, lat, lng)
              : undefined;

          return {
            id: pred.placeId || `${lat},${lng}`,
            label: place.displayName || pred.mainText?.text || pred.text?.text || 'Selected place',
            address: place.formattedAddress || pred.secondaryText?.text || '',
            city: '',
            latitude: lat,
            longitude: lng,
            type: 'address',
            distance,
          };
        } catch {
          return null;
        }
      })
    );

    const valid = resolved.filter((r): r is AddressSuggestion => r !== null);
    if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
      valid.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    }
    return valid.slice(0, limit);
  } catch {
    return null;
  }
}

// Get autocomplete service (web only)
const getAutocompleteService = (): Promise<any> => {
  return loadGoogleMapsAPI().then(() => {
    const gmaps = (window as any).google?.maps;
    return gmaps?.places?.AutocompleteService ? new gmaps.places.AutocompleteService() : null;
  });
};

// Get places service (web only)
const getPlacesService = (): Promise<any> => {
  return loadGoogleMapsAPI().then(() => {
    const gmaps = (window as any).google?.maps;
    return gmaps?.places?.PlacesService
      ? new gmaps.places.PlacesService(document.createElement('div'))
      : null;
  });
};

async function searchOsmNominatimFallback(
  query: string,
  limit: number,
  options?: { countryCode?: string; userLat?: number; userLon?: number }
): Promise<AddressSuggestion[]> {
  try {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(limit),
      countrycodes: (options?.countryCode || 'za').toLowerCase(),
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const items = await res.json();
    return (items || [])
      .map((item: any): AddressSuggestion | null => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const displayName = String(item.display_name || '');
        const parts = displayName.split(', ');
        const distance =
          Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)
            ? calculateDistance(options!.userLat!, options!.userLon!, lat, lng)
            : undefined;
        return {
          id: `osm-place-${item.place_id}`,
          label: item.name || parts[0] || query,
          address: parts.slice(1).join(', ') || displayName,
          city: item.address?.city || item.address?.town || item.address?.suburb || '',
          latitude: lat,
          longitude: lng,
          type: 'address',
          distance,
        };
      })
      .filter((r: AddressSuggestion | null): r is AddressSuggestion => r !== null);
  } catch {
    return [];
  }
}

async function searchNativePlacesNew(
  query: string,
  limit: number,
  options?: { countryCode?: string; userLat?: number; userLon?: number }
): Promise<AddressSuggestion[]> {
  const apiKey = getGooglePlacesApiKey();
  if (!apiKey) {
    throw new Error(
      'Google Places API key is missing. Configure EXPO_PUBLIC_GOOGLE_PLACES_API_KEY with a Places API (New) key.'
    );
  }

  const requestBody: Record<string, unknown> = {
    input: query,
    includedRegionCodes: [(options?.countryCode || 'za').toLowerCase()],
  };
  if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
    requestBody.locationBias = {
      circle: {
        center: {
          latitude: options!.userLat!,
          longitude: options!.userLon!,
        },
        radius: 50000,
      },
    };
  }

  const autocompleteResponse = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
    },
    body: JSON.stringify(requestBody),
  });
  const autocompleteData = await autocompleteResponse.json();
  if (!autocompleteResponse.ok) {
    throw new Error(
      formatPlacesApiError(autocompleteData, autocompleteResponse.status, 'autocomplete')
    );
  }

  const predictions = (autocompleteData.suggestions || [])
    .map((suggestion: any) => suggestion.placePrediction)
    .filter((prediction: any) => typeof prediction?.placeId === 'string')
    .slice(0, limit);

  const results = await Promise.all(
    predictions.map(async (prediction: any): Promise<AddressSuggestion | null> => {
      const detailsResponse = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(prediction.placeId)}`,
        {
          headers: {
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'id,displayName,formattedAddress,location',
          },
        }
      );
      const place = await detailsResponse.json();
      if (!detailsResponse.ok) {
        throw new Error(
          formatPlacesApiError(place, detailsResponse.status, 'place details')
        );
      }

      const latitude = place.location?.latitude;
      const longitude = place.location?.longitude;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

      const distance =
        Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)
          ? calculateDistance(options!.userLat!, options!.userLon!, latitude, longitude)
          : undefined;
      const primaryText = prediction.structuredFormat?.mainText?.text;
      const secondaryText = prediction.structuredFormat?.secondaryText?.text;

      return {
        id: place.id || prediction.placeId,
        label: primaryText || place.displayName?.text || prediction.text?.text || query,
        address: secondaryText || place.formattedAddress || '',
        city: '',
        latitude,
        longitude,
        type: 'address',
        distance,
      };
    })
  );

  const validResults = results.filter((result): result is AddressSuggestion => result !== null);
  if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
    validResults.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  }
  return validResults;
}

function formatPlacesApiError(
  response: unknown,
  statusCode: number,
  operation: string
): string {
  const error =
    typeof response === 'object' &&
    response !== null &&
    'error' in response &&
    typeof response.error === 'object' &&
    response.error !== null
      ? response.error
      : null;
  const message =
    error && 'message' in error && typeof error.message === 'string'
      ? error.message
      : `HTTP ${statusCode}`;
  if (
    statusCode === 403 ||
    (error && 'status' in error && error.status === 'PERMISSION_DENIED')
  ) {
    return `Google Places denied ${operation}. Enable Places API (New) and billing, and configure a dedicated Places web-service key; an Android-restricted Maps SDK key cannot authorize this REST request. ${message}`;
  }
  return `Google Places ${operation} failed (${statusCode}): ${message}`;
}

export async function searchAddresses(
  query: string,
  options?: {
    limit?: number;
    countryCode?: string;
    userLat?: number;
    userLon?: number;
  }
): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const limit = options?.limit || 8;

  try {
    // WEB PLATFORM - Use Google Maps JavaScript API Places
    if (Platform.OS === 'web') {
      await loadGoogleMapsAPI();

      const modernResults = await searchWebPlacesModern(trimmed, limit, options);
      if (modernResults && modernResults.length > 0) {
        return modernResults;
      }

      const autocompleteService = await getAutocompleteService();
      const placesService = await getPlacesService();

      if (autocompleteService && placesService) {
        const legacyResults = await new Promise<AddressSuggestion[] | null>((resolve) => {
          const request: any = {
            input: trimmed,
            componentRestrictions: { country: options?.countryCode || 'za' },
            types: ['geocode', 'establishment'],
          };
          if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
            request.locationBias = {
              center: { lat: options!.userLat, lng: options!.userLon },
              radius: 50000,
            };
          }

          autocompleteService.getPlacePredictions(request, (predictions: any[], status: string) => {
            if (status !== 'OK' || !predictions || predictions.length === 0) {
              resolve(status === 'ZERO_RESULTS' ? [] : null);
              return;
            }

            const batchPromises = predictions.slice(0, limit).map((prediction) => {
              return new Promise<AddressSuggestion | null>((resolveDetail) => {
                placesService.getDetails(
                  { placeId: prediction.place_id, fields: ['geometry', 'formatted_address', 'name'] },
                  (place: any, detailStatus: string) => {
                    if (detailStatus === 'OK' && place?.geometry?.location) {
                      const lat = place.geometry.location.lat();
                      const lng = place.geometry.location.lng();

                      let distance;
                      if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
                        distance = calculateDistance(options!.userLat!, options!.userLon!, lat, lng);
                      }

                      resolveDetail({
                        id: prediction.place_id,
                        label: prediction.structured_formatting?.main_text || place.name || trimmed,
                        address: prediction.structured_formatting?.secondary_text || place.formatted_address || '',
                        city: '',
                        latitude: lat,
                        longitude: lng,
                        type: 'address',
                        distance,
                      });
                    } else {
                      resolveDetail(null);
                    }
                  }
                );
              });
            });

            Promise.all(batchPromises).then((results) => {
              const validResults = results.filter((r): r is AddressSuggestion => r !== null);

              if (Number.isFinite(options?.userLat) && Number.isFinite(options?.userLon)) {
                validResults.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
              }

              resolve(validResults.slice(0, limit));
            });
          });
        });

        if (legacyResults !== null) {
          return legacyResults;
        }
      }

      // Fallback only if Google Places API fails or is restricted
      return await searchOsmNominatimFallback(trimmed, limit, options);
    }

    return await searchNativePlacesNew(trimmed, limit, options);
  } catch (error) {
    console.warn('Google address search failed:', error);
    if (Platform.OS !== 'web') {
      throw error;
    }
    return await searchOsmNominatimFallback(trimmed, limit, options);
  }
}

export async function reverseGeocode(
  lat: number,
  lon: number
): Promise<AddressSuggestion | null> {
  try {
    if (Platform.OS === 'web') {
      await loadGoogleMapsAPI();
      const gmaps = (window as any).google?.maps;
      if (!gmaps?.Geocoder) return null;

      return new Promise((resolve) => {
        const geocoder = new gmaps.Geocoder();
        const latLng = new gmaps.LatLng(lat, lon);

        geocoder.geocode({ location: latLng }, (results: any[], status: string) => {
          if (status === 'OK' && results && results[0]) {
            const item = results[0];
            const addressParts = item.formatted_address ? item.formatted_address.split(', ') : [];
            const label = addressParts[0] || '';
            const address = addressParts.length > 1 ? addressParts.slice(1).join(', ') : '';

            resolve({
              id: item.place_id,
              label,
              address,
              city: '',
              latitude: lat,
              longitude: lon,
              type: 'address',
            });
          } else {
            resolve(null);
          }
        });
      });
    } else {
      const apiKey = getHomeMapApiKey();
      if (!apiKey) {
        console.warn('Google Places API key is missing for native');
        return null;
      }

      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&key=${apiKey}`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.status !== 'OK' || !data.results || data.results.length === 0) return null;

      const item = data.results[0];
      const addressParts = item.formatted_address ? item.formatted_address.split(', ') : [];
      const label = addressParts[0] || '';
      const address = addressParts.length > 1 ? addressParts.slice(1).join(', ') : '';

      return {
        id: item.place_id,
        label,
        address,
        city: '',
        latitude: item.geometry.location.lat,
        longitude: item.geometry.location.lng,
        type: 'address',
      };
    }
  } catch (error) {
    console.error('Reverse geocode error:', error);
    return null;
  }
}