//
// Copyright 2026 DXOS.org
//

import { beforeEach, describe, test } from 'vitest';

import { ECHO_WINDOW_MS, type Heard, commonWords, composePrompt, isEcho, makeForwarder, words } from './forwarding.ts';

const NAME = 'Wayne';

describe('avatar forwarding', () => {
  let next = 0;
  const line = (text: string, rest: Partial<Heard> = {}): Heard => ({ id: `line-${next++}`, text, ...rest });
  beforeEach(() => {
    next = 0;
  });

  test('words drop case and punctuation', ({ expect }) => {
    expect(words("Let's call Northpine first!")).toEqual(['let', 's', 'call', 'northpine', 'first']);
    expect(words('  …  ')).toEqual([]);
  });

  test('common words are counted in order', ({ expect }) => {
    expect(commonWords(['call', 'northpine', 'first'], ['let', 's', 'call', 'northpine', 'first'])).toBe(3);
    expect(commonWords(['first', 'northpine', 'call'], ['call', 'northpine', 'first'])).toBe(1);
    expect(commonWords([], ['call'])).toBe(0);
  });

  test('a line that repeats what the avatar was given to say is its echo', ({ expect }) => {
    const spoken = 'I would call Northpine Robotics first, since Grace Liu confirmed the renewal.';
    // Speech recognition respells names and drops words.
    expect(isEcho('I would call North Pine Robotics first since Grace Lew confirmed the renewal.', spoken)).toBe(true);
    expect(isEcho('Which account should we call first, Northpine or Okapi?', spoken)).toBe(false);
  });

  test("the user's line is forwarded", ({ expect }) => {
    const forwarder = makeForwarder({ name: NAME });
    expect(forwarder.judge(line('Which account should we call first, Northpine or Okapi?'), 1_000)).toBe('forward');
  });

  test("the avatar's reply, heard back under the user's identity, is not forwarded", ({ expect }) => {
    const forwarder = makeForwarder({ name: NAME });
    forwarder.spoke('I would call Northpine Robotics first.', 2_000);
    forwarder.spoke('Grace Liu confirmed the renewal last week.', 3_000);
    // Transcription cuts the reply where it likes: one line may span two of the avatar's sentences.
    expect(forwarder.judge(line('I would call Northpine Robotics first. Grace Liu confirmed'), 6_000)).toBe('echo');
    expect(forwarder.judge(line('the renewal last week.'), 7_000)).toBe('echo');
    expect(forwarder.judge(line('And what about Okapi Payments?'), 9_000)).toBe('forward');
  });

  test('an utterance given in chunks is matched as one', ({ expect }) => {
    const forwarder = makeForwarder({ name: NAME });
    forwarder.spoke('Call', 1_000);
    forwarder.spoke('Northpine', 1_050, true);
    forwarder.spoke('first!', 1_100, true);
    expect(forwarder.judge(line('Call Northpine first.'), 3_000)).toBe('echo');
  });

  test("the avatar's words stop marking a line once the window has passed", ({ expect }) => {
    const forwarder = makeForwarder({ name: NAME });
    forwarder.spoke('I would call Northpine Robotics first.', 1_000);
    expect(forwarder.judge(line('I would call Northpine Robotics first.'), 1_000 + ECHO_WINDOW_MS + 1)).toBe('forward');
  });

  test('a line calls-service attributes to the avatar by name is never forwarded', ({ expect }) => {
    const forwarder = makeForwarder({ name: NAME });
    expect(forwarder.judge(line('Something the service never reported.', { name: NAME }), 1_000)).toBe('avatar');
    expect(forwarder.judge(line('A guest of another name.', { name: 'Astrid Holm' }), 1_000)).toBe('forward');
  });

  test("the meeting agent's lines, empty lines and repeated deliveries are not forwarded", ({ expect }) => {
    const forwarder = makeForwarder({ name: NAME });
    expect(forwarder.judge(line('The report is ready.', { agent: true }), 1_000)).toBe('agent');
    expect(forwarder.judge(line('…'), 1_000)).toBe('empty');
    const question = line('Who is Nadia Petrov?');
    expect(forwarder.judge(question, 1_000)).toBe('forward');
    expect(forwarder.judge(question, 1_200)).toBe('seen');
  });

  test('the prompt carries the knowledge, the recent turns and the line', ({ expect }) => {
    const prompt = composePrompt({
      knowledge: 'Northpine Robotics is the largest account.',
      history: [
        { who: 'you', text: 'Hello.' },
        { who: 'avatar', text: 'Hello, how can I help?' },
      ],
      text: 'Which account is the largest?',
    });
    expect(prompt.split('\n')).toEqual([
      'Background, never read aloud: Northpine Robotics is the largest account.',
      'The conversation so far:',
      'They said: Hello.',
      'You said: Hello, how can I help?',
      'They now say: Which account is the largest?',
    ]);
    expect(composePrompt({ knowledge: 'Nothing.', history: [], text: 'Hello.' }).split('\n')).toHaveLength(2);
  });
});
