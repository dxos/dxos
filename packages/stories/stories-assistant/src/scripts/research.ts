//
// Copyright 2026 DXOS.org
//

import { ScriptedScene } from '@dxos/ai/testing';
import * as Skill from '@dxos/compute/Skill';

import { FindAuthors, GetPublication, SearchPublications } from '../testing/research.ts';
import { composerAsides, threadPrompt } from '../testing/scripted.ts';

const { capture } = ScriptedScene;

/** The question the script answers; its author is one of the service in the page. */
export const RESEARCH_QUESTION = 'What are the most cited publications of Andreas Ansari since 2010?';

/** One listed publication, whose fields come in the order of the tool's output. */
const publication = (name: string) =>
  String.raw`"uri":"(?<${name}Uri>[^"]+)","title":"(?<${name}Title>[^"]+)","year":(?<${name}Year>\d+),"citations":(?<${name}Citations>\d+)`;

const cite = (name: string) =>
  `"${capture(`${name}Title`)}" (${capture(`${name}Year`)}), cited ${capture(`${name}Citations`)} times`;

/** Finds an author, then their most cited publications, then who else wrote the first; every fact is a tool's. */
export const research = ScriptedScene.make(
  [
    ScriptedScene.conversation('author', [
      ScriptedScene.turn(
        'user',
        `most cited publications of ${capture('name', /[^?]+?/)} since ${capture('year', /\d{4}/)}`,
      ),
      ScriptedScene.turn('assistant', [
        ScriptedScene.text('I will look up the author first.'),
        ScriptedScene.toolCall(Skill.toolName(FindAuthors), { name: capture('name') }),
      ]),
      ScriptedScene.turn('tool', `"institution":"${capture('institution', /[^"]+/)}"`),
      ScriptedScene.turn('assistant', [
        ScriptedScene.toolCall(Skill.toolName(SearchPublications), {
          query: `author:"${capture('name')}" year:>=${capture('year')}`,
          limit: 5,
        }),
      ]),
      ScriptedScene.turn('tool', new RegExp(`${publication('first')}.*?${publication('second')}`)),
      ScriptedScene.turn('assistant', [
        ScriptedScene.toolCall(Skill.toolName(GetPublication), { work: capture('firstUri') }),
      ]),
      ScriptedScene.turn('tool', `"authorCount":${capture('authorCount', /\d+/)}`),
      ScriptedScene.turn('assistant', [
        ScriptedScene.text(
          [
            `The most cited publications of ${capture('name')} (${capture('institution')}) since ${capture('year')} are:`,
            `1. ${cite('first')}, by ${capture('authorCount')} authors.\n2. ${cite('second')}.`,
          ].join('\n\n'),
        ),
      ]),
    ]),
  ],
  { asides: composerAsides, promptOf: threadPrompt },
);
