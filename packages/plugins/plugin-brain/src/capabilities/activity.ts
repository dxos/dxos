//
// Copyright 2026 DXOS.org
//

import { Transaction } from '@codemirror/state';
import { type EditorView, ViewPlugin } from '@codemirror/view';
import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { Obj, Ref } from '@dxos/echo';
import { log } from '@dxos/log';
import * as MarkdownCapabilities from '@dxos/plugin-document/MarkdownCapabilities';

import { ArticleInsights, BrainCapabilities, BrainOperation } from '#types';

import { type Activity, makeActivityMonitor } from '../activity.ts';
import { type Article, blocksOf, isArticle } from '../article-text.ts';
import { ArticleNotReadError } from '../errors.ts';

/**
 * Reads a document or an outline while it is open: once when its editor opens, for what is unread, then after edits
 * made in that editor. A rich text document has an editor of its own, so it is read only when its companion opens.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilities = yield* Capability.Service;

    // An article can be open twice; the one opened last is scrolled.
    const open = new Map<string, readonly EditorView[]>();
    const editors: BrainCapabilities.ArticleEditors = {
      register: (article, view) => {
        open.set(article, [...(open.get(article) ?? []), view]);
        return () => {
          open.set(
            article,
            (open.get(article) ?? []).filter((other) => other !== view),
          );
        };
      },
      get: (article) => open.get(article)?.at(-1),
    };

    const analyze = (article: Article, activity?: Activity): Effect.Effect<void, ArticleNotReadError> => {
      const db = Obj.getDatabase(article);
      if (!db) {
        return Effect.void;
      }
      return Effect.gen(function* () {
        // Writing starts nothing in an article that nobody ever turned on; one turned off still notes what is removed.
        const settings = yield* Effect.promise(() => db.query(ArticleInsights.query(article)).run());
        if (settings.length === 0) {
          return;
        }
        const { invokePromise } = capabilities.get(Capabilities.OperationInvoker);
        const { error } = yield* Effect.promise(() =>
          invokePromise(
            BrainOperation.AnalyzeArticle,
            { subject: Ref.make(article), ...activity },
            { spaceId: db.spaceId },
          ),
        );
        if (error) {
          return yield* Effect.fail(new ArticleNotReadError({ cause: error }));
        }
      }).pipe(Effect.tapCause((cause) => Effect.sync(() => log.warn('article not read', { cause }))));
    };

    const extensions = Capability.contribute(MarkdownCapabilities.ExtensionProvider, [
      ({ document, subject, reviewBranch, branchText }) => {
        const article = document ?? subject;
        // A branch is a proposal: what it says is not in the document yet.
        if (!isArticle(article) || reviewBranch || branchText) {
          return undefined;
        }
        return ViewPlugin.define((view) => {
          const unregister = editors.register(Obj.getURI(article), view);
          const monitor = Effect.runSync(
            makeActivityMonitor({
              blocksOf: (text) => blocksOf(article, text),
              run: (activity) => analyze(article, activity),
            }),
          );
          Effect.runFork(analyze(article).pipe(Effect.ignoreCause));
          return {
            update: ({ transactions }) => {
              for (const transaction of transactions) {
                // Not by user event, which an outline's own commands do not set.
                if (transaction.docChanged && !transaction.annotation(Transaction.remote)) {
                  monitor.change(transaction.startState.doc, transaction.newDoc);
                }
              }
            },
            destroy: () => {
              unregister();
              monitor.close();
            },
          };
        });
      },
    ]);

    return [Capability.contribute(BrainCapabilities.ArticleEditors, editors), extensions];
  }),
);
