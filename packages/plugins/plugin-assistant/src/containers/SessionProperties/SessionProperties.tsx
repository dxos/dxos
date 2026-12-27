//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import React, { useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Agent from '@dxos/compute/Agent';
import * as Workspace from '@dxos/compute/Workspace';
import { Annotation } from '@dxos/echo';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';
import { useDirectoryPicker } from '@dxos/react-ui-form';

import { SessionProperties as SessionPropertiesComponent } from '#components';

/** The session whose properties are shown. */
export type SessionPropertiesProps = AppSurface.ObjectPropertiesProps<Agent.Session>;

/** A session's working folder on this device, read from and stored on the session. */
export const SessionProperties = ({ subject: session }: SessionPropertiesProps) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const device = toPublicKey(client.halo.device?.deviceKey)?.toHex();
  // Only an app on the machine itself has a folder dialog, and only there does a folder mean anything.
  const picker = useDirectoryPicker();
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

  if (!picker || device === undefined) {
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
