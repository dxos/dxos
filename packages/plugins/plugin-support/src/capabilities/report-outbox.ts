//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as SqlService from '@dxos/compute/SqlService';
import { EdgeServiceName, getEdgeServiceEndpoint, getEnvString } from '@dxos/config';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ObservabilityCapabilities from '@dxos/plugin-observability/ObservabilityCapabilities';
import { osTranslations } from '@dxos/ui-theme';
import { openExternalUrl } from '@dxos/util';

import { SupportCapabilities } from '#types';

import { SupportNamespace } from '../namespace.ts';
import { deliverReport } from '../outbox/deliver-report.ts';
import * as OutboxStore from '../outbox/OutboxStore.ts';
import * as ReportOutbox from '../outbox/ReportOutbox.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const client = yield* ClientCapabilities.Client;
    const serviceBroker = yield* Capabilities.ServiceBroker;
    const operationInvoker = yield* Capabilities.OperationInvoker;
    const manager = yield* Capability.Service;
    const namespace = { ns: SupportNamespace.key };

    const showToast = (toast: LayoutOperation.Toast) =>
      Effect.promise(() =>
        operationInvoker.invokePromise(LayoutOperation.AddToast, {
          closeLabel: ['close.label', { ns: osTranslations }],
          ...toast,
        }),
      ).pipe(Effect.asVoid);

    /** One toast per report, which each step replaces. */
    const toastId = ({ id }: OutboxStore.Entry) => `${SupportNamespace.key}.report.${id}`;

    const outbox = yield* ReportOutbox.make({
      database: OutboxStore.layer.pipe(
        Layer.provide(ServiceBroker.provide({}, SqlService.SqlService)),
        Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, serviceBroker)),
      ),
      deliver: (entry, save) =>
        deliverReport(entry, {
          config: client.config,
          // Read per delivery: observability is contributed on its own schedule.
          observability: manager.getAll(ObservabilityCapabilities.Observability)[0],
          imageServiceUrl:
            getEnvString(client.config, 'DX_IMAGE_SERVICE_URL') ??
            getEdgeServiceEndpoint(client.config, EdgeServiceName.Image),
          save,
        }),
      onStarted: (entry) =>
        showToast({
          id: toastId(entry),
          icon: 'ph--paper-plane-tilt--regular',
          duration: Infinity,
          title: ['report-submitting-toast.label', namespace],
          description: entry.payload.title,
        }),
      onDelayed: (entry) =>
        showToast({
          id: toastId(entry),
          icon: 'ph--clock--regular',
          duration: 8_000,
          title: ['report-delayed-toast.label', namespace],
          description: ['report-delayed-toast.description', namespace],
        }),
      onFiled: (entry, { issueIdentifier, issueUrl }) =>
        showToast({
          id: toastId(entry),
          icon: 'ph--check-circle--regular',
          duration: 8_000,
          title: ['report-filed-toast.label', namespace],
          description: issueIdentifier,
          actionLabel: ['open-issue.label', namespace],
          actionAlt: ['open-issue.label', namespace],
          onAction: () => {
            void openExternalUrl(issueUrl);
          },
        }),
      onRefused: (entry) =>
        showToast({
          id: toastId(entry),
          icon: 'ph--warning--regular',
          duration: Infinity,
          title: ['report-refused-toast.label', namespace],
          description: ['report-refused-toast.description', namespace],
        }),
    });

    return Capability.contribute(SupportCapabilities.ReportOutbox, outbox);
  }),
);
