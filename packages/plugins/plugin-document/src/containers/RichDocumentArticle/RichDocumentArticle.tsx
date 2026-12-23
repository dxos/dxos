//
// Copyright 2026 DXOS.org
//

import React, { forwardRef, useCallback, useMemo } from 'react';
import { Command } from 'wordgard/command';
import { Leaf } from 'wordgard/doc';
import { type Wordgard } from 'wordgard/editor';
import { bulletList, heading, orderedList } from 'wordgard/schema';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj, Query } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import {
  DocumentEditor,
  ObjectLink,
  type SuggestionItem,
  SuggestionPopover,
  type SuggestionRequest,
  applySuggestion,
  automerge,
  automergeDoc,
  createBasicExtensions,
  createObjectNode,
  documentLayout,
  lineHint,
  objects as objectExtensions,
  useSuggestions,
} from '@dxos/react-ui-document';
import * as Panel from '@dxos/react-ui/Panel';
import { Organization, Person } from '@dxos/types';

import { DocumentMenu } from '#components';
import { useContextMenuActions, useGrammarChecker, useProofing } from '#hooks';
import { Markdown, type Settings } from '#types';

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

export type RichDocumentArticleProps = AppSurface.ObjectArticleProps<Markdown.Document> & {
  readOnly?: boolean;
  toolbar?: boolean;
  /** Underlines misspellings and linkable mentions while the document is edited. */
  proofing?: boolean;
  /** Which engine underlines grammar mistakes; off by default. */
  grammar?: Settings.GrammarEngine;
};

/**
 * A rich text document: its body edited with Wordgard and kept in step with the Automerge text, with `/` for block
 * commands and `@` to link the space's people, organizations and documents.
 */
export const RichDocumentArticle = forwardRef<HTMLDivElement, RichDocumentArticleProps>(
  ({ role, subject, readOnly = false, toolbar = true, proofing = true, grammar: grammarEngine }, forwardedRef) => {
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
    // The proofing prop turns off the checks, not the right-click menu.
    const grammar = useGrammarChecker(grammarEngine, db?.spaceId);
    const proofingState = useProofing({ db, enabled: proofing, grammar });
    const contextMenuActions = useContextMenuActions(Obj.getURI(subject), db?.spaceId);
    const menuEnabled = !readOnly && role === AppSurface.Article.role;
    const accessor = useMemo(() => text && Doc.createAccessor(text, ['content']), [text]);
    const extensions = useMemo(
      () =>
        accessor
          ? [
              createBasicExtensions(),
              documentLayout(),
              objectExtensions(),
              automerge(accessor),
              extension,
              lineHint({ getHint: () => 'Type / for blocks or @ to link' }),
              menuEnabled ? proofingDocument(proofingState.options) : [],
            ]
          : [],
      [accessor, extension, menuEnabled, proofingState.options],
    );
    const initialValue = useMemo(() => accessor && automergeDoc(accessor), [accessor]);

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
              extensions={extensions}
              initialValue={initialValue}
              readOnly={readOnly}
              autoFocus={role === AppSurface.Article.role}
            />
          </Panel.Body>
        </Panel.Root>
        <SuggestionPopover {...popoverProps} />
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
