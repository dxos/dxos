//
// Copyright 2026 DXOS.org
//

import { createContext, useContext } from 'react';

/** Opens the host's folder dialog at `current`, and resolves with the chosen absolute path; `undefined` if cancelled. */
export type DirectoryPicker = (current: string | undefined) => Promise<string | undefined>;

const DirectoryPickerContext = createContext<DirectoryPicker | undefined>(undefined);

/** Installed by a host that can open a folder dialog: a web page alone never learns a folder's absolute path. */
export const DirectoryPickerProvider = DirectoryPickerContext.Provider;

export const useDirectoryPicker = (): DirectoryPicker | undefined => useContext(DirectoryPickerContext);
