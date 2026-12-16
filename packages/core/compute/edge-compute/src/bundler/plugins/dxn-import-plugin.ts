//
// Copyright 2026 DXOS.org
//

import type { Plugin } from 'esbuild-wasm';

import { DXN } from '@dxos/keys';

/**
 * Kinds of entity a `dxn:` import can name.
 */
export const DXN_IMPORT_KINDS = ['type', 'operation'] as const;

export type DxnImportKind = (typeof DXN_IMPORT_KINDS)[number];

/**
 * The import-attribute `type` that selects each kind: `import X from 'dxn:…' with { type: 'dx-operation' }`.
 * Prefixed so it cannot collide with a standard module type such as `json` or `css`.
 */
export const DXN_IMPORT_ATTRIBUTES: Record<DxnImportKind, string> = {
  type: 'dx-type',
  operation: 'dx-operation',
};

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
 * Resolves `import X from 'dxn:<nsid>' with { type: 'dx-type' | 'dx-operation' }` by inlining the named entity, looked up at
 * build time, as a module whose default export is the Type entity or `Operation.Definition`.
 *
 * Must precede any plugin that claims bare specifiers (e.g. {@link PluginR2VendoredPackages}), since `dxn:…` is one.
 */
export const dxnImportPlugin = ({ resolve }: { resolve: DxnImportResolver }): Plugin => ({
  name: 'dxn-import',
  setup: (build) => {
    build.onResolve({ filter: /^dxn:/ }, (args) => {
      const request = parseRequest(args.path, args.with.type);
      if ('errors' in request) {
        return request;
      }
      // The kind is part of the path so one DXN imported as two kinds yields two modules.
      return { path: `${request.kind}/${request.dxn}`, namespace: NAMESPACE, pluginData: request };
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
            {
              text: `"${request.dxn}" is a ${snapshot.kind}, but was imported with { type: '${DXN_IMPORT_ATTRIBUTES[request.kind]}' }.`,
            },
          ],
        };
      }

      return { contents: generateModule(snapshot), loader: 'js' };
    });
  },
});

const parseRequest = (path: string, type: string | undefined): DxnImportRequest | { errors: { text: string }[] } => {
  const kind = DXN_IMPORT_KINDS.find((kind) => DXN_IMPORT_ATTRIBUTES[kind] === type);
  if (kind === undefined) {
    const types = DXN_IMPORT_KINDS.map((kind) => `'${DXN_IMPORT_ATTRIBUTES[kind]}'`).join(' | ');
    return { errors: [{ text: `Import of "${path}" needs an import attribute: with { type: ${types} }.` }] };
  }
  const dxn = DXN.tryMake(path);
  return dxn ? { kind, dxn } : { errors: [{ text: `Invalid DXN: "${path}".` }] };
};

/**
 * Whether a string names a kind a `dxn:` import supports.
 */
export const isDxnImportKind = (value: string | undefined): value is DxnImportKind =>
  DXN_IMPORT_KINDS.some((kind) => kind === value);

/**
 * Emits the module source for a snapshot; it imports `@dxos/echo` and `@dxos/compute`, which the script runtime vendors.
 */
export const generateModule = (snapshot: DxnImportSnapshot): string => {
  switch (snapshot.kind) {
    case 'type':
      return [
        `import { Type } from '@dxos/echo';`,
        `export default Type.makeObjectFromJsonSchema(${jsonValue({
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
        `  [Obj.Meta]: ${jsonValue(snapshot.meta)},`,
        `  ...${jsonValue(snapshot.data)},`,
        `});`,
        `export default Operation.deserialize(record);`,
      ].join('\n');
  }
};

/**
 * Emits `value` as an expression that rebuilds it with `JSON.parse`, since a `__proto__` key in an object literal would
 * set the prototype instead of an own property.
 */
const jsonValue = (value: unknown): string => `JSON.parse(${JSON.stringify(JSON.stringify(value))})`;

/**
 * Specifier a `dxn:` import is rewritten to where its `type` attribute cannot survive, e.g. a CommonJS `require`.
 */
export const formatDxnImportSpecifier = ({ kind, dxn }: DxnImportRequest): string => `dxn-import:${kind}:${dxn}`;

/**
 * Parses a specifier made by {@link formatDxnImportSpecifier}.
 */
export const parseDxnImportSpecifier = (specifier: string): DxnImportRequest | undefined => {
  const match = /^dxn-import:([a-z]+):(dxn:.+)$/.exec(specifier);
  const kind = match?.[1];
  const dxn = match ? DXN.tryMake(match[2]) : undefined;
  return isDxnImportKind(kind) && dxn ? { kind, dxn } : undefined;
};

/**
 * Leaves every import external, rewriting each `dxn:` import to {@link formatDxnImportSpecifier}'s form so a host that
 * loads modules itself (e.g. a CommonJS `require` table) can resolve it at run time with its kind.
 */
export const dxnExternalImportPlugin = (): Plugin => ({
  name: 'dxn-external-import',
  setup: (build) => {
    build.onResolve({ filter: /.*/ }, (args) => {
      if (!args.path.startsWith('dxn:')) {
        return { path: args.path, external: true };
      }
      const request = parseRequest(args.path, args.with.type);
      return 'errors' in request ? request : { path: formatDxnImportSpecifier(request), external: true };
    });
  },
});
