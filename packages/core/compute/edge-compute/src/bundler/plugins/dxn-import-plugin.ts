//
// Copyright 2026 DXOS.org
//

import type { Plugin } from 'esbuild-wasm';

import { DXN } from '@dxos/keys';

/**
 * Import-attribute `type` values a `dxn:` import may carry: `import X from 'dxn:…' with { type: 'operation' }`.
 */
export const DXN_IMPORT_KINDS = ['type', 'operation'] as const;

export type DxnImportKind = (typeof DXN_IMPORT_KINDS)[number];

export type DxnImportRequest = {
  dxn: DXN.DXN;
  kind: DxnImportKind;
};

/**
 * Serializable snapshot of an object-kind Type entity, rebuilt in the bundle with `Type.makeObjectFromJsonSchema`.
 */
export type TypeSnapshot = {
  kind: 'type';
  typename: string;
  version?: string;
  name?: string;
  jsonSchema: unknown;
};

/**
 * Serializable snapshot of a `PersistentOperation` record, rebuilt in the bundle with `Operation.deserialize`.
 */
export type OperationSnapshot = {
  kind: 'operation';
  meta: {
    key?: string;
    version?: string;
    keys: readonly { source: string; id: string }[];
    annotations?: Record<string, unknown>;
  };
  data: {
    name?: string;
    description?: string;
    icon?: string;
    inputSchema?: unknown;
    outputSchema?: unknown;
    services?: readonly string[];
  };
};

export type DxnImportSnapshot = TypeSnapshot | OperationSnapshot;

/**
 * Looks up the entity a `dxn:` import names at build time; `undefined` fails the build with "not found".
 */
export type DxnImportResolver = (request: DxnImportRequest) => Promise<DxnImportSnapshot | undefined>;

const NAMESPACE = 'dxn-import';

/**
 * Resolves `import X from 'dxn:<nsid>' with { type: 'type' | 'operation' }` by inlining the named entity, looked up at
 * build time, as a module whose default export is the Type entity or `Operation.Definition`.
 *
 * Must precede any plugin that claims bare specifiers (e.g. {@link PluginR2VendoredPackages}), since `dxn:…` is one.
 */
export const dxnImportPlugin = ({ resolve }: { resolve: DxnImportResolver }): Plugin => ({
  name: 'dxn-import',
  setup: (build) => {
    build.onResolve({ filter: /^dxn:/ }, (args) => {
      const kind = args.with.type;
      if (!isKind(kind)) {
        return {
          errors: [
            {
              text: `Import of "${args.path}" needs an import attribute: with { type: ${DXN_IMPORT_KINDS.map((kind) => `'${kind}'`).join(' | ')} }.`,
            },
          ],
        };
      }

      const dxn = DXN.tryMake(args.path);
      if (!dxn) {
        return { errors: [{ text: `Invalid DXN: "${args.path}".` }] };
      }

      // The kind is part of the path so one DXN imported as two kinds yields two modules.
      return { path: `${kind}/${dxn}`, namespace: NAMESPACE, pluginData: { dxn, kind } satisfies DxnImportRequest };
    });

    build.onLoad({ filter: /.*/, namespace: NAMESPACE }, async ({ pluginData }) => {
      const request = pluginData as DxnImportRequest;
      const snapshot = await resolve(request);
      if (!snapshot) {
        return { errors: [{ text: `No ${request.kind} found for "${request.dxn}".` }] };
      }
      if (snapshot.kind !== request.kind) {
        return {
          errors: [
            { text: `"${request.dxn}" is a ${snapshot.kind}, but was imported with { type: '${request.kind}' }.` },
          ],
        };
      }

      return { contents: generateModule(snapshot), loader: 'js' };
    });
  },
});

const isKind = (value: string | undefined): value is DxnImportKind =>
  value !== undefined && (DXN_IMPORT_KINDS as readonly string[]).includes(value);

/**
 * Emits the module source for a snapshot; it imports `@dxos/echo` and `@dxos/compute`, which the script runtime vendors.
 */
export const generateModule = (snapshot: DxnImportSnapshot): string => {
  switch (snapshot.kind) {
    case 'type':
      return [
        `import { Type } from '@dxos/echo';`,
        `export default Type.makeObjectFromJsonSchema(${JSON.stringify({
          typename: snapshot.typename,
          version: snapshot.version,
          name: snapshot.name,
          jsonSchema: snapshot.jsonSchema,
        })});`,
      ].join('\n');

    case 'operation':
      return [
        `import { Obj } from '@dxos/echo';`,
        `import { Operation } from '@dxos/compute';`,
        `const record = Obj.make(Operation.PersistentOperation, {`,
        `  [Obj.Meta]: ${JSON.stringify(snapshot.meta)},`,
        `  ...${JSON.stringify(snapshot.data)},`,
        `});`,
        `export default Operation.deserialize(record);`,
      ].join('\n');
  }
};
