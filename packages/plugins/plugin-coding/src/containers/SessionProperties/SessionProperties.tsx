//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import React, { useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Agent from '@dxos/compute/Agent';
import { Annotation } from '@dxos/echo';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';

import { SessionProperties as SessionPropertiesComponent } from '#components';
import { CodingCapabilities } from '#types';

import * as Workspace from '../../Workspace.ts';

/** The session whose properties are shown. */
export type SessionPropertiesProps = AppSurface.ObjectPropertiesProps<Agent.Session>;

/** A session's working folder on this device, read from and stored on the session. */
export const SessionProperties = ({ subject: session }: SessionPropertiesProps) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const device = toPublicKey(client.halo.device?.deviceKey)?.toHex();
  const localFolders = Hooks.useCapabilities(CodingCapabilities.LocalFolders);
  const workspaces = Option.getOrElse(
    useAtomValue(Annotation.atom(session, Workspace.WorkspacesAnnotation)),
    (): readonly Workspace.Workspace[] => [],
  );
  const project = Agent.peekProject(session);

  const handleFolderChange = useCallback(
    (folder: string | undefined) => {
      if (device !== undefined) {
        Workspace.setHostPath(session, device, folder);
      }
    },
    [session, device],
  );

  if (localFolders.length === 0 || device === undefined) {
    return null;
  }

  return (
    <SessionPropertiesComponent
      folder={Workspace.hostPath(workspaces, device)}
      defaultFolder={project && Workspace.hostPath(Workspace.get(project), device)}
      onFolderChange={handleFolderChange}
    />
  );
};

SessionProperties.displayName = 'SessionProperties';
