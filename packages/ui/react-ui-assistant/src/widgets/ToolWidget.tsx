//
// Copyright 2025 DXOS.org
//

import React, { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { type TogglePanelRootProps } from '@dxos/react-ui-components';
import { JsonHighlighter, SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Accordion from '@dxos/react-ui/Accordion';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';
import { type ContentBlock } from '@dxos/types';
import { type WidgetProps, getXmlTextChild } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';
import { parsePartialJson, safeParseJson } from '@dxos/util';

import { BACKGROUND_TOOL, type ToolkitBlock } from '../renderer.ts';
import { estimateBlockTokens } from '../tokens.ts';
import { translationKey } from '../translations.ts';
import { BlockInfoLine } from './BlockInfoWidget.tsx';
import { PANEL_FRAME, WidgetPanel, WidgetPanelRow } from './WidgetPanel.tsx';

export type ToolWidgetProps = WidgetProps<{
  /** `true` on a tag the verbose view emits: the panel and its rows start open. */
  expanded?: string;
  /** A host's slot at the end of each call's row (its cost, say), keyed by the call's id. */
  renderCallAspect?: (toolCallId: string) => ReactNode;
  /** A host's slot at the end of a run's header, keyed by the ids of the run's calls (their total cost, say). */
  renderRunAspect?: (toolCallIds: readonly string[]) => ReactNode;
}>;

/**
 * A run of tool blocks as one collapsible panel with a row per call. The `<toolkit>` tag carries
 * the run as JSON — the item is rebuilt from its message alone, so there is no widget-state side
 * channel to accumulate blocks through.
 */
export const ToolWidget = ({ view, children, renderCallAspect, renderRunAspect, expanded }: ToolWidgetProps) => {
  const blocks = useMemo<ToolkitBlock[]>(() => {
    const parsed = safeParseJson(getXmlTextChild(children ?? []) ?? '');
    return Array.isArray(parsed) ? (parsed as ToolkitBlock[]) : [];
  }, [children]);

  const entries = useMemo(() => toEntries(blocks), [blocks]);

  // CodeMirror measures the block as the portal mounts, before the panel has settled to its
  // collapsed height — leaving the heightmap taller than the row and the editor scrolling behind it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => view?.requestMeasure());
    return () => cancelAnimationFrame(frame);
  }, [view, entries.length]);

  const handleChangeOpen = useCallback(() => {
    setTimeout(() => {
      // Measure after animation.
      view?.requestMeasure();
    }, 1_000);
  }, [view]);

  // Ignore if empty.
  if (!entries.length) {
    return null;
  }

  return (
    <ToolPanel
      entries={entries}
      renderCallAspect={renderCallAspect}
      renderRunAspect={renderRunAspect}
      onChangeOpen={handleChangeOpen}
      expanded={expanded === 'true'}
    />
  );
};

/**
 * One row of the run: a call and everything that came back for it, or a status or reasoning block
 * narrating it — a run that never reaches a call is narration alone.
 *
 * The runtime delivers a call, its result and its stats as separate blocks, but a reader thinks in
 * calls — so the result folds into the call it answers rather than becoming a sibling row. Status
 * and reasoning join the same list because they narrate the same run: emitted as their own widgets
 * they broke a run into a panel per call.
 */
export type ToolEntry = {
  id: string;
  kind: 'call' | 'status' | 'reasoning';
  /** Present tense while the call is unanswered, which is what the summary advertises. */
  active: boolean;
  title: string;
  icon: string;
  /** A background tool's result, recovered without the call it answers; named by {@link entryLabel}. */
  background?: boolean;
  /** Prose of a status or reasoning row; a call carries its payload in the fields below. */
  text?: string;
  error?: unknown;
  input?: unknown;
  result?: unknown;
  /** What the row's blocks took, in the verbose view. */
  info?: ToolEntryInfo;
};

export type ToolEntryInfo = {
  /** Estimated tokens of the row's blocks together. */
  tokens: number;
  /** When the row's first block was written. */
  created: string;
  /** Milliseconds a row that is no call took. */
  duration?: number;
  /** Milliseconds the model took to write the call. */
  modelDuration?: number;
  /** Milliseconds the call ran before it answered; absent while it runs, and where its result cannot be timed. */
  executionDuration?: number;
};

/** `info` with `block` added to it; unchanged for a block that carries none. */
const addInfo = (info: ToolEntryInfo | undefined, block: ToolkitBlock): Pick<ToolEntry, 'info'> => {
  if (!block.info) {
    return info ? { info } : {};
  }
  const { created, duration } = block.info;
  const timing =
    block._tag === 'toolCall' ? 'modelDuration' : block._tag === 'toolResult' ? 'executionDuration' : 'duration';
  return {
    info: {
      ...info,
      tokens: (info?.tokens ?? 0) + estimateBlockTokens(block),
      created: info?.created ?? created,
      ...(duration !== undefined ? { [timing]: duration } : {}),
    },
  };
};

const TOOL_ICON = 'ph--wrench--regular';
const STATUS_ICON = 'ph--info--regular';
const REASONING_ICON = 'ph--brain--regular';

/**
 * The call's display label where its producer supplied one (a code-mode `eval`), else the operation's
 * human-readable name; the raw tool name is the fallback for inline toolkit and MCP tools, which have
 * no operation behind them.
 */
const callTitle = (block: ContentBlock.ToolCall): string =>
  block.displayName ?? block.operationName ?? block.name ?? 'Tool';

/**
 * Groups a run's blocks by row.
 *
 * Calls are keyed on `toolCallId` where the transport supplies one, and a result answers the call with
 * its id; a result without one answers the most recent unanswered call, the order the runtime emits them in.
 */
export const toEntries = (blocks: readonly ToolkitBlock[]): ToolEntry[] => {
  const entries: ToolEntry[] = [];
  const indexById = new Map<string, number>();

  const pending = (): ToolEntry | undefined => {
    for (let index = entries.length - 1; index >= 0; index--) {
      if (entries[index].kind === 'call' && entries[index].active) {
        return entries[index];
      }
    }
    return undefined;
  };

  for (const block of blocks) {
    switch (block._tag) {
      case 'toolCall': {
        const existing = block.toolCallId !== undefined ? indexById.get(block.toolCallId) : undefined;
        const entry: ToolEntry = {
          id: block.toolCallId ?? `call-${entries.length}`,
          kind: 'call',
          active: true,
          title: callTitle(block),
          icon: block.displayIcon ?? block.operationIcon ?? TOOL_ICON,
          // Parsed as a prefix: a call still streaming has unterminated JSON, and its `code` should read as code already.
          input: parsePartialJson(block.input) ?? (block.input || undefined),
          ...addInfo(undefined, block),
        };
        if (existing !== undefined) {
          entries[existing] = { ...entries[existing], ...entry };
        } else {
          if (block.toolCallId !== undefined) {
            indexById.set(block.toolCallId, entries.length);
          }
          entries.push(entry);
        }
        break;
      }

      case 'toolResult': {
        // A background tool's result answers a call from an earlier turn, so it stands as its own row
        // rather than answering whichever call in this run is still unanswered. A pid reported again
        // replaces its earlier row: the latest report is the outcome.
        let entry: ToolEntry | undefined;
        if (block.name === BACKGROUND_TOOL) {
          const id = `background-${block.toolCallId}`;
          entry = { id, kind: 'call', active: false, background: true, title: '', icon: TOOL_ICON };
          // Replaced in place, not moved: `indexById` holds positions of the calls after it.
          const previous = entries.findIndex((existing) => existing.id === id);
          if (previous === -1) {
            entries.push(entry);
          } else {
            entries[previous] = entry;
          }
        } else {
          const index = block.toolCallId === undefined ? undefined : indexById.get(block.toolCallId);
          entry = index === undefined ? pending() : entries[index];
        }
        if (!entry) {
          break;
        }
        entry.active = false;
        Object.assign(entry, addInfo(entry.info, block));
        // What the call turned out to do, which its result knows and its call could not (a code-mode `eval`'s services).
        if (block.displayName) {
          entry.title = block.displayName;
        }
        if (block.error) {
          entry.error = block.error;
        } else {
          entry.result =
            typeof block.result === 'string' ? (safeParseJson(block.result) ?? block.result) : block.result;
        }
        break;
      }

      case 'status': {
        const text = block.statusText?.trim();
        if (!text) {
          break;
        }
        entries.push({
          id: `status-${entries.length}`,
          kind: 'status',
          active: block.pending === true,
          title: text,
          icon: STATUS_ICON,
          ...addInfo(undefined, block),
        });
        break;
      }

      case 'reasoning': {
        const text = (block.reasoningText ?? block.redactedText ?? '').trim();
        if (!text) {
          break;
        }
        entries.push({
          id: `reasoning-${entries.length}`,
          kind: 'reasoning',
          active: block.pending === true,
          // Named by {@link entryLabel}; the prose is what the row opens onto.
          title: '',
          icon: REASONING_ICON,
          text,
          ...addInfo(undefined, block),
        });
        break;
      }
    }
  }

  return entries;
};

type ToolPanelProps = {
  entries: ToolEntry[];
  /** Opens the panel and every row of it, and shows each row's info. */
  expanded: boolean;
} & Pick<ToolWidgetProps, 'renderCallAspect' | 'renderRunAspect'> &
  Pick<TogglePanelRootProps, 'onChangeOpen'>;

/** The host's aspect for a call row; status, reasoning and background rows answer no call of this run. */
const callAspect = (entry: ToolEntry, render: ToolWidgetProps['renderCallAspect']): ReactNode =>
  entry.kind === 'call' && !entry.background ? render?.(entry.id) : undefined;

/**
 * The row's own words. Reasoning names the kind instead of its prose: it runs to paragraphs, and a
 * truncated first line reads as a broken title rather than a summary.
 */
const entryLabel = (entry: ToolEntry, t: ReturnType<typeof Hooks.useTranslation>['t']): string =>
  entry.kind === 'reasoning' ? t('tool-thinking.label') : entry.background ? t('tool-background.label') : entry.title;

/** Whether the call was refused for want of a permission, which is a decision rather than a failure. */
const isDenied = (error: unknown): boolean => typeof error === 'string' && error.startsWith('OperationDeniedError');

/** How a row that ended in an error reads: a denial is a warning, anything else an error. */
const errorTone = (error: unknown): 'error' | 'warning' | undefined =>
  error === undefined ? undefined : isDenied(error) ? 'warning' : 'error';

const toneText = (tone: 'error' | 'warning' | undefined): string | undefined =>
  tone === 'error' ? 'text-error-text' : tone === 'warning' ? 'text-warning-text' : undefined;

/** Whether the row carries anything an expansion could show. */
const hasDetail = (entry: ToolEntry): boolean =>
  entry.text !== undefined || entry.input !== undefined || entry.error !== undefined || entry.result !== undefined;

const ToolPanel = ({ entries, expanded, renderCallAspect, renderRunAspect, onChangeOpen }: ToolPanelProps) => {
  const { t } = Hooks.useTranslation(translationKey);

  const calls = entries.filter((entry) => entry.kind === 'call');
  const status = entries.filter((entry) => entry.kind === 'status').at(-1);
  const denied = calls.filter((call) => isDenied(call.error)).length;
  const failed = calls.filter((call) => call.error !== undefined && !isDenied(call.error)).length;

  // A lone row owns the panel itself: a summary above one row says the same thing twice, and the
  // outer disclosure is the one that opens onto its payload.
  const single = entries.length === 1 ? entries[0] : undefined;
  const singleCall = single?.kind === 'call' ? single : undefined;

  // Four shapes, in the order a reader needs them: a run that never reached a call, named by the
  // narration that is all it holds; the narration with the run's count behind it while a call is
  // still unanswered; a lone call's name; and otherwise the count.
  //
  // Narration leads only while the run is in flight. It says what the model is ABOUT to do, so on a
  // settled run it reads as a sentence stalled mid-step — and the count is what the reader wants
  // from a run that is over.
  const count = t('tool-run.label', { count: calls.length });
  const narrating = calls.length === 0 ? (status ?? entries[entries.length - 1]) : undefined;
  // Reasoning stands in for a missing status: a run whose only narration is thought still has
  // something to say about what it is doing, and the bare count says nothing.
  const reasoning = entries.filter((entry) => entry.kind === 'reasoning').at(-1);
  const running = calls.some((call) => call.active) ? (status ?? reasoning) : undefined;
  const header = narrating
    ? entryLabel(narrating, t)
    : running
      ? `${entryLabel(running, t)} · ${t('tool-run-suffix.label', { count: calls.length })}`
      : singleCall
        ? entryLabel(singleCall, t)
        : count;
  const icon = narrating?.icon ?? running?.icon ?? singleCall?.icon ?? TOOL_ICON;
  // The calls of this run a host can speak for: background rows answer calls of an earlier turn.
  const runCallIds = calls.filter((call) => !call.background).map((call) => call.id);

  // Nothing an expansion could show — a lone status, which is what a run looks like while the model
  // is still saying what it is about to do. A caret that reveals emptiness reads as a failure, so
  // the row stays plain prose until a call or a second line of narration joins it.
  if (single && !hasDetail(single)) {
    return (
      <WidgetPanelRow
        icon={icon}
        label={header}
        suffix={<EntryInfo entry={single} />}
        testId={`assistant.tool-${single.kind}`}
      />
    );
  }

  return (
    <WidgetPanel
      icon={icon}
      label={header}
      tone={errorTone(single?.error)}
      suffix={
        <>
          {denied > 0 && (
            <span className='shrink-0 text-warning-text'>· {t('tool-denied.label', { count: denied })}</span>
          )}
          {failed > 0 && (
            <span className='shrink-0 text-error-text'>· {t('tool-failed.label', { count: failed })}</span>
          )}
          {singleCall
            ? callAspect(singleCall, renderCallAspect)
            : runCallIds.length > 0 && renderRunAspect?.(runCallIds)}
          {single && <EntryInfo entry={single} />}
        </>
      }
      testId={singleCall ? 'assistant.tool-call' : 'assistant.tool-run'}
      onChangeOpen={onChangeOpen}
      // A thread is a column of these, nearly all left closed; building each payload at mount was
      // most of the cost of scrolling one into view.
      lazyMount
      defaultOpen={expanded}
    >
      {single ? (
        // Pads itself only here: inside the accordion the body already insets by `trim-sm`, and
        // padding twice pushed the copy button off the caret's column.
        <ToolCallDetail entry={single} classNames={mx(PANEL_FRAME, 'p-trim-sm')} />
      ) : (
        <ToolCallList entries={entries} expanded={expanded} renderCallAspect={renderCallAspect} onOpen={onChangeOpen} />
      )}
    </WidgetPanel>
  );
};

const EntryInfo = ({ entry: { info } }: { entry: ToolEntry }) =>
  info ? (
    <BlockInfoLine
      classNames='shrink-0'
      tokens={info.tokens}
      duration={info.duration}
      modelDuration={info.modelDuration}
      executionDuration={info.executionDuration}
      created={info.created}
    />
  ) : null;

type ToolCallListProps = {
  entries: ToolEntry[];
  expanded: boolean;
  onOpen?: (open: boolean) => void;
} & Pick<ToolWidgetProps, 'renderCallAspect'>;

/**
 * The run's rows as an accordion, so each opens onto its own payload and the machine supplies the
 * APG keymap the hand-rolled rows never had.
 *
 * Rows are collapsed by default: one that opened itself would change this item's height, and the
 * feed measures that height as the row mounts. An expanded list is the verbose view's, whose reader
 * asked for every row open and whose row estimate counts on it.
 */
const ToolCallList = ({ entries, expanded, renderCallAspect, onOpen }: ToolCallListProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const label = (entry: ToolEntry) => entryLabel(entry, t);

  // Which rows the reader toggled away from the default, rather than which are open: a row that arrives while the run
  // streams then takes the default, and one the reader closed stays closed.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(() => new Set());
  const open = openEntries(entries, toggled, expanded);
  const handleValueChange = (value: string[]) => {
    setToggled(new Set(entries.flatMap(({ id }) => (value.includes(id) === expanded ? [] : [id]))));
    onOpen?.(value.length > 0);
  };

  return (
    <Accordion.Root value={open} onValueChange={handleValueChange}>
      {entries.map((entry) => {
        // Nothing to open onto: a caret that reveals emptiness reads as a failure, so a row with
        // no payload is a disabled item — same frame and rhythm, no caret, no toggle.
        const detail = hasDetail(entry);
        return (
          <Accordion.Item key={entry.id} value={entry.id} disabled={!detail}>
            <Accordion.ItemTrigger
              icon={entry.icon}
              data-testid={`assistant.tool-${entry.kind}`}
              classNames={mx('text-sm', toneText(errorTone(entry.error)))}
            >
              {/* The icon wrappers are a control tall; the label centres on that line rather than its top. */}
              <span className='flex items-center gap-2 h-(--dx-control-sm) min-w-0'>
                <span className='truncate'>{label(entry)}</span>
                {callAspect(entry, renderCallAspect)}
                <EntryInfo entry={entry} />
              </span>
            </Accordion.ItemTrigger>
            {detail && (
              <Accordion.ItemContent classNames='px-2'>
                <ToolCallDetail entry={entry} />
              </Accordion.ItemContent>
            )}
          </Accordion.Item>
        );
      })}
    </Accordion.Root>
  );
};

/** The ids of the rows to show open: those the reader has not toggled when rows start open, else those they have. */
export const openEntries = (entries: readonly ToolEntry[], toggled: ReadonlySet<string>, expanded: boolean): string[] =>
  entries.flatMap(({ id }) => (toggled.has(id) === expanded ? [] : [id]));

/** What a row carries, in the order it happened. */
const ToolCallDetail = ({ entry, classNames }: { entry: ToolEntry; classNames?: string }) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    // `min-w-0` so a wide payload scrolls inside its own section rather than widening this column
    // and taking the summary row with it.
    <div className={mx('flex flex-col gap-1 min-w-0', classNames)}>
      {entry.text !== undefined && (
        <p className='text-sm text-fg-muted whitespace-pre-wrap px-1 py-trim-sm'>{entry.text}</p>
      )}
      {entry.input !== undefined && <ToolSection label={t('tool-input.label')} data={entry.input} />}
      {entry.error !== undefined && <ToolSection label={t('tool-error.label')} data={entry.error} />}
      {entry.result !== undefined && <ToolSection label={t('tool-result.label')} data={entry.result} />}
    </div>
  );
};

/** Longer than this, JSON rendering truncates a string, so a text field is shown as text instead. */
const MAX_JSON_STRING_LENGTH = 128;

const ToolSection = ({ label, data }: { label: string; data: unknown }) => (
  <div className='flex flex-col'>
    {/* No horizontal padding of its own: the containing body already insets by `trim-sm`, and a
        second inset here pushed the copy button off the column the disclosure carets sit in. */}
    <div className='flex items-center justify-between'>
      <span className='text-sm text-fg-muted'>{label}</span>
      {/* `-me-1` cancels the button's own trailing inset so its glyph centres on the same column as
        the disclosure caret rather than sitting a few pixels inside it. */}
      <SystemButton.Clipboard
        variant='ghost'
        size='sm'
        iconOnly
        classNames='-me-1'
        onCopy={() => JSON.stringify(data)}
      />
    </div>
    {multilineFields(data)?.map(([key, value], _, fields) => (
      <div key={key} className='flex flex-col'>
        {fields.length > 1 && <span className='text-xs text-fg-muted'>{key}</span>}
        <SyntaxHighlighter
          language={key === 'code' ? 'js' : 'text'}
          scroll='horizontal'
          classNames='text-xs bg-transparent'
        >
          {value}
        </SyntaxHighlighter>
      </div>
    )) ?? (
      <JsonHighlighter
        data={data}
        // Inline axis only: a long line scrolls here rather than carrying the summary row out of view,
        // while the block axis stays put so the disclosure's height ramp draws no vertical scrollbar.
        scroll='horizontal'
        classNames='text-xs bg-transparent'
        replacer={{ maxDepth: 3, maxArrayLen: 10, maxStringLen: MAX_JSON_STRING_LENGTH }}
      />
    )}
  </div>
);

/**
 * A string, or the entries of a record whose fields are all strings, when one spans lines or runs
 * long — a code-mode `eval`'s `code` and its printed output. JSON would escape every newline onto
 * one line and cut the string short, so these render as the text they are.
 */
const multilineFields = (data: unknown): [string, string][] | undefined => {
  if (typeof data === 'string') {
    return isMultiline(data) ? [['', data]] : undefined;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return undefined;
  }
  const entries = Object.entries(data);
  const strings = entries.flatMap(([key, value]): [string, string][] =>
    typeof value === 'string' ? [[key, value]] : [],
  );
  return strings.length > 0 && strings.length === entries.length && strings.some(([, value]) => isMultiline(value))
    ? strings
    : undefined;
};

const isMultiline = (value: string): boolean => value.includes('\n') || value.length > MAX_JSON_STRING_LENGTH;
