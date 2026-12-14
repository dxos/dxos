//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import { Format, Obj, Ref } from '@dxos/echo';
import { AccessToken, Connection } from '@dxos/link';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';

import { DEFAULT_EXPLORER_URL, EXPLORER_CONNECTOR_ID, EXPLORER_SOURCE } from '../constants.ts';

const ExplorerForm = Schema.Struct({
  apiUrl: Schema.String.annotate({
    title: 'API URL',
    description: `An Etherscan-compatible API, e.g. https://api.etherscan.io/v2/api?chainid=1. Without a connection the sync uses ${DEFAULT_EXPLORER_URL}.`,
  }),
  apiKey: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)).annotate({
    title: 'API key',
    description: 'Required by Etherscan; optional for Blockscout, where it raises the rate limit.',
  }),
});
type ExplorerFormValues = Schema.Schema.Type<typeof ExplorerForm>;

/**
 * The explorer connection: the API URL goes to AccessToken.account, which is not secret, and the key to its token, so
 * the sync reads both through CredentialsService.
 */
export const createExplorerConnectorEntry = () =>
  ({
    id: EXPLORER_CONNECTOR_ID,
    source: EXPLORER_SOURCE,
    label: 'Ethereum block explorer',
    kind: 'user',
    credentialForm: {
      schema: ExplorerForm,
      defaultValues: { apiUrl: DEFAULT_EXPLORER_URL, apiKey: '' } satisfies Partial<ExplorerFormValues>,
      onSubmit: ({ values, connector }: { values: ExplorerFormValues; connector: { id: string; label?: string } }) =>
        Effect.sync(() => {
          const apiUrl = values.apiUrl.trim();
          if (!/^https?:\/\//.test(apiUrl)) {
            throw new Error('The explorer API URL must start with http:// or https://.');
          }
          const accessToken = Obj.make(AccessToken.AccessToken, {
            source: EXPLORER_SOURCE,
            account: apiUrl,
            token: values.apiKey.trim(),
          });
          const connection = Obj.make(Connection.Connection, {
            name: connector.label ?? 'Ethereum block explorer',
            connectorId: connector.id,
            accessToken: Ref.make(accessToken),
          });
          return { kind: 'complete' as const, accessToken, connection };
        }),
    },
  }) satisfies ConnectorSpec.ConnectorEntry;

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(ConnectorSpec.Connector, [createExplorerConnectorEntry()]);
  }),
);
