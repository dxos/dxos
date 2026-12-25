//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import { Format, Obj, Ref } from '@dxos/echo';
import { AccessToken, Connection } from '@dxos/link';
import * as ConnectorError from '@dxos/plugin-connector/ConnectorError';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import { QaService } from '@dxos/qa';

import { QA_CONNECTOR_ID, getEndpoint } from '../connection.ts';

const LABEL = 'QA service';

/** The one deployment, which CI pushes to; the form can name another, such as a local worker. */
const DEFAULT_URL = 'https://qa-service.dxos.workers.dev';

const CredentialSchema = Schema.Struct({
  url: Schema.String.annotate({
    title: 'Service URL',
    description: 'The address of the QA service',
  }),
  token: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)).annotate({
    title: 'Token',
    description: 'A token that may read results',
  }),
});

type CredentialValues = Schema.Schema.Type<typeof CredentialSchema>;

const isHttpUrl = (url: string) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);

/** Reads one run, so that a wrong address or token fails in the form and not in every dashboard. */
const probe = (endpoint: QaService.ClientOptions | undefined) =>
  endpoint && isHttpUrl(endpoint.url)
    ? QaService.makeClient(endpoint)
        .listRuns({ limit: 1 })
        .pipe(
          Effect.mapError(
            (error) =>
              new ConnectorError.ConnectionTestError({ message: QaService.describeFailure(error), cause: error }),
          ),
          Effect.asVoid,
        )
    : Effect.fail(new ConnectorError.ConnectionTestError({ message: 'The service URL is not a web address.' }));

const trimmed = ({ url, token }: CredentialValues): QaService.ClientOptions => ({
  url: url.trim(),
  token: token.trim(),
});

/** A QA service: a token to paste, and the address it is for. */
export const QaConnector: ConnectorSpec.ConnectorEntry = {
  id: QA_CONNECTOR_ID,
  source: 'qa.dxos.org',
  label: LABEL,
  kind: 'custom',
  credentialForm: {
    schema: CredentialSchema,
    defaultValues: { url: DEFAULT_URL, token: '' },
    onValidate: ({ values }: { values: CredentialValues }) => probe(trimmed(values)),
    onSubmit: ({ values, connector }: { values: CredentialValues; connector: ConnectorSpec.ConnectorEntry }) =>
      Effect.sync(() => {
        const { url, token } = trimmed(values);
        const accessToken = Obj.make(AccessToken.AccessToken, { source: new URL(url).host, account: url, token });
        const connection = Connection.make({
          name: connector.label ?? LABEL,
          connectorId: connector.id,
          accessToken: Ref.make(accessToken),
        });
        return { kind: 'complete' as const, accessToken, connection };
      }),
  },
  testConnection: ({ accessToken }) => probe(getEndpoint(accessToken)),
  describeConnection: ({ accessToken }) => {
    const endpoint = getEndpoint(accessToken);
    return endpoint ? [{ label: 'Service', value: endpoint.url }] : [];
  },
};

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(ConnectorSpec.Connector, [QaConnector])),
);
