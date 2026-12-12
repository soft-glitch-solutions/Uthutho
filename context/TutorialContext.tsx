import React, { createContext, useContext, useState, useRef, ReactNode } from 'react';
import { View } from 'react-native';

export interface TutorialRefs {
  headerRef?: React.RefObject<View | null>;
  nearbyRef?: React.RefObject<View | null>;
  servicesRef?: React.RefObject<View | null>;
  favoritesRef?: React.RefObject<View | null>;
  gamificationRef?: React.RefObject<View | null>;
  // Tab Bar Refs
  homeTabRef?: React.RefObject<View | null>;
  feedsTabRef?: React.RefObject<View | null>;
  trackerTabRef?: React.RefObject<View | null>;
  servicesTabRef?: React.RefObject<View | null>;
  // Screen elements
  trackerActionsRef?: React.RefObject<View | null>;
  feedsContentRef?: React.RefObject<View | null>;
  awardsTabRef?: React.RefObject<View | null>;
}

interface TutorialContextType {
  refs: TutorialRefs;
  registerRef: (key: keyof TutorialRefs, ref: React.RefObject<View | null>) => void;
  showTutorial: boolean;
  setShowTutorial: (show: boolean) => void;
  showStreakOverlay: boolean;
  setShowStreakOverlay: (show: boolean) => void;
  onStepChange: ((stepId: string) => void) | null;
  setOnStepChange: (fn: ((stepId: string) => void) | null) => void;
}

const TutorialContext = createContext<TutorialContextType | undefined>(undefined);

export function TutorialProvider({ children }: { children: ReactNode }) {
  const [showTutorial, setShowTutorial] = useState(false);
  const [showStreakOverlay, setShowStreakOverlay] = useState(false);

  // Use a ref to store the callback to avoid React's special handling of
  // setState(fn) which treats function arguments as updater functions.
  const onStepChangeRef = useRef<((stepId: string) => void) | null>(null);

  const setOnStepChange = (fn: ((stepId: string) => void) | null) => {
    onStepChangeRef.current = fn;
  };

  const refs = React.useMemo(() => ({
    headerRef: React.createRef<View>(),
    nearbyRef: React.createRef<View>(),
    servicesRef: React.createRef<View>(),
    favoritesRef: React.createRef<View>(),
    gamificationRef: React.createRef<View>(),
    homeTabRef: React.createRef<View>(),
    feedsTabRef: React.createRef<View>(),
    trackerTabRef: React.createRef<View>(),
    servicesTabRef: React.createRef<View>(),
    trackerActionsRef: React.createRef<View>(),
    feedsContentRef: React.createRef<View>(),
    awardsTabRef: React.createRef<View>(),
  }), []);

  const registerRef = (key: keyof TutorialRefs, ref: React.RefObject<View | null>) => {};

  // Create a stable context value that reads onStepChange from the ref
  const contextValue = React.useMemo(() => ({
    refs,
    registerRef,
    showTutorial,
    setShowTutorial,
    showStreakOverlay,
    setShowStreakOverlay,
    get onStepChange() { return onStepChangeRef.current; },
    setOnStepChange,
  }), [refs, showTutorial, showStreakOverlay]);

  return (
    <TutorialContext.Provider value={contextValue}>
      {children}
    </TutorialContext.Provider>
  );
}

export function useTutorial() {
  const context = useContext(TutorialContext);
  if (context === undefined) {
    throw new Error('useTutorial must be used within a TutorialProvider');
  }
  return context;
}
