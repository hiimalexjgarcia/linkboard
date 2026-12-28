/**
 * Reusable pointer/mouse gesture listeners for outside-tap dismissal/commit
 * and double-click / double-tap activation across desktop and mobile.
 */

const DEFAULT_OUTSIDE_MOVE_TOLERANCE_PX = 10;
const DEFAULT_DOUBLE_TAP_MS = 350;
const DEFAULT_DOUBLE_TAP_DISTANCE_PX = 30;
const DEFAULT_TAP_MOVE_TOLERANCE_PX = 15;

export interface OutsideTapOptions {
  getActiveId: () => string | null;
  isInside: (target: EventTarget | null) => boolean;
  isInteractive: (target: EventTarget | null) => boolean;
  isHandledControl: (target: EventTarget | null) => boolean;
  onOutsideTap: () => void;
  moveTolerancePx?: number;
}

export interface DoubleActivateOptions {
  resolveTargetId: (target: EventTarget | null) => string | null;
  onActivate: (id: string) => void;
  doubleTapMs?: number;
  doubleTapDistancePx?: number;
  moveTolerancePx?: number;
}

/**
 * Listens on `document` for taps or clicks outside an active target. Uses
 * pointerdown/pointerup for touch/mouse precision (ignoring drags) and a
 * capture-phase click listener for keyboard/synthetic clicks and controls.
 */
export const listenForOutsideTap = (options: OutsideTapOptions): (() => void) => {
  const {
    getActiveId,
    isInside,
    isInteractive,
    isHandledControl,
    onOutsideTap,
    moveTolerancePx = DEFAULT_OUTSIDE_MOVE_TOLERANCE_PX,
  } = options;

  let outsidePointerDown: { x: number; y: number; activeId: string } | null = null;

  const onPointerDown = (event: PointerEvent): void => {
    const activeId = getActiveId();
    if (!activeId || isInside(event.target) || isInteractive(event.target)) {
      outsidePointerDown = null;

      return;
    }

    outsidePointerDown = {
      x: event.clientX,
      y: event.clientY,
      activeId,
    };
  };

  const onPointerUp = (event: PointerEvent): void => {
    const down = outsidePointerDown;
    outsidePointerDown = null;
    if (!down || getActiveId() !== down.activeId) {
      return;
    }

    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) < moveTolerancePx) {
      onOutsideTap();
    }
  };

  const onPointerCancel = (): void => {
    outsidePointerDown = null;
  };

  const onDocumentClick = (event: MouseEvent): void => {
    if (!getActiveId() || isInside(event.target) || isHandledControl(event.target)) {
      return;
    }

    onOutsideTap();
  };

  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerCancel);
  document.addEventListener('click', onDocumentClick, true);

  return (): void => {
    outsidePointerDown = null;
    document.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerCancel);
    document.removeEventListener('click', onDocumentClick, true);
  };
};

/**
 * Listens on `container` for double-clicks (`dblclick`) or two rapid pointer
 * taps on the same resolved target ID.
 */
export const listenForDoubleActivate = (
  container: HTMLElement | null,
  options: DoubleActivateOptions,
): (() => void) => {
  if (!container) {
    return (): void => {};
  }

  const {
    resolveTargetId,
    onActivate,
    doubleTapMs = DEFAULT_DOUBLE_TAP_MS,
    doubleTapDistancePx = DEFAULT_DOUBLE_TAP_DISTANCE_PX,
    moveTolerancePx = DEFAULT_TAP_MOVE_TOLERANCE_PX,
  } = options;

  let tapDown: { id: string; x: number; y: number } | null = null;
  let lastTap: { id: string; time: number; x: number; y: number } | null = null;

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      tapDown = null;

      return;
    }

    const id = resolveTargetId(event.target);
    tapDown = id ? { id, x: event.clientX, y: event.clientY } : null;
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!tapDown) {
      return;
    }
    const down = tapDown;
    tapDown = null;

    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > moveTolerancePx) {
      return;
    }

    const now = Date.now();
    const isDoubleTap =
      lastTap !== null &&
      lastTap.id === down.id &&
      now - lastTap.time <= doubleTapMs &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) <= doubleTapDistancePx;

    if (isDoubleTap) {
      lastTap = null;
      onActivate(down.id);

      return;
    }

    lastTap = { id: down.id, time: now, x: event.clientX, y: event.clientY };
  };

  const onPointerCancel = (): void => {
    tapDown = null;
  };

  const onDblClick = (event: MouseEvent): void => {
    const id = resolveTargetId(event.target);
    if (!id) {
      return;
    }
    lastTap = null;
    onActivate(id);
  };

  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('pointerup', onPointerUp);
  container.addEventListener('pointercancel', onPointerCancel);
  container.addEventListener('dblclick', onDblClick);

  return (): void => {
    tapDown = null;
    lastTap = null;
    container.removeEventListener('pointerdown', onPointerDown);
    container.removeEventListener('pointerup', onPointerUp);
    container.removeEventListener('pointercancel', onPointerCancel);
    container.removeEventListener('dblclick', onDblClick);
  };
};
