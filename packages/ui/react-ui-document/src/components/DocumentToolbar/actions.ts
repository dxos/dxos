//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import { Command, type Menu, selectedTextblocks } from 'wordgard/command';
import { type Schema } from 'wordgard/doc';
import { type Wordgard } from 'wordgard/editor';
import { history, redoButton, undoButton } from 'wordgard/history';
import {
  blockquote,
  bulletList,
  code,
  codeBlock,
  emphasis,
  heading,
  image,
  link,
  orderedList,
  paragraph,
  strikethrough,
  strong,
  underline,
} from 'wordgard/schema';
import { GardSelection, type GardState } from 'wordgard/state';
import { addColumn, addRow, deleteColumn, deleteRow, mergeCells, splitCell, toggleHeaderCell } from 'wordgard/table';
import {
  Blockquote,
  BulletList,
  Code,
  CodeBlock,
  Emphasis,
  Heading,
  Image,
  Link,
  OrderedList,
  Paragraph,
  Strikethrough,
  Strong,
  Table,
  Underline,
} from 'wordgard/types';

import {
  type ActionGraphProps,
  type ActionGroupBuilderFn,
  MenuBuilder,
  TOOLBAR_OVERFLOW_ID,
  type ToolbarMenuActionGroupProperties,
} from '@dxos/react-ui-menu';
import { type Label } from '@dxos/ui-types';

import { translationKey } from '#translations';

import { canSearch, createCommentCommand, insertTable, openSearch } from '../../extensions/index.ts';

/** What the toolbar reflects: the latest editor state, published by the view on every update. */
export type DocumentToolbarState = {
  state?: GardState;
  editable?: boolean;
};

export type DocumentToolbarFeatures = Partial<{
  /** Offer to comment on the selection (default false); for an editor with `comments()`. */
  showComment: boolean;
  showBlocks: boolean;
  /** Offer the inline marks: all of them, or those listed. */
  showFormatting: boolean | readonly DocumentFormat[];
  showLists: boolean;
  showTables: boolean;
  showImage: boolean;
  showHistory: boolean;
  /** Offer search, in an editor with `search()`. */
  showSearch: boolean;
}>;

export type DocumentToolbarActionsProps = {
  state: Atom.Atom<DocumentToolbarState>;
  getEditor: () => Wordgard | undefined;
} & DocumentToolbarFeatures;

/** A schema element a button acts on; the button is offered only when the schema includes it. */
type SchemaElement = Parameters<Schema['has']>[0];

type ButtonItem = {
  id: string;
  button: Menu.Button;
  icon: string;
  element: SchemaElement;
  /** Overrides the button's own predicate. */
  enable?: (state: GardState) => boolean;
  /** Undoes the button from a toggle, for a button that only sets its style. */
  unset?: Menu.Button;
};

const blockItems: ButtonItem[] = [
  { id: 'paragraph', button: paragraph.button, element: Paragraph, icon: 'ph--paragraph--regular' },
  { id: 'heading1', button: heading.button1, element: Heading, icon: 'ph--text-h-one--regular' },
  { id: 'heading2', button: heading.button2, element: Heading, icon: 'ph--text-h-two--regular' },
  { id: 'heading3', button: heading.button3, element: Heading, icon: 'ph--text-h-three--regular' },
  { id: 'codeblock', button: codeBlock.button, element: CodeBlock, icon: 'ph--code-block--regular' },
];

/** The inline marks a toolbar offers. */
export type DocumentFormat = 'strong' | 'emphasis' | 'underline' | 'strikethrough' | 'code' | 'link';

const formattingItems: (ButtonItem & { id: DocumentFormat })[] = [
  { id: 'strong', button: strong.button, element: Strong, icon: 'ph--text-b--regular' },
  { id: 'emphasis', button: emphasis.button, element: Emphasis, icon: 'ph--text-italic--regular' },
  { id: 'underline', button: underline.button, element: Underline, icon: 'ph--text-underline--regular' },
  {
    id: 'strikethrough',
    button: strikethrough.button,
    element: Strikethrough,
    icon: 'ph--text-strikethrough--regular',
  },
  { id: 'code', button: code.button, element: Code, icon: 'ph--code--regular' },
  // The link popover (see `dialogs`) also edits the link at the caret, or inserts one, so it needs no selection.
  { id: 'link', button: link.button, element: Link, icon: 'ph--link--regular', enable: () => true },
];

const listItems: ButtonItem[] = [
  { id: 'bullet', button: bulletList.toggleButton, element: BulletList, icon: 'ph--list-bullets--regular' },
  { id: 'ordered', button: orderedList.toggleButton, element: OrderedList, icon: 'ph--list-numbers--regular' },
  { id: 'blockquote', button: blockquote.button, element: Blockquote, icon: 'ph--quotes--regular' },
  {
    id: 'codeblock',
    button: codeBlock.button,
    element: CodeBlock,
    icon: 'ph--code-block--regular',
    unset: paragraph.button,
  },
];

type TableCommand = {
  id: string;
  icon: string;
  enabled: (state: GardState) => boolean;
  command: Command.Bound;
};

const tableCommand = <Param>(id: string, icon: string, command: Command.Pure<Param>, param: Param): TableCommand => ({
  id,
  icon,
  enabled: (state) => command({ state }, param) !== false,
  command: Command.bind(command, param),
});

const tableCommands: TableCommand[] = [
  tableCommand('add-row', 'ph--rows-plus-bottom--regular', addRow, 'after'),
  tableCommand('add-column', 'ph--columns-plus-right--regular', addColumn, 'after'),
  tableCommand('delete-row', 'ph--trash--regular', deleteRow, null),
  tableCommand('delete-column', 'ph--trash--regular', deleteColumn, null),
  tableCommand('merge', 'ph--arrows-in-line-horizontal--regular', mergeCells, null),
  tableCommand('split', 'ph--arrows-out-line-horizontal--regular', splitCell, null),
  tableCommand('header', 'ph--table--regular', toggleHeaderCell, null),
];

/**
 * Whether a mark toggle's state applies: Wordgard's mark predicates are vacuously true for a selected node (an image),
 * which has no text. The caret beside a table still holds the marks stored on it, so it is not excluded.
 */
const selectsMarks = (state: GardState): boolean => !(state.selection instanceof GardSelection.Node);

/**
 * Whether a list or block toggle's state applies: Wordgard's list predicates are vacuously true for a selection with no
 * textblock, such as a selected node or the caret beside a table.
 */
const selectsText = (state: GardState): boolean => selectsMarks(state) && selectedTextblocks(state).length > 0;

/** Evaluates a Wordgard menu button against a state; it is present when the configuration supports it. */
const inspect = (button: Menu.Button, state: GardState | undefined, supported: boolean, enable = button.enable) => {
  const present = !!state && supported && (button.select?.(state) ?? true);
  return {
    present,
    enabled: present && !!state && (enable?.(state) ?? true),
    active: present && !!state && (button.active?.(state) ?? false),
  };
};

/** Runs a command with the focus back in the text the toolbar acted on. */
const run = (getEditor: () => Wordgard | undefined, command: Command.Bound | Command) => {
  const editor = getEditor();
  if (editor) {
    // Focused first: focusing with a restyled block still unflushed reads the caret back from the DOM, at the block's start.
    editor.focus();
    Command.dispatch(editor, command);
  }
};

/** As `run`, from a dropdown item: the menu refocuses its trigger in a microtask after a select, so focus after it. */
const runFromMenu = (getEditor: () => Wordgard | undefined, command: Command.Bound | Command) => {
  run(getEditor, command);
  setTimeout(() => getEditor()?.focus());
};

const label = (key: string): Label => [key, { ns: translationKey }];

/**
 * The toolbar's action graph. Commands and their active/enabled predicates come from Wordgard's own
 * menu buttons; only icons and labels are ours.
 */
export const createDocumentToolbarActions = ({
  state: stateAtom,
  getEditor,
  showComment = false,
  showBlocks = true,
  showFormatting = true,
  showLists = true,
  showTables = true,
  showImage = true,
  showHistory = true,
  showSearch = true,
}: DocumentToolbarActionsProps): Atom.Atom<ActionGraphProps> =>
  Atom.make((get) => {
    const { state, editable = true } = get(stateAtom);
    const has = (element: SchemaElement) => !!state?.schema.has(element);
    const hasHistory = state?.field(history.field, false) !== undefined;
    const disabled = !editable;

    const addComment: ActionGroupBuilderFn = (builder) => {
      builder.separator('line').action(
        'comment',
        {
          label: label('comment.label'),
          icon: 'ph--chat-text--regular',
          iconOnly: true,
          disabled,
          testId: 'document.toolbar.comment',
        },
        () => {
          const editor = getEditor();
          if (editor) {
            createCommentCommand(editor);
          }
        },
      );
    };

    const addBlocks: ActionGroupBuilderFn = (builder) => {
      const items = blockItems.map((item) => ({ ...item, ...inspect(item.button, state, has(item.element)) }));
      const present = items.filter((item) => item.present);
      if (present.length === 0) {
        return;
      }
      const value = present.find((item) => item.active)?.id ?? '';
      builder.group(
        'block',
        {
          label: label('block.label'),
          icon: present.find((item) => item.active)?.icon ?? 'ph--paragraph--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          applyActive: true,
          selectCardinality: 'single',
          value,
          disabled,
          testId: 'document.toolbar.block',
        } satisfies ToolbarMenuActionGroupProperties,
        (group) => {
          for (const item of present) {
            group.action(
              // Prefixed, since the toolbar has a code block toggle too and action ids are unique.
              `block--${item.id}`,
              {
                label: label(`block.${item.id}.label`),
                icon: item.icon,
                checked: item.active,
                disabled: disabled || !item.enabled,
              },
              () => runFromMenu(getEditor, item.button.run),
            );
          }
        },
      );
    };

    const addToggles =
      (
        id: string,
        items: ButtonItem[],
        cardinality: 'single' | 'multiple',
        applies: (state: GardState) => boolean,
      ): ActionGroupBuilderFn =>
      (builder) => {
        const textSelected = !!state && applies(state);
        const inspected = items.map((item) => {
          const inspected = inspect(item.button, state, has(item.element), item.enable);
          return { ...item, ...inspected, active: textSelected && inspected.active };
        });
        const present = inspected.filter((item) => item.present);
        if (present.length === 0) {
          return;
        }
        const active = present.filter((item) => item.active).map((item) => item.id);
        builder.group(
          id,
          {
            label: label(`${id}.label`),
            iconOnly: true,
            variant: 'toggleGroup',
            ...(cardinality === 'single'
              ? { selectCardinality: 'single' as const, value: active[0] ?? '' }
              : { selectCardinality: 'multiple' as const, value: active }),
            disabled,
          },
          (group) => {
            for (const item of present) {
              group.action(
                item.id,
                {
                  label: label(`${id}.${item.id}.label`),
                  icon: item.icon,
                  checked: item.active,
                  disabled: disabled || !item.enabled,
                  testId: `document.toolbar.${item.id}`,
                },
                () => run(getEditor, (item.active && item.unset ? item.unset : item.button).run),
              );
            }
          },
        );
      };

    const addTables: ActionGroupBuilderFn = (builder) => {
      if (!state?.schema.has(Table)) {
        return;
      }
      // Only a table drawn by Wordgard holds the selection; one drawn by the grid editor has a toolbar of its own.
      const commands = tableCommands.map((command) => ({ ...command, enabled: command.enabled(state) }));
      if (!commands.some(({ enabled }) => enabled)) {
        builder.action(
          'table',
          {
            label: label('table.insert.label'),
            icon: 'ph--table--regular',
            iconOnly: true,
            disabled,
            testId: 'document.toolbar.table',
          },
          () => {
            const editor = getEditor();
            if (editor) {
              insertTable(editor);
            }
          },
        );
        return;
      }
      builder.group(
        'table',
        {
          label: label('table.label'),
          icon: 'ph--table--regular',
          iconOnly: true,
          variant: 'dropdownMenu',
          disabled,
          testId: 'document.toolbar.table',
        } satisfies ToolbarMenuActionGroupProperties,
        (group) => {
          for (const command of commands) {
            group.action(
              command.id,
              {
                label: label(`table.${command.id}.label`),
                icon: command.icon,
                disabled: disabled || !command.enabled,
              },
              () => run(getEditor, command.command),
            );
          }
        },
      );
    };

    const addImage: ActionGroupBuilderFn = (builder) => {
      const { present, enabled } = inspect(image.button, state, has(Image));
      if (present) {
        builder.action(
          'image',
          {
            label: label('image.label'),
            icon: 'ph--image--regular',
            iconOnly: true,
            disabled: disabled || !enabled,
            testId: 'document.toolbar.image',
          },
          () => run(getEditor, image.button.run),
        );
      }
    };

    const addHistory: ActionGroupBuilderFn = (builder) => {
      for (const [id, button, icon] of [
        ['undo', undoButton, 'ph--arrow-counter-clockwise--regular'],
        ['redo', redoButton, 'ph--arrow-clockwise--regular'],
      ] as const) {
        const { present, enabled } = inspect(button, state, hasHistory);
        if (present) {
          builder.action(
            id,
            {
              label: label(`${id}.label`),
              icon,
              iconOnly: true,
              disabled: disabled || !enabled,
              testId: `document.toolbar.${id}`,
            },
            () => run(getEditor, button.run),
          );
        }
      }
    };

    const addSearch: ActionGroupBuilderFn = (builder) => {
      if (state && canSearch(state)) {
        // Reads the document only, so a read-only one offers it too.
        builder.action(
          'search',
          {
            label: label('search.label'),
            icon: 'ph--magnifying-glass--regular',
            iconOnly: true,
            testId: 'document.toolbar.search',
          },
          () => {
            const editor = getEditor();
            if (editor) {
              openSearch(editor);
            }
          },
        );
      }
    };

    const formats = Array.isArray(showFormatting)
      ? formattingItems.filter(({ id }) => showFormatting.includes(id))
      : formattingItems;

    return MenuBuilder.make()
      .subgraph(showBlocks && addBlocks)
      .subgraph(showFormatting && addToggles('formatting', formats, 'multiple', selectsMarks))
      .subgraph(showLists && addToggles('list', listItems, 'single', selectsText))
      .subgraph(showTables && addTables)
      .subgraph(showImage && addImage)
      .subgraph(showComment && addComment)
      .separator('gap')
      .subgraph(showHistory && addHistory)
      .subgraph(showSearch && addSearch)
      .menu(TOOLBAR_OVERFLOW_ID, () => {})
      .build();
  });
