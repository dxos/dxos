//
// Copyright 2026 DXOS.org
//

/** Milliseconds a posted task may wait, with none delivered, before its channel is taken for dead. */
const DEAD_AFTER = 250;

export type MessageTasksOptions = {
  createChannel?: () => MessageChannel;
  deadAfter?: number;
};

/**
 * Returns a function that runs each callback in its own later task, in order.
 *
 * One channel serves every task: a port per call would leave an open handle behind each one. The channel is
 * replaced when it stops delivering, because WebKit closes every channel, even one used within a single
 * page, when its network process ends, and reports nothing.
 */
export const createMessageTasks = ({
  createChannel = () => new MessageChannel(),
  deadAfter = DEAD_AFTER,
}: MessageTasksOptions = {}): ((callback: () => void) => void) => {
  const waiting: Array<() => void> = [];
  let channel: MessageChannel | undefined;
  let delivered = 0;
  let watching = false;

  const open = (): MessageChannel => {
    const opened = createChannel();
    opened.port1.onmessage = () => {
      delivered++;
      waiting.shift()?.();
    };
    return opened;
  };

  // One timer while tasks wait, rather than one per task, since a render posts many.
  const watch = () => {
    if (watching) {
      return;
    }
    watching = true;
    const before = delivered;
    setTimeout(() => {
      watching = false;
      if (waiting.length === 0) {
        return;
      }
      if (delivered === before) {
        channel?.port1.close();
        const replacement = open();
        channel = replacement;
        waiting.forEach(() => replacement.port2.postMessage(undefined));
      }
      watch();
    }, deadAfter);
  };

  return (callback) => {
    channel ??= open();
    waiting.push(callback);
    channel.port2.postMessage(undefined);
    watch();
  };
};
