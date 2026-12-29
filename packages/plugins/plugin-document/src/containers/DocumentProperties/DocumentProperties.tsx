//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { useObject } from '@dxos/echo-react';
import { Form } from '@dxos/react-ui-form';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { Markdown, MarkdownCapabilities } from '#types';

import { MarkdownNamespace } from '../../namespace.ts';

const ChecksSchema = Schema.Struct({
  spellcheck: Schema.Boolean.annotate({ title: 'Check spelling' }),
  grammarCheck: Schema.Boolean.annotate({ title: 'Check grammar' }),
});

export type DocumentPropertiesProps = AppSurface.ObjectPropertiesProps<Markdown.Document>;

/**
 * The document's own spelling and grammar switches. Each shows the check in effect, so one the document has not chosen
 * reads as the user's setting; only a switch the user moves is written to the document.
 */
export const DocumentProperties = ({ subject }: DocumentPropertiesProps) => {
  const { t } = UiHooks.useTranslation(MarkdownNamespace.key);
  const settings = Hooks.useAtomCapability(MarkdownCapabilities.Settings);
  const [spellcheck, setSpellcheck] = useObject(subject, 'spellcheck');
  const [grammarCheck, setGrammarCheck] = useObject(subject, 'grammarCheck');
  const { spelling, grammar } = Markdown.getChecks({ spellcheck, grammarCheck }, settings);
  const values = useMemo(() => ({ spellcheck: spelling, grammarCheck: grammar }), [spelling, grammar]);

  const handleValuesChanged = useCallback(
    (next: Partial<typeof values>) => {
      if (next.spellcheck !== undefined && next.spellcheck !== spelling) {
        setSpellcheck(next.spellcheck);
      }
      if (next.grammarCheck !== undefined && next.grammarCheck !== grammar) {
        setGrammarCheck(next.grammarCheck);
      }
    },
    [spelling, grammar, setSpellcheck, setGrammarCheck],
  );

  return (
    <Form.FieldSet label={t('document-checks.title')} description={t('document-checks.description')}>
      <Form.Root schema={ChecksSchema} values={values} onValuesChanged={handleValuesChanged}>
        <Form.Fields />
      </Form.Root>
    </Form.FieldSet>
  );
};

DocumentProperties.displayName = 'DocumentProperties';
