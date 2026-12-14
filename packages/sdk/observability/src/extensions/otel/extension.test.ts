//
// Copyright 2026 DXOS.org
//

import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';

import { Config } from '@dxos/config';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';

import { type OtelWorkerPort, createResources, extensions } from './extension.ts';

const OtelLogs = vi.fn();
const OtelMetrics = vi.fn();
const OtelTraces = vi.fn();

// Records the processor list at the moment the opt-out is written, which is what the ordering
// assertion below reads.
let processorsWhenStored: unknown[] = [];

// Captures the listener so a test can play an opt-out written in another context.
let onDisabledChange: ((disabled: boolean) => void) | undefined;

vi.mock('../../storage/index.ts', () => ({
  isObservabilityDisabled: async () => false,
  getOtelLogLevel: async () => null,
  storeObservabilityDisabled: async () => {
    processorsWhenStored = [...log.runtimeConfig.processors];
  },
  subscribeObservabilityDisabled: (_namespace: string, onChange: (disabled: boolean) => void) => {
    onDisabledChange = onChange;
    return () => {
      onDisabledChange = undefined;
    };
  },
}));

vi.mock('./logs.ts', () => ({
  OtelLogs: class {
    public readonly logProcessor = () => {};
    constructor(...args: unknown[]) {
      OtelLogs(...args);
    }

    close() {
      return Promise.resolve();
    }
  },
}));
vi.mock('./metrics.ts', () => ({
  OtelMetrics: class {
    constructor(...args: unknown[]) {
      OtelMetrics(...args);
    }

    close() {
      return Promise.resolve();
    }
  },
}));
vi.mock('./traces.ts', () => ({
  OtelTraces: class {
    constructor(...args: unknown[]) {
      OtelTraces(...args);
    }

    start() {}
    close() {
      return Promise.resolve();
    }
  },
}));

describe('createResources', () => {
  const attributes = { [ATTR_SERVICE_NAME]: 'composer', 'deployment.environment': 'test' };

  test('session.id is present on logs/traces and absent from metrics', () => {
    const { resource, metricsResource } = createResources(attributes, 'session-1');

    // A per-page-load attribute on a metric mints a new time series on every reload.
    expect(resource.attributes['session.id']).toEqual('session-1');
    expect(metricsResource.attributes['session.id']).toBeUndefined();
  });

  test('both resources carry the shared attributes', () => {
    const { resource, metricsResource } = createResources(attributes, 'session-1');

    for (const [key, value] of Object.entries(attributes)) {
      expect(resource.attributes[key]).toEqual(value);
      expect(metricsResource.attributes[key]).toEqual(value);
    }
  });
});

describe('otel extension', () => {
  const namespaceDir = mkdtempSync(join(tmpdir(), 'otel-extension-test-'));

  afterAll(() => rmSync(namespaceDir, { recursive: true, force: true }));

  afterEach(() => {
    delete process.env.DX_DISABLE_OBSERVABILITY;
    vi.clearAllMocks();
  });

  test('builds an exporter for every signal it was asked for', async () => {
    await make();

    expect(OtelLogs).toHaveBeenCalledTimes(1);
    expect(OtelMetrics).toHaveBeenCalledTimes(1);
    expect(OtelTraces).toHaveBeenCalledTimes(1);
  });

  // The processor does not consult the enabled flag, so anything logged while the opt-out is being
  // written would still reach the queue that the shutdown drains.
  test('detaches the log processor before the opt-out is written', async () => {
    processorsWhenStored = [];
    const extension = await make();
    await EffectEx.runPromise(extension.initialize!({ setTags: () => {} }));
    expect(log.runtimeConfig.processors).to.have.length.greaterThan(0);
    const processor = log.runtimeConfig.processors.at(-1);

    await EffectEx.runPromise(extension.disable!());

    expect(processorsWhenStored).to.not.include(processor);
    expect(log.runtimeConfig.processors).to.not.include(processor);
  });

  // The dedicated worker's case: the tab writes the opt-out, and this context only hears about it.
  test('an opt-out written elsewhere stops the sink worker', async () => {
    const posted: string[] = [];
    const extension = await make({ post: (message) => posted.push(message.type) });
    await EffectEx.runPromise(extension.initialize!({ setTags: () => {} }));
    expect(posted).to.include('otel-init');

    onDisabledChange?.(true);

    expect(extension.enabled).to.be.false;
    expect(posted).to.include('otel-stop');
  });

  test('builds nothing once the user has opted out', async () => {
    process.env.DX_DISABLE_OBSERVABILITY = 'true';
    const extension = await make();

    expect(OtelLogs).not.toHaveBeenCalled();
    expect(OtelMetrics).not.toHaveBeenCalled();
    expect(OtelTraces).not.toHaveBeenCalled();
    expect(extension.enabled).to.be.false;
  });

  const make = (observabilityWorker?: OtelWorkerPort) =>
    EffectEx.runPromise(
      extensions({
        observabilityWorker,
        serviceName: 'dx',
        serviceVersion: '1.2.3',
        environment: 'test',
        namespace: namespaceDir,
        config: new Config({}),
        endpoint: 'http://127.0.0.1:1',
        logs: true,
        metrics: true,
        traces: true,
      }),
    );
});
