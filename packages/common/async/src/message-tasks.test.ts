//
// Copyright 2026 DXOS.org
//

import { describe, expect, onTestFinished, test } from 'vitest';

import { createMessageTasks } from './message-tasks.ts';
import { sleep } from './timeout.ts';

describe('message tasks', () => {
  const setup = () => {
    const channels: MessageChannel[] = [];
    const post = createMessageTasks({
      createChannel: () => {
        const channel = new MessageChannel();
        channels.push(channel);
        return channel;
      },
      deadAfter: 20,
    });
    onTestFinished(() => channels.forEach(({ port1 }) => port1.close()));
    return { channels, post };
  };

  test('runs callbacks in order, each in a later task, over one channel', async () => {
    const { channels, post } = setup();
    const ran: number[] = [];
    post(() => ran.push(1));
    post(() => ran.push(2));
    expect(ran).toEqual([]);
    await expect.poll(() => ran).toEqual([1, 2]);
    await sleep(50);
    expect(channels).toHaveLength(1);
  });

  test('runs what a dead channel was holding, and what comes after, over a new one', async () => {
    const { channels, post } = setup();
    const ran: number[] = [];
    post(() => ran.push(0));
    await expect.poll(() => ran).toEqual([0]);

    channels[0].port1.close();
    post(() => ran.push(1));
    post(() => ran.push(2));
    await expect.poll(() => ran).toEqual([0, 1, 2]);
    expect(channels).toHaveLength(2);

    post(() => ran.push(3));
    await expect.poll(() => ran).toEqual([0, 1, 2, 3]);
    expect(channels).toHaveLength(2);
  });
});
