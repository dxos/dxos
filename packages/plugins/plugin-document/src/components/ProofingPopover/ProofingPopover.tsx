//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Menu from '@dxos/react-ui/Menu';

import { type ActiveFinding } from '../../extensions/proofing/index.ts';
import { MarkdownNamespace } from '../../namespace.ts';
import { MAX_SUGGESTIONS, type SpellChecker } from '../../proofing/index.ts';

/** How long the menu waits for suggestions before it opens with a loading row instead. */
const LOADING_DELAY = 300;

const IGNORE = 'proofing.ignore';
const LINK = 'proofing.link';
const REPLACE = 'proofing.replace:';

export type ProofingPopoverProps = {
  /** The finding the user clicked; nothing is shown without one. */
  active: ActiveFinding | undefined;
  checker: SpellChecker;
  onClose: () => void;
};

/** The fixes for the finding the user clicked, as a menu anchored under it. */
export const ProofingPopover = ({ active, checker, onClose }: ProofingPopoverProps) => {
  const { t } = Hooks.useTranslation(MarkdownNamespace.key);
  const finding = active?.finding;
  const [suggestions, setSuggestions] = useState<{ id: number; words: string[] }>();
  const [slow, setSlow] = useState<number>();

  // Suggestions take up to half a second a word, so they are found only for the finding the user opened.
  useEffect(() => {
    if (finding?.kind !== 'spelling') {
      return;
    }

    let cancelled = false;
    const timeout = setTimeout(() => setSlow(finding.id), LOADING_DELAY);
    void EffectEx.runPromise(checker.suggest(finding.text, MAX_SUGGESTIONS)).then((words) => {
      clearTimeout(timeout);
      if (!cancelled) {
        setSuggestions({ id: finding.id, words });
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [checker, finding?.id, finding?.kind, finding?.text]);

  const positioning = useMemo(
    () => ({ placement: 'bottom-start' as const, getAnchorRect: () => active?.anchor ?? null }),
    [active],
  );

  const ignore = useMemo<Menu.Option>(
    () => ({ value: IGNORE, label: t('proofing-ignore.label'), icon: 'ph--eye-slash--regular' }),
    [t],
  );

  const fixes = useMemo<Menu.Option[]>(() => {
    if (!finding) {
      return [];
    }

    if (finding.kind === 'link' && finding.target) {
      return [
        {
          value: LINK,
          label: t('proofing-link.label', { label: finding.target.label }),
          icon: finding.target.icon ?? 'ph--link--regular',
        },
      ];
    }

    const words = suggestions?.id === finding.id ? suggestions.words : undefined;
    return words === undefined
      ? [{ value: 'proofing.loading', label: t('proofing-suggestions-loading.label'), disabled: true }]
      : words.length === 0
        ? [{ value: 'proofing.none', label: t('proofing-no-suggestions.label'), disabled: true }]
        : words.map((word) => ({ value: `${REPLACE}${word}`, label: word }));
  }, [finding, suggestions, t]);

  // Opening before the suggestions arrive would flash a loading row, so the menu waits unless they are slow.
  const ready = finding?.kind !== 'spelling' || suggestions?.id === finding.id || slow === finding.id;
  if (!active || !finding || !ready) {
    return null;
  }

  const handleSelect = ({ value }: { value: string }) => {
    if (value === IGNORE) {
      active.ignore();
    } else if (value === LINK && finding.target) {
      active.apply({ kind: 'link', target: finding.target });
    } else if (value.startsWith(REPLACE)) {
      active.apply({ kind: 'replace', text: value.slice(REPLACE.length) });
    }
  };

  return (
    <Menu.Root
      open
      onOpenChange={({ open }) => {
        if (!open) {
          onClose();
          active.close();
        }
      }}
      onSelect={handleSelect}
      positioning={positioning}
    >
      <Menu.Content arrow={false} data-testid='document.proofing'>
        {fixes.map((item) => (
          <Menu.Item key={item.value} item={item} />
        ))}
        <Menu.Separator />
        <Menu.Item item={ignore} />
      </Menu.Content>
    </Menu.Root>
  );
};
