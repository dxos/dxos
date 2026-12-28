//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import React, {
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { log } from '@dxos/log';
import * as Status from '@dxos/react-ui/Status';
import { type Task } from '@dxos/types';

import { ClientDesk, type DeskError } from '../desk/index.ts';

export type DeskContextValue = {
  readonly desk: ClientDesk;
  /** Emails still to come. */
  readonly remaining: number;
  /** Whether the generators send on their own. */
  readonly playing: boolean;
  /** Whether the Authority's notice is out. */
  readonly published: boolean;
  /** The last thing that went wrong, for the toolbar to show. */
  readonly error?: string;
  readonly sendNext: () => void;
  readonly setPlaying: (playing: boolean) => void;
  readonly publish: () => void;
  readonly reset: () => void;
  readonly answer: (task: Task.Task, text: string) => void;
};

const DeskContext = createContext<DeskContextValue | undefined>(undefined);

export const useDesk = (): DeskContextValue => {
  const value = useContext(DeskContext);
  if (!value) {
    throw new Error('useDesk must be used inside DeskProvider');
  }
  return value;
};

export type DeskProviderProps = PropsWithChildren<{
  /** Milliseconds each agent waits before a step. */
  pace?: number;
  /** Milliseconds between emails while the generators run. */
  interval?: number;
  /** Emails sent as soon as the desk opens, for a story about what follows from them. */
  initial?: number;
}>;

/** Opens a desk and hands it to the views. A reset closes the desk with everything in it and opens a new one. */
export const DeskProvider = ({ pace = 400, interval = 2_500, initial = 0, children }: DeskProviderProps) => {
  const [run, setRun] = useState(0);
  const [desk, setDesk] = useState<ClientDesk>();
  const [remaining, setRemaining] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string>();

  /** Ends what the current desk is still doing when it is reset, so nothing of it reaches the next one. */
  const actionsRef = useRef(new AbortController());

  const perform = useCallback((effect: Effect.Effect<unknown, DeskError>, done?: () => void) => {
    setError(undefined);
    Effect.runFork(
      effect.pipe(
        Effect.tap(() => Effect.sync(() => done?.())),
        Effect.catch((cause) => Effect.sync(() => setError(cause.message))),
      ),
      { signal: actionsRef.current.signal },
    );
  }, []);

  useEffect(() => {
    const next = new ClientDesk({ pace });
    const actions = new AbortController();
    actionsRef.current = actions;
    const fiber = Effect.runFork(
      next.open().pipe(
        Effect.andThen(Effect.forEach(Array.from({ length: initial }), () => next.sendNext())),
        Effect.tap(() =>
          Effect.sync(() => {
            setRemaining(next.remaining);
            setDesk(next);
          }),
        ),
        Effect.catchCause((cause) =>
          Effect.sync(() => {
            log.warn('desk did not open', { cause });
            setError('The desk did not open. See the console.');
          }),
        ),
      ),
    );
    return () => {
      actions.abort();
      setDesk(undefined);
      setPlaying(false);
      setPublished(false);
      setError(undefined);
      // Interrupted first: closing a client that is still opening leaves its half behind.
      Effect.runFork(Fiber.interrupt(fiber).pipe(Effect.andThen(next.close())));
    };
  }, [run, pace, initial]);

  const sendNext = useCallback(() => {
    if (desk) {
      perform(desk.sendNext(), () => setRemaining(desk.remaining));
    }
  }, [desk, perform]);

  useEffect(() => {
    if (!playing) {
      return;
    }
    if (remaining === 0) {
      setPlaying(false);
      return;
    }
    const timer = setInterval(sendNext, interval);
    return () => clearInterval(timer);
  }, [playing, remaining === 0, sendNext, interval]);

  const value = useMemo<DeskContextValue | undefined>(
    () =>
      desk && {
        desk,
        remaining,
        playing,
        published,
        error,
        sendNext,
        setPlaying,
        publish: () => perform(desk.publish(), () => setPublished(true)),
        reset: () => setRun((run) => run + 1),
        answer: (task, text) => perform(desk.answer(task, text)),
      },
    [desk, remaining, playing, published, error, sendNext, perform],
  );

  return value ? (
    <DeskContext.Provider value={value}>{children}</DeskContext.Provider>
  ) : (
    <Status.Empty icon='ph--buildings--regular' data-testid='desk.opening' classNames='grow'>
      {error ?? 'Opening the desk: nine spaces, five identities.'}
    </Status.Empty>
  );
};
