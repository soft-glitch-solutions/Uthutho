import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MapStyleElement } from 'react-native-maps';

export type MapSkinId =
  | 'san-andreas'
  | 'los-santos-night'
  | 'vice-city-86'
  | 'liberty-radar'
  | 'pip-boy'
  | 'cyberpunk-2077'
  | 'sheikah-slate'
  | 'animus-grid'
  | 'arcade-8bit'
  | 'mondrian'
  | 'ndebele-heritage'
  | 'blueprint'
  | 'ukiyo-e'
  | 'bauhaus';

export interface MapSkinPalette {
  land: string;
  label: string;
  labelStroke: string;
  park: string;
  road: string;
  roadStroke: string;
  arterial: string;
  highway: string;
  water: string;
  waterLabel: string;
  transit: string;
}

interface MapSkinOption {
  id: MapSkinId;
  name: string;
  description: string;
  accent: string;
  preview: {
    land: string;
    road: string;
    water: string;
    accent: string;
  };
  light: MapSkinPalette;
  dark: MapSkinPalette;
  customStyle?: MapStyleElement[];
}

export const SAN_ANDREAS_EXACT_STYLE: MapStyleElement[] = [
  { featureType: 'all', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'all', elementType: 'labels.text', stylers: [{ visibility: 'off' }] },
  { featureType: 'all', elementType: 'labels.icon', stylers: [{ visibility: 'on' }] },
  {
    featureType: 'landscape',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }, { color: '#38692d' }],
  },
  {
    // Render man-made map features/building areas in white on the San Andreas map.
    featureType: 'landscape.man_made',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }, { color: '#ffffff' }],
  },
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#000000' }],
  },
  {
    featureType: 'landscape.natural',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }, { color: '#386c28' }],
  },
  {
    featureType: 'poi',
    elementType: 'geometry.fill',
    stylers: [{ visibility: 'on' }, { color: '#ffffff' }],
  },
  {
    featureType: 'poi.attraction',
    elementType: 'geometry.fill',
    stylers: [{ color: '#ffffff' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.business',
    elementType: 'geometry.fill',
    stylers: [{ color: '#ffffff' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.government',
    elementType: 'geometry.fill',
    stylers: [{ color: '#ffffff' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.medical',
    elementType: 'geometry',
    stylers: [{ color: '#fcfcfc' }, { visibility: 'on' }],
  },
  { featureType: 'poi.medical', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  {
    featureType: 'poi.park',
    elementType: 'geometry.fill',
    stylers: [{ color: '#788c40' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.place_of_worship',
    elementType: 'geometry',
    stylers: [{ invert_lightness: true }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.school',
    elementType: 'geometry.fill',
    stylers: [{ color: '#ffffff' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.sports_complex',
    elementType: 'geometry',
    stylers: [{ color: '#ffffff' }],
  },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#000000' }] },
  { featureType: 'road.highway', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#000000' }] },
  { featureType: 'road.local', elementType: 'geometry', stylers: [{ color: '#000000' }] },
  {
    featureType: 'transit',
    elementType: 'geometry.fill',
    stylers: [
      { weight: 0.01 },
      { saturation: -33 },
      { visibility: 'on' },
      { hue: '#ff0000' },
    ],
  },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  {
    featureType: 'transit.line',
    elementType: 'geometry',
    stylers: [{ color: '#000000' }, { weight: 0.01 }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry.fill',
    stylers: [{ visibility: 'on' }, { color: '#ff0000' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry.fill',
    stylers: [{ color: '#7088b0' }],
  },
];

export const MAP_SKIN_OPTIONS: MapSkinOption[] = [
  // --- GTA CLASSICS ---
  {
    id: 'san-andreas',
    name: 'San Andreas Radar',
    description: 'Concrete-gray city blocks, pure black roads, and steel-blue water.',
    accent: '#f5c518',
    preview: { land: '#989898', road: '#000000', water: '#7088b0', accent: '#ff0000' },
    light: {
      land: '#989898',
      label: '#ffffff',
      labelStroke: '#000000',
      park: '#788c40',
      road: '#000000',
      roadStroke: '#ffffff',
      arterial: '#000000',
      highway: '#000000',
      water: '#7088b0',
      waterLabel: '#7088b0',
      transit: '#ff0000',
    },
    dark: {
      land: '#989898',
      label: '#ffffff',
      labelStroke: '#000000',
      park: '#788c40',
      road: '#000000',
      roadStroke: '#000000',
      arterial: '#000000',
      highway: '#000000',
      water: '#7088b0',
      waterLabel: '#7088b0',
      transit: '#ff0000',
    },
    customStyle: SAN_ANDREAS_EXACT_STYLE,
  },
  {
    id: 'los-santos-night',
    name: 'Los Santos Tactical',
    description: 'High-contrast charcoal radar with bright silver streets and waypoint purple.',
    accent: '#a855f7',
    preview: { land: '#1c1c1c', road: '#787878', water: '#090d14', accent: '#a855f7' },
    light: {
      land: '#3b3b3b',
      label: '#ffffff',
      labelStroke: '#000000',
      park: '#2b362d',
      road: '#8c8c8c',
      roadStroke: '#141414',
      arterial: '#bfbfbf',
      highway: '#a855f7',
      water: '#16202e',
      waterLabel: '#9bb2cf',
      transit: '#eab308',
    },
    dark: {
      land: '#1c1c1c',
      label: '#e5e5e5',
      labelStroke: '#000000',
      park: '#162118',
      road: '#4a4a4a',
      roadStroke: '#0a0a0a',
      arterial: '#787878',
      highway: '#a855f7',
      water: '#090d14',
      waterLabel: '#566d8c',
      transit: '#eab308',
    },
  },
  {
    id: 'vice-city-86',
    name: 'Vice City ’86',
    description: 'Neon magenta routes, electric cyan water, and midnight Miami grids.',
    accent: '#ff2a85',
    preview: { land: '#1f1629', road: '#422c54', water: '#0c2d3e', accent: '#ff2a85' },
    light: {
      land: '#e8d7e8',
      label: '#2b1336',
      labelStroke: '#fff2fa',
      park: '#c4e0d8',
      road: '#ffffff',
      roadStroke: '#c9a9cc',
      arterial: '#f7d9f2',
      highway: '#ff2a85',
      water: '#38d9e8',
      waterLabel: '#0a5e6b',
      transit: '#ffae00',
    },
    dark: {
      land: '#1f1629',
      label: '#ffd6ec',
      labelStroke: '#120a1a',
      park: '#162b2c',
      road: '#332242',
      roadStroke: '#120a1a',
      arterial: '#4e3366',
      highway: '#ff2a85',
      water: '#0c2d3e',
      waterLabel: '#38d9e8',
      transit: '#ffae00',
    },
  },
  {
    id: 'liberty-radar',
    name: 'Liberty City GPS',
    description: 'Gritty asphalt gray streets, stark white outlines, and hazard-orange routes.',
    accent: '#ff6b00',
    preview: { land: '#242629', road: '#111214', water: '#111821', accent: '#ff6b00' },
    light: {
      land: '#6b7075',
      label: '#ffffff',
      labelStroke: '#111214',
      park: '#525c54',
      road: '#242629',
      roadStroke: '#9ba1a8',
      arterial: '#141517',
      highway: '#ff6b00',
      water: '#2c3a4a',
      waterLabel: '#b8c9db',
      transit: '#facc15',
    },
    dark: {
      land: '#242629',
      label: '#d4d8de',
      labelStroke: '#090a0b',
      park: '#1b241e',
      road: '#121314',
      roadStroke: '#4d5259',
      arterial: '#080809',
      highway: '#ff6b00',
      water: '#111821',
      waterLabel: '#60748a',
      transit: '#facc15',
    },
  },

  // --- ICONIC GAMES ---
  {
    id: 'pip-boy',
    name: 'Vault-Tec Pip-Boy',
    description: 'Monochrome CRT phosphor-green radar on a pitch-black terminal screen.',
    accent: '#1aff66',
    preview: { land: '#050a05', road: '#1aff66', water: '#0a1f0f', accent: '#1aff66' },
    light: {
      land: '#0a140a',
      label: '#33ff77',
      labelStroke: '#020502',
      park: '#0e2412',
      road: '#14b84b',
      roadStroke: '#040a04',
      arterial: '#1aff66',
      highway: '#80ffaa',
      water: '#0f2e17',
      waterLabel: '#33ff77',
      transit: '#b3ffcc',
    },
    dark: {
      land: '#050a05',
      label: '#1aff66',
      labelStroke: '#000000',
      park: '#08170b',
      road: '#0f8a38',
      roadStroke: '#020502',
      arterial: '#1aff66',
      highway: '#66ff99',
      water: '#0a1f0f',
      waterLabel: '#1aff66',
      transit: '#99ffbb',
    },
  },
  {
    id: 'cyberpunk-2077',
    name: 'Night City Holo',
    description: 'Cyberpunk crimson streets, electric cyan highways, and midnight terrain.',
    accent: '#00f0ff',
    preview: { land: '#120818', road: '#ff0055', water: '#060913', accent: '#00f0ff' },
    light: {
      land: '#1e1026',
      label: '#00f0ff',
      labelStroke: '#09040d',
      park: '#171a2e',
      road: '#b8003d',
      roadStroke: '#0d0512',
      arterial: '#ff0055',
      highway: '#00f0ff',
      water: '#090e1c',
      waterLabel: '#00f0ff',
      transit: '#fcee0a',
    },
    dark: {
      land: '#120818',
      label: '#ff2a6d',
      labelStroke: '#050208',
      park: '#0f1324',
      road: '#8f0030',
      roadStroke: '#07030a',
      arterial: '#ff0055',
      highway: '#00f0ff',
      water: '#060913',
      waterLabel: '#00b8c4',
      transit: '#fcee0a',
    },
  },
  {
    id: 'sheikah-slate',
    name: 'Sheikah Slate',
    description: 'Ancient Hyrule parchment terrain with glowing Sheikah-blue routes.',
    accent: '#29b6f6',
    preview: { land: '#d9cdb8', road: '#4a3f35', water: '#5c768d', accent: '#29b6f6' },
    light: {
      land: '#d9cdb8',
      label: '#3b3127',
      labelStroke: '#efe6d5',
      park: '#b8c49b',
      road: '#6e5e4f',
roadStroke: '#c4b69e',
arterial: '#4a3f35',
highway: '#29b6f6',
water: '#5c768d',
waterLabel: '#d9ebf7',
transit: '#ff7043',
},
dark: {
land: '#26211b',
label: '#e6dac3',
labelStroke: '#14110e',
park: '#263022',
road: '#4a4035',
roadStroke: '#171410',
arterial: '#6e5f4f',
highway: '#29b6f6',
water: '#1e2c38',
waterLabel: '#81d4fa',
transit: '#ff7043',
},
},
{
id: 'animus-grid',
name: 'Animus Memory',
description: 'Sterile white simulation terrain with deep teal water and cyan highlights.',
accent: '#00e5ff',
preview: { land: '#eef3f5', road: '#cfd8dc', water: '#006064', accent: '#00e5ff' },
light: {
land: '#eef3f5',
label: '#37474f',
labelStroke: '#ffffff',
park: '#dce8e6',
road: '#cfd8dc',
roadStroke: '#b0bec5',
arterial: '#90a4ae',
highway: '#00bcd4',
water: '#006064',
waterLabel: '#84ffff',
transit: '#00e5ff',
},
dark: {
land: '#10181c',
label: '#b2ebf2',
labelStroke: '#070b0d',
park: '#122426',
road: '#263238',
roadStroke: '#0b1114',
arterial: '#37474f',
highway: '#00e5ff',
water: '#00363a',
waterLabel: '#4dd0e1',
transit: '#18ffff',
},
},
{
id: 'arcade-8bit',
name: '8-Bit Maze',
description: 'Classic arcade black backdrop with electric blue walls and yellow paths.',
accent: '#ffff00',
preview: { land: '#000000', road: '#1919a6', water: '#0a0a2e', accent: '#ffff00' },
light: {
land: '#050514',
label: '#ffffff',
labelStroke: '#000000',
park: '#0c2912',
road: '#1919a6',
roadStroke: '#3b3bff',
arterial: '#2929ff',
highway: '#ffff00',
water: '#0f0f3d',
waterLabel: '#6666ff',
transit: '#ff0055',
},
dark: {
land: '#000000',
label: '#ffff00',
labelStroke: '#000000',
park: '#071a0b',
road: '#1919a6',
roadStroke: '#2e2eff',
arterial: '#2424d6',
highway: '#ffff00',
water: '#0a0a2e',
waterLabel: '#4d4dff',
transit: '#ff0055',
},
},
// --- FAMOUS ART & HERITAGE ---
{
id: 'mondrian',
name: 'Mondrian Grid',
description: 'De Stijl primary color blocks with bold black grid lines on pure white.',
accent: '#d9251d',
preview: { land: '#ffffff', road: '#000000', water: '#1b4f9c', accent: '#d9251d' },
light: {
land: '#ffffff',
label: '#000000',
labelStroke: '#ffffff',
park: '#f7d117',
road: '#000000',
roadStroke: '#000000',
arterial: '#000000',
highway: '#d9251d',
water: '#1b4f9c',
waterLabel: '#ffffff',
transit: '#f7d117',
},
dark: {
land: '#141414',
label: '#ffffff',
labelStroke: '#000000',
park: '#d9b50b',
road: '#ffffff',
roadStroke: '#000000',
arterial: '#e5e5e5',
highway: '#d9251d',
water: '#1b4f9c',
waterLabel: '#ffffff',
transit: '#f7d117',
},
},
{
id: 'ndebele-heritage',
name: 'Ndebele Geometric',
description: 'Crisp chalk walls, bold black outlines, and vibrant South African earth tones.',
accent: '#d63629',
preview: { land: '#f8f8f6', road: '#111111', water: '#007a78', accent: '#f2a900' },
light: {
land: '#f8f8f6',
label: '#111111',
labelStroke: '#ffffff',
park: '#4c9a2a',
road: '#111111',
roadStroke: '#ffffff',
arterial: '#f2a900',
highway: '#d63629',
water: '#007a78',
waterLabel: '#ffffff',
transit: '#1d4ed8',
},
dark: {
land: '#171717',
label: '#f8f8f6',
labelStroke: '#000000',
park: '#2e6f18',
road: '#f8f8f6',
roadStroke: '#000000',
arterial: '#f2a900',
highway: '#d63629',
water: '#005e5c',
waterLabel: '#e0f7f6',
transit: '#3b82f6',
},
},
{
id: 'blueprint',
name: 'Architect Blueprint',
description: 'Prussian-blue drafting paper with crisp white technical street lines.',
accent: '#4dd0e1',
preview: { land: '#0f3866', road: '#ffffff', water: '#082140', accent: '#4dd0e1' },
light: {
land: '#154c8a',
label: '#ffffff',
labelStroke: '#0d3159',
park: '#1b5da6',
road: '#d9ecff',
roadStroke: '#0d3159',
arterial: '#ffffff',
highway: '#4dd0e1',
water: '#0b2b4f',
waterLabel: '#80deea',
transit: '#ffd54f',
},
dark: {
land: '#0f3866',
label: '#ffffff',
labelStroke: '#071d36',
park: '#13457d',
road: '#b3d7ff',
roadStroke: '#082140',
arterial: '#ffffff',
highway: '#4dd0e1',
water: '#082140',
waterLabel: '#4dd0e1',
transit: '#ffd54f',
},
},
{
id: 'ukiyo-e',
name: 'Ukiyo-e Woodblock',
description: 'Hokusai-inspired aged washi paper, Prussian-blue sea, and vermilion routes.',
accent: '#c93b2b',
preview: { land: '#f2e8d5', road: '#2b2b2b', water: '#1d4e6e', accent: '#c93b2b' },
light: {
land: '#f2e8d5',
label: '#2b2620',
labelStroke: '#f7f0e3',
park: '#9db089',
road: '#4a453e',
roadStroke: '#e6d8be',
arterial: '#2b2b2b',
highway: '#c93b2b',
water: '#1d4e6e',
waterLabel: '#e8eff5',
transit: '#d9822b',
},
dark: {
land: '#24201b',
label: '#f2e8d5',
labelStroke: '#12100d',
park: '#2f3d29',
road: '#5c5449',
roadStroke: '#171411',
arterial: '#8c8070',
highway: '#c93b2b',
water: '#13354d',
waterLabel: '#a3c6de',
transit: '#e09638',
},
},
{
id: 'bauhaus',
name: 'Bauhaus Studio',
description: 'Modernist warm paper, slate-charcoal streets, and terracotta highlights.',
accent: '#c84b31',
preview: { land: '#f4f1ea', road: '#222222', water: '#3d5a80', accent: '#c84b31' },
light: {
land: '#f4f1ea',
label: '#222222',
labelStroke: '#f4f1ea',
park: '#e0a82e',
road: '#4a4a4a',
roadStroke: '#e3dfd5',
arterial: '#222222',
highway: '#c84b31',
water: '#3d5a80',
waterLabel: '#f4f1ea',
transit: '#2a9d8f',
},
dark: {
land: '#1f1e1c',
label: '#f4f1ea',
labelStroke: '#121110',
park: '#b8861e',
road: '#474540',
roadStroke: '#141312',
arterial: '#737068',
highway: '#c84b31',
water: '#293e59',
waterLabel: '#cbd8e8',
transit: '#2a9d8f',
},
},
];
interface MapSkinContextValue {
mapSkin: MapSkinId;
setMapSkin: (skin: MapSkinId) => void;
}
const STORAGE_KEY = '@uthutho_map_skin';
const DEFAULT_SKIN: MapSkinId = 'san-andreas';
const MapSkinContext = createContext<MapSkinContextValue | undefined>(undefined);
export function MapSkinProvider({ children }: { children: React.ReactNode }) {
const [mapSkin, setMapSkinState] = useState(DEFAULT_SKIN);
const [preferenceLoaded, setPreferenceLoaded] = useState(false);
const userChangedBeforeLoad = useRef(false);
useEffect(() => {
let active = true;
AsyncStorage.getItem(STORAGE_KEY)
.then((savedSkin) => {
if (!active || userChangedBeforeLoad.current) return;
if (MAP_SKIN_OPTIONS.some((option) => option.id === savedSkin)) {
setMapSkinState(savedSkin as MapSkinId);
}
})
.catch((error) => {
console.error('Could not load the map skin preference:', error);
})
.finally(() => {
if (active) setPreferenceLoaded(true);
});
return () => {
active = false;
};
}, []);
useEffect(() => {
if (!preferenceLoaded) return;
AsyncStorage.setItem(STORAGE_KEY, mapSkin).catch((error) => {
console.error('Could not save the map skin preference:', error);
});
}, [mapSkin, preferenceLoaded]);
const setMapSkin = useCallback((skin: MapSkinId) => {
userChangedBeforeLoad.current = true;
setMapSkinState(skin);
}, []);
const value = useMemo(() => ({ mapSkin, setMapSkin }), [mapSkin, setMapSkin]);
return <MapSkinContext.Provider value={value}>{children}</MapSkinContext.Provider>;
}
export function useMapSkin() {
const context = useContext(MapSkinContext);
if (!context) {
throw new Error('useMapSkin must be used within a MapSkinProvider');
}
return context;
}