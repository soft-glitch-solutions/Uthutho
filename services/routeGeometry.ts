// services/routeGeometry.ts
import { getRoadRouteGeometry } from '@/services/roadRouteService';
import type { RoutePoint } from '@/services/roadRouteService';

export interface RouteGeometry {
    points: RoutePoint[];
    distance: number;
    duration: number;
    polyline: string;
}

interface TaxiRouteGeometry {
    coordinates: [number, number][];
    shapeLength: number;
}

const haversineDistance = (
    latitude1: number,
    longitude1: number,
    latitude2: number,
    longitude2: number
): number => {
    const radians = (degrees: number) => degrees * Math.PI / 180;
    const latitudeDelta = radians(latitude2 - latitude1);
    const longitudeDelta = radians(longitude2 - longitude1);
    const a =
        Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(radians(latitude1)) *
        Math.cos(radians(latitude2)) *
        Math.sin(longitudeDelta / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// Match user location to nearest taxi route point
export const matchToTaxiRoute = (
    userLat: number,
    userLng: number,
    route: { coordinates: [number, number][] }
): { pointIndex: number; distanceKm: number } | null => {
    let minDistance = Infinity;
    let closestIndex = -1;

    for (let i = 0; i < route.coordinates.length; i++) {
        const [routeLng, routeLat] = route.coordinates[i];
        const distance = haversineDistance(userLat, userLng, routeLat, routeLng);
        if (distance < minDistance) {
            minDistance = distance;
            closestIndex = i;
        }
    }

    if (minDistance <= 1.5) { // Within 1.5km of a route point
        return { pointIndex: closestIndex, distanceKm: minDistance };
    }
    return null;
};

// Get route from user to taxi pickup point, then taxi route to destination
export const getHybridRoute = async (
    userLocation: { latitude: number; longitude: number },
    destination: string,
    selectedRoute: TaxiRouteGeometry
): Promise<{ walkingPath: RouteGeometry; taxiPath: RouteGeometry; combinedPoints: RoutePoint[] } | null> => {

    // Find closest point on taxi route to user
    const match = matchToTaxiRoute(userLocation.latitude, userLocation.longitude, selectedRoute);

    if (!match) return null;

    // Get walking route from user to pickup point
    const pickupPoint = {
        latitude: selectedRoute.coordinates[match.pointIndex][1],
        longitude: selectedRoute.coordinates[match.pointIndex][0],
    };

    // Simulate walking path (in real app, use Google Directions API)
    const walkingPath = await getRoadRouteGeometry(userLocation, pickupPoint, 'WALKING');
    if (!walkingPath) return null;

    // Convert taxi route coordinates to point format
    const taxiPath = {
        points: selectedRoute.coordinates.map(([lng, lat]) => ({
            latitude: lat,
            longitude: lng,
        })),
        distance: selectedRoute.shapeLength / 1000,
        duration: (selectedRoute.shapeLength / 1000) / 30 * 60, // 30 km/h avg
        polyline: '',
    };

    // Combine paths
    const combinedPoints = [...walkingPath.points, ...taxiPath.points];

    return { walkingPath, taxiPath, combinedPoints };
};

export const getRouteGeometry = async (
    origin: { latitude: number; longitude: number },
    destination: { latitude: number; longitude: number },
    mode: 'DRIVING' | 'WALKING' | 'TRANSIT' = 'DRIVING'
): Promise<RouteGeometry | null> => {
      return getRoadRouteGeometry(origin, destination, mode);
};