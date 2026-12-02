//
// Copyright 2020 DXOS.org
//

export type ObjectMutator<T> = [
  T, // Current value.
  (data: T) => void, // Set value.
  (mutation: any) => T, // Apply update mutation.
];
