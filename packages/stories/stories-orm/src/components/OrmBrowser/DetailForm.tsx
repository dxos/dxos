//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { Obj, Type } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { proxyFetchLegacy } from '@dxos/edge-client/cors-proxy';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Form, type FormFieldMap, InputEditor } from '@dxos/react-ui-form';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type Text } from '@dxos/schema';
import { Organization, Person } from '@dxos/types';
import {
  type DataExtensionsProps,
  createDataExtensions,
  createMarkdownExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';

import { StatusRow } from './paging.tsx';
import { styleOf } from './styles.ts';

/**
 * A markdown document the space keeps beside an object. A mapped row takes no new field, so the document is joined
 * to it by a relation the space stores.
 */
export type Notes = {
  find(subject: Obj.Unknown): Promise<Text.Text | undefined>;
  /** Creates the document and its relation to the subject. */
  create(subject: Obj.Unknown): Text.Text;
  /** Calls the listener when the notes of any subject change, such as when another peer adds one. */
  subscribe(listener: () => void): () => void;
  /** Who is typing and the channel that tells the other peers, so each editor shows the others' carets. */
  presence?: Pick<DataExtensionsProps<Text.Text>, 'messenger' | 'identity'>;
};

const isWork = Obj.instanceOf(Publication.Publication);

export type Detail = Organization.Organization | Person.Person | Publication.Publication;

export type DetailFormProps = {
  detail?: Detail;
  /** The organization the person was reached through, which is the person's employer. */
  employer?: Organization.Organization;
  notes?: Notes;
  /** Given for a detail that is a document, whose `url` is absent when there is no copy to show. */
  document?: { url?: string };
  /** Text of the header while there is no detail. */
  none?: string;
};

/**
 * A markdown editor bound to the document itself, not to a copy of its text: each keystroke is a change to the
 * replicated document, and a change made elsewhere appears here as it arrives.
 */
const NoteEditor = ({ note, presence }: { note: Text.Text; presence?: Notes['presence'] }) => {
  // Memoised: a new binding each render would rebuild the editor and drop its focus.
  const extensions = useMemo(
    () => [
      createDataExtensions({ id: note.id, text: Doc.createAccessor(note, ['content']), ...presence }),
      createMarkdownExtensions(),
      decorateMarkdown(),
    ],
    [note, presence],
  );
  return (
    <InputEditor
      key={note.id}
      rows={4}
      placeholder='Markdown'
      initialValue={note.content}
      extensions={extensions}
      testId='orm.detail.notes'
    />
  );
};

type NotesFieldProps = {
  notes: Notes;
  subject: Detail;
};

/** The subject's notes; the document is created with the first press, not with the row. */
const NotesField = ({ notes, subject }: NotesFieldProps) => {
  const [note, setNote] = useState<Text.Text>();
  // Until the lookup answers, a press would make a second document beside one the subject already has.
  const [lookedUp, setLookedUp] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const find = () =>
      void notes.find(subject).then((found) => {
        if (!cancelled) {
          // A document already shown stays: a later answer names the same one, or a second one made concurrently.
          setNote((current) => current ?? found);
          setLookedUp(true);
        }
      });
    setNote(undefined);
    setLookedUp(false);
    find();
    const unsubscribe = notes.subscribe(find);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [notes, subject]);

  return (
    <Form.Field label='Notes' standalone={!note}>
      {note ? (
        <NoteEditor note={note} presence={notes.presence} />
      ) : (
        <Button.Root
          icon='ph--plus--regular'
          label='Add notes'
          disabled={!lookedUp}
          data-testid='orm.detail.notes.add'
          onClick={() => setNote(notes.create(subject))}
        />
      )}
    </Form.Field>
  );
};

/** The address comes from another system, and one such as `javascript:` would run in this page. */
const isWebUrl = (url: string) => /^https?:/i.test(url);
const isShowable = (url: string) => isWebUrl(url) || /^data:application\/pdf[;,]/i.test(url);

type PdfViewerProps = {
  url?: string;
  title: string;
};

type PdfState = { kind: 'loading' } | { kind: 'ready'; src: string } | { kind: 'failed' };

const PDF_MAGIC = '%PDF-';

/**
 * Reads the PDF through the EDGE proxy and gives the frame a local copy: most publishers forbid a frame of their own
 * address, and a page they send in place of the PDF never reaches the frame.
 */
const usePdf = (url?: string): PdfState | undefined => {
  const [state, setState] = useState<PdfState>();
  useEffect(() => {
    if (!url) {
      setState(undefined);
      return;
    }
    if (!isWebUrl(url)) {
      setState({ kind: 'ready', src: url });
      return;
    }

    const controller = new AbortController();
    let local: string | undefined;
    setState({ kind: 'loading' });
    proxyFetchLegacy(new URL(url), { signal: controller.signal })
      .then(async (response) => {
        const bytes = response.ok ? await response.arrayBuffer() : undefined;
        const isPdf = bytes && new TextDecoder().decode(bytes.slice(0, PDF_MAGIC.length)) === PDF_MAGIC;
        if (controller.signal.aborted) {
          return;
        }
        if (bytes && isPdf) {
          local = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          setState({ kind: 'ready', src: local });
        } else {
          setState({ kind: 'failed' });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ kind: 'failed' });
        }
      });
    return () => {
      controller.abort();
      if (local) {
        URL.revokeObjectURL(local);
      }
    };
  }, [url]);
  return state;
};

/** The browser's own viewer: `Media.Player` plays no PDF. The frame has no `sandbox`, in which that viewer draws nothing. */
export const PdfViewer = ({ url, title }: PdfViewerProps) => {
  const state = usePdf(url);
  if (state?.kind === 'ready') {
    return (
      <iframe
        key={state.src}
        src={state.src}
        title={`PDF of ${title}`}
        className='dx-grow w-full border-none'
        data-testid='orm.detail.pdf'
      />
    );
  }
  return (
    <Layout.Flex classNames='px-3 text-sm text-fg-muted' role='status' data-testid='orm.detail.no-pdf'>
      {state?.kind === 'loading'
        ? 'Loading PDF…'
        : state?.kind === 'failed'
          ? 'The publisher did not return a PDF.'
          : 'No open-access PDF'}
    </Layout.Flex>
  );
};

const typeOf = (detail?: Detail) =>
  Obj.instanceOf(Organization.Organization, detail)
    ? Organization.Organization
    : Obj.instanceOf(Publication.Publication, detail)
      ? Publication.Publication
      : Person.Person;

/** Left out of the form: the id is in the footer, a work's PDF is shown, and its authors are ids with no names. */
const HIDDEN_FIELDS = ['id', 'pdf', 'authors'];

/** The fields of the selected object, read-only: a mapped row belongs to its own database. */
export const DetailForm = ({
  detail,
  employer,
  notes,
  document,
  none = 'Select an organization or a person',
}: DetailFormProps) => {
  const type = typeOf(detail);
  const url = document?.url && isShowable(document.url) ? document.url : undefined;
  const style = styleOf(Type.getTypename(type));
  // The type of a work names no field as its label.
  const name = detail && (isWork(detail) ? detail.title : (Obj.getLabel(detail) ?? detail.id));
  // The form's own ref field looks its target up in a database, and a mapped row is in none.
  const fieldMap = useMemo<FormFieldMap>(
    () => ({
      organization: ({ jsonPath, label, presentation }) => (
        <Form.Field path={jsonPath} label={label} presentation={presentation}>
          <Input.Root disabled value={employer?.name ?? ''} data-testid='orm.detail.employer' />
        </Form.Field>
      ),
    }),
    [employer],
  );
  const fields = detail && (
    <Form.Content>
      <Form.Fields exclude={HIDDEN_FIELDS} />
      {notes && <NotesField notes={notes} subject={detail} />}
    </Form.Content>
  );
  return (
    <Panel.Root>
      <Panel.Header>
        <Layout.Flex column>
          <Toolbar.Root>
            {detail && (
              <Layout.Block>
                <Icon.Icon icon={style.icon} hue={style.hue} />
              </Layout.Block>
            )}
            <Toolbar.Text classNames={detail ? 'px-0' : 'text-fg-muted'}>{name ?? none}</Toolbar.Text>
          </Toolbar.Root>
          {/* As tall as the search rows of the other columns, so the three bodies start level. */}
          <Toolbar.Root classNames='min-h-8'>
            {/* A publisher can refuse to be framed, which the page is not told. */}
            {url && isWebUrl(url) && (
              <Toolbar.Link href={url} data-testid='orm.detail.pdf.open'>
                Open PDF in new tab
              </Toolbar.Link>
            )}
          </Toolbar.Root>
        </Layout.Flex>
      </Panel.Header>
      <Panel.Body>
        {detail && (
          <Form.Root key={detail.id} schema={Type.getSchema(type)} values={detail} fieldMap={fieldMap} readonly>
            {document ? (
              <Layout.Flex column classNames='h-full'>
                <Form.Viewport>{fields}</Form.Viewport>
                <PdfViewer url={url} title={name ?? detail.id} />
              </Layout.Flex>
            ) : (
              <Form.Viewport scroll>{fields}</Form.Viewport>
            )}
          </Form.Root>
        )}
      </Panel.Body>
      <Panel.Footer>
        <StatusRow data-testid='orm.detail.id'>{detail?.id}</StatusRow>
      </Panel.Footer>
    </Panel.Root>
  );
};
