//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { Filter, Obj, Query } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import type * as Finance from '@dxos/plugin-finance/Finance';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as SystemButton from '@dxos/react-ui/SystemButton';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { ReportSections } from '#components';
import { Ibkr } from '#types';

import { IbkrNamespace } from '../../namespace.ts';
import { parseCash, parseClosedLots, parseOpenLots, parsePositions, parseTrades } from '../../services/index.ts';

export type PortfolioReportsProps = {
  role?: string;
  /** The Interactive Brokers portfolio whose own feed holds the reports. */
  portfolio: Finance.Portfolio;
};

/**
 * Companion to an Interactive Brokers portfolio: picks one of the Flex reports stored in the portfolio's feed (newest
 * first) and renders its parsed positions, lots, trades and cash. Parsing is memoized on the immutable report XML; the
 * toolbar copies the raw XML.
 */
export const PortfolioReports = ({ role, portfolio: subject }: PortfolioReportsProps) => {
  const { t } = UiHooks.useTranslation(IbkrNamespace.key);
  // `useObject` re-renders when the feed ref resolves, so the query below picks up the feed.
  const [portfolio] = useObject(subject);
  const db = useMemo(() => Obj.getDatabase(portfolio), [portfolio]);
  const feed = portfolio.feed?.target;
  const reports = useQuery(
    db,
    feed ? Query.select(Filter.type(Ibkr.Report)).from(feed) : Query.select(Filter.nothing()),
  );
  // ISO timestamps sort lexicographically; newest first.
  const sorted = useMemo(
    () => [...reports].sort((left, right) => right.fetchedAt.localeCompare(left.fetchedAt)),
    [reports],
  );

  const [selectedId, setSelectedId] = useState<string>();
  const report = sorted.find((report) => report.id === selectedId) ?? sorted[0];

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <Toolbar.Root>
          <Select.Root
            value={report ? [report.id] : []}
            onValueChange={({ value: [value] }) => setSelectedId(value)}
            items={sorted.map((report) => ({ value: report.id, label: report.fetchedAt }))}
          >
            <Select.Trigger placeholder={t('reports.empty.label')} />
            <Select.Content>
              {sorted.map((report) => (
                <Select.Item key={report.id} item={{ value: report.id, label: report.fetchedAt }} />
              ))}
            </Select.Content>
          </Select.Root>
          <Toolbar.Separator variant='gap' />
          {report && <SystemButton.Clipboard label={t('copy-xml.label')} value={report.xml} />}
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>{report ? <ReportDetail report={report} /> : <div />}</Panel.Body>
    </Panel.Root>
  );
};

PortfolioReports.displayName = 'PortfolioReports';

const ReportDetail = ({ report }: { report: Ibkr.Report }) => {
  const sections = useMemo(
    () => ({
      positions: parsePositions(report.xml),
      trades: parseTrades(report.xml),
      cash: parseCash(report.xml),
      openLots: parseOpenLots(report.xml),
      closedLots: parseClosedLots(report.xml),
    }),
    [report.xml],
  );
  return <ReportSections {...sections} />;
};
