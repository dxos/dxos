//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { forwardRef, useCallback, useMemo } from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Operation from '@dxos/compute/Operation';
import { type Database, Obj } from '@dxos/echo';
import { type CreateEntryOverride, ObjectProperties } from '@dxos/react-ui-form';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { SpaceCapabilities, SpaceEvents } from '#types';

export type DefaultPropertiesProps = AppSurface.ObjectPropertiesProps<Obj.Unknown>;

/**
 * Generic object-properties companion rendered for any object: a schema-driven {@link ObjectProperties}
 * form plus the `object-properties` surface, so plugins whose properties are plain editable fields need
 * not register a bespoke surface (mirrors `DefaultSettings` for plugin settings).
 */
export const DefaultProperties = forwardRef<HTMLDivElement, DefaultPropertiesProps>(
  ({ role, subject: object }, forwardedRef) => {
    const readonly = ToolkitHooks.useReadOnly();
    const manager = PluginManagerProvider.usePluginManager();
    const operationInvoker = Hooks.useOperationInvoker();
    // Demand signal: this companion can create related objects, so pull parked entry providers.
    Hooks.useActivationSignal(SpaceEvents.CreateObjectRequested);
    const createEntries = Hooks.useCapabilities(SpaceCapabilities.CreateObjectEntry);
    const data = useMemo<AppSurface.ObjectPropertiesData>(() => ({ subject: object }), [object]);

    const resolveCreateEntry = useCallback(
      (typename: string): CreateEntryOverride | undefined => {
        const entry = createEntries.find((createEntry) => createEntry.id === typename);
        if (!entry?.inputSchema && !entry?.createObject) {
          return undefined;
        }
        return {
          inputSchema: entry.inputSchema,
          createObject: async (values: any, db: Database.Database): Promise<Obj.Unknown | undefined> => {
            const result = await entry
              .createObject(values, { db })
              .pipe(
                Effect.provideService(Capability.Service, manager.capabilities),
                Effect.provideService(Operation.Service, operationInvoker),
                Effect.runPromise,
              );
            // A property form takes an object; an entity of another kind is not one it can hold.
            return result.object && Obj.isObject(result.object) ? result.object : undefined;
          },
        };
      },
      [createEntries, manager, operationInvoker],
    );

    return (
      <Panel.Root role={role} ref={forwardedRef}>
        <Panel.Header>
          <Toolbar.Root classNames='dx-document' />
        </Panel.Header>
        <Panel.Body asChild>
          <ObjectProperties object={object} resolveCreateEntry={resolveCreateEntry} readonly={readonly}>
            {/* TODO(burdon): Ambiguous naming since providers only replace parts; can't update Toolbar, etc. Consider DefaultSettings pattern. */}
            {!readonly && <Surface.Surface type={AppSurface.ObjectProperties} data={data} />}
          </ObjectProperties>
        </Panel.Body>
      </Panel.Root>
    );
  },
);

DefaultProperties.displayName = 'DefaultProperties';
