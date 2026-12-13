import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  StatusBar,
  ScrollView,
  BackHandler,
  Animated,
  Easing,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from 'expo-router';
import Svg, {
  Rect,
  Circle,
  Line,
  Path,
  G,
  Text as SvgText,
} from 'react-native-svg';
import RouteGameCanvas from '@/components/routes/RouteGameCanvas';
import RouteGameMetrics from '@/components/routes/RouteGameMetrics';
import { useGameRewardedAd } from '@/components/ads/useGameRewardedAd';
import { AppAlert as Alert } from '@/components/ui/AppAlert';


/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */

type ScreenState =
  | 'playing'
  | 'start'
  | 'levelIntro'
  | 'busted'
  | 'outOfFuel'
  | 'outOfTime'
  | 'refill'
  | 'finish';

type SoundTrackId = 'menu' | 'jazz' | 'lofi' | 'midnight' | 'rush';
const LEVEL_RIDE_TRACKS: SoundTrackId[] = ['jazz', 'lofi', 'midnight'];

const TRACK_LABELS: Record<SoundTrackId, string> = {
  menu: 'MENU CHILL',
  jazz: 'AFRICAN JAZZ',
  lofi: 'WARM LO-FI',
  midnight: 'MIDNIGHT DRIVE',
  rush: 'MORNING RUSH',
};

interface Point {
  x: number;
  y: number;
}

interface MazeCell {
  walls: [boolean, boolean, boolean, boolean]; // N, E, S, W
  visited: boolean;
}

interface CopEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // 0:N, 1:E, 2:S, 3:W
}

interface PassengerEntity {
  x: number;
  y: number;
  got: boolean;
  roleIndex: number;
  waving: boolean;
  fareAmount: number;
  bonusEarned: number;
}

interface BuildingTile {
  x: number;
  y: number;
  isGrassPatch: boolean;
  buildingIndex: number;
  seed: number;
}

interface PopupItem {
  id: number;
  text: string;
  x: number;
  y: number;
  age: number;
  color: string;
}

interface HeartItem {
  id: number;
  x: number;
  y: number;
  age: number;
}

interface LevelIntro {
  eyebrow: string;
  titleTop: string;
  titleHighlight: string;
  sub: string;
  bullets: string[];
}

interface LevelConfig {
  gridSize: number;
  passengerCount: number;
  gasCount: number;
  copCount: number;
  isRushMode: boolean;
  rushSeconds: number;
  intro: LevelIntro;
}

interface SavedGameProgress {
  level: number;
  cash: number;
  fuel: number;
  streak: number;
  bestStreak: number;
  caughtCount: number;
  bribeCount: number;
  updatedAt: string;
}

interface RouteBreakdown {
  baseFares: number;
  streakBonuses: number;
  rushBonus: number;
  settlementsPaid: number;
  fuelSpent: number;
  netEarned: number;
  pickupsCount: number;
  peakStreak: number;
}

interface PatrolDialogue {
  eyebrow: string;
  headlineTop: string;
  headlineHighlight: string;
  line: string;
  tag: string;
}

const PATROL_LINES: PatrolDialogue[] = [
  {
    eyebrow: 'METRO STOP · SUNNY SIDE',
    headlineTop: 'EISH, IT IS',
    headlineHighlight: 'HOT TODAY.',
    line: 'Eish, it is hot today. Some cool drink money would help the toyu go while we check your papers.',
    tag: 'COOL DRINK FUND',
  },
  {
    eyebrow: 'RANK APPROACH · CLEARANCE',
    headlineTop: 'SUN IS ON',
    headlineHighlight: 'THE ROOF.',
    line: 'Eish, it is hot today. A cold cooldrink on this shift would help the toyu go easier on you.',
    tag: 'SHADE & COOLDRINK',
  },
  {
    eyebrow: 'MAIN ROAD · CHECKPOINT',
    headlineTop: 'NO RUSH,',
    headlineHighlight: 'JUST HEAT.',
    line: 'Eish, it is hot today. Some cool drink money would help the toyu go — unless you were just testing the brakes?',
    tag: 'BRAKE TEST',
  },
  {
    eyebrow: 'CORNER STOP · LATE MORNING',
    headlineTop: 'TAR IS',
    headlineHighlight: 'MELTING.',
    line: 'Eish, it is hot today. Even the siren is sweating. Some cool drink money would help the toyu go.',
    tag: 'SIREN HEAT',
  },
];

const STORAGE_KEY = 'uthutho_route_runner_save_v1';

const DIRS = [
  { x: 0, y: -1, wall: 0, opp: 2 }, // 0: North
  { x: 1, y: 0, wall: 1, opp: 3 },  // 1: East
  { x: 0, y: 1, wall: 2, opp: 0 },  // 2: South
  { x: -1, y: 0, wall: 3, opp: 1 }, // 3: West
];

const SA_BUILDINGS = [
  'spaza',
  'bokaap',
  'rdp',
  'solar_house',
  'shisa_nyama',
  'barber',
  'takeaway',
  'cafe',
  'flats',
  'clinic',
  'school',
  'church',
  'taxi_rank',
  'hardware',
  'container',
  'park',
] as const;

type BuildingId = (typeof SA_BUILDINGS)[number];

const ROLE_LABELS = [
  'Driver',
  'Gaartjie',
  'Marshal',
  'Vendor',
  'Mama',
  'Learner',
] as const;

const PASSENGER_REWARD = 20;
const FUEL_COST_PER_PERCENT_BASE = 1;
const BRIBE_COST_BASE = 100;
const STREAK_BONUS_START = 2;
const COP_GRACE_STEPS = 7;
const COP_SPEED = 2.45;
const PLAYER_SPEED = 9.2;
const COP_MOVE_INTERVAL = 1.05;
const BOARDING_PAUSE_DURATION = 0.24;

/* ============================================================
   ANDROID HAPTICS & SOUND CONTROLLER
   (Plug in expo-av Audio.Sound tracks inside playSound/setTrack)
   ============================================================ */

class MobileFeedbackEngine {
  public sfxEnabled = true;
  public musicEnabled = true;
  public currentTrack: SoundTrackId | null = 'menu';
  private onTrackChange?: (track: SoundTrackId | null) => void;

  public setTrackChangeListener(cb?: (track: SoundTrackId | null) => void) {
    this.onTrackChange = cb;
  }

  public lockTrackForLevel(screenState: ScreenState, lvl: number) {
    let nextTrack: SoundTrackId | null = null;
    if (screenState === 'start') {
      nextTrack = 'menu';
    } else if (screenState !== 'levelIntro') {
      const safeLvl = Math.max(1, Math.floor(lvl || 1));
      nextTrack =
        safeLvl % 5 === 0
          ? 'rush'
          : LEVEL_RIDE_TRACKS[(safeLvl - 1) % LEVEL_RIDE_TRACKS.length];
    }
    if (this.currentTrack !== nextTrack) {
      this.currentTrack = nextTrack;
      this.onTrackChange?.(nextTrack);
    }
  }

  public cycleTrack() {
    const order: SoundTrackId[] = ['menu', ...LEVEL_RIDE_TRACKS, 'rush'];
    const currIdx = this.currentTrack ? order.indexOf(this.currentTrack) : 0;
    const nextTrack = order[(currIdx + 1) % order.length];
    this.currentTrack = nextTrack;
    this.onTrackChange?.(nextTrack);
  }

  public playMove() {
    if (!this.sfxEnabled) return;
    Haptics.selectionAsync().catch(() => {});
  }

  public playBlocked() {
    if (!this.sfxEnabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }

  public playPickup() {
    if (!this.sfxEnabled) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }

  public playPoliceWoopWoop() {
    if (!this.sfxEnabled) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  }

  public playRefill() {
    if (!this.sfxEnabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }

  public playLowFuel() {
    if (!this.sfxEnabled) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }

  public playRouteComplete() {
    if (!this.sfxEnabled) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }

  public playClick() {
    if (!this.sfxEnabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

const feedbackEngine = new MobileFeedbackEngine();

/* ============================================================
   ASYNC STORAGE HELPERS
   ============================================================ */

async function loadSavedProgress(): Promise<SavedGameProgress | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      level: Math.max(1, Math.floor(Number(parsed.level) || 1)),
      cash: Math.max(0, Math.floor(Number(parsed.cash) || 0)),
      fuel: Math.max(10, Math.min(100, Math.round(Number(parsed.fuel) || 100))),
      streak: Math.max(0, Math.floor(Number(parsed.streak) || 0)),
      bestStreak: Math.max(0, Math.floor(Number(parsed.bestStreak) || 0)),
      caughtCount: Math.max(0, Math.floor(Number(parsed.caughtCount) || 0)),
      bribeCount: Math.max(0, Math.floor(Number(parsed.bribeCount) || 0)),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function saveProgressToStorage(
  data: Omit<SavedGameProgress, 'updatedAt'>
): Promise<SavedGameProgress> {
  const payload: SavedGameProgress = {
    ...data,
    level: Math.max(1, Math.floor(data.level)),
    cash: Math.max(0, Math.floor(data.cash)),
    fuel: Math.max(0, Math.min(100, Math.round(data.fuel))),
    streak: Math.max(0, Math.floor(data.streak)),
    bestStreak: Math.max(0, Math.floor(data.bestStreak)),
    caughtCount: Math.max(0, Math.floor(data.caughtCount)),
    bribeCount: Math.max(0, Math.floor(data.bribeCount)),
    updatedAt: new Date().toISOString(),
  };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage error
  }
  return payload;
}

async function clearSavedProgress(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

/* ============================================================
   LEVEL CONFIG & MAZE PATHFINDING HELPERS
   ============================================================ */

function computeRushSeconds(gridSize: number, level: number): number {
  const base = gridSize <= 5 ? 22 : gridSize <= 7 ? 28 : gridSize <= 9 ? 34 : 40;
  const cycleBonus = Math.min(8, Math.floor(level / 5) * 2);
  return base + cycleBonus;
}

function getLevelConfig(lvl: number): LevelConfig {
  const safeLvl = Math.max(1, Math.floor(lvl || 1));
  const isRushMode = safeLvl % 5 === 0;

  if (safeLvl === 1) {
    return {
      gridSize: 5,
      passengerCount: 1,
      gasCount: 0,
      copCount: 0,
      isRushMode: false,
      rushSeconds: 0,
      intro: {
        eyebrow: 'ROUTE 01 · SUNSET CRUISE',
        titleTop: "LET'S",
        titleHighlight: 'DRIVE.',
        sub: 'Pick up your first commuter waving at the stop and follow the route home.',
        bullets: [
          'Tap a maze tile to drive there along the streets, or swipe / use the D-pad.',
          'Follow the #1EA2B1 dashed route to the commuter, then the rank flag.',
          'Your route progress and fare wallet save automatically.',
        ],
      },
    };
  }

  if (safeLvl === 2) {
    return {
      gridSize: 5,
      passengerCount: 2,
      gasCount: 1,
      copCount: 0,
      isRushMode: false,
      rushSeconds: 0,
      intro: {
        eyebrow: 'ROUTE 02 · MORNING FARES & PETROL',
        titleTop: 'PICK UP',
        titleHighlight: 'COMMUTERS.',
        sub: 'Each commuter adds +R20, and a petrol stop sits nearby if you need a top-up.',
        bullets: [
          'Commuters wave and step at teal taxi stops along the route.',
          'Each tile uses 1% fuel — petrol stops are safe zones.',
          'Earn R20 per commuter.',
        ],
      },
    };
  }

  if (safeLvl === 3) {
    return {
      gridSize: 7,
      passengerCount: 2,
      gasCount: 2,
      copCount: 0,
      isRushMode: false,
      rushSeconds: 0,
      intro: {
        eyebrow: 'ROUTE 03 · EXTRA PETROL STOPS',
        titleTop: 'FILL',
        titleHighlight: 'YOUR TANK.',
        sub: 'Wider streets and two petrol stations to keep your run moving.',
        bullets: [
          'Each move costs 1% fuel; detour to safe zones anytime.',
          'Fuel starts at R1 per 1% and carries between routes.',
          'Chain on-route pickups to build your streak.',
        ],
      },
    };
  }

  if (safeLvl === 4) {
    return {
      gridSize: 7,
      passengerCount: 3,
      gasCount: 2,
      copCount: 1,
      isRushMode: false,
      rushSeconds: 0,
      intro: {
        eyebrow: 'ROUTE 04 · STREAKS & PATROL',
        titleTop: 'KEEP THE',
        titleHighlight: 'STREAK.',
        sub: 'A patrol van cruises the blocks while extra petrol stops stay ready.',
        bullets: [
          'Streak 2+ gives +R10 x (streak-1) bonus cash on-route.',
          'A patrol van cruises after your first few moves.',
          'Duck into petrol stops or start anytime for safety.',
        ],
      },
    };
  }

  const gridSize = Math.min(13, 7 + Math.floor((safeLvl - 3) / 2) * 2);
  const passengerCount = Math.min(6, 2 + Math.floor((safeLvl - 2) / 2));
  const gasCount = Math.min(4, 2 + Math.floor(safeLvl / 4));
  const copCount = safeLvl >= 4 ? Math.min(2, 1 + Math.floor((safeLvl - 4) / 4)) : 0;
  const rushSeconds = isRushMode ? computeRushSeconds(gridSize, safeLvl) : 0;

  return {
    gridSize,
    passengerCount,
    gasCount,
    copCount,
    isRushMode,
    rushSeconds,
    intro: {
      eyebrow: isRushMode
        ? `ROUTE ${String(safeLvl).padStart(2, '0')} · RUSH MODE`
        : `ROUTE ${String(safeLvl).padStart(2, '0')}`,
      titleTop: isRushMode ? 'BEAT THE' : 'KEEP',
      titleHighlight: isRushMode ? 'CLOCK!' : 'CRUISING.',
      sub: isRushMode
        ? `Timer locked at ${rushSeconds}s! Reach the rank flag before time runs out with ${gasCount} petrol stops on the street.`
        : `Larger block with ${gasCount} petrol stops and ${copCount} patrol van${copCount === 1 ? '' : 's'}.`,
      bullets: isRushMode
        ? [
            `Locked timer: ${rushSeconds} seconds to reach the rank flag.`,
            `${gasCount} petrol stops available as safe zones & fuel top-ups.`,
            'Pick up commuters along the route for extra cash & streak.',
          ]
        : [
            'Follow the route to each commuter, then the rank flag.',
            `Safe zones: ${gasCount} petrol stops and the start point.`,
            'Keep your streak warm!',
          ],
    },
  };
}

function hashSeed(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function posKey(x: number, y: number): string {
  return `${x},${y}`;
}

function canMoveCell(
  maze: MazeCell[][],
  gridSize: number,
  x: number,
  y: number,
  dirIdx: number
): boolean {
  if (!maze || !maze[y] || !maze[y][x]) return false;
  const d = DIRS[dirIdx];
  if (!d) return false;
  const nx = x + d.x;
  const ny = y + d.y;
  if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) return false;
  return !maze[y][x].walls[dirIdx];
}

function findShortestPath(maze: MazeCell[][], gridSize: number, a: Point, b: Point): Point[] {
  if (!maze.length || !maze[0]?.length) return [];
  const queue: Point[][] = [[a]];
  const visited = new Set<string>([posKey(a.x, a.y)]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const curr = path[path.length - 1];
    if (curr.x === b.x && curr.y === b.y) return path;

    for (let i = 0; i < 4; i++) {
      if (!canMoveCell(maze, gridSize, curr.x, curr.y, i)) continue;
      const nx = curr.x + DIRS[i].x;
      const ny = curr.y + DIRS[i].y;
      const k = posKey(nx, ny);
      if (visited.has(k)) continue;
      visited.add(k);
      queue.push([...path, { x: nx, y: ny }]);
    }
  }
  return [];
}

function computeNextSegment(
  maze: MazeCell[][],
  gridSize: number,
  player: Point,
  passengers: PassengerEntity[]
): Point[] {
  const finish: Point = { x: gridSize - 1, y: gridSize - 1 };
  const remaining = passengers.filter((p) => !p.got);

  if (remaining.length > 0) {
    let bestPath: Point[] | null = null;
    let bestLen = Infinity;
    for (const p of remaining) {
      const path = findShortestPath(maze, gridSize, player, { x: p.x, y: p.y });
      if (path.length > 0 && path.length < bestLen) {
        bestLen = path.length;
        bestPath = path;
      }
    }
    if (bestPath && bestPath.length > 1) return bestPath;
  }

  const toFinish = findShortestPath(maze, gridSize, player, finish);
  return toFinish.length > 1 ? toFinish : [finish];
}

/* ============================================================
   CUSTOM VECTOR ICONS (REACT-NATIVE-SVG)
   ============================================================ */

const FlameVectorIcon: React.FC<{
  size?: number;
  color?: string;
  rotation?: number;
  scale?: number;
  yOffset?: number;
}> = ({ size = 16, color = '#1ea2b1', rotation = 0, scale = 1, yOffset = 0 }) => (
  <View
    style={{
      transform: [
        { translateY: yOffset },
        { rotate: `${rotation}deg` },
        { scale },
      ],
    }}
  >
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12.6 2.5C12.8 6.4 9.8 8.4 8.2 10.6C6.9 12.4 7.1 14.9 8.8 16.4C8.4 14.6 9.3 13 10.8 12C10.5 14.5 11.9 16.2 14.1 16.5C15.9 16.7 17.2 15.3 17.2 13.4C17.2 10.2 14.5 7.4 12.6 2.5Z"
        fill={color}
      />
      <Path
        d="M12 21.5C16.1 21.5 19.2 18.6 19.2 14.6C19.2 10.1 15.3 6.2 12.4 2.5C12.5 5.9 10.3 8.1 8.6 10.3C6.6 12.8 6.5 16.7 8.9 19.2C9.8 20.1 10.9 20.7 12 21.5Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  </View>
);

const PumpVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = '#1ea2b1',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={4} y={4} width={10} height={16} rx={2} stroke={color} strokeWidth={2} />
    <Rect x={6.5} y={7} width={5} height={4} rx={1} fill={color} />
    <Path
      d="M14 9H16.5C17.6 9 18.5 9.9 18.5 11V16.5C18.5 17.3 19.2 18 20 18C20.8 18 21.5 17.3 21.5 16.5V7.5L19 5"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const PatrolVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 26,
  color = '#1ea2b1',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3} y={10} width={18} height={7} rx={2.5} stroke={color} strokeWidth={2} />
    <Path d="M6 10L8.5 6H15.5L18 10" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    <Rect x={10} y={3.5} width={4} height={2.5} rx={1} fill={color} />
    <Circle cx={7.5} cy={17.5} r={2} fill={color} />
    <Circle cx={16.5} cy={17.5} r={2} fill={color} />
  </Svg>
);

const ClockLockVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = '#1ea2b1',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={8.5} stroke={color} strokeWidth={2} />
    <Path
      d="M12 7.5V12L15.2 13.8"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const TrophyVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 15,
  color = '#000000',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z"
      stroke={color}
      strokeWidth={2.2}
      strokeLinejoin="round"
    />
    <Path d="M12 15V19M8 20H16" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Path d="M7 6H4.5C4.5 9 6 10.5 7 10.5" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    <Path d="M17 6H19.5C19.5 9 18 10.5 17 10.5" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>
);

const SettingsGearIcon: React.FC<{ color?: string }> = ({ color = '#1ea2b1' }) => (
  <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={3.2} stroke={color} strokeWidth={2} />
    <Path
      d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CloseXIcon: React.FC = () => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 6L18 18M18 6L6 18"
      stroke="#ffffff"
      strokeWidth={2.2}
      strokeLinecap="round"
    />
  </Svg>
);

/* ============================================================
   FOCAL METRICS: LIQUID FUEL & BURNING STREAK
   ============================================================ */

const LiquidFuelChip: React.FC<{ fuel: number; clock: number }> = ({ fuel, clock }) => {
  const clamped = Math.max(0, Math.min(100, fuel));
  const isCritical = clamped <= 20;
  const isLow = clamped <= 40 && !isCritical;
  const liquidColor = isCritical ? '#ff6b72' : isLow ? '#f59e0b' : '#1ea2b1';
  const waveShift = Math.sin(clock * 4.5) * 3;

  return (
    <View
      style={[
        styles.heroMetricCard,
        styles.liquidFuelCard,
        { borderColor: liquidColor },
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: `${clamped}%`,
          backgroundColor: liquidColor,
          opacity: 0.25,
        }}
      >
        <Svg
          viewBox="0 0 120 14"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            top: -5,
            left: -4,
            right: -4,
            height: 8,
            transform: [{ translateX: waveShift }],
          }}
        >
          <Path
            d="M0,7 Q15,1 30,7 T60,7 T90,7 T120,7 L120,14 L0,14 Z"
            fill={liquidColor}
            fillOpacity={0.85}
          />
        </Svg>
      </View>

      <Text style={styles.heroMetricLabel}>FUEL</Text>
      <Text
        style={[
          styles.heroMetricValue,
          { color: isCritical ? '#ff858b' : isLow ? '#fbbf24' : '#ffffff' },
        ]}
      >
        {clamped}%
      </Text>
    </View>
  );
};

const BurningStreakChip: React.FC<{
  streak: number;
  popping: boolean;
  clock: number;
}> = ({ streak, popping, clock }) => {
  const intensity = Math.min(1, Math.max(0, (streak - 1) / 5));
  const isBurning = streak >= 2;
  const pulseScale = isBurning
    ? 1 + Math.sin(clock * (7 + intensity * 7)) * (0.02 + intensity * 0.03)
    : 1;
  const flameFlicker = isBurning
    ? Math.sin(clock * (11 + intensity * 8)) * (8 + intensity * 12)
    : 0;
  const flameScale = isBurning
    ? 1 + Math.abs(Math.cos(clock * 9)) * (0.14 + intensity * 0.18)
    : 1;

  return (
    <View
      style={[
        styles.heroMetricCard,
        isBurning && styles.streakFireActive,
        {
          transform: [{ scale: popping ? pulseScale * 1.1 : pulseScale }],
        },
      ]}
    >
      <Text style={styles.heroMetricLabel}>
        {streak >= 4 ? 'BLAZING' : isBurning ? 'BURNING' : 'STREAK'}
      </Text>
      <View style={styles.streakValueRow}>
        <FlameVectorIcon
          size={16}
          color={streak >= 3 ? '#fde047' : isBurning ? '#1ea2b1' : '#777777'}
          rotation={flameFlicker}
          scale={flameScale}
          yOffset={isBurning ? -Math.abs(Math.sin(clock * 10)) * 1.5 : 0}
        />
        <Text
          style={[
            styles.heroMetricValue,
            { color: streak >= 3 ? '#fde047' : isBurning ? '#67e8f9' : '#ffffff' },
          ]}
        >
          {streak}
        </Text>
      </View>
    </View>
  );
};

/* ============================================================
   SVG BOARD ENTITIES
   ============================================================ */

const GrassTileSvg: React.FC<{ px: number; py: number; s: number; seed: number }> = React.memo(
  ({ px, py, s, seed }) => (
    <G>
      <Rect
        x={px + 1}
        y={py + 1}
        width={s - 2}
        height={s - 2}
        rx={6}
        fill="#132522"
        stroke="#1e3d37"
        strokeWidth={1}
      />
      <Circle cx={px + s * 0.28} cy={py + s * 0.3} r={s * 0.13} fill="#1ea2b1" fillOpacity={0.22} />
      <Circle cx={px + s * 0.72} cy={py + s * 0.7} r={s * 0.15} fill="#1ea2b1" fillOpacity={0.16} />
      {seed > 0.45 && (
        <Circle cx={px + s * 0.3} cy={py + s * 0.78} r={s * 0.04} fill="#1ea2b1" fillOpacity={0.55} />
      )}
    </G>
  )
);

const SABuildingSvg: React.FC<{
  px: number;
  py: number;
  s: number;
  typeId: BuildingId;
}> = React.memo(({ px, py, s, typeId }) => {
  const pad = Math.max(1, s * 0.04);
  const x = px + pad;
  const y = py + pad;
  const w = s - pad * 2;
  const h = s - pad * 2;
  const lw = Math.max(1.1, s * 0.026);

  return (
    <G>
      <Rect x={x} y={y} width={w} height={h} rx={6} fill="#111111" stroke="#222222" strokeWidth={lw} />
      {typeId === 'spaza' && (
        <G>
          {['#1ea2b1', '#147a86', '#26c2d4', '#1ea2b1', '#0f5c66'].map((col, idx) => {
            const sw = (w * 0.84) / 5;
            return (
              <Rect
                key={idx}
                x={x + w * 0.08 + idx * sw}
                y={y + h * 0.68}
                width={sw}
                height={h * 0.2}
                fill={col}
              />
            );
          })}
        </G>
      )}
      {typeId === 'bokaap' && (
        <G>
          <Rect x={x + 2} y={y + 2} width={w * 0.46} height={h - 4} rx={3} fill="#162e32" />
          <Rect x={x + w * 0.5} y={y + 2} width={w * 0.46} height={h - 4} rx={3} fill="#1a1a1f" />
        </G>
      )}
      {typeId === 'solar_house' && (
        <Rect
          x={x + w * 0.46}
          y={y + h * 0.22}
          width={w * 0.36}
          height={h * 0.38}
          rx={2}
          fill="#1ea2b1"
          fillOpacity={0.35}
          stroke="#1ea2b1"
          strokeOpacity={0.6}
          strokeWidth={1}
        />
      )}
      {typeId !== 'spaza' && typeId !== 'bokaap' && typeId !== 'solar_house' && (
        <Rect
          x={x + w * 0.22}
          y={y + h * 0.26}
          width={w * 0.56}
          height={h * 0.48}
          rx={3}
          fill="#1a1a1a"
        />
      )}
    </G>
  );
});

const QuantumTaxiSvg: React.FC<{
  cx: number;
  cy: number;
  size: number;
  facing: number;
  isMoving: boolean;
  clock: number;
}> = ({ cx, cy, size, facing, isMoving, clock }) => {
  const deg = facing === 1 ? 0 : facing === 2 ? 90 : facing === 3 ? 180 : -90;
  const w = size * 1.12;
  const h = size * 0.72;
  const lw = Math.max(1.2, size * 0.03);
  const puffPhase = (clock * (isMoving ? 4.5 : 1.5)) % 1;
  const bob = isMoving ? Math.sin(clock * 28) * 1.2 : Math.sin(clock * 5) * 0.4;

  return (
    <G transform={`translate(${cx}, ${cy + bob}) rotate(${deg})`}>
      {isMoving && (
        <Circle
          cx={-w * 0.56 - puffPhase * size * 0.28}
          cy={h * 0.18}
          r={size * (0.06 + puffPhase * 0.08)}
          fill="#1ea2b1"
          fillOpacity={(1 - puffPhase) * 0.45}
        />
      )}
      <Rect
        x={-w * 0.48}
        y={-h * 0.46}
        width={w * 0.96}
        height={h * 0.92}
        rx={h * 0.22}
        fill="#ffffff"
        stroke="#1ea2b1"
        strokeWidth={lw}
      />
      <Rect x={-w * 0.4} y={-h * 0.44} width={w * 0.64} height={h * 0.11} fill="#1ea2b1" />
      <Rect x={-w * 0.4} y={h * 0.33} width={w * 0.64} height={h * 0.11} fill="#1ea2b1" />
      <Rect x={w * 0.18} y={-h * 0.34} width={w * 0.2} height={h * 0.68} rx={3} fill="#222222" />
      <Rect
        x={w * 0.02}
        y={-h * 0.14}
        width={w * 0.1}
        height={h * 0.28}
        rx={2}
        fill="#1ea2b1"
      />
    </G>
  );
};

const PoliceVanSvg: React.FC<{
  cx: number;
  cy: number;
  size: number;
  facing: number;
  clock: number;
}> = ({ cx, cy, size, facing, clock }) => {
  const deg = facing === 1 ? 0 : facing === 2 ? 90 : facing === 3 ? 180 : -90;
  const w = size * 1.05;
  const h = size * 0.68;
  const lw = Math.max(1.2, size * 0.03);
  const sirenPhase = Math.floor(clock * 7) % 2 === 0;

  return (
    <G transform={`translate(${cx}, ${cy}) rotate(${deg})`}>
      <Rect
        x={-w * 0.48}
        y={-h * 0.45}
        width={w * 0.96}
        height={h * 0.9}
        rx={h * 0.2}
        fill="#e5ebf2"
        stroke="#000000"
        strokeWidth={lw}
      />
      <Rect x={-w * 0.42} y={-h * 0.44} width={w * 0.72} height={h * 0.08} fill="#1e40af" />
      <Rect x={-w * 0.42} y={h * 0.36} width={w * 0.72} height={h * 0.08} fill="#1e40af" />
      <Rect
        x={-w * 0.04}
        y={-h * 0.26}
        width={w * 0.1}
        height={h * 0.24}
        fill={sirenPhase ? '#ff5d62' : '#4d9bff'}
      />
      <Rect
        x={-w * 0.04}
        y={0}
        width={w * 0.1}
        height={h * 0.24}
        fill={sirenPhase ? '#4d9bff' : '#ff5d62'}
      />
    </G>
  );
};

const CommuterStopSvg: React.FC<{
  cx: number;
  cy: number;
  s: number;
  roleIndex: number;
  clock: number;
}> = ({ cx, cy, s, roleIndex, clock }) => {
  const lw = Math.max(1.1, s * 0.025);
  const sw = s * 0.44;
  const sh = s * 0.24;
  const gentleHop = Math.abs(Math.sin(clock * 5.2 + roleIndex)) * s * 0.035;
  const waveDeg = -25 + Math.sin(clock * 8 + roleIndex) * 24;

  return (
    <G>
      <G transform={`translate(${cx}, ${cy - s * 0.18})`}>
        <Rect
          x={-sw / 2}
          y={-sh / 2}
          width={sw}
          height={sh}
          rx={3}
          fill="#1ea2b1"
          stroke="#000000"
          strokeWidth={lw}
        />
      </G>
      <G transform={`translate(${cx + s * 0.08}, ${cy + s * 0.06 - gentleHop})`}>
        <Circle
          cx={0}
          cy={s * 0.03}
          r={s * 0.12}
          fill="#1ea2b1"
          stroke="#000000"
          strokeWidth={lw}
        />
        <G transform={`translate(${s * 0.14}, ${-s * 0.02}) rotate(${waveDeg})`}>
          <Rect
            x={0}
            y={-s * 0.16}
            width={s * 0.06}
            height={s * 0.16}
            rx={2}
            fill="#8d5b3c"
            stroke="#000000"
            strokeWidth={lw}
          />
        </G>
        <Circle cx={0} cy={-s * 0.08} r={s * 0.11} fill="#8d5b3c" stroke="#000000" strokeWidth={lw} />
      </G>
      <SvgText
        x={cx}
        y={cy - s * 0.36}
        fill="#1ea2b1"
        fontSize={Math.max(8, s * 0.17)}
        fontWeight="900"
        textAnchor="middle"
      >
        +R20
      </SvgText>
    </G>
  );
};

const FuelStationSvg: React.FC<{
  cx: number;
  cy: number;
  s: number;
  clock: number;
}> = ({ cx, cy, s, clock }) => {
  const w = s * 0.66;
  const h = s * 0.56;
  const lw = Math.max(1.2, s * 0.028);
  const pulse = Math.floor(clock * 3) % 2 === 1;

  return (
    <G transform={`translate(${cx}, ${cy})`}>
      <Rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={6}
        fill="#111111"
        stroke="#1ea2b1"
        strokeWidth={pulse ? lw * 1.3 : lw}
      />
      <Line
        x1={-w * 0.16}
        y1={-h * 0.22}
        x2={w * 0.16}
        y2={-h * 0.22}
        stroke="#1ea2b1"
        strokeWidth={Math.max(1.8, s * 0.04)}
        strokeLinecap="round"
      />
      <Line
        x1={0}
        y1={-h * 0.38}
        x2={0}
        y2={-h * 0.06}
        stroke="#1ea2b1"
        strokeWidth={Math.max(1.8, s * 0.04)}
        strokeLinecap="round"
      />
      <SvgText
        x={0}
        y={s * 0.17}
        fill="#ffffff"
        fontSize={Math.max(7, s * 0.14)}
        fontWeight="900"
        textAnchor="middle"
      >
        GAS
      </SvgText>
    </G>
  );
};

/* ============================================================
   MAIN ANDROID SCREEN COMPONENT
   ============================================================ */

export default function UthuthoRouteRunnerScreen() {
  const navigation = useNavigation();
  const [savedProgress, setSavedProgress] = useState<SavedGameProgress | null>(null);
  const [screen, setScreen] = useState<ScreenState>('start');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [level, setLevel] = useState<number>(1);
  const [fuel, setFuel] = useState<number>(100);
  const [cash, setCash] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [rushTimeLeft, setRushTimeLeft] = useState<number>(0);
  const [isRushActive, setIsRushActive] = useState<boolean>(false);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [activeTrack, setActiveTrack] = useState<SoundTrackId | null>('menu');
  const [adBannerText, setAdBannerText] = useState<string | null>(null);
  const [streakPopping, setStreakPopping] = useState<boolean>(false);
  const [patrolQuote, setPatrolQuote] = useState<PatrolDialogue>(PATROL_LINES[0]);

  const handleRewardedAdError = useCallback((error: Error) => {
    console.error('Rewarded game ad failed:', error);
    setAdBannerText('Rewarded ad unavailable. Please try again later.');
    setTimeout(() => setAdBannerText(null), 3000);
  }, []);
  const {
    activeAction: adLoadingAction,
    adsAvailable,
    showRewardedAd: watchRewardedAd,
  } = useGameRewardedAd(handleRewardedAdError);

  const [routeBreakdown, setRouteBreakdown] = useState<RouteBreakdown>({
    baseFares: 0,
    streakBonuses: 0,
    rushBonus: 0,
    settlementsPaid: 0,
    fuelSpent: 0,
    netEarned: 0,
    pickupsCount: 0,
    peakStreak: 0,
  });

  const overlayScale = useRef(new Animated.Value(0.95)).current;

  useFocusEffect(
    useCallback(() => {
      const drawerNavigation = navigation.getParent();
      drawerNavigation?.setOptions({ swipeEnabled: false });
      return () => drawerNavigation?.setOptions({ swipeEnabled: true });
    }, [navigation])
  );

  useEffect(() => {
    Animated.spring(overlayScale, {
      toValue: 1,
      friction: 7,
      tension: 110,
      useNativeDriver: true,
    }).start();
  }, [screen, settingsOpen, overlayScale]);

  useEffect(() => {
    feedbackEngine.setTrackChangeListener((t) => setActiveTrack(t));
    return () => feedbackEngine.setTrackChangeListener(undefined);
  }, []);

  useEffect(() => {
    feedbackEngine.sfxEnabled = sfxOn;
  }, [sfxOn]);

  useEffect(() => {
    feedbackEngine.musicEnabled = musicOn;
  }, [musicOn]);

  useEffect(() => {
    feedbackEngine.lockTrackForLevel(screen, level);
  }, [screen, level]);

  // Handle Android Hardware Back Button cleanly
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [settingsOpen]);

  const simRef = useRef({
    gridSize: 5,
    maze: [] as MazeCell[][],
    route: [] as Point[],
    routeSet: new Set<string>(),
    segmentRoute: [] as Point[],
    player: { x: 0, y: 0 } as Point,
    playerVisual: { x: 0, y: 0 } as Point,
    playerFacing: 1,
    isTaxiMoving: false,
    cops: [] as CopEntity[],
    passengers: [] as PassengerEntity[],
    gasStations: [] as Point[],
    safeZoneSet: new Set<string>(),
    buildings: [] as BuildingTile[],
    roadTiles: [] as Point[],
    started: false,
    ended: false,
    steps: 0,
    level: 1,
    fuel: 100,
    cash: 0,
    streak: 0,
    bestStreak: 0,
    caughtCount: 0,
    bribeCount: 0,
    bribedCopIndex: -1,
    adUsedForBribe: false,
    adUsedForFuel: false,
    rushMode: false,
    rushTimeRemaining: 0,
    rushBonusUsed: false,
    routeBaseFares: 0,
    routeStreakBonuses: 0,
    routeSettlementsPaid: 0,
    routeFuelSpent: 0,
    routePickupsCount: 0,
    routePeakStreak: 0,
    boardingPause: 0,
    boardingHop: 0,
    copMoveTimer: 0,
    popups: [] as PopupItem[],
    hearts: [] as HeartItem[],
    nextFxId: 1,
    clock: 0,
  });

  // Load saved AsyncStorage progress on mount
  useEffect(() => {
    let mounted = true;
    loadSavedProgress().then((saved) => {
      if (!mounted || !saved) return;
      setSavedProgress(saved);
      const s = simRef.current;
      s.level = saved.level;
      s.cash = saved.cash;
      s.fuel = saved.fuel;
      s.streak = saved.streak;
      s.bestStreak = saved.bestStreak;
      s.caughtCount = saved.caughtCount;
      s.bribeCount = saved.bribeCount;
      setLevel(saved.level);
      setCash(saved.cash);
      setFuel(saved.fuel);
      setStreak(saved.streak);
      setBestStreak(saved.bestStreak);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const persistCurrentState = useCallback((overrideLevel?: number) => {
    const s = simRef.current;
    saveProgressToStorage({
      level: overrideLevel ?? s.level,
      cash: s.cash,
      fuel: s.fuel,
      streak: s.streak,
      bestStreak: s.bestStreak,
      caughtCount: s.caughtCount,
      bribeCount: s.bribeCount,
    }).then((saved) => {
      setSavedProgress(saved);
    });
  }, []);

  const triggerStreakPop = useCallback(() => {
    setStreakPopping(true);
    setTimeout(() => setStreakPopping(false), 320);
  }, []);

  const syncHudFromRef = useCallback(() => {
    const s = simRef.current;
    setLevel(s.level);
    setFuel(Math.round(s.fuel));
    setCash(s.cash);
    setStreak(s.streak);
    setBestStreak(s.bestStreak);
    setIsRushActive(s.rushMode);
    setRushTimeLeft(Math.max(0, Math.ceil(s.rushTimeRemaining)));
  }, []);

  const addPopup = useCallback((text: string, x: number, y: number, color = '#1ea2b1') => {
    const s = simRef.current;
    s.popups.push({ id: s.nextFxId++, text, x, y, age: 0, color });
  }, []);

  const addHeart = useCallback((x: number, y: number) => {
    const s = simRef.current;
    s.hearts.push({ id: s.nextFxId++, x, y, age: 0 });
  }, []);

  const currentFuelPrice = useCallback(() => {
    return FUEL_COST_PER_PERCENT_BASE + Math.floor((simRef.current.level - 1) / 2);
  }, []);

  const currentBribeCost = useCallback(() => {
    const s = simRef.current;
    return BRIBE_COST_BASE + s.bribeCount * 60 + Math.max(0, s.level - 3) * 20;
  }, []);

  /* ============================================================
     MAZE GENERATION & LEVEL SETUP
     ============================================================ */

  const generateMazeLevel = useCallback(
    (targetLevel: number, resetRunStats: boolean) => {
      const s = simRef.current;
      const safeLevel = Math.max(1, Math.floor(targetLevel || 1));
      const config = getLevelConfig(safeLevel);
      const gs = Math.max(3, Math.floor(config.gridSize || 5));
      s.gridSize = gs;
      s.level = safeLevel;
      s.rushMode = config.isRushMode;
      s.rushTimeRemaining = config.isRushMode ? config.rushSeconds : 0;
      s.rushBonusUsed = false;

      s.routeBaseFares = 0;
      s.routeStreakBonuses = 0;
      s.routeSettlementsPaid = 0;
      s.routeFuelSpent = 0;
      s.routePickupsCount = 0;
      s.routePeakStreak = s.streak;

      if (resetRunStats) {
        s.fuel = 100;
        s.cash = 0;
        s.streak = 0;
        s.bestStreak = 0;
        s.caughtCount = 0;
        s.bribeCount = 0;
      } else if (s.fuel <= 0) {
        s.fuel = 100;
      }

      const maze: MazeCell[][] = [];
      for (let y = 0; y < gs; y++) {
        const row: MazeCell[] = [];
        for (let x = 0; x < gs; x++) {
          row.push({ walls: [true, true, true, true], visited: false });
        }
        maze.push(row);
      }

      const stack: Point[] = [{ x: 0, y: 0 }];
      maze[0][0].visited = true;

      while (stack.length > 0) {
        const curr = stack[stack.length - 1];
        const options = DIRS.filter((d) => {
          const nx = curr.x + d.x;
          const ny = curr.y + d.y;
          return (
            nx >= 0 &&
            ny >= 0 &&
            nx < gs &&
            ny < gs &&
            maze[ny]?.[nx] &&
            !maze[ny][nx].visited
          );
        });

        if (options.length > 0) {
          const d = options[Math.floor(Math.random() * options.length)];
          const nx = curr.x + d.x;
          const ny = curr.y + d.y;
          maze[curr.y][curr.x].walls[d.wall] = false;
          maze[ny][nx].walls[d.opp] = false;
          maze[ny][nx].visited = true;
          stack.push({ x: nx, y: ny });
        } else {
          stack.pop();
        }
      }

      for (let y = 0; y < gs; y++) {
        for (let x = 0; x < gs; x++) {
          for (let d = 0; d < 2; d++) {
            const nx = x + DIRS[d].x;
            const ny = y + DIRS[d].y;
            if (
              nx >= 0 &&
              ny >= 0 &&
              nx < gs &&
              ny < gs &&
              maze[y]?.[x]?.walls[d] &&
              maze[ny]?.[nx] &&
              Math.random() < 0.14
            ) {
              maze[y][x].walls[d] = false;
              maze[ny][nx].walls[DIRS[d].opp] = false;
            }
          }
        }
      }

      const start: Point = { x: 0, y: 0 };
      const finish: Point = { x: gs - 1, y: gs - 1 };
      let route = findShortestPath(maze, gs, start, finish);

      if (route.length === 0) {
        for (let x = 0; x < gs - 1; x++) {
          maze[0][x].walls[1] = false;
          maze[0][x + 1].walls[3] = false;
        }
        for (let y = 0; y < gs - 1; y++) {
          maze[y][gs - 1].walls[2] = false;
          maze[y + 1][gs - 1].walls[0] = false;
        }
        route = findShortestPath(maze, gs, start, finish);
      }

      s.maze = maze;
      s.route = route;
      s.routeSet = new Set(route.map((p) => posKey(p.x, p.y)));
      s.player = { x: 0, y: 0 };
      s.playerVisual = { x: 0, y: 0 };
      s.playerFacing = 1;
      s.isTaxiMoving = false;

      const cops: CopEntity[] = [];
      let copAttempts = 0;
      while (cops.length < config.copCount && copAttempts < 500) {
        copAttempts++;
        const cx = Math.floor(Math.random() * gs);
        const cy = Math.floor(Math.random() * gs);
        if ((cx === 0 && cy === 0) || (cx === gs - 1 && cy === gs - 1)) continue;
        if (Math.abs(cx) + Math.abs(cy) < COP_GRACE_STEPS) continue;
        if (cops.some((c) => c.x === cx && c.y === cy)) continue;

        const openDirs = [0, 1, 2, 3].filter((i) => canMoveCell(maze, gs, cx, cy, i));
        const facing = openDirs.length ? openDirs[Math.floor(Math.random() * openDirs.length)] : 1;
        cops.push({ x: cx, y: cy, vx: cx, vy: cy, facing });
      }
      s.cops = cops;

      const passengers: PassengerEntity[] = [];
      if (config.passengerCount > 0 && route.length > 2) {
        for (let i = 0; i < config.passengerCount; i++) {
          let idx = Math.floor(((i + 1) * (route.length - 1)) / (config.passengerCount + 1));
          idx = Math.max(1, Math.min(route.length - 2, idx));
          const p = route[idx];
          if (!p || passengers.some((q) => q.x === p.x && q.y === p.y)) continue;
          passengers.push({
            x: p.x,
            y: p.y,
            got: false,
            roleIndex: (i + safeLevel) % 6,
            waving: true,
            fareAmount: PASSENGER_REWARD,
            bonusEarned: 0,
          });
        }
      }
      s.passengers = passengers;

      const gasStations: Point[] = [];
      let gasAttempts = 0;
      while (gasStations.length < config.gasCount && gasAttempts < 600) {
        gasAttempts++;
        const gx = Math.floor(Math.random() * gs);
        const gy = Math.floor(Math.random() * gs);
        if ((gx === 0 && gy === 0) || (gx === gs - 1 && gy === gs - 1)) continue;
        if (s.routeSet.has(posKey(gx, gy))) continue;
        if (gasStations.some((g) => g.x === gx && g.y === gy)) continue;
        if (passengers.some((p) => p.x === gx && p.y === gy)) continue;
        const reachable = [0, 1, 2, 3].some((i) => canMoveCell(maze, gs, gx, gy, i));
        if (!reachable) continue;
        gasStations.push({ x: gx, y: gy });
      }
      s.gasStations = gasStations;

      const safeZones = new Set<string>([posKey(0, 0)]);
      gasStations.forEach((g) => safeZones.add(posKey(g.x, g.y)));
      s.safeZoneSet = safeZones;

      const roads: Point[] = [];
      const bldgs: BuildingTile[] = [];
      for (let y = 0; y < gs; y++) {
        for (let x = 0; x < gs; x++) {
          const cellObj = maze[y]?.[x];
          const isOpen = cellObj ? [0, 1, 2, 3].some((i) => !cellObj.walls[i]) : false;
          if (isOpen) {
            roads.push({ x, y });
          } else {
            const h1 = hashSeed(x, y, 11);
            const h2 = hashSeed(x, y, 23);
            bldgs.push({
              x,
              y,
              isGrassPatch: h2 < 0.16,
              buildingIndex: Math.floor(h1 * SA_BUILDINGS.length) % SA_BUILDINGS.length,
              seed: h1,
            });
          }
        }
      }
      s.roadTiles = roads;
      s.buildings = bldgs;

      s.steps = 0;
      s.started = false;
      s.ended = false;
      s.adUsedForBribe = false;
      s.adUsedForFuel = false;
      s.bribedCopIndex = -1;
      s.copMoveTimer = 0;
      s.popups = [];
      s.hearts = [];
      s.boardingPause = 0;
      s.boardingHop = 0;
      s.segmentRoute = computeNextSegment(maze, gs, s.player, passengers);

      syncHudFromRef();
      persistCurrentState(safeLevel);
      feedbackEngine.lockTrackForLevel('levelIntro', safeLevel);
      setScreen('levelIntro');
    },
    [persistCurrentState, syncHudFromRef]
  );

  // Initialize decorative start background blocks
  useEffect(() => {
    const s = simRef.current;
    const gs = 5;
    s.gridSize = gs;
    s.maze = Array.from({ length: gs }, () =>
      Array.from({ length: gs }, () => ({ walls: [true, true, true, true], visited: false }))
    );
    const bldgs: BuildingTile[] = [];
    for (let y = 0; y < gs; y++) {
      for (let x = 0; x < gs; x++) {
        const h1 = hashSeed(x, y, 11);
        const h2 = hashSeed(x, y, 23);
        bldgs.push({
          x,
          y,
          isGrassPatch: h2 < 0.16,
          buildingIndex: Math.floor(h1 * SA_BUILDINGS.length) % SA_BUILDINGS.length,
          seed: h1,
        });
      }
    }
    s.buildings = bldgs;
  }, []);

  const handleFullReset = useCallback(() => {
    feedbackEngine.playClick();
    Alert.alert(
      'Reset Route Progress',
      'Reset saved route progress and fare wallet back to Route 01 (R0)?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            setSettingsOpen(false);
            await clearSavedProgress();
            setSavedProgress(null);

            const s = simRef.current;
            s.level = 1;
            s.cash = 0;
            s.fuel = 100;
            s.streak = 0;
            s.bestStreak = 0;
            s.caughtCount = 0;
            s.bribeCount = 0;
            s.rushMode = false;
            s.rushTimeRemaining = 0;
            s.started = false;
            s.ended = false;

            syncHudFromRef();
            generateMazeLevel(1, true);
          },
        },
      ]
    );
  }, [generateMazeLevel, syncHudFromRef]);

  /* ============================================================
     MOVEMENT, PICKUPS & PATROL / RUSH TIMER COLLISIONS
     ============================================================ */

  const handleRushExpired = useCallback(() => {
    const s = simRef.current;
    if (s.ended || !s.rushMode) return;
    s.ended = true;
    s.started = false;
    s.isTaxiMoving = false;
    s.rushTimeRemaining = 0;
    s.streak = 0;
    feedbackEngine.playLowFuel();
    syncHudFromRef();
    persistCurrentState();
    setScreen('outOfTime');
  }, [persistCurrentState, syncHudFromRef]);

  const handleCaught = useCallback(
    (copIdx: number) => {
      const s = simRef.current;
      if (s.ended || adBannerText || settingsOpen) return;
      if (s.safeZoneSet.has(posKey(s.player.x, s.player.y))) return;

      const quote = PATROL_LINES[s.caughtCount % PATROL_LINES.length];
      setPatrolQuote(quote);

      s.ended = true;
      s.started = false;
      s.isTaxiMoving = false;
      s.bribedCopIndex = copIdx;
      s.streak = 0;
      feedbackEngine.playPoliceWoopWoop();
      syncHudFromRef();
      persistCurrentState();
      setScreen('busted');
    },
    [adBannerText, persistCurrentState, settingsOpen, syncHudFromRef]
  );

  const movePlayer = useCallback(
    (dirIdx: number) => {
      const s = simRef.current;
      if (!s.started || s.ended || adBannerText || settingsOpen) return;
      if (s.boardingPause > 0) return;
      if (!canMoveCell(s.maze, s.gridSize, s.player.x, s.player.y, dirIdx)) {
        feedbackEngine.playBlocked();
        return;
      }

      feedbackEngine.playMove();
      s.fuel = Math.max(0, s.fuel - 1);
      s.routeFuelSpent += 1;

      if (s.fuel <= 0) {
        s.started = false;
        s.ended = true;
        s.isTaxiMoving = false;
        feedbackEngine.playLowFuel();
        syncHudFromRef();
        persistCurrentState();
        setScreen('outOfFuel');
        return;
      }

      const d = DIRS[dirIdx];
      s.player = { x: s.player.x + d.x, y: s.player.y + d.y };
      s.steps++;
      s.playerFacing = dirIdx;
      s.isTaxiMoving = true;

      const pk = posKey(s.player.x, s.player.y);
      const onRoute = s.routeSet.has(pk);

      if (!onRoute && !s.safeZoneSet.has(pk) && s.streak > 0) {
        addPopup('STREAK PAUSED', s.player.x, s.player.y, '#1ea2b1');
        s.streak = 0;
      }

      let pickedUp = false;
      for (const p of s.passengers) {
        if (!p.got && p.x === s.player.x && p.y === s.player.y) {
          p.got = true;
          pickedUp = true;
          s.routePickupsCount += 1;
          s.routeBaseFares += PASSENGER_REWARD;
          const roleName = ROLE_LABELS[p.roleIndex % ROLE_LABELS.length];

          if (onRoute) {
            s.streak++;
            if (s.streak > s.bestStreak) s.bestStreak = s.streak;
            if (s.streak > s.routePeakStreak) s.routePeakStreak = s.streak;
            const bonus = s.streak >= STREAK_BONUS_START ? (s.streak - 1) * 10 : 0;
            p.bonusEarned = bonus;
            s.routeStreakBonuses += bonus;
            const total = PASSENGER_REWARD + bonus;
            s.cash += total;
            feedbackEngine.playPickup();

            if (bonus > 0) {
              addPopup(`+R${total} x${s.streak}`, s.player.x, s.player.y, '#1ea2b1');
            } else {
              addPopup(`${roleName} +R${total}`, s.player.x, s.player.y, '#1ea2b1');
            }
            triggerStreakPop();
          } else {
            s.cash += PASSENGER_REWARD;
            s.streak = 0;
            feedbackEngine.playPickup();
            addPopup(`${roleName} +R${PASSENGER_REWARD}`, s.player.x, s.player.y, '#1ea2b1');
          }

          s.boardingPause = BOARDING_PAUSE_DURATION;
          s.boardingHop = 1;
          addHeart(s.player.x, s.player.y);
        }
      }

      if (pickedUp) {
        s.segmentRoute = computeNextSegment(s.maze, s.gridSize, s.player, s.passengers);
        persistCurrentState();
      }

      if (s.gasStations.some((g) => g.x === s.player.x && g.y === s.player.y)) {
        s.started = false;
        s.ended = false;
        s.isTaxiMoving = false;
        feedbackEngine.playRefill();
        syncHudFromRef();
        persistCurrentState();
        setScreen('refill');
        return;
      }

      if (s.player.x === s.gridSize - 1 && s.player.y === s.gridSize - 1) {
        const rushBonus = s.rushMode ? 25 + Math.ceil(s.rushTimeRemaining) * 2 : 0;
        if (rushBonus > 0) {
          s.cash += rushBonus;
        }
        const netEarned = Math.max(
          0,
          s.routeBaseFares + s.routeStreakBonuses + rushBonus - s.routeSettlementsPaid
        );
        setRouteBreakdown({
          baseFares: s.routeBaseFares,
          streakBonuses: s.routeStreakBonuses,
          rushBonus,
          settlementsPaid: s.routeSettlementsPaid,
          fuelSpent: s.routeFuelSpent,
          netEarned,
          pickupsCount: s.routePickupsCount,
          peakStreak: Math.max(s.routePeakStreak, s.streak),
        });

        s.ended = true;
        s.started = false;
        s.isTaxiMoving = false;
        feedbackEngine.playRouteComplete();
        syncHudFromRef();
        persistCurrentState(s.level + 1);
        setScreen('finish');
        return;
      }

      syncHudFromRef();
    },
    [
      adBannerText,
      addHeart,
      addPopup,
      persistCurrentState,
      settingsOpen,
      syncHudFromRef,
      triggerStreakPop,
    ]
  );

  const movePlayerRef = useRef(movePlayer);
  movePlayerRef.current = movePlayer;
  const autoMovePathRef = useRef<Point[]>([]);
  const autoMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelAutoMove = useCallback(() => {
    if (autoMoveTimerRef.current) {
      clearTimeout(autoMoveTimerRef.current);
      autoMoveTimerRef.current = null;
    }
    autoMovePathRef.current = [];
  }, []);

  const handleManualMove = useCallback((direction: number) => {
    cancelAutoMove();
    movePlayerRef.current(direction);
  }, [cancelAutoMove]);

  const handleBoardTap = useCallback(
    (tap: Point, size: { width: number; height: number }) => {
      const state = simRef.current;
      if (
        !state.started ||
        state.ended ||
        screen !== 'playing' ||
        settingsOpen ||
        adBannerText ||
        size.width <= 0 ||
        size.height <= 0
      ) {
        return;
      }

      const worldSize = Math.max(120, Math.min(size.width, size.height));
      const cellSize = worldSize / state.gridSize;
      const offsetX = (size.width - worldSize) / 2;
      const offsetY = (size.height - worldSize) / 2;
      const target = {
        x: Math.floor((tap.x - offsetX) / cellSize),
        y: Math.floor((tap.y - offsetY) / cellSize),
      };
      if (
        target.x < 0 ||
        target.y < 0 ||
        target.x >= state.gridSize ||
        target.y >= state.gridSize
      ) {
        return;
      }

      const path = findShortestPath(state.maze, state.gridSize, state.player, target);
      if (path.length < 2) return;

      cancelAutoMove();
      autoMovePathRef.current = path.slice(1);

      const advanceAlongPath = () => {
        autoMoveTimerRef.current = null;
        const current = simRef.current;
        if (
          !current.started ||
          current.ended ||
          screen !== 'playing' ||
          settingsOpen ||
          adBannerText
        ) {
          cancelAutoMove();
          return;
        }
        if (current.boardingPause > 0) {
          autoMoveTimerRef.current = setTimeout(advanceAlongPath, 50);
          return;
        }

        const nextCell = autoMovePathRef.current[0];
        if (!nextCell) return;
        const direction = DIRS.findIndex(
          (dir) =>
            current.player.x + dir.x === nextCell.x &&
            current.player.y + dir.y === nextCell.y
        );
        if (direction < 0 || !canMoveCell(current.maze, current.gridSize, current.player.x, current.player.y, direction)) {
          cancelAutoMove();
          return;
        }

        const previousX = current.player.x;
        const previousY = current.player.y;
        movePlayerRef.current(direction);
        if (current.player.x === previousX && current.player.y === previousY) {
          cancelAutoMove();
          return;
        }
        autoMovePathRef.current.shift();
        if (autoMovePathRef.current.length > 0) {
          autoMoveTimerRef.current = setTimeout(advanceAlongPath, 150);
        }
      };

      advanceAlongPath();
    },
    [adBannerText, cancelAutoMove, screen, settingsOpen]
  );

  useEffect(() => {
    if (screen !== 'playing' || settingsOpen || adBannerText) {
      cancelAutoMove();
    }
  }, [adBannerText, cancelAutoMove, screen, settingsOpen]);

  useEffect(() => () => cancelAutoMove(), [cancelAutoMove]);

  /* ============================================================
     60FPS ANIMATION LOOP
     ============================================================ */

  useEffect(() => {
    let rafId: number;
    let lastTime = Date.now();

    const tick = () => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const s = simRef.current;
      s.clock += dt;

      if (s.started && !s.ended && !adBannerText && !settingsOpen && s.rushMode) {
        const prevSec = Math.ceil(s.rushTimeRemaining);
        s.rushTimeRemaining = Math.max(0, s.rushTimeRemaining - dt);
        const nextSec = Math.ceil(s.rushTimeRemaining);
        if (nextSec !== prevSec) {
          setRushTimeLeft(nextSec);
        }
        if (s.rushTimeRemaining <= 0) {
          handleRushExpired();
        }
      }

      if (s.boardingPause > 0) {
        s.boardingPause = Math.max(0, s.boardingPause - dt);
      }
      if (s.boardingHop > 0) {
        s.boardingHop = Math.max(0, s.boardingHop - dt / 0.4);
      }

      const pdx = s.player.x - s.playerVisual.x;
      const pdy = s.player.y - s.playerVisual.y;
      const pdist = Math.hypot(pdx, pdy);
      if (pdist > 0.002) {
        s.isTaxiMoving = true;
        const step = Math.min(pdist, PLAYER_SPEED * dt);
        s.playerVisual = {
          x: s.playerVisual.x + (pdx / pdist) * step,
          y: s.playerVisual.y + (pdy / pdist) * step,
        };
      } else {
        s.playerVisual = { ...s.player };
        s.isTaxiMoving = false;
      }

      if (s.started && !s.ended && !adBannerText && !settingsOpen && s.cops.length > 0) {
        for (const cop of s.cops) {
          const dx = cop.x - cop.vx;
          const dy = cop.y - cop.vy;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.01) {
            const step = Math.min(dist, COP_SPEED * dt);
            cop.vx += (dx / dist) * step;
            cop.vy += (dy / dist) * step;
          } else {
            cop.vx = cop.x;
            cop.vy = cop.y;
          }
        }

        const inGrace = s.steps < COP_GRACE_STEPS;
        const playerSafe = s.safeZoneSet.has(posKey(s.player.x, s.player.y));
        if (!inGrace && !playerSafe) {
          s.cops.forEach((cop, idx) => {
            if (Math.hypot(cop.vx - s.playerVisual.x, cop.vy - s.playerVisual.y) < 0.56) {
              handleCaught(idx);
            }
          });
        }

        s.copMoveTimer += dt;
        if (s.copMoveTimer >= COP_MOVE_INTERVAL) {
          s.copMoveTimer = 0;
          for (const cop of s.cops) {
            const openDirs = [0, 1, 2, 3].filter((i) =>
              canMoveCell(s.maze, s.gridSize, cop.x, cop.y, i)
            );
            if (openDirs.length === 0) continue;
            const rev = (cop.facing + 2) % 4;
            let cands = openDirs.filter((i) => i !== rev);
            if (cands.length === 0) cands = openDirs;

            let chosen = cands[0];
            if (cands.includes(cop.facing) && Math.random() < 0.65) {
              chosen = cop.facing;
            } else {
              const pdx2 = s.player.x - cop.x;
              const pdy2 = s.player.y - cop.y;
              let best = -Infinity;
              for (const dir of cands) {
                const score =
                  DIRS[dir].x * pdx2 + DIRS[dir].y * pdy2 + (Math.random() - 0.5) * 1.4;
                if (score > best) {
                  best = score;
                  chosen = dir;
                }
              }
            }
            cop.facing = chosen;
            cop.x += DIRS[chosen].x;
            cop.y += DIRS[chosen].y;
          }
        }
      }

      if (s.popups.length > 0) {
        s.popups.forEach((p) => (p.age += dt));
        s.popups = s.popups.filter((p) => p.age < 1.2);
      }
      if (s.hearts.length > 0) {
        s.hearts.forEach((h) => (h.age += dt));
        s.hearts = s.hearts.filter((h) => h.age < 0.9);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [adBannerText, handleCaught, handleRushExpired, settingsOpen]);

  /* ============================================================
     REWARDED AD & PIT-STOP HANDLERS (MOBILE AD SDK READY)
     ============================================================ */

  const runCosyPitStop = (message: string, onComplete: () => void) => {
    feedbackEngine.playRefill();
    setScreen('playing');
    setAdBannerText(message);
    setTimeout(() => {
      setAdBannerText(null);
      onComplete();
      syncHudFromRef();
      persistCurrentState();
    }, 1500);
  };

  const handleSettlePatrol = () => {
    const s = simRef.current;
    const cost = currentBribeCost();
    if (s.cash < cost) return;
    feedbackEngine.playClick();
    if (s.bribedCopIndex >= 0 && s.bribedCopIndex < s.cops.length) {
      s.cops.splice(s.bribedCopIndex, 1);
    }
    s.bribedCopIndex = -1;
    s.cash -= cost;
    s.bribeCount++;
    s.caughtCount++;
    s.routeSettlementsPaid += cost;
    addPopup(`COOL DRINK R${cost}`, s.player.x, s.player.y, '#1ea2b1');
    syncHudFromRef();
    persistCurrentState();
    setScreen('playing');
    s.started = true;
    s.ended = false;
  };

  const handleDetourPass = () => {
    const s = simRef.current;
    watchRewardedAd('detour', () => {
      s.adUsedForBribe = true;
      s.caughtCount++;
      if (s.bribedCopIndex >= 0 && s.bribedCopIndex < s.cops.length) {
        s.cops.splice(s.bribedCopIndex, 1);
      }
      s.bribedCopIndex = -1;
      runCosyPitStop('Cool drink sorted — toyu is cleared to roll.', () => {
        s.started = true;
        s.ended = false;
      });
    });
  };

  const handleRefillCash = () => {
    const s = simRef.current;
    const price = currentFuelPrice();
    const maxAffordable = Math.floor(Math.min(100 - s.fuel, s.cash / price));
    if (maxAffordable <= 0) return;
    feedbackEngine.playRefill();
    s.cash -= maxAffordable * price;
    s.fuel += maxAffordable;
    syncHudFromRef();
    persistCurrentState();
    setScreen('playing');
    s.started = true;
    s.ended = false;
  };

  const handleComplimentaryTopUp = () => {
    const s = simRef.current;
    watchRewardedAd('fuel', () => {
      s.adUsedForFuel = true;
      runCosyPitStop('Tank topped up to 100%.', () => {
        s.fuel = 100;
        s.started = true;
        s.ended = false;
      });
    });
  };

  const handleNeighbourSplash = () => {
    const s = simRef.current;
    runCosyPitStop('Neighbour shared a +45% fuel splash.', () => {
      s.fuel = Math.min(100, 45);
      s.started = true;
      s.ended = false;
    });
  };

  const handleExtraRushTime = () => {
    const s = simRef.current;
    watchRewardedAd('rush', () => {
      s.rushBonusUsed = true;
      runCosyPitStop('+12s locked onto Rush clock.', () => {
        s.rushTimeRemaining = 12;
        s.started = true;
        s.ended = false;
      });
    });
  };

  const handleWatchAdRefuelBeforeNextRound = () => {
    const s = simRef.current;
    const nextLvl = s.level + 1;
    watchRewardedAd('nextRoute', () => {
      runCosyPitStop('Ad spot complete — tank refueled to 100% for next route.', () => {
        s.fuel = 100;
        generateMazeLevel(nextLvl, false);
      });
    });
  };

  const s = simRef.current;
  const activeConfig = getLevelConfig(level);
  const fuelPrice = currentFuelPrice();
  const maxAffordableFuel = Math.floor(Math.min(100 - fuel, cash / fuelPrice));
  const bribeCost = currentBribeCost();

  const hasResumeProgress =
    savedProgress !== null && (savedProgress.level > 1 || savedProgress.cash > 0);

  const currentTrackLabel = !musicOn
    ? 'MUTED'
    : activeTrack
      ? TRACK_LABELS[activeTrack]
      : 'SILENT (INTRO)';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />

      <View style={styles.inner}>
        {/* CLEAN BRAND HEADER WITH SINGLE SETTINGS MODAL TRIGGER */}
        <View style={styles.topBrandingWrapper}>
          <View style={styles.logoContainer}>
            <View style={styles.logoTextRow}>
              <Text style={styles.logoText}>Uthutho</Text>
              <Text style={styles.logoDot}>.</Text>
            </View>
            <Text style={styles.moveSmarter}>MOVE SMARTER</Text>
          </View>

          <View style={styles.headerRightGroup}>
            <View style={[styles.routePill, isRushActive && styles.rushPill]}>
              <Text style={[styles.routePillText, isRushActive && styles.rushPillText]}>
                {isRushActive
                  ? `RUSH ${String(level).padStart(2, '0')} · ${rushTimeLeft}s`
                  : `ROUTE ${String(level).padStart(2, '0')}`}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.settingsTriggerBtn}
              onPress={() => {
                feedbackEngine.playClick();
                setSettingsOpen(true);
              }}
              accessibilityLabel="Open Settings"
            >
              <SettingsGearIcon color="#1ea2b1" />
              <Text style={styles.settingsTriggerLabel}>SETTINGS</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* PROMINENT THREE-PILLAR FOCUS BAR: FUEL, CASH, STREAK */}
        <RouteGameMetrics
          fuel={fuel}
          cash={cash}
          streak={streak}
          streakPopping={streakPopping}
          active={screen === 'playing' && !settingsOpen && !adBannerText}
        />

        {/* FRAMELESS STREET CANVAS WITH TOUCH PANRESPONDER */}
        <View style={styles.framelessCanvas}>
          <RouteGameCanvas
            animate={screen === 'playing' && !settingsOpen && !adBannerText}
            onMove={handleManualMove}
            onTap={handleBoardTap}
            renderFrame={({ width, height }) => {
              const s = simRef.current;
              const gs = s.gridSize;
              const worldSize = Math.max(120, Math.min(width, height));
              const cellSize = worldSize / gs;
              const ox = (width - worldSize) / 2;
              const oy = (height - worldSize) / 2;
              const hopOffset =
                s.boardingHop > 0 ? Math.sin((1 - s.boardingHop) * Math.PI) * cellSize * 0.3 : 0;
              const inGrace = s.steps < COP_GRACE_STEPS;
              const playerInSafe =
                s.safeZoneSet.has(posKey(s.player.x, s.player.y)) && !s.ended;
              const wallThickness = Math.max(2.5, cellSize * 0.085);

              return (
          <Svg
            width={width}
            height={height}
            viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
          >
            <Rect x={0} y={0} width={width} height={height} fill="#000000" />

            {/* Safe Zone Auras */}
            {Array.from(s.safeZoneSet).map((k) => {
              const [sx, sy] = k.split(',').map(Number);
              return (
                <Rect
                  key={`safe-${k}`}
                  x={ox + sx * cellSize}
                  y={oy + sy * cellSize}
                  width={cellSize}
                  height={cellSize}
                  fill="#10b981"
                  fillOpacity={0.13}
                />
              );
            })}

            {/* Paved Road Tiles */}
            {s.roadTiles.map((t) => (
              <Rect
                key={`road-${t.x}-${t.y}`}
                x={ox + t.x * cellSize}
                y={oy + t.y * cellSize}
                width={cellSize}
                height={cellSize}
                fill="#141416"
                stroke="#1f1f23"
                strokeWidth={1}
              />
            ))}

            {/* 16 South African Landmarks & Grass Patches */}
            {s.buildings.map((b) => {
              const px = ox + b.x * cellSize;
              const py = oy + b.y * cellSize;
              const bId = SA_BUILDINGS[b.buildingIndex];
              if (b.isGrassPatch) {
                return (
                  <GrassTileSvg
                    key={`bldg-${b.x}-${b.y}`}
                    px={px}
                    py={py}
                    s={cellSize}
                    seed={b.seed}
                  />
                );
              }
              return (
                <SABuildingSvg
                  key={`bldg-${b.x}-${b.y}`}
                  px={px}
                  py={py}
                  s={cellSize}
                  typeId={bId}
                />
              );
            })}

            {/* Maze Walls */}
            <G>
              {s.maze.map((row, y) =>
                row.map((c, x) => {
                  const px = ox + x * cellSize;
                  const py = oy + y * cellSize;
                  return (
                    <G key={`wall-${x}-${y}`}>
                      {c.walls[0] && (
                        <Line
                          x1={px}
                          y1={py}
                          x2={px + cellSize}
                          y2={py}
                          stroke="#1ea2b1"
                          strokeOpacity={0.8}
                          strokeWidth={wallThickness}
                          strokeLinecap="round"
                        />
                      )}
                      {c.walls[1] && (
                        <Line
                          x1={px + cellSize}
                          y1={py}
                          x2={px + cellSize}
                          y2={py + cellSize}
                          stroke="#1ea2b1"
                          strokeOpacity={0.8}
                          strokeWidth={wallThickness}
                          strokeLinecap="round"
                        />
                      )}
                      {c.walls[2] && (
                        <Line
                          x1={px}
                          y1={py + cellSize}
                          x2={px + cellSize}
                          y2={py + cellSize}
                          stroke="#1ea2b1"
                          strokeOpacity={0.8}
                          strokeWidth={wallThickness}
                          strokeLinecap="round"
                        />
                      )}
                      {c.walls[3] && (
                        <Line
                          x1={px}
                          y1={py}
                          x2={px}
                          y2={py + cellSize}
                          stroke="#1ea2b1"
                          strokeOpacity={0.8}
                          strokeWidth={wallThickness}
                          strokeLinecap="round"
                        />
                      )}
                    </G>
                  );
                })
              )}
            </G>

            {/* Active Teal Route Highlights & Dashed Path */}
            {s.segmentRoute.length >= 2 && (
              <G>
                {s.segmentRoute.map((p, idx) => (
                  <Rect
                    key={`rg-${idx}`}
                    x={ox + p.x * cellSize}
                    y={oy + p.y * cellSize}
                    width={cellSize}
                    height={cellSize}
                    fill="#1ea2b1"
                    fillOpacity={0.12}
                  />
                ))}
                <Path
                  d={s.segmentRoute
                    .map((p, idx) => {
                      const rx = ox + p.x * cellSize + cellSize / 2;
                      const ry = oy + p.y * cellSize + cellSize / 2;
                      return `${idx === 0 ? 'M' : 'L'} ${rx} ${ry}`;
                    })
                    .join(' ')}
                  stroke="#1ea2b1"
                  strokeOpacity={0.92}
                  strokeWidth={Math.max(2, cellSize * 0.075)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={`${cellSize * 0.15}, ${cellSize * 0.18}`}
                  fill="none"
                />
                {(() => {
                  const end = s.segmentRoute[s.segmentRoute.length - 1];
                  const ex = ox + end.x * cellSize + cellSize / 2;
                  const ey = oy + end.y * cellSize + cellSize / 2;
                  return (
                    <G>
                      <Circle cx={ex} cy={ey} r={cellSize * 0.2} fill="#1ea2b1" fillOpacity={0.35} />
                      <Circle cx={ex} cy={ey} r={cellSize * 0.11} fill="#1ea2b1" />
                    </G>
                  );
                })()}
              </G>
            )}

            {/* Start Marker */}
            <G>
              <Circle
                cx={ox + cellSize / 2}
                cy={oy + cellSize / 2}
                r={cellSize * 0.26}
                stroke="#10b981"
                strokeOpacity={0.75}
                strokeWidth={Math.max(1.5, cellSize * 0.04)}
                fill="#10b981"
                fillOpacity={0.16}
              />
              <Circle
                cx={ox + cellSize / 2}
                cy={oy + cellSize / 2}
                r={cellSize * 0.1}
                fill="#10b981"
              />
            </G>

            {/* Commuters at Taxi Stops */}
            {s.passengers.map((p, idx) => {
              if (p.got) return null;
              const cx = ox + p.x * cellSize + cellSize / 2;
              const cy = oy + p.y * cellSize + cellSize / 2;
              return (
                <CommuterStopSvg
                  key={`pass-${idx}`}
                  cx={cx}
                  cy={cy}
                  s={cellSize}
                  roleIndex={p.roleIndex}
                  clock={s.clock}
                />
              );
            })}

            {/* Petrol Stations */}
            {s.gasStations.map((g, idx) => (
              <FuelStationSvg
                key={`gas-${idx}`}
                cx={ox + g.x * cellSize + cellSize / 2}
                cy={oy + g.y * cellSize + cellSize / 2}
                s={cellSize}
                clock={s.clock}
              />
            ))}

            {/* Destination Rank Flag */}
            <G
              transform={`translate(${ox + (gs - 1) * cellSize + cellSize / 2}, ${
                oy + (gs - 1) * cellSize + cellSize / 2
              })`}
            >
              <Line
                x1={-cellSize * 0.16}
                y1={cellSize * 0.24}
                x2={-cellSize * 0.16}
                y2={-cellSize * 0.24}
                stroke="#ffffff"
                strokeWidth={Math.max(1.8, cellSize * 0.045)}
                strokeLinecap="round"
              />
              <Rect
                x={-cellSize * 0.16}
                y={-cellSize * 0.24}
                width={cellSize * 0.34}
                height={cellSize * 0.22}
                rx={2}
                fill="#1ea2b1"
                stroke="#ffffff"
                strokeWidth={1}
              />
            </G>

            {/* Patrol Vans */}
            {s.cops.map((c, idx) => {
              const cx = ox + c.vx * cellSize + cellSize / 2;
              const cy = oy + c.vy * cellSize + cellSize / 2;
              return (
                <G key={`cop-${idx}`}>
                  <PoliceVanSvg
                    cx={cx}
                    cy={cy}
                    size={cellSize * 0.76}
                    facing={c.facing}
                    clock={s.clock}
                  />
                  {inGrace && (
                    <Circle
                      cx={cx}
                      cy={cy - cellSize * 0.34}
                      r={cellSize * 0.08}
                      fill="#1ea2b1"
                      stroke="#000000"
                      strokeWidth={1.2}
                    />
                  )}
                </G>
              );
            })}

            {/* Player Toyota Quantum Taxi */}
            <G>
              <QuantumTaxiSvg
                cx={ox + s.playerVisual.x * cellSize + cellSize / 2}
                cy={oy + s.playerVisual.y * cellSize + cellSize / 2 - hopOffset}
                size={cellSize * 0.8}
                facing={s.playerFacing}
                isMoving={s.isTaxiMoving}
                clock={s.clock}
              />
              {playerInSafe && (
                <Circle
                  cx={ox + s.playerVisual.x * cellSize + cellSize / 2}
                  cy={oy + s.playerVisual.y * cellSize - cellSize * 0.06 - hopOffset}
                  r={cellSize * 0.09}
                  fill="#10b981"
                  stroke="#000000"
                  strokeWidth={1.2}
                />
              )}
            </G>

            {/* Boarding Pulse Rings */}
            {s.hearts.map((h) => {
              const t = h.age / 0.9;
              const cx = ox + h.x * cellSize + cellSize / 2;
              const cy = oy + h.y * cellSize + cellSize / 2;
              return (
                <Circle
                  key={`heart-${h.id}`}
                  cx={cx}
                  cy={cy}
                  r={cellSize * (0.14 + t * 0.42)}
                  fill="none"
                  stroke="#1ea2b1"
                  strokeWidth={Math.max(1.5, cellSize * 0.04)}
                  opacity={Math.max(0, 1 - t)}
                />
              );
            })}

            {/* Floating Popups */}
            {s.popups.map((p) => {
              const t = p.age / 1.2;
              const cx = ox + p.x * cellSize + cellSize / 2;
              const cy = oy + p.y * cellSize + cellSize / 2 - t * cellSize * 1.05;
              return (
                <SvgText
                  key={`pop-${p.id}`}
                  x={cx}
                  y={cy}
                  fill={p.color}
                  opacity={Math.max(0, 1 - t)}
                  fontSize={Math.max(11, cellSize * 0.26)}
                  fontWeight="900"
                  textAnchor="middle"
                >
                  {p.text}
                </SvgText>
              );
            })}
          </Svg>
              );
            }}
          />

          {/* PIT-STOP BANNER */}
          {adBannerText && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <Text style={styles.eyebrow}>PIT STOP</Text>
                <Text style={styles.modalSub}>{adBannerText}</Text>
                <View style={styles.pitBarTrack}>
                  <View style={styles.pitBarFill} />
                </View>
              </Animated.View>
            </View>
          )}

          {/* START OVERLAY */}
          {screen === 'start' && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <Text style={styles.eyebrow}>
                  UTHUTHO · {activeTrack ? TRACK_LABELS[activeTrack] : 'ROUTE RUNNER'}
                </Text>
                <Text style={styles.heroTitle}>
                  FIND YOUR{'\n'}
                  <Text style={styles.heroTitleAccent}>WAY HOME.</Text>
                </Text>
                <Text style={styles.modalSub}>
                  Open Settings anytime for audio, track switching, or a full route reset.
                </Text>

                {hasResumeProgress && savedProgress && (
                  <View style={styles.savedProgressCard}>
                    <Text style={styles.savedProgressLabel}>SAVED WALLET PROGRESS</Text>
                    <View style={styles.savedProgressRow}>
                      <Text style={styles.savedProgressRoute}>
                        ROUTE {String(savedProgress.level).padStart(2, '0')}
                      </Text>
                      <Text style={styles.savedProgressCash}>R{savedProgress.cash}</Text>
                      <Text style={styles.savedProgressMeta}>{savedProgress.fuel}% FUEL</Text>
                    </View>
                  </View>
                )}

                <ScrollView style={styles.tutorialBox} showsVerticalScrollIndicator={false}>
                  <Text style={styles.tutorialHeading}>HOW TO PLAY</Text>
                  <Text style={styles.tutorialLine}>
                    • Tap a maze tile to drive there along the streets, or swipe / use the D-pad.
                  </Text>
                  <Text style={styles.tutorialLine}>
                    • Every 5th route locks a Rush Mode countdown timer.
                  </Text>
                  <Text style={styles.tutorialLine}>
                    • Keep your tank fueled and chain on-route fares for streak bonuses.
                  </Text>
                </ScrollView>

                {hasResumeProgress && savedProgress ? (
                  <>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      style={styles.primaryBtn}
                      onPress={() => {
                        feedbackEngine.playClick();
                        generateMazeLevel(savedProgress.level, false);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>
                        CONTINUE ROUTE {String(savedProgress.level).padStart(2, '0')}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.75}
                      style={styles.ghostBtn}
                      onPress={handleFullReset}
                    >
                      <Text style={styles.ghostBtnText}>RESET TO ROUTE 01 (R0)</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={styles.primaryBtn}
                    onPress={() => {
                      feedbackEngine.playClick();
                      generateMazeLevel(1, true);
                    }}
                  >
                    <Text style={styles.primaryBtnText}>START DRIVE</Text>
                  </TouchableOpacity>
                )}
              </Animated.View>
            </View>
          )}

          {/* LEVEL INTRO OVERLAY */}
          {screen === 'levelIntro' && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <Text style={styles.eyebrow}>{activeConfig.intro.eyebrow}</Text>
                <Text style={styles.heroTitle}>
                  {activeConfig.intro.titleTop}
                  {'\n'}
                  <Text style={styles.heroTitleAccent}>
                    {activeConfig.intro.titleHighlight}
                  </Text>
                </Text>
                <Text style={styles.modalSub}>{activeConfig.intro.sub}</Text>
                <ScrollView style={styles.tutorialBox} showsVerticalScrollIndicator={false}>
                  <Text style={styles.tutorialHeading}>THIS ROUTE</Text>
                  {activeConfig.intro.bullets.map((b, i) => (
                    <Text key={i} style={styles.tutorialLine}>
                      • {b}
                    </Text>
                  ))}
                </ScrollView>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.primaryBtn}
                  onPress={() => {
                    feedbackEngine.playClick();
                    simRef.current.started = true;
                    simRef.current.ended = false;
                    feedbackEngine.lockTrackForLevel('playing', level);
                    setScreen('playing');
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {activeConfig.isRushMode
                      ? `LOCK TIMER (${activeConfig.rushSeconds}s) & GO`
                      : 'START ROUTE'}
                  </Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          )}

          {/* RUSH TIMER EXPIRED OVERLAY */}
          {screen === 'outOfTime' && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <ClockLockVectorIcon size={28} color="#1ea2b1" />
                <Text style={styles.eyebrow}>RUSH MODE · TIME UP</Text>
                <Text style={styles.heroTitle}>
                  CLOCK HIT{'\n'}
                  <Text style={styles.heroTitleAccent}>ZERO.</Text>
                </Text>
                <Text style={styles.modalSub}>
                  You ran out of locked Rush time before reaching the rank flag.
                </Text>
                {adsAvailable && !s.rushBonusUsed && (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={adLoadingAction !== null}
                    style={[
                      styles.primaryBtn,
                      adLoadingAction !== null && styles.disabledBtn,
                    ]}
                    onPress={handleExtraRushTime}
                  >
                    <Text style={styles.primaryBtnText}>
                      {adLoadingAction === 'rush'
                        ? 'LOADING AD...'
                        : 'WATCH AD · LOCK +12s EXTRA TIME'}
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={s.rushBonusUsed ? styles.primaryBtn : styles.ghostBtn}
                  onPress={() => {
                    feedbackEngine.playClick();
                    generateMazeLevel(level, false);
                  }}
                >
                  <Text style={s.rushBonusUsed ? styles.primaryBtnText : styles.ghostBtnText}>
                    RETRY RUSH ROUTE {String(level).padStart(2, '0')}
                  </Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          )}

          {/* PATROL CHECKPOINT OVERLAY */}
          {screen === 'busted' && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <PatrolVectorIcon size={28} color="#1ea2b1" />
                <Text style={styles.eyebrow}>{patrolQuote.eyebrow}</Text>
                <Text style={styles.heroTitle}>
                  {patrolQuote.headlineTop}
                  {'\n'}
                  <Text style={styles.heroTitleAccent}>{patrolQuote.headlineHighlight}</Text>
                </Text>

                <View style={styles.patrolQuoteBox}>
                  <Text style={styles.patrolQuoteTag}>{patrolQuote.tag}</Text>
                  <Text style={styles.patrolQuoteText}>{patrolQuote.line}</Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={cash < bribeCost}
                  style={[styles.primaryBtn, cash < bribeCost && styles.disabledBtn]}
                  onPress={handleSettlePatrol}
                >
                  <Text style={styles.primaryBtnText}>
                    {cash >= bribeCost
                      ? `COOL DRINK MONEY · R${bribeCost}`
                      : `NEED R${bribeCost} FOR COOL DRINK`}
                  </Text>
                </TouchableOpacity>

                {adsAvailable && !s.adUsedForBribe && (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={adLoadingAction !== null}
                    style={[styles.altBtn, adLoadingAction !== null && styles.disabledBtn]}
                    onPress={handleDetourPass}
                  >
                    <Text style={styles.altBtnText}>
                      {adLoadingAction === 'detour'
                        ? 'LOADING AD...'
                        : 'WATCH AD · SHADE & DETOUR PASS'}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  activeOpacity={0.75}
                  style={styles.ghostBtn}
                  onPress={() => {
                    feedbackEngine.playClick();
                    generateMazeLevel(level, false);
                  }}
                >
                  <Text style={styles.ghostBtnText}>RETRY THIS ROUTE</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          )}

          {/* OUT OF FUEL OVERLAY */}
          {screen === 'outOfFuel' && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <PumpVectorIcon size={28} color="#1ea2b1" />
                <Text style={styles.eyebrow}>TANK RUNNING LOW</Text>
                <Text style={styles.heroTitle}>
                  NEIGHBOUR{'\n'}
                  <Text style={styles.heroTitleAccent}>SPLASH!</Text>
                </Text>
                <Text style={styles.modalSub}>
                  A friendly local driver shares a splash of fuel so you can keep cruising.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.primaryBtn}
                  onPress={handleNeighbourSplash}
                >
                  <Text style={styles.primaryBtnText}>ACCEPT SPLASH (+45% FUEL)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.75}
                  style={styles.ghostBtn}
                  onPress={() => {
                    feedbackEngine.playClick();
                    generateMazeLevel(level, false);
                  }}
                >
                  <Text style={styles.ghostBtnText}>RETRY THIS ROUTE</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          )}

          {/* FUEL STATION SAFE ZONE OVERLAY */}
          {screen === 'refill' && (
            <View style={styles.overlay}>
              <Animated.View style={[styles.panel, { transform: [{ scale: overlayScale }] }]}>
                <PumpVectorIcon size={28} color="#1ea2b1" />
                <Text style={styles.eyebrow}>FUEL STATION · SAFE ZONE</Text>
                <Text style={styles.heroTitle}>
                  REFILL{'\n'}
                  <Text style={styles.heroTitleAccent}>TANK?</Text>
                </Text>
                <Text style={styles.modalSub}>
                  Fuel is R{fuelPrice} per 1%. Cash: R{cash}. Tank: {fuel}%.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={maxAffordableFuel <= 0}
                  style={[styles.primaryBtn, maxAffordableFuel <= 0 && styles.disabledBtn]}
                  onPress={handleRefillCash}
                >
                  <Text style={styles.primaryBtnText}>
                    {maxAffordableFuel > 0
                      ? `REFILL ${maxAffordableFuel}% · R${maxAffordableFuel * fuelPrice}`
                      : 'NEED CASH TO REFILL'}
                  </Text>
                </TouchableOpacity>
                {adsAvailable && !s.adUsedForFuel && (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={adLoadingAction !== null}
                    style={[styles.altBtn, adLoadingAction !== null && styles.disabledBtn]}
                    onPress={handleComplimentaryTopUp}
                  >
                    <Text style={styles.altBtnText}>
                      {adLoadingAction === 'fuel'
                        ? 'LOADING AD...'
                        : 'WATCH AD · COMPLIMENTARY TOP-UP'}
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  activeOpacity={0.75}
                  style={styles.ghostBtn}
                  onPress={() => {
                    feedbackEngine.playClick();
                    setScreen('playing');
                    simRef.current.started = true;
                    simRef.current.ended = false;
                  }}
                >
                  <Text style={styles.ghostBtnText}>NOT NOW</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          )}

          {/* ROUTE COMPLETE EARNINGS BREAKDOWN OVERLAY */}
          {screen === 'finish' && (
            <View style={styles.overlay}>
              <Animated.View
                style={[styles.summaryPanel, { transform: [{ scale: overlayScale }] }]}
              >
                <View style={styles.celebratePill}>
                  <TrophyVectorIcon size={15} color="#000000" />
                  <Text style={styles.celebratePillText}>
                    ROUTE {String(level).padStart(2, '0')} CLEARED
                  </Text>
                </View>

                <Text style={styles.summaryTitle}>
                  SHIFT <Text style={styles.heroTitleAccent}>SETTLED.</Text>
                </Text>

                <View style={styles.breakdownCard}>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>
                      COMMUTER FARES ({routeBreakdown.pickupsCount})
                    </Text>
                    <Text style={styles.breakdownPos}>+R{routeBreakdown.baseFares}</Text>
                  </View>

                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>
                      STREAK BONUS (PEAK x{routeBreakdown.peakStreak})
                    </Text>
                    <Text style={styles.breakdownPos}>+R{routeBreakdown.streakBonuses}</Text>
                  </View>

                  {routeBreakdown.rushBonus > 0 && (
                    <View style={styles.breakdownRow}>
                      <Text style={styles.breakdownLabel}>RUSH CLOCK BONUS</Text>
                      <Text style={styles.breakdownPos}>+R{routeBreakdown.rushBonus}</Text>
                    </View>
                  )}

                  {routeBreakdown.settlementsPaid > 0 && (
                    <View style={styles.breakdownRow}>
                      <Text style={styles.breakdownLabel}>COOL DRINK SETTLEMENT</Text>
                      <Text style={styles.breakdownNeg}>-R{routeBreakdown.settlementsPaid}</Text>
                    </View>
                  )}

                  <View style={styles.breakdownDivider} />

                  <View style={styles.breakdownTotalRow}>
                    <Text style={styles.breakdownTotalLabel}>ROUTE NET</Text>
                    <Text style={styles.breakdownTotalVal}>+R{routeBreakdown.netEarned}</Text>
                  </View>

                  <View style={styles.breakdownFootMeta}>
                    <Text style={styles.breakdownFootText}>CASH: R{cash}</Text>
                    <Text style={styles.breakdownFootText}>
                      FUEL LEFT: {fuel}% (-{routeBreakdown.fuelSpent}%)
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.primaryBtn}
                  onPress={() => {
                    feedbackEngine.playClick();
                    generateMazeLevel(level + 1, false);
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    NEXT ROUTE ({String(level + 1).padStart(2, '0')})
                  </Text>
                </TouchableOpacity>

                {adsAvailable && fuel < 100 && (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={adLoadingAction !== null}
                    style={[styles.altBtn, adLoadingAction !== null && styles.disabledBtn]}
                    onPress={handleWatchAdRefuelBeforeNextRound}
                  >
                    <Text style={styles.altBtnText}>
                      {adLoadingAction === 'nextRoute'
                        ? 'LOADING AD...'
                        : `WATCH AD · REFUEL TO 100% FOR ROUTE ${String(level + 1).padStart(2, '0')}`}
                    </Text>
                  </TouchableOpacity>
                )}
              </Animated.View>
            </View>
          )}
        </View>

        {/* ANDROID THUMB D-PAD & FOOTER */}
        <View style={styles.footerRow}>
          <Text style={styles.hintText} numberOfLines={1}>
            {isRushActive
              ? `RUSH ${rushTimeLeft}s · ${s.gasStations.length} GAS`
              : `TAP A TILE OR SWIPE · ${s.gasStations.length} GAS`}
          </Text>
          <View style={styles.dpadRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              style={styles.dpadBtn}
              onPress={() => handleManualMove(3)}
            >
              <Text style={styles.dpadBtnText}>◀</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              style={styles.dpadBtn}
              onPress={() => handleManualMove(0)}
            >
              <Text style={styles.dpadBtnText}>▲</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              style={styles.dpadBtn}
              onPress={() => handleManualMove(2)}
            >
              <Text style={styles.dpadBtnText}>▼</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              style={styles.dpadBtn}
              onPress={() => handleManualMove(1)}
            >
              <Text style={styles.dpadBtnText}>▶</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* NATIVE ANDROID MODAL — SETTINGS */}
        <Modal
          visible={settingsOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setSettingsOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={styles.modalBackdrop}
            onPress={() => setSettingsOpen(false)}
          >
            <TouchableOpacity
              activeOpacity={1}
              style={styles.settingsModalCard}
              onPress={() => {}}
            >
              <View style={styles.settingsHeader}>
                <View>
                  <Text style={styles.eyebrow}>APP PREFERENCES</Text>
                  <Text style={styles.settingsTitle}>Settings</Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.75}
                  style={styles.closeModalBtn}
                  onPress={() => setSettingsOpen(false)}
                >
                  <CloseXIcon />
                </TouchableOpacity>
              </View>

              <View style={styles.settingsRow}>
                <View style={styles.settingsTextCol}>
                  <Text style={styles.settingsItemTitle}>Background Groove</Text>
                  <Text style={styles.settingsItemSub}>Current: {currentTrackLabel}</Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={[styles.settingTogglePill, musicOn && styles.settingToggleOn]}
                  onPress={() => {
                    const next = !musicOn;
                    setMusicOn(next);
                    feedbackEngine.musicEnabled = next;
                    if (next) {
                      feedbackEngine.lockTrackForLevel(screen, level);
                      feedbackEngine.playClick();
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.settingToggleText,
                      musicOn && styles.settingToggleTextOn,
                    ]}
                  >
                    {musicOn ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingsRow}>
                <View style={styles.settingsTextCol}>
                  <Text style={styles.settingsItemTitle}>Haptics & SFX</Text>
                  <Text style={styles.settingsItemSub}>Engine taps, fares & patrol alerts</Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={[styles.settingTogglePill, sfxOn && styles.settingToggleOn]}
                  onPress={() => {
                    const next = !sfxOn;
                    setSfxOn(next);
                    feedbackEngine.sfxEnabled = next;
                    if (next) feedbackEngine.playClick();
                  }}
                >
                  <Text
                    style={[
                      styles.settingToggleText,
                      sfxOn && styles.settingToggleTextOn,
                    ]}
                  >
                    {sfxOn ? 'ON' : 'MUTED'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.settingsRow}>
                <View style={styles.settingsTextCol}>
                  <Text style={styles.settingsItemTitle}>Groove Track</Text>
                  <Text style={styles.settingsItemSub}>Cycle soundtrack style</Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.cycleTrackBtn}
                  onPress={() => {
                    feedbackEngine.cycleTrack();
                    feedbackEngine.playClick();
                  }}
                >
                  <Text style={styles.cycleTrackBtnText}>{currentTrackLabel}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.breakdownDivider} />

              <TouchableOpacity
                activeOpacity={0.85}
                style={styles.resetDangerBtn}
                onPress={handleFullReset}
              >
                <Text style={styles.resetDangerBtnText}>RESET PROGRESS TO ROUTE 01 (R0)</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

/* ============================================================
   STYLES — ANDROID NATIVE STYLESHEET (#000000, #111111, #1EA2B1)
   ============================================================ */

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  inner: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  topBrandingWrapper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logoContainer: {
    justifyContent: 'center',
  },
  logoTextRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  logoText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -0.8,
    lineHeight: 26,
  },
  logoDot: {
    fontSize: 28,
    fontWeight: '900',
    color: '#1ea2b1',
    marginLeft: 1,
    lineHeight: 26,
  },
  moveSmarter: {
    fontSize: 10,
    fontWeight: '800',
    color: '#999999',
    letterSpacing: 1.6,
    marginTop: 1,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routePill: {
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#222222',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  routePillText: {
    color: '#1ea2b1',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  rushPill: {
    backgroundColor: 'rgba(30, 162, 177, 0.2)',
    borderColor: '#1ea2b1',
  },
  rushPillText: {
    color: '#ffffff',
  },
  settingsTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#222222',
  },
  settingsTriggerLabel: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },

  /* PROMINENT THREE-PILLAR FOCUS BAR */
  heroMetricsBar: {
    flexDirection: 'row',
    gap: 10,
  },
  heroMetricCard: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#111111',
    borderWidth: 1.5,
    borderColor: '#222222',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 2,
  },
  liquidFuelCard: {
    backgroundColor: '#0a1315',
  },
  streakFireActive: {
    borderColor: '#1ea2b1',
    backgroundColor: '#141718',
  },
  heroMetricLabel: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: '#888888',
  },
  heroMetricValue: {
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 24,
    letterSpacing: -0.5,
    color: '#ffffff',
  },
  streakValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },

  /* FRAMELESS CANVAS */
  framelessCanvas: {
    flex: 1,
    backgroundColor: '#000000',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },

  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.90)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    zIndex: 10,
  },
  panel: {
    width: '100%',
    maxWidth: 350,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#222222',
    borderRadius: 28,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  patrolQuoteBox: {
    width: '100%',
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#1ea2b1',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 5,
  },
  patrolQuoteTag: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: '#1ea2b1',
  },
  patrolQuoteText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: '#ffffff',
  },
  summaryPanel: {
    width: '100%',
    maxWidth: 356,
    backgroundColor: '#111111',
    borderWidth: 2,
    borderColor: '#1ea2b1',
    borderRadius: 28,
    padding: 20,
    alignItems: 'center',
    gap: 11,
  },
  celebratePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1ea2b1',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  celebratePillText: {
    color: '#000000',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  summaryTitle: {
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -0.6,
  },
  breakdownCard: {
    width: '100%',
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#222222',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLabel: {
    color: '#999999',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  breakdownPos: {
    color: '#1ea2b1',
    fontSize: 11,
    fontWeight: '900',
  },
  breakdownNeg: {
    color: '#ff6b72',
    fontSize: 11,
    fontWeight: '900',
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: '#222222',
    marginVertical: 2,
  },
  breakdownTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownTotalLabel: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  breakdownTotalVal: {
    color: '#1ea2b1',
    fontSize: 16,
    fontWeight: '900',
  },
  breakdownFootMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  breakdownFootText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#666666',
  },
  pitBarTrack: {
    width: '100%',
    height: 4,
    backgroundColor: '#222222',
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 4,
  },
  pitBarFill: {
    width: '65%',
    height: '100%',
    backgroundColor: '#1ea2b1',
  },
  eyebrow: {
    fontSize: 10,
    letterSpacing: 2,
    color: '#1ea2b1',
    fontWeight: '800',
  },
  heroTitle: {
    fontSize: 28,
    lineHeight: 30,
    color: '#ffffff',
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.6,
  },
  heroTitleAccent: {
    color: '#1ea2b1',
    fontStyle: 'italic',
  },
  modalSub: {
    fontSize: 12,
    color: '#999999',
    lineHeight: 18,
    textAlign: 'center',
    maxWidth: 290,
  },
  savedProgressCard: {
    width: '100%',
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#1ea2b1',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  savedProgressLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.6,
    color: '#666666',
  },
  savedProgressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  savedProgressRoute: {
    fontSize: 13,
    fontWeight: '900',
    color: '#ffffff',
  },
  savedProgressCash: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1ea2b1',
  },
  savedProgressMeta: {
    fontSize: 12,
    fontWeight: '800',
    color: '#cccccc',
  },
  tutorialBox: {
    width: '100%',
    maxHeight: 135,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#222222',
    borderRadius: 18,
    padding: 12,
  },
  tutorialHeading: {
    color: '#1ea2b1',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 6,
  },
  tutorialLine: {
    color: '#cccccc',
    fontSize: 11,
    lineHeight: 17,
    marginBottom: 2,
  },
  primaryBtn: {
    backgroundColor: '#1ea2b1',
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 22,
    minWidth: 230,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  altBtn: {
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#222222',
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 18,
    minWidth: 230,
    alignItems: 'center',
    justifyContent: 'center',
  },
  altBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  ghostBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  ghostBtnText: {
    color: '#666666',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  footerRow: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  hintText: {
    flex: 1,
    color: '#666666',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginRight: 8,
  },
  dpadRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dpadBtn: {
    width: 40,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#222222',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dpadBtnText: {
    color: '#1ea2b1',
    fontSize: 13,
    fontWeight: '900',
  },

  /* SETTINGS MODAL */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  settingsModalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#111111',
    borderWidth: 1.5,
    borderColor: '#1ea2b1',
    borderRadius: 28,
    padding: 22,
    gap: 14,
  },
  settingsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  settingsTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -0.4,
  },
  closeModalBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#222222',
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#222222',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  settingsTextCol: {
    flex: 1,
  },
  settingsItemTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
  },
  settingsItemSub: {
    fontSize: 11,
    color: '#888888',
    marginTop: 2,
  },
  settingTogglePill: {
    minWidth: 74,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#333333',
    alignItems: 'center',
  },
  settingToggleOn: {
    backgroundColor: '#1ea2b1',
    borderColor: '#1ea2b1',
  },
  settingToggleText: {
    color: '#999999',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  settingToggleTextOn: {
    color: '#000000',
  },
  cycleTrackBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#1ea2b1',
  },
  cycleTrackBtnText: {
    color: '#1ea2b1',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  resetDangerBtn: {
    width: '100%',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: '#1c0f12',
    borderWidth: 1,
    borderColor: '#ff6b72',
    alignItems: 'center',
  },
  resetDangerBtnText: {
    color: '#ff858b',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
});