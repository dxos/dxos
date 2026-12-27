//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Format } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { useIdentity } from '@dxos/halo-react';
import { log } from '@dxos/log';
import * as ObservabilityCapabilities from '@dxos/plugin-observability/ObservabilityCapabilities';
import { useConfig } from '@dxos/react-client';
import { Form, useFormContext, useSubmitOnEnter } from '@dxos/react-ui-form';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { SupportCapabilities, SupportOperation, SupportService } from '#types';

import { REPORT_ISSUE_DIALOG } from '../../constants.ts';
import { SupportNamespace } from '../../namespace.ts';
import { captureScreenshot } from '../../util/screenshot.ts';

const ReportIssue = Schema.Struct({
  title: Schema.String.pipe(
    Schema.check(Schema.isNonEmpty()),
    Schema.check(Schema.isMaxLength(256)),
    Schema.annotate({ title: 'What went wrong?' }),
  ),
  body: Format.Text.pipe(
    Schema.check(Schema.isMaxLength(16_384)),
    Schema.annotate({ title: 'Details (optional)' }),
    Schema.optional,
  ),
  severity: SupportOperation.Severity.pipe(Schema.annotate({ title: 'Severity' }), Schema.optional),
  image: Schema.Boolean.annotate({
    title: 'Attach screenshot',
    description: 'Captures the view behind this dialog, without the contents of text fields.',
  }),
  includeLogs: Schema.Boolean.annotate({ title: 'Attach debug logs' }),
});
type ReportIssue = Schema.Schema.Type<typeof ReportIssue>;

const defaultValues: ReportIssue = { title: '', image: false, includeLogs: true };

/** Marks the title for the dialog's initial focus, which otherwise goes to the close button. */
const fieldOverrides = { title: { autoFocus: true } };

/** Every part of an open dialog, the backdrop included, so the picture shows the view under it. */
const DIALOG_SELECTOR = '[data-scope="dialog"]';

/** The fields, submitted by a plain Enter in the title so a report is one line and one key. */
const ReportIssueFields = ({ disabled }: { disabled: boolean }) => {
  const { form } = useFormContext('ReportIssueFields');
  const contentRef = useRef<HTMLDivElement>(null);
  useSubmitOnEnter(contentRef, () => form.canSave && form.isValid && form.onSave(), { disabled });
  return (
    <Form.Content ref={contentRef}>
      <Form.Fields />
    </Form.Content>
  );
};

ReportIssueFields.displayName = 'ReportIssueFields';

/** One line to a Linear issue: the report is stored locally on submit and filed in the background. */
export const ReportIssueDialog = () => {
  const { t } = UiHooks.useTranslation(SupportNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const outbox = Hooks.useOptionalCapability(SupportCapabilities.ReportOutbox);
  const observability = Hooks.useOptionalCapability(ObservabilityCapabilities.Observability);
  const config = useConfig();
  const identity = useIdentity();
  const did = identity?.did;
  const displayName = identity?.displayName;
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const captureRef = useRef<Promise<Blob | undefined> | undefined>(undefined);

  // Delivery needs telemetry too, so without it a report would queue for ever.
  const unavailable = !outbox || !observability || !did || !SupportService.supportEndpoint(config);

  // Captured when the box is ticked, so the picture is usually ready before the report is submitted.
  const handleValuesChanged = useCallback(({ image }: Partial<ReportIssue>) => {
    if (!image) {
      captureRef.current = undefined;
    } else {
      captureRef.current ??= captureScreenshot(document.body, { exclude: DIALOG_SELECTOR });
    }
  }, []);

  const handleSave = useCallback(
    async ({ title, body, severity, image, includeLogs }: ReportIssue) => {
      // The form's own Cmd+Enter does not go through the disabled button.
      if (unavailable || pending || !outbox || !observability || !did) {
        return;
      }
      setPending(true);
      setError(undefined);
      try {
        await EffectEx.runPromise(
          outbox.enqueue({
            payload: {
              title,
              // The service requires a body.
              body: body?.trim() ? body : title,
              severity,
              labels: [SupportService.REPORT_LABEL],
              version: config.values.runtime?.app?.build?.version,
              includeLogs,
              did,
              displayName,
              session: observability.support.sessionContext(),
            },
            screenshot: image ? captureRef.current : undefined,
          }),
        );
      } catch (err) {
        log.warn('support report not queued', { err });
        setError(t('report-not-queued.message'));
        setPending(false);
        return;
      }
      await invokePromise(LayoutOperation.UpdateDialog, { subject: REPORT_ISSUE_DIALOG, state: false });
    },
    [unavailable, pending, outbox, observability, config, did, displayName, invokePromise, t],
  );

  return (
    <Dialog.Content>
      <Form.Root<ReportIssue>
        fieldOverrides={fieldOverrides}
        schema={ReportIssue}
        defaultValues={defaultValues}
        onValuesChanged={handleValuesChanged}
        onSave={handleSave}
      >
        <Dialog.Header>
          <Dialog.Title>{t('report-issue-dialog.title')}</Dialog.Title>
          <Dialog.CloseTrigger asChild>
            <SystemButton.Close />
          </Dialog.CloseTrigger>
        </Dialog.Header>
        <Dialog.Body>
          <ReportIssueFields disabled={unavailable || pending} />
          {(error || unavailable) && (
            <p role='alert' className='text-error-text'>
              {error ?? t('report-unavailable.message')}
            </p>
          )}
        </Dialog.Body>
        <Dialog.Footer>
          <Form.Submit
            icon={pending ? 'ph--circle-notch--regular' : 'ph--paper-plane-tilt--regular'}
            busy={pending}
            label={t('report-issue-submit.label')}
            disabled={unavailable || pending || undefined}
          />
        </Dialog.Footer>
      </Form.Root>
    </Dialog.Content>
  );
};

ReportIssueDialog.displayName = 'ReportIssueDialog';
