import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Platform, StyleSheet, View } from "react-native";

export interface DraggableRowRenderInfo<T> {
  item: T;
  index: number;
  isDragging: boolean;
  canDrag: boolean;
  dragHandleProps: Record<string, any>;
}

interface DraggableChapterListProps<T> {
  items: T[];
  keyExtractor: (item: T) => string;
  renderItem: (info: DraggableRowRenderInfo<T>) => React.ReactNode;
  onReorder: (fromIndex: number, toIndex: number) => void;
  isItemDraggable?: (item: T, index: number) => boolean;
  onDragStateChange?: (isDragging: boolean) => void;
  gap?: number;
}

interface RowWrapperProps {
  itemKey: string;
  index: number;
  canDrag: boolean;
  isDragging: boolean;
  shiftY: number;
  dragY: Animated.Value;
  onMeasure: (key: string, height: number) => void;
  onDragStart: (index: number) => void;
  onDragMove: (dy: number) => void;
  onDragEnd: () => void;
  renderRow: (dragHandleProps: Record<string, any>) => React.ReactNode;
}

const DraggableRowWrapper: React.FC<RowWrapperProps> = ({
  itemKey,
  index,
  canDrag,
  isDragging,
  shiftY,
  dragY,
  onMeasure,
  onDragStart,
  onDragMove,
  onDragEnd,
  renderRow,
}) => {
  const latestRef = useRef({ index, canDrag, onDragStart, onDragMove, onDragEnd });
  latestRef.current = { index, canDrag, onDragStart, onDragMove, onDragEnd };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latestRef.current.canDrag,
      onStartShouldSetPanResponderCapture: () => latestRef.current.canDrag,
      onMoveShouldSetPanResponder: () => latestRef.current.canDrag,
      onMoveShouldSetPanResponderCapture: () => latestRef.current.canDrag,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        if (!latestRef.current.canDrag) return;
        latestRef.current.onDragStart(latestRef.current.index);
      },
      onPanResponderMove: (_evt, gestureState) => {
        latestRef.current.onDragMove(gestureState.dy);
      },
      onPanResponderRelease: () => {
        latestRef.current.onDragEnd();
      },
      onPanResponderTerminate: () => {
        latestRef.current.onDragEnd();
      },
    })
  ).current;

  const dragHandleProps = canDrag
    ? {
        ...panResponder.panHandlers,
        style:
          Platform.OS === "web"
            ? ({ cursor: isDragging ? "grabbing" : "grab", userSelect: "none" } as any)
            : undefined,
      }
    : {};

  return (
    <Animated.View
      onLayout={(e) => onMeasure(itemKey, e.nativeEvent.layout.height)}
      style={[
        styles.rowContainer,
        isDragging
          ? {
              zIndex: 100,
              elevation: 8,
              transform: [{ translateY: dragY }, { scale: 1.02 }],
            }
          : shiftY !== 0
            ? { transform: [{ translateY: shiftY }] }
            : undefined,
      ]}
    >
      {renderRow(dragHandleProps)}
    </Animated.View>
  );
};

export function DraggableChapterList<T>({
  items,
  keyExtractor,
  renderItem,
  onReorder,
  isItemDraggable,
  onDragStateChange,
  gap = 8,
}: DraggableChapterListProps<T>) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const dragY = useRef(new Animated.Value(0)).current;
  const rowHeightsRef = useRef<Record<string, number>>({});
  const dragIndexRef = useRef<number | null>(null);
  const hoverIndexRef = useRef<number | null>(null);
  const boundsRef = useRef<{ min: number; max: number }>({ min: 0, max: 0 });

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const keyExtractorRef = useRef(keyExtractor);
  keyExtractorRef.current = keyExtractor;
  const isItemDraggableRef = useRef(isItemDraggable);
  isItemDraggableRef.current = isItemDraggable;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const onDragStateChangeRef = useRef(onDragStateChange);
  onDragStateChangeRef.current = onDragStateChange;

  const checkDraggable = useCallback((item: T, idx: number) => {
    return isItemDraggableRef.current ? isItemDraggableRef.current(item, idx) : true;
  }, []);

  const getRowHeight = useCallback((idx: number) => {
    const list = itemsRef.current;
    const item = list[idx];
    if (!item) return 56;
    const key = keyExtractorRef.current(item);
    return rowHeightsRef.current[key] ?? 56;
  }, []);

  const handleMeasure = useCallback((key: string, height: number) => {
    if (height > 0) {
      rowHeightsRef.current[key] = height;
    }
  }, []);

  // Reset drag state if items length changes externally
  useEffect(() => {
    if (dragIndexRef.current !== null && dragIndexRef.current >= items.length) {
      dragIndexRef.current = null;
      hoverIndexRef.current = null;
      dragY.setValue(0);
      setDragIndex(null);
      setHoverIndex(null);
      onDragStateChangeRef.current?.(false);
    }
  }, [items.length, dragY]);

  const handleDragStart = useCallback(
    (index: number) => {
      const list = itemsRef.current;
      let min = index;
      while (min > 0 && checkDraggable(list[min - 1], min - 1)) {
        min -= 1;
      }
      let max = index;
      while (max < list.length - 1 && checkDraggable(list[max + 1], max + 1)) {
        max += 1;
      }
      boundsRef.current = { min, max };
      dragIndexRef.current = index;
      hoverIndexRef.current = index;
      dragY.setValue(0);
      setDragIndex(index);
      setHoverIndex(index);
      onDragStateChangeRef.current?.(true);
    },
    [checkDraggable, dragY]
  );

  const handleDragMove = useCallback(
    (dy: number) => {
      const from = dragIndexRef.current;
      if (from === null) return;
      dragY.setValue(dy);

      const { min, max } = boundsRef.current;
      let target = from;

      if (dy > 0) {
        let acc = 0;
        while (target < max) {
          const nextStep = getRowHeight(target + 1) + gap;
          if (dy > acc + nextStep / 2) {
            acc += nextStep;
            target += 1;
          } else {
            break;
          }
        }
      } else if (dy < 0) {
        let acc = 0;
        const absDy = -dy;
        while (target > min) {
          const prevStep = getRowHeight(target - 1) + gap;
          if (absDy > acc + prevStep / 2) {
            acc += prevStep;
            target -= 1;
          } else {
            break;
          }
        }
      }

      if (target !== hoverIndexRef.current) {
        hoverIndexRef.current = target;
        setHoverIndex(target);
      }
    },
    [dragY, gap, getRowHeight]
  );

  const handleDragEnd = useCallback(() => {
    const from = dragIndexRef.current;
    const to = hoverIndexRef.current;

    dragIndexRef.current = null;
    hoverIndexRef.current = null;
    dragY.setValue(0);
    setDragIndex(null);
    setHoverIndex(null);
    onDragStateChangeRef.current?.(false);

    if (from !== null && to !== null && from !== to) {
      onReorderRef.current(from, to);
    }
  }, [dragY]);

  const draggedRowStep = dragIndex !== null ? getRowHeight(dragIndex) + gap : 0;

  return (
    <View style={[styles.listContainer, { gap }]}>
      {items.map((item, idx) => {
        const key = keyExtractor(item);
        const selfDraggable = checkDraggable(item, idx);
        const hasDraggableNeighbor =
          (idx > 0 && checkDraggable(items[idx - 1], idx - 1)) ||
          (idx < items.length - 1 && checkDraggable(items[idx + 1], idx + 1));
        const canDrag = selfDraggable && hasDraggableNeighbor;
        const isDragging = dragIndex === idx;

        let shiftY = 0;
        if (dragIndex !== null && hoverIndex !== null && !isDragging) {
          if (dragIndex < hoverIndex && idx > dragIndex && idx <= hoverIndex) {
            shiftY = -draggedRowStep;
          } else if (dragIndex > hoverIndex && idx >= hoverIndex && idx < dragIndex) {
            shiftY = draggedRowStep;
          }
        }

        return (
          <DraggableRowWrapper
            key={key}
            itemKey={key}
            index={idx}
            canDrag={canDrag}
            isDragging={isDragging}
            shiftY={shiftY}
            dragY={dragY}
            onMeasure={handleMeasure}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragEnd={handleDragEnd}
            renderRow={(dragHandleProps) =>
              renderItem({
                item,
                index: idx,
                isDragging,
                canDrag,
                dragHandleProps,
              })
            }
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  listContainer: {
    position: "relative",
  },
  rowContainer: {
    position: "relative",
  },
});
