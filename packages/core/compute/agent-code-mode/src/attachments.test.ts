//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { createServer } from 'node:http';
import { describe, expect, onTestFinished, test } from 'vitest';

import { callTool } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { ContentBlock } from '@dxos/types';

import { MAX_ATTACHMENT_BYTES, resolveAttachment } from './attachments.ts';
import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import type { Dialect, SandboxOperation } from './Dialect.ts';
import { EVAL_TOOL_NAME, STATE_TRAILER, makeEvalToolkit } from './eval-tool.ts';
import * as Runner from './Runner.ts';
import * as Sandbox from './Sandbox.ts';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n%%EOF\n');

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** Answers with a file block, as `file.read` does; its URL is whatever the test serves the bytes at. */
const Read = Operation.make({
  meta: { key: DXN.make('com.example.operation.read'), name: 'Read' },
  input: Schema.Struct({ url: Schema.String }),
  output: ContentBlock.ContentBlockResult,
});

const READ_KEY = String(Read.meta.key);

const readResult = (url: string) =>
  ContentBlock.ContentBlockResult.make({
    content: [ContentBlock.File.make({ url, name: 'statement.pdf', mediaType: 'application/pdf' })],
  });

const ReadOperation: SandboxOperation = {
  name: 'read',
  description: 'Reads a file',
  parameters: {},
  definition: Read,
  invoke: (input: unknown) => Effect.sync(() => readResult(Schema.decodeUnknownSync(Read.input)(input).url)),
};

const operations: Operation.OperationService = {
  invoke: (op, ...[input]) =>
    (String(op.meta.key) === READ_KEY
      ? Effect.sync(() => readResult(Schema.decodeUnknownSync(Read.input)(input).url))
      : Effect.die(new Error(`No handler: ${String(op.meta.key)}`))
    ).pipe(
      Effect.flatMap((output) =>
        Schema.is(op.output)(output) ? Effect.succeed(output) : Effect.die(new Error('Unexpected output.')),
      ),
    ),
  schedule: () => Effect.die(new Error('not used')),
  invokePromise: () => Promise.resolve({ error: new Error('not used') }),
};

/** Serves `bytes` over real HTTP, so a URL that is not `data:` has to be fetched to be shown. */
const serve = async (bytes: Uint8Array): Promise<string> => {
  const server = createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'application/pdf' });
    response.end(bytes);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('The server has no port.');
  }
  return `http://127.0.0.1:${address.port}/file`;
};

const setup = async () => {
  const builder = new EchoTestBuilder();
  await builder.open();
  onTestFinished(async () => void (await builder.close()));
  const peer = await builder.createPeer();
  const db = await peer.createDatabase();
  const runtime = Context.make(Database.Service, { db }).pipe(Context.add(Operation.Service, operations));

  /** Runs `code` as the `eval` tool does, in-process or through the script runner as a turn does. */
  const run = (dialect: Dialect, code: string, options: { runner?: boolean } = {}) =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const evalOptions = { dialect, sandbox: Sandbox.inProcess, runtime, operations: [ReadOperation] };
        const toolkit = makeEvalToolkit({
          ...evalOptions,
          ...(options.runner
            ? { runner: () => Runner.make({ ...evalOptions, dialects: { [dialect.name]: dialect } }) }
            : {}),
        });
        return yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'test',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({ code }),
          providerExecuted: false,
        });
      }),
    );

  return { run };
};

/** The tool result's blocks, failing the test when it is not a `ContentBlockResult`. */
const blocksOf = (result: ContentBlock.ToolResult) => {
  expect(result.error).toBeUndefined();
  if (!ContentBlock.isContentBlockResult(result.result)) {
    throw new Error(`Expected content blocks, got: ${String(result.result)}`);
  }
  return result.result.content;
};

describe('printed files reach the model as content', () => {
  test('a printed ContentBlockResult comes back as its text, then the file', async () => {
    const { run } = await setup();
    const url = `data:application/pdf;base64,${base64(PDF_BYTES)}`;
    const result = await run(PlainDialect, `print('the statement:'); print(await ops.read({ url: '${url}' }));`);
    const [text, file, ...rest] = blocksOf(result);
    expect(rest).toEqual([]);
    expect(text._tag === 'text' && text.text).toEqual(
      `the statement:\n[file "statement.pdf" (application/pdf): attached after this output, where you can read it]\n\n${STATE_TRAILER}`,
    );
    expect(file).toMatchObject({ _tag: 'file', url, name: 'statement.pdf', mediaType: 'application/pdf' });
  });

  test('an image block printed in the effect dialect is attached, not rendered as JSON', async () => {
    const { run } = await setup();
    const result = await run(
      EffectDialect,
      `yield* print({ caption: 'chart', image: { _tag: 'image', source: { type: 'base64', mediaType: 'image/png', data: '${base64(PNG_BYTES)}' } } });`,
    );
    const [text, image] = blocksOf(result);
    expect(text._tag === 'text' && text.text).toContain('"image": "[image: attached after this output');
    expect(image).toMatchObject({ _tag: 'image', source: { type: 'base64', data: base64(PNG_BYTES) } });
  });

  test('a file at a URL the model cannot follow is read into a data URL, through the script runner', async () => {
    const { run } = await setup();
    const url = await serve(PDF_BYTES);
    const result = await run(
      EffectDialect,
      `const Read = yield* Database.resolve('${READ_KEY}');\nyield* print(yield* Operation.invoke(Read, { url: '${url}' }));`,
      { runner: true },
    );
    const [, file] = blocksOf(result);
    expect(file).toMatchObject({ _tag: 'file', url: `data:application/pdf;base64,${base64(PDF_BYTES)}` });
  });

  test('a program that prints no file still answers with text', async () => {
    const { run } = await setup();
    const result = await run(PlainDialect, `print('nothing to see');`);
    expect(JSON.parse(String(result.result))).toEqual(`nothing to see\n\n${STATE_TRAILER}`);
  });

  test('a file that cannot be read, or is too large, is named in the text instead', async () => {
    const { run } = await setup();
    const result = await run(PlainDialect, `print(await ops.read({ url: 'http://127.0.0.1:1/gone' }));`);
    expect(JSON.parse(String(result.result))).toMatch(
      /\[The file "statement\.pdf" \(application\/pdf\) could not be read/,
    );

    const large = await EffectEx.runPromise(
      resolveAttachment(
        ContentBlock.File.make({ url: `data:application/pdf;base64,${base64(PDF_BYTES)}`, name: 'big.pdf' }),
        4,
      ),
    );
    expect(large).toEqual(
      `[The file "big.pdf" is ${PDF_BYTES.length} bytes, over the 4-byte limit on what you can be shown, so it is not attached.]`,
    );
    expect(MAX_ATTACHMENT_BYTES).toBeGreaterThan(PDF_BYTES.length);
  });

  test('a file of a type the provider rejects is named in the text instead of failing the conversation', async () => {
    const zip = await EffectEx.runPromise(
      resolveAttachment(ContentBlock.File.make({ url: 'data:application/zip;base64,UEsFBg==', name: 'export.zip' })),
    );
    expect(zip).toEqual(
      '[The file "export.zip" is application/zip, which you cannot be shown as a file, so it is not attached; read its content as text or data instead.]',
    );

    const pdf = ContentBlock.File.make({
      url: `data:application/pdf;base64,${base64(PDF_BYTES)}`,
      name: 'statement.pdf',
      mediaType: 'application/pdf; charset=binary',
    });
    expect(await EffectEx.runPromise(resolveAttachment(pdf))).toBe(pdf);
  });
});
