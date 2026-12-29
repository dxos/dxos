//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { type SceneMenuCommand, type SceneMenuItem } from '@dxos/react-ui-canvas';
import { RadialMenu } from '@dxos/react-ui-menu';

import { useSceneCommands, useSceneDocument, useSceneServices } from './aspects/index.ts';
import { type CommandTable, LOCKED_COMMANDS } from './commands.ts';
import { type MenuLeadSection } from './config.ts';

/** A ring entry: a command, or a submenu of commands. */
type RadialEntry = SceneMenuCommand | { id: string; label: string; icon: string; items: readonly SceneMenuCommand[] };

/**
 * The ring's layout, clockwise from the top; the slot after the last entry is the lead's (a link end's Start/End). A
 * marking menu is learnt by direction, so each entry has a fixed angle (`LAYOUT_STEP` apart) and keeps it whether or not
 * the lead is there.
 */
const RADIAL_LAYOUT: readonly RadialEntry[] = [
  'undo',
  'redo',
  'paste',
  'copy',
  'delete',
  {
    id: 'arrange',
    label: 'Arrange',
    icon: 'ph--stack--regular',
    items: ['bring-to-front', 'send-to-back', 'snap-to-grid'],
  },
  { id: 'group-menu', label: 'Group', icon: 'ph--selection-plus--regular', items: ['group', 'ungroup', 'make-object'] },
  { id: 'edit', label: 'Edit', icon: 'ph--pencil-simple--regular', items: ['cut', 'duplicate'] },
];

const LAYOUT_STEP = 360 / (RADIAL_LAYOUT.length + 1);

/**
 * The menu's items for where it opened: every layout entry, so each keeps its direction; one the table does not offer
 * there is shown disabled rather than left out. Locked, the commands that edit the scene are left out, as none can run:
 * a submenu of them would be a slice that never opens.
 */
export const radialMenuItems = (
  table: CommandTable,
  offered: readonly SceneMenuItem[],
  readonly = false,
): RadialMenu.ItemData[] => {
  const byId = new Map(offered.map((item) => [item.id, item]));
  const toItem = (id: SceneMenuCommand): RadialMenu.ItemData | undefined => {
    const item = byId.get(id);
    const command = table.get(id);
    const label = item?.label ?? command?.label;
    return label === undefined || (readonly && !LOCKED_COMMANDS.has(id))
      ? undefined
      : { id, label, icon: command?.icon, disabled: item?.disabled ?? true, testId: `radial-${id}` };
  };
  return RADIAL_LAYOUT.flatMap((entry, index) => {
    const angle = LAYOUT_STEP * index;
    if (typeof entry === 'string') {
      const item = toItem(entry);
      return item ? [{ ...item, angle }] : [];
    }
    const items = entry.items.flatMap((id) => toItem(id) ?? []);
    return items.length > 0
      ? [
          {
            id: entry.id,
            label: entry.label,
            icon: entry.icon,
            items,
            disabled: items.every((item) => item.disabled),
            angle,
          },
        ]
      : [];
  });
};

/** The dimension's own section (a link end's markers) as one submenu, in the slot left of the top. */
const leadItem = (lead: MenuLeadSection): RadialMenu.ItemData => ({
  id: 'lead',
  label: lead.label,
  icon: lead.icon,
  angle: LAYOUT_STEP * RADIAL_LAYOUT.length,
  items: lead.items.map(({ id, label, icon, checked, disabled }) => ({
    id,
    label,
    icon,
    checked,
    disabled,
    testId: `radial-${id}`,
  })),
});

/**
 * The right-click menu as a pie (`RadialMenu`), an alternative to `SceneEditor.ContextMenu` a host composes in its place:
 * the same command table, laid out by direction so a stroke picks a command without reading the menu.
 */
export const SceneRadialMenu = ({ size }: Pick<RadialMenu.RootProps, 'size'>) => {
  const { atoms, commands } = useSceneCommands('SceneRadialMenu');
  const { atoms: documentAtoms } = useSceneDocument('SceneRadialMenu');
  const { menuLead } = useSceneServices('SceneRadialMenu');
  const menu = useAtomValue(atoms.menu);
  const table = useAtomValue(atoms.table);
  const readonly = useAtomValue(documentAtoms.readonly);
  // The lead is read once as the menu opens: picking from it closes the menu; it edits the link, so locked it is left out.
  const lead = useMemo(() => (menu && !readonly ? menuLead?.(menu) : undefined), [menu, menuLead, readonly]);
  const items = useMemo(() => {
    const commandItems = menu ? radialMenuItems(table, table.menuItems(menu.kind), readonly) : [];
    return lead ? [...commandItems, leadItem(lead)] : commandItems;
  }, [menu, table, lead, readonly]);

  // The ring opens where the right-click was; the editor's anchor is view-relative, so it is only the fallback.
  const pointerRef = useRef<RadialMenu.Point>(undefined);
  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener('contextmenu', handleContextMenu, true);
    return () => window.removeEventListener('contextmenu', handleContextMenu, true);
  }, []);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<RadialMenu.Point>();
  useLayoutEffect(() => {
    const rect = menu ? anchorRef.current?.getBoundingClientRect() : undefined;
    setPosition(menu ? (pointerRef.current ?? (rect && { x: rect.left, y: rect.top })) : undefined);
    pointerRef.current = undefined;
  }, [menu]);

  return (
    <>
      <span
        ref={anchorRef}
        className='absolute size-0 pointer-events-none'
        style={{ left: menu?.at.x ?? 0, top: menu?.at.y ?? 0 }}
      />
      <RadialMenu.Root
        items={items}
        open={position !== undefined}
        position={position}
        submenuLayout='arc'
        size={size}
        onOpenChange={(open) => !open && commands.setMenu(undefined)}
        onSelect={(item) => {
          const choice = lead?.items.find((candidate) => candidate.id === item.id);
          choice ? choice.run() : table.get(item.id)?.run();
        }}
      >
        <RadialMenu.Content />
      </RadialMenu.Root>
    </>
  );
};

SceneRadialMenu.displayName = 'SceneRadialMenu';
