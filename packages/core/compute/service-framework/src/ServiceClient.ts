//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';

/** One call of a service method, with the payload in its encoded (JSON) form. */
export type Call = { readonly contract: string; readonly method: string; readonly payload: unknown };

/**
 * Calls one method of a contract with its payload as JSON and resolves to the result as JSON. Every flavour is called
 * through one: the simulator's hosted wire, the external HTTP wire, or compute-service on EDGE.
 */
export type Transport = (call: Call) => Promise<unknown>;

/**
 * The client of `contract` over `transport`: each method encodes its payload and decodes its result with the
 * contract's schemas, so the consumer sees the same client as one in the provider's own host.
 */
export const make = <Key extends string, S extends Service.Shape>(
  contract: Service.Contract<Key, S>,
  transport: Transport,
): Service.Client<S> => {
  const methods = new Map(
    Object.entries(contract.shape.methods).map(([name, method]) => [
      Service.tag(contract.key, 'call', name),
      {
        name,
        encode: Schema.encodeUnknownEffect(Schema.toCodecJson(method.payload)),
        decode: Schema.decodeUnknownEffect(Schema.toCodecJson(method.success)),
      },
    ]),
  );
  return Service.toStub(contract, (tag, payload) => {
    const method = methods.get(tag);
    if (!method) {
      return Effect.fail(new Service.CallError({ message: `${tag} is not a method.` }));
    }
    return Effect.gen(function* () {
      const encoded = yield* method.encode(payload);
      const result = yield* Effect.tryPromise(() =>
        transport({ contract: contract.key, method: method.name, payload: encoded }),
      );
      return yield* method.decode(result);
    });
  });
};
