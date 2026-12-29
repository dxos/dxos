//
// Copyright 2026 DXOS.org
//

import React, { forwardRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Command } from 'wordgard/command';
import { Leaf } from 'wordgard/doc';
import { type Wordgard } from 'wordgard/editor';
import { bulletList, heading, orderedList } from 'wordgard/schema';
import { GardState } from 'wordgard/state';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj, Query } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { useObject, useQuery, useResolveRef } from '@dxos/echo-react';
import {
  DocumentEditor,
  type DocumentEditorController,
  ObjectLink,
  type SuggestionItem,
  SuggestionPopover,
  type SuggestionRequest,
  applySuggestion,
  automerge,
  automergeDoc,
  comments,
  createBasicExtensions,
  createCommentCommand,
  createObjectNode,
  documentLayout,
  lineHint,
  objects as objectExtensions,
  revealAnchor,
  revealComment,
  tableEditor,
  useSuggestions,
} from '@dxos/react-ui-document';
import * as Panel from '@dxos/react-ui/Panel';
import { Organization, Person } from '@dxos/types';

import { DocumentMenu } from '#components';
import { useContextMenuActions, useGrammarChecker, useProofing } from '#hooks';
import { Markdown, MarkdownCapabilities } from '#types';

import { proofingDocument } from '../../extensions/proofing/index.ts';

/** Block commands for `/`: the trigger and query are removed, then the current block is converted. */
const blockCommands: { id: string; label: string; icon: string; run: Command.Bound | Command }[] = [
  { id: 'heading1', label: 'Heading 1', icon: 'ph--text-h-one--regular', run: heading.button1.run },
  { id: 'heading2', label: 'Heading 2', icon: 'ph--text-h-two--regular', run: heading.button2.run },
  { id: 'bullet', label: 'Bullet list', icon: 'ph--list-bullets--regular', run: bulletList.toggleButton.run },
  { id: 'ordered', label: 'Numbered list', icon: 'ph--list-numbers--regular', run: orderedList.toggleButton.run },
];

const iconOf = (object: Obj.Unknown): string =>
  Obj.instanceOf(Person.Person, object)
    ? 'ph--user--regular'
    : Obj.instanceOf(Organization.Organization, object)
      ? 'ph--buildings--regular'
      : 'ph--text-aa--regular';

export type RichDocumentArticleProps = AppSurface.ObjectArticleProps<Markdown.Document, { id?: string }> & {
  readOnly?: boolean;
  toolbar?: boolean;
  /** The user's proofing settings, which the document's own `spellcheck` and `grammarCheck` override. */
  settings?: Pick<Markdown.Settings, 'proofing' | 'grammar'>;
};

/**
 * A rich text document: its body edited with Wordgard and kept in step with the Automerge text, with `/` for block
 * commands and `@` to link the space's people, organizations and documents.
 */
export const RichDocumentArticle = forwardRef<HTMLDivElement, RichDocumentArticleProps>(
  ({ role, subject, id, attendableId, readOnly = false, toolbar = true, settings }, forwardedRef) => {
    const text = useResolveRef(subject.content);
    const db = Obj.getDatabase(subject);
    const people = useQuery(db, Query.type(Person.Person));
    const organizations = useQuery(db, Query.type(Organization.Organization));
    const documents = useQuery(db, Query.type(Markdown.Document));

    const getItems = useCallback(
      ({ trigger, query }: Pick<SuggestionRequest, 'trigger' | 'query'>): SuggestionItem[] => {
        const match = (label: string) => label.toLowerCase().includes(query.toLowerCase());
        if (trigger === '/') {
          return blockCommands
            .filter(({ label }) => match(label))
            .map(({ id, label, icon, run }) => ({
              id,
              label,
              icon,
              apply: (editor: Wordgard, request: SuggestionRequest) => {
                applySuggestion(editor, request, '');
                Command.dispatch(editor, run);
              },
            }));
        }

        return [...people, ...organizations, ...documents.filter((document) => document.id !== subject.id)]
          .map((object) => ({ object, label: Obj.getLabel(object) ?? '' }))
          .filter(({ label }) => label && match(label))
          .map(({ object, label }) => ({
            id: object.id,
            label,
            icon: iconOf(object),
            apply: (editor: Wordgard, request: SuggestionRequest) =>
              applySuggestion(editor, request, [
                createObjectNode(ObjectLink, { url: Obj.getURI(object), label }),
                Leaf.text(' '),
              ]),
          }));
      },
      [people, organizations, documents, subject.id],
    );

    const { extension, ...popoverProps } = useSuggestions({ triggers: ['/', '@'], getItems });
    // The settings and the document turn off checks, not the right-click menu.
    const [spellcheck] = useObject(subject, 'spellcheck');
    const [grammarCheck] = useObject(subject, 'grammarCheck');
    const grammar = useGrammarChecker(settings?.grammar, db?.spaceId);
    const proofingState = useProofing({
      db,
      checks: Markdown.getChecks({ spellcheck, grammarCheck }, settings),
      grammar,
    });
    const contextMenuActions = useContextMenuActions({
      subject: Obj.getURI(subject),
      document: Obj.getURI(subject),
      spaceId: db?.spaceId,
    });
    const menuEnabled = !readOnly && role === AppSurface.Article.role;
    const accessor = useMemo(() => text && Doc.createAccessor(text, ['content']), [text]);
    const providers = Hooks.useCapabilities(MarkdownCapabilities.RichCommentProvider);
    // Contributed comments change when a plugin is enabled or disabled; reconfiguring them keeps the editor, its
    // selection and its undo history.
    const commentsCompartment = useMemo(() => GardState.Compartment.define('comments'), []);
    const commentExtensions = useMemo(
      () =>
        accessor
          ? providers.flat().flatMap((provider) => {
              const source = provider({ document: subject, accessor });
              // A read-only article takes no new comments, whatever the source allows.
              return source ? [comments({ ...source, accessor, readonly: readOnly || source.readonly })] : [];
            })
          : [],
      [accessor, providers, subject, readOnly],
    );
    const extensions = useMemo(
      () =>
        accessor
          ? [
              commentsCompartment.of([]),
              createBasicExtensions({ tables: true }),
              tableEditor(),
              documentLayout(),
              objectExtensions(),
              automerge(accessor),
              extension,
              menuEnabled ? proofingDocument(proofingState.options) : [],
              lineHint({ getHint: () => 'Type / for blocks or @ to link' }),
            ]
          : [],
      [accessor, extension, commentsCompartment, menuEnabled, proofingState.options],
    );

    // The locator reveals anchors (comment threads, changes) through the registered editor.
    const [controller, setController] = useState<DocumentEditorController | null>(null);
    const richEditors = Hooks.useCapabilities(MarkdownCapabilities.RichEditors)[0];
    const editor = controller?.editor;
    useEffect(() => {
      editor?.dispatch({ effects: commentsCompartment.reconfigure(commentExtensions) });
    }, [editor, commentsCompartment, commentExtensions]);
    const documentId = id ?? Obj.getURI(subject);
    useEffect(() => {
      if (editor && accessor && richEditors) {
        const key = attendableId ?? documentId;
        richEditors.register(key, {
          documentId,
          reveal: ({ anchor, thread }, { focus }) =>
            (thread !== undefined && revealComment(editor, thread, { focus })) ||
            revealAnchor(editor, accessor, anchor, { focus }),
          createComment: () => createCommentCommand(editor),
        });
        return () => richEditors.unregister(key);
      }
    }, [editor, accessor, richEditors, attendableId, documentId]);
    const initialValue = useMemo(() => accessor && automergeDoc(accessor), [accessor]);

    const [upload] = Hooks.useCapabilities(AppCapabilities.FileUploader);
    const handleImageUpload = useMemo(
      () => (db && upload ? async (file: File) => (await upload(db, file))?.url : undefined),
      [db, upload],
    );

    if (!accessor) {
      return <Panel.Root role={role} ref={forwardedRef} />;
    }

    return (
      <DocumentEditor.Root>
        <Panel.Root role={role} ref={forwardedRef}>
          {toolbar && (
            <Panel.Header>
              <DocumentEditor.Toolbar alwaysActive classNames='dx-document' />
            </Panel.Header>
          )}
          <Panel.Body classNames='flex flex-col'>
            <DocumentEditor.View
              onImageUpload={handleImageUpload}
              ref={setController}
              extensions={extensions}
              initialValue={initialValue}
              readOnly={readOnly}
              autoFocus={role === AppSurface.Article.role}
            />
          </Panel.Body>
        </Panel.Root>
        <SuggestionPopover {...popoverProps} />
        {menuEnabled && <DocumentEditor.SelectionToolbar />}
        <DocumentMenu
          menu={proofingState.menu}
          checker={proofingState.checker}
          actions={contextMenuActions}
          isIgnored={proofingState.isIgnored}
          onUnignore={proofingState.unignore}
          onClose={proofingState.onClose}
        />
      </DocumentEditor.Root>
    );
  },
);
