//
// Copyright 2026 DXOS.org
//

import { Filter, Obj } from '@dxos/echo';
import { Pipeline } from '@dxos/types';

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
 * Deletes a column at once, and then its view unless a pipeline still shows it, as after a drag to another pipeline.
 */
export const deleteColumn = async (pipeline: Pipeline.Pipeline, { view: viewRef }: Pipeline.Column): Promise<void> => {
  const db = Obj.getDatabase(pipeline);
  const isColumn = ({ view }: Pick<Pipeline.Column, 'view'>) => view.uri === viewRef.uri;
  const index = pipeline.columns.findIndex(isColumn);
  if (!db || index === -1) {
    return;
  }

  // Before anything is awaited, so that a column that comes back meanwhile is not the one deleted.
  Obj.update(pipeline, (pipeline) => {
    pipeline.columns.splice(index, 1);
  });

  const view = await viewRef.load();
  const pipelines = await db.query(Filter.type(Pipeline.Pipeline)).run();
  if (!pipelines.some(({ columns }) => columns.some(isColumn))) {
    db.remove(view);
  }
};
