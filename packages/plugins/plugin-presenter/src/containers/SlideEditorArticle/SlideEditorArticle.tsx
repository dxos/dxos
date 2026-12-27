//
// Copyright 2026 DXOS.org
//

import { type EditorView, EditorView as NaturalEditorView, type ViewUpdate } from '@codemirror/view';
import { useAtomSet, useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj, Type } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { useObject } from '@dxos/echo-react';
import { EID } from '@dxos/keys';
import { useViewState, useViewStateActions } from '@dxos/react-ui-attention';
import { Editor, type EditorToolbarState, useEditorContext } from '@dxos/react-ui-editor';
import {
  type LayoutName,
  LAYOUTS,
  type SlideEdit,
  SNIPPETS,
  TemplateEditor,
  columnSnippet,
  frontmatterLayout,
  hasSlots,
  insertSnippet,
  nextSlot,
  notesEdit,
  parseSlide,
  setFrontmatter,
  slotBefore,
  surfaceSnippet,
  takesFrontmatter,
} from '@dxos/react-ui-slides';
import { slideMarkdown } from '@dxos/react-ui-slides/editor';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { type Text } from '@dxos/schema';
import { automerge, editorClassNames, formattingListener } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import {
  type BackgroundSettings,
  type SlideInsert,
  SlideToolbar,
  newSlideContent,
  useSlideInsertActions,
} from '#components';
import { type SlideSource, type StoredPage, keptTemplate, slideSourcesAtom, templatesAtom } from '#deck';
import { slideEditorSyncAtom, useKeptLayouts, useObjectOptions } from '#hooks';
import { DefaultTemplate, Presentation, PresenterOperation, SlideEditorViewState, SlideViewState } from '#types';

import { PresenterNamespace } from '../../namespace.ts';
import { SlideRegions } from '../SlidePreviewArticle/SlidePreview.tsx';
import { TemplatePage } from '../TemplateArticle/TemplateArticle.tsx';

export type SlideEditorArticleProps = AppSurface.ObjectArticleProps<Text.Text>;

/**
 * Edits one owned slide, as markdown or on the slide itself (a box per region of its page), with the slide tools and
 * the markdown formatting toolbar above. The markdown editor stays mounted on the slide too, hidden, so an edit made
 * in a box goes through it: one undo history whichever way the slide is edited.
 */
export const SlideEditorArticle = ({ role, subject, attendableId }: SlideEditorArticleProps) => {
  const { mode: chosen } = useViewState(SlideEditorViewState.aspect, SlideEditorViewState.CONTEXT);
  const presentation = Presentation.getPresentation(subject);
  // The mode is shared by every slide, and a slide with no presentation has no page to edit.
  const mode = chosen === 'template' && !presentation ? 'markdown' : chosen;
  useKeptLayouts(presentation);

  return (
    <Editor.Root>
      <Panel.Root role={role}>
        <Panel.Header>
          <SlideEditorToolbars subject={subject} attendableId={attendableId} mode={mode} />
        </Panel.Header>
        <Panel.Body classNames='flex flex-col'>
          <SlideEditorContent subject={subject} hidden={mode !== 'markdown'} />
          {mode === 'slide' && <SlideEditorRegions subject={subject} />}
          {mode === 'template' && presentation && (
            // Keyed by the slide, since the layout a copy was made from belongs to the slide that made it.
            <SlideEditorTemplate key={subject.id} subject={subject} presentation={presentation} />
          )}
        </Panel.Body>
      </Panel.Root>
    </Editor.Root>
  );
};

SlideEditorArticle.displayName = 'SlideEditorArticle';

type SlideEditorContentProps = Pick<SlideEditorArticleProps, 'subject'>;

type SlideEditorMarkdownProps = SlideEditorContentProps & { hidden?: boolean };

/** The markdown editor; publishes its cursor and applies the preview's selection requests. */
const SlideEditorContent = ({ subject, hidden }: SlideEditorMarkdownProps) => {
  const { t } = UiHooks.useTranslation(PresenterNamespace.key);
  const themeMode = UiHooks.useThemeMode();
  const registry = useContext(RegistryContext);
  const { controller, state: toolbarState } = useEditorContext('SlideEditorContent');
  const syncAtom = slideEditorSyncAtom(subject.id);
  const setSync = useAtomSet(syncAtom);
  const { select } = useAtomValue(syncAtom);

  const extensions = useMemo(
    () => [
      slideMarkdown({
        themeMode,
        describeLayout: (layout) => t(`layout.${layout}.label`),
        template: keptTemplate(registry, Presentation.getPresentation(subject)),
      }),
      automerge(Doc.createAccessor(subject, ['content'])),
      formattingListener((formatting: EditorToolbarState) =>
        registry.set(toolbarState, { ...registry.get(toolbarState), ...formatting }),
      ),
      NaturalEditorView.updateListener.of((update: ViewUpdate) => {
        if (update.selectionSet || update.docChanged) {
          const cursor = update.state.selection.main.head;
          setSync((sync) => (sync.cursor === cursor ? sync : { ...sync, cursor }));
        }
      }),
    ],
    [subject, themeMode, registry, toolbarState, setSync, t],
  );

  // Only a new request moves the cursor, so remounting the editor does not replay the last click.
  const handledSeq = useRef(select?.seq);
  useEffect(() => {
    const view = controller?.view;
    if (!view || !select || select.seq === handledSeq.current) {
      return;
    }
    handledSeq.current = select.seq;
    // A caret at the start of the source, not a range, so a click never sets up typing over the element.
    const anchor = Math.min(select.range[0], view.state.doc.length);
    view.dispatch({ selection: { anchor }, scrollIntoView: true });
    view.focus();
  }, [controller, select]);

  return <Editor.View classNames={mx(editorClassNames(), hidden && 'hidden')} extensions={extensions} />;
};

/**
 * The slide's regions under its markdown. An edit to a region is a change made through the markdown editor, so the
 * editor's own undo takes it back and its caret keeps its place.
 */
const SlideEditorRegions = ({ subject }: SlideEditorContentProps) => {
  const { controller } = useEditorContext('SlideEditorRegions');
  const handleChange = useCallback(
    (next: string) => {
      const view = controller?.view;
      if (!view) {
        return;
      }
      const current = view.state.doc.toString();
      const limit = Math.min(current.length, next.length);
      let from = 0;
      while (from < limit && current[from] === next[from]) {
        from++;
      }
      let kept = 0;
      while (kept < limit - from && current[current.length - 1 - kept] === next[next.length - 1 - kept]) {
        kept++;
      }
      if (from < current.length - kept || from < next.length - kept) {
        // Only what differs is replaced, so the caret and other people's carets stay where the text they are in stays.
        view.dispatch({ changes: { from, to: current.length - kept, insert: next.slice(from, next.length - kept) } });
      }
    },
    [controller],
  );

  // With the rulers' room, so the slide stays where its page is drawn in template mode.
  return <SlideRegions subject={subject} onChange={handleChange} followCursor={false} rulers />;
};

type SlideEditorTemplateProps = Pick<SlideEditorArticleProps, 'subject'> & {
  presentation: Presentation.Presentation;
};

/**
 * The page the slide is laid out on, in the page editor. A page the presentation keeps is edited in place, so every
 * slide on it follows; a layout's first edit adds a copy to the presentation and names it in the slide's `layout:`,
 * so this slide shows the edit and the deck's other slides keep the layout.
 */
const SlideEditorTemplate = ({ subject, presentation }: SlideEditorTemplateProps) => {
  const { t } = UiHooks.useTranslation(PresenterNamespace.key);
  const { controller } = useEditorContext('SlideEditorTemplate');
  const [content] = useObject(subject, 'content');
  const stored = useAtomValue(templatesAtom(presentation));
  const kept = Presentation.findTemplate(stored, frontmatterLayout(content ?? ''))?.id;
  const layout = useMemo(() => parseSlide(content ?? '').layout, [content]);
  // The copy made here, and the layout it was made from: its editor stays mounted, since a swap mid-drag drops the drag.
  const copied = useRef<{ id: string; layout: LayoutName }>(undefined);
  // Remounts the layout's editor once the slide stops naming its copy (the `layout:` edit undone), so the next edit
  // makes a copy the slide names rather than writing to one it no longer shows.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (copied.current && kept !== copied.current.id) {
      copied.current = undefined;
      setRound((round) => round + 1);
    }
  }, [kept]);
  // A layout's edit is written to a copy the slide's `layout:` then names, which frontmatter that takes no key cannot.
  const readOnly = kept === undefined && !takesFrontmatter(content ?? '');

  const page = useMemo(() => {
    if (kept && copied.current?.id === kept) {
      return DefaultTemplate.make(presentation, copied.current.layout);
    }
    const template = kept ? presentation.templates?.find((ref) => ref.target?.id === kept)?.target : undefined;
    return template ?? DefaultTemplate.make(presentation, layout);
  }, [presentation, kept, layout]);

  const handleCopy = useCallback(
    (template: Presentation.Template) => {
      copied.current = { id: template.id, layout };
      const view = controller?.view;
      if (view && takesFrontmatter(view.state.doc.toString())) {
        // Through the markdown editor, so its undo takes the slide back to the layout.
        const edit = setFrontmatter(view.state.doc.toString(), { layout: Presentation.layoutName(template, stored) });
        view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert } });
      }
    },
    [controller, layout, stored],
  );

  return (
    <TemplatePage key={round} subject={page} readOnly={readOnly} onCopy={handleCopy}>
      {/* Laid out as the slide's own editor is, toolbar over content, so the page stands where the slide does. */}
      <div className='relative flex flex-col size-full' data-testid='presenter.slide-editor.template'>
        <TemplateEditor.Toolbar />
        {readOnly && (
          <p className='px-2 py-1 text-sm text-description' data-testid='presenter.slide-editor.template-read-only'>
            {t('template-read-only.message')}
          </p>
        )}
        <TemplateEditor.Content />
      </div>
    </TemplatePage>
  );
};

export type SlideEditorToolbarsProps = Pick<SlideEditorArticleProps, 'subject' | 'attendableId'> & {
  mode: SlideEditorViewState.EditorMode;
};

/** The slide toolbar above the markdown formatting toolbar, whose insert group takes the slide's editing actions. */
export const SlideEditorToolbars = ({ subject, attendableId, mode }: SlideEditorToolbarsProps) => {
  const { controller } = useEditorContext('SlideEditorToolbars');
  const view = controller?.view ?? undefined;
  const [content] = useObject(subject, 'content');
  const parsed = useMemo(() => parseSlide(content ?? ''), [content]);
  const { objects, onObjectsOpenChange, onInsertObject, ...actions } = useSlideActions(subject, attendableId, view);
  const insertActions = useSlideInsertActions({
    onInsert: actions.onInsert,
    columns: hasSlots(parsed.layout),
    objects,
    onObjectsOpenChange,
    onInsertObject,
  });

  return (
    // Each toolbar scrolls on its own row, so neither hides the other in a narrow plank.
    <div className='flex flex-col'>
      <SlideToolbar
        layout={parsed.layout}
        background={{ image: parsed.frontmatter.image, backgroundVideo: parsed.frontmatter.backgroundVideo }}
        classNames='dx-document'
        mode={mode}
        {...actions}
      />
      {/* The formatting toolbar reads the editor view, which exists only after the editor mounts, and formats text
          the hidden editor would take on the slide. */}
      {view && mode === 'markdown' && (
        <Editor.Toolbar
          classNames='dx-document'
          attendableId={attendableId}
          showSearch={false}
          customActions={insertActions}
        />
      )}
    </div>
  );
};

/** Stands in for the slides of a slide with no presentation. */
const NO_SLIDES = Atom.make<SlideSource[]>([]);

/** Stands in for the pages of a slide with no presentation. */
const NO_TEMPLATES = Atom.make<StoredPage[]>([]);

/** Toolbar callbacks: each edit is one change to the editor (one undo step), the rest are navigation. */
const useSlideActions = (subject: Text.Text, attendableId: string | undefined, view: EditorView | undefined) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const { update } = useViewStateActions(SlideEditorViewState.aspect, SlideEditorViewState.CONTEXT);
  const { t } = UiHooks.useTranslation(PresenterNamespace.key);
  const presentation = Presentation.getPresentation(subject);
  const slide = Presentation.getSlide(subject);
  // The pages the presentation keeps, for the layout picker, and the one this slide is laid out on.
  const stored = useAtomValue(
    useMemo(() => (presentation ? templatesAtom(presentation) : NO_TEMPLATES), [presentation]),
  );
  const unnamed = t('object-name.placeholder', { ns: Type.getTypename(Presentation.Template) });
  const templates = useMemo(
    () => stored.map(({ id, name, page }) => ({ id, label: name || unnamed, page })),
    [stored, unnamed],
  );
  const [content] = useObject(subject, 'content');
  // The kept page the slide's `layout:` names, which the picker shows as chosen.
  const template = useMemo(
    () => Presentation.findTemplate(stored, frontmatterLayout(content ?? ''))?.id,
    [stored, content],
  );
  // The deck's slides: a slide whose content was deleted is no slide to move to.
  const slides = useAtomValue(
    useMemo(() => (presentation ? slideSourcesAtom(presentation) : NO_SLIDES), [presentation]),
  );
  const position = slides.findIndex((slide) => slide.kind === 'text' && slide.text.id === subject.id);
  const { set: setSlideIndex } = useViewStateActions(
    SlideViewState.aspect,
    presentation ? Obj.getURI(presentation) : undefined,
  );

  const [objectsOpen, setObjectsOpen] = useState(false);
  const [newSlideLayout, setNewSlideLayout] = useState<LayoutName>();
  const include = useCallback((object: Obj.Unknown) => object.id !== subject.id, [subject]);
  const objects = useObjectOptions(objectsOpen ? Obj.getDatabase(subject) : undefined, include);

  const apply = useCallback(
    (edit: (content: string, cursor: number) => SlideEdit, moveCursor = true) => {
      if (!view) {
        return;
      }
      const result = edit(view.state.doc.toString(), view.state.selection.main.head);
      view.dispatch({
        changes: { from: result.from, to: result.to, insert: result.insert },
        // Frontmatter edits leave the cursor where it was (mapped through the change).
        ...(moveCursor ? { selection: { anchor: result.cursor } } : {}),
        scrollIntoView: true,
      });
      // A menu or popover returns focus to its trigger as it closes, so the editor takes it back afterwards.
      requestAnimationFrame(() => view.focus());
    },
    [view],
  );

  /** Opens a path in this slide's space; the deck's own article, or one of its slides. */
  const openPath = useCallback(
    (path: string | undefined) => {
      const db = Obj.getDatabase(subject);
      if (!db || !path) {
        return;
      }
      void invokePromise(LayoutOperation.Open, {
        subject: [path],
        workspace: GraphPath.getSpacePath(db.spaceId),
      });
    },
    [invokePromise, subject],
  );

  const openSlide = useCallback(
    (id: string | undefined) =>
      openPath(
        presentation && id
          ? GraphPath.getCollectionObjectPath(GraphPath.getObjectPathFromObject(presentation), id)
          : undefined,
      ),
    [openPath, presentation],
  );

  const open = useCallback((index: number) => openSlide(slides[index]?.id), [openSlide, slides]);

  return {
    newSlideLayout,
    onNewSlideLayoutChange: setNewSlideLayout,
    // Added after the slide being edited rather than last, which is where the gallery's own button puts one: here
    // the deck has a current slide, and the new one belongs next to it. The index is read from `slides` on the
    // presentation, not from the deck's sources: those drop an entry whose slide no longer resolves, so a dangling
    // one before this slide would shift the insert in front of it. A slide not in the array at all appends.
    onAddSlide: presentation
      ? () => {
          // By the ref's own entity id, which is there whether or not the slide has loaded.
          const slideId = Presentation.getSlide(subject)?.id;
          const index = slideId
            ? presentation.slides.findIndex((ref) => {
                const uri = EID.tryParse(ref.uri);
                return uri !== undefined && EID.getEntityId(uri) === slideId;
              })
            : -1;
          return openSlide(
            Presentation.addSlide(presentation, newSlideContent(newSlideLayout), index >= 0 ? index + 1 : undefined).id,
          );
        }
      : undefined,
    onOpenGallery: presentation ? () => openPath(GraphPath.getObjectPathFromObject(presentation)) : undefined,
    templates,
    template,
    // A kept page is named by `layout:` as a built-in layout is, so either pick is one frontmatter edit.
    onTemplateChange: (id: string) => {
      const page = stored.find((page) => page.id === id);
      if (page && view && takesFrontmatter(view.state.doc.toString())) {
        apply((content) => setFrontmatter(content, { layout: Presentation.layoutName(page, stored) }), false);
      }
    },
    onLayoutChange: (layout: (typeof LAYOUTS)[number]) => {
      // Where no layout can be written the slide keeps the one it has: before the editor mounts, and on frontmatter
      // that takes no key.
      if (!view || !takesFrontmatter(view.state.doc.toString())) {
        return;
      }
      apply((content) => setFrontmatter(content, { layout: layout === 'default' ? undefined : layout }), false);
    },
    onInsert: (insert: SlideInsert) =>
      apply((content, cursor) => {
        switch (insert) {
          case 'notes':
            return notesEdit(content);
          case 'column': {
            // The next region of the layout after the one holding the caret; the last region has none.
            const parsed = parseSlide(content);
            const slot = nextSlot(parsed.layout, slotBefore(content, cursor));
            return slot
              ? insertSnippet(content, cursor, columnSnippet(slot))
              : { from: cursor, to: cursor, insert: '', cursor };
          }
          default:
            return insertSnippet(content, cursor, SNIPPETS[insert]);
        }
      }),
    onBackgroundChange: (background: BackgroundSettings) =>
      apply((content) => setFrontmatter(content, background), false),
    objects,
    onObjectsOpenChange: setObjectsOpen,
    onInsertObject: (id: string) =>
      apply((content, cursor) => insertSnippet(content, cursor, surfaceSnippet(EID.make({ entityId: id })))),
    onModeChange: (mode: SlideEditorViewState.EditorMode) => update((state) => ({ ...state, mode })),
    canEditTemplate: presentation !== undefined,
    onPrevious: position > 0 ? () => open(position - 1) : undefined,
    onNext: position >= 0 && position < slides.length - 1 ? () => open(position + 1) : undefined,
    onPresent:
      presentation && position >= 0
        ? () => {
            setSlideIndex({ index: position });
            void invokePromise(PresenterOperation.SetPresenting, { object: presentation, state: true });
          }
        : undefined,
  };
};
