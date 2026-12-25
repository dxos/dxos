//
// Copyright 2026 DXOS.org
//

import { type SpaceDigest } from '../../replicants/client-replicant.ts';
import { canonical } from '../edge-stress/index.ts';

const POLL_INTERVAL_MS = 250;

/** The calls one joiner's measurement makes, injected so the deadline logic is testable without a fleet. */
export type JoinerSteps = {
  join: () => Promise<{ admittedMs: number; spaceReadyMs: number }>;
  digest: () => Promise<SpaceDigest>;
};

export type JoinerOutcome =
  | { ok: true; admittedMs: number; spaceReadyMs: number; catchUpMs: number }
  | { ok: false; admittedMs: number; spaceReadyMs: number | undefined; error: string };

/** A phase of one joiner did not finish before the joiner's budget ran out. */
export class JoinDeadlineError extends Error {
  constructor(phase: string, budgetMs: number) {
    super(`${phase} did not finish within the ${budgetMs}ms join budget`);
    this.name = 'JoinDeadlineError';
  }
}

/** Reject once `deadline` passes; the pending call itself is abandoned, since an RPC cannot be cancelled. */
const beforeDeadline = async <T>(work: Promise<T>, deadline: number, phase: string, budgetMs: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new JoinDeadlineError(phase, budgetMs)), Math.max(0, deadline - Date.now()));
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Admit one joiner and wait until it holds `expected`, all within `budgetMs`.
 *
 * One budget for both phases: a joiner whose space never becomes ready hangs inside `join`, and
 * with only the catch-up bounded that one peer held the run until the CI job was cancelled, which
 * also lost every earlier joiner's numbers along with the summary.
 *
 * Deliberately digest-based rather than `getSyncState`: sync state is unreliable between EDGE and
 * the client (inkandswitch/subduction#286), and a latency number derived from a signal that lies is
 * worse than no number at all.
 */
export const measureJoiner = async (steps: JoinerSteps, expected: string, budgetMs: number): Promise<JoinerOutcome> => {
  const deadline = Date.now() + budgetMs;
  const joined = await beforeDeadline(steps.join(), deadline, 'joinSpace', budgetMs);
  const began = Date.now();
  for (;;) {
    const last = canonical(await beforeDeadline(steps.digest(), deadline, 'digest', budgetMs));
    if (last === expected) {
      return { ok: true, ...joined, catchUpMs: Date.now() - began };
    }
    if (Date.now() >= deadline) {
      return { ok: false, ...joined, error: `digest still differed after ${budgetMs}ms` };
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_INTERVAL_MS, Math.max(0, deadline - Date.now()))));
  }
};
