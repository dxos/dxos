//
// Copyright 2026 DXOS.org
//

import React, { Fragment, useEffect, useMemo, useState } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Menu from '@dxos/react-ui/Menu';
import * as Theme from '@dxos/react-ui/Theme';

import { type EditorMenu } from '../../extensions/proofing/index.ts';
import { type ContextMenuAction } from '../../hooks/useContextMenuActions.ts';
import { MarkdownNamespace } from '../../namespace.ts';
import { MAX_SUGGESTIONS, type SpellChecker } from '../../proofing/index.ts';

/** How long the menu waits for suggestions before it opens with a loading row instead. */
const LOADING_DELAY = 300;

const IGNORE = 'menu.ignore';
const UNIGNORE = 'menu.unignore';
const LINK = 'menu.link';
const CUT = 'menu.cut';
const COPY = 'menu.copy';
const PASTE = 'menu.paste';
const REPLACE = 'menu.replace:';
const ACTION = 'menu.action:';

type Section = { id: string; label?: string; items: Menu.Option[] };

/**
 * What the menu last cut or copied, for its Paste: reading the system clipboard would ask the user for permission
 * on every paste, so the menu offers only what it put there itself.
 */
let clipboard: string | undefined;

export type DocumentMenuProps = {
  /** The menu the user opened; nothing is shown without one. */
  menu: EditorMenu | undefined;
  checker: SpellChecker;
  /** Actions other plugins contribute, shown on a right-click. */
  actions?: ContextMenuAction[];
  /** Whether a finding with this text was ignored this session. */
  isIgnored?: (text: string) => boolean;
  onUnignore?: (text: string) => void;
  onClose: () => void;
};

/**
 * The editor's menu: a finding's fixes when the user clicks its underline; on a right-click also Stop ignoring,
 * Cut and Copy, and the actions other plugins contribute for the word or selection under the pointer.
 */
export const DocumentMenu = ({ menu, checker, actions = [], isIgnored, onUnignore, onClose }: DocumentMenuProps) => {
  const { t } = Hooks.useTranslation(MarkdownNamespace.key);
  const finding = menu?.finding;
  const target = menu?.mode === 'context' ? menu.target : undefined;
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
    () => ({ placement: 'bottom-start' as const, getAnchorRect: () => menu?.anchor ?? null }),
    [menu],
  );

  const sections = useMemo<Section[]>(() => {
    const sections: Section[] = [];
    if (finding) {
      const words = suggestions?.id === finding.id ? suggestions.words : undefined;
      const fixes: Menu.Option[] =
        finding.kind === 'grammar'
          ? (finding.replacements ?? []).map((text) => ({ value: `${REPLACE}${text}`, label: text }))
          : finding.kind === 'link' && finding.target
            ? [
                {
                  value: LINK,
                  label: t('proofing-link.label', { label: finding.target.label }),
                  icon: finding.target.icon ?? 'ph--link--regular',
                },
              ]
            : words === undefined
              ? [{ value: 'menu.loading', label: t('proofing-suggestions-loading.label'), disabled: true }]
              : words.length === 0
                ? [{ value: 'menu.none', label: t('proofing-no-suggestions.label'), disabled: true }]
                : words.map((word) => ({ value: `${REPLACE}${word}`, label: word }));
      sections.push(
        { id: 'fixes', label: finding.kind === 'grammar' ? finding.message : undefined, items: fixes },
        { id: 'ignore', items: [{ value: IGNORE, label: t('proofing-ignore.label'), icon: 'ph--eye-slash--regular' }] },
      );
    }

    if (target) {
      if (target.text && !target.selection && isIgnored?.(target.text)) {
        sections.push({
          id: 'unignore',
          items: [{ value: UNIGNORE, label: t('proofing-unignore.label'), icon: 'ph--eye--regular' }],
        });
      }

      sections.push({
        id: 'clipboard',
        items: [
          { value: CUT, label: t('context-menu-cut.label'), icon: 'ph--scissors--regular', disabled: !target.text },
          { value: COPY, label: t('context-menu-copy.label'), icon: 'ph--copy--regular', disabled: !target.text },
          ...(clipboard === undefined
            ? []
            : [{ value: PASTE, label: t('context-menu-paste.label'), icon: 'ph--clipboard-text--regular' }]),
        ],
      });

      const groups = new Map<string, Section>();
      for (const action of actions) {
        if (action.target === 'selection' && !target.selection) {
          continue;
        }
        const group = groups.get(action.group.id) ?? {
          id: `group:${action.group.id}`,
          label: Theme.toLocalizedString(action.group.label, t),
          items: [],
        };
        group.items.push({
          value: `${ACTION}${action.id}`,
          label: Theme.toLocalizedString(action.label, t),
          icon: action.icon,
        });
        groups.set(action.group.id, group);
      }
      sections.push(...groups.values());
    }

    return sections;
  }, [finding, target, suggestions, actions, isIgnored, t]);

  // Opening before the suggestions arrive would flash a loading row, so the menu waits unless they are slow.
  const ready = finding?.kind !== 'spelling' || suggestions?.id === finding.id || slow === finding.id;
  if (!menu || !ready || sections.length === 0) {
    return null;
  }

  const handleSelect = ({ value }: { value: string }) => {
    if (value === IGNORE) {
      menu.ignore();
    } else if (value === UNIGNORE && target) {
      onUnignore?.(target.text);
    } else if (value === LINK && finding?.target) {
      menu.apply({ kind: 'link', target: finding.target });
    } else if (value.startsWith(REPLACE)) {
      menu.apply({ kind: 'replace', text: value.slice(REPLACE.length) });
    } else if (value === PASTE && clipboard !== undefined) {
      menu.insert(clipboard);
    } else if ((value === CUT || value === COPY) && target) {
      // Paste offers only text the system clipboard took, so a refused write leaves nothing to paste.
      const text = target.text;
      void navigator.clipboard.writeText(text).then(
        () => {
          clipboard = text;
          if (value === CUT) {
            menu.replace('');
          }
        },
        (error) => log.warn('clipboard write failed', { error }),
      );
    } else if (value.startsWith(ACTION) && target) {
      const action = actions.find(({ id }) => id === value.slice(ACTION.length));
      void action?.run(target).then((edit) => edit && menu.replace(edit.text, edit.range));
    }
  };

  return (
    <Menu.Root
      open
      onOpenChange={({ open }) => {
        if (!open) {
          onClose();
          menu.close();
        }
      }}
      onSelect={handleSelect}
      positioning={positioning}
    >
      <Menu.Content arrow={false} data-testid='document.menu'>
        {sections.map((section, index) => (
          <Fragment key={section.id}>
            {index > 0 && <Menu.Separator />}
            <Menu.ItemGroup>
              {section.label && <Menu.ItemGroupLabel>{section.label}</Menu.ItemGroupLabel>}
              {section.items.map((item) => (
                <Menu.Item key={item.value} item={item} />
              ))}
            </Menu.ItemGroup>
          </Fragment>
        ))}
      </Menu.Content>
    </Menu.Root>
  );
};
