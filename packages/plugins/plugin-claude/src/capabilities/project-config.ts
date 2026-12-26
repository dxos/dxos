//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import type * as Project from '@dxos/compute/Project';
import * as ComputeWorkspace from '@dxos/compute/Workspace';
import { Annotation } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ProjectCapabilities from '@dxos/plugin-projects/ProjectCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';
import { DirectoryAnnotation } from '@dxos/react-ui-form/annotations';

import { ClaudeCapabilities } from '#types';

import * as Workspace from '../agents/Workspace.ts';
import { ClaudeNamespace } from '../namespace.ts';

const SOFTWARE_ORDER = 10;

/** After plugin-code's repositories in the same group. */
const FOLDER_ORDER = 1;

/** The project's code folder on this device, which its chats work in unless they choose their own. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const stateAtom = yield* ClaudeCapabilities.State;
    const hostsAtom = yield* Capability.atom(ClaudeCapabilities.AgentHelper);

    const manager = yield* Capability.Service;
    const deviceKey = () =>
      toPublicKey(manager.getAll(ClientCapabilities.Client).at(0)?.halo.device?.deviceKey)?.toHex();

    const folder = Atom.family((project: Project.Project) =>
      Atom.writable(
        (get) => {
          get(Annotation.atom(project, ComputeWorkspace.WorkspacesAnnotation));
          return Workspace.projectFolder(project, { device: deviceKey(), state: get(stateAtom) });
        },
        (ctx, value: string | undefined) => {
          const device = deviceKey();
          if (device === undefined) {
            log.warn('code folder not saved: this device has no key yet', { project: project.id });
            return;
          }
          ComputeWorkspace.setHostPath(project, device, value?.trim() || undefined);
          const { repositories: { [project.id]: _, ...others } = {}, ...state } = ctx.get(stateAtom);
          ctx.set(stateAtom, { ...state, repositories: others });
        },
      ),
    );

    return Capability.contribute(ProjectCapabilities.ConfigGroup, {
      id: 'software',
      label: ['software-config.label', { ns: ClaudeNamespace.key }],
      order: SOFTWARE_ORDER,
      fields: [
        {
          key: 'folder',
          order: FOLDER_ORDER,
          schema: Schema.optional(
            Schema.String.pipe(DirectoryAnnotation.set(true)).annotate({
              title: 'Code folder on this device',
              description:
                'Where agents on this computer work; each task delegated to Claude Code gets its own git worktree of it.',
              examples: ['/Users/me/code/project'],
            }),
          ),
          value: folder,
          enabled: Atom.make((get) => get(hostsAtom).length > 0),
        },
      ],
    });
  }),
);
