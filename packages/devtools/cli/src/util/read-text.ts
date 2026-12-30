//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Option from 'effect/Option';
import * as Stdio from 'effect/Stdio';
import * as Stream from 'effect/Stream';

import { CliError } from './errors.ts';

/** Where a command's text may come from. */
export type ReadTextOptions = {
  /** The argument; `-` stands for stdin. */
  text: Option.Option<string>;
  /** Path of a file to read. */
  file: Option.Option<string>;
  /** Names the text in the error shown when there is none. */
  what: string;
};

/** The text a command was given as its argument, in a file, or on stdin, in that order. */
export const readText = Effect.fnUntraced(function* ({ text, file, what }: ReadTextOptions) {
  if (Option.isSome(text) && text.value !== '-') {
    return text.value;
  }
  if (Option.isSome(file)) {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(file.value);
  }
  const stdio = yield* Stdio.Stdio;
  if (yield* stdio.stdinIsTerminal) {
    return yield* Effect.fail(
      new CliError({ message: `No ${what}: pass it as an argument, with --file, or on stdin.` }),
    );
  }
  return yield* stdio.stdin.pipe(Stream.decodeText(), Stream.mkString);
});
