"use client";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type SensorDescriptor,
  type SensorOptions,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMemo, useRef, type HTMLAttributes } from "react";
import { motion } from "@/lib/motion";

const verticalOnly: Modifier[] = [({ transform }) => ({ ...transform, x: 0 })];
const instructions =
  "To reorder, press Space or Enter, move with the arrow keys, then press Space or Enter again to drop it, or Escape to cancel.";

// Options of their own, not new ones each time: every item would be drawn again.
const moved4 = { activationConstraint: { distance: 4 } };
const held = { activationConstraint: { delay: 250, tolerance: 8 } };
const arrows = { coordinateGetter: sortableKeyboardCoordinates };

/** Not a drag: a checkbox pressed slowly, a link held to open its menu. */
const isOwn = (target: EventTarget | null) => target instanceof Element && !!target.closest("[data-no-drag], a");
class RowMouse extends MouseSensor {
  static activators = MouseSensor.activators.map(({ eventName, handler }) => ({
    eventName,
    handler: ((event, options) => !isOwn(event.nativeEvent.target) && handler(event, options)) satisfies typeof handler,
  }));
}
class RowTouch extends TouchSensor {
  static activators = TouchSensor.activators.map(({ eventName, handler }) => ({
    eventName,
    handler: ((event, options) => !isOwn(event.nativeEvent.target) && handler(event, options)) satisfies typeof handler,
  }));
}

/** By a handle: a mouse or a finger, once it has moved 4px (a tap stays a tap), or the keyboard. */
export function useHandleSensors() {
  return useSensors(useSensor(PointerSensor, moved4), useSensor(KeyboardSensor, arrows));
}
/**
 * By a row: a finger that has held it for 250ms (before that it scrolls the page, or
 * swipes the row), a mouse or the keyboard.
 */
export function useRowSensors() {
  return useSensors(useSensor(RowMouse, moved4), useSensor(RowTouch, held), useSensor(KeyboardSensor, arrows));
}

// A vertical list whose items are dragged to their place: useHandleSensors or
// useRowSensors say by what. onMove gets the item that now follows the moved one, or
// null at the end. `items` is the same array while they are the same: a new one draws
// every item again.
export function SortableList({
  id,
  sensors,
  items,
  onMove,
  container,
  children,
}: {
  id: string;
  sensors: SensorDescriptor<SensorOptions>[];
  items: readonly { id: string; label: string }[];
  onMove: (id: string, beforeId: string | null) => void;
  /** Where the screen reader announcements go; inside a modal dialog, it has to be in it. */
  container?: Element | null;
  children: React.ReactNode;
}) {
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  // Whether the item has left its place yet: dnd-kit reports it over its own
  // place as soon as it is picked up, which needs no announcement.
  const moved = useRef(false);
  const label = (itemId: UniqueIdentifier) => items.find((item) => item.id === itemId)?.label ?? "Item";
  const position = (itemId: UniqueIdentifier) => `position ${ids.indexOf(String(itemId)) + 1} of ${ids.length}`;
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      moved.current = false;
      return `Picked up ${label(active.id)}, ${position(active.id)}.`;
    },
    onDragOver: ({ active, over }) => {
      if (!over || (over.id === active.id && !moved.current)) return undefined;
      moved.current = true;
      return `${label(active.id)} moved to ${position(over.id)}.`;
    },
    onDragEnd: ({ active, over }) =>
      over ? `${label(active.id)} dropped at ${position(over.id)}.` : `${label(active.id)} dropped.`,
    onDragCancel: ({ active }) => `Moving ${label(active.id)} was cancelled.`,
  };
  function end({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const order = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    onMove(String(active.id), order[order.indexOf(String(active.id)) + 1] ?? null);
  }
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={verticalOnly}
      onDragEnd={end}
      accessibility={{
        announcements,
        container: container ?? undefined,
        screenReaderInstructions: { draggable: instructions },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

const move = { duration: motion.move, easing: motion.easeInOut };

/**
 * For an item of a SortableList: its ref and style, the props of its drag handle, and
 * (with useRowSensors) what drags it by the whole of it: `touch` a finger, `mouse` a mouse. The others make room for it easing in and out (a move); the one held
 * follows the pointer with no transition, so it never lags behind it.
 */
export function useSortableItem(id: string) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    transition: move,
  });
  const { onTouchStart, ...ofHandle } = (listeners ?? {}) as HTMLAttributes<HTMLElement>;
  const handle = useMemo(
    () => ({ ref: setActivatorNodeRef, ...attributes, ...ofHandle, "data-drag-handle": "" }),
    // `ofHandle` is made of the listeners.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setActivatorNodeRef, attributes, listeners],
  );
  return {
    ref: setNodeRef,
    isDragging,
    style: { transform: CSS.Translate.toString(transform), transition: isDragging ? undefined : transition },
    handle,
    touch: { onTouchStart },
    mouse: { onMouseDown: ofHandle.onMouseDown },
  };
}
export type DragHandle = ReturnType<typeof useSortableItem>["handle"];
