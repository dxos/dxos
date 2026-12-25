//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { type Pipeline } from '@dxos/types';

/**
 * Whether a pipeline can hold a column: one of its own, or one whose view is in its space.
 * Readers of the pipeline may have no access to a view in another space, and would see no column.
 */
export const canHoldColumn = (pipeline: Pipeline.Pipeline, column: Pipeline.Column): boolean => {
  if (pipeline.columns.some(({ view }) => view.uri === column.view.uri)) {
    return true;
  }
  const view = column.view.target;
  return view !== undefined && Obj.getDatabase(view) === Obj.getDatabase(pipeline);
};

/**
 * Removes a column by its view, wherever it is by now.
 * Returns false when the list no longer has it, as after a drag to another pipeline, which then owns the view.
 */
export const removeColumn = (columns: Pick<Pipeline.Column, 'view'>[], viewUri: string): boolean => {
  const index = columns.findIndex(({ view }) => view.uri === viewUri);
  if (index === -1) {
    return false;
  }
  columns.splice(index, 1);
  return true;
};
