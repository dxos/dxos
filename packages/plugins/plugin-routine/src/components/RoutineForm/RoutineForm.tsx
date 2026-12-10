//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { type PropsWithChildren, type ReactNode, type RefObject, useCallback, useMemo } from 'react';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { type Database, DXN, Entity, Filter, Obj, Query, Ref, Scope, Type } from '@dxos/echo';
import { useObject, useQuery, useResolveRef } from '@dxos/echo-react';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import { Form, type FormFieldMap, type FormUpdateMeta, RefField, useFormValues } from '@dxos/react-ui-form';
import * as Banner from '@dxos/react-ui/Banner';
import * as Fieldset from '@dxos/react-ui/Fieldset';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Util from '@dxos/react-ui/Util';

import { RoutineNamespace } from '../../namespace.ts';
import { type ActionStash, switchActionKind, wireTriggers } from '../../util/index.ts';
import { InstructionsEditor } from '../InstructionsEditor/index.ts';
import {
  TriggerForm,
  type TriggerFormInput,
  type TriggerFormValues,
  TriggerSection,
  applyTriggerValues,
  triggerFieldMap,
  triggerFormValues,
} from '../TriggerEditor/index.ts';

//
// Schema — one composite form over the routine's editable surface. The general fields are picked from the
// Routine schema rather than redeclared; the action and trigger sections are discriminated unions rendered
// as nested field sets at their respective paths.
//

// Pick the editable general fields from the Routine schema rather than redeclaring them.
// `SchemaAST` rather than `mapFields`: `Type.getSchema` returns a `Codec`, which carries no field literals.
type GeneralForm = Pick<Routine.Routine, 'name' | 'description'>;
const GeneralFields = SchemaAST.pick(Type.getSchema(Routine.Routine).ast, ['name', 'description']);
// The same fields as a schema, for the root field set that renders them.
const GeneralForm = Schema.make<Schema.Codec<GeneralForm, any>>(GeneralFields);

const RunnableActionForm = Schema.Struct({
  kind: Schema.Literal('runnable'),
  operation: Ref.Ref(Operation.Operation).pipe(Schema.annotate({ title: 'Operation' }), Schema.optional),
});

const InstructionsActionForm = Schema.Struct({
  kind: Schema.Literal('instructions'),
});

// Single action: an Operation (the routine's `spec.runnable`) or an owned Instructions edited inline (the
// instructions content is not a form value — it is a separate owned object, edited by `InstructionsEditor`).
const ActionForm = Schema.Union([RunnableActionForm, InstructionsActionForm]);

type RoutineFormValues = GeneralForm & {
  readonly action?: Schema.Schema.Type<typeof ActionForm>;
  readonly trigger?: TriggerFormValues;
};

// General fields first so the form renders name/description above the action and trigger field sets.
const RoutineFormSchema = Schema.make<Schema.Codec<RoutineFormValues, any>>(
  SchemaAST.assignFields(
    GeneralFields,
    Schema.Struct({
      action: Schema.optional(ActionForm),
      trigger: Schema.optional(TriggerForm),
    }).ast,
  ),
);

/** Flat view of the action union (`Partial` collapses a discriminated union to its common keys). */
type ActionFormInput = {
  readonly kind?: Routine.Kind;
  readonly operation?: Schema.Schema.Type<typeof RunnableActionForm>['operation'];
};

export type RoutineFormProps = {
  db: Database.Database;
  routine: Routine.Routine;
  /** Render the form for display only (e.g. an enabled routine, locked until disabled). */
  readonly?: boolean;
  /** Scroll in a pane of its own (the article); a host that scrolls it (a dialog body) passes `false` to keep its surface. */
  scroll?: boolean;
  /**
   * Commit the edit session; when set, the form renders a Save/Cancel action row (the companion's create
   * flow). A returned promise keeps the Save button disabled until it settles (double-click guard).
   */
  onSave?: () => void | Promise<void>;
  /** Discard the edit session. */
  onCancel?: () => void;
  /** Sections after Triggers that are not form values, such as a pipeline's state; see {@link RoutineFormSection}. */
  children?: ReactNode;
};

/**
 * Composite routine form: a single {@link Form.Root} over `{ name, description, action, trigger }`, with the
 * Actions and Triggers sections rendered as field sets at their paths (the discriminated unions resolve the
 * active member from the current values). Value changes autosave to the routine graph (live editing);
 * `readonly` displays them without edit affordances. The optional Save/Cancel row is used only by the
 * companion's create-from-template flow.
 *
 * The uncontrolled form is keyed by the routine/trigger identities and their spec kinds, so a kind switch
 * (or an external mutation of it) remounts and re-reads the seed values from the graph.
 * TODO(wittjosiah): Replace the kind-switch remount with a reactive `values` source (useObject snapshot
 *  projection) so external mutations flow in without remounting; requires a way to drop stale overrides
 *  for a cleared/changed union subtree.
 *
 * Created with `composable()` so it carries the COMPOSABLE marker and can be the child of
 * `Panel.Content asChild` (forwards ref and merges layout props onto the scroll viewport).
 */
export const RoutineForm = Util.composable<HTMLDivElement, RoutineFormProps>((props, forwardedRef) => {
  const { routine } = props;
  // Subscribe to the routine and its primary trigger so kind changes (from this form or externally)
  // recompute the remount key.
  const [auto] = useObject(routine);
  const trigger = usePrimaryTrigger(routine);
  const [triggerSnapshot] = useObject(trigger);
  const actionStash = getActionStash(routine);

  const formKey = [
    routine.id,
    auto.spec?.kind ?? 'none',
    trigger?.id ?? 'new',
    triggerSnapshot?.spec?.kind ?? 'none',
  ].join(':');

  return (
    <RoutineFormImpl key={formKey} {...props} trigger={trigger} actionStash={actionStash} forwardedRef={forwardedRef} />
  );
});

RoutineForm.displayName = 'RoutineForm';

// Per routine rather than per form, so a remount (a kind switch, Enable, leaving the Overview tab) keeps the action
// the editor switched away from.
const actionStashes = new WeakMap<Routine.Routine, RefObject<ActionStash>>();

const getActionStash = (routine: Routine.Routine): RefObject<ActionStash> => {
  let stash = actionStashes.get(routine);
  if (!stash) {
    stash = { current: {} };
    actionStashes.set(routine, stash);
  }
  return stash;
};

type RoutineFormImplProps = RoutineFormProps & {
  trigger?: Trigger.Trigger;
  actionStash: RefObject<ActionStash>;
  forwardedRef: React.Ref<HTMLDivElement>;
};

const RoutineFormImpl = ({
  db,
  routine,
  trigger,
  readonly = false,
  scroll = true,
  onSave,
  onCancel,
  actionStash,
  forwardedRef,
  children,
  ...props
}: RoutineFormImplProps) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);
  const [auto, updateAuto] = useObject(routine);
  const operations = useOperations(db);

  // Seed once per mount; the uncontrolled form owns edits until the enclosing key remounts it.
  const defaultValues = useMemo<Partial<RoutineFormValues>>(() => {
    const triggerSeed = triggerFormValues(trigger?.spec);
    return {
      name: auto.name,
      description: auto.description,
      // An absent spec means "operation, none chosen yet" (a scaffolded routine always carries an
      // instructions spec, so the only way to clear it is switching to an operation).
      action:
        auto.spec?.kind === 'instructions'
          ? { kind: 'instructions' }
          : { kind: 'runnable', operation: Routine.runnableRef(routine) },
      trigger:
        trigger && triggerSeed ? { ...triggerSeed, enabled: trigger.enabled, remote: trigger.remote } : undefined,
    };
  }, [routine, trigger]);

  const fieldMap = useMemo<FormFieldMap>(
    () => ({
      'action.kind': (fieldProps) =>
        fieldProps.readonly ? null : (
          <ActionKindToggle
            value={(fieldProps.getValue() as Routine.Kind | undefined) ?? 'runnable'}
            onChange={(next) => fieldProps.onValueChange(fieldProps.type, next)}
          />
        ),
      'action.operation': (fieldProps) => (
        <RefField {...fieldProps} db={db} useResults={() => operations} getOptions={getOperationOptions} />
      ),
      ...triggerFieldMap,
    }),
    [db, operations],
  );

  // Route each change to the part of the graph it edits: the general fields autosave onto the routine, the
  // action rewires `spec` (and its owned instructions), and the trigger writes the primary trigger's spec.
  const handleValuesChanged = useCallback(
    (values: Partial<RoutineFormValues>, { changed }: FormUpdateMeta<RoutineFormValues>) => {
      const action: ActionFormInput | undefined = values.action;
      const triggerValues: TriggerFormInput | undefined = values.trigger;
      for (const [path, isChanged] of Object.entries(changed)) {
        if (!isChanged) {
          continue;
        }
        if (path === 'name' || path === 'description') {
          updateAuto((routine) => {
            routine.name = values.name;
            routine.description = values.description;
          });
        } else if (path === 'action.kind') {
          switchActionKind(routine, action?.kind ?? 'runnable', actionStash.current);
        } else if (path === 'action.operation') {
          applyActionOperation(routine, action?.operation);
        } else if (path.startsWith('trigger')) {
          applyTriggerValues(routine, trigger, triggerValues);
        }
      }
    },
    [updateAuto, routine, trigger, actionStash],
  );

  // Revert the trigger kind selection: clearing the spec changes the remount key, so the form re-seeds
  // and the variant picker reappears.
  const handleClearTrigger = useCallback(() => {
    if (trigger) {
      Obj.update(trigger, (trigger) => {
        trigger.spec = undefined;
      });
    }
  }, [trigger]);

  return (
    <Form.Root
      schema={RoutineFormSchema}
      db={db}
      readonly={readonly}
      fieldMap={fieldMap}
      defaultValues={defaultValues}
      onValuesChanged={handleValuesChanged}
      onSave={onSave}
      onCancel={onCancel}
      testId='routine-form'
    >
      <Form.Viewport scroll={scroll} {...Util.composableProps(props)} ref={forwardedRef}>
        <Form.Content>
          <Form.Fields schema={GeneralForm} />

          <RoutineFormSection title={t('actions.title')}>
            <ActionSection db={db} routine={routine} readonly={readonly} />
          </RoutineFormSection>

          {/* TODO(burdon): Support multiple triggers. */}
          <RoutineFormSection title={t('triggers.title')}>
            <TriggerSection readonly={readonly} onClear={handleClearTrigger} />
          </RoutineFormSection>

          {children}

          {/* Save/Cancel for the edit session (value changes autosave to the in-memory graph as they occur). */}
          {onSave && <Form.Actions />}
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

/** A group headed by a field-style label, not `Form.FieldSet`'s section heading, so it reads as one of the form's fields. */
export const RoutineFormSection = ({ title, children }: PropsWithChildren<{ title: string }>) => (
  <Fieldset.Root gutter='inherit'>
    <Fieldset.Legend>{title}</Fieldset.Legend>
    {children}
  </Fieldset.Root>
);

//
// Actions
//

const ACTION_PATH = ['action'];
const TRIGGER_PATH = ['trigger'];

/**
 * The action section: the kind toggle and operation picker are the `action` field set; the owned
 * Instructions (not a form value) is edited inline below it when the instructions kind is active.
 * The owned ref is always locally resolvable, and the enclosing form re-renders this when `spec` changes.
 */
const ActionSection = ({
  db,
  routine,
  readonly,
}: {
  db: Database.Database;
  routine: Routine.Routine;
  readonly?: boolean;
}) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);
  const action = useFormValues<ActionFormInput>('RoutineForm.ActionSection', ACTION_PATH);
  const trigger = useFormValues<TriggerFormInput>('RoutineForm.ActionSection', TRIGGER_PATH);
  const kind = action?.kind ?? 'runnable';
  const instructions = Routine.instructionsRef(routine)?.target;
  // An enabled trigger with no action is skipped on every tick, so say so where the action is picked.
  const unset = kind === 'runnable' && !action?.operation && trigger?.enabled === true;

  return (
    <>
      <Form.Fields path={ACTION_PATH} schema={ActionForm} />
      {unset && !readonly ? (
        <Banner.Root valence='warning' data-testid='routine-form.action-unset'>
          <Banner.Title>{t('action-unset.message')}</Banner.Title>
        </Banner.Root>
      ) : null}
      {kind === 'instructions' && instructions ? (
        <InstructionsEditor db={db} instructions={instructions} readonly={readonly} />
      ) : null}
    </>
  );
};

const ActionKindToggle = ({ value, onChange }: { value: Routine.Kind; onChange: (kind: Routine.Kind) => void }) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);
  return (
    // `type='single'` emits `''` when the selected item is clicked again (toggled off); ignore that and any
    // other non-kind value so it can't fall through and overwrite the current action.
    <ToggleGroup.Root
      type='single'
      value={value}
      onValueChange={(next) => {
        if (next === 'instructions' || next === 'runnable') {
          onChange(next);
        }
      }}
    >
      <ToggleGroup.Item value='instructions'>{t('action-kind.instructions.label')}</ToggleGroup.Item>
      <ToggleGroup.Item value='runnable'>{t('action-kind.operation.label')}</ToggleGroup.Item>
    </ToggleGroup.Root>
  );
};

/** Bind the routine's action to an operation (or clear it). */
const applyActionOperation = (routine: Routine.Routine, operation: ActionFormInput['operation']): void => {
  Obj.update(routine, (routine) => {
    routine.spec = operation ? { kind: 'runnable', runnable: operation } : undefined;
  });
  // Keep the owned trigger's `function`/`input` in sync with the new action.
  wireTriggers(routine);
};

// Operation picker options: surface each operation's registry key (plugin/id) as the option's secondary
// line and sort by name. The `id` derivation mirrors the RefField default so a selected operation ref
// still matches its option.
const getOperationOptions = (results: Entity.Any[]): { id: string; label: string; description?: string }[] =>
  results
    // Hide internal operations: only operations annotated visible are user-bindable as trigger actions.
    .filter((operation) => !Obj.instanceOf(Operation.PersistentOperation, operation) || Operation.isVisible(operation))
    .map((operation) => {
      const id = Entity.getURI(operation, { prefer: 'named' });
      const name = Entity.getLabel(operation) ?? id;
      const key = Obj.instanceOf(Operation.PersistentOperation, operation) ? Operation.getKey(operation) : undefined;
      return { id, label: name, description: key };
    })
    .sort((left, right) => left.label.localeCompare(right.label));

//
// Hooks
//

/** Operations available to bind as an action: registry records (space-resident and plugin-provided) and Scripts. */
const useOperations = (db: Database.Database) =>
  useQuery(
    db,
    Query.select(
      Filter.or(
        Filter.type(DXN.make(Type.getTypename(Operation.PersistentOperation))),
        Filter.type(DXN.make(Type.getTypename(Script.Script))),
      ),
    ).from(Scope.space(), Scope.registry()),
  );

/** Subscribe to the routine and derive its primary (first) trigger. */
const usePrimaryTrigger = (routine: Routine.Routine): Trigger.Trigger | undefined => {
  const [snapshot] = useObject(routine);
  const target = useResolveRef(snapshot.triggers.at(0));
  return Obj.instanceOf(Trigger.Trigger, target) ? target : undefined;
};
