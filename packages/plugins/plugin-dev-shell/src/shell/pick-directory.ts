//
// Copyright 2026 DXOS.org
//

import { DevShellError } from './errors.ts';
import * as Shell from './Shell.ts';

/** The time a person may leave the dialog open; the host clamps it to its own maximum. */
const DIALOG_TIMEOUT_MS = 10 * 60_000;

/**
 * Prints the chosen folder, or nothing when cancelled. The current folder arrives on stdin, ended by a NUL since
 * a path may hold a newline, and reaches AppleScript as an
 * argument, so no path is ever quoted into a script. The app in front (the browser) hosts the dialog, since activating
 * osascript itself takes seconds.
 */
const PICK_DIRECTORY_SCRIPT = `
IFS= read -r -d '' current || true
[ -d "$current" ] || current="$HOME"
if command -v osascript >/dev/null; then
  exec osascript \\
    -e 'on run argv' \\
    -e 'tell application (path to frontmost application as text)' \\
    -e 'activate' \\
    -e 'try' \\
    -e 'set the_folder to choose folder default location (POSIX file (item 1 of argv))' \\
    -e 'return POSIX path of the_folder' \\
    -e 'on error number -128' \\
    -e 'return ""' \\
    -e 'end try' \\
    -e 'end tell' \\
    -e 'end run' \\
    "$current"
elif command -v zenity >/dev/null; then
  zenity --file-selection --directory --filename="$current/"
  status=$?
  [ "$status" -eq 1 ] && exit 0
  exit "$status"
else
  echo 'no folder dialog on this machine: it needs osascript or zenity' >&2
  exit 127
fi
`;

/** Opens the folder dialog of the machine the dev server runs on; `undefined` when it is cancelled. */
export const pickDirectory = async (
  current: string | undefined,
  options?: Shell.ExecOptions,
): Promise<string | undefined> => {
  const { exitCode, stdout, stderr } = await Shell.exec(
    { script: PICK_DIRECTORY_SCRIPT, stdin: `${current ?? ''}\0`, timeout: DIALOG_TIMEOUT_MS },
    options,
  );
  if (exitCode !== 0) {
    throw new DevShellError({ message: 'the folder dialog failed', context: { exitCode, stderr: stderr.trim() } });
  }
  const path = stdout.replace(/\n$/, '');
  return path.length > 1 ? path.replace(/\/$/, '') : path || undefined;
};
