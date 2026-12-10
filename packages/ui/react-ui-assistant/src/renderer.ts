//
// Copyright 2026 DXOS.org
//

import { type URI } from '@dxos/keys';
import { type MessageRenderer, isPrompt } from '@dxos/react-ui-feed';
import { type ContentBlock, type Message } from '@dxos/types';
import { safeParseJson } from '@dxos/util';

import { estimateBlockTokens, estimateTokens } from './tokens.ts';
import { type ChatView } from './types.ts';

export type CreateRendererOptions = {
  /** Resolves a reference's display label; the tag carries the DXN either way. */
  getObjectLabel?: (uri: URI.URI) => string;
  /** Resolves the icon a reference's chip leads with; none while the object is not loaded. */
  getObjectIcon?: (uri: URI.URI) => string | undefined;
  /** Precedes each answer block with a `<tokens>` tag carrying its estimated token count. */
  showTokens?: boolean;
};

/**
 * The assistant's projection of a message: each block flattened to markdown, everything that is not
 * prose emitted as an XML tag for the registry's widgets. The view type is a filter over blocks —
 * the model always carries everything, so switching views is a re-render, not a re-fetch.
 *
 * Consecutive tool blocks (`toolCall`/`toolResult`/`stats`) — along with the `status` and `reasoning`
 * blocks that narrate them — render as ONE `<toolkit>` tag carrying the run as JSON: the panel
 * widget shows a run of calls as tabs, and the item is rebuilt from its message alone — there is no
 * side channel accumulating widget state (the old `MessageSyncer` machinery this package retires).
 *
 * Narration opens a run of its own where no call follows, so a turn the model spends only saying
 * what it is doing reads as one panel rather than a widget per block — and a call arriving later
 * lands in the panel the status already opened instead of displacing it.
 */
export const createRenderer = (
  viewType: ChatView | undefined,
  { getObjectLabel = () => 'Object', getObjectIcon, showTokens = false }: CreateRendererOptions = {},
): MessageRenderer => {
  return (message) => {
    const blocks = message.blocks.filter((block) => isBlockVisible(viewType, block));
    const segments: string[] = [];
    let run: ContentBlock.Any[] = [];

    // Debug shows the raw tags, and a prompt's count is the chrome's: its document sits inside the
    // bubble, away from the gutter.
    const labelTokens = showTokens && viewType !== 'debug' && !isPrompt(message);
    const pushTokens = (count: number) => {
      if (labelTokens && count > 0) {
        segments.push(`<tokens>${count}</tokens>`);
      }
    };

    // Emitted after the run they interleave with, so the panel stays whole.
    let deferred: string[] = [];

    const flushRun = () => {
      if (run.length) {
        pushTokens(estimateTokens(run));
        segments.push(toolkitTag(run, viewType === 'debug'));
        run = [];
      }
      if (deferred.length) {
        segments.push(...deferred);
        deferred = [];
      }
    };

    for (const block of blocks) {
      if (block._tag === 'toolCall' || block._tag === 'toolResult') {
        run.push(block);
        continue;
      }

      // A background tool's result arrives as the next turn's synthetic prompt; it is a result, so it
      // joins the tool panel rather than reading as a prompt nobody typed.
      const recovered = isPrompt(message) ? undefined : recoveredToolResult(block);
      if (recovered) {
        run.push(recovered);
        continue;
      }

      // Status and reasoning narrate the run they sit in, and a run of narration alone is still one
      // step the reader took in: emitted as their own widgets they split what happened between two
      // sentences of prose into a row per block.
      if (block._tag === 'status' || block._tag === 'reasoning') {
        // A block with no prose renders no row, and opening a run on one would reserve a panel with
        // nothing in it.
        if (narrationText(block).length) {
          run.push(block);
        }
        continue;
      }

      // Stats belong to their own widget, not the tool panel — but they arrive mid-run, so they
      // must not flush it either, or a run becomes one panel per call again.
      if (block._tag === 'stats') {
        const rendered = blockToMarkdown(message, block, getObjectLabel, getObjectIcon);
        if (rendered) {
          deferred.push(rendered);
        }
        continue;
      }

      // Rendered BEFORE the flush: a block that renders to nothing must not end the run. The
      // runtime interleaves empty text blocks with tool calls, and flushing on one split a single
      // run into a panel per call with nothing visible between them.
      const rendered = blockToMarkdown(message, block, getObjectLabel, getObjectIcon);
      if (!rendered) {
        continue;
      }

      flushRun();
      // Chips flow on one line, so a label between them would break the row.
      if (block._tag !== 'suggestion') {
        pushTokens(estimateBlockTokens(block));
      }
      segments.push(rendered);
    }
    flushRun();

    // A run of suggestions joins on one line so the chips flow; everything else is separated by a
    // blank line so it parses as its own markdown block. No separator character between chips,
    // because `break-spaces` does not hang a space at a line break — it would indent the next row.
    const text = segments
      .reduce<string[]>((parts, segment) => {
        const previous = parts[parts.length - 1];
        if (previous?.startsWith('<suggestion') && segment.startsWith('<suggestion')) {
          parts[parts.length - 1] = `${previous}${segment}`;
        } else {
          parts.push(segment);
        }
        return parts;
      }, [])
      .join('\n\n');

    return { kind: 'markdown', text };
  };
};

const isBlockVisible = (viewType: ChatView | undefined, block: ContentBlock.Any): boolean => {
  switch (viewType) {
    case 'debug':
      return true;
    case 'summary':
      // Only conversational text; hide reasoning, tool calls, status, stats and synthetic turns.
      return block._tag === 'text' && (block as ContentBlock.Text).disposition !== 'synthetic';
    case 'normal':
      return block._tag !== 'reasoning';
    case 'thinking':
    default:
      return true;
  }
};

const blockToMarkdown = (
  message: Message.Message,
  block: ContentBlock.Any,
  getObjectLabel: (uri: URI.URI) => string,
  getObjectIcon?: (uri: URI.URI) => string | undefined,
): string | undefined => {
  switch (block._tag) {
    case 'text': {
      // The disposition marks system-generated input, not the sender: the thread folds a run of
      // machinery messages into one and keeps the FIRST message's identity, so an alarm turn's
      // synthetic prompt arrives on a message the previous turn's trailing `stats` made
      // assistant-role — and keying on the role rendered it as the model's own prose.
      if (block.disposition === 'synthetic') {
        // Synthetic context riding ON a prompt is the chrome's: it renders as its own panel above
        // the bubble, so the bubble frames only the reader's words. A message that is ONLY synthetic
        // is not the reader speaking at all (a trigger, a continuation nudge), so it renders as its
        // own panel row — emitted here, since a message the renderer maps to nothing is dropped as
        // an empty row, which left the answer to it reading as unprompted.
        return isPrompt(message) ? undefined : tag('synthetic', block.text, block);
      }
      if (message.sender.role === 'user') {
        return tag('prompt', block.text, block, mentionNames);
      }
      return linkBareObjectUris(block.text, getObjectLabel).trim() || undefined;
    }

    case 'summary':
      return tag('summary', block.content, block);

    case 'suggestion':
      return block.pending ? undefined : tag('suggestion', block.text, block);

    case 'select':
      return block.pending || !block.options.length
        ? undefined
        : `<select>${block.options.map((option) => `<option>${escapeXml(option)}</option>`).join('')}</select>`;

    case 'reference': {
      if (block.pending) {
        return undefined;
      }
      const uri = block.reference.uri;
      const icon = getObjectIcon?.(uri);
      const iconAttribute = icon ? ` icon="${escapeAttribute(icon)}"` : '';
      return `<reference ref="${escapeAttribute(uri.toString())}"${iconAttribute}>${escapeXml(getObjectLabel(uri))}</reference>`;
    }

    case 'stats':
      // Only meaningful inside a tool run (grouped by the caller); bare stats render nothing.
      return undefined;

    case 'request':
      // The card answers on behalf of this message, so it carries the message's id.
      return `<request message="${escapeAttribute(message.id)}">${escapeXml(JSON.stringify(block))}</request>`;

    case 'surface':
      return block.pending
        ? undefined
        : `<surface role="${escapeAttribute(block.role)}">${escapeXml(JSON.stringify(block.data ?? {}))}</surface>`;

    default:
      // Nothing renders blank: an unknown block is shown as what it is.
      return tag('json', JSON.stringify(block), block);
  }
};

/** The prose a narration block carries; blank means the widget would render no row for it. */
/** Tool name of a recovered background result; the widget names it, since the original call is gone. */
export const BACKGROUND_TOOL = 'background';

/** The agent runtime's `<result pid=…>` / `<error pid=…>` prompt for a background tool's outcome. */
const RECOVERED_RESULT = /^<(result|error) pid=([^>\s]+)>([\s\S]*)<\/\1>$/;

const recoveredToolResult = (block: ContentBlock.Any): ContentBlock.ToolResult | undefined => {
  if (block._tag !== 'text' || block.disposition !== 'synthetic') {
    return undefined;
  }
  const match = block.text.trim().match(RECOVERED_RESULT);
  if (!match) {
    return undefined;
  }
  const [, kind, pid, body] = match;
  return {
    _tag: 'toolResult',
    toolCallId: pid,
    name: BACKGROUND_TOOL,
    providerExecuted: false,
    ...(kind === 'error' ? { error: body } : { result: body }),
  };
};

const narrationText = (block: ContentBlock.Any): string => {
  switch (block._tag) {
    case 'status':
      return block.statusText?.trim() ?? '';
    case 'reasoning':
      return (block.reasoningText ?? block.redactedText ?? '').trim();
    default:
      return '';
  }
};

/** A run of tool blocks as one tag; the widget parses the payload back out. */
/**
 * Debug shows the tag as text, so its JSON is indented, with JSON-string payloads expanded in place;
 * the widget parses either form.
 */
const toolkitTag = (blocks: ContentBlock.Any[], pretty = false): string => {
  const pending = blocks.some((block) => block.pending);
  const open = `<toolkit${pending ? ' pending="true"' : ''}>`;
  if (pretty) {
    // One fenced block holding the tags and the run, so the markdown parser renders it as code.
    const json = JSON.stringify(blocks, expandJsonStrings, 2);
    return `\`\`\`json\n${open}\n${json}\n</toolkit>\n\`\`\``;
  }
  return `${open}${escapeXml(JSON.stringify(blocks))}</toolkit>`;
};

const expandJsonStrings = (key: string, value: unknown): unknown => {
  if ((key === 'input' || key === 'result') && typeof value === 'string') {
    return safeParseJson(value) ?? value;
  }
  return value;
};

/**
 * An XML tag holding block content.
 *
 * A pending block is emitted **unclosed**, which is the streaming contract: the item reconciles by
 * appending, so a closing tag written before the content is complete would be rewritten per chunk.
 * Paragraph breaks inside tag content are collapsed, since a blank line would end the enclosing
 * markdown block and leave the rest of the tag parsing as prose.
 */
const tag = (
  name: string,
  content: string,
  block: ContentBlock.Any,
  escape: (raw: string) => string = escapeXml,
): string => {
  const text = escape(content.replace(/\n\n+/g, ' ').trim());
  if (!text.length && !block.pending) {
    return '';
  }

  const open = `<${name}>`;
  return block.pending ? `${open}${text}` : `${open}${text}</${name}>`;
};

const escapeXml = (raw: string): string => raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (raw: string): string => escapeXml(raw).replace(/"/g, '&quot;');

const MENTION = /\[((?:\\.|[^\]\\\n])*)\]\(((?:echo|dxn):[^)\s]+)\)/g;

const unescapeLabel = (label: string): string => label.replace(/\\(.)/g, '$1');

/** The objects a prompt mentions, in order; what sending it adds to the conversation's context. */
export const parseMentions = (text: string): { label: string; uri: string }[] =>
  [...text.matchAll(MENTION)].map(([, label, uri]) => ({ label: unescapeLabel(label), uri }));

const mentionNames = (raw: string): string =>
  escapeXml(raw.replace(MENTION, (_whole, label: string) => unescapeLabel(label)));

//
// Estimates
//

/** Chrome around every row: the padding and the hover toolbar's reserved line. */
const ROW_CHROME = 46;
/** Height of a wrapped line of body text, and how many characters fit at typical thread width. */
const LINE_HEIGHT = 24;
const LINE_CHARS = 90;
/** A collapsed panel: reasoning, a tool run, a summary. */
const PANEL_HEIGHT = 50;
/** A collapsed thread card with the gap below it, and how many fit across a typical thread. */
const LANE_CARD_HEIGHT = 190;
const LANE_CARDS_PER_LINE = 2;

/**
 * What a row will measure, from the message alone. Rough on purpose — its only job is to be close
 * enough that measuring the row does not move the rows below it.
 */
export const estimateRow = (message: Message.Message): number => {
  let height = ROW_CHROME;
  for (const block of message.blocks) {
    switch (block._tag) {
      case 'text': {
        if (block.disposition === 'synthetic') {
          // Rendered by the chrome as a collapsed context panel, not as text.
          height += PANEL_HEIGHT;
          break;
        }
        if (block.text.startsWith('<lane>')) {
          // A card collapses to its tail, so the payload's length says nothing about its height.
          const cards = block.text.match(/\{"lane":/g)?.length ?? 1;
          height += Math.ceil(cards / LANE_CARDS_PER_LINE) * LANE_CARD_HEIGHT;
          break;
        }
        for (const paragraph of block.text.split('\n\n')) {
          height += Math.max(1, Math.ceil(paragraph.length / LINE_CHARS)) * LINE_HEIGHT;
        }
        break;
      }
      case 'suggestion':
        height += LINE_HEIGHT + 8;
        break;
      case 'select':
        height += block.options.length * (LINE_HEIGHT + 10);
        break;
      case 'toolResult':
      case 'stats':
        // Folded into the preceding call's panel.
        break;
      default:
        height += PANEL_HEIGHT;
    }
  }

  return height;
};

/** Code fences and spans, which a URI rewrite must leave alone. */
const CODE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g;

/** A bare object URI in prose, with the `@` the model is told it may prefix an in-text reference with. */
const BARE_OBJECT_URI = /(^|\s)@?(echo:\/\/[A-Za-z0-9]+(?:\/[A-Za-z0-9]+)?)(?=$|[\s.,;:!?)])/gm;

/**
 * Bare `echo://…` URIs in the model's prose become the markdown forms the editor renders: one alone
 * on its line is the object shown, so it becomes an embed; one inside a sentence becomes a link.
 * The model writes the bare form at least as readily as either, and unrewritten it is just text.
 */
export const linkBareObjectUris = (text: string, getObjectLabel: (uri: URI.URI) => string): string =>
  text
    .split(CODE)
    .map((segment, index) =>
      index % 2 === 1
        ? segment
        : segment.replace(BARE_OBJECT_URI, (match, lead: string, uri: string, offset: number, whole: string) => {
            const label = getObjectLabel(uri as URI.URI);
            const lineStart = whole.lastIndexOf('\n', offset) + 1;
            const lineEnd = whole.indexOf('\n', offset + match.length);
            const line = whole.slice(lineStart, lineEnd === -1 ? undefined : lineEnd).trim();
            const alone = line === match.trim();
            return `${lead}${alone ? '!' : ''}[${label}](${uri})`;
          }),
    )
    .join('');
