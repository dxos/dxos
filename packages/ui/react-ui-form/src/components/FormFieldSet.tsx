//
// Copyright 2026 DXOS.org
//

import React, { Children, type PropsWithChildren, type ReactNode, useState } from 'react';

import * as Collapsible from '@dxos/react-ui/Collapsible';
import * as Fieldset from '@dxos/react-ui/Fieldset';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { type FormPresentation } from '#types';

import { FOREIGN_FIELDS_ATTRIBUTE, useFormContext } from '../hooks/index.ts';

const FORM_FIELDSET_NAME = 'Form.FieldSet';

export type FormFieldSetProps = PropsWithChildren<{
  'label'?: string;
  /** Plain text under the legend (the current FieldSet renders markdown; see SPIKE.md). */
  'description'?: string;
  /** The legend ends with a disclosure button that folds the body. */
  'collapsible'?: boolean;
  'defaultOpen'?: boolean;
  /** Controlled open state; with it, `onOpenChange` reports each toggle. */
  'open'?: boolean;
  'onOpenChange'?: (open: boolean) => void;
  /** Controls acting on the group, at the end of its legend row. */
  'actions'?: ReactNode;
  /** A nested object's group: its fields bordered and indented under the legend. Set by the dispatcher, never read from context. */
  'nested'?: boolean;
  /** The fields edit another object than the form's own does (an inline reference's target). */
  'foreign'?: boolean;
  /** The set's presentation in place of the form's layout, as a field override's is. */
  'presentation'?: FormPresentation;
  'data-testid'?: string;
}>;

/**
 * A grid `Fieldset` (`gutter='inherit'`): a `group` named by its legend that is a subgrid of the enclosing grid, so
 * fields keep the form's columns at any depth. A nested object's fields are an `inset` set under its legend (bordered and
 * indented on its host's surface, never a surface step); a collapsible set ends its legend with a disclosure button and folds a Collapsible
 * Content that is itself a subgrid.
 */
export const FormFieldSet = ({
  children,
  label,
  description,
  collapsible,
  defaultOpen = true,
  'open': openProp,
  onOpenChange,
  actions,
  nested,
  foreign,
  presentation,
  'data-testid': testId,
}: FormFieldSetProps) => {
  const { layout } = useFormContext(FORM_FIELDSET_NAME);
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const marks = foreign ? { [FOREIGN_FIELDS_ATTRIBUTE]: '' } : undefined;
  const showLabel = (presentation ?? layout) !== 'inline' && !!label;
  const canCollapse = !!collapsible && showLabel && Children.toArray(children).length > 0;
  const helper = description && <Fieldset.HelperText>{description}</Fieldset.HelperText>;
  const legend = showLabel && (
    <Fieldset.Legend
      size={nested ? undefined : 'md'}
      variant={nested ? undefined : 'section'}
      data-nested={nested ? '' : undefined}
    >
      {label}
      {actions}
      {canCollapse && (
        <SystemButton.Disclosure
          variant='ghost'
          label={label}
          expanded={open}
          onExpandedChange={setOpen}
          data-testid={testId && `${testId}.disclosure`}
        />
      )}
    </Fieldset.Legend>
  );

  // A nested object's legend (and its disclosure) heads the border rather than sitting inside it: only the fields are
  // bordered, so the label lines up with the host's other labels.
  const fields = nested ? (
    <Fieldset.Root gutter='inherit' inset>
      {children}
    </Fieldset.Root>
  ) : (
    children
  );

  if (canCollapse) {
    return (
      <Collapsible.Root asChild open={open} onOpenChange={({ open }) => setOpen(open)}>
        <Fieldset.Root gutter='inherit' {...marks} data-testid={testId}>
          {legend}
          {helper}
          <Collapsible.Content gutter='inherit'>{fields}</Collapsible.Content>
        </Fieldset.Root>
      </Collapsible.Root>
    );
  }

  return (
    <Fieldset.Root gutter='inherit' {...marks} data-testid={testId}>
      {legend}
      {helper}
      {fields}
    </Fieldset.Root>
  );
};

FormFieldSet.displayName = FORM_FIELDSET_NAME;
