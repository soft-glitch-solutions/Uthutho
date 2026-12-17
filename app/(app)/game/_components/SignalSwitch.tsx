import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RotateCcw, TrainFront } from 'lucide-react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import {
  ArcadeGameOver,
  ArcadeHud,
  ArcadeShell,
  useArcadeBestScore,
  useArcadeRewardedAd,
} from './ArcadeChrome';

type TrackDirection = 0 | 1 | 2 | 3;
type PuzzleResult = 'ready' | 'derailed' | 'arrived';

interface TrackPosition {
  x: number;
  y: number;
}

interface TrackCell {
  connections: TrackDirection[] | null;
  rotation: number;
}

interface TrainPuzzle {
  size: number;
  startRow: number;
  stationRow: number;
  cells: TrackCell[];
}

interface TrainRun {
  arrived: boolean;
  visited: number[];
}

const ACCENT = '#38bdf8';
const START_TIME_SECONDS = 90;
const EXTRA_TIME_SECONDS = 45;
const TRACK_DELTAS: Record<TrackDirection, TrackPosition> = {
  0: { x: 0, y: -1 },
  1: { x: 1, y: 0 },
  2: { x: 0, y: 1 },
  3: { x: -1, y: 0 },
};

function getTimeLimit(level: number) {
  return Math.max(45, START_TIME_SECONDS - (level - 1) * 5);
}

function rotateDirection(direction: TrackDirection, turns: number): TrackDirection {
  return ((direction + turns) % 4) as TrackDirection;
}

function directionBetween(from: TrackPosition, to: TrackPosition): TrackDirection {
  if (to.x > from.x) return 1;
  if (to.x < from.x) return 3;
  if (to.y > from.y) return 2;
  return 0;
}

function shuffledDirections(directions: TrackDirection[]) {
  const shuffled = [...directions];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function findTrainRoute(size: number, startRow: number, stationRow: number): TrackPosition[] | null {
  const start = { x: 0, y: startRow };
  const path: TrackPosition[] = [start];
  const visited = new Set([`0,${startRow}`]);

  const search = (position: TrackPosition): boolean => {
    if (position.x === size - 1 && position.y === stationRow) return true;
    const directions: TrackDirection[] = path.length === 1 ? [1] : [0, 1, 2, 3];

    for (const direction of shuffledDirections(directions)) {
      const delta = TRACK_DELTAS[direction];
      const next = { x: position.x + delta.x, y: position.y + delta.y };
      const key = `${next.x},${next.y}`;
      if (next.x < 0 || next.x >= size || next.y < 0 || next.y >= size || visited.has(key)) continue;
      visited.add(key);
      path.push(next);
      if (search(next)) return true;
      path.pop();
      visited.delete(key);
    }
    return false;
  };

  return search(start) ? [...path] : null;
}

function generateTrainPuzzle(level: number): TrainPuzzle {
  const size = Math.min(7, 4 + Math.floor((level - 1) / 2));
  const startRow = Math.floor(size / 2);
  let stationRow = Math.floor(Math.random() * size);
  let route: TrackPosition[] | null = null;

  for (let attempt = 0; attempt < size * 3 && !route; attempt += 1) {
    stationRow = Math.floor(Math.random() * size);
    route = findTrainRoute(size, startRow, stationRow);
  }
  if (!route) {
    throw new Error(`Unable to generate a train route for a ${size}x${size} board.`);
  }

  const cells: TrackCell[] = Array.from({ length: size * size }, () => ({
    connections: null,
    rotation: 0,
  }));
  route.forEach((position, index) => {
    const previous = route[index - 1];
    const next = route[index + 1];
    const previousDirection = previous ? directionBetween(position, previous) : 3;
    const nextDirection = next ? directionBetween(position, next) : 1;
    cells[position.y * size + position.x] = {
      connections: [previousDirection, nextDirection],
      rotation: 1 + Math.floor(Math.random() * 3),
    };
  });

  for (let y = 0; y < size; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const index = y * size + x;
      if (cells[index].connections || Math.random() > 0.18) continue;
      const first = Math.floor(Math.random() * 4);
      const second = (first + 1 + Math.floor(Math.random() * 3)) % 4;
      cells[index] = {
        connections: [first as TrackDirection, second as TrackDirection],
        rotation: Math.floor(Math.random() * 4),
      };
    }
  }

  return { size, startRow, stationRow, cells };
}

function getTrackConnections(cell: TrackCell): TrackDirection[] {
  return cell.connections?.map((direction) => rotateDirection(direction, cell.rotation)) ?? [];
}

function runTrain(puzzle: TrainPuzzle): TrainRun {
  let x = 0;
  let y = puzzle.startRow;
  let direction: TrackDirection = 1;
  const visited: number[] = [];
  const seen = new Set<string>();

  for (let step = 0; step < puzzle.size * puzzle.size * 4; step += 1) {
    const index = y * puzzle.size + x;
    const state = `${index}:${direction}`;
    if (seen.has(state)) return { arrived: false, visited };
    seen.add(state);
    visited.push(index);

    const connections = getTrackConnections(puzzle.cells[index]);
    const incoming = rotateDirection(direction, 2);
    if (!connections.includes(incoming)) return { arrived: false, visited };
    const outgoing = connections.find((connection) => connection !== incoming);
    if (outgoing === undefined) return { arrived: false, visited };

    const delta = TRACK_DELTAS[outgoing];
    const nextX = x + delta.x;
    const nextY = y + delta.y;
    if (nextX < 0 || nextX >= puzzle.size || nextY < 0 || nextY >= puzzle.size) {
      return {
        arrived: x === puzzle.size - 1 && y === puzzle.stationRow && outgoing === 1,
        visited,
      };
    }
    x = nextX;
    y = nextY;
    direction = outgoing;
  }

  return { arrived: false, visited };
}

export default function SignalSwitch() {
  const [level, setLevel] = useState(1);
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [puzzle, setPuzzle] = useState(() => generateTrainPuzzle(1));
  const [moves, setMoves] = useState(0);
  const [timeLeft, setTimeLeft] = useState(START_TIME_SECONDS);
  const [selectedCell, setSelectedCell] = useState(() => Math.floor(puzzle.size / 2) * puzzle.size);
  const [result, setResult] = useState<PuzzleResult>('ready');
  const [timedOut, setTimedOut] = useState(false);
  const [rewardedTimeUsed, setRewardedTimeUsed] = useState(false);
  const [message, setMessage] = useState('Tap track pieces to rotate them. Connect the train to the station.');
  const [routeVisited, setRouteVisited] = useState<number[]>([]);
  const { activeAction, adsAvailable, adMessage, clearAdMessage, showRewardedAd } = useArcadeRewardedAd();
  const bestScore = useArcadeBestScore('arcade-signal-switch-best', points);

  const newLayout = useCallback((targetLevel: number) => {
    const nextPuzzle = generateTrainPuzzle(targetLevel);
    setPuzzle(nextPuzzle);
    setMoves(0);
    setTimeLeft(getTimeLimit(targetLevel));
    setSelectedCell(Math.floor(nextPuzzle.size / 2) * nextPuzzle.size);
    setResult('ready');
    setTimedOut(false);
    setRewardedTimeUsed(false);
    setRouteVisited([]);
    setMessage('Tap track pieces to rotate them. Connect the train to the station.');
    clearAdMessage();
  }, [clearAdMessage]);

  const rotatePiece = useCallback((index: number) => {
    setPuzzle((current) => {
      if (!current.cells[index]?.connections) return current;
      const cells = current.cells.slice();
      cells[index] = { ...cells[index], rotation: (cells[index].rotation + 1) % 4 };
      return { ...current, cells };
    });
    setMoves((current) => current + 1);
    setResult('ready');
    setRouteVisited([]);
    setMessage('Tap track pieces to rotate them. Connect the train to the station.');
  }, []);

  const dispatchTrain = useCallback(() => {
    if (timedOut || result === 'arrived') return;
    const run = runTrain(puzzle);
    setRouteVisited(run.visited);
    if (run.arrived) {
      const reward = 100 + level * 50 + Math.max(0, 60 - moves) * 5;
      setPoints((current) => current + reward);
      setStreak((current) => current + 1);
      setResult('arrived');
      setMessage(`Perfect delivery! +${reward} points.`);
    } else {
      setStreak(0);
      setResult('derailed');
      setMessage('The train derailed. Rotate the mismatched tracks and dispatch again.');
    }
  }, [level, moves, puzzle, result, timedOut]);

  const watchForMoreTime = useCallback(() => {
    clearAdMessage();
    showRewardedAd('arcadeExtraTime', () => {
      setTimeLeft((current) => current + EXTRA_TIME_SECONDS);
      setTimedOut(false);
      setRewardedTimeUsed(true);
      setMessage('Time bonus added. Finish routing the train to its station.');
    });
  }, [clearAdMessage, showRewardedAd]);

  const retryRoute = useCallback(() => {
    newLayout(level);
    setStreak(0);
  }, [level, newLayout]);

  const nextRoute = useCallback(() => {
    if (result !== 'arrived') {
      dispatchTrain();
      return;
    }
    const nextLevel = level + 1;
    setLevel(nextLevel);
    newLayout(nextLevel);
  }, [dispatchTrain, level, newLayout, result]);

  useEffect(() => {
    if (timedOut || result === 'arrived') return;
    const timerId = setInterval(() => {
      setTimeLeft((current) => Math.max(0, current - 1));
    }, 1000);
    return () => clearInterval(timerId);
  }, [result, timedOut]);

  useEffect(() => {
    if (timeLeft === 0 && result !== 'arrived') setTimedOut(true);
  }, [result, timeLeft]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedCell((current) => {
          const x = current % puzzle.size;
          const y = Math.floor(current / puzzle.size);
          const nextX = event.key === 'ArrowLeft' ? Math.max(0, x - 1)
            : event.key === 'ArrowRight' ? Math.min(puzzle.size - 1, x + 1)
              : x;
          const nextY = event.key === 'ArrowUp' ? Math.max(0, y - 1)
            : event.key === 'ArrowDown' ? Math.min(puzzle.size - 1, y + 1)
              : y;
          return nextY * puzzle.size + nextX;
        });
      } else if (event.key === 'Enter' && !timedOut && result !== 'arrived') {
        event.preventDefault();
        rotatePiece(selectedCell);
      } else if (event.code === 'Space') {
        event.preventDefault();
        nextRoute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nextRoute, puzzle.size, result, rotatePiece, selectedCell, timedOut]);

  const timeLabel = `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`;

  return (
    <ArcadeShell title="Signal Switch" eyebrow="TRAIN ROUTE PUZZLE" accent={ACCENT}>
      <ArcadeHud
        accent={ACCENT}
        metrics={[
          { label: 'SCORE', value: points },
          { label: 'BEST', value: bestScore },
          { label: 'TIME', value: timeLabel },
        ]}
      />
      <View style={styles.instructions}>
        <View style={styles.instructionHeader}>
          <TrainFront color={ACCENT} size={19} />
          <Text style={styles.instructionTitle}>
            {result === 'arrived' ? 'ROUTE COMPLETE' : `ROUTE ${String(level).padStart(2, '0')} · ${puzzle.size} × ${puzzle.size}`}
          </Text>
          <Text style={styles.streak}>STREAK {streak}</Text>
        </View>
        <Text style={styles.instructionCopy}>{message}</Text>
        <Text style={styles.moveCount}>MOVES {moves}  ·  TAP TRACKS TO ROTATE</Text>
      </View>

      <View style={styles.boardArea}>
        <View style={styles.board}>
          <View style={styles.grid}>
            {puzzle.cells.map((cell, index) => {
              const x = index % puzzle.size;
              const y = Math.floor(index / puzzle.size);
              const isStart = x === 0 && y === puzzle.startRow;
              const isStation = x === puzzle.size - 1 && y === puzzle.stationRow;
              const selected = index === selectedCell;
              const visited = routeVisited.includes(index);
              const directions = getTrackConnections(cell);
              const ports: Record<TrackDirection, TrackPosition> = {
                0: { x: 32, y: 0 },
                1: { x: 64, y: 32 },
                2: { x: 32, y: 64 },
                3: { x: 0, y: 32 },
              };
              const trackPath = directions.map((direction) =>
                `M32 32 L${ports[direction].x} ${ports[direction].y}`
              ).join(' ');
              const highlighted = result === 'arrived' && visited;

              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`Track ${x + 1}, row ${y + 1}${cell.connections ? '. Tap to rotate' : '. Empty'}`}
                  disabled={!cell.connections || timedOut || result === 'arrived'}
                  onPress={() => {
                    setSelectedCell(index);
                    rotatePiece(index);
                  }}
                  style={[
                    styles.cell,
                    { width: `${100 / puzzle.size}%` },
                    selected ? styles.selectedCell : null,
                    highlighted ? styles.visitedCell : null,
                  ]}
                >
                  <Svg width="100%" height="100%" viewBox="0 0 64 64">
                    <Rect width={64} height={64} fill={cell.connections ? '#142331' : '#0c141e'} />
                    {trackPath ? (
                      <>
                        <Path d={trackPath} stroke="#071018" strokeWidth={15} strokeLinecap="round" />
                        <Path d={trackPath} stroke="#aabfce" strokeWidth={9} strokeLinecap="round" />
                        <Path d={trackPath} stroke="#e0b65f" strokeWidth={2} strokeLinecap="round" />
                        <Circle cx={32} cy={32} r={5} fill="#e0b65f" />
                      </>
                    ) : null}
                    {isStart ? <Circle cx={3} cy={32} r={5} fill="#f4c542" stroke="#fff1b3" strokeWidth={2} /> : null}
                    {isStation ? <Circle cx={61} cy={32} r={6} fill="#34d399" stroke="#c8ffe8" strokeWidth={2} /> : null}
                  </Svg>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#f4c542' }]} />
          <Text style={styles.legendText}>TRAIN IN</Text>
        </View>
        <Text style={styles.legendText}>ARROWS + ENTER TO ROTATE</Text>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#34d399' }]} />
          <Text style={styles.legendText}>STATION</Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={timedOut}
          onPress={nextRoute}
          style={[
            styles.dispatchButton,
            result === 'arrived' ? styles.nextButton : null,
            timedOut ? styles.disabled : null,
          ]}
        >
          <Text style={styles.dispatchText}>
            {result === 'arrived' ? 'NEXT ROUTE' : 'DISPATCH TRAIN'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={retryRoute}
          style={styles.newLayoutButton}
        >
          <RotateCcw color="#c8d7e5" size={16} />
          <Text style={styles.newLayoutText}>NEW LAYOUT</Text>
        </Pressable>
      </View>

      {timedOut ? (
        <View style={styles.gameOverAnchor}>
          <ArcadeGameOver
            title="TIME'S UP"
            score={points}
            bestScore={bestScore}
            summary="Run out of time? Retry the route, or watch an ad to add 45 seconds and keep this layout."
            accent={ACCENT}
            retryLabel="RETRY ROUTE"
            rewardLabel="WATCH AD · +45 SECONDS"
            rewardUsed={rewardedTimeUsed}
            adsAvailable={adsAvailable}
            adLoading={activeAction === 'arcadeExtraTime'}
            adMessage={adMessage}
            onRetry={retryRoute}
            onWatchAd={watchForMoreTime}
          />
        </View>
      ) : null}
    </ArcadeShell>
  );
}

const styles = StyleSheet.create({
  instructions: {
    backgroundColor: '#101a25',
    borderColor: '#243342',
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  instructionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  instructionTitle: {
    color: '#b7dfff',
    flex: 1,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  streak: {
    color: '#a2b5c5',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  instructionCopy: {
    color: '#e1eaf2',
    fontSize: 12,
    marginTop: 6,
  },
  moveCount: {
    color: '#8195a8',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 6,
  },
  boardArea: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    minHeight: 195,
    position: 'relative',
  },
  board: {
    alignSelf: 'center',
    aspectRatio: 1,
    backgroundColor: '#0a121b',
    borderColor: '#34485b',
    borderRadius: 15,
    borderWidth: 2,
    maxWidth: 420,
    overflow: 'hidden',
    padding: 3,
    width: '100%',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    height: '100%',
    width: '100%',
  },
  cell: {
    aspectRatio: 1,
    borderColor: '#1e2c39',
    borderWidth: 0.6,
  },
  selectedCell: {
    borderColor: '#fff0a8',
    borderWidth: 2,
  },
  visitedCell: {
    borderColor: '#44d6a0',
    borderWidth: 2,
  },
  legend: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 7,
    marginBottom: 8,
  },
  legendItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  legendDot: {
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  legendText: {
    color: '#91a5b8',
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  actions: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 8,
  },
  dispatchButton: {
    alignItems: 'center',
    backgroundColor: ACCENT,
    borderRadius: 12,
    flex: 1,
    justifyContent: 'center',
    minHeight: 46,
  },
  nextButton: {
    backgroundColor: '#36cf9a',
  },
  disabled: {
    opacity: 0.55,
  },
  dispatchText: {
    color: '#07131c',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  newLayoutButton: {
    alignItems: 'center',
    backgroundColor: '#121f2b',
    borderColor: '#2b3d4d',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 10,
  },
  newLayoutText: {
    color: '#c8d7e5',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  gameOverAnchor: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
  },
});
