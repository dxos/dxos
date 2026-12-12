//
// Copyright 2026 DXOS.org
//

/**
 * Which lines of the meeting's transcript the avatar is asked to answer. The transcript holds what everyone in the
 * call said, the avatar included, and until calls-service names guests the avatar's lines arrive under the identity
 * that added it: the user's. A line is therefore told apart by what it says: the service reports the words it gave
 * the avatar to speak, and a line that repeats them is the avatar heard back.
 */

/** A line of the transcript, as the avatar's process is told of it. */
export type Heard = {
  /** The transcript message's id. */
  id: string;
  text: string;
  /** The name the line is attributed to, when it is not an identity: a guest calls-service named, or an agent. */
  name?: string;
  /** The meeting's own agent wrote the line. */
  agent?: boolean;
};

/**
 * What is done with a line: `forward` asks the avatar; the others say why not. `echo` is the avatar's own speech
 * recognized by its words, `avatar` by the name calls-service gave it.
 */
export type Verdict = 'forward' | 'echo' | 'avatar' | 'agent' | 'empty' | 'seen';

/** How long after the avatar spoke its words still mark a line as its own. */
export const ECHO_WINDOW_MS = 45_000;

/** The share of a line's words that must be the avatar's, in order, for the line to be its echo. */
export const ECHO_SHARE = 0.6;

/** Ids remembered, so a line the feed delivers twice is asked once. */
const SEEN_LIMIT = 500;

/** A line's words as speech recognition and a language model both write them: lower case, no punctuation. */
export const words = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0);

/** How many of `line`'s words appear in `spoken` in the same order: the longest common subsequence. */
export const commonWords = (line: readonly string[], spoken: readonly string[]): number => {
  let previous = new Array<number>(spoken.length + 1).fill(0);
  for (const word of line) {
    const current = [0];
    for (const [index, other] of spoken.entries()) {
      current.push(word === other ? previous[index] + 1 : Math.max(previous[index + 1], current[index]));
    }
    previous = current;
  }
  return previous[spoken.length];
};

/** Whether `text` is `spoken` heard back: most of its words are the spoken ones, in their order. */
export const isEcho = (text: string, spoken: string): boolean => {
  const line = words(text);
  return line.length > 0 && commonWords(line, words(spoken)) / line.length >= ECHO_SHARE;
};

type Utterance = { text: string; at: number };

export type Forwarder = {
  /** The service gave the avatar `text` to speak at `at` (ms); `more` continues the utterance before it. */
  spoke(text: string, at: number, more?: boolean): void;
  /** Decides what is done with a line that reached the transcript at `at` (ms). */
  judge(line: Heard, at: number): Verdict;
};

/** Tells the avatar's own lines from everyone else's; `name` is the avatar's, as calls-service would label it. */
export const makeForwarder = ({ name }: { name: string }): Forwarder => {
  const utterances: Utterance[] = [];
  const seen: string[] = [];

  return {
    spoke: (text, at, more = false) => {
      const last = utterances.at(-1);
      if (more && last) {
        last.text = `${last.text} ${text}`;
        last.at = at;
      } else {
        utterances.push({ text, at });
      }
    },

    judge: (line, at) => {
      if (seen.includes(line.id)) {
        return 'seen';
      }
      seen.push(line.id);
      seen.splice(0, seen.length - SEEN_LIMIT);
      if (line.agent) {
        return 'agent';
      }
      if (line.name === name) {
        return 'avatar';
      }
      if (words(line.text).length === 0) {
        return 'empty';
      }
      while (utterances.length > 0 && at - utterances[0].at > ECHO_WINDOW_MS) {
        utterances.shift();
      }
      // Against everything recent at once: transcription cuts one utterance into lines of its own choosing.
      const recent = utterances.map(({ text }) => text).join(' ');
      return isEcho(line.text, recent) ? 'echo' : 'forward';
    },
  };
};

/** One turn of the conversation, as the avatar's process attributes it. */
export type Turn = { who: 'you' | 'avatar'; text: string };

/** Turns of the conversation sent back with each question, since a new session of the service remembers nothing. */
const HISTORY_TURNS = 6;

/**
 * What the avatar's model is sent for a line: what it should know, the conversation so far, and the line. The service
 * takes the model's instructions from a context made in its own console, which the story's key cannot make, so they
 * travel with each turn.
 */
export const composePrompt = ({
  knowledge,
  history,
  text,
}: {
  knowledge: string;
  history: readonly Turn[];
  text: string;
}): string =>
  [
    `Background, never read aloud: ${knowledge}`,
    ...(history.length > 0
      ? [
          'The conversation so far:',
          ...history.slice(-HISTORY_TURNS).map((turn) => `${turn.who === 'you' ? 'They' : 'You'} said: ${turn.text}`),
        ]
      : []),
    `They now say: ${text}`,
  ].join('\n');
