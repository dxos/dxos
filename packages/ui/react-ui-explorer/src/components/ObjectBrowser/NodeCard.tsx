//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent, type RefCallback, forwardRef } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Field from '@dxos/react-ui/Field';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Typography from '@dxos/react-ui/Typography';
import { type ThemedClassName } from '@dxos/ui-types';

import {
  IN_PORT,
  type ObjectNavigatorField,
  type ObjectNavigatorNode,
  type ObjectNavigatorProperty,
  OUT_PORT,
} from '../../model/index.ts';

export type ObjectNavigatorCardMode = 'compact' | 'full';

/** Which fields a full card shows: every property, or only the references (the fields that carry ports). */
export type ObjectNavigatorFieldMode = 'all' | 'references';

/** Registers the element a set of ports sits beside, so links attach at its height. */
export type PortRef = (ports: readonly string[]) => RefCallback<HTMLElement>;

export type NodeCardProps = ThemedClassName<{
  node: ObjectNavigatorNode;
  mode?: ObjectNavigatorCardMode;
  fieldMode?: ObjectNavigatorFieldMode;
  /** Reference fields, in port order; a full card draws each with a port level with its value. */
  fields?: readonly ObjectNavigatorField[];
  /** Relation ports; a full card puts them on its header. */
  relations?: readonly string[];
  selected?: boolean;
  /** Greyed out because it does not match the current search. */
  dimmed?: boolean;
  portRef?: PortRef;
  onSelect?: (event: { additive: boolean }) => void;
  /** Called when a reference field is clicked, to select what it points at. */
  onSelectField?: (field: ObjectNavigatorField) => void;
  /** Opens what the node stands for; with the node's `openLabel`, the header carries a button for it. */
  onOpen?: () => void;
}>;

export const DEFAULT_NODE_ICON = 'ph--cube--regular';

/** Hovering a card draws its border in the links' highlight colour and keeps its surface. */
export const HOVER_BORDER = 'hover:[background:var(--surface-bg)] hover:border-accent-text';

/** Greys out an object that does not match the current search, keeping it in place. */
export const DIMMED = 'opacity-40';

/** Fades between dimmed and normal as the search changes. */
export const DIM_TRANSITION = 'transition-opacity duration-200 motion-reduce:transition-none';

/** A field's label as a static form row draws it; the smallest size keeps a card's fields dense. */
const FieldLabel = ({ label }: { label: string }) => (
  <Field.Root>
    <Field.Header size='xs'>
      <Typography.Text truncate>{label}</Typography.Text>
    </Field.Header>
  </Field.Root>
);

/** A read-only field laid out as a static form row: the label above the value. */
const StaticField = ({ label, value }: { label: string; value: string }) => (
  <>
    <FieldLabel label={label} />
    {/* Cards hold no controls, so values drop the padding that aligns them with inputs. */}
    <Typography.Text truncate classNames='py-0'>
      {value}
    </Typography.Text>
  </>
);

const PropertyFields = ({ properties }: { properties: readonly ObjectNavigatorProperty[] }) =>
  properties.map((property) => <StaticField key={property.label} label={property.label} value={property.value} />);

/** The node's properties: one column, or two when any property names its column. */
const Properties = ({ properties }: { properties: readonly ObjectNavigatorProperty[] }) => {
  if (!properties.some((property) => property.column)) {
    return <PropertyFields properties={properties} />;
  }

  return (
    <Layout.Grid cols={2} gap='sm'>
      <Layout.Flex column>
        <PropertyFields properties={properties.filter((property) => property.column !== 'end')} />
      </Layout.Flex>
      <Layout.Flex column>
        <PropertyFields properties={properties.filter((property) => property.column === 'end')} />
      </Layout.Flex>
    </Layout.Grid>
  );
};

/**
 * A reference field: its label, then a clickable row of the referenced type's icon (in the card's start rail) and the
 * value, so the icon and port line up with the value and only the value highlights.
 */
const ReferenceField = ({
  field,
  valueRef,
  onSelect,
}: {
  field: ObjectNavigatorField;
  valueRef?: RefCallback<HTMLElement>;
  onSelect?: (field: ObjectNavigatorField) => void;
}) => (
  <>
    <FieldLabel label={field.label} />
    <Card.Row
      leading={<Icon.Icon icon={field.icon ?? DEFAULT_NODE_ICON} hue={field.hue} />}
      onClick={
        onSelect
          ? (event: MouseEvent) => {
              // The row selects its targets, not the card around it.
              event.stopPropagation();
              onSelect(field);
            }
          : undefined
      }
      ref={valueRef}
    >
      <Typography.Text truncate>{field.value}</Typography.Text>
    </Card.Row>
  </>
);

/**
 * One object: a header in compact mode, with every link at the header's edges; in full mode its description and fields
 * below, each reference field with its own outbound port.
 */
export const NodeCard = forwardRef<HTMLDivElement, NodeCardProps>(
  (
    {
      classNames,
      node,
      mode = 'compact',
      fieldMode = 'all',
      fields = [],
      relations = [],
      selected,
      dimmed,
      portRef,
      onSelect,
      onSelectField,
      onOpen,
      ...props
    },
    forwardedRef,
  ) => {
    const handleClick = (event: MouseEvent) => onSelect?.({ additive: event.shiftKey || event.metaKey });
    const full = mode === 'full';
    const properties = full && fieldMode === 'all' ? (node.properties ?? []) : [];
    const references = full ? fields : [];
    const headerPorts = full ? [IN_PORT, OUT_PORT, ...relations] : [IN_PORT, OUT_PORT];

    return (
      <Card.Root
        {...props}
        classNames={[HOVER_BORDER, DIM_TRANSITION, dimmed && DIMMED, classNames]}
        grid
        selected={selected}
        onClick={onSelect ? handleClick : undefined}
        data-testid='object-navigator.node'
        data-node-id={node.id}
        ref={forwardedRef}
      >
        <Card.Header ref={portRef?.(headerPorts)}>
          <Layout.Block>
            <Icon.Icon icon={node.icon ?? DEFAULT_NODE_ICON} hue={node.hue} />
          </Layout.Block>
          <Card.Title truncate>{node.label}</Card.Title>
          {onOpen && node.openLabel && (
            <Button.Root
              variant='ghost'
              icon='ph--arrow-square-out--regular'
              iconOnly
              label={node.openLabel}
              onClick={(event: MouseEvent) => {
                // The button opens the object; the card around it selects.
                event.stopPropagation();
                onOpen();
              }}
              data-testid='object-navigator.node.open'
            />
          )}
        </Card.Header>
        {full && (!!node.description || properties.length > 0 || references.length > 0) && (
          <Card.Body>
            {node.description && <Card.Description>{node.description}</Card.Description>}
            <Properties properties={properties} />
            {references.map((field) => (
              <ReferenceField
                key={field.port}
                field={field}
                valueRef={portRef?.([field.port])}
                onSelect={onSelectField}
              />
            ))}
          </Card.Body>
        )}
      </Card.Root>
    );
  },
);

NodeCard.displayName = 'NodeCard';
