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
  FileOperation.ReadTable,
  FileOperation.ListEntries,
  FileOperation.CreateFromSource,
  FileOperation.CreateFromUpload,
];

export const make = () =>
  Skill.make({
    key: key,
    name: 'File',
    // The skill index states this alone, so it carries how to read a file: a model that has to search for that spends turns.
    description:
      'Read files (PDFs, images, spreadsheets, zip archives, text), and add new files to a space. ' +
      `To read a file, invoke \`${FileOperation.Read.meta.key}\` with \`{ file: Ref.make(file) }\` and print the result: the file is shown to you. ` +
      `A spreadsheet's rows as data come from \`${FileOperation.ReadTable.meta.key}\`. A zip prints with every entry shown; ` +
      'pass `entry: path` to either operation to read one.',
    tools: Skill.toolDefinitions({
      operations,
    }),
    instructions: Template.make({
      source: trim`
        {{! File }}

        You can read the contents of files with the ${Skill.toolName(FileOperation.Read)} tool. What it returns depends
        on the file's kind, taken from its media type, else from its name's extension:
        - PDF, and image (png, jpg, gif, webp; not svg): the file itself, as a File content block. You
          receive it natively and can describe, transcribe, or otherwise reason over its contents.
        - Text (any \`text/*\` type, json, xml, yaml, ndjson, md, html, log): its text, up to 100,000
          characters a call.
        - Spreadsheet (xlsx, xlsm, xls, ods, csv, tsv): text. The first line says it is a spreadsheet and
          names the ${Skill.toolName(FileOperation.ReadTable)} call that reads its rows as data; then every sheet follows as a
          \`Sheet "name" (N rows)\` line, the header, and the rows, tab-separated.
        - Zip archive: every entry in it, each shown the same way, so one read covers all of them. An
          archive too large for that is shown as the list of its entries (path, kind, size).
        - Anything else (docx, pptx, audio, video, svg, tar/gz/7z, an archive inside a zip): not opened.
          The result is one line saying no reader opens that type. Tell the user the type is not
          supported; there is no URL to fetch and nothing to parse.
        A file over 10MB is refused, whatever its kind.
        A text longer than 100,000 characters comes in parts. A result shown as one text (a text file, a
        spreadsheet, an archive's list of entries, or one entry read with \`entry\`) carries
        \`range: { offset, length, total }\`, counted in characters of the decoded text (a string's
        \`length\`), not bytes; an archive shown entry by entry has no \`range\`. When
        \`offset + length < total\` a last line gives the characters served, the total, and the next call:
        the same operation with \`{ file, offset: offset + length }\`, keeping \`entry\` when the read named
        one. Pass \`length\` (at most 100,000) for a smaller part.
        Never parse a part as if it were the whole file. To parse a long JSON or NDJSON file in code
        mode, read parts until \`offset + length === total\`, join each \`result.content[0].text\`
        (exactly the characters \`range\` names; the notice line is a separate block), and parse that.
        In code mode, print what the operation returns and the file is shown to you after the
        program's output:
        \`const Read = yield* Database.resolve('${FileOperation.Read.meta.key}');\`
        \`yield* print(yield* Operation.invoke(Read, { file: Ref.make(file) }));\`

        To compute with a spreadsheet, read its rows as data with ${Skill.toolName(FileOperation.ReadTable)}:
        it returns \`{ sheets, sheet, header, rows }\`. \`sheets\` names every sheet and \`sheet\` the one read;
        pass \`sheet\` for one other than the first. \`header\` is the first non-empty row, as strings.
        \`rows\` are the rows after it: \`rows\` does NOT include the header, and \`rows[i][j]\` belongs to
        \`header[j]\`. Blank rows are dropped and an empty cell is null.
        In a workbook, numbers are numbers and dates are ISO strings. A CSV or TSV carries no types:
        a plain decimal becomes a number (so \`20261204\` and \`007\` do too) and everything else,
        dates included, stays text as written.
        Only the first row is treated as a header. A CSV made of several tables one after another
        (an Interactive Brokers Flex export has one per section) puts each later table's header row
        inside \`rows\`: find those rows (all column names, usually repeating \`header[0]\`), split
        \`rows\` there, and read each part against its own header. Every row is padded with nulls
        (the header with empty strings) to the widest table's width. Never apply the first header
        to the whole file.
        To look inside a zip archive, read the archive itself first: it shows you every entry at once.
        Then pass \`entry\` (an entry's path) to ${Skill.toolName(FileOperation.Read)} or ${Skill.toolName(FileOperation.ReadTable)}
        to read one file inside it, such as a spreadsheet's rows as data.
        ${Skill.toolName(FileOperation.ListEntries)} returns \`{ entries }\`, each \`{ path, size, kind }\` and no
        content, for a program that loops over them; \`kind\` (pdf, image, text, table, archive, binary)
        says which operation reads the entry. Only zip is opened.

        Never fetch the file's URL or decode its bytes yourself: you cannot read a PDF, an image, a
        workbook or an archive from its bytes, and these operations read them for you.

        You can also add a file to the space with the ${Skill.toolName(FileOperation.CreateFromSource)} tool, from one of two sources:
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
        3. Call ${Skill.toolName(FileOperation.CreateFromUpload)} with the returned \`uploadId\` to create the file object.
        The bytes go from disk to storage without passing through this conversation, so the cost is
        the same whether the file is 40KB or 90MB. Base64 is never the right choice for a video.

        To save a file from the space to your own disk, download it directly:
        1. Call the host's \`createDownload\` tool with the file's reference.
        2. Run the \`command\` it returns in a shell; it saves the file in the working directory.
        Use ${Skill.toolName(FileOperation.Read)} only when you need to look at a file yourself; never read one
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
