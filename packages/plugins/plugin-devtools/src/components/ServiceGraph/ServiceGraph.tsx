//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { type Scene, SvgFile } from '@dxos/diagram';
import * as SceneSvg from '@dxos/plugin-illustrator/SceneSvg';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { type ServiceNode, layout, toDsl } from './layout.ts';

export type ServiceGraphProps = Util.ThemedClassName<{
  /** The viewer's own host: its frame is drawn first and tinted as local. */
  hostId: string;
  services: readonly ServiceBroker.ServiceInfo[];
  /** The selected box's DSL id. */
  selected?: string;
  onSelect?: (id: string | undefined, node: ServiceNode | undefined) => void;
}>;

/**
 * The services and their dependencies, drawn by the illustrator: one frame per host, one box per provider, and a
 * dashed `depends-on` arrow per requirement. A provider not yet built is drawn with a dashed outline.
 */
export const ServiceGraph = ({ classNames, hostId, services, selected, onSelect }: ServiceGraphProps) => {
  const { source, nodes } = useMemo(() => toDsl(hostId, services), [hostId, services]);
  // Keyed on the source alone, so a service being built or called restyles without a relayout.
  const objects = useMemo(() => layout(source).objects, [source]);
  const styled = useMemo(() => objects.map((object) => styleObject(object, nodes.get(object.id))), [objects, nodes]);
  // Drawn at the scene's own scale and scrolled: fitted to a panel, a graph of dozens of services is unreadable.
  const size = useMemo(() => {
    const [, , width, height] = SvgFile.resolveScene(objects).viewBox.split(' ').map(Number);
    return { width, height };
  }, [objects]);

  const selection = useMemo(() => (selected ? [selected] : []), [selected]);
  const handleSelectionChange = useCallback(
    (ids: readonly string[]) => {
      const id = ids.find((id) => nodes.has(id));
      onSelect?.(id, id ? nodes.get(id) : undefined);
    },
    [nodes, onSelect],
  );

  return (
    <div className={mx('dx-cover overflow-auto p-4', classNames)} data-testid='service-graph'>
      <div style={size}>
        <SceneSvg.SceneSvg
          classNames='max-w-none'
          objects={styled}
          selection={selection}
          onSelectionChange={handleSelectionChange}
        />
      </div>
    </div>
  );
};

/** Draws an unbuilt provider's box dashed; the drawn object carries the DSL id of the box it stands for. */
const styleObject = (object: Scene.WorldObject, node: ServiceNode | undefined): Scene.WorldObject => {
  if (node?.kind !== 'service' || node.service.built) {
    return object;
  }
  return {
    ...object,
    elements: object.elements.map((element) => (element.kind === 'rect' ? { ...element, stroke: 'dashed' } : element)),
  };
};
