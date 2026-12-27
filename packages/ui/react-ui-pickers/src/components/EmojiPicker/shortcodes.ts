//
// Copyright 2026 DXOS.org
//

export type EmojiName = {
  emoji: string;
  /** The names it goes by (e.g. `heart_eyes`). */
  names: readonly string[];
};

/** Loads the names of every emoji the picker holds, from the database it shares with the picker. */
export const loadEmojiNames = async (): Promise<EmojiName[]> => {
  const { default: data } = await import('@emoji-mart/data');
  if (!isEmojiData(data)) {
    return [];
  }
  const aliases = new Map<string, string[]>();
  for (const [alias, id] of Object.entries(data.aliases)) {
    aliases.set(id, [...(aliases.get(id) ?? []), alias]);
  }
  return Object.values(data.emojis).flatMap(({ id, skins }) =>
    skins[0]?.native ? [{ emoji: skins[0].native, names: [id, ...(aliases.get(id) ?? [])] }] : [],
  );
};

type EmojiData = {
  emojis: Record<string, { id: string; skins: { native?: string }[] }>;
  aliases: Record<string, string>;
};

// The package types its database as `any` JSON.
const isEmojiData = (data: unknown): data is EmojiData =>
  typeof data === 'object' && data !== null && 'emojis' in data && 'aliases' in data;
