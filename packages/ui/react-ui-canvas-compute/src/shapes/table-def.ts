//
// Copyright 2024 DXOS.org
//

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { MAJOR_GRID } from '@dxos/scene';

import { ComputeShape, type CreateShapeProps, createShape } from './defs.ts';

export const TableShape = ComputeShape.mapFields(
  Struct.assign({
    kind: Schema.Literal('table'),
  }),
);

export type TableShape = Schema.Schema.Type<typeof TableShape>;

export type CreateTableProps = CreateShapeProps<TableShape>;

export const createTable = (props: CreateTableProps) =>
  createShape<TableShape>({ kind: 'table', size: { width: 5 * MAJOR_GRID, height: 8 * MAJOR_GRID }, ...props });
