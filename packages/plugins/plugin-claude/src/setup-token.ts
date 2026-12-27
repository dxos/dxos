//
// Copyright 2026 DXOS.org
//

import { OAUTH_TOKEN_PREFIX } from './constants.ts';

/**
 * Runs `claude setup-token` under a pseudo-terminal, because it draws an interactive UI and refuses to run
 * without one, and prints its output once the token appears. util-linux and BSD `script` take their
 * arguments differently; the wide terminal keeps the token on one line. `claude` keeps waiting at its last
 * screen, so the script kills it rather than waiting for it to exit, which lets a host that only runs
 * scripts to completion run this one. Its stdin is a pipe from an idle `sleep`, which BSD `script` accepts where
 * it refuses a socket or a FIFO, and which keeps end-of-input from reaching `claude` while the person signs in.
 */
export const SETUP_TOKEN_SCRIPT = [
  `command='stty cols 1000 2>/dev/null; exec claude setup-token'`,
  `dir=$(mktemp -d)`,
  // Kills both halves of the pipeline below, which are this shell's children.
  `trap 'pkill -P $$ 2>/dev/null; rm -rf "$dir"' EXIT`,
  `if script --version >/dev/null 2>&1; then`,
  `  sleep 900 | script -qec "$command" /dev/null > "$dir/out" 2>&1 &`,
  `else`,
  `  sleep 900 | script -q /dev/null bash -c "$command" > "$dir/out" 2>&1 &`,
  `fi`,
  `pid=$!`,
  // Waits for the whole token: a character that cannot be part of it must follow it, a line break counting as one.
  `while kill -0 "$pid" 2>/dev/null && ! tr '\\n' ' ' < "$dir/out" | LC_ALL=C grep -qE '${OAUTH_TOKEN_PREFIX}[A-Za-z0-9_-]+[^A-Za-z0-9_-]'; do sleep 1; done`,
  `cat "$dir/out"`,
].join('\n');

// CSI sequences (colours, cursor moves) and OSC sequences (hyperlinks, titles). They become spaces because the
// terminal UI moves the cursor between words rather than printing a space.
// oxlint-disable-next-line no-control-regex -- terminal escape sequences start with ESC by definition.
const ESCAPE_SEQUENCE = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

// The lookahead requires a character after the token, so a token split across two output chunks is not
// taken while only its first part has arrived.
const TOKEN = new RegExp(`(${OAUTH_TOKEN_PREFIX}[A-Za-z0-9_-]+)(?=[^A-Za-z0-9_-])`);

/** The token in `claude setup-token`'s terminal output so far, once it has been printed whole. */
export const parseSetupToken = (output: string): string | undefined =>
  output.replace(ESCAPE_SEQUENCE, ' ').match(TOKEN)?.[1];
