import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ArrowLeft, Car, ChevronRight } from 'lucide-react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import {
  ArcadeGameOver,
  ArcadeHud,
  ArcadeReadyPanel,
  ArcadeShell,
  useArcadeBestScore,
  useArcadeRewardedAd,
} from './ArcadeChrome';

type TrafficKind = 'fare' | 'patrol';

interface TrafficItem {
  id: number;
  lane: number;
  y: number;
  kind: TrafficKind;
}

interface TaxiSimulation {
  lane: number;
  items: TrafficItem[];
  score: number;
  lives: number;
  elapsed: number;
  spawnIn: number;
  nextId: number;
}

type TaxiSnapshot = TaxiSimulation;

const WIDTH = 360;
const HEIGHT = 560;
const PLAYER_Y = 438;
const LANES = [0, 1, 2];
const ACCENT = '#f4c542';

function makeSimulation(): TaxiSimulation {
  return {
    lane: 1,
    items: [],
    score: 0,
    lives: 3,
    elapsed: 0,
    spawnIn: 0.7,
    nextId: 1,
  };
}

function cloneSnapshot(simulation: TaxiSimulation): TaxiSnapshot {
  return { ...simulation, items: simulation.items.slice() };
}

export default function TaxiChasers() {
  const simulationRef = useRef<TaxiSimulation>(makeSimulation());
  const [game, setGame] = useState<TaxiSnapshot>(() => cloneSnapshot(simulationRef.current));
  const [status, setStatus] = useState<'ready' | 'playing' | 'over'>('ready');
  const [continueUsed, setContinueUsed] = useState(false);
  const { activeAction, adsAvailable, adMessage, clearAdMessage, showRewardedAd } = useArcadeRewardedAd();
  const bestScore = useArcadeBestScore('arcade-taxi-chasers-best', game.score);

  const changeLane = useCallback((direction: number) => {
    const simulation = simulationRef.current;
    simulation.lane = Math.max(0, Math.min(LANES.length - 1, simulation.lane + direction));
    setGame(cloneSnapshot(simulation));
  }, []);

  const startGame = useCallback(() => {
    const simulation = makeSimulation();
    simulationRef.current = simulation;
    setGame(cloneSnapshot(simulation));
    setContinueUsed(false);
    clearAdMessage();
    setStatus('playing');
  }, [clearAdMessage]);

  const continueWithExtraLife = useCallback(() => {
    clearAdMessage();
    showRewardedAd('arcadeExtraLife', () => {
      const simulation = simulationRef.current;
      simulation.lives = 1;
      simulation.items = simulation.items.filter((item) => Math.abs(item.y - PLAYER_Y) > 85);
      setGame(cloneSnapshot(simulation));
      setContinueUsed(true);
      setStatus('playing');
    });
  }, [clearAdMessage, showRewardedAd]);

  useEffect(() => {
    if (Platform.OS !== 'web' || status !== 'playing') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') {
        event.preventDefault();
        changeLane(-1);
      } else if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') {
        event.preventDefault();
        changeLane(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [changeLane, status]);

  useEffect(() => {
    if (status !== 'playing') return;
    let frameId = 0;
    let previousTime = 0;
    let lastPublish = 0;
    let active = true;

    const tick = (time: number) => {
      if (!active) return;
      const delta = previousTime === 0 ? 0 : Math.min((time - previousTime) / 1000, 0.04);
      previousTime = time;
      const simulation = simulationRef.current;
      simulation.elapsed += delta;
      simulation.spawnIn -= delta;

      if (simulation.spawnIn <= 0) {
        simulation.items.push({
          id: simulation.nextId++,
          lane: Math.floor(Math.random() * LANES.length),
          y: -35,
          kind: Math.random() < 0.32 ? 'fare' : 'patrol',
        });
        simulation.spawnIn = 0.9 * (0.85 + Math.random() * 0.3);
      }

      const remaining: TrafficItem[] = [];
      for (const item of simulation.items) {
        const previousY = item.y;
        item.y += delta * 220;
        if (previousY < PLAYER_Y && item.y >= PLAYER_Y) {
          if (item.kind === 'fare' && item.lane === simulation.lane) {
            simulation.score += 25;
          } else if (item.kind === 'patrol' && item.lane === simulation.lane) {
            simulation.lives = Math.max(0, simulation.lives - 1);
          } else if (item.kind === 'patrol') {
            simulation.score += 5;
          }
        }
        if (item.y < HEIGHT + 40) remaining.push(item);
      }
      simulation.items = remaining;

      if (time - lastPublish >= 1000 / 30 || simulation.lives === 0) {
        lastPublish = time;
        setGame(cloneSnapshot(simulation));
      }
      if (simulation.lives === 0) {
        setStatus('over');
        return;
      }
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(frameId);
    };
  }, [status]);

  const ready = status === 'ready';
  const gameOver = status === 'over';

  return (
    <ArcadeShell title="Taxi Chasers" eyebrow="3D CITY RUN" accent={ACCENT}>
      <ArcadeHud
        accent={ACCENT}
        metrics={[
          { label: 'SCORE', value: game.score.toString().padStart(4, '0') },
          { label: 'BEST', value: bestScore },
          { label: 'LIVES', value: '♥'.repeat(game.lives) || '—' },
        ]}
      />
      <View style={styles.stage}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid meet">
          <Rect width={WIDTH} height={HEIGHT} fill="#bd7659" />
          <Circle cx={278} cy={100} r={32} fill="#ffd68a" opacity={0.9} />
          <Rect x={0} y={157} width={43} height={145} fill="#6e5960" />
          <Rect x={48} y={126} width={34} height={176} fill="#805d60" />
          <Rect x={287} y={141} width={35} height={161} fill="#72545c" />
          <Rect x={328} y={113} width={38} height={189} fill="#66545c" />
          {[12, 57, 295, 340].map((x) => (
            <G key={x}>
              <Rect x={x} y={181} width={8} height={9} fill="#f3cf83" opacity={0.8} />
              <Rect x={x} y={205} width={8} height={9} fill="#f3cf83" opacity={0.65} />
              <Rect x={x} y={229} width={8} height={9} fill="#f3cf83" opacity={0.5} />
            </G>
          ))}
          <Path d="M155 88 L205 88 L366 560 L-6 560 Z" fill="#303941" />
          <Path d="M155 88 L8 560" stroke={ACCENT} strokeWidth={4} />
          <Path d="M205 88 L352 560" stroke={ACCENT} strokeWidth={4} />
          <Path d="M178 92 L180 560 M182 92 L180 560" stroke="#65717a" strokeWidth={1} />
          {Array.from({ length: 10 }, (_, index) => {
            const y = 100 + ((index * 68 + game.elapsed * 170) % 460);
            const progress = (y - 88) / 472;
            const halfWidth = 22 + progress * 145;
            return (
              <G key={index}>
                <Path
                  d={`M${180 - halfWidth * 0.34} ${y} L${180 - halfWidth * 0.34 - 4} ${y + 10 + progress * 25}`}
                  stroke="#e4d7b5"
                  strokeWidth={2 + progress * 4}
                />
                <Path
                  d={`M${180 + halfWidth * 0.34} ${y} L${180 + halfWidth * 0.34 + 4} ${y + 10 + progress * 25}`}
                  stroke="#e4d7b5"
                  strokeWidth={2 + progress * 4}
                />
              </G>
            );
          })}
          {game.items.map((item) => {
            const progress = Math.max(0, Math.min(1, (item.y + 35) / (HEIGHT + 35)));
            const halfWidth = 20 + progress * 145;
            const x = 180 + (item.lane - 1) * halfWidth * 0.57;
            const y = 45 + progress * 510;
            const scale = 0.36 + progress * 0.8;
            return item.kind === 'fare' ? (
              <G key={item.id} transform={`translate(${x} ${y}) scale(${scale})`}>
                <Circle r={11} fill={ACCENT} stroke="#fff0a8" strokeWidth={3} />
                <SvgText y={4} fill="#654a04" fontSize={11} fontWeight="bold" textAnchor="middle">$</SvgText>
              </G>
            ) : (
              <TaxiCar key={item.id} x={x} y={y} scale={scale} color="#fb5c67" police />
            );
          })}
          <TaxiCar x={180 + (game.lane - 1) * 76} y={450} scale={1.08} color={ACCENT} />
          <SvgText x={180} y={530} fill="#fff1d2" fontSize={10} textAnchor="middle" letterSpacing={1.5}>
            3D CITY RUN · DODGE TRAFFIC · COLLECT FARES
          </SvgText>
        </Svg>
        {ready ? (
          <ArcadeReadyPanel
            title="Taxi Chasers"
            instructions="Dodge patrol cars, switch lanes, and collect fares on a perspective city road."
            accent={ACCENT}
            onStart={startGame}
          />
        ) : null}
        {gameOver ? (
          <ArcadeGameOver
            score={game.score}
            bestScore={bestScore}
            summary="The patrol caught up. Watch a short ad for one extra life, or start a fresh run."
            accent={ACCENT}
            rewardLabel="WATCH AD · EXTRA LIFE"
            rewardUsed={continueUsed}
            adsAvailable={adsAvailable}
            adLoading={activeAction === 'arcadeExtraLife'}
            adMessage={adMessage}
            onRetry={startGame}
            onWatchAd={continueWithExtraLife}
          />
        ) : null}
      </View>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch to the left lane"
          onPress={() => changeLane(-1)}
          style={styles.directionButton}
        >
          <ArrowLeft color="#f4f7f8" size={22} />
          <Text style={styles.controlHint}>LEFT</Text>
        </Pressable>
        <View style={styles.controlCenter}>
          <Car color={ACCENT} size={19} />
          <Text style={[styles.controlHint, { color: ACCENT }]}>CHANGE LANE</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch to the right lane"
          onPress={() => changeLane(1)}
          style={styles.directionButton}
        >
          <ChevronRight color="#f4f7f8" size={22} />
          <Text style={styles.controlHint}>RIGHT</Text>
        </Pressable>
      </View>
    </ArcadeShell>
  );
}

function TaxiCar({ x, y, scale, color, police = false }: {
  x: number;
  y: number;
  scale: number;
  color: string;
  police?: boolean;
}) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Rect x={-23} y={-31} width={46} height={62} rx={11} fill={color} stroke={police ? '#ffd0d0' : '#fff0a8'} strokeWidth={2} />
      <Path d="M-16 -23 Q0 -33 16 -23 L13 -5 L-13 -5 Z" fill="#d8eff1" />
      <Rect x={-18} y={-1} width={36} height={16} rx={4} fill={police ? '#f5f7fa' : '#f7d96c'} opacity={0.95} />
      <Rect x={-20} y={21} width={10} height={7} rx={2} fill="#11171b" />
      <Rect x={10} y={21} width={10} height={7} rx={2} fill="#11171b" />
      <Rect x={-17} y={-29} width={10} height={4} rx={2} fill="#fff3c2" />
      <Rect x={7} y={-29} width={10} height={4} rx={2} fill="#fff3c2" />
      {police ? <Rect x={-8} y={-34} width={16} height={4} rx={2} fill="#f3f6ff" /> : null}
      {!police ? (
        <SvgText y={10} fill="#40330c" fontSize={7} fontWeight="bold" textAnchor="middle">TAXI</SvgText>
      ) : null}
    </G>
  );
}

const styles = StyleSheet.create({
  stage: {
    backgroundColor: '#bd7659',
    borderColor: '#26323a',
    borderRadius: 19,
    borderWidth: 1,
    flex: 1,
    minHeight: 280,
    overflow: 'hidden',
    position: 'relative',
  },
  controls: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 13,
    justifyContent: 'center',
    minHeight: 80,
    paddingVertical: 10,
  },
  directionButton: {
    alignItems: 'center',
    backgroundColor: '#10161b',
    borderColor: '#26323a',
    borderRadius: 14,
    borderWidth: 1,
    gap: 2,
    height: 58,
    justifyContent: 'center',
    width: 76,
  },
  controlCenter: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  controlHint: {
    color: '#8b9aa3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
});
