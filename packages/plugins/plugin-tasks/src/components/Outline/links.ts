//
// Copyright 2026 DXOS.org
//

import { type Database, EID, Obj, Query, View } from '@dxos/echo';
import { log } from '@dxos/log';
import { describePullRequest, statusIcon, statusTextStyle } from '@dxos/react-ui-task';
import { PullRequest, Task } from '@dxos/types';
import { type AnchorTarget, type LiveItemsSource } from '@dxos/ui-editor';

/** What an outline's chip says of an object beyond its name: a task's status, a pull request's state and approval. */
export const describeLink = (object: Obj.Unknown): AnchorTarget | undefined => {
  if (Obj.instanceOf(PullRequest.PullRequest, object)) {
    return describePullRequest(object);
  }
  if (!Obj.instanceOf(Task.Task, object)) {
    return undefined;
  }

  const status = object.status ?? 'todo';
  return {
    icon: statusIcon(status),
    iconClassNames: statusTextStyle(status),
    iconLabel: Task.StatusOptions.find(({ id }) => id === status)?.title,
  };
};

/** The live results of the view a link names; a link to anything else has none. */
export const createViewItemsSource =
  (db: Database.Database): LiveItemsSource =>
  (url, onChange) => {
    const uri = EID.tryParse(url);
    if (!uri) {
      return () => {};
    }

    let stopped = false;
    let unsubscribeView: (() => void) | undefined;
    let unsubscribeQuery: (() => void) | undefined;
    const follow = (view: View.View) => {
      // A view of another space lists that space's objects, as its editor does.
      const viewDb = Obj.getDatabase(view) ?? db;
      let current: string | undefined;
      const run = () => {
        // A view changes for other reasons too, such as its projection.
        const next = JSON.stringify(view.query.ast);
        if (next === current) {
          return;
        }
        current = next;
        unsubscribeQuery?.();
        unsubscribeQuery = viewDb.query(Query.fromAst(Obj.getSnapshot(view).query.ast)).subscribe(
          ({ results }) =>
            onChange(
              results.filter(Obj.isObject).map((object) => ({
                label: Obj.getLabel(object) ?? Obj.getTypename(object) ?? object.id,
                url: Obj.getURI(object).toString(),
              })),
            ),
          { fire: true },
        );
      };
      unsubscribeView = Obj.subscribe(view, run);
      run();
    };

    db.makeRef<Obj.Unknown>(uri)
      .load()
      .then(
        (object) => {
          if (!stopped && Obj.instanceOf(View.View, object)) {
            follow(object);
          }
        },
        (error) => log('link target not loaded', { url, error }),
      );

    return () => {
      stopped = true;
      unsubscribeView?.();
      unsubscribeQuery?.();
    };
  };
