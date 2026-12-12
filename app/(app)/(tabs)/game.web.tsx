import React, { useState, useEffect, useRef, useCallback } from 'react';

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
type AdAction = 'detour' | 'fuel' | 'rush' | 'nextRoute';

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

interface ApplixirOptions {
  apiKey: string;
  injectionElementId: string;
  adStatusCallbackFn: (status: { type: string }) => void;
  adErrorCallbackFn: (error: { getError: () => { data: unknown } }) => void;
}

declare global {
  interface Window {
    initializeAndOpenPlayer?: (options: ApplixirOptions) => void;
  }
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
  roleIndex: number; // 0..5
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
const APPLIXIR_API_KEY = '5a4db0c5-0000-4000-8000-5a4db0c50001';
const APPLIXIR_SCRIPT_ID = 'applixir-ad-sdk';

function loadSavedProgress(): SavedGameProgress | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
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

function saveProgressToStorage(data: Omit<SavedGameProgress, 'updatedAt'>): SavedGameProgress {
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
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage quota errors
  }
  return payload;
}

function clearSavedProgress(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getTrackForLevelAndScreen(screenState: ScreenState, lvl: number): SoundTrackId | null {
  if (screenState === 'start') {
    return 'menu';
  }
  if (screenState === 'levelIntro') {
    return null;
  }
  const safeLvl = Math.max(1, Math.floor(lvl || 1));
  if (safeLvl % 5 === 0) {
    return 'rush';
  }
  return LEVEL_RIDE_TRACKS[(safeLvl - 1) % LEVEL_RIDE_TRACKS.length];
}

/* ============================================================
   SINGLE-TRACK WEB AUDIO ENGINE
   ============================================================ */

interface GrooveHit {
  t: number;
  notes: number[];
  d: number;
  g: number;
}

interface BassHit {
  t: number;
  f: number;
  d: number;
}

interface TrackBar {
  bass: BassHit[];
  pianoHits: GrooveHit[];
  kicks: number[];
  hats: number[];
}

const SOUNDTRACK_LIBRARY: Record<
  SoundTrackId,
  { intervalMs: number; lowpassMax: number; bars: TrackBar[] }
> = {
  menu: {
    intervalMs: 1760,
    lowpassMax: 1320,
    bars: [
      {
        bass: [
          { t: 0.0, f: 65.41, d: 0.82 },
          { t: 0.88, f: 55.0, d: 0.82 },
        ],
        pianoHits: [
          { t: 0.0, notes: [261.63, 329.63, 392.0, 493.88], d: 0.96, g: 0.042 },
          { t: 0.44, notes: [587.33], d: 0.62, g: 0.032 },
          { t: 0.88, notes: [220.0, 261.63, 329.63, 392.0], d: 0.96, g: 0.042 },
          { t: 1.32, notes: [493.88], d: 0.58, g: 0.03 },
        ],
        kicks: [0.0, 0.88],
        hats: [0.44, 1.32],
      },
      {
        bass: [
          { t: 0.0, f: 87.31, d: 0.82 },
          { t: 0.88, f: 49.0, d: 0.82 },
        ],
        pianoHits: [
          { t: 0.0, notes: [174.61, 261.63, 329.63, 440.0], d: 0.96, g: 0.042 },
          { t: 0.44, notes: [523.25], d: 0.62, g: 0.032 },
          { t: 0.88, notes: [196.0, 246.94, 349.23, 440.0], d: 0.96, g: 0.042 },
          { t: 1.32, notes: [587.33], d: 0.58, g: 0.03 },
        ],
        kicks: [0.0, 0.88],
        hats: [0.44, 1.32],
      },
    ],
  },
  jazz: {
    intervalMs: 1560,
    lowpassMax: 1680,
    bars: [
      {
        bass: [
          { t: 0.0, f: 65.41, d: 0.46 },
          { t: 0.39, f: 98.0, d: 0.42 },
          { t: 0.78, f: 82.41, d: 0.44 },
          { t: 1.17, f: 98.0, d: 0.46 },
        ],
        pianoHits: [
          { t: 0.0, notes: [261.63, 329.63, 392.0, 493.88, 587.33], d: 0.64, g: 0.048 },
          { t: 0.58, notes: [329.63, 392.0, 587.33], d: 0.5, g: 0.042 },
          { t: 0.98, notes: [392.0, 493.88, 659.25], d: 0.58, g: 0.046 },
        ],
        kicks: [0.0, 0.78],
        hats: [0.2, 0.58, 0.98, 1.36],
      },
      {
        bass: [
          { t: 0.0, f: 55.0, d: 0.46 },
          { t: 0.39, f: 82.41, d: 0.42 },
          { t: 0.78, f: 73.42, d: 0.44 },
          { t: 1.17, f: 82.41, d: 0.46 },
        ],
        pianoHits: [
          { t: 0.0, notes: [220.0, 261.63, 329.63, 392.0, 493.88], d: 0.64, g: 0.048 },
          { t: 0.58, notes: [293.66, 369.99, 440.0, 523.25], d: 0.5, g: 0.042 },
          { t: 0.98, notes: [329.63, 440.0, 587.33], d: 0.58, g: 0.046 },
        ],
        kicks: [0.0, 0.78],
        hats: [0.2, 0.58, 0.98, 1.36],
      },
    ],
  },
  lofi: {
    intervalMs: 1680,
    lowpassMax: 1180,
    bars: [
      {
        bass: [
          { t: 0.0, f: 73.42, d: 0.76 },
          { t: 0.84, f: 55.0, d: 0.76 },
        ],
        pianoHits: [
          { t: 0.0, notes: [293.66, 349.23, 440.0, 523.25], d: 0.92, g: 0.044 },
          { t: 0.84, notes: [220.0, 261.63, 329.63, 392.0], d: 0.92, g: 0.044 },
          { t: 1.26, notes: [440.0, 523.25], d: 0.52, g: 0.034 },
        ],
        kicks: [0.0, 0.96],
        hats: [0.42, 0.84, 1.26],
      },
      {
        bass: [
          { t: 0.0, f: 87.31, d: 0.76 },
          { t: 0.84, f: 98.0, d: 0.76 },
        ],
        pianoHits: [
          { t: 0.0, notes: [174.61, 220.0, 261.63, 329.63], d: 0.92, g: 0.044 },
          { t: 0.84, notes: [196.0, 246.94, 293.66, 392.0], d: 0.92, g: 0.044 },
        ],
        kicks: [0.0, 0.84],
        hats: [0.42, 1.26],
      },
    ],
  },
  midnight: {
    intervalMs: 1520,
    lowpassMax: 1420,
    bars: [
      {
        bass: [
          { t: 0.0, f: 73.42, d: 0.58 },
          { t: 0.38, f: 73.42, d: 0.42 },
          { t: 0.76, f: 58.27, d: 0.58 },
          { t: 1.14, f: 65.41, d: 0.5 },
        ],
        pianoHits: [
          { t: 0.0, notes: [293.66, 349.23, 440.0, 523.25], d: 0.76, g: 0.042 },
          { t: 0.76, notes: [233.08, 293.66, 349.23, 440.0], d: 0.76, g: 0.042 },
          { t: 1.14, notes: [261.63, 329.63, 392.0, 493.88], d: 0.54, g: 0.038 },
        ],
        kicks: [0.0, 0.76],
        hats: [0.38, 0.76, 1.14],
      },
      {
        bass: [
          { t: 0.0, f: 49.0, d: 0.58 },
          { t: 0.38, f: 73.42, d: 0.42 },
          { t: 0.76, f: 55.0, d: 0.58 },
          { t: 1.14, f: 82.41, d: 0.5 },
        ],
        pianoHits: [
          { t: 0.0, notes: [196.0, 293.66, 349.23, 440.0], d: 0.76, g: 0.042 },
          { t: 0.76, notes: [220.0, 261.63, 329.63, 440.0], d: 0.76, g: 0.042 },
        ],
        kicks: [0.0, 0.76],
        hats: [0.38, 1.14],
      },
    ],
  },
  rush: {
    intervalMs: 1180,
    lowpassMax: 1980,
    bars: [
      {
        bass: [
          { t: 0.0, f: 65.41, d: 0.34 },
          { t: 0.295, f: 77.78, d: 0.34 },
          { t: 0.59, f: 98.0, d: 0.34 },
          { t: 0.885, f: 87.31, d: 0.38 },
        ],
        pianoHits: [
          { t: 0.0, notes: [261.63, 329.63, 392.0, 523.25], d: 0.42, g: 0.05 },
          { t: 0.295, notes: [311.13, 392.0, 466.16], d: 0.38, g: 0.044 },
          { t: 0.59, notes: [293.66, 392.0, 493.88, 587.33], d: 0.42, g: 0.05 },
          { t: 0.885, notes: [349.23, 440.0, 523.25], d: 0.42, g: 0.046 },
        ],
        kicks: [0.0, 0.59],
        hats: [0.15, 0.295, 0.44, 0.59, 0.74, 0.885, 1.03],
      },
      {
        bass: [
          { t: 0.0, f: 55.0, d: 0.34 },
          { t: 0.295, f: 65.41, d: 0.34 },
          { t: 0.59, f: 73.42, d: 0.34 },
          { t: 0.885, f: 98.0, d: 0.38 },
        ],
        pianoHits: [
          { t: 0.0, notes: [220.0, 261.63, 329.63, 440.0], d: 0.42, g: 0.05 },
          { t: 0.295, notes: [261.63, 329.63, 392.0], d: 0.38, g: 0.044 },
          { t: 0.59, notes: [293.66, 369.99, 440.0, 587.33], d: 0.42, g: 0.05 },
          { t: 0.885, notes: [246.94, 329.63, 493.88], d: 0.42, g: 0.046 },
        ],
        kicks: [0.0, 0.59],
        hats: [0.15, 0.295, 0.44, 0.59, 0.74, 0.885, 1.03],
      },
    ],
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicMasterGain: GainNode | null = null;
  private roadNoiseGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private grooveTimer: number | null = null;
  private activeIntervalMs = 0;
  private barIndex = 0;

  public sfxEnabled = true;
  public musicEnabled = true;
  public currentTrack: SoundTrackId | null = 'menu';
  private isCruising = false;
  private onTrackChange?: (track: SoundTrackId | null) => void;

  public setTrackChangeListener(cb?: (track: SoundTrackId | null) => void) {
    this.onTrackChange = cb;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public lockTrackForLevel(screenState: ScreenState, level: number) {
    const nextTrack = getTrackForLevelAndScreen(screenState, level);
    const changed = this.currentTrack !== nextTrack;
    this.currentTrack = nextTrack;
    this.barIndex = 0;
    if (changed) {
      this.onTrackChange?.(nextTrack);
    }
    if (!nextTrack) {
      this.stopGrooveBed();
      return;
    }
    if (this.musicEnabled && this.ctx) {
      this.startGrooveBed(this.ctx, true);
    }
  }

  public cycleTrack() {
    const order: SoundTrackId[] = ['menu', ...LEVEL_RIDE_TRACKS, 'rush'];
    const currIdx = this.currentTrack ? order.indexOf(this.currentTrack) : 0;
    const nextTrack = order[(currIdx + 1) % order.length];
    this.currentTrack = nextTrack;
    this.barIndex = 0;
    this.onTrackChange?.(nextTrack);
    if (this.musicEnabled && this.ctx) {
      this.startGrooveBed(this.ctx, true);
    }
  }

  public unlockAndSync(isMoving = false) {
    this.isCruising = isMoving;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (this.musicEnabled && this.currentTrack) {
      this.startGrooveBed(ctx, false);
    } else {
      this.stopGrooveBed();
    }

    if (this.roadNoiseGain && this.roadFilter) {
      const now = ctx.currentTime;
      const targetNoise =
        this.musicEnabled && this.currentTrack ? (isMoving ? 0.04 : 0.016) : 0.0001;
      const targetFreq = isMoving ? 380 : 220;
      this.roadNoiseGain.gain.setTargetAtTime(targetNoise, now, 0.14);
      this.roadFilter.frequency.setTargetAtTime(targetFreq, now, 0.16);
    }
  }

  public setCruising(moving: boolean) {
    this.isCruising = moving;
    if (
      !this.ctx ||
      !this.musicEnabled ||
      !this.currentTrack ||
      !this.roadNoiseGain ||
      !this.roadFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    this.roadNoiseGain.gain.setTargetAtTime(moving ? 0.04 : 0.016, now, 0.14);
    this.roadFilter.frequency.setTargetAtTime(moving ? 380 : 220, now, 0.16);
  }

  public setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    if (!enabled || !this.currentTrack) {
      this.stopGrooveBed();
      return;
    }
    const ctx = this.ensureContext();
    if (ctx) {
      this.startGrooveBed(ctx, true);
    }
  }

  private playPianoPluck(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    lowpassMax: number
  ) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.22, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpassMax, startTime);
    filter.frequency.exponentialRampToValueAtTime(420, startTime + duration);

    gain.gain.setValueAtTime(0.0008, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc1.connect(filter);
    osc2.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.04);
    osc2.stop(startTime + duration + 0.04);
  }

  private playBassNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    peakGain = 0.115
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  }

  private startGrooveBed(ctx: AudioContext, forceReschedule = false) {
    if (!this.currentTrack) {
      this.stopGrooveBed();
      return;
    }
    const spec = SOUNDTRACK_LIBRARY[this.currentTrack];
    if (
      this.musicMasterGain &&
      this.grooveTimer !== null &&
      !forceReschedule &&
      this.activeIntervalMs === spec.intervalMs
    ) {
      this.musicMasterGain.gain.setTargetAtTime(0.3, ctx.currentTime, 0.16);
      return;
    }

    if (this.grooveTimer !== null) {
      clearInterval(this.grooveTimer);
      this.grooveTimer = null;
    }

    if (!this.musicMasterGain) {
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 0.4);
      master.connect(ctx.destination);
      this.musicMasterGain = master;

      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.055;
      }

      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      noiseSource.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.isCruising ? 380 : 220, ctx.currentTime);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(this.isCruising ? 0.04 : 0.016, ctx.currentTime);

      noiseSource.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(master);
      noiseSource.start();

      this.roadFilter = filter;
      this.roadNoiseGain = noiseGain;
    } else {
      this.musicMasterGain.gain.setTargetAtTime(0.3, ctx.currentTime, 0.14);
    }

    const master = this.musicMasterGain;

    const triggerRidingBar = () => {
      if (!this.ctx || !this.musicEnabled || !this.currentTrack || !this.musicMasterGain) return;
      if (this.ctx.state === 'suspended') return;

      const activeSpec = SOUNDTRACK_LIBRARY[this.currentTrack];
      const bar = activeSpec.bars[this.barIndex % activeSpec.bars.length];
      this.barIndex++;

      const now = this.ctx.currentTime;
      const cruiseBoost = this.isCruising ? 1.15 : 0.95;

      bar.bass.forEach((b) => {
        if (!this.ctx || !this.musicMasterGain) return;
        this.playBassNote(ctx, master, b.f, now + b.t, b.d, 0.11 * cruiseBoost);
      });

      bar.pianoHits.forEach((hit) => {
        if (!this.ctx || !this.musicMasterGain) return;
        hit.notes.forEach((freq, idx) => {
          this.playPianoPluck(
            ctx,
            master,
            freq,
            now + hit.t + idx * 0.022,
            hit.d,
            hit.g * cruiseBoost,
            activeSpec.lowpassMax
          );
        });
      });

      bar.kicks.forEach((offset, idx) => {
        if (!this.ctx || !this.musicMasterGain) return;
        const kt = now + offset;
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(idx === 0 ? 92 : 76, kt);
        kick.frequency.exponentialRampToValueAtTime(36, kt + 0.24);

        kg.gain.setValueAtTime((idx === 0 ? 0.13 : 0.09) * cruiseBoost, kt);
        kg.gain.exponentialRampToValueAtTime(0.001, kt + 0.26);

        kick.connect(kg);
        kg.connect(master);
        kick.start(kt);
        kick.stop(kt + 0.28);
      });

      bar.hats.forEach((hatTime) => {
        if (!this.ctx || !this.musicMasterGain) return;
        const hat = ctx.createOscillator();
        const hg = ctx.createGain();
        hat.type = 'triangle';
        hat.frequency.setValueAtTime(3100, now + hatTime);
        hat.frequency.exponentialRampToValueAtTime(1250, now + hatTime + 0.08);

        hg.gain.setValueAtTime(0.018 * cruiseBoost, now + hatTime);
        hg.gain.exponentialRampToValueAtTime(0.0008, now + hatTime + 0.09);

        hat.connect(hg);
        hg.connect(master);
        hat.start(now + hatTime);
        hat.stop(now + hatTime + 0.1);
      });
    };

    triggerRidingBar();
    this.activeIntervalMs = spec.intervalMs;
    this.grooveTimer = window.setInterval(triggerRidingBar, spec.intervalMs);
  }

  private stopGrooveBed() {
    if (this.grooveTimer !== null) {
      clearInterval(this.grooveTimer);
      this.grooveTimer = null;
    }
    this.activeIntervalMs = 0;
    if (this.musicMasterGain && this.ctx) {
      this.musicMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  private getSfxContext(): AudioContext | null {
    if (!this.sfxEnabled) return null;
    return this.ensureContext();
  }

  public playMove() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.16);

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playBlocked() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.2);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playPickup(streak = 1) {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const boost = Math.min(260, Math.max(0, (streak - 1) * 45));
    const notes = [523.25 + boost, 659.25 + boost, 783.99 + boost, 1046.5 + boost];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.085;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playPoliceWoopWoop() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sweeps = [
      { start: now, dur: 0.44, low: 460, high: 980 },
      { start: now + 0.46, dur: 0.48, low: 480, high: 1040 },
      { start: now + 0.96, dur: 0.42, low: 450, high: 920 },
    ];

    sweeps.forEach(({ start, dur, low, high }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';

      osc.frequency.setValueAtTime(low, start);
      osc.frequency.exponentialRampToValueAtTime(high, start + dur * 0.55);
      osc.frequency.exponentialRampToValueAtTime(low * 0.9, start + dur);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.125, start + 0.05);
      gain.gain.setValueAtTime(0.125, start + dur * 0.72);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    });
  }

  public playRefill() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.52);

    gain.gain.setValueAtTime(0.115, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  public playLowFuel() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(250, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.65);

    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.7);
  }

  public playRouteComplete() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.11;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.125, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.46);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playClick() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.12);

    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }
}

const soundEngine = new SoundEngine();

/* ============================================================
   CUSTOM VECTOR ICONS & ANIMATION KEYFRAMES
   ============================================================ */

const APP_ANIMATION_CSS = `
  @keyframes summarySmashIn {
    0% {
      opacity: 0;
      transform: scale(1.22) translateY(-18px) rotate(-1.5deg);
    }
    55% {
      opacity: 1;
      transform: scale(0.97) translateY(3px) rotate(0.5deg);
    }
    78% {
      transform: scale(1.015) translateY(-1px) rotate(0deg);
    }
    100% {
      opacity: 1;
      transform: scale(1) translateY(0) rotate(0deg);
    }
  }

  @keyframes rowSlideStagger {
    0% {
      opacity: 0;
      transform: translateX(-14px);
    }
    100% {
      opacity: 1;
      transform: translateX(0);
    }
  }

  @keyframes badgeSnap {
    0% {
      opacity: 0;
      transform: scale(0.75);
    }
    70% {
      opacity: 1;
      transform: scale(1.06);
    }
    100% {
      opacity: 1;
      transform: scale(1);
    }
  }

  @keyframes pulseRing {
    0%, 100% {
      box-shadow: 0 0 0 0 rgba(30, 162, 177, 0.35);
    }
    50% {
      box-shadow: 0 0 0 6px rgba(30, 162, 177, 0);
    }
  }

  @keyframes progressSweep {
    0% {
      transform: translateX(-100%);
    }
    100% {
      transform: translateX(100%);
    }
  }

  .uthutho-summary-smash {
    animation: summarySmashIn 0.44s cubic-bezier(0.22, 1.28, 0.36, 1) both;
  }

  .uthutho-row-stagger-1 {
    animation: rowSlideStagger 0.32s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both;
  }
  .uthutho-row-stagger-2 {
    animation: rowSlideStagger 0.32s cubic-bezier(0.22, 1, 0.36, 1) 0.15s both;
  }
  .uthutho-row-stagger-3 {
    animation: rowSlideStagger 0.32s cubic-bezier(0.22, 1, 0.36, 1) 0.22s both;
  }
  .uthutho-row-stagger-4 {
    animation: rowSlideStagger 0.32s cubic-bezier(0.22, 1, 0.36, 1) 0.29s both;
  }

  .uthutho-badge-snap {
    animation: badgeSnap 0.36s cubic-bezier(0.22, 1.3, 0.36, 1) 0.12s both;
  }

  .uthutho-cta-pulse {
    animation: pulseRing 2.1s infinite;
  }

  @keyframes adSpinner {
    to {
      transform: rotate(360deg);
    }
  }

  .uthutho-ad-spinner {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin-right: 8px;
    border: 2px solid currentColor;
    border-top-color: transparent;
    border-radius: 50%;
    vertical-align: -2px;
    animation: adSpinner 0.7s linear infinite;
  }
`;

const FlameVectorIcon: React.FC<{
  size?: number;
  color?: string;
  rotation?: number;
  scale?: number;
  yOffset?: number;
}> = ({ size = 16, color = '#1ea2b1', rotation = 0, scale = 1, yOffset = 0 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    style={{
      display: 'inline-block',
      verticalAlign: 'middle',
      transform: `translateY(${yOffset}px) rotate(${rotation}deg) scale(${scale})`,
      transition: 'transform 0.06s linear',
    }}
  >
    <path
      d="M12.6 2.5C12.8 6.4 9.8 8.4 8.2 10.6C6.9 12.4 7.1 14.9 8.8 16.4C8.4 14.6 9.3 13 10.8 12C10.5 14.5 11.9 16.2 14.1 16.5C15.9 16.7 17.2 15.3 17.2 13.4C17.2 10.2 14.5 7.4 12.6 2.5Z"
      fill={color}
    />
    <path
      d="M12 21.5C16.1 21.5 19.2 18.6 19.2 14.6C19.2 10.1 15.3 6.2 12.4 2.5C12.5 5.9 10.3 8.1 8.6 10.3C6.6 12.8 6.5 16.7 8.9 19.2C9.8 20.1 10.9 20.7 12 21.5Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PumpVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 20,
  color = '#1ea2b1',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="4" y="4" width="10" height="16" rx="2" stroke={color} strokeWidth={2} />
    <rect x="6.5" y="7" width="5" height="4" rx="1" fill={color} />
    <path
      d="M14 9H16.5C17.6 9 18.5 9.9 18.5 11V16.5C18.5 17.3 19.2 18 20 18C20.8 18 21.5 17.3 21.5 16.5V7.5L19 5"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PatrolVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 22,
  color = '#1ea2b1',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="3" y="10" width="18" height="7" rx="2.5" stroke={color} strokeWidth={2} />
    <path d="M6 10L8.5 6H15.5L18 10" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    <rect x="10" y="3.5" width="4" height="2.5" rx="1" fill={color} />
    <circle cx="7.5" cy="17.5" r="2" fill={color} />
    <circle cx="16.5" cy="17.5" r="2" fill={color} />
  </svg>
);

const ClockLockVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 20,
  color = '#1ea2b1',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth={2} />
    <path
      d="M12 7.5V12L15.2 13.8"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const TrophyVectorIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 20,
  color = '#1ea2b1',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
    />
    <path d="M12 15V19M8 20H16" stroke={color} strokeWidth={2} strokeLinecap="round" />
    <path d="M7 6H4.5C4.5 9 6 10.5 7 10.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
    <path d="M17 6H19.5C19.5 9 18 10.5 17 10.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </svg>
);

const SettingsGearIcon: React.FC<{ color?: string }> = ({ color = '#1ea2b1' }) => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="3.2" stroke={color} strokeWidth={2} />
    <path
      d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CloseXIcon: React.FC = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    <path
      d="M6 6L18 18M18 6L6 18"
      stroke="#ffffff"
      strokeWidth={2.2}
      strokeLinecap="round"
    />
  </svg>
);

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
          'Swipe anywhere on the street (or tap D-pad / arrows) to drive the Quantum.',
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

/* ============================================================
   PURE MAZE & PATHFINDING HELPERS
   ============================================================ */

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
   PROMINENT FOCAL METRICS: LIQUID FUEL, BURNING STREAK & WALLET
   ============================================================ */

const LiquidFuelChip: React.FC<{ fuel: number; clock: number }> = ({ fuel, clock }) => {
  const clamped = Math.max(0, Math.min(100, fuel));
  const isCritical = clamped <= 20;
  const isLow = clamped <= 40 && !isCritical;

  const liquidColor = isCritical ? '#ff6b72' : isLow ? '#f59e0b' : '#1ea2b1';
  const waveShift = Math.sin(clock * 4.5) * 4;
  const waveTilt = Math.cos(clock * 3.4) * 2.5;

  return (
    <div
      style={{
        ...styles.heroMetricCard,
        ...styles.liquidFuelCard,
        borderColor: isCritical ? '#ff6b72' : isLow ? '#f59e0b' : '#1ea2b1',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: `${clamped}%`,
          backgroundColor: liquidColor,
          opacity: 0.25,
          transition: 'height 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
          pointerEvents: 'none',
        }}
      >
        <svg
          viewBox="0 0 120 14"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            top: -6,
            left: '-6%',
            width: '112%',
            height: 9,
            transform: `translateX(${waveShift}px) rotate(${waveTilt * 0.35}deg)`,
          }}
        >
          <path
            d="M0,7 Q15,1 30,7 T60,7 T90,7 T120,7 L120,14 L0,14 Z"
            fill={liquidColor}
            fillOpacity={0.82}
          />
        </svg>
      </div>

      <span style={{ ...styles.heroMetricLabel, position: 'relative', zIndex: 1 }}>FUEL</span>
      <span
        style={{
          ...styles.heroMetricValue,
          position: 'relative',
          zIndex: 1,
          color: isCritical ? '#ff858b' : isLow ? '#fbbf24' : '#ffffff',
        }}
      >
        {clamped}%
      </span>
    </div>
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
    ? 1 + Math.sin(clock * (7 + intensity * 7)) * (0.025 + intensity * 0.035)
    : 1;
  const flameFlicker = isBurning
    ? Math.sin(clock * (11 + intensity * 8)) * (8 + intensity * 12)
    : 0;
  const flameScale = isBurning ? 1 + Math.abs(Math.cos(clock * 9)) * (0.14 + intensity * 0.18) : 1;

  return (
    <div
      style={{
        ...styles.heroMetricCard,
        ...(isBurning ? styles.streakFireActive : {}),
        boxShadow: isBurning
          ? `0 0 ${12 + intensity * 14}px rgba(30, 162, 177, ${0.28 + intensity * 0.35})`
          : 'none',
        transform: `scale(${popping ? pulseScale * 1.12 : pulseScale})`,
      }}
    >
      <span style={{ ...styles.heroMetricLabel, position: 'relative', zIndex: 1 }}>
        {streak >= 4 ? 'BLAZING' : isBurning ? 'BURNING' : 'STREAK'}
      </span>
      <span
        style={{
          ...styles.heroMetricValue,
          position: 'relative',
          zIndex: 1,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          color: streak >= 3 ? '#fde047' : isBurning ? '#67e8f9' : '#ffffff',
        }}
      >
        <FlameVectorIcon
          size={17}
          color={streak >= 3 ? '#fde047' : isBurning ? '#1ea2b1' : '#777777'}
          rotation={flameFlicker}
          scale={flameScale}
          yOffset={isBurning ? -Math.abs(Math.sin(clock * 10)) * 1.5 : 0}
        />
        <span>{streak}</span>
      </span>
    </div>
  );
};

/* ============================================================
   VECTOR SVG RENDERERS
   ============================================================ */

const GrassTileSvg: React.FC<{ px: number; py: number; s: number; seed: number }> = React.memo(
  ({ px, py, s, seed }) => (
    <g>
      <rect
        x={px + 1}
        y={py + 1}
        width={s - 2}
        height={s - 2}
        rx={6}
        fill="#132522"
        stroke="#1e3d37"
        strokeWidth={1}
      />
      <circle cx={px + s * 0.28} cy={py + s * 0.3} r={s * 0.13} fill="#1ea2b1" fillOpacity={0.22} />
      <circle cx={px + s * 0.72} cy={py + s * 0.7} r={s * 0.15} fill="#1ea2b1" fillOpacity={0.16} />
      {seed > 0.45 && (
        <circle cx={px + s * 0.3} cy={py + s * 0.78} r={s * 0.04} fill="#1ea2b1" fillOpacity={0.55} />
      )}
    </g>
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
  const stroke = '#222222';
  const lw = Math.max(1.1, s * 0.026);

  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={6} fill="#111111" stroke={stroke} strokeWidth={lw} />
      {typeId === 'spaza' && (
        <g>
          {['#1ea2b1', '#147a86', '#26c2d4', '#1ea2b1', '#0f5c66'].map((col, idx) => {
            const sw = (w * 0.84) / 5;
            return (
              <rect
                key={idx}
                x={x + w * 0.08 + idx * sw}
                y={y + h * 0.68}
                width={sw}
                height={h * 0.2}
                fill={col}
              />
            );
          })}
        </g>
      )}
      {typeId === 'bokaap' && (
        <g>
          <rect x={x + 2} y={y + 2} width={w * 0.46} height={h - 4} rx={3} fill="#162e32" />
          <rect x={x + w * 0.5} y={y + 2} width={w * 0.46} height={h - 4} rx={3} fill="#1a1a1f" />
        </g>
      )}
      {typeId === 'solar_house' && (
        <rect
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
        <rect
          x={x + w * 0.22}
          y={y + h * 0.26}
          width={w * 0.56}
          height={h * 0.48}
          rx={3}
          fill="#1a1a1a"
        />
      )}
    </g>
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
    <g transform={`translate(${cx}, ${cy + bob}) rotate(${deg})`}>
      {isMoving && (
        <circle
          cx={-w * 0.56 - puffPhase * size * 0.28}
          cy={h * 0.18}
          r={size * (0.06 + puffPhase * 0.08)}
          fill="rgba(30, 162, 177, 0.45)"
          opacity={1 - puffPhase}
        />
      )}
      <rect
        x={-w * 0.48}
        y={-h * 0.46}
        width={w * 0.96}
        height={h * 0.92}
        rx={h * 0.22}
        fill="#ffffff"
        stroke="#1ea2b1"
        strokeWidth={lw}
      />
      <rect x={-w * 0.4} y={-h * 0.44} width={w * 0.64} height={h * 0.11} fill="#1ea2b1" />
      <rect x={-w * 0.4} y={h * 0.33} width={w * 0.64} height={h * 0.11} fill="#1ea2b1" />
      <rect x={w * 0.18} y={-h * 0.34} width={w * 0.2} height={h * 0.68} rx={3} fill="#222222" />
      <rect
        x={w * 0.02}
        y={-h * 0.14}
        width={w * 0.1}
        height={h * 0.28}
        rx={2}
        fill="#1ea2b1"
      />
    </g>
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
    <g transform={`translate(${cx}, ${cy}) rotate(${deg})`}>
      <rect
        x={-w * 0.48}
        y={-h * 0.45}
        width={w * 0.96}
        height={h * 0.9}
        rx={h * 0.2}
        fill="#e5ebf2"
        stroke="#000000"
        strokeWidth={lw}
      />
      <rect x={-w * 0.42} y={-h * 0.44} width={w * 0.72} height={h * 0.08} fill="#1e40af" />
      <rect x={-w * 0.42} y={h * 0.36} width={w * 0.72} height={h * 0.08} fill="#1e40af" />
      <rect
        x={-w * 0.04}
        y={-h * 0.26}
        width={w * 0.1}
        height={h * 0.24}
        fill={sirenPhase ? '#ff5d62' : '#4d9bff'}
      />
      <rect
        x={-w * 0.04}
        y={0}
        width={w * 0.1}
        height={h * 0.24}
        fill={sirenPhase ? '#4d9bff' : '#ff5d62'}
      />
    </g>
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
    <g>
      <g transform={`translate(${cx}, ${cy - s * 0.18})`}>
        <rect
          x={-sw / 2}
          y={-sh / 2}
          width={sw}
          height={sh}
          rx={3}
          fill="#1ea2b1"
          stroke="#000000"
          strokeWidth={lw}
        />
      </g>
      <g transform={`translate(${cx + s * 0.08}, ${cy + s * 0.06 - gentleHop})`}>
        <ellipse
          cx={0}
          cy={s * 0.03}
          rx={s * 0.15}
          ry={s * 0.1}
          fill="#1ea2b1"
          stroke="#000000"
          strokeWidth={lw}
        />
        <g transform={`translate(${s * 0.14}, ${-s * 0.02}) rotate(${waveDeg})`}>
          <rect
            x={0}
            y={-s * 0.16}
            width={s * 0.06}
            height={s * 0.16}
            rx={2}
            fill="#8d5b3c"
            stroke="#000000"
            strokeWidth={lw}
          />
        </g>
        <circle cx={0} cy={-s * 0.08} r={s * 0.11} fill="#8d5b3c" stroke="#000000" strokeWidth={lw} />
      </g>
      <text
        x={cx}
        y={cy - s * 0.36}
        fill="#1ea2b1"
        fontSize={Math.max(8, s * 0.17)}
        fontWeight="900"
        textAnchor="middle"
      >
        +R20
      </text>
    </g>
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
    <g transform={`translate(${cx}, ${cy})`}>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={6}
        fill="#111111"
        stroke="#1ea2b1"
        strokeWidth={pulse ? lw * 1.3 : lw}
      />
      <line
        x1={-w * 0.16}
        y1={-h * 0.22}
        x2={w * 0.16}
        y2={-h * 0.22}
        stroke="#1ea2b1"
        strokeWidth={Math.max(1.8, s * 0.04)}
        strokeLinecap="round"
      />
      <line
        x1={0}
        y1={-h * 0.38}
        x2={0}
        y2={-h * 0.06}
        stroke="#1ea2b1"
        strokeWidth={Math.max(1.8, s * 0.04)}
        strokeLinecap="round"
      />
      <text
        x={0}
        y={s * 0.17}
        fill="#ffffff"
        fontSize={Math.max(7, s * 0.14)}
        fontWeight="900"
        textAnchor="middle"
      >
        GAS
      </text>
    </g>
  );
};

/* ============================================================
   MAIN COMPONENT — FRAMELESS APP CANVAS + SETTINGS MODAL
   ============================================================ */

export default function App() {
  const initialSave = useRef<SavedGameProgress | null>(loadSavedProgress());

  const [savedProgress, setSavedProgress] = useState<SavedGameProgress | null>(initialSave.current);
  const [screen, setScreen] = useState<ScreenState>('start');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [level, setLevel] = useState<number>(initialSave.current?.level ?? 1);
  const [fuel, setFuel] = useState<number>(initialSave.current?.fuel ?? 100);
  const [cash, setCash] = useState<number>(initialSave.current?.cash ?? 0);
  const [streak, setStreak] = useState<number>(initialSave.current?.streak ?? 0);
  const [bestStreak, setBestStreak] = useState<number>(initialSave.current?.bestStreak ?? 0);
  const [rushTimeLeft, setRushTimeLeft] = useState<number>(0);
  const [isRushActive, setIsRushActive] = useState<boolean>(false);
  const [sfxOn, setSfxOn] = useState<boolean>(true);
  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [activeTrack, setActiveTrack] = useState<SoundTrackId | null>('menu');
  const [adBannerText, setAdBannerText] = useState<string | null>(null);
  const [adLoadingAction, setAdLoadingAction] = useState<AdAction | null>(null);
  const [streakPopping, setStreakPopping] = useState<boolean>(false);
  const [patrolQuote, setPatrolQuote] = useState<PatrolDialogue>(PATROL_LINES[0]);
  const pendingAdRewardRef = useRef<(() => void) | null>(null);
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
  const [boardDim, setBoardDim] = useState<{ width: number; height: number }>({
    width: 380,
    height: 380,
  });

  const [, setRenderTick] = useState<number>(0);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    soundEngine.setTrackChangeListener((t) => setActiveTrack(t));
    return () => soundEngine.setTrackChangeListener(undefined);
  }, []);

  useEffect(() => {
    soundEngine.sfxEnabled = sfxOn;
  }, [sfxOn]);

  useEffect(() => {
    soundEngine.setMusicEnabled(musicOn);
  }, [musicOn]);

  useEffect(() => {
    soundEngine.lockTrackForLevel(screen, level);
  }, [screen, level]);

  useEffect(() => {
    if (window.initializeAndOpenPlayer) return;

    const existingScript = document.getElementById(APPLIXIR_SCRIPT_ID) as HTMLScriptElement | null;
    const script = existingScript ?? document.createElement('script');
    const handleLoad = () => {
      if (!window.initializeAndOpenPlayer) {
        console.error('Applixir ad script loaded without its player function.');
      }
    };
    const handleError = () => {
      console.error('Failed to load the Applixir ad script.');
    };

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);
    if (!existingScript) {
      script.id = APPLIXIR_SCRIPT_ID;
      script.src = 'https://cdn.applixir.com/applixir.app.v6.1.0.js';
      script.async = true;
      document.head.appendChild(script);
    }

    return () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };
  }, []);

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
    level: initialSave.current?.level ?? 1,
    fuel: initialSave.current?.fuel ?? 100,
    cash: initialSave.current?.cash ?? 0,
    streak: initialSave.current?.streak ?? 0,
    bestStreak: initialSave.current?.bestStreak ?? 0,
    caughtCount: initialSave.current?.caughtCount ?? 0,
    bribeCount: initialSave.current?.bribeCount ?? 0,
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

  const persistCurrentState = useCallback((overrideLevel?: number) => {
    const s = simRef.current;
    const saved = saveProgressToStorage({
      level: overrideLevel ?? s.level,
      cash: s.cash,
      fuel: s.fuel,
      streak: s.streak,
      bestStreak: s.bestStreak,
      caughtCount: s.caughtCount,
      bribeCount: s.bribeCount,
    });
    setSavedProgress(saved);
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
      const rawLevel = typeof targetLevel === 'number' && Number.isFinite(targetLevel) ? targetLevel : 1;
      const safeLevel = Math.max(1, Math.floor(rawLevel));
      const config = getLevelConfig(safeLevel);
      const gs = Math.max(3, Math.floor(config?.gridSize || 5));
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
            maze[ny] &&
            maze[ny][nx] &&
            !maze[ny][nx].visited
          );
        });

        if (options.length > 0) {
          const d = options[Math.floor(Math.random() * options.length)];
          const nx = curr.x + d.x;
          const ny = curr.y + d.y;
          if (maze[curr.y]?.[curr.x] && maze[ny]?.[nx]) {
            maze[curr.y][curr.x].walls[d.wall] = false;
            maze[ny][nx].walls[d.opp] = false;
            maze[ny][nx].visited = true;
            stack.push({ x: nx, y: ny });
          } else {
            stack.pop();
          }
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
          if (maze[0]?.[x] && maze[0]?.[x + 1]) {
            maze[0][x].walls[1] = false;
            maze[0][x + 1].walls[3] = false;
          }
        }
        for (let y = 0; y < gs - 1; y++) {
          if (maze[y]?.[gs - 1] && maze[y + 1]?.[gs - 1]) {
            maze[y][gs - 1].walls[2] = false;
            maze[y + 1][gs - 1].walls[0] = false;
          }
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
      soundEngine.lockTrackForLevel('levelIntro', safeLevel);
      setScreen('levelIntro');
      setRenderTick((t) => t + 1);
    },
    [persistCurrentState, syncHudFromRef]
  );

  const handleFullReset = useCallback(() => {
    soundEngine.unlockAndSync(false);
    soundEngine.playClick();
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm('Reset saved route progress and fare wallet back to Route 01 (R0)?');
    if (!confirmed) return;

    setSettingsOpen(false);
    clearSavedProgress();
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
  }, [generateMazeLevel, syncHudFromRef]);

  useEffect(() => {
    const updateSize = () => {
      if (!boardRef.current) return;
      const rect = boardRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoardDim({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    if (ro && boardRef.current) ro.observe(boardRef.current);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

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
    setRenderTick((t) => t + 1);
  }, []);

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
    soundEngine.setCruising(false);
    soundEngine.playLowFuel();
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
      soundEngine.setCruising(false);
      soundEngine.playPoliceWoopWoop();
      syncHudFromRef();
      persistCurrentState();
      setScreen('busted');
    },
    [adBannerText, persistCurrentState, settingsOpen, syncHudFromRef]
  );

  const movePlayer = useCallback(
    (dirIdx: number) => {
      const s = simRef.current;
      soundEngine.unlockAndSync(s.started && !s.ended);
      if (!s.started || s.ended || adBannerText || settingsOpen) return;
      if (s.boardingPause > 0) return;
      if (!canMoveCell(s.maze, s.gridSize, s.player.x, s.player.y, dirIdx)) {
        soundEngine.playBlocked();
        return;
      }

      soundEngine.playMove();
      soundEngine.setCruising(true);
      s.fuel = Math.max(0, s.fuel - 1);
      s.routeFuelSpent += 1;

      if (s.fuel <= 0) {
        s.started = false;
        s.ended = true;
        s.isTaxiMoving = false;
        soundEngine.setCruising(false);
        soundEngine.playLowFuel();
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
            soundEngine.playPickup(s.streak);

            if (bonus > 0) {
              addPopup(`+R${total} x${s.streak}`, s.player.x, s.player.y, '#1ea2b1');
              triggerStreakPop();
            } else {
              addPopup(`${roleName} +R${total}`, s.player.x, s.player.y, '#1ea2b1');
              triggerStreakPop();
            }
          } else {
            s.cash += PASSENGER_REWARD;
            s.streak = 0;
            soundEngine.playPickup(1);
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
        soundEngine.setCruising(false);
        soundEngine.playRefill();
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
        soundEngine.setCruising(false);
        soundEngine.playRouteComplete();
        syncHudFromRef();
        persistCurrentState(s.level + 1);
        setScreen('finish');
        return;
      }

      syncHudFromRef();
      setRenderTick((t) => t + 1);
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

  /* ============================================================
     60FPS ANIMATION LOOP
     ============================================================ */

  useEffect(() => {
    let rafId: number;
    let lastTime = performance.now();

    const tick = (now: number) => {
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
        soundEngine.setCruising(true);
        const step = Math.min(pdist, PLAYER_SPEED * dt);
        s.playerVisual = {
          x: s.playerVisual.x + (pdx / pdist) * step,
          y: s.playerVisual.y + (pdy / pdist) * step,
        };
      } else {
        s.playerVisual = { ...s.player };
        if (s.isTaxiMoving) {
          s.isTaxiMoving = false;
          soundEngine.setCruising(false);
        }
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

      setRenderTick((t) => (t + 1) % 100000);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [adBannerText, handleCaught, handleRushExpired, settingsOpen]);

  /* ============================================================
     KEYBOARD & POINTER/TOUCH SWIPE CONTROLS
     ============================================================ */

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      const map: Record<string, number> = {
        ArrowUp: 0,
        w: 0,
        W: 0,
        ArrowRight: 1,
        d: 1,
        D: 1,
        ArrowDown: 2,
        s: 2,
        S: 2,
        ArrowLeft: 3,
        a: 3,
        A: 3,
      };
      if (map[e.key] !== undefined) {
        e.preventDefault();
        movePlayer(map[e.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movePlayer, settingsOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    soundEngine.unlockAndSync(simRef.current.started && !simRef.current.ended);
    touchStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!touchStartRef.current) return;
    const dx = e.clientX - touchStartRef.current.x;
    const dy = e.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      movePlayer(dx > 0 ? 1 : 3);
    } else {
      movePlayer(dy > 0 ? 2 : 0);
    }
  };

  /* ============================================================
     MODAL & PIT-STOP HANDLERS
     ============================================================ */

  const runCosyPitStop = (message: string, onComplete: () => void) => {
    soundEngine.unlockAndSync(false);
    soundEngine.playRefill();
    setScreen('playing');
    setAdBannerText(message);
    setTimeout(() => {
      setAdBannerText(null);
      onComplete();
      syncHudFromRef();
      persistCurrentState();
      setRenderTick((t) => t + 1);
    }, 1500);
  };

  const showAdError = (message: string) => {
    setAdBannerText(message);
    window.setTimeout(() => setAdBannerText(null), 2500);
  };

  const watchAd = (action: AdAction, onComplete: () => void) => {
    if (pendingAdRewardRef.current) return;

    const initializeAndOpenPlayer = window.initializeAndOpenPlayer;
    if (!initializeAndOpenPlayer) {
      showAdError('Ad service is unavailable. Please try again later.');
      return;
    }

    setAdLoadingAction(action);
    pendingAdRewardRef.current = onComplete;
    try {
      initializeAndOpenPlayer({
        apiKey: APPLIXIR_API_KEY,
        injectionElementId: 'applixir-ad-container',
        adStatusCallbackFn: (status) => {
          if (status.type !== 'complete') return;
          const reward = pendingAdRewardRef.current;
          pendingAdRewardRef.current = null;
          setAdLoadingAction(null);
          reward?.();
        },
        adErrorCallbackFn: (error) => {
          pendingAdRewardRef.current = null;
          setAdLoadingAction(null);
          console.error('Ad error:', error.getError().data);
          showAdError("Ad couldn't play. No reward was applied. Please try again.");
        },
      });
    } catch (error) {
      pendingAdRewardRef.current = null;
      setAdLoadingAction(null);
      console.error('Ad error:', error);
      showAdError("Ad couldn't play. No reward was applied. Please try again.");
    }
  };

  const handleSettlePatrol = () => {
    const s = simRef.current;
    const cost = currentBribeCost();
    if (s.cash < cost) return;
    soundEngine.unlockAndSync(true);
    soundEngine.playClick();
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
    watchAd('detour', () => {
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
    soundEngine.unlockAndSync(true);
    soundEngine.playRefill();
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
    watchAd('fuel', () => {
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
    watchAd('rush', () => {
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
    watchAd('nextRoute', () => {
      runCosyPitStop('Ad spot complete — tank refueled to 100% for next route.', () => {
        s.fuel = 100;
        generateMazeLevel(nextLvl, false);
      });
    });
  };

  /* ============================================================
     COMPUTED BOARD GEOMETRY (FRAMELESS EDGE-TO-EDGE STREET CANVAS)
     ============================================================ */

  const s = simRef.current;
  const gs = s.gridSize;
  const worldSize = Math.max(120, Math.min(boardDim.width, boardDim.height));
  const cellSize = worldSize / gs;
  const ox = (boardDim.width - worldSize) / 2;
  const oy = (boardDim.height - worldSize) / 2;

  const hopOffset =
    s.boardingHop > 0 ? Math.sin((1 - s.boardingHop) * Math.PI) * cellSize * 0.3 : 0;
  const inGrace = s.steps < COP_GRACE_STEPS;
  const playerInSafe = s.safeZoneSet.has(posKey(s.player.x, s.player.y)) && !s.ended;

  const activeConfig = getLevelConfig(level);
  const fuelPrice = currentFuelPrice();
  const maxAffordableFuel = Math.floor(Math.min(100 - fuel, cash / fuelPrice));
  const bribeCost = currentBribeCost();
  const wallThickness = Math.max(2.5, cellSize * 0.085);

  const hasResumeProgress =
    savedProgress !== null && (savedProgress.level > 1 || savedProgress.cash > 0);

  const currentTrackLabel = !musicOn
    ? 'MUTED'
    : activeTrack
      ? TRACK_LABELS[activeTrack]
      : 'SILENT (INTRO)';

  return (
    <div style={styles.container}>
      <style>{APP_ANIMATION_CSS}</style>
      <div id="applixir-ad-container" />

      <div style={styles.inner}>
        {/* CLEAN BRAND HEADER WITH SINGLE SETTINGS MODAL TRIGGER */}
        <header style={styles.topBrandingWrapper}>
          <div style={styles.logoContainer}>
            <div style={styles.logoTextRow}>
              <span style={styles.logoText}>Uthutho</span>
              <span style={styles.logoDot}>.</span>
            </div>
            <span style={styles.moveSmarter}>MOVE SMARTER</span>
          </div>

          <div style={styles.headerRightGroup}>
            <span
              className="uthutho-badge-snap"
              style={{
                ...styles.routePill,
                ...(isRushActive ? styles.rushPill : {}),
              }}
            >
              {isRushActive
                ? `RUSH ${String(level).padStart(2, '0')} · ${rushTimeLeft}s`
                : `ROUTE ${String(level).padStart(2, '0')}`}
            </span>

            <button
              type="button"
              style={styles.settingsTriggerBtn}
              onClick={() => {
                soundEngine.unlockAndSync(s.started && !s.ended);
                soundEngine.playClick();
                setSettingsOpen(true);
              }}
              aria-label="Open Settings"
            >
              <SettingsGearIcon color="#1ea2b1" />
              <span style={styles.settingsTriggerLabel}>SETTINGS</span>
            </button>
          </div>
        </header>

        {/* PROMINENT FOCAL METRICS: FUEL, CASH & STREAK */}
        <section aria-label="Core telemetry" style={styles.heroMetricsBar}>
          <LiquidFuelChip fuel={fuel} clock={s.clock} />

          <div style={styles.heroMetricCard}>
            <span style={styles.heroMetricLabel}>CASH</span>
            <span style={{ ...styles.heroMetricValue, color: '#1ea2b1' }}>R{cash}</span>
          </div>

          <BurningStreakChip streak={streak} popping={streakPopping} clock={s.clock} />
        </section>

        {/* FRAMELESS STREET CANVAS — INTEGRATED DIRECTLY INTO APP SURFACE */}
        <main
          ref={boardRef}
          style={styles.framelessCanvas}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
        >
          <svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${Math.max(1, boardDim.width)} ${Math.max(1, boardDim.height)}`}
            style={{ display: 'block', touchAction: 'none', userSelect: 'none' }}
          >
            <rect x={0} y={0} width={boardDim.width} height={boardDim.height} fill="#000000" />

            {/* Safe Zone Auras */}
            {Array.from(s.safeZoneSet).map((k) => {
              const [sx, sy] = k.split(',').map(Number);
              return (
                <rect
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
              <rect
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
            <g>
              {s.maze.map((row, y) =>
                row.map((c, x) => {
                  const px = ox + x * cellSize;
                  const py = oy + y * cellSize;
                  return (
                    <g key={`wall-${x}-${y}`}>
                      {c.walls[0] && (
                        <line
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
                        <line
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
                        <line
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
                        <line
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
                    </g>
                  );
                })
              )}
            </g>

            {/* Active Teal Route Highlights & Dashed Path */}
            {s.segmentRoute.length >= 2 && (
              <g>
                {s.segmentRoute.map((p, idx) => (
                  <rect
                    key={`rg-${idx}`}
                    x={ox + p.x * cellSize}
                    y={oy + p.y * cellSize}
                    width={cellSize}
                    height={cellSize}
                    fill="#1ea2b1"
                    fillOpacity={0.12}
                  />
                ))}
                <path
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
                    <g>
                      <circle cx={ex} cy={ey} r={cellSize * 0.2} fill="#1ea2b1" fillOpacity={0.35} />
                      <circle cx={ex} cy={ey} r={cellSize * 0.11} fill="#1ea2b1" />
                    </g>
                  );
                })()}
              </g>
            )}

            {/* Start Marker */}
            <g>
              <circle
                cx={ox + cellSize / 2}
                cy={oy + cellSize / 2}
                r={cellSize * 0.26}
                stroke="#10b981"
                strokeOpacity={0.75}
                strokeWidth={Math.max(1.5, cellSize * 0.04)}
                fill="#10b981"
                fillOpacity={0.16}
              />
              <circle
                cx={ox + cellSize / 2}
                cy={oy + cellSize / 2}
                r={cellSize * 0.1}
                fill="#10b981"
              />
            </g>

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
            <g
              transform={`translate(${ox + (gs - 1) * cellSize + cellSize / 2}, ${
                oy + (gs - 1) * cellSize + cellSize / 2
              })`}
            >
              <line
                x1={-cellSize * 0.16}
                y1={cellSize * 0.24}
                x2={-cellSize * 0.16}
                y2={-cellSize * 0.24}
                stroke="#ffffff"
                strokeWidth={Math.max(1.8, cellSize * 0.045)}
                strokeLinecap="round"
              />
              <rect
                x={-cellSize * 0.16}
                y={-cellSize * 0.24}
                width={cellSize * 0.34}
                height={cellSize * 0.22}
                rx={2}
                fill="#1ea2b1"
                stroke="#ffffff"
                strokeWidth={1}
              />
            </g>

            {/* Patrol Vans */}
            {s.cops.map((c, idx) => {
              const cx = ox + c.vx * cellSize + cellSize / 2;
              const cy = oy + c.vy * cellSize + cellSize / 2;
              return (
                <g key={`cop-${idx}`}>
                  <PoliceVanSvg
                    cx={cx}
                    cy={cy}
                    size={cellSize * 0.76}
                    facing={c.facing}
                    clock={s.clock}
                  />
                  {inGrace && (
                    <circle
                      cx={cx}
                      cy={cy - cellSize * 0.34}
                      r={cellSize * 0.08}
                      fill="#1ea2b1"
                      stroke="#000000"
                      strokeWidth={1.2}
                    />
                  )}
                </g>
              );
            })}

            {/* Player Toyota Quantum Taxi */}
            <g>
              <QuantumTaxiSvg
                cx={ox + s.playerVisual.x * cellSize + cellSize / 2}
                cy={oy + s.playerVisual.y * cellSize + cellSize / 2 - hopOffset}
                size={cellSize * 0.8}
                facing={s.playerFacing}
                isMoving={s.isTaxiMoving}
                clock={s.clock}
              />
              {playerInSafe && (
                <circle
                  cx={ox + s.playerVisual.x * cellSize + cellSize / 2}
                  cy={oy + s.playerVisual.y * cellSize - cellSize * 0.06 - hopOffset}
                  r={cellSize * 0.09}
                  fill="#10b981"
                  stroke="#000000"
                  strokeWidth={1.2}
                />
              )}
            </g>

            {/* Boarding Pulse Rings */}
            {s.hearts.map((h) => {
              const t = h.age / 0.9;
              const cx = ox + h.x * cellSize + cellSize / 2;
              const cy = oy + h.y * cellSize + cellSize / 2;
              return (
                <circle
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
                <text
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
                </text>
              );
            })}
          </svg>

          {/* PIT-STOP BANNER */}
          {adBannerText && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <div style={styles.eyebrow}>PIT STOP</div>
                <div style={styles.modalSub}>{adBannerText}</div>
                <div style={styles.pitBarTrack}>
                  <div style={styles.pitBarFill} />
                </div>
              </div>
            </div>
          )}

          {/* START OVERLAY */}
          {screen === 'start' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <div style={styles.eyebrow}>
                  UTHUTHO · {activeTrack ? TRACK_LABELS[activeTrack] : 'ROUTE RUNNER'}
                </div>
                <div style={styles.heroTitle}>
                  FIND YOUR
                  <br />
                  <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>WAY HOME.</span>
                </div>
                <div style={styles.modalSub}>
                  Open Settings anytime for audio, track switching, or a full route reset.
                </div>

                {hasResumeProgress && savedProgress && (
                  <div style={styles.savedProgressCard}>
                    <div style={styles.savedProgressLabel}>SAVED WALLET PROGRESS</div>
                    <div style={styles.savedProgressRow}>
                      <span style={styles.savedProgressRoute}>
                        ROUTE {String(savedProgress.level).padStart(2, '0')}
                      </span>
                      <span style={styles.savedProgressCash}>R{savedProgress.cash}</span>
                      <span style={styles.savedProgressMeta}>{savedProgress.fuel}% FUEL</span>
                    </div>
                  </div>
                )}

                <div style={styles.tutorialBox}>
                  <div style={styles.tutorialHeading}>HOW TO PLAY</div>
                  <div style={styles.tutorialLine}>
                    - Swipe anywhere on the street (or tap D-pad / arrows) to drive.
                  </div>
                  <div style={styles.tutorialLine}>
                    - Every 5th route locks a Rush Mode countdown timer.
                  </div>
                  <div style={styles.tutorialLine}>
                    - Keep your tank fueled and chain on-route fares for streak bonuses.
                  </div>
                </div>

                {hasResumeProgress && savedProgress ? (
                  <>
                    <button
                      type="button"
                      className="uthutho-cta-pulse"
                      style={styles.primaryBtn}
                      onClick={() => {
                        soundEngine.unlockAndSync(false);
                        soundEngine.playClick();
                        generateMazeLevel(savedProgress.level, false);
                      }}
                    >
                      CONTINUE ROUTE {String(savedProgress.level).padStart(2, '0')}
                    </button>
                    <button type="button" style={styles.ghostBtn} onClick={handleFullReset}>
                      RESET TO ROUTE 01 (R0)
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="uthutho-cta-pulse"
                    style={styles.primaryBtn}
                    onClick={() => {
                      soundEngine.unlockAndSync(false);
                      soundEngine.playClick();
                      generateMazeLevel(1, true);
                    }}
                  >
                    START DRIVE
                  </button>
                )}
              </div>
            </div>
          )}

          {/* LEVEL INTRO OVERLAY (SILENT) */}
          {screen === 'levelIntro' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <div style={styles.eyebrow}>{activeConfig.intro.eyebrow}</div>
                <div style={styles.heroTitle}>
                  {activeConfig.intro.titleTop}
                  <br />
                  <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>
                    {activeConfig.intro.titleHighlight}
                  </span>
                </div>
                <div style={styles.modalSub}>{activeConfig.intro.sub}</div>
                <div style={styles.tutorialBox}>
                  <div style={styles.tutorialHeading}>THIS ROUTE</div>
                  {activeConfig.intro.bullets.map((b, i) => (
                    <div key={i} style={styles.tutorialLine}>
                      - {b}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="uthutho-cta-pulse"
                  style={styles.primaryBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(false);
                    soundEngine.playClick();
                    simRef.current.started = true;
                    simRef.current.ended = false;
                    soundEngine.lockTrackForLevel('playing', level);
                    setScreen('playing');
                  }}
                >
                  {activeConfig.isRushMode
                    ? `LOCK TIMER (${activeConfig.rushSeconds}s) & GO`
                    : 'START ROUTE'}
                </button>
              </div>
            </div>
          )}

          {/* RUSH TIMER EXPIRED OVERLAY */}
          {screen === 'outOfTime' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <ClockLockVectorIcon size={28} color="#1ea2b1" />
                <div style={styles.eyebrow}>RUSH MODE · TIME UP</div>
                <div style={styles.heroTitle}>
                  CLOCK HIT
                  <br />
                  <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>ZERO.</span>
                </div>
                <div style={styles.modalSub}>
                  You ran out of locked Rush time before reaching the rank flag.
                </div>
                {!s.rushBonusUsed && (
                  <button
                    type="button"
                    style={{
                      ...styles.primaryBtn,
                      ...(adLoadingAction ? { opacity: 0.65, cursor: 'wait' } : {}),
                    }}
                    disabled={adLoadingAction !== null}
                    aria-busy={adLoadingAction === 'rush'}
                    onClick={handleExtraRushTime}
                  >
                    {adLoadingAction === 'rush' ? (
                      <>
                        <span className="uthutho-ad-spinner" aria-hidden="true" />
                        LOADING AD...
                      </>
                    ) : (
                      'WATCH AD · LOCK +12s EXTRA TIME'
                    )}
                  </button>
                )}
                <button
                  type="button"
                  style={s.rushBonusUsed ? styles.primaryBtn : styles.ghostBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(false);
                    soundEngine.playClick();
                    generateMazeLevel(level, false);
                  }}
                >
                  RETRY RUSH ROUTE {String(level).padStart(2, '0')}
                </button>
              </div>
            </div>
          )}

          {/* PATROL CHECKPOINT OVERLAY — COOL DRINK & TOYU BANTER */}
          {screen === 'busted' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <PatrolVectorIcon size={28} color="#1ea2b1" />
                <div style={styles.eyebrow}>{patrolQuote.eyebrow}</div>
                <div style={styles.heroTitle}>
                  {patrolQuote.headlineTop}
                  <br />
                  <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>
                    {patrolQuote.headlineHighlight}
                  </span>
                </div>

                <div style={styles.patrolQuoteBox}>
                  <div style={styles.patrolQuoteTag}>{patrolQuote.tag}</div>
                  <div style={styles.patrolQuoteText}>{patrolQuote.line}</div>
                </div>

                <button
                  type="button"
                  style={{
                    ...styles.primaryBtn,
                    ...(cash < bribeCost ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                  }}
                  disabled={cash < bribeCost}
                  onClick={handleSettlePatrol}
                >
                  {cash >= bribeCost
                    ? `COOL DRINK MONEY · R${bribeCost}`
                    : `NEED R${bribeCost} FOR COOL DRINK`}
                </button>
                {!s.adUsedForBribe && (
                  <button
                    type="button"
                    style={{
                      ...styles.altBtn,
                      ...(adLoadingAction ? { opacity: 0.65, cursor: 'wait' } : {}),
                    }}
                    disabled={adLoadingAction !== null}
                    aria-busy={adLoadingAction === 'detour'}
                    onClick={handleDetourPass}
                  >
                    {adLoadingAction === 'detour' ? (
                      <>
                        <span className="uthutho-ad-spinner" aria-hidden="true" />
                        LOADING AD...
                      </>
                    ) : (
                      'WATCH AD · SHADE & DETOUR PASS'
                    )}
                  </button>
                )}
                <button
                  type="button"
                  style={styles.ghostBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(false);
                    soundEngine.playClick();
                    generateMazeLevel(level, false);
                  }}
                >
                  RETRY THIS ROUTE
                </button>
              </div>
            </div>
          )}

          {/* OUT OF FUEL OVERLAY */}
          {screen === 'outOfFuel' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <PumpVectorIcon size={28} color="#1ea2b1" />
                <div style={styles.eyebrow}>TANK RUNNING LOW</div>
                <div style={styles.heroTitle}>
                  NEIGHBOUR
                  <br />
                  <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>SPLASH!</span>
                </div>
                <div style={styles.modalSub}>
                  A friendly local driver shares a splash of fuel so you can keep cruising.
                </div>
                <button type="button" style={styles.primaryBtn} onClick={handleNeighbourSplash}>
                  ACCEPT SPLASH (+45% FUEL)
                </button>
                <button
                  type="button"
                  style={styles.ghostBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(false);
                    soundEngine.playClick();
                    generateMazeLevel(level, false);
                  }}
                >
                  RETRY THIS ROUTE
                </button>
              </div>
            </div>
          )}

          {/* FUEL STATION SAFE ZONE OVERLAY */}
          {screen === 'refill' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.panel}>
                <PumpVectorIcon size={28} color="#1ea2b1" />
                <div style={styles.eyebrow}>FUEL STATION · SAFE ZONE</div>
                <div style={styles.heroTitle}>
                  REFILL
                  <br />
                  <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>TANK?</span>
                </div>
                <div style={styles.modalSub}>
                  Fuel is R{fuelPrice} per 1%. Cash: R{cash}. Tank: {fuel}%.
                </div>
                <button
                  type="button"
                  style={{
                    ...styles.primaryBtn,
                    ...(maxAffordableFuel <= 0 ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                  }}
                  disabled={maxAffordableFuel <= 0}
                  onClick={handleRefillCash}
                >
                  {maxAffordableFuel > 0
                    ? `REFILL ${maxAffordableFuel}% · R${maxAffordableFuel * fuelPrice}`
                    : 'NEED CASH TO REFILL'}
                </button>
                {!s.adUsedForFuel && (
                  <button
                    type="button"
                    style={{
                      ...styles.altBtn,
                      ...(adLoadingAction ? { opacity: 0.65, cursor: 'wait' } : {}),
                    }}
                    disabled={adLoadingAction !== null}
                    aria-busy={adLoadingAction === 'fuel'}
                    onClick={handleComplimentaryTopUp}
                  >
                    {adLoadingAction === 'fuel' ? (
                      <>
                        <span className="uthutho-ad-spinner" aria-hidden="true" />
                        LOADING AD...
                      </>
                    ) : (
                      'WATCH AD · COMPLIMENTARY TOP-UP'
                    )}
                  </button>
                )}
                <button
                  type="button"
                  style={styles.ghostBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(true);
                    soundEngine.playClick();
                    setScreen('playing');
                    simRef.current.started = true;
                    simRef.current.ended = false;
                  }}
                >
                  NOT NOW
                </button>
              </div>
            </div>
          )}

          {/* ROUTE COMPLETE EARNINGS BREAKDOWN OVERLAY */}
          {screen === 'finish' && (
            <div style={styles.overlay}>
              <div className="uthutho-summary-smash" style={styles.summaryPanel}>
                <div style={styles.celebratePill}>
                  <TrophyVectorIcon size={15} color="#000000" />
                  <span>ROUTE {String(level).padStart(2, '0')} CLEARED</span>
                </div>

                <div style={styles.summaryTitle}>
                  SHIFT <span style={{ color: '#1ea2b1', fontStyle: 'italic' }}>SETTLED.</span>
                </div>

                <div style={styles.breakdownCard}>
                  <div className="uthutho-row-stagger-1" style={styles.breakdownRow}>
                    <span style={styles.breakdownLabel}>
                      COMMUTER FARES ({routeBreakdown.pickupsCount})
                    </span>
                    <span style={styles.breakdownPos}>+R{routeBreakdown.baseFares}</span>
                  </div>

                  <div className="uthutho-row-stagger-2" style={styles.breakdownRow}>
                    <span style={styles.breakdownLabel}>
                      STREAK BONUS (PEAK x{routeBreakdown.peakStreak})
                    </span>
                    <span style={styles.breakdownPos}>+R{routeBreakdown.streakBonuses}</span>
                  </div>

                  {routeBreakdown.rushBonus > 0 && (
                    <div className="uthutho-row-stagger-3" style={styles.breakdownRow}>
                      <span style={styles.breakdownLabel}>RUSH CLOCK BONUS</span>
                      <span style={styles.breakdownPos}>+R{routeBreakdown.rushBonus}</span>
                    </div>
                  )}

                  {routeBreakdown.settlementsPaid > 0 && (
                    <div className="uthutho-row-stagger-3" style={styles.breakdownRow}>
                      <span style={styles.breakdownLabel}>COOL DRINK SETTLEMENT</span>
                      <span style={styles.breakdownNeg}>-R{routeBreakdown.settlementsPaid}</span>
                    </div>
                  )}

                  <div style={styles.breakdownDivider} />

                  <div className="uthutho-row-stagger-4" style={styles.breakdownTotalRow}>
                    <span style={styles.breakdownTotalLabel}>ROUTE NET</span>
                    <span style={styles.breakdownTotalVal}>+R{routeBreakdown.netEarned}</span>
                  </div>

                  <div style={styles.breakdownFootMeta}>
                    <span>CASH: R{cash}</span>
                    <span>FUEL LEFT: {fuel}% (-{routeBreakdown.fuelSpent}%)</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="uthutho-cta-pulse"
                  style={styles.primaryBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(false);
                    soundEngine.playClick();
                    generateMazeLevel(level + 1, false);
                  }}
                >
                  NEXT ROUTE ({String(level + 1).padStart(2, '0')})
                </button>

                {fuel < 100 && (
                  <button
                    type="button"
                    style={{
                      ...styles.altBtn,
                      ...(adLoadingAction ? { opacity: 0.65, cursor: 'wait' } : {}),
                    }}
                    disabled={adLoadingAction !== null}
                    aria-busy={adLoadingAction === 'nextRoute'}
                    onClick={handleWatchAdRefuelBeforeNextRound}
                  >
                    {adLoadingAction === 'nextRoute' ? (
                      <>
                        <span className="uthutho-ad-spinner" aria-hidden="true" />
                        LOADING AD...
                      </>
                    ) : (
                      `WATCH AD · REFUEL TO 100% FOR ROUTE ${String(level + 1).padStart(2, '0')}`
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
        </main>

        {/* COMPACT THUMB D-PAD & FOOTER */}
        <footer style={styles.footerRow}>
          <span style={styles.hintText}>
            {isRushActive
              ? `RUSH ${rushTimeLeft}s · ${s.gasStations.length} GAS`
              : `SWIPE OR TAP · ${s.gasStations.length} GAS & START SAFE`}
          </span>
          <div style={styles.dpadRow}>
            <button type="button" style={styles.dpadBtn} onClick={() => movePlayer(3)}>
              ◀
            </button>
            <button type="button" style={styles.dpadBtn} onClick={() => movePlayer(0)}>
              ▲
            </button>
            <button type="button" style={styles.dpadBtn} onClick={() => movePlayer(2)}>
              ▼
            </button>
            <button type="button" style={styles.dpadBtn} onClick={() => movePlayer(1)}>
              ▶
            </button>
          </div>
        </footer>

        {/* SETTINGS MODAL (CONSOLIDATES MUSIC, SFX, GROOVE PREVIEW & RESET) */}
        {settingsOpen && (
          <div
            style={styles.modalBackdrop}
            onClick={() => setSettingsOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
          >
            <div
              className="uthutho-summary-smash"
              style={styles.settingsModalCard}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={styles.settingsHeader}>
                <div>
                  <div style={styles.eyebrow}>APP PREFERENCES</div>
                  <div style={styles.settingsTitle}>Settings</div>
                </div>
                <button
                  type="button"
                  style={styles.closeModalBtn}
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close Settings"
                >
                  <CloseXIcon />
                </button>
              </div>

              <div style={styles.settingsRow}>
                <div>
                  <div style={styles.settingsItemTitle}>Background Groove</div>
                  <div style={styles.settingsItemSub}>Current: {currentTrackLabel}</div>
                </div>
                <button
                  type="button"
                  style={{
                    ...styles.settingTogglePill,
                    ...(musicOn ? styles.settingToggleOn : {}),
                  }}
                  onClick={() => {
                    const next = !musicOn;
                    setMusicOn(next);
                    soundEngine.setMusicEnabled(next);
                    if (next) {
                      soundEngine.lockTrackForLevel(screen, level);
                      soundEngine.unlockAndSync(s.started && !s.ended);
                      soundEngine.playClick();
                    }
                  }}
                >
                  {musicOn ? 'ON' : 'OFF'}
                </button>
              </div>

              <div style={styles.settingsRow}>
                <div>
                  <div style={styles.settingsItemTitle}>Sound Effects</div>
                  <div style={styles.settingsItemSub}>Engine taps, fares & patrol alerts</div>
                </div>
                <button
                  type="button"
                  style={{
                    ...styles.settingTogglePill,
                    ...(sfxOn ? styles.settingToggleOn : {}),
                  }}
                  onClick={() => {
                    const next = !sfxOn;
                    setSfxOn(next);
                    soundEngine.sfxEnabled = next;
                    if (next) {
                      soundEngine.unlockAndSync(s.started && !s.ended);
                      soundEngine.playClick();
                    }
                  }}
                >
                  {sfxOn ? 'ON' : 'MUTED'}
                </button>
              </div>

              <div style={styles.settingsRow}>
                <div>
                  <div style={styles.settingsItemTitle}>Groove Track</div>
                  <div style={styles.settingsItemSub}>Cycle soundtrack style</div>
                </div>
                <button
                  type="button"
                  style={styles.cycleTrackBtn}
                  onClick={() => {
                    soundEngine.unlockAndSync(s.started && !s.ended);
                    soundEngine.cycleTrack();
                    soundEngine.playClick();
                  }}
                >
                  {currentTrackLabel}
                </button>
              </div>

              <div style={styles.breakdownDivider} />

              <button type="button" style={styles.resetDangerBtn} onClick={handleFullReset}>
                RESET PROGRESS TO ROUTE 01 (R0)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   STYLES — FRAMELESS UTHUTHO APP SURFACE (#000000, #111111, #1EA2B1)
   ============================================================ */

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: '100%',
    height: '100dvh',
    minHeight: 520,
    backgroundColor: '#000000',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
    color: '#ffffff',
    overflow: 'hidden',
    boxSizing: 'border-box',
  },
  inner: {
    flex: 1,
    maxWidth: 640,
    width: '100%',
    margin: '0 auto',
    padding: '12px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    boxSizing: 'border-box',
  },
  topBrandingWrapper: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexShrink: 0,
  },
  logoContainer: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
  },
  logoTextRow: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  logoText: {
    fontSize: 24,
    fontWeight: 900,
    color: '#ffffff',
    letterSpacing: -1,
    lineHeight: '26px',
  },
  logoDot: {
    fontSize: 28,
    fontWeight: 900,
    color: '#1ea2b1',
    marginLeft: 1,
    lineHeight: '26px',
  },
  moveSmarter: {
    fontSize: 10,
    fontWeight: 800,
    color: '#999999',
    letterSpacing: 1.6,
    marginTop: 1,
  },
  headerRightGroup: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routePill: {
    backgroundColor: '#111111',
    border: '1px solid #222222',
    color: '#1ea2b1',
    fontSize: 11,
    fontWeight: 900,
    letterSpacing: 1.1,
    padding: '7px 12px',
    borderRadius: 999,
  },
  rushPill: {
    backgroundColor: 'rgba(30, 162, 177, 0.2)',
    borderColor: '#1ea2b1',
    color: '#ffffff',
  },
  settingsTriggerBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    height: 36,
    padding: '0 13px',
    borderRadius: 18,
    backgroundColor: '#111111',
    border: '1px solid #222222',
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 1,
    cursor: 'pointer',
  },
  settingsTriggerLabel: {
    color: '#ffffff',
  },

  /* PROMINENT THREE-PILLAR FOCUS BAR: FUEL, CASH, STREAK */
  heroMetricsBar: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 10,
    flexShrink: 0,
  },
  heroMetricCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#111111',
    border: '1.5px solid #222222',
    borderRadius: 18,
    padding: '10px 14px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 2,
    transition: 'transform 0.14s ease, border-color 0.2s ease',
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
    fontWeight: 900,
    letterSpacing: 1.5,
    color: '#888888',
  },
  heroMetricValue: {
    fontSize: 22,
    fontWeight: 900,
    lineHeight: '25px',
    letterSpacing: -0.5,
    color: '#ffffff',
  },

  /* FRAMELESS CANVAS — NO CARD BORDER OR ROUNDED BOX FRAME */
  framelessCanvas: {
    position: 'relative',
    flex: 1,
    minHeight: 0,
    width: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    touchAction: 'none',
    userSelect: 'none',
  },

  overlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.88)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 10,
  },
  panel: {
    width: '100%',
    maxWidth: 350,
    backgroundColor: '#111111',
    border: '1px solid #222222',
    borderRadius: 28,
    padding: 22,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 10,
    textAlign: 'center',
    boxSizing: 'border-box',
  },
  patrolQuoteBox: {
    width: '100%',
    backgroundColor: '#000000',
    border: '1px solid #1ea2b1',
    borderRadius: 18,
    padding: '12px 14px',
    display: 'flex',
    flexDirection: 'column',
    gap: 5,
    textAlign: 'left',
    boxSizing: 'border-box',
  },
  patrolQuoteTag: {
    fontSize: 9,
    fontWeight: 900,
    letterSpacing: 1.5,
    color: '#1ea2b1',
  },
  patrolQuoteText: {
    fontSize: 12,
    lineHeight: '18px',
    fontWeight: 600,
    color: '#ffffff',
  },
  summaryPanel: {
    width: '100%',
    maxWidth: 356,
    backgroundColor: '#111111',
    border: '2px solid #1ea2b1',
    borderRadius: 28,
    padding: 20,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 11,
    textAlign: 'center',
    boxSizing: 'border-box',
  },
  celebratePill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1ea2b1',
    color: '#000000',
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 1.4,
    padding: '5px 12px',
    borderRadius: 999,
  },
  summaryTitle: {
    fontSize: 28,
    lineHeight: '30px',
    fontWeight: 900,
    color: '#ffffff',
    letterSpacing: -0.6,
  },
  breakdownCard: {
    width: '100%',
    backgroundColor: '#000000',
    border: '1px solid #222222',
    borderRadius: 20,
    padding: '12px 14px',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    boxSizing: 'border-box',
  },
  breakdownRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 0.6,
  },
  breakdownLabel: {
    color: '#999999',
  },
  breakdownPos: {
    color: '#1ea2b1',
    fontWeight: 900,
  },
  breakdownNeg: {
    color: '#ff6b72',
    fontWeight: 900,
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: '#222222',
    margin: '2px 0',
  },
  breakdownTotalRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: 14,
    fontWeight: 900,
  },
  breakdownTotalLabel: {
    color: '#ffffff',
    letterSpacing: 0.8,
  },
  breakdownTotalVal: {
    color: '#1ea2b1',
    fontSize: 16,
  },
  breakdownFootMeta: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: 10,
    fontWeight: 800,
    color: '#666666',
    paddingTop: 2,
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
    width: '100%',
    height: '100%',
    backgroundColor: '#1ea2b1',
    animation: 'progressSweep 1.4s linear infinite',
  },
  eyebrow: {
    fontSize: 10,
    letterSpacing: 2,
    color: '#1ea2b1',
    fontWeight: 800,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 28,
    lineHeight: '30px',
    color: '#ffffff',
    fontWeight: 900,
    textAlign: 'center',
    letterSpacing: -0.6,
  },
  modalSub: {
    fontSize: 12,
    color: '#999999',
    lineHeight: '18px',
    textAlign: 'center',
    maxWidth: 290,
  },
  savedProgressCard: {
    width: '100%',
    backgroundColor: '#000000',
    border: '1px solid #1ea2b1',
    borderRadius: 16,
    padding: '10px 14px',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    boxSizing: 'border-box',
  },
  savedProgressLabel: {
    fontSize: 9,
    fontWeight: 800,
    letterSpacing: 1.6,
    color: '#666666',
    textAlign: 'left',
  },
  savedProgressRow: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  savedProgressRoute: {
    fontSize: 13,
    fontWeight: 900,
    color: '#ffffff',
  },
  savedProgressCash: {
    fontSize: 15,
    fontWeight: 900,
    color: '#1ea2b1',
  },
  savedProgressMeta: {
    fontSize: 12,
    fontWeight: 800,
    color: '#cccccc',
  },
  tutorialBox: {
    width: '100%',
    maxHeight: 145,
    overflowY: 'auto',
    backgroundColor: '#000000',
    border: '1px solid #222222',
    borderRadius: 18,
    padding: 12,
    textAlign: 'left',
    boxSizing: 'border-box',
  },
  tutorialHeading: {
    color: '#1ea2b1',
    fontSize: 10,
    fontWeight: 800,
    letterSpacing: 1.8,
    marginBottom: 6,
  },
  tutorialLine: {
    color: '#cccccc',
    fontSize: 11,
    lineHeight: '17px',
  },
  primaryBtn: {
    backgroundColor: '#1ea2b1',
    color: '#000000',
    fontSize: 12,
    fontWeight: 900,
    letterSpacing: 1,
    border: 'none',
    borderRadius: 16,
    padding: '13px 22px',
    minWidth: 220,
    cursor: 'pointer',
  },
  altBtn: {
    backgroundColor: '#1a1a1a',
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 0.7,
    border: '1px solid #222222',
    borderRadius: 16,
    padding: '11px 18px',
    minWidth: 220,
    cursor: 'pointer',
  },
  ghostBtn: {
    backgroundColor: 'transparent',
    border: 'none',
    color: '#666666',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 1,
    padding: '6px 12px',
    cursor: 'pointer',
  },
  footerRow: {
    height: 38,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 2px',
  },
  hintText: {
    color: '#666666',
    fontSize: 10,
    fontWeight: 800,
    letterSpacing: 1.3,
  },
  dpadRow: {
    display: 'flex',
    flexDirection: 'row',
    gap: 8,
  },
  dpadBtn: {
    width: 36,
    height: 32,
    borderRadius: 12,
    backgroundColor: '#111111',
    border: '1px solid #222222',
    color: '#1ea2b1',
    fontSize: 12,
    fontWeight: 900,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    padding: 0,
  },

  /* SETTINGS MODAL STYLES */
  modalBackdrop: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 50,
  },
  settingsModalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#111111',
    border: '1.5px solid #1ea2b1',
    borderRadius: 28,
    padding: 22,
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
    boxSizing: 'border-box',
  },
  settingsHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  settingsTitle: {
    fontSize: 22,
    fontWeight: 900,
    color: '#ffffff',
    letterSpacing: -0.4,
  },
  closeModalBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#000000',
    border: '1px solid #222222',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    padding: 0,
  },
  settingsRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#000000',
    border: '1px solid #222222',
    borderRadius: 18,
    padding: '12px 14px',
  },
  settingsItemTitle: {
    fontSize: 13,
    fontWeight: 800,
    color: '#ffffff',
  },
  settingsItemSub: {
    fontSize: 11,
    color: '#888888',
    marginTop: 2,
  },
  settingTogglePill: {
    minWidth: 74,
    padding: '8px 14px',
    borderRadius: 14,
    backgroundColor: '#1a1a1a',
    border: '1px solid #333333',
    color: '#999999',
    fontSize: 11,
    fontWeight: 900,
    letterSpacing: 0.8,
    cursor: 'pointer',
  },
  settingToggleOn: {
    backgroundColor: '#1ea2b1',
    borderColor: '#1ea2b1',
    color: '#000000',
  },
  cycleTrackBtn: {
    padding: '8px 12px',
    borderRadius: 14,
    backgroundColor: '#111111',
    border: '1px solid #1ea2b1',
    color: '#1ea2b1',
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 0.9,
    cursor: 'pointer',
  },
  resetDangerBtn: {
    width: '100%',
    padding: '12px 16px',
    borderRadius: 16,
    backgroundColor: '#1c0f12',
    border: '1px solid #ff6b72',
    color: '#ff858b',
    fontSize: 11,
    fontWeight: 900,
    letterSpacing: 1,
    cursor: 'pointer',
  },
};