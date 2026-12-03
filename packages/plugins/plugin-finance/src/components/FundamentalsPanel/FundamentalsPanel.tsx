//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import { Format, TypeEnum } from '@dxos/echo/Format';
import { Form, type FormFieldProvider } from '@dxos/react-ui-form';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Status from '@dxos/react-ui/Status';
import { formatForDisplay } from '@dxos/schema';

import { Finance } from '#types';

import { FinanceNamespace } from '../../namespace.ts';

export type FundamentalsPanelProps = {
  snapshot?: Finance.FundamentalsSnapshot;
  loading?: boolean;
  error?: string;
  onRefresh?: () => void;
};

const hasAdditionalFacts = (snapshot?: Finance.FundamentalsSnapshot): boolean =>
  snapshot?.additional?.additionalFacts != null && Object.keys(snapshot.additional.additionalFacts).length > 0;

const hasMetrics = (snapshot?: Finance.FundamentalsSnapshot): boolean =>
  snapshot != null &&
  ([
    snapshot.valuation?.marketCap,
    snapshot.valuation?.pe,
    snapshot.valuation?.pb,
    snapshot.performance?.revenue,
    snapshot.performance?.netIncome,
    snapshot.performance?.eps,
    snapshot.ratios?.roe,
    snapshot.ratios?.debtToEquity,
  ].some((value) => value != null) ||
    hasAdditionalFacts(snapshot));

/** Humanize an XBRL concept name for display, e.g. `StockholdersEquity` → `Stockholders Equity`. */
const formatConceptLabel = (concept: string): string => concept.replace(/([A-Z])/g, ' $1').trim();

/** debtToEquity is a plain ratio, not currency or percent — format as a plain decimal. */
const formatFundamentalValue = (
  format: Format.TypeFormat | undefined,
  jsonPath: string | undefined,
  value: number,
): string => {
  if (jsonPath?.endsWith('debtToEquity')) {
    return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return formatForDisplay({ type: TypeEnum.Number, format, value, compact: true });
};

/** Read-only panel for SEC EDGAR fundamentals returned by {@link FinanceOperation.GetInstrumentFundamentals}. */
export const FundamentalsPanel = ({ snapshot, loading, error, onRefresh }: FundamentalsPanelProps) => {
  const { t } = Hooks.useTranslation(FinanceNamespace.key);

  const fieldProvider = useCallback<FormFieldProvider>(
    ({ prop, fieldProps: { label, description, getValue, format, jsonPath } }) => {
      const value = getValue();
      if (prop === 'additionalFacts' && value != null && typeof value === 'object' && !Array.isArray(value)) {
        const entries = Object.entries(value as Record<string, number>).sort(([left], [right]) =>
          left.localeCompare(right),
        );
        if (entries.length === 0) {
          return null;
        }
        return (
          <>
            {entries.map(([concept, factValue]) => (
              <Form.Field standalone key={concept} label={formatConceptLabel(concept)}>
                {formatFundamentalValue(Format.TypeFormat.Currency, concept, factValue)}
              </Form.Field>
            ))}
          </>
        );
      }
      if (typeof value !== 'number') {
        return null;
      }
      return (
        <Form.Field standalone label={label} description={description}>
          {formatFundamentalValue(format, jsonPath, value)}
        </Form.Field>
      );
    },
    [],
  );

  const asOfDescription = useMemo(
    () => (snapshot?.asOf ? t('fundamentals.as-of.label', { date: snapshot.asOf }) : undefined),
    [snapshot?.asOf, t],
  );

  const empty = !hasMetrics(snapshot);

  return (
    <Form.Root layout='static' readonly schema={Finance.FundamentalsSnapshot} values={snapshot}>
      <Form.Content>
        <Form.FieldSet>
          <Layout.Flex align='start' justify='between' gap='md' classNames='pb-form-section-gap'>
            <Layout.Flex column classNames='min-w-0 gap-0.5'>
              <h2 className='text-lg'>{t('fundamentals.heading')}</h2>
              {asOfDescription && <p className='text-fg-muted'>{asOfDescription}</p>}
            </Layout.Flex>
            {onRefresh ? (
              <Button.Root
                iconOnly
                variant='ghost'
                icon='ph--arrows-clockwise--regular'
                label={t('fundamentals.refresh.label')}
                onClick={onRefresh}
                disabled={loading}
              />
            ) : null}
          </Layout.Flex>

          {loading ? (
            <Status.Progress indeterminate label={t('fundamentals.heading')} />
          ) : error ? (
            <Banner.Root valence='error'>
              <Banner.Title icon='ph--warning-circle--duotone'>{t('fundamentals.heading')}</Banner.Title>
              <Banner.Body>{error}</Banner.Body>
            </Banner.Root>
          ) : empty ? (
            <Banner.Root valence='neutral'>
              <Banner.Title icon='ph--chart-bar--duotone'>{t('fundamentals.heading')}</Banner.Title>
              <Banner.Body>{t('fundamentals.empty.label')}</Banner.Body>
            </Banner.Root>
          ) : (
            <Form.Fields readonly fieldProvider={fieldProvider} />
          )}
        </Form.FieldSet>

        <Form.FieldSet>
          <Form.Field label={t('fundamentals.source.label')} />
        </Form.FieldSet>
      </Form.Content>
    </Form.Root>
  );
};
