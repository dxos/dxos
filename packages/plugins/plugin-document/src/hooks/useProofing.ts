//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Event } from '@dxos/async';
import { type Database, Obj, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { Organization, Person } from '@dxos/types';

import { type Markdown } from '#types';

import { type EditorMenu, type ProofingOptions } from '../extensions/proofing/index.ts';
import {
  type Finding,
  type GrammarChecker,
  MAX_SUGGESTIONS,
  type NameIndex,
  ProofingController,
  type SpellChecker,
  createNameIndex,
  getSpellChecker,
  grammarRule,
  linkRule,
  spellingRule,
} from '../proofing/index.ts';

/** Misspellings whose suggestions are prepared after a check; the rest are found when opened. */
const MAX_PREFETCH = 20;

/** Findings dismissed this session, in every document. */
const ignored = new Set<string>();
/** Fires when {@link ignored} changes, so every open document redraws its underlines. */
const ignoredChanged = new Event();
const KINDS: readonly Finding['kind'][] = ['spelling', 'link', 'grammar'];
const ignoreKey = ({ kind, text }: Pick<Finding, 'kind' | 'text'>) => `${kind}:${text}`;

/** The names a mention of the object may use. */
const namesOf = (object: Obj.Unknown): string[] => {
  if (Obj.instanceOf(Person.Person, object)) {
    return [object.fullName, object.preferredName, object.nickname].filter((name) => name !== undefined);
  }
  if (Obj.instanceOf(Organization.Organization, object)) {
    return object.name ? [object.name] : [];
  }
  return [];
};

const iconOf = (object: Obj.Unknown): string =>
  Obj.instanceOf(Person.Person, object) ? 'ph--user--regular' : 'ph--buildings--regular';

export type UseProofingProps = {
  /** The document's database; its people and organizations are the objects mentions can link to. */
  db?: Database.Database;
  /** Defaults to the page's spelling worker. */
  checker?: SpellChecker;
  /** Idle time after an edit before the document is checked, in ms. */
  delay?: number;
  /** Which checks run (`Markdown.getChecks`); the editor's menus open whether or not any does. */
  checks: Markdown.Checks;
  /** The engine for the grammar check; see `useGrammarChecker`. */
  grammar?: GrammarChecker;
};

export type UseProofing = {
  /** Pass to the editor's proofing extension (`proofing` or `proofingDocument`). */
  options: ProofingOptions;
  /** The menu the user opened, for `DocumentMenu`. */
  menu: EditorMenu | undefined;
  checker: SpellChecker;
  /** Whether a finding with this text was ignored this session. */
  isIgnored: (text: string) => boolean;
  /** Underlines the text again where the rules find it. */
  unignore: (text: string) => void;
  onClose: () => void;
};

/**
 * The proofing state of one open document: its controller (spelling and object links), the session's dismissed
 * findings, and the menu the user opened. Findings are kept in memory and never written to the document.
 */
export const useProofing = ({
  db,
  checker: checkerProp,
  delay,
  checks: { spelling, links, grammar: grammarEnabled },
  grammar,
}: UseProofingProps): UseProofing => {
  const checker = useMemo(() => checkerProp ?? getSpellChecker(), [checkerProp]);
  const people = useQuery(links ? db : undefined, Query.type(Person.Person));
  const organizations = useQuery(links ? db : undefined, Query.type(Organization.Organization));

  // The link rule reads the latest index without rebuilding the controller (and losing its cache).
  const indexRef = useRef<NameIndex>([]);
  const refresh = useMemo(() => new Event(), []);
  // Read on each check: a new controller would rebuild the editor, losing its undo history, when a peer switches one.
  const enabledRef = useRef({ spelling, link: links, grammar: grammarEnabled });
  useEffect(() => {
    enabledRef.current = { spelling, link: links, grammar: grammarEnabled };
    refresh.emit();
  }, [spelling, links, grammarEnabled, refresh]);
  const controller = useMemo(
    () =>
      new ProofingController(
        [spellingRule(checker), linkRule(() => indexRef.current), ...(grammar ? [grammarRule(grammar)] : [])],
        { onDeferred: () => refresh.emit(), isEnabled: (kind) => enabledRef.current[kind] },
      ),
    [checker, grammar, refresh],
  );

  // A query reports objects joining and leaving, not a rename, so each object is watched for its names too.
  useEffect(() => {
    const objects = [...people, ...organizations];
    let names = '';
    const rebuild = () => {
      const entries = objects.map((object) => ({
        names: namesOf(object),
        target: { uri: Obj.getURI(object), label: Obj.getLabel(object) ?? '', icon: iconOf(object) },
      }));
      const next = JSON.stringify(entries);
      if (next !== names) {
        names = next;
        indexRef.current = createNameIndex(entries);
        controller.invalidate('link');
        refresh.emit();
      }
    };
    rebuild();
    const unsubscribes = objects.map((object) => Obj.subscribe(object, rebuild));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [controller, refresh, people, organizations]);

  useEffect(() => ignoredChanged.on(() => refresh.emit()), [refresh]);

  const [menu, setMenu] = useState<EditorMenu>();
  const prefetchRef = useRef<Fiber.Fiber<void>>(undefined);
  useEffect(
    () => () => {
      if (prefetchRef.current) {
        Effect.runFork(Fiber.interrupt(prefetchRef.current));
      }
    },
    [],
  );
  const options = useMemo<ProofingOptions>(
    () => ({
      controller,
      refresh,
      delay,
      isIgnored: (finding) => ignored.has(ignoreKey(finding)),
      ignore: (finding) => {
        ignored.add(ignoreKey(finding));
        ignoredChanged.emit();
      },
      onMenu: setMenu,
      // Suggesting a word takes up to half a second, so they are prepared one at a time before the user asks.
      onFindings: (findings) => {
        const words = new Set(findings.filter(({ kind }) => kind === 'spelling').map(({ text }) => text));
        if (prefetchRef.current) {
          Effect.runFork(Fiber.interrupt(prefetchRef.current));
        }
        prefetchRef.current = Effect.runFork(
          Effect.forEach([...words].slice(0, MAX_PREFETCH), (word) => checker.suggest(word, MAX_SUGGESTIONS), {
            discard: true,
          }),
        );
      },
    }),
    [controller, refresh, delay, checker],
  );

  return {
    options,
    menu,
    checker,
    isIgnored: (text) => KINDS.some((kind) => ignored.has(ignoreKey({ kind, text }))),
    unignore: (text) => {
      KINDS.forEach((kind) => ignored.delete(ignoreKey({ kind, text })));
      ignoredChanged.emit();
    },
    onClose: () => setMenu(undefined),
  };
};
