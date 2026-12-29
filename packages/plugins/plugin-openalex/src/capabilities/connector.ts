//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import { Format } from '@dxos/echo';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';

import { OpenAlexConnection } from '#types';

const KeyForm = Schema.Struct({
  token: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password))
    .annotate({
      title: 'API key',
      description: 'Optional. OpenAlex answers without a key, within a smaller daily limit.',
    })
    .pipe(Schema.optional),
});
type KeyFormValues = Schema.Schema.Type<typeof KeyForm>;

export const createConnectorEntry = (): ConnectorSpec.ConnectorEntry => ({
  id: OpenAlexConnection.CONNECTOR_ID,
  source: OpenAlexConnection.SOURCE,
  label: 'OpenAlex',
  kind: 'custom',
  credentialForm: {
    schema: KeyForm,
    defaultValues: {} satisfies Partial<KeyFormValues>,
    onSubmit: ({ values, connector }: { values: KeyFormValues; connector: ConnectorSpec.ConnectorEntry }) =>
      Effect.sync(() => {
        const { connection, accessToken } = OpenAlexConnection.make({ name: connector.label, key: values.token });
        return { kind: 'complete' as const, connection, ...(accessToken && { accessToken }) };
      }),
  },
  describeConnection: () => [{ label: 'Service', value: 'api.openalex.org' }],
});

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(ConnectorSpec.Connector, [createConnectorEntry()]);
  }),
);
