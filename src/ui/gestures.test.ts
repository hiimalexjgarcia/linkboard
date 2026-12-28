import { jest } from '@jest/globals';
import { listenForDoubleActivate, listenForOutsideTap } from './gestures';

const dispatchPointer = (
  target: EventTarget,
  type: 'pointerdown' | 'pointerup' | 'pointercancel',
  init: { clientX?: number; clientY?: number; pointerType?: string; button?: number } = {},
): void => {
  const event = new Event(type, { bubbles: true }) as Event & {
    clientX: number;
    clientY: number;
    pointerType: string;
    button: number;
  };
  event.clientX = init.clientX ?? 0;
  event.clientY = init.clientY ?? 0;
  event.pointerType = init.pointerType ?? 'touch';
  event.button = init.button ?? 0;
  target.dispatchEvent(event);
};

describe('listenForOutsideTap', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('triggers on a non-drag outside tap and ignores drags past tolerance', () => {
    const active = document.createElement('div');
    active.className = 'active';
    const outside = document.createElement('div');
    document.body.append(active, outside);

    const onOutsideTap = jest.fn();
    const cleanup = listenForOutsideTap({
      getActiveId: () => 'n1',
      isInside: (t) => t instanceof Element && !!t.closest('.active'),
      isInteractive: () => false,
      isHandledControl: () => false,
      onOutsideTap,
      moveTolerancePx: 10,
    });

    dispatchPointer(outside, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(outside, 'pointerup', { clientX: 30, clientY: 10 });
    expect(onOutsideTap).not.toHaveBeenCalled();

    dispatchPointer(outside, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(outside, 'pointerup', { clientX: 14, clientY: 12 });
    expect(onOutsideTap).toHaveBeenCalledTimes(1);

    cleanup();
    dispatchPointer(outside, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(outside, 'pointerup', { clientX: 10, clientY: 10 });
    expect(onOutsideTap).toHaveBeenCalledTimes(1);
  });

  it('ignores inside targets and handled controls on click', () => {
    const active = document.createElement('div');
    active.className = 'active';
    const handled = document.createElement('button');
    handled.className = 'handled';
    const other = document.createElement('input');
    document.body.append(active, handled, other);

    const onOutsideTap = jest.fn();
    const cleanup = listenForOutsideTap({
      getActiveId: () => 'n1',
      isInside: (t) => t instanceof Element && !!t.closest('.active'),
      isInteractive: (t) => t instanceof Element && !!t.closest('button, input'),
      isHandledControl: (t) => t instanceof Element && !!t.closest('.handled'),
      onOutsideTap,
    });

    active.click();
    handled.click();
    expect(onOutsideTap).not.toHaveBeenCalled();

    other.click();
    expect(onOutsideTap).toHaveBeenCalledTimes(1);

    cleanup();
  });
});

describe('listenForDoubleActivate', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    jest.restoreAllMocks();
  });

  it('triggers on dblclick and rapid taps within time and distance', () => {
    const container = document.createElement('div');
    const cardA = document.createElement('div');
    cardA.dataset.id = 'a';
    const cardB = document.createElement('div');
    cardB.dataset.id = 'b';
    container.append(cardA, cardB);
    document.body.append(container);

    const onActivate = jest.fn();
    const cleanup = listenForDoubleActivate(container, {
      resolveTargetId: (t) => t instanceof Element ? t.closest<HTMLElement>('[data-id]')?.dataset.id ?? null : null,
      onActivate,
      doubleTapMs: 350,
      doubleTapDistancePx: 30,
      moveTolerancePx: 15,
    });

    cardA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(onActivate).toHaveBeenCalledWith('a');

    dispatchPointer(cardB, 'pointerdown', { clientX: 20, clientY: 20 });
    dispatchPointer(cardB, 'pointerup', { clientX: 20, clientY: 20 });
    dispatchPointer(cardB, 'pointerdown', { clientX: 25, clientY: 25 });
    dispatchPointer(cardB, 'pointerup', { clientX: 25, clientY: 25 });
    expect(onActivate).toHaveBeenCalledWith('b');

    cleanup();
    cardA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('ignores non-primary mouse buttons, drags, slow taps, and different targets', () => {
    const container = document.createElement('div');
    const cardA = document.createElement('div');
    cardA.dataset.id = 'a';
    const cardB = document.createElement('div');
    cardB.dataset.id = 'b';
    container.append(cardA, cardB);
    document.body.append(container);

    const onActivate = jest.fn();
    const cleanup = listenForDoubleActivate(container, {
      resolveTargetId: (t) => t instanceof Element ? t.closest<HTMLElement>('[data-id]')?.dataset.id ?? null : null,
      onActivate,
      doubleTapMs: 350,
      doubleTapDistancePx: 30,
      moveTolerancePx: 15,
    });

    let now = 1000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);

    // Right-click should be ignored.
    dispatchPointer(cardA, 'pointerdown', { pointerType: 'mouse', button: 2 });
    dispatchPointer(cardA, 'pointerup', { pointerType: 'mouse', button: 2 });
    dispatchPointer(cardA, 'pointerdown', { pointerType: 'mouse', button: 2 });
    dispatchPointer(cardA, 'pointerup', { pointerType: 'mouse', button: 2 });
    expect(onActivate).not.toHaveBeenCalled();

    // Drag past moveTolerancePx should be ignored.
    now += 1000;
    dispatchPointer(cardA, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(cardA, 'pointerup', { clientX: 40, clientY: 10 });
    dispatchPointer(cardA, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(cardA, 'pointerup', { clientX: 10, clientY: 10 });
    expect(onActivate).not.toHaveBeenCalled();

    // Tap B then A should not activate.
    now += 1000;
    dispatchPointer(cardB, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(cardB, 'pointerup', { clientX: 10, clientY: 10 });
    dispatchPointer(cardA, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(cardA, 'pointerup', { clientX: 10, clientY: 10 });
    expect(onActivate).not.toHaveBeenCalled();

    // Slow second tap should not activate.
    now += 1000;
    dispatchPointer(cardA, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(cardA, 'pointerup', { clientX: 10, clientY: 10 });
    now += 500;
    dispatchPointer(cardA, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(cardA, 'pointerup', { clientX: 10, clientY: 10 });
    expect(onActivate).not.toHaveBeenCalled();

    cleanup();
  });

  it('returns a no-op cleanup when container is null', () => {
    const cleanup = listenForDoubleActivate(null, {
      resolveTargetId: () => null,
      onActivate: jest.fn(),
    });
    expect(() => cleanup()).not.toThrow();
  });
});
