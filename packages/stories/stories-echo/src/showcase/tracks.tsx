//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import { Format } from '@dxos/echo/Format';
import { Calendar } from '@dxos/react-ui-calendar';
import { type DxGridPlaneCells, Grid } from '@dxos/react-ui-grid';
import { Timeline, toPlotData } from '@dxos/react-ui-plot';
import { DynamicTable, type TableFeatures, type TablePropertyDefinition } from '@dxos/react-ui-table';
import { Gantt, type GanttLane, type GanttLaneStatus } from '@dxos/react-ui-trace';
import * as Panel from '@dxos/react-ui/Panel';

import { REFERENCE_DATE } from './fixture.ts';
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
  selection: { enabled: true, mode: 'single' },
  dataEditable: false,
};

/** `DynamicTable`: typed columns with sorting, resizing and row selection. */
export const TableView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const [shown, setShown] = useState({ selected, version: 0 });
  if (shown.selected !== selected) {
    setShown({ selected, version: shown.version + 1 });
  }
  const selection = useMemo(() => (selected ? [selected] : []), [selected]);
  const handleSelectionChanged = useCallback(
    ([id]: string[]) => {
      setShown((shown) => ({ ...shown, selected: id }));
      onSelect(id);
    },
    [onSelect],
  );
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
  return (
    // As wide as its columns, in the middle of a wider parent.
    <div className='grid min-h-0 w-full max-w-[980px] mx-auto'>
      <DynamicTable
        // Keyed: the table reads its selection once, on mount, so one made elsewhere mounts it again.
        key={shown.version}
        properties={TABLE_PROPERTIES}
        rows={rows}
        features={TABLE_FEATURES}
        selection={selection}
        onSelectionChanged={handleSelectionChanged}
      />
    </div>
  );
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
    // Four columns of a fixed 160px, in the middle of a wider parent.
    <div className='grid min-h-0 w-full max-w-[640px] mx-auto'>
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
    </div>
  );
};

/** `Calendar.Grid`: the days with a meeting. */
export const CalendarMonthView = () => {
  const { companies } = useShowcase();
  const dates = useMemo(() => companies.map(({ meeting }) => ({ startDate: meeting.start })), [companies]);
  return (
    <Calendar.Root>
      {/* The month is seven columns of a fixed 40px, so the panel is as wide and sits in the middle. */}
      <Panel.Root classNames='w-[280px] mx-auto'>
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
  const { companies, onSelect } = useShowcase();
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
    <Gantt.Root
      lanes={lanes}
      markers={markers}
      range={range}
      axis='time'
      showNow={false}
      classNames='p-4'
      onLaneSelect={({ id }) => onSelect(id)}
    >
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
