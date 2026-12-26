//
// Copyright 2026 DXOS.org
//

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;

/** Joins path segments; a control character, so no test title can contain it. */
export const PATH_SEPARATOR = '\u001F';

/** 64-bit FNV-1a: synchronous, and the same in a worker, a browser and Node. */
const hash = (text: string): string => {
  let value = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    value = BigInt.asUintN(64, (value ^ BigInt(byte)) * FNV_PRIME);
  }
  return value.toString(16).padStart(16, '0');
};

export const pathKey = (path: readonly string[]): string => path.join(PATH_SEPARATOR);

/** A test's identity across runs. The file is left out, so moving a test keeps its history. */
export const testId = ({ path, variant }: { path: readonly string[]; variant?: string }): string =>
  hash([...path, `\u0000${variant ?? ''}`].join(PATH_SEPARATOR));

/** The same run, attempt and shard give the same id, so a repeated push is recognized. */
export const reportId = ({ runId, attempt, shard }: { runId: string; attempt?: number; shard?: string }): string =>
  hash([runId, String(attempt ?? 1), shard ?? ''].join(PATH_SEPARATOR));
