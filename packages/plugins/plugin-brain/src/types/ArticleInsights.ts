//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { Database, DXN, Filter, Obj, Query, Type } from '@dxos/echo';

/** The foreign-key source of an article's settings; the key's id is the article's. */
const KEY_SOURCE = 'org.dxos.plugin.brain.article';

/** What is read from an article, such as a document or an outline, for everyone in the space. */
export class ArticleInsights extends Type.makeObject<ArticleInsights>(
  DXN.make('org.dxos.type.articleInsights', '0.1.0'),
)(
  Schema.Struct({
    facts: Schema.Struct({ enabled: Schema.Boolean }),
  }),
) {}

/** Every settings object of the article; more than one when two devices each made one before they synced. */
export const query = (article: Obj.Unknown) =>
  Query.select(Filter.foreignKeys(ArticleInsights, [{ source: KEY_SOURCE, id: article.id }]));

/** The one that counts: the oldest, which every device picks alike. */
export const pick = (found: readonly ArticleInsights[]): ArticleInsights | undefined =>
  [...found].sort((left, right) => left.id.localeCompare(right.id)).at(0);

export const find = Effect.fnUntraced(function* (article: Obj.Unknown) {
  return pick(yield* Database.query(query(article)).run);
});

/** Turns the reading of the article for facts on or off. */
export const setFactsEnabled = Effect.fnUntraced(function* (article: Obj.Unknown, enabled: boolean) {
  const existing = yield* find(article);
  if (existing) {
    Obj.update(existing, (existing) => {
      existing.facts.enabled = enabled;
    });
  } else if (enabled) {
    const insights = Obj.make(ArticleInsights, {
      [Obj.Meta]: { keys: [{ source: KEY_SOURCE, id: article.id }] },
      facts: { enabled },
    });
    // Deleted with the article.
    Obj.setParent(insights, article);
    yield* Database.add(insights);
  }
  yield* Database.flush();
});
