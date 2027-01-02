import React, { useEffect, useMemo, useRef } from "react";
import { BackHandler, PanResponder, Platform, type StyleProp, View, type ViewStyle } from "react-native";

type BackHandlerCallback = () => boolean;

interface HandlerEntry {
  id: number;
  getHandler: () => BackHandlerCallback;
}

const handlerStack: HandlerEntry[] = [];
let nextHandlerId = 1;
let androidSubscription: { remove: () => void } | null = null;

/**
 * Dispatches a back action through the LIFO handler stack.
 * Returns true if any registered handler consumed the event.
 */
export function dispatchBackNavigation(): boolean {
  for (let i = handlerStack.length - 1; i >= 0; i -= 1) {
    try {
      if (handlerStack[i].getHandler()()) {
        return true;
      }
    } catch {
      // Ignore faulty handlers and continue unwinding
    }
  }
  return false;
}

function ensureAndroidListener() {
  if (Platform.OS !== "android" || androidSubscription) return;
  androidSubscription = BackHandler.addEventListener("hardwareBackPress", dispatchBackNavigation);
}

function cleanupAndroidListenerIfEmpty() {
  if (handlerStack.length === 0 && androidSubscription) {
    androidSubscription.remove();
    androidSubscription = null;
  }
}

/**
 * Registers a back handler on a deterministic LIFO stack.
 * Works for Android hardware back button, Android system back gesture,
 * and iOS EdgeSwipeBackView.
 */
export function useBackHandler(handler: BackHandlerCallback, enabled = true): void {
  const handlerRef = useRef<BackHandlerCallback>(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;

    const id = nextHandlerId++;
    handlerStack.push({
      id,
      getHandler: () => handlerRef.current,
    });
    ensureAndroidListener();

    return () => {
      const idx = handlerStack.findIndex((entry) => entry.id === id);
      if (idx !== -1) {
        handlerStack.splice(idx, 1);
      }
      cleanupAndroidListenerIfEmpty();
    };
  }, [enabled]);
}

interface EdgeSwipeBackViewProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
  edgeWidth?: number;
  onSwipeBack?: () => boolean | void;
}

/**
 * Lightweight left-edge swipe-back gesture container for iOS.
 * On Android, the OS system back gesture natively triggers BackHandler / Modal.onRequestClose,
 * so this component renders a plain View without intercepting touches.
 */
export const EdgeSwipeBackView: React.FC<EdgeSwipeBackViewProps> = ({
  children,
  style,
  enabled = true,
  edgeWidth = 28,
  onSwipeBack,
}) => {
  const onSwipeBackRef = useRef(onSwipeBack);
  onSwipeBackRef.current = onSwipeBack;

  const panResponder = useMemo(() => {
    if (Platform.OS !== "ios" || !enabled) {
      return null;
    }

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gestureState) => {
        const startedAtLeftEdge = gestureState.x0 <= edgeWidth;
        const horizontalEnough =
          gestureState.dx > 16 && Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.8;
        return startedAtLeftEdge && horizontalEnough;
      },
      onPanResponderRelease: (_evt, gestureState) => {
        const triggered = gestureState.dx > 64 || (gestureState.dx > 36 && gestureState.vx > 0.45);
        if (!triggered) return;

        if (onSwipeBackRef.current) {
          onSwipeBackRef.current();
        } else {
          dispatchBackNavigation();
        }
      },
    });
  }, [enabled, edgeWidth]);

  if (!panResponder) {
    return <View style={style}>{children}</View>;
  }

  return (
    <View style={style} {...panResponder.panHandlers}>
      {children}
    </View>
  );
};
