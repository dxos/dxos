//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useRef } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { useIdentity } from '@dxos/halo-react';
import { log } from '@dxos/log';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import { Form, useFormContext, useSubmitOnEnter } from '@dxos/react-ui-form';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { DISPLAY_NAME_DIALOG } from '../../constants.ts';
import { CallsNamespace } from '../../namespace.ts';

const DisplayNameForm = Schema.Struct({
  displayName: Schema.String.pipe(
    Schema.check(Schema.makeFilter((value: string) => value.trim().length > 0 || 'Enter your name.')),
    Schema.annotate({ title: 'Display name', description: 'Enter your name' }),
  ),
});

type DisplayNameForm = Schema.Schema.Type<typeof DisplayNameForm>;

// Ahead of Cancel, which otherwise takes the dialog's focus.
const fieldOverrides = { displayName: { autoFocus: true } };

/** The one field, submitted by a plain Enter. */
const DisplayNameFields = () => {
  const { form } = useFormContext('DisplayNameFields');
  const contentRef = useRef<HTMLDivElement>(null);
  useSubmitOnEnter(contentRef, () => form.canSave && form.isValid && form.onSave());
  return (
    <Form.Content ref={contentRef}>
      <Form.Fields />
    </Form.Content>
  );
};

DisplayNameFields.displayName = 'DisplayNameFields';

export type DisplayNameDialogProps = {
  /** Runs once the name is saved, e.g. to join the call that asked for it. */
  onSaved: () => Promise<void>;
};

/** Asks a user who has no display name for one, then closes, saves it to their profile and goes on with the join. */
export const DisplayNameDialog = ({ onSaved }: DisplayNameDialogProps) => {
  const { t } = UiHooks.useTranslation(CallsNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const identity = useIdentity();

  const handleClose = useCallback(async () => {
    await invokePromise(LayoutOperation.UpdateDialog, { subject: DISPLAY_NAME_DIALOG, state: false });
  }, [invokePromise]);

  const handleSave = useCallback(
    async ({ displayName }: DisplayNameForm) => {
      // Closed before the save, so nothing is left to cancel once the join is on its way.
      await handleClose();
      // An update replaces the whole profile, so the rest of it (avatar, color) is passed back.
      const { error } = await invokePromise(ClientOperation.UpdateProfile, {
        displayName: displayName.trim(),
        data: identity?.data,
      });
      if (error) {
        log.catch(error);
        await invokePromise(LayoutOperation.AddToast, {
          id: `${CallsNamespace.key}.display-name-failed`,
          icon: 'ph--warning--regular',
          title: ['display-name-failed.title', { ns: CallsNamespace.key }],
          description: error.message,
        });
        return;
      }

      await onSaved().catch((error) => log.catch(error));
    },
    [invokePromise, identity, handleClose, onSaved],
  );

  return (
    <Dialog.Content data-testid='calls.displayName.dialog'>
      <Form.Root
        schema={DisplayNameForm}
        fieldOverrides={fieldOverrides}
        defaultValues={{ displayName: '' }}
        onSave={handleSave}
        onCancel={handleClose}
      >
        <Dialog.Header>
          <Dialog.Title>{t('display-name-dialog.title')}</Dialog.Title>
          <Dialog.CloseTrigger asChild>
            <SystemButton.Close />
          </Dialog.CloseTrigger>
        </Dialog.Header>
        <Dialog.Body>
          <Dialog.Description>{t('display-name-dialog.description')}</Dialog.Description>
          <DisplayNameFields />
        </Dialog.Body>
        <Dialog.Footer>
          <Form.Actions submitLabel={t('display-name-submit.button')} />
        </Dialog.Footer>
      </Form.Root>
    </Dialog.Content>
  );
};

DisplayNameDialog.displayName = 'DisplayNameDialog';
