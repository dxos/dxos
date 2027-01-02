//
// Copyright 2026 DXOS.org
//

import { type URI } from '@dxos/keys';
import { type MessageRenderer, isPrompt } from '@dxos/react-ui-feed';
import { type ContentBlock, type Message } from '@dxos/types';
import { safeParseJson } from '@dxos/util';

import { countPayloadLines } from './payload.ts';
import { estimateBlockTokens, estimateTokens } from './tokens.ts';
import { type BlockInfo, type ChatView, type GetBlockInfo, LANE_TAG, isErrorRow, isHostRow } from './types.ts';
import { toPlainTags } from './widget-tag.ts';

export type CreateRendererOptions = {
  /** Resolves a reference's display label; the tag carries the DXN either way. */
  getObjectLabel?: (uri: URI.URI) => string;
  /** Resolves the icon a reference's chip leads with; none while the object is not loaded. */
  getObjectIcon?: (uri: URI.URI) => string | undefined;
  /** Precedes each answer block with a `<tokens>` tag carrying its estimated token count. */
  showTokens?: boolean;
  /** When and for how long each block was produced, for the verbose view; the message's time alone without it. */
  getBlockInfo?: GetBlockInfo;
  /**
   * Names the tag of a widget; its plain name by default. A tag in a message's text comes through as it is, so a
   * registry that knows the plain names draws one that a model wrote.
   */
  toTag?: ToTag;
};

type ToTag = (name: string) => string;

/** A block of a `<toolkit>` run, with its info in the verbose view. */
export type ToolkitBlock = ContentBlock.Any & { readonly info?: BlockInfo };

/**
 * The assistant's projection of a message: each block flattened to markdown, everything that is not
 * prose emitted as an XML tag for the registry's widgets. The view type is a filter over blocks —
 * the model always carries everything, so switching views is a re-render, not a re-fetch.
 *
 * Consecutive tool blocks (`toolCall`/`toolResult`/`stats`) — along with the `status` and `reasoning`
 * blocks that narrate them — render as ONE `<toolkit>` tag naming the run in the content's `data`: the
 * panel widget shows a run of calls as tabs, and the item, text and data alike, is rebuilt from its
 * message alone — there is no side channel accumulating widget state.
 *
 * Narration opens a run of its own where no call follows, so a turn the model spends only saying
 * what it is doing reads as one panel rather than a widget per block — and a call arriving later
 * lands in the panel the status already opened instead of displacing it.
 */
export const createRenderer = (
  viewType: ChatView | undefined,
  {
    getObjectLabel = () => 'Object',
    getObjectIcon,
    showTokens = false,
    getBlockInfo,
    toTag = identity,
  }: CreateRendererOptions = {},
): MessageRenderer => {
  const verbose = viewType === 'verbose';
  return (message) => {
    const infos = verbose && !isPrompt(message) && !isHostRow(message) ? getBlockInfo?.(message) : undefined;
    const infoOf = (index: number): BlockInfo => infos?.[index] ?? { created: message.created };
    // Indexed before filtering, since the info lines up with every block of the message.
    const visible = message.blocks.flatMap((block, index) =>
      isBlockVisible(viewType, block) ? [{ block, index }] : [],
    );
    // A provider splits one answer into a text block per cited span, and a blank line between them breaks a list;
    // the verbose view heads each block with its info, so there they stay apart.
    const joins = !verbose && !isPrompt(message) && !isHostRow(message) && !isErrorRow(message);
    // A hidden block between two texts still parts them, so only blocks that follow one another join.
    let last = -1;
    const blocks = visible.reduce<typeof visible>((merged, entry) => {
      const previous = merged[merged.length - 1];
      if (joins && previous && entry.index === last + 1 && isProse(previous.block) && isProse(entry.block)) {
        merged[merged.length - 1] = {
          index: previous.index,
          block: { ...entry.block, text: previous.block.text + entry.block.text },
        };
      } else {
        merged.push(entry);
      }
      last = entry.index;
      return merged;
    }, []);
    const segments: string[] = [];
    const runs: ToolkitBlock[][] = [];
    let run: ToolkitBlock[] = [];

    // Debug shows the raw tags, verbose a line of its own above each block, and a prompt's count is the
    // chrome's: its document sits inside the bubble, away from the gutter.
    const labelTokens = showTokens && viewType !== 'debug' && !verbose && !isPrompt(message) && !isErrorRow(message);
    const pushTokens = (blocks: readonly ContentBlock.Any[]) => {
      const count = labelTokens ? estimateTokens(blocks) : 0;
      if (count > 0) {
        segments.push(`<${toTag('tokens')}>${count}</${toTag('tokens')}>`);
      }
    };

    // Emitted after the run they interleave with, so the panel stays whole.
    let deferred: string[] = [];
    // Held until activity follows: a synthetic prompt with no activity after it renders its own panel.
    let pendingSynthetic: { block: ContentBlock.Text; index: number }[] = [];

    // A block still streaming carries no info: its count and time change with every chunk, and a run reads as one.
    const pushBlock = (block: ContentBlock.Any, index: number) =>
      run.push(verbose && !block.pending ? { ...block, info: infoOf(index) } : block);

    const pushRun = (block: ContentBlock.Any, index: number) => {
      for (const synthetic of pendingSynthetic) {
        pushBlock(synthetic.block, synthetic.index);
      }
      pendingSynthetic = [];
      pushBlock(block, index);
    };

    const flushRun = () => {
      if (run.length) {
        pushTokens(run);
        if (viewType === 'debug') {
          segments.push(toolkitSource(toTag('toolkit'), run));
        } else {
          segments.push(toolkitTag(toTag('toolkit'), runs.length, { expanded: verbose }));
          runs.push(run);
        }
        run = [];
      }
      if (deferred.length) {
        segments.push(...deferred);
        deferred = [];
      }
      for (const { block, index } of pendingSynthetic) {
        const rendered = blockToMarkdown(message, block, { getObjectLabel, getObjectIcon, toTag, expanded: verbose });
        if (!rendered) {
          continue;
        }
        pushTokens([block]);
        if (verbose && !isPrompt(message) && !isHostRow(message)) {
          segments.push(blockInfoTag(toTag('blockinfo'), block, infoOf(index)));
        }
        segments.push(rendered);
      }
      pendingSynthetic = [];
    };

    for (const { block, index } of blocks) {
      if (block._tag === 'toolCall' || block._tag === 'toolResult') {
        pushRun(block, index);
        continue;
      }

      // A background tool's result arrives as the next turn's synthetic prompt; it is a result, so it
      // joins the tool panel rather than reading as a prompt nobody typed.
      const recovered = isPrompt(message) ? undefined : recoveredToolResult(block);
      if (recovered) {
        pushRun(recovered, index);
        continue;
      }

      if (!isPrompt(message) && block._tag === 'text' && block.disposition === 'synthetic') {
        if (block.text.trim().length || block.pending) {
          pendingSynthetic.push({ block, index });
        }
        continue;
      }

      // Status and reasoning narrate the run they sit in, and a run of narration alone is still one
      // step the reader took in: emitted as their own widgets they split what happened between two
      // sentences of prose into a row per block.
      if (block._tag === 'status' || block._tag === 'reasoning') {
        // A block with no prose renders no row, and opening a run on one would reserve a panel with
        // nothing in it.
        if (narrationText(block).length) {
          pushRun(block, index);
        }
        continue;
      }

      // Stats belong to their own widget, not the tool panel — but they arrive mid-run, so they
      // must not flush it either, or a run becomes one panel per call again.
      if (block._tag === 'stats') {
        const rendered = blockToMarkdown(message, block, { getObjectLabel, getObjectIcon, toTag });
        if (rendered) {
          deferred.push(rendered);
        }
        continue;
      }

      // Rendered BEFORE the flush: a block that renders to nothing must not end the run. The
      // runtime interleaves empty text blocks with tool calls, and flushing on one split a single
      // run into a panel per call with nothing visible between them.
      const rendered = blockToMarkdown(message, block, { getObjectLabel, getObjectIcon, toTag, expanded: verbose });
      if (!rendered) {
        continue;
      }

      flushRun();
      // Chips flow on one line, so a label between them would break the row.
      if (block._tag !== 'suggestion') {
        pushTokens([block]);
        if (verbose && !isPrompt(message) && !isHostRow(message)) {
          segments.push(blockInfoTag(toTag('blockinfo'), block, infoOf(index)));
        }
      }
      segments.push(rendered);
    }
    flushRun();

    // A run of suggestions joins on one line so the chips flow; everything else is separated by a
    // blank line so it parses as its own markdown block. No separator character between chips,
    // because `break-spaces` does not hang a space at a line break — it would indent the next row.
    const suggestion = `<${toTag('suggestion')}`;
    const text = segments
      .reduce<string[]>((parts, segment) => {
        const previous = parts[parts.length - 1];
        if (previous?.startsWith(suggestion) && segment.startsWith(suggestion)) {
          parts[parts.length - 1] = `${previous}${segment}`;
        } else {
          parts.push(segment);
        }
        return parts;
      }, [])
      .join('\n\n');

    // Debug shows a lane's tag as text, and a name that a reader sees can be written into a message. The tag of an
    // error is still drawn there.
    const shown = viewType === 'debug' && !isErrorRow(message) ? toPlainTags(text) : text;
    return { kind: 'markdown', text: shown, ...(runs.length ? { data: runs } : {}) };
  };
};

const identity: ToTag = (name) => name;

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

/** A text block the model wrote as prose, which reads on from the text block before it. */
const isProse = (block: ContentBlock.Any): block is ContentBlock.Text =>
  block._tag === 'text' && block.disposition !== 'synthetic';

const blockToMarkdown = (
  message: Message.Message,
  block: ContentBlock.Any,
  {
    getObjectLabel,
    getObjectIcon,
    toTag,
    expanded = false,
  }: Required<Pick<CreateRendererOptions, 'getObjectLabel' | 'toTag'>> &
    Pick<CreateRendererOptions, 'getObjectIcon'> & { expanded?: boolean },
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
        return isPrompt(message) ? undefined : tag(toTag('synthetic'), block.text, block, { expanded });
      }
      if (message.sender.role === 'user') {
        return tag(toTag('prompt'), block.text, block, { escape: mentionNames });
      }
      // An error row's payload is JSON, which a label put in place of a URI could break.
      return isErrorRow(message) ? block.text : linkBareObjectUris(block.text, getObjectLabel).trim() || undefined;
    }

    case 'summary':
      return tag(toTag('summary'), block.content, block, { expanded });

    case 'suggestion':
      return block.pending ? undefined : tag(toTag('suggestion'), block.text, block);

    case 'select':
      return block.pending || !block.options.length
        ? undefined
        : `<${toTag('select')}>${block.options.map((option) => `<option>${escapeXml(option)}</option>`).join('')}</${toTag('select')}>`;

    case 'reference': {
      if (block.pending) {
        return undefined;
      }
      const uri = block.reference.uri;
      const icon = getObjectIcon?.(uri);
      const iconAttribute = icon ? ` icon="${escapeAttribute(icon)}"` : '';
      return `<${toTag('reference')} ref="${escapeAttribute(uri.toString())}"${iconAttribute}>${escapeXml(getObjectLabel(uri))}</${toTag('reference')}>`;
    }

    case 'stats':
      // Only meaningful inside a tool run (grouped by the caller); bare stats render nothing.
      return undefined;

    case 'request':
      // The card answers on behalf of this message, so it carries the message's id.
      return `<${toTag('request')} message="${escapeAttribute(message.id)}">${escapeXml(JSON.stringify(block))}</${toTag('request')}>`;

    case 'surface':
      return block.pending
        ? undefined
        : `<${toTag('surface')} role="${escapeAttribute(block.role)}">${escapeXml(JSON.stringify(block.data ?? {}))}</${toTag('surface')}>`;

    default:
      // Nothing renders blank: an unknown block is shown as what it is.
      return tag(toTag('json'), JSON.stringify(block), block, { expanded });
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

/** Tells a collapsible widget to open by default. */
const EXPANDED = ' expanded="true"';

/**
 * The line above an answer block. A block still streaming gets an empty one that stays the same until it ends: a tag
 * rewritten per chunk is an edit above the text, which would land each chunk at once instead of typing it.
 */
const blockInfoTag = (name: string, block: ContentBlock.Any, { created, duration }: BlockInfo): string => {
  if (block.pending) {
    return `<${name}/>`;
  }
  const attributes = Object.entries({ tokens: estimateBlockTokens(block), duration, created }).flatMap(
    ([name, value]) => (value === undefined ? [] : [`${name}="${escapeAttribute(String(value))}"`]),
  );
  return `<${name} ${attributes.join(' ')}/>`;
};

/**
 * A run of tool blocks as one tag that names the run by its index in the content's `data`: a run's payloads reach
 * megabytes, and in the document the markdown parser would read every character of them.
 */
const toolkitTag = (name: string, run: number, { expanded = false }: { expanded?: boolean } = {}): string =>
  `<${name} data="${run}"${expanded ? EXPANDED : ''}></${name}>`;

/** The run as text for the debug view, in one fenced block so the markdown parser renders it as code. */
const toolkitSource = (name: string, blocks: readonly ToolkitBlock[]): string => {
  const pending = blocks.some((block) => block.pending);
  const json = JSON.stringify(blocks, expandJsonStrings, 2);
  return `\`\`\`json\n<${name}${pending ? ' pending="true"' : ''}>\n${json}\n</${name}>\n\`\`\``;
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
  { escape = escapeXml, expanded = false }: { escape?: (raw: string) => string; expanded?: boolean } = {},
): string => {
  const text = escape(content.replace(/\n\n+/g, ' ').trim());
  if (!text.length && !block.pending) {
    return '';
  }

  const open = `<${name}${expanded ? EXPANDED : ''}>`;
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
/** An error's title, a line of its message and its actions. */
const ERROR_ROW_HEIGHT = 130;

/**
 * What a row will measure, from the message alone. Rough on purpose — its only job is to be close
 * enough that measuring the row does not move the rows below it.
 */
export const estimateRow = (message: Message.Message): number => {
  if (isErrorRow(message)) {
    // The payload's length says nothing about its height.
    return ERROR_ROW_HEIGHT;
  }
  let height = ROW_CHROME;
  for (const block of message.blocks) {
    switch (block._tag) {
      case 'text': {
        if (block.disposition === 'synthetic') {
          // Rendered by the chrome as a collapsed context panel, not as text.
          height += PANEL_HEIGHT;
          break;
        }
        if (block.text.startsWith(`<${LANE_TAG}>`)) {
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

/** The line above a block in the verbose view, and the separator where a turn begins. */
const INFO_HEIGHT = 24;
const TURN_HEIGHT = 32;
/** A row of an open tool run, the caption of a payload in it, and a line of the payload. */
const TOOL_ROW_HEIGHT = 34;
const TOOL_CAPTION_HEIGHT = 28;
const TOOL_LINE_HEIGHT = 16;

const textHeight = (text: string): number =>
  text.split('\n').reduce((height, line) => height + Math.max(1, Math.ceil(line.length / LINE_CHARS)) * LINE_HEIGHT, 0);

const payloadHeight = (payload: unknown): number =>
  TOOL_CAPTION_HEIGHT +
  countPayloadLines(typeof payload === 'string' ? (safeParseJson(payload) ?? payload) : payload) * TOOL_LINE_HEIGHT;

/** What {@link estimateRow} leaves out: in the verbose view every panel is open and blocks and turns carry a line. */
export const estimateVerboseRow = (message: Message.Message): number => {
  const prompt = isPrompt(message);
  let height = estimateRow(message) + (prompt ? INFO_HEIGHT + TURN_HEIGHT : 0);
  if (isHostRow(message)) {
    return height;
  }
  for (const block of message.blocks) {
    switch (block._tag) {
      case 'text':
        height += (block.disposition === 'synthetic' ? textHeight(block.text) : 0) + (prompt ? 0 : INFO_HEIGHT);
        break;
      case 'toolCall':
        height += TOOL_ROW_HEIGHT + payloadHeight(block.input);
        break;
      case 'toolResult':
        height += payloadHeight(block.error ?? block.result);
        break;
      case 'reasoning':
        height += TOOL_ROW_HEIGHT + textHeight(narrationText(block));
        break;
      case 'summary':
        height += INFO_HEIGHT + textHeight(block.content);
        break;
      default:
        break;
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
