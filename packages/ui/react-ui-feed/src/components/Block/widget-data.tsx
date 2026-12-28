//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, createContext, useContext } from 'react';

const NO_DATA: readonly unknown[] = [];

const WidgetDataContext = createContext<readonly unknown[]>(NO_DATA);

/** Hands a document's widgets the values its tags refer to, which the document itself does not hold. */
export const WidgetDataProvider = ({ data = NO_DATA, children }: PropsWithChildren<{ data?: readonly unknown[] }>) => (
  <WidgetDataContext.Provider value={data}>{children}</WidgetDataContext.Provider>
);

/** The value a tag's `data` attribute refers to; `undefined` when the document came with none. */
export const useWidgetData = (index: string | undefined): unknown => {
  const data = useContext(WidgetDataContext);
  return index === undefined ? undefined : data[Number(index)];
};
