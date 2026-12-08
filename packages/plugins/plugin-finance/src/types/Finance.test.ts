//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import { Collection } from '@dxos/echo';

import * as Finance from './Finance.ts';

describe('Finance types', () => {
  test('a collection takes the user-facing finance objects', ({ expect }) => {
    const target = Collection.make({ objects: [] });
    expect(ContainerModel.canAdd({ object: Finance.makePortfolio({ name: 'Revolut' }), target })).toBe(true);
    expect(ContainerModel.canAdd({ object: Finance.makeInstrument({ name: 'Apple', symbol: 'AAPL' }), target })).toBe(
      true,
    );
  });
});
