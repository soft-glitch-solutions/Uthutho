import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import BusStopRush from './game/_components/BusStopRush';
import SignalSwitch from './game/_components/SignalSwitch';
import TaxiChasers from './game/_components/TaxiChasers';

type GameMode = 'taxi' | 'bus' | 'train';

function normalizeMode(value: string | string[] | undefined): GameMode {
  return value === 'bus' || value === 'train' ? value : 'taxi';
}

export default function ServiceGamesScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string | string[] }>();
  const mode = normalizeMode(modeParam);

  if (mode === 'bus') return <BusStopRush />;
  if (mode === 'train') return <SignalSwitch />;
  return <TaxiChasers />;
}
