//
// Copyright 2025 DXOS.org
//

import React, { forwardRef, useEffect, useRef } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import { getSize, mx } from '@dxos/ui-theme';

import { type ActivityState, type SpinnerProps } from './Spinner.tsx';

const stateClassNames: Record<ActivityState, string> = {
  ready: 'bg-primary-500 rounded-[10%]',
  thinking: 'bg-emerald-500 rounded-[10%]',
  alert: 'bg-primary-500 rounded-full',
  error: 'bg-rose-700 border-2 border-rose-bg rounded-[10%]',
};

/** Four whole turns that speed up and slow down once, so the end of a cycle meets its start. */
const spinRotation = (): number[] => {
  const steps = 36;
  const angle = 40;
  const angles = [0];
  for (let step = 0; step < steps; step++) {
    angles.push(angles[step] + angle * (1 - Math.cos((step * Math.PI * 2) / steps)));
  }
  return angles;
};

/** The resting size, which leaves room to swell into. */
const REST_SCALE = 0.9;

type Motion = { keyframes: PropertyIndexedKeyframes[]; iterations: number };

/**
 * How each state moves; a state that can last while nothing happens ends at rest, because a running animation makes
 * the browser produce every frame.
 */
const stateMotion: Partial<Record<ActivityState, Motion>> = {
  // A spin that swells and shrinks.
  thinking: {
    keyframes: [
      { scale: [0.9, 1, 0.5, 1, 0.9].map(String) },
      { rotate: spinRotation().map((angle) => `${angle}deg`) },
      { borderRadius: ['10%', '20%', '10%'] },
    ],
    iterations: Infinity,
  },
  // A rapid flash as a circle.
  alert: {
    keyframes: [{ scale: [0.9, 0.6, 0.2, 0.6, 0.2, 0.6, 0.2, 0.6, 0.2, 0.6, 0.9].map(String) }],
    iterations: Infinity,
  },
  // One jolt.
  error: {
    keyframes: [{ scale: [0.9, 0.7, ...Array.from({ length: 11 }, () => 0.9)].map(String) }],
    iterations: 1,
  },
};

/** A morphing square: still when ready, a swelling spin, a rapid flash as a circle, a single jolt. */
export const ShapeSpinner = forwardRef<HTMLDivElement, SpinnerProps>(
  ({ classNames, state = 'ready', duration = 3_000, size = 5, onClick }: SpinnerProps, forwardedRef) => {
    const elementRef = useRef<HTMLDivElement>(null);
    const ref = Hooks.useComposedRefs(elementRef, forwardedRef);

    useEffect(() => {
      const motion = stateMotion[state];
      const animations = motion?.keyframes.map((keyframes) =>
        elementRef.current?.animate(keyframes, { duration, iterations: motion.iterations }),
      );
      return () => animations?.forEach((animation) => animation?.cancel());
    }, [state, duration]);

    return (
      <div
        ref={ref}
        className={mx('flex shrink-0 cursor-pointer', getSize(size), stateClassNames[state], classNames)}
        style={{ scale: REST_SCALE }}
        onClick={onClick}
      />
    );
  },
);
