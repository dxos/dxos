//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { SearchList } from '@dxos/react-ui-search';

import type * as Protocol from '../../workspace/Protocol.ts';
import { api } from '../client.ts';
import { type Choice, filterChoices, headChoices } from '../compareChoices.ts';

/** A tree row is the repository's own: the whole tree's root, or the root of a comparison. */
export const isRepoRow = (id: string): boolean => id.startsWith('repo:') || id === 'chg:repo';

const WHOLE_TREE = 'whole';

/**
 * The repository row's context menu: what the tree shows — the whole repository, the working tree's
 * changes, an open pull request or a branch — picked by name or, for a pull request, by number.
 */
export const RepoMenu = ({
  x,
  y,
  comparing,
  base,
  onPick,
  onClose,
}: {
  x: number;
  y: number;
  comparing: boolean;
  /** What a branch is compared against: the comparison's own base, or else the default. */
  base?: string;
  /** `undefined` for the whole repository, with nothing compared. */
  onPick: (compare: Protocol.Comparison | undefined) => void;
  onClose: () => void;
}) => {
  const [refs, setRefs] = useState<Protocol.Refs>();
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api.listRefs().then(
      (result) => live && setRefs(result),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    const handlePointer = (event: PointerEvent) =>
      event.target instanceof Node && !ref.current?.contains(event.target) && onClose();
    window.addEventListener('keydown', handleKey);
    window.addEventListener('pointerdown', handlePointer, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('pointerdown', handlePointer, true);
    };
  }, [onClose]);

  const choices = useMemo(() => headChoices(refs, base ?? refs?.base ?? 'origin/main'), [refs, base]);
  const whole = 'whole repository'.includes(query.trim().toLowerCase());
  const shown: readonly Choice[] = filterChoices(choices, query, true);

  return createPortal(
    <div
      ref={ref}
      className='bg-base-surface border-separator fixed z-50 flex w-[420px] flex-col rounded-md border p-1 shadow-lg'
      style={{
        left: Math.max(8, Math.min(x, window.innerWidth - 428)),
        top: Math.max(8, Math.min(y, window.innerHeight - 440)),
      }}
      data-testid='repo-menu'
    >
      <SearchList.Root onSearch={setQuery} resetSelectionOnChange>
        <SearchList.Input autoFocus placeholder='Pull request or branch…' data-testid='repo-menu-input' />
        <SearchList.Viewport classNames='max-h-[24rem]'>
          {!whole && shown.length === 0 && <SearchList.Empty />}
          {whole && (
            <SearchList.Item
              value={WHOLE_TREE}
              label='Whole repository'
              icon='ph--tree-structure--regular'
              suffix={comparing ? undefined : 'shown'}
              onSelect={() => onPick(undefined)}
            />
          )}
          {shown.map((choice) => (
            <SearchList.Item
              key={choice.id}
              value={choice.id}
              label={choice.label}
              icon={choice.icon}
              suffix={choice.description}
              onSelect={() => onPick(choice.compare)}
            />
          ))}
        </SearchList.Viewport>
      </SearchList.Root>
    </div>,
    document.body,
  );
};
