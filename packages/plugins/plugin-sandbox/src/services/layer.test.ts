//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as MachineService from '@dxos/compute/MachineService';
import { SpaceId } from '@dxos/keys';

import { type SandboxBackend, SandboxCapabilities, type Settings } from '#types';

import { SANDBOX_BACKEND_ENV, layer, provider, providerFromCapabilities } from './layer.ts';

// The EDGE backend only reads the client when a call is made, so a manager without one suffices.
const TestLayer = layer(provider).pipe(
  Layer.provide(Layer.sync(Capability.Service, () => CapabilityManager.make({ registry: AtomRegistry.make() }))),
);

const SPACE = SpaceId.random();

const ref = (location?: MachineService.Location): MachineService.MachineRef => ({
  provider: MachineService.SANDBOX_PROVIDER,
  spaceId: SPACE,
  id: 'sandbox',
  location,
});

describe('sandbox machine provider', () => {
  afterEach(() => {
    delete process.env[SANDBOX_BACKEND_ENV];
  });

  it.effect('runs sandboxes on EDGE by default', () =>
    Effect.gen(function* () {
      const machine = yield* MachineService.get(ref());
      expect(machine.info).toMatchObject({ location: 'remote', isolated: true, spaceId: SPACE, id: 'sandbox' });
      expect(machine.exposePort).toBeDefined();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('runs sandboxes locally when asked to', () =>
    Effect.gen(function* () {
      process.env[SANDBOX_BACKEND_ENV] = 'local';
      const machine = yield* MachineService.get(ref()).pipe(Effect.provide(TestLayer));
      expect(machine.info.location).toBe('local');
      expect(machine.exposePort).toBeUndefined();
    }),
  );

  it.effect('addresses a sandbox only within a space', () =>
    Effect.gen(function* () {
      const exit = yield* MachineService.get({ provider: MachineService.SANDBOX_PROVIDER, id: 'sandbox' }).pipe(
        Effect.exit,
      );
      expect(Exit.isFailure(exit)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe('sandbox machine provider from capabilities', () => {
  afterEach(() => {
    delete process.env[SANDBOX_BACKEND_ENV];
  });

  const setup = (backend: 'edge' | 'local') => {
    const registry = AtomRegistry.make();
    const manager = CapabilityManager.make({ registry });
    const settings = Atom.make<Settings.Settings>({ backend });
    const launched: string[] = [];
    const launcher: SandboxBackend.Backend = {
      kind: 'local',
      create: (spaceId, sandboxId) =>
        Effect.succeed({
          id: sandboxId,
          spaceId,
          baseImage: 'local',
          createdAt: '2026-01-01T00:00:00.000Z',
          expiresAt: '2026-01-02T00:00:00.000Z',
        }),
      exec: (_spaceId, _sandboxId, { command }) =>
        Effect.sync(() => {
          launched.push(command);
          return { stdout: 'from launcher', stderr: '', exitCode: 0, success: true };
        }),
      readFileBytes: () => Effect.die('unused'),
      writeFile: () => Effect.die('unused'),
      listFiles: () => Effect.die('unused'),
      exposePort: () => Effect.die('unused'),
    };
    manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: registry });
    manager.contribute({ module: 'test', interface: SandboxCapabilities.Settings, implementation: settings });
    manager.contribute({
      module: 'test',
      interface: SandboxCapabilities.LocalLauncher,
      implementation: { backend: Effect.succeed(launcher) },
    });
    const service = MachineService.make([providerFromCapabilities(manager)]);
    return { service, registry, settings, launched };
  };

  it.effect('follows the plugin setting, and a change applies without a restart', () =>
    Effect.gen(function* () {
      const { service, registry, settings, launched } = setup('edge');
      expect((yield* service.get(ref())).info.location).toBe('remote');

      registry.set(settings, { backend: 'local' });
      const machine = yield* service.get(ref());
      expect(machine.info.location).toBe('local');
      const result = yield* machine.exec({ command: 'echo hi' });
      expect(result.stdout).toBe('from launcher');
      expect(launched).toEqual(['echo hi']);
    }),
  );

  it.effect('lets a caller name the location over the setting', () =>
    Effect.gen(function* () {
      const { service } = setup('edge');
      expect((yield* service.get(ref('local'))).info.location).toBe('local');
    }),
  );

  it.effect('lets the environment override the setting', () =>
    Effect.gen(function* () {
      process.env[SANDBOX_BACKEND_ENV] = 'edge';
      const { service } = setup('local');
      expect((yield* service.get(ref())).info.location).toBe('remote');
    }),
  );

  it.effect('refuses repositories on a local sandbox before creating it', () =>
    Effect.gen(function* () {
      const { service } = setup('local');
      const exit = yield* service
        .create({ spaceId: SPACE, id: 'sandbox', repositories: [{ id: 'repo', name: 'origin' }] })
        .pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      const created = yield* service.create({ spaceId: SPACE, id: 'sandbox' });
      expect(created.info).toMatchObject({ provider: 'sandbox', location: 'local', baseImage: 'local' });
    }),
  );
});
