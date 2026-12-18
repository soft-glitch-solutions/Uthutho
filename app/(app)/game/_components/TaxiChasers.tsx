import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  ArcadeGameOver,
  ArcadeReadyPanel,
  ArcadeShell,
  useArcadeBestScore,
} from './ArcadeChrome';

type Denom = 200 | 100 | 50 | 20 | 10 | 5 | 2 | 1 | 0.5 | 0.2 | 0.1;

type Passenger = {
  id: number;
  paid: number;
  payment: Record<string, number>;
  change: number;
  collected: boolean;
  settled: boolean;
  skin: string;
  shirt: string;
};

type Route = {
  from: string;
  to: string;
  fare: number;
};

const DENOMS: Denom[] = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

const ROUTES: Route[] = [
  { from: 'CAPE TOWN', to: 'MITCHELLS PLAIN', fare: 25 },
  { from: 'CAPE TOWN', to: 'KHAYELITSHA', fare: 30 },
  { from: 'BELLVILLE', to: 'DUNNOON', fare: 22 },
  { from: 'CAPE TOWN', to: 'GUGULETHU', fare: 18 },
  { from: 'MITCHELLS PLAIN', to: 'KHAYELITSHA', fare: 20 },
  { from: 'BELLVILLE', to: 'CAPE TOWN', fare: 28 },
];

const SKINS = ['#9A6549', '#BD8462', '#D6A17D', '#754C39', '#E1B28D'];
const SHIRTS = ['#D18B52', '#477E87', '#B85F52', '#668C63', '#8272A4', '#D1B85F'];

const emptyTill = (): Record<string, number> =>
  Object.fromEntries(DENOMS.map((d) => [String(d), 0]));

const cents = (n: number) => Math.round(n * 100);
const money = (n: number) =>
  `R${n.toFixed(2).replace(/\.00$/, '')}`;
const denomLabel = (n: Denom) => (n < 1 ? `${n * 100}c` : `R${n}`);

const rand = (min: number, max: number) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

function makeBundle(amount: number): Record<string, number> {
  let remaining = cents(amount);
  const bundle = emptyTill();

  for (const denom of DENOMS) {
    const unit = cents(denom);
    const count = Math.floor(remaining / unit);
    if (count > 0) {
      bundle[String(denom)] = count;
      remaining -= count * unit;
    }
  }

  return bundle;
}

function passengerPayment(fare: number) {
  const choices = [
    fare,
    fare,
    50,
    50,
    50,
    100,
    100,
    200,
  ];
  const paid = choices[rand(0, choices.length - 1)];
  return { paid, payment: makeBundle(paid) };
}

function createPassengers(startId: number, fare: number): Passenger[] {
  return Array.from({ length: 16 }, (_, i) => {
    const { paid, payment } = passengerPayment(fare);
    return {
      id: startId + i,
      paid,
      payment,
      change: paid - fare,
      collected: false,
      settled: false,
      skin: SKINS[rand(0, SKINS.length - 1)],
      shirt: SHIRTS[rand(0, SHIRTS.length - 1)],
    };
  });
}

export default function TaxiChasers() {
  const { height, width } = useWindowDimensions();
  const compact = height < 760;

  const [ready, setReady] = useState(true);
  const [gameOver, setGameOver] = useState(false);
  const [time, setTime] = useState(180);
  const [routeIndex, setRouteIndex] = useState(0);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [till, setTill] = useState<Record<string, number>>(emptyTill);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [earned, setEarned] = useState(0);
  const [trips, setTrips] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState('Tap a passenger to collect their fare.');
  const [phase, setPhase] = useState<'load' | 'change' | 'ready' | 'driving'>('load');

  const drive = useRef(new Animated.Value(0)).current;
  const viewAnim = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const nextId = useRef(1);
  const route = ROUTES[routeIndex];

  const score = Math.max(0, Math.round(earned * 10 + trips * 150 - mistakes * 30));
  useArcadeBestScore('taxi-chasers', score);

  const activePassenger = passengers[currentIndex] ?? null;
  const outstanding = passengers.filter((p) => !p.settled);
  const settledCount = passengers.filter((p) => p.settled).length;
  const collectedCount = passengers.filter((p) => p.collected).length;

  const selectedTotal = Object.entries(selected).reduce(
    (sum, [denom, count]) => sum + Number(denom) * count,
    0,
  );

  const changeLeft = activePassenger
    ? cents(activePassenger.change) - cents(selectedTotal)
    : 0;

  const tillValue = Object.entries(till).reduce(
    (sum, [denom, count]) => sum + Number(denom) * count,
    0,
  );

  const canMakeChange = useMemo(() => {
    if (!activePassenger?.collected || activePassenger.settled) return false;

    let remaining = cents(activePassenger.change);
    for (const denom of DENOMS) {
      const key = String(denom);
      const count = Math.min(
        till[key] ?? 0,
        Math.floor(remaining / cents(denom)),
      );
      remaining -= count * cents(denom);
    }
    return remaining === 0;
  }, [activePassenger, till]);

  const finishGame = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setGameOver(true);
  }, []);

  const startGame = () => {
    if (timerRef.current) clearInterval(timerRef.current);

    setReady(false);
    setGameOver(false);
    setTime(180);
    setRouteIndex(0);
    setPassengers(createPassengers(nextId.current, ROUTES[0].fare));
    nextId.current += 16;
    setTill(emptyTill());
    setCurrentIndex(0);
    setEarned(0);
    setTrips(0);
    setMistakes(0);
    setSelected({});
    setPhase('load');
    setNotice('Tap a passenger to collect their fare.');

    timerRef.current = setInterval(() => {
      setTime((t) => {
        if (t <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          setGameOver(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const changePassenger = (direction: number) => {
    if (passengers.length === 0) return;

    const next = Math.max(0, Math.min(15, currentIndex + direction));
    setCurrentIndex(next);
    setSelected({});
    viewAnim.setValue(direction > 0 ? 25 : -25);
    Animated.spring(viewAnim, {
      toValue: 0,
      useNativeDriver: true,
      friction: 8,
      tension: 65,
    }).start();
  };

  const swipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -35) changePassenger(1);
        if (gesture.dx > 35) changePassenger(-1);
      },
    }),
  ).current;

  const collectFare = () => {
    if (!activePassenger || activePassenger.collected) return;

    const nextTill = { ...till };
    Object.entries(activePassenger.payment).forEach(([denom, count]) => {
      nextTill[denom] = (nextTill[denom] ?? 0) + count;
    });

    setTill(nextTill);
    setPassengers((list) =>
      list.map((p, i) =>
        i === currentIndex ? { ...p, collected: true } : p,
      ),
    );

    if (activePassenger.change === 0) {
      setPassengers((list) =>
        list.map((p, i) =>
          i === currentIndex ? { ...p, settled: true } : p,
        ),
      );
      setEarned((v) => v + route.fare);
      setNotice('Exact fare! Next passenger.');
      setPhase('load');
    } else {
      setSelected({});
      setPhase('change');
      setNotice(`They need ${money(activePassenger.change)} change.`);
    }
  };

  const addDenom = (denom: Denom) => {
    if (!activePassenger?.collected || activePassenger.settled) return;

    const key = String(denom);
    const used = selected[key] ?? 0;
    if (used >= (till[key] ?? 0)) return;
    if (cents(selectedTotal + denom) > cents(activePassenger.change)) return;

    setSelected((old) => ({ ...old, [key]: (old[key] ?? 0) + 1 }));
  };

  const removeDenom = (denom: Denom) => {
    const key = String(denom);
    setSelected((old) => ({
      ...old,
      [key]: Math.max(0, (old[key] ?? 0) - 1),
    }));
  };

  const giveChange = () => {
    if (!activePassenger || !activePassenger.collected) return;

    if (cents(selectedTotal) !== cents(activePassenger.change)) {
      setMistakes((v) => v + 1);
      setNotice('That is not the right change. Try again.');
      return;
    }

    const nextTill = { ...till };
    Object.entries(selected).forEach(([denom, count]) => {
      nextTill[denom] = Math.max(0, (nextTill[denom] ?? 0) - count);
    });

    setTill(nextTill);
    setPassengers((list) =>
      list.map((p, i) =>
        i === currentIndex ? { ...p, settled: true } : p,
      ),
    );
    setEarned((v) => v + route.fare);
    setSelected({});
    setPhase('load');
    setNotice(`Good job! ${money(route.fare)} fare earned.`);
  };

  const nextUnsettled = () => {
    const next = passengers.findIndex((p) => !p.settled);
    if (next >= 0) {
      setCurrentIndex(next);
      setSelected({});
      setPhase(passengers[next].collected ? 'change' : 'load');
    }
  };

  const startNextTrip = () => {
    if (outstanding.length > 0) {
      setNotice('Give everyone their change before leaving.');
      return;
    }

    setPhase('driving');
    drive.setValue(0);

    Animated.timing(drive, {
      toValue: 1,
      duration: 1500,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      const nextRoute = (routeIndex + 1) % ROUTES.length;
      setRouteIndex(nextRoute);
      setPassengers(createPassengers(nextId.current, ROUTES[nextRoute].fare));
      nextId.current += 16;
      setCurrentIndex(0);
      setSelected({});
      setTrips((v) => v + 1);
      setPhase('load');
      setNotice('New route! Start collecting fares.');
      drive.setValue(0);
    });
  };

  const passenger = activePassenger;
  const passengerSettled = passenger?.settled ?? false;

  const formatPaid = (p: Passenger) =>
    p.paid === route.fare ? 'EXACT' : money(p.paid);

  return (
    <ArcadeShell title="Taxi Chasers">
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.routeLabel}>YOUR ROUTE</Text>
            <Text style={styles.route}>
              {route.from} <Text style={styles.arrow}>›</Text> {route.to}
            </Text>
            <Text style={styles.fare}>FIXED FARE  {money(route.fare)}</Text>
          </View>
          <View style={styles.timerBox}>
            <Text style={styles.timerLabel}>TIME</Text>
            <Text style={[styles.timer, time < 30 && styles.timerRed]}>
              {Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')}
            </Text>
          </View>
        </View>

        <View style={styles.stats}>
          <SmallStat label="EARNED" value={money(earned)} />
          <SmallStat label="PASSENGERS" value={`${settledCount}/16`} />
          <SmallStat label="CASH IN TILL" value={money(tillValue)} />
        </View>

        <View style={styles.instruction}>
          <Text style={styles.instructionNumber}>1</Text>
          <Text style={styles.instructionText}>COLLECT FARE</Text>
          <Text style={styles.instructionArrow}>›</Text>
          <Text style={styles.instructionNumber}>2</Text>
          <Text style={styles.instructionText}>GIVE CHANGE</Text>
          <Text style={styles.instructionArrow}>›</Text>
          <Text style={styles.instructionNumber}>3</Text>
          <Text style={styles.instructionText}>NEXT</Text>
        </View>

        <View style={styles.cabin}>
          <View style={styles.cabinTop}>
            <Text style={styles.cabinTitle}>PASSENGER VIEW</Text>
            <Text style={styles.seatCount}>
              SEAT {currentIndex + 1} / 16
            </Text>
          </View>

          <View style={styles.cabinWindow}>
            <View style={styles.windowSky} />
            <View style={styles.windowHill} />
            <View style={styles.windowHillTwo} />
            <View style={styles.windowRoad} />
          </View>

          <View style={styles.viewControls}>
            <Pressable
              style={styles.swipeButton}
              onPress={() => changePassenger(-1)}
              disabled={currentIndex === 0}
            >
              <Text style={styles.swipeArrow}>‹</Text>
            </Pressable>

            <Animated.View
              {...swipeResponder.panHandlers}
              style={[
                styles.passengerStage,
                { transform: [{ translateX: viewAnim }] },
              ]}
            >
              {passenger ? (
                <View style={styles.personWrap}>
                  <View style={styles.personShadow} />

                  <View
                    style={[
                      styles.personBody,
                      { backgroundColor: passenger.shirt },
                    ]}
                  >
                    <View style={styles.leftShoulder} />
                    <View style={styles.rightShoulder} />
                    <View style={styles.personNeck} />
                    <View
                      style={[
                        styles.personHead,
                        { backgroundColor: passenger.skin },
                      ]}
                    >
                      <View style={styles.hair} />
                      <View style={styles.faceEyes}>
                        <View style={styles.eyeDot} />
                        <View style={styles.eyeDot} />
                      </View>
                      <View style={styles.nose} />
                      <View style={styles.mouth} />
                    </View>
                  </View>

                  <View style={styles.personSeat} />

                  <View style={styles.hand}>
                    {passenger.collected ? (
                      <View style={styles.emptyHand}>
                        <Text style={styles.handTick}>✓</Text>
                      </View>
                    ) : (
                      <View style={styles.noteInHand}>
                        <Text style={styles.noteInHandText}>
                          {money(passenger.paid)}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.passengerTag}>
                    <Text style={styles.passengerTagName}>
                      PASSENGER {passenger.id}
                    </Text>
                    <Text style={styles.passengerTagAmount}>
                      {passenger.settled
                        ? 'PAID ✓'
                        : passenger.collected
                          ? `CHANGE ${money(passenger.change)}`
                          : `GIVING ${money(passenger.paid)}`}
                    </Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.emptyText}>No passenger</Text>
              )}
            </Animated.View>

            <Pressable
              style={styles.swipeButton}
              onPress={() => changePassenger(1)}
              disabled={currentIndex === 15}
            >
              <Text style={styles.swipeArrow}>›</Text>
            </Pressable>
          </View>

          <View style={styles.dots}>
            {passengers.slice(0, 16).map((p, i) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  setCurrentIndex(i);
                  setSelected({});
                  setPhase(p.collected && !p.settled ? 'change' : 'load');
                }}
                style={[
                  styles.dot,
                  i === currentIndex && styles.dotActive,
                  p.settled && styles.dotDone,
                ]}
              />
            ))}
          </View>
          <Text style={styles.swipeHint}>SWIPE LEFT OR RIGHT TO CHANGE PASSENGER</Text>
        </View>

        <View style={styles.farePanel}>
          <View style={styles.farePanelTop}>
            <View>
              <Text style={styles.panelHeading}>
                {passenger?.settled
                  ? 'FARE PAID'
                  : passenger?.collected
                    ? 'GIVE THEIR CHANGE'
                    : 'THEIR PAYMENT'}
              </Text>
              <Text style={styles.panelSub}>
                {passenger?.collected
                  ? `They gave ${money(passenger.paid)} · Fare ${money(route.fare)}`
                  : `Fare ${money(route.fare)} · They are handing you`}
              </Text>
            </View>
            <View style={styles.paymentBadge}>
              <Text style={styles.paymentBadgeText}>
                {passenger ? money(passenger.paid) : '—'}
              </Text>
            </View>
          </View>

          {!passenger?.collected ? (
            <Pressable
              style={styles.collectButton}
              onPress={collectFare}
              disabled={!passenger || passenger.settled}
            >
              <Text style={styles.collectButtonText}>COLLECT THEIR MONEY</Text>
            </Pressable>
          ) : passengerSettled ? (
            <Pressable style={styles.collectButton} onPress={nextUnsettled}>
              <Text style={styles.collectButtonText}>NEXT PASSENGER →</Text>
            </Pressable>
          ) : (
            <>
              <View style={styles.changeLine}>
                <Text style={styles.changeCaption}>CHANGE TO GIVE</Text>
                <Text style={styles.changeAmount}>
                  {money(passenger.change)}
                </Text>
                <Text style={styles.selectedAmount}>
                  SELECTED {money(selectedTotal)}
                </Text>
              </View>

              <View style={styles.cashGrid}>
                {DENOMS.map((denom) => {
                  const key = String(denom);
                  const available = till[key] ?? 0;
                  const used = selected[key] ?? 0;
                  const enabled =
                    available > used &&
                    cents(selectedTotal + denom) <= cents(passenger.change);

                  return (
                    <Pressable
                      key={key}
                      onPress={() => addDenom(denom)}
                      onLongPress={() => removeDenom(denom)}
                      disabled={!enabled}
                      style={[
                        styles.cashButton,
                        available === 0 && styles.cashUnavailable,
                        used > 0 && styles.cashSelected,
                      ]}
                    >
                      <Text style={styles.cashButtonValue}>
                        {denomLabel(denom)}
                      </Text>
                      <Text style={styles.cashButtonCount}>
                        {used > 0 ? `USED ${used}` : `×${available}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.changeActions}>
                <Pressable
                  style={styles.clearButton}
                  onPress={() => setSelected({})}
                >
                  <Text style={styles.clearText}>CLEAR</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.giveButton,
                    cents(selectedTotal) !== cents(passenger.change) &&
                      styles.giveButtonOff,
                  ]}
                  onPress={giveChange}
                  disabled={cents(selectedTotal) !== cents(passenger.change)}
                >
                  <Text style={styles.giveText}>GIVE CHANGE</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>

        <View style={styles.bottomBar}>
          <View style={styles.tillSummary}>
            <Text style={styles.tillSummaryLabel}>YOUR TILL</Text>
            <Text style={styles.tillSummaryValue}>{money(tillValue)}</Text>
          </View>
          <View style={styles.tillSummary}>
            <Text style={styles.tillSummaryLabel}>WAITING CHANGE</Text>
            <Text style={styles.tillSummaryValue}>
              {passengers.filter((p) => p.collected && !p.settled).length}
            </Text>
          </View>
          {outstanding.length === 0 ? (
            <Pressable style={styles.driveButton} onPress={startNextTrip}>
              <Text style={styles.driveText}>DRIVE →</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.nextButton} onPress={nextUnsettled}>
              <Text style={styles.nextText}>NEXT PERSON</Text>
            </Pressable>
          )}
        </View>

        <Text style={styles.notice} numberOfLines={1}>{notice}</Text>
      </View>

      {ready && (
        <ArcadeReadyPanel
          title="Taxi Chasers"
          subtitle="Collect the fare. Make their change using money in your till. Complete the trip."
          onStart={startGame}
        />
      )}

      {gameOver && (
        <ArcadeGameOver
          score={score}
          bestScore={score}
          onRestart={startGame}
        />
      )}
    </ArcadeShell>
  );
}

function SmallStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 8,
    paddingTop: 3,
    paddingBottom: 3,
    gap: 5,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  routeLabel: {
    color: '#8298A1',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  route: {
    color: '#F5F8F8',
    fontSize: 14,
    fontWeight: '900',
  },
  arrow: {
    color: '#1EA2B1',
  },
  fare: {
    color: '#1EA2B1',
    fontSize: 9,
    fontWeight: '900',
    marginTop: 1,
  },
  timerBox: {
    backgroundColor: '#1C3038',
    borderColor: '#38505A',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: 'center',
  },
  timerLabel: {
    color: '#93A8B0',
    fontSize: 7,
    fontWeight: '900',
  },
  timer: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  timerRed: {
    color: '#FF887A',
  },
  stats: {
    flexDirection: 'row',
    backgroundColor: '#17282F',
    borderRadius: 9,
    paddingVertical: 6,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    borderRightWidth: 1,
    borderColor: '#30434B',
  },
  statLabel: {
    color: '#81969F',
    fontSize: 7,
    fontWeight: '900',
  },
  statValue: {
    color: '#F4F8F9',
    fontSize: 11,
    fontWeight: '900',
    marginTop: 2,
  },
  instruction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#20363E',
    borderRadius: 7,
    paddingVertical: 5,
    gap: 6,
  },
  instructionNumber: {
    color: '#10282E',
    backgroundColor: '#8DD6D5',
    width: 15,
    height: 15,
    textAlign: 'center',
    textAlignVertical: 'center',
    overflow: 'hidden',
    borderRadius: 10,
    fontSize: 9,
    fontWeight: '900',
  },
  instructionText: {
    color: '#DDE9EA',
    fontSize: 8,
    fontWeight: '900',
  },
  instructionArrow: {
    color: '#65828A',
    fontSize: 12,
    fontWeight: '900',
  },
  cabin: {
    flex: 1,
    minHeight: 175,
    backgroundColor: '#263A40',
    borderWidth: 1,
    borderColor: '#43575B',
    borderRadius: 13,
    overflow: 'hidden',
  },
  cabinTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingTop: 7,
    zIndex: 4,
  },
  cabinTitle: {
    color: '#D6E3E5',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  seatCount: {
    color: '#8EA7AD',
    fontSize: 8,
    fontWeight: '900',
  },
  cabinWindow: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 25,
    height: '43%',
    borderTopLeftRadius: 50,
    borderTopRightRadius: 50,
    overflow: 'hidden',
    backgroundColor: '#A7D6D9',
    borderWidth: 5,
    borderColor: '#15272D',
  },
  windowSky: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#A8D6D8',
  },
  windowHill: {
    position: 'absolute',
    left: -15,
    bottom: 0,
    width: '70%',
    height: '55%',
    backgroundColor: '#739B8E',
    borderTopLeftRadius: 100,
    borderTopRightRadius: 80,
  },
  windowHillTwo: {
    position: 'absolute',
    right: -15,
    bottom: 0,
    width: '55%',
    height: '45%',
    backgroundColor: '#60877A',
    borderTopLeftRadius: 90,
    borderTopRightRadius: 70,
  },
  windowRoad: {
    position: 'absolute',
    bottom: 0,
    height: 8,
    width: '100%',
    backgroundColor: '#626C6C',
  },
  viewControls: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 20,
  },
  swipeButton: {
    width: 32,
    height: 48,
    borderRadius: 9,
    backgroundColor: '#182B32',
    borderWidth: 1,
    borderColor: '#425A62',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  swipeArrow: {
    color: '#D9E7E8',
    fontSize: 29,
    lineHeight: 32,
  },
  passengerStage: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personWrap: {
    width: 170,
    height: 165,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  personShadow: {
    position: 'absolute',
    bottom: 4,
    width: 135,
    height: 20,
    borderRadius: 30,
    backgroundColor: '#0F2025',
    opacity: 0.65,
  },
  personBody: {
    position: 'absolute',
    bottom: 12,
    width: 126,
    height: 93,
    borderTopLeftRadius: 45,
    borderTopRightRadius: 45,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    borderBottomWidth: 8,
    borderBottomColor: 'rgba(0,0,0,0.2)',
    alignItems: 'center',
  },
  leftShoulder: {
    position: 'absolute',
    left: -8,
    top: 13,
    width: 44,
    height: 53,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.12)',
    transform: [{ rotate: '20deg' }],
  },
  rightShoulder: {
    position: 'absolute',
    right: -8,
    top: 13,
    width: 44,
    height: 53,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.13)',
    transform: [{ rotate: '-20deg' }],
  },
  personNeck: {
    position: 'absolute',
    top: -5,
    width: 30,
    height: 25,
    backgroundColor: '#A87557',
    borderRadius: 8,
  },
  personHead: {
    position: 'absolute',
    top: -48,
    width: 56,
    height: 65,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.17)',
    alignItems: 'center',
    overflow: 'hidden',
  },
  hair: {
    position: 'absolute',
    top: -4,
    width: 58,
    height: 23,
    borderRadius: 25,
    backgroundColor: '#302722',
  },
  faceEyes: {
    position: 'absolute',
    top: 29,
    flexDirection: 'row',
    gap: 13,
  },
  eyeDot: {
    width: 4,
    height: 4,
    borderRadius: 3,
    backgroundColor: '#30241F',
  },
  nose: {
    position: 'absolute',
    top: 34,
    width: 5,
    height: 7,
    borderRadius: 3,
    backgroundColor: 'rgba(80,45,30,0.3)',
  },
  mouth: {
    position: 'absolute',
    top: 47,
    width: 9,
    height: 3,
    borderRadius: 3,
    backgroundColor: '#75453B',
  },
  personSeat: {
    position: 'absolute',
    bottom: 0,
    width: 145,
    height: 20,
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    backgroundColor: '#344F55',
    borderBottomWidth: 4,
    borderBottomColor: '#17292E',
  },
  hand: {
    position: 'absolute',
    right: -1,
    bottom: 55,
    width: 48,
    height: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#A77557',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.15)',
    transform: [{ rotate: '-12deg' }],
  },
  noteInHand: {
    backgroundColor: '#D9E2C0',
    borderWidth: 1,
    borderColor: '#829F7D',
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 3,
    transform: [{ rotate: '7deg' }],
  },
  noteInHandText: {
    color: '#314D3E',
    fontSize: 9,
    fontWeight: '900',
  },
  emptyHand: {
    width: 22,
    height: 22,
    borderRadius: 12,
    backgroundColor: '#A3D6B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  handTick: {
    color: '#1B6147',
    fontSize: 13,
    fontWeight: '900',
  },
  passengerTag: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    backgroundColor: 'rgba(15,31,36,0.9)',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  passengerTagName: {
    color: '#A8C1C7',
    fontSize: 7,
    fontWeight: '900',
  },
  passengerTagAmount: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    marginTop: 1,
  },
  emptyText: {
    color: '#C5D5D8',
    fontSize: 12,
    fontWeight: '800',
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
    paddingBottom: 3,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: '#5A6E73',
  },
  dotActive: {
    width: 16,
    backgroundColor: '#F2D17C',
  },
  dotDone: {
    backgroundColor: '#4CB895',
  },
  swipeHint: {
    color: '#829BA1',
    fontSize: 7,
    textAlign: 'center',
    paddingBottom: 6,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  farePanel: {
    backgroundColor: '#172930',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#344C54',
    padding: 8,
    gap: 7,
  },
  farePanelTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelHeading: {
    color: '#F1F7F8',
    fontSize: 11,
    fontWeight: '900',
  },
  panelSub: {
    color: '#91A8AF',
    fontSize: 8,
    marginTop: 2,
  },
  paymentBadge: {
    backgroundColor: '#E8D59C',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  paymentBadgeText: {
    color: '#3B3526',
    fontSize: 12,
    fontWeight: '900',
  },
  collectButton: {
    backgroundColor: '#1EA2B1',
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
  },
  collectButtonText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  changeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  changeCaption: {
    color: '#91A8AF',
    fontSize: 8,
    fontWeight: '900',
    flex: 1,
  },
  changeAmount: {
    color: '#F6D98D',
    fontSize: 16,
    fontWeight: '900',
  },
  selectedAmount: {
    color: '#A7C4C8',
    fontSize: 8,
    fontWeight: '800',
  },
  cashGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    justifyContent: 'space-between',
  },
  cashButton: {
    width: '17.5%',
    minHeight: 34,
    borderRadius: 6,
    backgroundColor: '#D9E5D3',
    borderWidth: 1,
    borderColor: '#A5B8A0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cashUnavailable: {
    opacity: 0.3,
  },
  cashSelected: {
    borderWidth: 2,
    borderColor: '#1EA2B1',
    backgroundColor: '#B6E4DF',
  },
  cashButtonValue: {
    color: '#243A34',
    fontSize: 9,
    fontWeight: '900',
  },
  cashButtonCount: {
    color: '#536B61',
    fontSize: 7,
    fontWeight: '800',
  },
  changeActions: {
    flexDirection: 'row',
    gap: 7,
  },
  clearButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 7,
    backgroundColor: '#344950',
    justifyContent: 'center',
  },
  clearText: {
    color: '#D2E1E4',
    fontSize: 8,
    fontWeight: '900',
  },
  giveButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 7,
    alignItems: 'center',
    backgroundColor: '#1EA2B1',
  },
  giveButtonOff: {
    backgroundColor: '#43565C',
  },
  giveText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#17282F',
    borderRadius: 9,
    padding: 7,
  },
  tillSummary: {
    flex: 1,
  },
  tillSummaryLabel: {
    color: '#81969F',
    fontSize: 7,
    fontWeight: '900',
  },
  tillSummaryValue: {
    color: '#F5F8F8',
    fontSize: 12,
    fontWeight: '900',
    marginTop: 1,
  },
  driveButton: {
    backgroundColor: '#1EA2B1',
    borderRadius: 7,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  driveText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  nextButton: {
    backgroundColor: '#344A52',
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  nextText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
  },
  notice: {
    color: '#A6B9BF',
    fontSize: 8,
    textAlign: 'center',
  },
});