//
// Copyright 2024 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { type ChangeEvent, useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { EdgeReplicationSetting } from '@dxos/protocols/buf/dxos/echo/metadata_pb';
import { MembershipPolicy } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { SpacesService } from '@dxos/protocols/rpc';
import { useClient } from '@dxos/react-client';
import { Form, type FormFieldMap } from '@dxos/react-ui-form';
import { HuePicker, IconPicker } from '@dxos/react-ui-pickers';
import * as Button from '@dxos/react-ui/Button';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Menu from '@dxos/react-ui/Menu';

import { SpaceCapabilities, SpaceOperation, SpaceSchema } from '#types';

import { SpaceNamespace } from '../../namespace.ts';
import { PublishingSettings } from './PublishingSettings.tsx';

const SpaceFormSchema = SpaceSchema.SpaceForm;

// TODO(wittjosiah): Handle space migrations here?
export const SpaceSettingsContainer = ({ space }: AppSurface.SpaceArticleProps) => {
  const { t } = UiHooks.useTranslation(SpaceNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const client = useClient();
  const [edgeReplication, setEdgeReplication] = useState(
    space.internal.data.edgeReplication === EdgeReplicationSetting.ENABLED,
  );
  const toggleEdgeReplication = useCallback(
    async (next: boolean) => {
      setEdgeReplication(next);
      await space?.internal
        .setEdgeReplicationPreference(next ? EdgeReplicationSetting.ENABLED : EdgeReplicationSetting.DISABLED)
        .catch((err: unknown) => {
          log.catch(err);
          setEdgeReplication(!next);
        });
    },
    [space],
  );

  const handleValuesChanged = useCallback(
    (newValues: Partial<Schema.Schema.Type<typeof SpaceFormSchema>>, meta: { changed?: Record<string, boolean> }) => {
      const changed = meta.changed ?? {};
      if (changed['edgeReplication']) {
        void toggleEdgeReplication(newValues.edgeReplication ?? false);
      }

      if (changed['name'] || changed['description'] || changed['icon'] || changed['hue']) {
        Obj.update(space.properties, (obj) => {
          if (changed['name'] && newValues.name !== undefined) {
            obj.name = newValues.name;
          }
          if (changed['description']) {
            obj.description = newValues.description?.trim() ? newValues.description : undefined;
          }
          if (changed['icon']) {
            obj.icon = newValues.icon;
          }
          if (changed['hue']) {
            obj.hue = newValues.hue;
          }
        });
      }
    },
    [space, toggleEdgeReplication],
  );

  const isPrivate = space.membershipPolicy === MembershipPolicy.LOCKED;

  const defaultValues = useMemo(
    () => ({
      name: space.properties.name,
      description: space.properties.description,
      icon: space.properties.icon,
      hue: space.properties.hue,
      private: isPrivate,
      edgeReplication,
    }),
    [
      space.properties.name,
      space.properties.description,
      space.properties.icon,
      space.properties.hue,
      isPrivate,
      edgeReplication,
    ],
  );

  // The default space is the fallback target for unscoped content, so it cannot be deleted until
  // another space is designated in its place.
  const isDefaultSpace = space.id === AppSpace.getDefaultSpace(client)?.id;

  const fieldMap = useMemo<FormFieldMap>(
    () => ({
      name: ({ type, label, getValue, onValueChange }) => {
        const handleChange = useCallback(
          ({ target: { value } }: ChangeEvent<HTMLInputElement>) => onValueChange(type, value),
          [onValueChange, type],
        );
        return (
          <Form.Field label={label} description={t('display-name.description')}>
            <Input.Root
              value={getValue()}
              onChange={handleChange}
              placeholder={t('display-name-input.placeholder')}
              classNames='w-64 max-w-full min-w-0'
            />
          </Form.Field>
        );
      },
      description: ({ type, label, getValue, onValueChange }) => {
        const handleChange = useCallback(
          ({ target: { value } }: ChangeEvent<HTMLTextAreaElement>) => onValueChange(type, value),
          [onValueChange, type],
        );
        return (
          <Form.Field label={label} description={t('space-description.description')}>
            <Input.Textarea
              value={getValue() ?? ''}
              onChange={handleChange}
              placeholder={t('space-description.placeholder')}
              autoResize
              classNames='w-64 max-w-full min-w-0'
            />
          </Form.Field>
        );
      },
      icon: ({ type, label, getValue, onValueChange }) => {
        const handleChange = useCallback((icon: string) => onValueChange(type, icon), [onValueChange, type]);
        const handleReset = useCallback(() => onValueChange(type, undefined), [onValueChange, type]);
        return (
          <Form.Field standalone label={label} description={t('icon.description')}>
            <IconPicker
              value={getValue()}
              onChange={handleChange}
              onReset={handleReset}
              classNames='justify-self-end'
            />
          </Form.Field>
        );
      },
      hue: ({ type, label, getValue, onValueChange }) => {
        const handleChange = useCallback((nextHue: string) => onValueChange(type, nextHue), [onValueChange, type]);
        const handleReset = useCallback(() => onValueChange(type, undefined), [onValueChange, type]);
        return (
          <Form.Field standalone label={label} description={t('hue.description')}>
            <HuePicker value={getValue()} onChange={handleChange} onReset={handleReset} classNames='justify-self-end' />
          </Form.Field>
        );
      },
      // Read-only: the membership policy is written into the genesis credential at creation.
      private: ({ label, getValue }) => (
        <Form.Field label={label} description={t('private.description')}>
          <Input.Switch checked={getValue()} disabled classNames='justify-self-end' />
        </Form.Field>
      ),
      edgeReplication: ({ type, label, getValue, onValueChange }) => {
        const handleChange = useCallback((checked: boolean) => onValueChange(type, checked), [onValueChange, type]);
        return (
          <Form.Field label={label} description={t('edge-replication.description')}>
            <Input.Switch
              checked={getValue()}
              onCheckedChange={({ checked }) => handleChange(checked)}
              classNames='justify-self-end'
            />
          </Form.Field>
        );
      },
    }),
    [t],
  );

  const handleBackupBinary = useCallback(async () => {
    await invokePromise(SpaceOperation.ExportSpace, { space, format: SpacesService.SpaceArchiveFormat.enums.BINARY });
  }, [space, invokePromise]);
  const handleBackupJson = useCallback(async () => {
    await invokePromise(SpaceOperation.ExportSpace, { space, format: SpacesService.SpaceArchiveFormat.enums.JSON });
  }, [space, invokePromise]);

  const repairs = Hooks.useCapabilities(SpaceCapabilities.Repair);
  const handleRepair = useCallback(async () => {
    await Promise.all(repairs.map((repair) => repair({ space, isDefault: isDefaultSpace })));
  }, [space, repairs, isDefaultSpace]);

  const handleResetHome = useCallback(() => AppSpace.resetHomeVisibility(space), [space]);

  const [spaceRootUrl, setSpaceRootUrl] = useState(space.internal.data.spaceRootUrl);
  const [migrating, setMigrating] = useState(false);
  // Wired to an onClick handler: must resolve (never reject) so it can't trigger an unhandled rejection.
  const handleMigrateSpaceRoot = useCallback(async () => {
    setMigrating(true);
    try {
      setSpaceRootUrl(await space.internal.migrateSpaceRoot());
    } catch (err) {
      log.catch(err, { stage: 'migrate space root', spaceId: space.id });
      void invokePromise(LayoutOperation.AddToast, {
        id: `${space.id}-migrate-space-root-failed`,
        title: t('migrate-space-root-failed.message'),
        icon: 'ph--warning--regular',
      });
    } finally {
      setMigrating(false);
    }
  }, [space, invokePromise, t]);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  // Wired to an onClick handler: must resolve (never reject) so it can't trigger an unhandled rejection.
  const handleDelete = useCallback(async () => {
    try {
      await invokePromise(SpaceOperation.Delete, { spaceId: space.id });
      setDeleteConfirmOpen(false);
      const defaultSpace = AppSpace.getDefaultSpace(client);
      if (defaultSpace) {
        void invokePromise(LayoutOperation.SwitchWorkspace, { subject: GraphPath.getSpacePath(defaultSpace.id) });
      }
    } catch (err) {
      log.catch(err, { stage: 'delete: invocation rejected', spaceId: space.id });
      setDeleteConfirmOpen(false);
      void invokePromise(LayoutOperation.AddToast, {
        id: `${space.id}-delete-failed`,
        title: t('delete-space-failed.message'),
        icon: 'ph--warning--regular',
      });
    }
  }, [space, client, invokePromise, t]);

  return (
    <Form.Root
      variant='settings'
      key={space.id}
      fieldMap={fieldMap}
      schema={SpaceFormSchema}
      defaultValues={defaultValues}
      onValuesChanged={handleValuesChanged}
    >
      <Form.Viewport scroll>
        <Form.Content>
          <Form.FieldSet
            label={t('space-properties-settings-verbose.label')}
            description={t('space-properties-settings.description', { ns: SpaceNamespace.key })}
          >
            <Form.Fields />
          </Form.FieldSet>

          <PublishingSettings space={space} />

          <Form.FieldSet label={t('space-controls.title')} description={t('space-controls.description')}>
            <Form.Field standalone label={t('space-id.title')} description={t('space-id.description')}>
              <Input.Root value={space.id} disabled variant='mono' copyable aria-label={t('space-id.title')} />
            </Form.Field>
            <Form.Field standalone label={t('backup-space.title')} description={t('backup-space.description')}>
              <Menu.Root>
                <Menu.Trigger asChild>
                  <Button.Root caretDown>{t('download-backup.label')}</Button.Root>
                </Menu.Trigger>
                <Menu.Content>
                  <Menu.Item
                    onClick={handleBackupBinary}
                    item={{ value: t('download-backup-binary.label'), label: t('download-backup-binary.label') }}
                  />
                  <Menu.Item
                    onClick={handleBackupJson}
                    item={{ value: t('download-backup-json.label'), label: t('download-backup-json.label') }}
                  />
                </Menu.Content>
              </Menu.Root>
            </Form.Field>
            <Form.Field standalone label={t('repair-space.title')} description={t('repair-space.description')}>
              <Button.Root onClick={handleRepair}>{t('repair-space.label')}</Button.Root>
            </Form.Field>
            <Form.Field
              standalone
              label={t('migrate-space-root.title')}
              description={t('migrate-space-root.description')}
            >
              <Button.Root
                disabled={migrating || spaceRootUrl !== undefined}
                onClick={handleMigrateSpaceRoot}
                data-testid='spaceSettings.migrateSpaceRoot'
              >
                {spaceRootUrl !== undefined
                  ? t('migrate-space-root.migrated.label')
                  : migrating
                    ? t('migrate-space-root.pending.label')
                    : t('migrate-space-root.label')}
              </Button.Root>
            </Form.Field>
            <Form.Field standalone label={t('reset-home.title')} description={t('reset-home.description')}>
              <Button.Root onClick={handleResetHome}>{t('reset-home.label')}</Button.Root>
            </Form.Field>
          </Form.FieldSet>

          <Form.FieldSet label={t('danger-zone.title')} description={t('danger-zone.description')}>
            {/* Shown but disabled on the default space: hiding it reads as "this space cannot be
                deleted" rather than "pick a different default space first". */}
            <Form.Field
              standalone
              label={t('delete-space.title')}
              description={isDefaultSpace ? t('delete-default-space.description') : t('delete-space.description')}
            >
              <Dialog.Root open={deleteConfirmOpen} onOpenChange={({ open }) => setDeleteConfirmOpen(open)}>
                <Dialog.Trigger asChild>
                  <Button.Root variant='destructive' disabled={isDefaultSpace} data-testid='spaceSettings.deleteSpace'>
                    {t('delete-space.label')}
                  </Button.Root>
                </Dialog.Trigger>
                <Dialog.Content>
                  <Dialog.Header>
                    <Dialog.Title>{t('delete-space-confirm.title')}</Dialog.Title>
                  </Dialog.Header>
                  <Dialog.Body>
                    <Dialog.Description>{t('delete-space-confirm.description')}</Dialog.Description>
                  </Dialog.Body>
                  <Dialog.Footer>
                    <Dialog.CloseTrigger asChild>
                      <Button.Root>{t('cancel.label')}</Button.Root>
                    </Dialog.CloseTrigger>
                    <Button.Root
                      variant='destructive'
                      onClick={handleDelete}
                      data-testid='spaceSettings.deleteSpaceConfirm'
                    >
                      {t('delete-space.label')}
                    </Button.Root>
                  </Dialog.Footer>
                </Dialog.Content>
              </Dialog.Root>
            </Form.Field>
          </Form.FieldSet>
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

SpaceSettingsContainer.displayName = 'SpaceSettingsContainer';
