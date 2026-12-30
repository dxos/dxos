//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Database, Obj } from '@dxos/echo';
import { useObject, useResolveRef } from '@dxos/echo-react';
import { URI } from '@dxos/keys';
import * as Card from '@dxos/react-ui/Card';
import { type ObjectLinkProps, type WidgetDef } from '@dxos/ui-editor';

/** Props of {@link InspectedObject}. */
export type InspectedObjectProps = ObjectLinkProps & {
  /** Resolves the object's URI. */
  db?: Database.Database;
};

/**
 * An object embedded in a message, by name, type and URI. The object's own card is not used, since a plugin's card may
 * edit the object.
 */
export const InspectedObject = ({ db, eid, label }: InspectedObjectProps) => {
  const ref = useMemo(() => (eid && db ? db.makeRef<Obj.Unknown>(URI.make(eid)) : undefined), [eid, db]);
  const [subject] = useObject(useResolveRef(ref));
  const typename = subject && Obj.getTypename(subject);
  return (
    <Card.Root data-testid='assistant.inspector.object'>
      <Card.Header>
        <Card.Title>{(subject && Obj.getLabel(subject)?.trim()) || label || eid}</Card.Title>
      </Card.Header>
      <Card.Row>
        <Card.Text variant='muted' classNames='font-mono text-xs break-all'>
          {typename ? `${typename} ${eid}` : eid}
        </Card.Text>
      </Card.Row>
    </Card.Root>
  );
};

InspectedObject.displayName = 'InspectedObject';

/** The height of the card, reserved so the row is measured near its size before the object resolves. */
const ESTIMATED_HEIGHT = 80;

/** The `objectImage` widget of a transcript whose objects live in `db`. */
export const inspectedObjectWidget = (db?: Database.Database): WidgetDef<ObjectLinkProps> => ({
  block: true,
  estimatedHeight: () => ESTIMATED_HEIGHT,
  heightMode: 'min',
  Component: (props) => <InspectedObject {...props} db={db} />,
});
