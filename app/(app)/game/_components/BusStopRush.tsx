import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ArrowUp } from 'lucide-react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import {
  ArcadeGameOver,
  ArcadeHud,
  ArcadeReadyPanel,
  ArcadeShell,
  useArcadeBestScore,
  useArcadeRewardedAd,
} from './ArcadeChrome';

type ObstacleKind = 'fare' | 'pothole';

interface RunnerItem {
  id: number;
  y: number;
  kind: ObstacleKind;
}

interface RunnerSimulation {
  items: RunnerItem[];
  score: number;
  lives: number;
  elapsed: number;
  spawnIn: number;
  nextId: number;
  jumpTime: number;
}

interface RunnerSnapshot extends RunnerSimulation {
  jumping: boolean;
}

const WIDTH = 360;
const HEIGHT = 560;
const PLAYER_Y = 438;
const ACCENT = '#34d399';

function makeSimulation(): RunnerSimulation {
  return {
    items: [],
    score: 0,
    lives: 3,
    elapsed: 0,
    spawnIn: 0.75,
    nextId: 1,
    jumpTime: 0,
  };
}

function cloneSnapshot(simulation: RunnerSimulation): RunnerSnapshot {
  return {
    ...simulation,
    items: simulation.items.slice(),
    jumping: simulation.jumpTime > 0,
  };
}

export default function BusStopRush() {
  const simulationRef = useRef<RunnerSimulation>(makeSimulation());
  const [game, setGame] = useState<RunnerSnapshot>(() => cloneSnapshot(simulationRef.current));
  const [status, setStatus] = useState<'ready' | 'playing' | 'over'>('ready');
  const [continueUsed, setContinueUsed] = useState(false);
  const { activeAction, adsAvailable, adMessage, clearAdMessage, showRewardedAd } = useArcadeRewardedAd();
  const bestScore = useArcadeBestScore('arcade-bus-stop-rush-best', game.score);

  const startGame = useCallback(() => {
    const simulation = makeSimulation();
    simulationRef.current = simulation;
    setGame(cloneSnapshot(simulation));
    setContinueUsed(false);
    clearAdMessage();
    setStatus('playing');
  }, [clearAdMessage]);

  const jump = useCallback(() => {
    if (status !== 'playing') return;
    simulationRef.current.jumpTime = 0.68;
    setGame(cloneSnapshot(simulationRef.current));
  }, [status]);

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
      if (event.code === 'Space' || event.key === 'ArrowUp' || event.key.toLowerCase() === 'w') {
        event.preventDefault();
        jump();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jump, status]);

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
      simulation.jumpTime = Math.max(0, simulation.jumpTime - delta);
      simulation.spawnIn -= delta;

      if (simulation.spawnIn <= 0) {
        simulation.items.push({
          id: simulation.nextId++,
          y: -35,
          kind: Math.random() < 0.42 ? 'fare' : 'pothole',
        });
        simulation.spawnIn = 1.05 * (0.85 + Math.random() * 0.3);
      }

      const remaining: RunnerItem[] = [];
      for (const item of simulation.items) {
        const previousY = item.y;
        item.y += delta * 225;
        if (previousY < PLAYER_Y && item.y >= PLAYER_Y) {
          if (item.kind === 'fare') {
            simulation.score += 25;
          } else if (simulation.jumpTime > 0) {
            simulation.score += 10;
          } else {
            simulation.lives = Math.max(0, simulation.lives - 1);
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
    <ArcadeShell title="Bus Stop Rush" eyebrow="SIDE-SCROLL PLATFORMER" accent={ACCENT}>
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
          <Rect width={WIDTH} height={HEIGHT} fill="#b4e5cf" />
          <Circle cx={290} cy={90} r={28} fill="#ffda77" />
          <Path d="M0 260 L35 260 L35 185 L78 185 L78 237 L105 237 L105 167 L153 167 L153 246 L195 246 L195 195 L239 195 L239 255 L282 255 L282 173 L329 173 L329 245 L360 245 L360 420 L0 420 Z" fill="#80bca2" />
          {[43, 88, 122, 214, 254, 300, 338].map((x) => (
            <Rect key={x} x={x} y={211 + (x % 3) * 15} width={7} height={10} fill="#d6f1dc" opacity={0.8} />
          ))}
          <Path d="M0 402 L360 402 L360 560 L0 560 Z" fill="#568b62" />
          <Path d="M0 402 L360 402" stroke="#d7bb79" strokeWidth={8} />
          {Array.from({ length: 9 }, (_, index) => {
            const x = index * 56 - (game.elapsed * 115) % 56;
            return <Path key={index} d={`M${x} 434 l24 0 m12 0 l20 0`} stroke="#82aa6e" strokeWidth={3} />;
          })}
          {game.items.map((item) => {
            const progress = Math.max(0, Math.min(1, (item.y + 35) / (HEIGHT + 35)));
            const x = 330 - progress * 310;
            return item.kind === 'fare' ? (
              <G key={item.id}>
                <Circle cx={x} cy={352} r={13} fill="#f4c542" stroke="#fff0a8" strokeWidth={3} />
                <SvgText x={x} y={356} fill="#654a04" fontSize={11} fontWeight="bold" textAnchor="middle">$</SvgText>
              </G>
            ) : (
              <Path
                key={item.id}
                d={`M${x - 18} 402 L${x - 13} 380 L${x - 5} 393 L${x + 2} 374 L${x + 10} 394 L${x + 18} 383 L${x + 21} 402 Z`}
                fill="#9e553d"
                stroke="#60382f"
                strokeWidth={2}
              />
            );
          })}
          <RunnerCharacter x={84} y={game.jumping ? 333 : 397} />
          <SvgText x={180} y={530} fill="#eafff0" fontSize={10} textAnchor="middle" letterSpacing={1.5}>
            JUMP THE POTHOLES · GRAB THE FARES
          </SvgText>
        </Svg>
        {ready ? (
          <ArcadeReadyPanel
            title="Bus Stop Rush"
            instructions="Run the route, leap over potholes, and collect fares. Tap JUMP or press Space."
            accent={ACCENT}
            onStart={startGame}
          />
        ) : null}
        {gameOver ? (
          <ArcadeGameOver
            score={game.score}
            bestScore={bestScore}
            summary="The potholes caught you. Watch an ad to jump back into the route with one extra life."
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Jump over the potholes"
        disabled={status !== 'playing'}
        onPress={jump}
        style={({ pressed }) => [
          styles.jumpButton,
          { borderColor: ACCENT, backgroundColor: pressed ? '#34d39952' : '#34d39918' },
          status !== 'playing' ? styles.disabled : null,
        ]}
      >
        <ArrowUp color={ACCENT} size={19} />
        <Text style={styles.jumpText}>JUMP</Text>
        <Text style={styles.controlHint}>Leap over potholes</Text>
      </Pressable>
    </ArcadeShell>
  );
}

function RunnerCharacter({ x, y }: { x: number; y: number }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      <Path d="M-10 -25 L-17 -10 L-22 0 M10 -25 L16 -11 L23 -7" stroke="#362d38" strokeWidth={5} strokeLinecap="round" />
      <Rect x={-12} y={-47} width={24} height={27} rx={7} fill="#168f72" stroke="#eaf7ff" strokeWidth={1.5} />
      <Circle cx={0} cy={-56} r={11} fill="#c9825f" stroke="#ffe0bd" strokeWidth={1.5} />
      <Path d="M-10 -61 Q0 -73 11 -61 L10 -57 L-10 -57 Z" fill="#f2be58" />
      <Path d="M-10 -44 L0 -38 L10 -44" fill="none" stroke="#ffe9a6" strokeWidth={2} />
      <Path d="M-7 -20 L-11 -6 L-14 0 M7 -20 L12 -8 L15 0" stroke="#263542" strokeWidth={5} strokeLinecap="round" />
      <Rect x={-21} y={-1} width={12} height={5} rx={2} fill="#f4f1e8" />
      <Rect x={9} y={-1} width={12} height={5} rx={2} fill="#f4f1e8" />
    </G>
  );
}

const styles = StyleSheet.create({
  stage: {
    backgroundColor: '#b4e5cf',
    borderColor: '#26323a',
    borderRadius: 19,
    borderWidth: 1,
    flex: 1,
    minHeight: 280,
    overflow: 'hidden',
    position: 'relative',
  },
  jumpButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    gap: 3,
    justifyContent: 'center',
    marginVertical: 10,
    minHeight: 60,
  },
  jumpText: {
    color: ACCENT,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  controlHint: {
    color: '#8b9aa3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  disabled: {
    opacity: 0.55,
  },
});
