import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';

interface CanvasSize {
  width: number;
  height: number;
}

interface RouteGameCanvasProps {
  animate: boolean;
  onMove: (direction: number) => void;
  onTap: (point: { x: number; y: number }, size: CanvasSize) => void;
  renderFrame: (size: CanvasSize) => React.ReactNode;
}

export default function RouteGameCanvas({ animate, onMove, onTap, renderFrame }: RouteGameCanvasProps) {
  const [size, setSize] = useState<CanvasSize>({ width: 0, height: 0 });
  const [, setFrame] = useState(0);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) > 12,
        onPanResponderRelease: (event, gesture) => {
          const { dx, dy } = gesture;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
            onTapRef.current(
              { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY },
              sizeRef.current
            );
            return;
          }
          if (Math.abs(dx) > Math.abs(dy)) {
            onMoveRef.current(dx > 0 ? 1 : 3);
          } else {
            onMoveRef.current(dy > 0 ? 2 : 0);
          }
        },
      }),
    []
  );

  useEffect(() => {
    if (!animate) return;
    let frameId = 0;
    let lastPaint = 0;
    const paint = (time: number) => {
      if (time - lastPaint >= 1000 / 45) {
        lastPaint = time;
        setFrame((frame) => frame + 1);
      }
      frameId = requestAnimationFrame(paint);
    };
    frameId = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frameId);
  }, [animate]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setSize((current) =>
      current.width === width && current.height === height
        ? current
        : { width, height }
    );
  };

  return (
    <View style={styles.canvas} onLayout={handleLayout} {...panResponder.panHandlers}>
      {size.width > 0 && size.height > 0 ? renderFrame(size) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
