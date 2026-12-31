//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useMemo, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import type * as Operation from '@dxos/compute/Operation';
import * as Button from '@dxos/react-ui/Button';

import { type TypeOperation, getTypeOperations, shortTypename } from '#components';

import { type AccessModel } from './access.ts';
import * as Gateway from './Gateway.ts';
import { isVisible } from './handlers.ts';
import { RAIL, ROWS, Section, ServicePill, Verdict, WorkspaceOperationRow } from './parts.tsx';
import { explainVerb, verbByKey } from './verbs.ts';
import { type View, titleIn } from './view.ts';
import { type Actor, type WorkspaceObject } from './workspace.ts';
import { useWorkspace } from './WorkspaceContext.ts';

type Taking = { definition: Operation.Definition.Any; operation: TypeOperation };

/** The operations that take a type, found as the ontology's own panel finds them: among those that plugins contribute. */
const useOperationsTaking = (typename: string): Taking[] => {
  const manager = PluginManagerProvider.usePluginManager();
  const handlers = useAtomValue(manager.capabilities.atomByModule(Capabilities.OperationHandler));
  return useMemo(() => {
    const definitions = Object.values(handlers).flatMap((sets) =>
      sets.flatMap((set) => set.definitions().filter(isVisible)),
    );
    return getTypeOperations(typename, definitions).flatMap((operation) => {
      const definition = definitions.find(({ meta }) => String(meta.key) === operation.key);
      return operation.input && definition ? [{ definition, operation }] : [];
    });
  }, [handlers, typename]);
};

/** What came of a run, in a line. */
type Result = { tag: Gateway.Outcome['_tag']; text: string };

type Offer = {
  /** The answer to whether the caller may; absent where nobody calls or there is nothing to ask of. */
  verdict?: { permitted: boolean; reason?: string };
  /** Why it cannot be run on this object alone. */
  obstacle?: string;
  run?: () => Result;
};

/** What an operation comes to for an object and a caller: a service's by the gateway, any other by its own requirements. */
const offerOf = (key: string, model: AccessModel, actor: Actor | undefined, object: WorkspaceObject): Offer => {
  const { workspace } = model;
  const done: Result = { tag: 'Called', text: workspace.accepted };
  const operation = Gateway.operationByKey(workspace, key);
  const verb = verbByKey(workspace, key);
  const about = operation?.about ?? verb?.about;
  const obstacle = about && about.type !== object.typename ? `Needs a ${about.argument} as well` : undefined;
  if (operation) {
    const resource = Gateway.resourceFor(operation, object);
    if (!resource) {
      return { obstacle: obstacle ?? 'The service holds nothing of this object' };
    }
    if (!actor) {
      return { obstacle };
    }
    const call = Gateway.explain(model, actor, operation, resource, object);
    return {
      verdict: {
        permitted: call.permitted,
        ...(!call.permitted && { reason: Gateway.describeOutcome({ _tag: 'Denied', call }) }),
      },
      obstacle,
      run: () => {
        const outcome = Gateway.invoke(model, actor, operation, resource, object);
        return outcome._tag === 'Called' ? done : { tag: outcome._tag, text: Gateway.describeOutcome(outcome) };
      },
    };
  }
  // Who may do it to another object is not to be said of this one.
  if (!verb || !actor || obstacle) {
    return { obstacle };
  }
  const verdict = explainVerb(model, actor, verb, object);
  return {
    verdict,
    run: () => (verdict.permitted ? done : { tag: 'Denied', text: verdict.reason ?? '' }),
  };
};

export type ObjectOperationsProps = {
  model: AccessModel;
  /** Who would make the calls; nobody makes none. */
  actor?: Actor;
  view: View;
  object: WorkspaceObject;
};

/** The operations that take an object's type, whether the reader may call each on this one, and what came of calling it. */
export const ObjectOperations = ({ model, actor, view, object }: ObjectOperationsProps) => {
  const operations = useOperationsTaking(object.typename);
  return (
    <Section
      title='Operations'
      icon='ph--function--regular'
      note={actor ? undefined : 'choose a viewer to run them'}
      testId='company.item.operations'
    >
      {operations.length === 0 && <p className='text-xs text-fg-subtle'>No operation takes this type.</p>}
      {operations.map(({ definition, operation }) => (
        <OfferRow
          key={operation.key}
          definition={definition}
          operation={operation}
          object={object}
          title={titleIn(view, object.id) ?? 'this object'}
          offer={offerOf(operation.key, model, actor, object)}
        />
      ))}
    </Section>
  );
};

type OfferRowProps = Taking & { object: WorkspaceObject; title: string; offer: Offer };

const OfferRow = ({ definition, operation, object, title, offer }: OfferRowProps) => {
  const { verdict, obstacle, run } = offer;
  const [result, setResult] = useState<Result>();
  const service = Gateway.operationByKey(useWorkspace(), operation.key);
  const filled = operation.inputs.find(({ type }) => type === `Ref<${shortTypename(object.typename)}>`);
  return (
    <div
      className={ROWS}
      data-testid='company.item.operation'
      data-operation={operation.name}
      data-permitted={verdict?.permitted}
    >
      <div className='col-span-2 flex min-w-0 items-center gap-2 py-0.5'>
        <div className='min-w-0 grow'>
          <WorkspaceOperationRow
            operation={definition}
            service={service}
            filled={filled && { argument: filled.name, title }}
          />
        </div>
        {verdict && (
          <Verdict
            allowed={verdict.permitted}
            title={verdict.permitted ? undefined : `Denied: ${verdict.reason ?? ''}`}
          />
        )}
        <span className='flex shrink-0' title={obstacle}>
          <Button.Root
            size='sm'
            icon='ph--play--regular'
            iconSize='xs'
            disabled={!run || obstacle !== undefined}
            data-testid='company.item.operation.run'
            onClick={() => run && setResult(run())}
          >
            Run
          </Button.Root>
        </span>
      </div>
      <div className={RAIL}>{service && <ServicePill name={service.mount} />}</div>
      {result && (
        <>
          <p
            className={`col-span-2 break-words pb-1 ps-4 ${result.tag === 'Called' ? 'text-fg-muted' : 'text-error-text'}`}
            role='status'
            data-testid='company.item.operation.outcome'
            data-outcome={result.tag}
          >
            {result.tag === 'Denied' ? `Denied: ${result.text}` : result.text}
          </p>
          <div className={RAIL} />
        </>
      )}
    </div>
  );
};
