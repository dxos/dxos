//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Format } from '@dxos/echo/Format';
import { Calendar } from '@dxos/react-ui-calendar';
import { Hypercube, createMemorySource } from '@dxos/react-ui-explorer';
import { type DxGridPlaneCells, Grid } from '@dxos/react-ui-grid';
import { Timeline, toPlotData } from '@dxos/react-ui-plot';
import { DynamicTable, type TableFeatures, type TablePropertyDefinition } from '@dxos/react-ui-table';
import { Gantt, type GanttLane, type GanttLaneStatus } from '@dxos/react-ui-trace';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';

import { REFERENCE_DATE } from './fixture.ts';
import { COMPANY_ICON } from './linear.tsx';
import { type CompanyStatus, STATUSES, useShowcase } from './ShowcaseProvider.tsx';

const TABLE_PROPERTIES: TablePropertyDefinition[] = [
  { name: 'name', format: Format.TypeFormat.String, title: 'Name', size: 180 },
  {
    name: 'status',
    format: Format.TypeFormat.SingleSelect,
    title: 'Stage',
    size: 120,
    config: { options: STATUSES.map(({ id, title, hue }) => ({ id, title, color: hue })) },
  },
  { name: 'value', format: Format.TypeFormat.Number, title: 'Value', size: 80 },
  { name: 'contact', format: Format.TypeFormat.String, title: 'Contact', size: 160 },
  { name: 'description', format: Format.TypeFormat.String, title: 'Description', size: 400 },
];

const TABLE_FEATURES: Partial<TableFeatures> = {
  selection: { enabled: true, mode: 'multiple' },
  dataEditable: false,
};

/** `DynamicTable`: typed columns with sorting, resizing and row selection. */
export const TableView = () => {
  const { companies } = useShowcase();
  const rows = useMemo(
    () =>
      companies.map(({ id, name, status, value, people, description }) => ({
        id,
        name,
        status,
        value,
        contact: people[0]?.name,
        description,
      })),
    [companies],
  );
  return <DynamicTable properties={TABLE_PROPERTIES} rows={rows} features={TABLE_FEATURES} />;
};

const GRID_HEADINGS = ['Name', 'Stage', 'Value', 'Contact'];
const GRID_ROW = 32;

/** `Grid`: the cells under the table and the sheet, with no idea of a row as an item. */
export const GridView = () => {
  const { companies } = useShowcase();
  const cells = useMemo(() => {
    const headings: DxGridPlaneCells = Object.fromEntries(
      GRID_HEADINGS.map((value, column) => [`${column},0`, { value, readonly: true }]),
    );
    const grid: DxGridPlaneCells = Object.fromEntries(
      companies.flatMap(({ name, statusTitle, value, people }, row) =>
        [name, statusTitle, String(value), people[0]?.name ?? ''].map((value, column) => [
          `${column},${row}`,
          { value, readonly: true },
        ]),
      ),
    );
    return { grid, frozenRowsStart: headings };
  }, [companies]);
  return (
    <Grid.Root id='companies'>
      <Grid.Content
        limitColumns={GRID_HEADINGS.length}
        limitRows={companies.length}
        columnDefault={{ grid: { size: 160, resizeable: true } }}
        rowDefault={{ grid: { size: GRID_ROW }, frozenRowsStart: { size: GRID_ROW, readonly: true } }}
        frozen={{ frozenRowsStart: 1 }}
        initialCells={cells}
      />
    </Grid.Root>
  );
};

/** `Calendar.Grid`: the days with a meeting. */
export const CalendarMonthView = () => {
  const { companies } = useShowcase();
  const dates = useMemo(() => companies.map(({ meeting }) => ({ startDate: meeting.start })), [companies]);
  return (
    <Calendar.Root>
      <Panel.Root>
        <Panel.Header>
          <Calendar.Toolbar />
        </Panel.Header>
        <Panel.Body asChild>
          <Calendar.Grid dates={dates} initialDate={REFERENCE_DATE} />
        </Panel.Body>
      </Panel.Root>
    </Calendar.Root>
  );
};

/** `Calendar.Week`: a meeting with each company. */
export const CalendarWeekView = () => {
  const { companies } = useShowcase();
  const events = useMemo(
    () => companies.map(({ id, name, meeting }) => ({ id, title: name, ...meeting })),
    [companies],
  );
  return (
    <Calendar.Root>
      <Calendar.Week date={REFERENCE_DATE} events={events} />
    </Calendar.Root>
  );
};

const LANE_STATUS: Record<CompanyStatus, GanttLaneStatus> = {
  prospect: 'pending',
  qualified: 'review',
  active: 'running',
  commit: 'done',
  reject: 'failed',
};

/** `Gantt`: a lane for the time spent on each company. */
export const GanttView = () => {
  const { companies } = useShowcase();
  const { lanes, markers, range } = useMemo(() => {
    const periods = companies.map(({ engagement }) => ({
      start: engagement.start.getTime(),
      end: engagement.end.getTime(),
    }));
    return {
      lanes: companies.map(({ id, name, status, hue }, index): GanttLane => ({
        id,
        label: name,
        status: LANE_STATUS[status],
        hue,
        segments: [periods[index]],
      })),
      markers: companies.flatMap(({ id }, index) => [
        { id: `${id}-start`, laneId: id, timestamp: periods[index].start, label: 'Started' },
        { id: `${id}-end`, laneId: id, timestamp: periods[index].end, label: 'Ended' },
      ]),
      range: {
        start: Math.min(...periods.map(({ start }) => start)),
        end: Math.max(...periods.map(({ end }) => end)),
      },
    };
  }, [companies]);
  return (
    <Gantt.Root lanes={lanes} markers={markers} range={range} axis='time' showNow={false} classNames='p-4'>
      <Gantt.Legend />
      <Gantt.Chart />
    </Gantt.Root>
  );
};

const toDateString = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');

const TIMELINE_OPTIONS = { spine: 'left', scale: 'linear', today: false } as const;

/** `Timeline` (plot): when each engagement starts, in a category for each stage. */
export const TimelineView = () => {
  const { companies } = useShowcase();
  const data = useMemo(
    () =>
      toPlotData(
        [
          ['Date', 'Category', 'Event', 'Description'],
          ...companies.map(({ name, statusTitle, engagement, description }) => [
            toDateString(engagement.start),
            statusTitle,
            name,
            description,
          ]),
        ],
        { header: true },
      ),
    [companies],
  );
  return <Timeline classNames='h-full' data={data} options={TIMELINE_OPTIONS} />;
};

/** `Hypercube`: one company between the objects that point at it and those it points at. */
export const HypercubeView = () => {
  const { companies, selected } = useShowcase();
  const source = useMemo(
    () =>
      createMemorySource({
        nodes: companies.flatMap(({ id, name, description, statusTitle, people }) => [
          {
            id,
            label: name,
            typename: 'Organization',
            icon: COMPANY_ICON,
            hue: 'amber' as const,
            description,
            properties: [{ label: 'Stage', value: statusTitle }],
          },
          ...people.map((person) => ({
            id: person.id,
            label: person.name,
            typename: 'Person',
            icon: 'ph--user--regular',
            hue: 'sky' as const,
          })),
        ]),
        references: companies.flatMap(({ id, people }) =>
          people.map((person) => ({ source: person.id, property: 'organization', targets: [id] })),
        ),
      }),
    [companies],
  );
  const focus = selected ?? companies[0].id;
  return (
    // Keyed: the focus is read once, on mount.
    <Hypercube.Root key={focus} source={source} defaultFocus={[focus]} mode='expand' cardMode='full'>
      <Layout.Container>
        <Hypercube.Viewport />
      </Layout.Container>
    </Hypercube.Root>
  );
};
