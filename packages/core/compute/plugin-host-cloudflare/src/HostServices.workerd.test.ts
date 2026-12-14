//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type PluginProtocol } from '@dxos/protocols';

import * as HostServices from './HostServices.ts';

/** EDGE's services as a bundle sees them, answering each call from `answer` and recording it. */
const makeServices = (
  keys: readonly string[],
  answer: (service: string, method: string, args: readonly unknown[]) => PluginProtocol.ServiceResult,
) => {
  const calls: { service: string; method: string; args: readonly unknown[] }[] = [];
  const services: PluginProtocol.HostServices = {
    descriptors: keys.map((key) => ({ key })),
    host: {
      call: async (service, method, args) => {
        calls.push({ service, method, args });
        return answer(service, method, args);
      },
    },
  };
  return { services, calls };
};

describe('HostServices.agentHost', () => {
  test('is absent where EDGE serves no agent', ({ expect }) => {
    expect(HostServices.agentHost(undefined)).toBeUndefined();
    expect(HostServices.agentHost(makeServices(['other'], () => ({ ok: true, value: null })).services)).toBeUndefined();
  });

  test('sends each verb as one call and answers its result', async ({ expect }) => {
    const { services, calls } = makeServices([HostServices.AGENT_HOST_KEY], () => ({
      ok: true,
      value: { ok: true, value: ['echo://space/context'] },
    }));
    const agent = HostServices.agentHost(services);
    expect(await agent?.getContext('echo://space/session')).toEqual({ ok: true, value: ['echo://space/context'] });
    expect(calls).toEqual([
      { service: HostServices.AGENT_HOST_KEY, method: 'getContext', args: ['echo://space/session'] },
    ]);
  });

  test('a failed call is a failed result', async ({ expect }) => {
    const { services } = makeServices([HostServices.AGENT_HOST_KEY], () => ({
      ok: false,
      error: { code: 'failed', message: 'EDGE is down.' },
    }));
    expect(await HostServices.agentHost(services)?.open('echo://space/session')).toEqual({
      ok: false,
      error: { code: 'failed', message: 'EDGE is down.' },
    });
  });
});
