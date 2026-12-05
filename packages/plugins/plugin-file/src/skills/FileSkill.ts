//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { FileOperation } from '#types';

export const key = 'org.dxos.skill.file';

// Carried on the definition so a host that serves it over MCP can map its tool ids back to
// operations without the plugin being activated.
export const operations: readonly Operation.Definition.Any[] = [
  FileOperation.Read,
  FileOperation.CreateFromSource,
  FileOperation.CreateFromUpload,
];

export const make = () =>
  Skill.make({
    key: key,
    name: 'File',
    // The skill index states this alone, so it carries how to read a file: a model that has to search for that spends turns.
    description:
      'Read the contents of files (images, videos, PDFs), and add new files to a space. ' +
      `To read a file, invoke \`${FileOperation.Read.meta.key}\` with \`{ file: Ref.make(file) }\` and print the result: the file is shown to you.`,
    tools: Skill.toolDefinitions({
      operations,
    }),
    instructions: Template.make({
      source: trim`
        {{! File }}

        You can read the contents of files.
        Calling the ${Operation.toolName(FileOperation.Read)} tool returns the file contents as a File content block (the bytes as
        a data URL, whatever storage holds them). You receive the file natively and can describe,
        transcribe, or otherwise reason over its contents.
        In code mode, print what the operation returns and the file is shown to you after the
        program's output:
        \`const Read = yield* Database.resolve('${FileOperation.Read.meta.key}');\`
        \`yield* print(yield* Operation.invoke(Read, { file: Ref.make(file) }));\`
        Never fetch the file's URL or decode its bytes yourself: you cannot read a PDF or an image
        from its bytes, and you can read it when it is shown to you.

        You can also add a file to the space with the ${Operation.toolName(FileOperation.CreateFromSource)} tool, from one of two sources:
        - \`{ "type": "http", "url": "https://..." }\` when the content is already reachable at a URL.
          Prefer this whenever it applies: the bytes are fetched by the host and never pass through
          the conversation. The URL must be https and must not point at a private address.
        - \`{ "type": "base64", "mediaType": "image/png", "data": "..." }\` when you hold the bytes
          yourself, such as an image you generated. Keep this under 1MB — the encoded payload counts
          against the conversation, so a large file is slow and expensive before it is anything else.

        For a file that is already on your own disk -- a screenshot you just took, a screen
        recording, a log bundle -- use neither arm above. Upload it directly:
        1. Call the host's \`createUpload\` tool (with the file's \`name\`, and its \`size\` if known).
        2. Run the \`command\` it returns in a shell; it transfers the bytes with \`curl\`.
        3. Call ${Operation.toolName(FileOperation.CreateFromUpload)} with the returned \`uploadId\` to create the file object.
        The bytes go from disk to storage without passing through this conversation, so the cost is
        the same whether the file is 40KB or 90MB. Base64 is never the right choice for a video.

        To save a file from the space to your own disk, download it directly:
        1. Call the host's \`createDownload\` tool with the file's reference.
        2. Run the \`command\` it returns in a shell; it saves the file in the working directory.
        Use ${Operation.toolName(FileOperation.Read)} only when you need to look at a file yourself; never read one
        just to write its bytes out. \`createUpload\` and \`createDownload\` are tools of the MCP host, not
        operations; a host without them (the in-app chat) has no direct transfer.

        Any file type is accepted; HTML and XML are stored as \`application/octet-stream\` so they
        download rather than render. Always pass the true media type of the content; do not infer it
        from a file extension.
      `,
    }),
    agentCanEnable: true,
    // Projected by the MCP hosts (`dx mcp serve`, EDGE's worker), so `file.createFromUpload` — the
    // other half of their `createUpload` tool — is discoverable and invocable there.
    mcpPrompt: true,
  });
