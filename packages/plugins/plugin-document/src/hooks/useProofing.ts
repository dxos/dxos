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

import { type ActiveFinding, type ProofingOptions } from '../extensions/proofing/index.ts';
import {
  type Finding,
  MAX_SUGGESTIONS,
  type NameIndex,
  ProofingController,
  type SpellChecker,
  createNameIndex,
  getSpellChecker,
  linkRule,
  spellingRule,
} from '../proofing/index.ts';

/** Findings dismissed this session, in every document. */
/** Misspellings whose suggestions are prepared after a check; the rest are found when opened. */
const MAX_PREFETCH = 20;

const ignored = new Set<string>();
const ignoreKey = ({ kind, text }: Finding) => `${kind}:${text}`;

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
};

export type UseProofing = {
  /** Pass to the editor's proofing extension (`proofing` or `proofingDocument`). */
  options: ProofingOptions;
  /** The finding under the caret, for `ProofingPopover`. */
  active: ActiveFinding | undefined;
  checker: SpellChecker;
  onClose: () => void;
};

/**
 * The proofing state of one open document: its controller (spelling and object links), the session's dismissed
 * findings, and the finding under the caret. Findings are kept in memory and never written to the document.
 */
export const useProofing = ({ db, checker: checkerProp, delay }: UseProofingProps): UseProofing => {
  const checker = useMemo(() => checkerProp ?? getSpellChecker(), [checkerProp]);
  const people = useQuery(db, Query.type(Person.Person));
  const organizations = useQuery(db, Query.type(Organization.Organization));

  // The link rule reads the latest index without rebuilding the controller (and losing its cache).
  const indexRef = useRef<NameIndex>([]);
  const refresh = useMemo(() => new Event(), []);
  const controller = useMemo(
    () => new ProofingController([spellingRule(checker), linkRule(() => indexRef.current)]),
    [checker],
  );

  useEffect(() => {
    indexRef.current = createNameIndex(
      [...people, ...organizations].map((object) => ({
        names: namesOf(object),
        target: { uri: Obj.getURI(object), label: Obj.getLabel(object) ?? '', icon: iconOf(object) },
      })),
    );
    controller.invalidate('link');
    refresh.emit();
  }, [controller, refresh, people, organizations]);

  const [active, setActive] = useState<ActiveFinding>();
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
      },
      onActive: setActive,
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

  return { options, active, checker, onClose: () => setActive(undefined) };
};
