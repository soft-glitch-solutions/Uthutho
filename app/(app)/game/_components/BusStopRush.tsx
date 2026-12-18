
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import {
  ArcadeGameOver,
  ArcadeShell,
  useArcadeBestScore,
  useArcadeRewardedAd,
} from './ArcadeChrome';

const ACCENT = '#1EA2B1';
const PANEL = '#19272C';
const BOARD = '#22343A';
const EMPTY = '#30464C';
const WHITE = '#F4F8F8';
const MUTED = '#8DA1A6';
const RED = '#E36D68';
const GREEN = '#63C98B';
const GOLD = '#F3C95D';

type ShapeCell = {
  x: number;
  y: number;
  child?: boolean;
};

type Piece = {
  id: number;
  cells: ShapeCell[];
  colour: string;
  passengers: number;
};

type Cell = {
  colour: string;
  child: boolean;
} | null;

type LevelConfig = {
  size: number;
  target: number;
  rush: boolean;
  seconds?: number;
};

type Preview = {
  pieceId: number;
  col: number;
  row: number;
  valid: boolean;
} | null;

type BoardLayout = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const COLOURS = [
  '#1EA2B1',
  '#E5A94C',
  '#6D9B78',
  '#D47765',
  '#8C83B8',
  '#5E9AC2',
];

const SHAPES: ShapeCell[][] = [
  [{ x: 0, y: 0 }],
  [{ x: 0, y: 0 }, { x: 1, y: 0 }],
  [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }],
  [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
  ],
  [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 1, y: 2 },
  ],
  [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
];

const LEVELS: LevelConfig[] = [
  { size: 5, target: 5, rush: false },
  { size: 5, target: 6, rush: false },
  { size: 6, target: 7, rush: false },
  { size: 6, target: 8, rush: false },
  { size: 7, target: 9, rush: false },
  { size: 7, target: 10, rush: true, seconds: 100 },
  { size: 8, target: 11, rush: true, seconds: 110 },
  { size: 8, target: 12, rush: true, seconds: 120 },
];

function getLevel(level: number): LevelConfig {
  if (level <= LEVELS.length) return LEVELS[level - 1];

  return {
    size: 8,
    target: 12 + Math.floor((level - 8) / 2),
    rush: true,
    seconds: 120,
  };
}

function makeBoard(size: number): Cell[][] {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null),
  );
}

function getBounds(cells: ShapeCell[]) {
  return {
    width: Math.max(...cells.map((cell) => cell.x)) + 1,
    height: Math.max(...cells.map((cell) => cell.y)) + 1,
  };
}

function makePieces(level: number): Piece[] {
  const available = level <= 2 ? SHAPES.slice(0, 7) : SHAPES;

  return Array.from({ length: 3 }, (_, index) => {
    const shape = available[
      Math.floor(Math.random() * available.length)
    ];

    const cells = shape.map((cell, cellIndex) => ({
      ...cell,
      child: cellIndex === 0 && Math.random() > 0.5,
    }));

    return {
      id: Date.now() + index + Math.floor(Math.random() * 100000),
      cells,
      colour: COLOURS[Math.floor(Math.random() * COLOURS.length)],
      passengers: cells.length,
    };
  });
}

function canPlace(
  board: Cell[][],
  piece: Piece,
  col: number,
  row: number,
) {
  const size = board.length;

  return piece.cells.every((cell) => {
    const x = col + cell.x;
    const y = row + cell.y;

    return (
      x >= 0 &&
      y >= 0 &&
      x < size &&
      y < size &&
      board[y][x] === null
    );
  });
}

function hasAnyMove(board: Cell[][], pieces: Piece[]) {
  return pieces.some((piece) => {
    const bounds = getBounds(piece.cells);

    for (let row = 0; row <= board.length - bounds.height; row++) {
      for (let col = 0; col <= board.length - bounds.width; col++) {
        if (canPlace(board, piece, col, row)) return true;
      }
    }

    return false;
  });
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

function getChallenge(level: number, config: LevelConfig) {
  return {
    title: `Dispatch ${config.target} buses`,
    description:
      'Complete full rows or columns to send buses out. Placing passengers alone does not count towards your target.',
    detail: config.rush
      ? `You have ${config.seconds} seconds. Plan your placements carefully.`
      : 'Take your time and plan your seating layout.',
    reward: `${config.target} BUS DEPARTURES`,
  };
}

/* Passenger blocks */

function PassengerShape({
  piece,
  cellSize,
  gap,
}: {
  piece: Piece;
  cellSize: number;
  gap: number;
}) {
  const bounds = getBounds(piece.cells);

  return (
    <View
      style={{
        width: bounds.width * (cellSize + gap) - gap,
        height: bounds.height * (cellSize + gap) - gap,
        position: 'relative',
      }}
    >
      {piece.cells.map((cell, index) => (
        <View
          key={`${piece.id}-${index}`}
          style={{
            position: 'absolute',
            left: cell.x * (cellSize + gap),
            top: cell.y * (cellSize + gap),
            width: cellSize,
            height: cellSize,
            borderRadius: Math.max(4, cellSize * 0.2),
            backgroundColor: piece.colour,
            borderBottomWidth: 3,
            borderBottomColor: 'rgba(0,0,0,0.2)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {cell.child ? <View style={styles.childDot} /> : null}
        </View>
      ))}
    </View>
  );
}

function PassengerBlock({
  piece,
  disabled,
  compact,
  onDragStart,
  onDragMove,
  onDragEnd,
}: {
  piece: Piece;
  disabled: boolean;
  compact: boolean;
  onDragStart: (
    piece: Piece,
    x: number,
    y: number,
    offsetX: number,
    offsetY: number,
  ) => void;
  onDragMove: (x: number, y: number) => void;
  onDragEnd: (x: number, y: number) => void;
}) {
  const shapeRef = useRef<View>(null);
  const dragging = useRef(false);
  const pressedScale = useRef(new Animated.Value(1)).current;

  const cellSize = compact ? 16 : 20;
  const gap = compact ? 3 : 4;
  const cellStep = cellSize + gap;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,

        onPanResponderGrant: (event) => {
          if (disabled) return;

          dragging.current = true;

          Animated.spring(pressedScale, {
            toValue: 1.1,
            useNativeDriver: true,
            speed: 25,
            bounciness: 7,
          }).start();

          const pageX = event.nativeEvent.pageX;
          const pageY = event.nativeEvent.pageY;

          shapeRef.current?.measureInWindow((x, y) => {
            const localX = pageX - x;
            const localY = pageY - y;

            // Find the actual passenger cell touched by the user.
            // This prevents the piece from jumping to a different anchor.
            const touchedCell = piece.cells.reduce(
              (closest, cell) => {
                const centreX = cell.x * cellStep + cellSize / 2;
                const centreY = cell.y * cellStep + cellSize / 2;

                const distance =
                  Math.pow(localX - centreX, 2) +
                  Math.pow(localY - centreY, 2);

                return distance < closest.distance
                  ? { cell, distance }
                  : closest;
              },
              {
                cell: piece.cells[0],
                distance: Number.POSITIVE_INFINITY,
              },
            );

            onDragStart(
              piece,
              pageX,
              pageY,
              touchedCell.cell.x,
              touchedCell.cell.y,
            );
          });
        },

        onPanResponderMove: (_, gesture) => {
          if (dragging.current) {
            onDragMove(gesture.moveX, gesture.moveY);
          }
        },

        onPanResponderRelease: (_, gesture) => {
          if (!dragging.current) return;

          dragging.current = false;

          Animated.spring(pressedScale, {
            toValue: 1,
            useNativeDriver: true,
            speed: 25,
            bounciness: 6,
          }).start();

          onDragEnd(gesture.moveX, gesture.moveY);
        },

        onPanResponderTerminate: () => {
          dragging.current = false;
          pressedScale.setValue(1);
          onDragEnd(-1, -1);
        },
      }),
    [
      disabled,
      piece,
      pressedScale,
      cellStep,
      cellSize,
      onDragStart,
      onDragMove,
      onDragEnd,
    ],
  );

  return (
    <View style={[styles.pieceCard, compact && styles.pieceCardCompact]}>
      <Animated.View
        {...responder.panHandlers}
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: pressedScale }],
          opacity: disabled ? 0.65 : 1,
        }}
      >
        <View
          ref={shapeRef}
          collapsable={false}
          style={styles.shapeTouchArea}
        >
          <PassengerShape
            piece={piece}
            cellSize={cellSize}
            gap={gap}
          />
        </View>
      </Animated.View>

      <Text style={styles.pieceCount}>{piece.passengers}</Text>
    </View>
  );
}

/* Bus */

function BusArtwork({
  departed,
  width,
  motion,
}: {
  departed: number;
  width: number;
  motion: Animated.Value;
}) {
  const rotation = motion.interpolate({
    inputRange: [-width - 220, 0, width + 220],
    outputRange: ['-2deg', '0deg', '3deg'],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={[
        styles.busPanel,
        {
          width,
          transform: [
            { translateX: motion },
            { rotate: rotation },
          ],
        },
      ]}
    >
      <View style={styles.busBody}>
        <View style={styles.busFront}>
          <View style={styles.busWindscreen} />
          <View style={styles.busLight} />
        </View>

        <View style={styles.busWindows}>
          {Array.from({ length: 4 }, (_, index) => (
            <View key={index} style={styles.busWindow} />
          ))}
        </View>

        <View style={styles.busDoor}>
          <View style={styles.busDoorGlass} />
        </View>
      </View>

      <View style={styles.busWheels}>
        <View style={styles.busWheel} />
        <View style={styles.busWheel} />
      </View>

      <View style={styles.busCaptionRow}>
        <Text style={styles.busCaption}>UTHUTHO CITY BUS</Text>
        <Text style={styles.busCapacity}>
          {departed} DISPATCHED
        </Text>
      </View>
    </Animated.View>
  );
}

export default function BusStopRush() {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const compact = screenWidth < 390 || screenHeight < 720;

  const [level, setLevel] = useState(1);
  const [status, setStatus] = useState<
    'ready' | 'playing' | 'complete' | 'over'
  >('ready');

  const [board, setBoard] = useState<Cell[][]>(() => makeBoard(5));
  const [pieces, setPieces] = useState<Piece[]>(() => makePieces(1));

  const [score, setScore] = useState(0);
  const [passengers, setPassengers] = useState(0);
  const [lines, setLines] = useState(0);
  const [buses, setBuses] = useState(0);
  const [combo, setCombo] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(90);
  const [continueUsed, setContinueUsed] = useState(false);

  const [preview, setPreview] = useState<Preview>(null);
  const [draggingPiece, setDraggingPiece] = useState<Piece | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const [clearingRows, setClearingRows] = useState<number[]>([]);
  const [clearingColumns, setClearingColumns] = useState<number[]>([]);

  const [pointsPopup, setPointsPopup] = useState<{
    value: number;
    label: string;
    id: number;
  } | null>(null);

  const boardRef = useRef<View>(null);
  const boardState = useRef(board);
  const piecesState = useRef(pieces);
  const boardLayoutRef = useRef<BoardLayout>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });

  const draggingPieceRef = useRef<Piece | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resolving = useRef(false);
  const transitionId = useRef(0);

  const clearAnimation = useRef(new Animated.Value(0)).current;
  const pointsOpacity = useRef(new Animated.Value(0)).current;
  const pointsTranslate = useRef(new Animated.Value(8)).current;
  const comboScale = useRef(new Animated.Value(0.7)).current;
  const comboOpacity = useRef(new Animated.Value(0)).current;
  const boardPop = useRef(new Animated.Value(1)).current;
  const busMotion = useRef(new Animated.Value(0)).current;
  const dropScale = useRef(new Animated.Value(1)).current;

  const config = getLevel(level);
  const challenge = getChallenge(level, config);

  const boardSize = Math.max(
    180,
    Math.min(
      screenWidth - 30,
      screenHeight * (compact ? 0.45 : 0.48),
      470,
    ),
  );

  const bestScore = useArcadeBestScore(
    'arcade-bus-stop-rush-best',
    score,
  );

  const {
    activeAction,
    adsAvailable,
    adMessage,
    clearAdMessage,
    showRewardedAd,
  } = useArcadeRewardedAd();

  const isPlaying = status === 'playing';
  const gameOver = status === 'over';
  const levelComplete = status === 'complete';

  const progress = buses;
  const progressRemaining = Math.max(0, config.target - buses);

  const showPoints = useCallback(
    (value: number, label: string) => {
      setPointsPopup({
        value,
        label,
        id: Date.now(),
      });

      pointsOpacity.setValue(0);
      pointsTranslate.setValue(12);

      Animated.parallel([
        Animated.sequence([
          Animated.timing(pointsOpacity, {
            toValue: 1,
            duration: 120,
            useNativeDriver: true,
          }),
          Animated.delay(450),
          Animated.timing(pointsOpacity, {
            toValue: 0,
            duration: 250,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(pointsTranslate, {
          toValue: -30,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [pointsOpacity, pointsTranslate],
  );

  const showCombo = useCallback(
    (value: number) => {
      comboScale.setValue(0.55);
      comboOpacity.setValue(0);

      Animated.parallel([
        Animated.sequence([
          Animated.spring(comboScale, {
            toValue: 1,
            useNativeDriver: true,
            speed: 19,
            bounciness: 12,
          }),
          Animated.delay(650),
          Animated.timing(comboScale, {
            toValue: 0.85,
            duration: 180,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(comboOpacity, {
            toValue: 1,
            duration: 100,
            useNativeDriver: true,
          }),
          Animated.delay(700),
          Animated.timing(comboOpacity, {
            toValue: 0,
            duration: 180,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    },
    [comboScale, comboOpacity],
  );

  const animateBoardPop = useCallback(() => {
    boardPop.setValue(0.975);

    Animated.spring(boardPop, {
      toValue: 1,
      useNativeDriver: true,
      speed: 22,
      bounciness: 8,
    }).start();
  }, [boardPop]);

  const resetAnimations = useCallback(() => {
    transitionId.current += 1;

    busMotion.stopAnimation();
    clearAnimation.stopAnimation();
    boardPop.stopAnimation();

    busMotion.setValue(0);
    clearAnimation.setValue(0);
    boardPop.setValue(1);

    pointsOpacity.setValue(0);
    pointsTranslate.setValue(8);
    comboScale.setValue(0.7);
    comboOpacity.setValue(0);
    dropScale.setValue(1);
  }, [
    busMotion,
    clearAnimation,
    boardPop,
    pointsOpacity,
    pointsTranslate,
    comboScale,
    comboOpacity,
    dropScale,
  ]);

  const startRound = useCallback(() => {
    if (resolving.current) return;
    setStatus('playing');
  }, []);

  const startGame = useCallback(() => {
    resolving.current = false;
    setIsResolving(false);

    draggingPieceRef.current = null;
    setDraggingPiece(null);
    setPreview(null);

    const newBoard = makeBoard(5);
    const newPieces = makePieces(1);

    setLevel(1);
    setBoard(newBoard);
    boardState.current = newBoard;

    setPieces(newPieces);
    piecesState.current = newPieces;

    setScore(0);
    setPassengers(0);
    setLines(0);
    setBuses(0);
    setCombo(0);
    setSecondsLeft(90);
    setContinueUsed(false);

    setClearingRows([]);
    setClearingColumns([]);
    setPointsPopup(null);

    resetAnimations();
    clearAdMessage();

    // Every round starts with its challenge screen.
    setStatus('ready');
  }, [resetAnimations, clearAdMessage]);

  const startNextLevel = useCallback(() => {
    const nextLevel = level + 1;
    const nextConfig = getLevel(nextLevel);

    resolving.current = false;
    setIsResolving(false);

    draggingPieceRef.current = null;
    setDraggingPiece(null);
    setPreview(null);

    const newBoard = makeBoard(nextConfig.size);
    const newPieces = makePieces(nextLevel);

    setLevel(nextLevel);
    setBoard(newBoard);
    boardState.current = newBoard;

    setPieces(newPieces);
    piecesState.current = newPieces;

    setPassengers(0);
    setLines(0);
    setBuses(0);
    setCombo(0);
    setSecondsLeft(nextConfig.seconds ?? 90);

    setClearingRows([]);
    setClearingColumns([]);
    setPointsPopup(null);

    resetAnimations();

    // Show the next challenge before allowing play.
    setStatus('ready');
  }, [level, resetAnimations]);

  const checkObjective = useCallback(
    (nextBuses: number) => {
      const currentConfig = getLevel(level);

      if (nextBuses >= currentConfig.target) {
        setStatus('complete');
      }
    },
    [level],
  );

  /*
   * Bus departure sequence:
   * 1. Flash and shrink completed seats.
   * 2. Drive the bus off screen.
   * 3. Clear completed seats.
   * 4. Bring a fresh bus back.
   * 5. Unlock the board.
   *
   * The transition token prevents an old animation callback
   * from unlocking a newer round.
   */
  const animateBusDeparture = useCallback(
    (
      finalBoard: Cell[][],
      nextBuses: number,
      token: number,
    ) => {
      const offscreen = screenWidth + 220;

      Animated.timing(busMotion, {
        toValue: offscreen,
        duration: 500,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (token !== transitionId.current) return;

        if (!finished) {
          resolving.current = false;
          setIsResolving(false);
          return;
        }

        setBoard(finalBoard);
        boardState.current = finalBoard;

        setClearingRows([]);
        setClearingColumns([]);
        clearAnimation.setValue(0);

        busMotion.setValue(-offscreen);

        Animated.timing(busMotion, {
          toValue: 0,
          duration: 500,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start(({ finished: arrived }) => {
          if (token !== transitionId.current) return;

          // Always release the lock when the arrival animation ends.
          resolving.current = false;
          setIsResolving(false);
          setPreview(null);
          draggingPieceRef.current = null;
          setDraggingPiece(null);

          animateBoardPop();

          if (arrived) {
            checkObjective(nextBuses);
          }
        });
      });
    },
    [
      screenWidth,
      busMotion,
      clearAnimation,
      animateBoardPop,
      checkObjective,
    ],
  );

  const placePiece = useCallback(
    (piece: Piece, col: number, row: number) => {
      if (
        status !== 'playing' ||
        resolving.current ||
        !piecesState.current.some((item) => item.id === piece.id)
      ) {
        return false;
      }

      const currentBoard = boardState.current;

      if (!canPlace(currentBoard, piece, col, row)) {
        return false;
      }

      const nextBoard = currentBoard.map((line) =>
        line.map((cell) => (cell ? { ...cell } : null)),
      );

      piece.cells.forEach((cell) => {
        nextBoard[row + cell.y][col + cell.x] = {
          child: Boolean(cell.child),
          colour: piece.colour,
        };
      });

      const fullRows: number[] = [];
      const fullColumns: number[] = [];

      for (let y = 0; y < nextBoard.length; y++) {
        if (nextBoard[y].every((cell) => cell !== null)) {
          fullRows.push(y);
        }
      }

      for (let x = 0; x < nextBoard.length; x++) {
        if (nextBoard.every((line) => line[x] !== null)) {
          fullColumns.push(x);
        }
      }

      const cleared = new Set<string>();

      fullRows.forEach((y) => {
        for (let x = 0; x < nextBoard.length; x++) {
          cleared.add(`${x},${y}`);
        }
      });

      fullColumns.forEach((x) => {
        for (let y = 0; y < nextBoard.length; y++) {
          cleared.add(`${x},${y}`);
        }
      });

      const linesCleared = fullRows.length + fullColumns.length;
      const nextLines = lines + linesCleared;

      // One bus leaves for each successful clear event.
      // Clearing multiple lines at once still dispatches one bus.
      const nextBuses = buses + (linesCleared > 0 ? 1 : 0);

      const nextCombo = linesCleared > 0 ? combo + 1 : 0;

      let points = piece.passengers * 10;

      if (linesCleared > 0) {
        points += linesCleared * 150;
        points += Math.max(0, linesCleared - 1) * 100;
        points += nextCombo > 1 ? nextCombo * 100 : 0;
      }

      const nextPassengers = passengers + piece.passengers;

      const remaining = piecesState.current.filter(
        (item) => item.id !== piece.id,
      );

      const nextPieces =
        remaining.length === 0
          ? makePieces(level)
          : remaining;

      setPieces(nextPieces);
      piecesState.current = nextPieces;

      setPassengers(nextPassengers);
      setLines(nextLines);
      setBuses(nextBuses);
      setCombo(nextCombo);
      setScore((current) => current + points);

      if (linesCleared > 0) {
        // Lock immediately, before starting any animation.
        resolving.current = true;
        setIsResolving(true);

        draggingPieceRef.current = null;
        setDraggingPiece(null);
        setPreview(null);

        setClearingRows(fullRows);
        setClearingColumns(fullColumns);

        if (nextCombo > 1) {
          showCombo(nextCombo);
        }

        showPoints(
          points,
          nextCombo > 1
            ? `${nextCombo}× COMBO · BUS DISPATCHED`
            : 'BUS DISPATCHED',
        );

        const finalBoard = nextBoard.map((line) =>
          line.map((cell) => (cell ? { ...cell } : null)),
        );

        cleared.forEach((key) => {
          const [x, y] = key.split(',').map(Number);
          finalBoard[y][x] = null;
        });

        const token = ++transitionId.current;

        clearAnimation.setValue(0);

        // Flash the completed line while the bus starts moving.
        Animated.parallel([
          Animated.timing(clearAnimation, {
            toValue: 1,
            duration: 450,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(boardPop, {
              toValue: 1.025,
              duration: 150,
              useNativeDriver: true,
            }),
            Animated.spring(boardPop, {
              toValue: 1,
              useNativeDriver: true,
              speed: 20,
              bounciness: 8,
            }),
          ]),
        ]).start(({ finished }) => {
          if (token !== transitionId.current) return;

          if (!finished) {
            resolving.current = false;
            setIsResolving(false);
            return;
          }

          animateBusDeparture(finalBoard, nextBuses, token);
        });
      } else {
        // Placing blocks scores points, but does NOT win a round.
        setBoard(nextBoard);
        boardState.current = nextBoard;

        setCombo(0);
        showPoints(points, 'PASSENGERS BOARDED');
        animateBoardPop();
      }

      return true;
    },
    [
      status,
      passengers,
      lines,
      buses,
      combo,
      level,
      clearAnimation,
      boardPop,
      showPoints,
      showCombo,
      animateBusDeparture,
      animateBoardPop,
    ],
  );

  /* Drag preview */

  const updatePreview = useCallback(
    (piece: Piece, pageX: number, pageY: number) => {
      const layout = boardLayoutRef.current;

      if (
        pageX < 0 ||
        pageY < 0 ||
        layout.width <= 0 ||
        resolving.current
      ) {
        setPreview(null);
        return;
      }

      const innerX = layout.x + 5;
      const innerY = layout.y + 5;
      const currentCell = (layout.width - 10) / config.size;

      const col = Math.floor(
        (pageX - innerX) / currentCell - dragOffset.current.x,
      );

      const row = Math.floor(
        (pageY - innerY) / currentCell - dragOffset.current.y,
      );

      setPreview({
        pieceId: piece.id,
        col,
        row,
        valid: canPlace(boardState.current, piece, col, row),
      });
    },
    [config.size],
  );

  const handleDragStart = useCallback(
    (
      piece: Piece,
      pageX: number,
      pageY: number,
      offsetX: number,
      offsetY: number,
    ) => {
      if (!isPlaying || resolving.current) return;

      dragOffset.current = {
        x: offsetX,
        y: offsetY,
      };

      draggingPieceRef.current = piece;
      setDraggingPiece(piece);

      updatePreview(piece, pageX, pageY);
    },
    [isPlaying, updatePreview],
  );

  const handleDragMove = useCallback(
    (pageX: number, pageY: number) => {
      const piece = draggingPieceRef.current;
      if (!piece || resolving.current) return;

      updatePreview(piece, pageX, pageY);
    },
    [updatePreview],
  );

  const handleDragEnd = useCallback(
    (pageX: number, pageY: number) => {
      const piece = draggingPieceRef.current;

      if (
        piece &&
        pageX >= 0 &&
        pageY >= 0 &&
        !resolving.current
      ) {
        const layout = boardLayoutRef.current;

        if (layout.width > 0) {
          const innerX = layout.x + 5;
          const innerY = layout.y + 5;
          const currentCell = (layout.width - 10) / config.size;

          const col = Math.floor(
            (pageX - innerX) / currentCell - dragOffset.current.x,
          );

          const row = Math.floor(
            (pageY - innerY) / currentCell - dragOffset.current.y,
          );

          const placed = placePiece(piece, col, row);

          if (placed) {
            dropScale.setValue(0.96);

            Animated.spring(dropScale, {
              toValue: 1,
              useNativeDriver: true,
              speed: 24,
              bounciness: 9,
            }).start();
          }
        }
      }

      draggingPieceRef.current = null;
      setDraggingPiece(null);
      setPreview(null);
    },
    [config.size, placePiece, dropScale],
  );

  /* Board measurement */

  const measureBoard = useCallback(() => {
    boardRef.current?.measureInWindow((x, y, width, height) => {
      if (width <= 0) return;

      boardLayoutRef.current = {
        x,
        y,
        width,
        height,
      };
    });
  }, []);

  /* Rush timer */

  useEffect(() => {
    if (!isPlaying || !config.rush) return;

    const interval = setInterval(() => {
      setSecondsLeft((current) => {
        if (current <= 1) {
          setStatus('over');
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isPlaying, config.rush]);

  /* No moves remaining */

  useEffect(() => {
    if (
      !isPlaying ||
      isResolving ||
      resolving.current ||
      pieces.length === 0
    ) {
      return;
    }

    if (!hasAnyMove(board, pieces)) {
      setStatus('over');
    }
  }, [board, pieces, isPlaying, isResolving]);

  /* Rewarded continue */

  const continueWithExtraLife = useCallback(() => {
    clearAdMessage();

    showRewardedAd('arcadeExtraLife', () => {
      setContinueUsed(true);
      setSecondsLeft((current) => Math.max(current, 30));

      if (!hasAnyMove(boardState.current, piecesState.current)) {
        const freshBoard = makeBoard(getLevel(level).size);
        const freshPieces = makePieces(level);

        setBoard(freshBoard);
        boardState.current = freshBoard;

        setPieces(freshPieces);
        piecesState.current = freshPieces;
      }

      resolving.current = false;
      setIsResolving(false);
      draggingPieceRef.current = null;
      setDraggingPiece(null);
      setPreview(null);

      setStatus('playing');
    });
  }, [clearAdMessage, showRewardedAd, level]);

  /* Animated values */

  const clearScale = clearAnimation.interpolate({
    inputRange: [0, 0.6, 1],
    outputRange: [1, 1.12, 0.25],
  });

  const clearOpacity = clearAnimation.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [1, 1, 0],
  });

  return (
    <ArcadeShell
      title="Bus Stop Rush"
      eyebrow="PASSENGER PUZZLE"
      accent={ACCENT}
    >
      <View style={styles.fixedScreen}>
        <View style={styles.gameContainer}>
          {/* Top score */}

          <View style={styles.topBar}>
            <View>
              <Text style={styles.levelLabel}>LEVEL {level}</Text>
              <Text style={styles.scoreValue}>
                {score.toLocaleString()}
              </Text>
              <Text style={styles.scoreCaption}>POINTS</Text>
            </View>

            <View style={styles.targetBox}>
              <Text style={styles.targetLabel}>BUSES TO GO</Text>
              <Text style={styles.targetValue}>
                {progressRemaining}
              </Text>
            </View>

            {config.rush && isPlaying ? (
              <View style={styles.timerBox}>
                <Text style={styles.timerLabel}>RUSH</Text>
                <Text
                  style={[
                    styles.timerValue,
                    secondsLeft <= 15 && styles.timerWarning,
                  ]}
                >
                  {formatTime(secondsLeft)}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Bus */}

          <BusArtwork
            departed={buses}
            width={boardSize}
            motion={busMotion}
          />

          {/* Bus departure progress */}

          <View style={styles.busProgress}>
            {Array.from({ length: config.target }, (_, index) => (
              <View
                key={index}
                style={[
                  styles.busProgressDot,
                  index < buses && styles.busProgressDotActive,
                ]}
              />
            ))}
          </View>

          {/* Main grid */}

          <Animated.View
            ref={boardRef}
            collapsable={false}
            onLayout={measureBoard}
            style={[
              styles.board,
              {
                width: boardSize,
                height: boardSize,
                transform: [
                  { scale: Animated.multiply(boardPop, dropScale) },
                ],
              },
            ]}
          >
            {board.map((row, rowIndex) => (
              <View key={`row-${rowIndex}`} style={styles.boardRow}>
                {row.map((cell, colIndex) => {
                  const previewCells =
                    preview &&
                    draggingPiece &&
                    preview.pieceId === draggingPiece.id
                      ? draggingPiece.cells.filter(
                          (shapeCell) =>
                            preview.col + shapeCell.x === colIndex &&
                            preview.row + shapeCell.y === rowIndex,
                        )
                      : [];

                  const isPreviewCell = previewCells.length > 0;

                  const isClearing =
                    clearingRows.includes(rowIndex) ||
                    clearingColumns.includes(colIndex);

                  const previewChild = previewCells.some(
                    (shapeCell) => shapeCell.child,
                  );

                  const previewIsValid = Boolean(
                    preview?.valid && isPreviewCell,
                  );

                  return (
                    <View
                      key={`${rowIndex}-${colIndex}`}
                      style={styles.boardCell}
                    >
                      <Animated.View
                        style={[
                          styles.boardCellInner,
                          cell && { backgroundColor: cell.colour },

                          // Valid hover = green.
                          // Invalid hover = red.
                          isPreviewCell && {
                            backgroundColor: previewIsValid
                              ? 'rgba(99,201,139,0.85)'
                              : 'rgba(227,109,104,0.85)',
                            borderColor: previewIsValid
                              ? '#C9FFDC'
                              : '#FFD1CE',
                            borderWidth: 1.5,
                            opacity: 1,
                          },

                          isClearing && {
                            backgroundColor: '#E7FFFF',
                            borderColor: WHITE,
                            borderWidth: 1,
                            opacity: clearOpacity,
                            transform: [{ scale: clearScale }],
                          },
                        ]}
                      >
                        {cell?.child || previewChild ? (
                          <View style={styles.boardChildDot} />
                        ) : null}

                        {isPreviewCell && !previewIsValid ? (
                          <View style={styles.invalidMark}>
                            <Text style={styles.invalidMarkText}>×</Text>
                          </View>
                        ) : null}
                      </Animated.View>
                    </View>
                  );
                })}
              </View>
            ))}

            {/* Points */}

            {pointsPopup ? (
              <Animated.View
                key={pointsPopup.id}
                pointerEvents="none"
                style={[
                  styles.pointsPopup,
                  {
                    opacity: pointsOpacity,
                    transform: [{ translateY: pointsTranslate }],
                  },
                ]}
              >
                <Text style={styles.pointsValue}>
                  +{pointsPopup.value.toLocaleString()}
                </Text>
                <Text style={styles.pointsLabel}>
                  {pointsPopup.label}
                </Text>
              </Animated.View>
            ) : null}

            {/* Combo */}

            <Animated.View
              pointerEvents="none"
              style={[
                styles.comboPopup,
                {
                  opacity: comboOpacity,
                  transform: [{ scale: comboScale }],
                },
              ]}
            >
              <Text style={styles.comboText}>
                {combo}× COMBO!
              </Text>
            </Animated.View>

            {/* Resolving indicator */}

            {isResolving ? (
              <View pointerEvents="none" style={styles.resolvingPill}>
                <Text style={styles.resolvingText}>
                  BUS DEPARTING
                </Text>
              </View>
            ) : null}

            {/* Screens */}

            {status !== 'playing' ? (
              <View style={styles.boardOverlay}>
                {status === 'ready' ? (
                  <View style={styles.resultPanel}>
                    <Text style={styles.resultKicker}>
                      ROUND {level} CHALLENGE
                    </Text>

                    <Text style={styles.resultTitle}>
                      {challenge.title}
                    </Text>

                    <View style={styles.challengeBadge}>
                      <Text style={styles.challengeBadgeText}>
                        {challenge.reward}
                      </Text>
                    </View>

                    <Text style={styles.resultDescription}>
                      {challenge.description}
                    </Text>

                    <Text style={styles.challengeDetail}>
                      {challenge.detail}
                    </Text>

                    <Text style={styles.challengeRule}>
                      <Text style={styles.challengeRuleStrong}>
                        IMPORTANT:
                      </Text>{' '}
                      Only clearing a complete row or column dispatches
                      a bus. Simply placing blocks will not complete
                      the round.
                    </Text>

                    <Pressable
                      onPress={startRound}
                      style={({ pressed }) => [
                        styles.primaryButton,
                        pressed && styles.buttonPressed,
                      ]}
                    >
                      <Text style={styles.primaryButtonText}>
                        START ROUND
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {levelComplete ? (
                  <View style={styles.resultPanel}>
                    <Text style={styles.resultKicker}>
                      ROUTE COMPLETE
                    </Text>

                    <Text style={styles.resultTitle}>
                      All aboard!
                    </Text>

                    <Text style={styles.resultScore}>
                      {score.toLocaleString()} points
                    </Text>

                    <Text style={styles.resultDescription}>
                      You successfully dispatched {buses} buses.
                      The next route is waiting.
                    </Text>

                    <Pressable
                      onPress={startNextLevel}
                      style={({ pressed }) => [
                        styles.primaryButton,
                        pressed && styles.buttonPressed,
                      ]}
                    >
                      <Text style={styles.primaryButtonText}>
                        NEXT ROUND
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {gameOver ? (
                  <ArcadeGameOver
                    score={score}
                    bestScore={bestScore}
                    summary="The seats are full and no more moves are available. Try another route."
                    accent={ACCENT}
                    rewardLabel="WATCH AD · CONTINUE"
                    rewardUsed={continueUsed}
                    adsAvailable={adsAvailable}
                    adLoading={activeAction === 'arcadeExtraLife'}
                    adMessage={adMessage}
                    onRetry={startGame}
                    onWatchAd={continueWithExtraLife}
                  />
                ) : null}
              </View>
            ) : null}
          </Animated.View>

          {/* Pieces at the bottom */}

          <View style={styles.tray}>
            {pieces.map((piece) => (
              <PassengerBlock
                key={piece.id}
                piece={piece}
                disabled={
                  !isPlaying ||
                  Boolean(draggingPiece) ||
                  isResolving
                }
                compact={compact}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragEnd={handleDragEnd}
              />
            ))}
          </View>
        </View>
      </View>
    </ArcadeShell>
  );
}

const styles = StyleSheet.create({
  fixedScreen: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  gameContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    overflow: 'hidden',
  },

  topBar: {
    width: '100%',
    maxWidth: 470,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
    minHeight: 43,
  },

  levelLabel: {
    color: ACCENT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.4,
  },

  scoreValue: {
    color: WHITE,
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },

  scoreCaption: {
    color: MUTED,
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 1.1,
  },

  targetBox: {
    backgroundColor: PANEL,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
  },

  targetLabel: {
    color: MUTED,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 1,
  },

  targetValue: {
    color: ACCENT,
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },

  timerBox: {
    minWidth: 65,
    backgroundColor: PANEL,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
    alignItems: 'center',
  },

  timerLabel: {
    color: MUTED,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 1,
  },

  timerValue: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },

  timerWarning: {
    color: GOLD,
  },

  /* Bus */

  busPanel: {
    backgroundColor: PANEL,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingTop: 7,
    paddingBottom: 6,
    position: 'relative',
  },

  busBody: {
    height: 29,
    borderRadius: 7,
    backgroundColor: ACCENT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    overflow: 'hidden',
  },

  busFront: {
    width: 22,
    height: 24,
    backgroundColor: '#167F8A',
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
    marginRight: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },

  busWindscreen: {
    width: 15,
    height: 14,
    borderRadius: 3,
    backgroundColor: '#B6D9DB',
  },

  busLight: {
    position: 'absolute',
    right: 1,
    width: 3,
    height: 7,
    backgroundColor: '#F7E9B3',
  },

  busWindows: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },

  busWindow: {
    flex: 1,
    height: 17,
    borderRadius: 3,
    backgroundColor: '#B6D9DB',
  },

  busDoor: {
    width: 16,
    height: 24,
    backgroundColor: '#167F8A',
    marginLeft: 5,
    justifyContent: 'center',
    padding: 2,
  },

  busDoorGlass: {
    flex: 1,
    backgroundColor: '#B6D9DB',
    borderRadius: 2,
  },

  busWheels: {
    position: 'absolute',
    bottom: 14,
    left: 30,
    right: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  busWheel: {
    width: 12,
    height: 12,
    borderRadius: 10,
    backgroundColor: '#11191D',
    borderWidth: 2,
    borderColor: '#60777D',
  },

  busCaptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },

  busCaption: {
    color: WHITE,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 1,
  },

  busCapacity: {
    color: ACCENT,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.8,
  },

  busProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 12,
  },

  busProgressDot: {
    width: 8,
    height: 8,
    borderRadius: 5,
    backgroundColor: '#40565C',
    borderWidth: 1,
    borderColor: '#5A7076',
  },

  busProgressDotActive: {
    backgroundColor: ACCENT,
    borderColor: '#B8F5F0',
    transform: [{ scale: 1.2 }],
  },

  /* Board */

  board: {
    alignSelf: 'center',
    backgroundColor: BOARD,
    borderRadius: 13,
    padding: 5,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#3B535A',
  },

  boardRow: {
    flex: 1,
    flexDirection: 'row',
  },

  boardCell: {
    flex: 1,
    padding: 2,
  },

  boardCellInner: {
    flex: 1,
    backgroundColor: EMPTY,
    borderRadius: 5,
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(0,0,0,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  boardChildDot: {
    width: '32%',
    height: '32%',
    borderRadius: 20,
    backgroundColor: '#FFF1B8',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.15)',
  },

  invalidMark: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },

  invalidMarkText: {
    color: WHITE,
    fontSize: 15,
    fontWeight: '900',
  },

  /* Popups */

  pointsPopup: {
    position: 'absolute',
    zIndex: 10,
    top: '35%',
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(16,25,29,0.96)',
    borderColor: ACCENT,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },

  pointsValue: {
    color: GOLD,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 0.5,
  },

  pointsLabel: {
    color: WHITE,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginTop: 2,
  },

  comboPopup: {
    position: 'absolute',
    zIndex: 11,
    top: '13%',
    alignSelf: 'center',
    backgroundColor: GOLD,
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 7,
  },

  comboText: {
    color: '#20292B',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },

  resolvingPill: {
    position: 'absolute',
    zIndex: 12,
    bottom: 10,
    alignSelf: 'center',
    backgroundColor: 'rgba(16,25,29,0.92)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },

  resolvingText: {
    color: ACCENT,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
  },

  /* Tray */

  tray: {
    width: '100%',
    maxWidth: 470,
    minHeight: 78,
    backgroundColor: PANEL,
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: 6,
  },

  pieceCard: {
    minWidth: 0,
    minHeight: 66,
    flex: 1,
    borderRadius: 10,
    backgroundColor: '#22353B',
    borderWidth: 1,
    borderColor: '#3B535A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 5,
    gap: 4,
  },

  pieceCardCompact: {
    minHeight: 60,
    padding: 3,
  },

  shapeTouchArea: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  pieceCount: {
    color: WHITE,
    fontSize: 8,
    fontWeight: '900',
  },

  childDot: {
    width: '38%',
    height: '38%',
    borderRadius: 20,
    backgroundColor: '#FFF1B8',
  },

  /* Challenge and result overlays */

  boardOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    backgroundColor: 'rgba(12,22,26,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },

  resultPanel: {
    width: '100%',
    maxWidth: 290,
    backgroundColor: PANEL,
    borderRadius: 15,
    padding: 17,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3A555C',
  },

  resultKicker: {
    color: ACCENT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.5,
    textAlign: 'center',
  },

  resultTitle: {
    color: WHITE,
    fontSize: 23,
    fontWeight: '900',
    marginTop: 8,
    textAlign: 'center',
  },

  resultScore: {
    color: ACCENT,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 7,
  },

  challengeBadge: {
    backgroundColor: 'rgba(30,162,177,0.16)',
    borderColor: 'rgba(30,162,177,0.5)',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 12,
  },

  challengeBadgeText: {
    color: ACCENT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },

  resultDescription: {
    color: WHITE,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 12,
  },

  challengeDetail: {
    color: MUTED,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 8,
  },

  challengeRule: {
    color: '#D7E4E6',
    fontSize: 9,
    lineHeight: 14,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 14,
    backgroundColor: '#22353B',
    borderRadius: 8,
    padding: 9,
  },

  challengeRuleStrong: {
    color: GOLD,
    fontWeight: '900',
  },

  primaryButton: {
    backgroundColor: ACCENT,
    borderRadius: 9,
    paddingHorizontal: 20,
    paddingVertical: 12,
    width: '100%',
    alignItems: 'center',
  },

  buttonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
