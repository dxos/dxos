//
// Copyright 2024 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as AppAnnotation from '@dxos/app-toolkit/AppAnnotation';
import * as Skill from '@dxos/compute/Skill';
import { Annotation, Collection, DXN, Format, Obj, Ref, Type } from '@dxos/echo';
import { CardAnnotation, Text } from '@dxos/schema';
import { History } from '@dxos/versioning';

export const SKILL_KEY = 'org.dxos.skill.markdown';

// Re-export Settings as merged const/type (not as namespace).
import * as SettingsModule from './Settings.ts';

export const Settings = SettingsModule.Settings;
export type Settings = SettingsModule.Settings;

/** How a document's body is stored: markdown text, or Automerge rich text edited with Wordgard. */
export const DocumentFormat = Schema.Literals(['markdown', 'richtext']);
export type DocumentFormat = Schema.Schema.Type<typeof DocumentFormat>;

/**
 * Document Item type.
 */
export class Document extends Type.makeObject<Document>(DXN.make('org.dxos.type.document', '0.1.0'))(
  Schema.Struct({
    name: Schema.optional(Schema.String),
    description: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Markdown), Schema.optional),
    fallbackName: Schema.String.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    /** Owned body: `SetParent` cascades it with the document. */
    content: Ref.Ref(Text.Text).pipe(Annotation.SetParent.set(), Annotation.FormInputAnnotation.set(false)),
    history: History.History.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    /** Set when the document is made and never changed: comments and history are anchored to the stored text. */
    format: DocumentFormat.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    /** Underline misspellings; absent follows the `proofing` setting. Edited in `DocumentProperties`. */
    spellcheck: Schema.Boolean.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
    /** Underline grammar mistakes; absent follows the `grammar` setting. Edited in `DocumentProperties`. */
    grammarCheck: Schema.Boolean.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
  }).pipe(
    Annotation.LabelAnnotation.set(['name', 'fallbackName']),
    Annotation.DescriptionAnnotation.set('description'),
    Annotation.IconAnnotation.set({ icon: 'ph--text-aa--regular', hue: 'indigo' }),
    Skill.SkillsAnnotation.set([SKILL_KEY]),
    AppAnnotation.GraphPropsAnnotation.set({ managesAutofocus: true }),
    CardAnnotation.set(true),
    Annotation.UserType.set({ tags: [Collection.ItemTag] }),
  ),
) {}

/**
 * Document factory.
 *
 * The history struct is created with the document, not on first use: `ensureHistory` would create it by assignment,
 * and two writers that both see no history (two invocations, or two peers, adding the first checkpoint or branch)
 * would each assign their own struct to the same key, so one entry is lost. Created here, every later entry is an
 * insert into a list, which merges.
 */
export const make = ({
  content = '',
  format,
  ...props
}: Partial<{ name: string; fallbackName: string; content: string; format: DocumentFormat }> = {}) => {
  return Obj.make(Document, {
    ...props,
    // A rich body starts empty: its blocks are written once the text is in a database (`writeMarkdown`).
    content: Ref.make(Text.make({ content: format === 'richtext' ? '' : content })),
    history: { branches: [], versions: [] },
    ...(format === 'richtext' ? { format } : {}),
  });
};

/**
 * The document's format. Absent is markdown, so documents stored before formats existed need no migration;
 * `unknown` is a format written by a newer build, which this build must neither edit nor overwrite.
 */
export const getFormat = (document: Document): DocumentFormat | 'unknown' => {
  const format: unknown = document.format;
  return format === undefined || format === 'markdown' ? 'markdown' : format === 'richtext' ? format : 'unknown';
};

/** The checks that apply to a document. */
export type Checks = {
  spelling: boolean;
  /** Mentions of people and organizations that can be linked. */
  links: boolean;
  grammar: boolean;
};

/** The checks for a document: its own choice of spelling and grammar where it has one, else the user's settings. */
export const getChecks = (
  document: Pick<Document, 'spellcheck' | 'grammarCheck'> | undefined,
  settings: Pick<Settings, 'proofing' | 'grammar'> | undefined,
): Checks => {
  const proofing = settings?.proofing ?? true;
  return {
    spelling: document?.spellcheck ?? proofing,
    links: proofing,
    grammar: document?.grammarCheck ?? (proofing && (settings?.grammar ?? 'off') !== 'off'),
  };
};
