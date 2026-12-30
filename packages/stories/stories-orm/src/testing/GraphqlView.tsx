//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { type Database, type Type } from '@dxos/echo';
import * as Graphql from '@dxos/echo-graphql';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type EditorController } from '@dxos/react-ui-editor';
import { type SourceTab } from '@dxos/react-ui-explorer/testing';
import { GraphqlEditor } from '@dxos/react-ui-query';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as Toolbar from '@dxos/react-ui/Toolbar';

/** A query a reader may pick, to see what the schema of a source can ask. */
export type GraphqlExample = { label: string; query: string };

export type GraphqlViewProps = {
  db: Database.Database;
  /** The types the schema is made of. */
  types: readonly Type.AnyEntity[];
  /** The first is in the editor when the view opens. */
  examples: readonly GraphqlExample[];
  /** Holds the query and its answer while the view is unmounted, so a tab that is opened again shows them. */
  session?: { current: GraphqlSession };
};

type Answer = { data?: unknown; error?: string; ms?: number; truncated?: string };

/** The query a reader left in the view, and the answer it had. */
export type GraphqlSession = { text?: string; answer?: Answer };

/**
 * A GraphQL editor over the types of a mounted source. A query runs when asked and not as it is typed, since each run
 * is requests to the service behind the mount, which may count them.
 */
export const GraphqlView = ({ db, types, examples, session }: GraphqlViewProps) => {
  const schema = useMemo(() => Graphql.makeSchema({ types }), [types]);
  const editorRef = useRef<EditorController>(null);
  const [restored] = useState(session?.current.answer);
  const [initial] = useState(session?.current.text ?? examples[0]?.query ?? '');
  const [text, setText] = useState(initial);
  const [answer, setAnswer] = useState<Answer>(restored ?? {});
  useEffect(() => {
    if (session) {
      session.current = { text, answer };
    }
  }, [session, text, answer]);
  const [running, setRunning] = useState(false);
  const runRef = useRef(0);

  const problem = useMemo(() => {
    if (Result.isFailure(schema)) {
      return schema.failure.message;
    }
    const compiled = Graphql.compile(schema.success, text);
    return Result.isFailure(compiled) ? Graphql.formatError(compiled.failure) : undefined;
  }, [schema, text]);

  const run = useCallback(
    (query: string) => {
      if (Result.isFailure(schema) || Result.isFailure(Graphql.compile(schema.success, query))) {
        return;
      }
      const id = ++runRef.current;
      const started = performance.now();
      setRunning(true);
      void EffectEx.runPromise(Graphql.execute(schema.success, db, query)).then((result) => {
        // A later run has the answer the reader waits for.
        if (id !== runRef.current) {
          return;
        }
        setRunning(false);
        setAnswer({
          // The executor builds each object on a null prototype, which the highlighter prints as null.
          data: result.data ? JSON.parse(JSON.stringify(result.data)) : undefined,
          error: result.errors?.map((error) => error.message).join('; '),
          ms: Math.round(performance.now() - started),
          truncated: Array.isArray(result.extensions?.truncated) ? result.extensions.truncated.join(', ') : undefined,
        });
      });
    },
    [schema, db],
  );

  // The view opens on the answer of its first example, or on the answer it had when it was last open.
  useEffect(() => {
    if (!restored) {
      run(initial);
    }
  }, [run, initial, restored]);

  const diagnose = useCallback(
    (text: string) => {
      const compiled = Result.isSuccess(schema) ? Graphql.compile(schema.success, text) : undefined;
      const error = compiled && Result.isFailure(compiled) ? compiled.failure : undefined;
      return text.trim().length > 0 && error?.location ? { ...error.location, message: error.message } : undefined;
    },
    [schema],
  );

  const options = useMemo(() => examples.map(({ label }) => ({ value: label, label })), [examples]);
  const handleExample = useCallback(
    (label: string) => {
      const example = examples.find((candidate) => candidate.label === label);
      if (example) {
        editorRef.current?.setText?.(example.query);
        setText(example.query);
        run(example.query);
      }
    },
    [examples, run],
  );

  // A run in flight hides the error of the run before it, and not what is wrong with the text now.
  const error = problem ?? (running ? undefined : answer.error);
  const time = answer.ms === undefined ? '' : `${answer.ms} ms`;
  const status =
    error ?? (running ? 'Running…' : answer.truncated ? `${time} · may be incomplete: ${answer.truncated}` : time);
  return (
    <Panel.Root data-testid='graphql-view'>
      <Panel.Header>
        <Toolbar.Root>
          <Select.Root
            items={options}
            defaultValue={options[0] ? [options[0].value] : []}
            onValueChange={({ value: [label] }) => handleExample(label)}
          >
            <Select.Trigger placeholder='Example' aria-label='Example' data-testid='graphql-view.example' />
            <Select.Content>
              {options.map((item) => (
                <Select.Item key={item.value} item={item} />
              ))}
            </Select.Content>
          </Select.Root>
          <Button.Root disabled={problem !== undefined} onClick={() => run(text)} data-testid='graphql-view.run'>
            Run
          </Button.Root>
          <Toolbar.Text
            classNames={error ? 'text-error-text truncate' : 'text-description truncate'}
            data-testid='graphql-view.status'
          >
            {status}
          </Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='grid grid-cols-2 grid-rows-[minmax(0,1fr)] divide-x divide-separator overflow-hidden'>
        <div className='overflow-auto p-2' data-testid='graphql-view.editor'>
          <GraphqlEditor ref={editorRef} value={initial} diagnose={diagnose} onChange={setText} />
        </div>
        {/* A GraphQL result is a tree shaped by the query, which a list of rows would lose. */}
        <JsonHighlighter data={answer.data} classNames='text-xs' testId='graphql-view.result' />
      </Panel.Body>
    </Panel.Root>
  );
};

/**
 * A tab that asks a source in GraphQL, of the database the source is mounted into; none until there is a database.
 * A tab that is not shown is unmounted, so what the reader typed is kept here.
 */
export const useGraphqlTab = (
  db: Database.Database | undefined,
  types: readonly Type.AnyEntity[],
  examples: readonly GraphqlExample[],
): SourceTab[] => {
  const session = useRef<GraphqlSession>({});
  return useMemo(
    () =>
      db
        ? [
            {
              value: 'graphql',
              label: 'GraphQL',
              content: <GraphqlView db={db} types={types} examples={examples} session={session} />,
            },
          ]
        : [],
    [db, types, examples],
  );
};
