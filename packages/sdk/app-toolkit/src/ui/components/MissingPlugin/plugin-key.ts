//
// Copyright 2026 DXOS.org
//

/** The key of the plugin a type is named after: `org.dxos.type.chess.state` is of `org.dxos.plugin.chess`. */
export const getPluginKey = (typename: string): string | undefined => {
  const match = /^(.+)\.type\.([^.]+)/.exec(typename);
  return match ? `${match[1]}.plugin.${match[2]}` : undefined;
};
