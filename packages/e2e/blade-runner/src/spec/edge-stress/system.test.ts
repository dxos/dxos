//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type JoinTarget, joinWithDeadline } from './system.ts';

const target = (joinSpace: JoinTarget['replicants'][number]['brain']['joinSpace']): JoinTarget => ({
  spec: { quiescenceTimeoutMs: 200 },
  invitationCodes: ['code-0'],
  replicants: [{ brain: { joinSpace } }],
});

describe('joinWithDeadline', () => {
  test('a join that never completes fails within the quiescence window', async () => {
    const began = Date.now();
    await expect(
      joinWithDeadline(
        target(() => new Promise(() => {})),
        0,
        0,
      ),
    ).rejects.toThrow(/replicant call did not return within 200ms: joinSpace\(client 0, space 0\)/);
    expect(Date.now() - began).toBeLessThan(2_000);
  });

  test('a join that completes passes the space invitation through', async () => {
    const codes: string[] = [];
    await joinWithDeadline(
      target(async ({ invitationCode }) => {
        codes.push(invitationCode);
      }),
      0,
      0,
    );
    expect(codes).toEqual(['code-0']);
  });
});
