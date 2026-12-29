//
// Copyright 2026 DXOS.org
//

/** Whether `work` settled within `timeoutMs`; without one it waits for as long as that takes. */
export const settlesWithin = async (work: Promise<unknown>, timeoutMs?: number): Promise<boolean> => {
  const settled = work.then(
    () => true,
    () => true,
  );
  if (timeoutMs === undefined) {
    return settled;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([settled, expired]);
  } finally {
    clearTimeout(timer);
  }
};
