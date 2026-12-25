//
// Copyright 2026 DXOS.org
//

import React, { type KeyboardEvent, type MouseEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { type MetricInfo, type RunSummary, type TestStatus } from '@dxos/qa';
import { Flex, Grid } from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';
import { mx } from '@dxos/ui-theme';

import { baselineOf, formatValue } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { changeOf, domainOf, formatChange, formatTicks, ticksOf } from './series.ts';

/** One run on a chart: absent (null) when nothing ran, and without a value when it ran but did not measure this. */
export type RunPoint = { status: TestStatus; value?: number };

/** A series drawn muted behind the main one, such as a stage behind its test. */
export type RunContextSeries = { id: string; label: string; values: readonly (number | undefined)[] };

export type RunChartProps = {
  label: string;
  /** Oldest first; charts given the same runs share an x axis. */
  runs: readonly RunSummary[];
  /** One per run. */
  points: readonly (RunPoint | null)[];
  info: MetricInfo;
  context?: readonly RunContextSeries[];
  height?: number;
  /** The run under the crosshair, held by the host so that several charts show the same one. */
  activeRunId?: string;
  onActiveRunChange?: (runId: string | undefined) => void;
  selectedRunId?: string;
  onSelectRun?: (runId: string) => void;
};

const TOP = 8;
const BOTTOM = 20;
const LEFT = 48;
const RIGHT = 12;
/** Room for the names of the context series at the end of their lines. */
const RIGHT_NAMED = 132;
const TICK_SPACING = 44;
const DATE_WIDTH = 64;
const LABEL_HEIGHT = 14;
const TOOLTIP_WIDTH = 184;
const TOOLTIP_GAP = 10;

type Tone = { stroke: string; fill: string };

const WITHIN: Tone = { stroke: 'stroke-blue-text', fill: 'fill-blue-text' };
const WORSE: Tone = { stroke: 'stroke-red-text', fill: 'fill-red-text' };
const BETTER: Tone = { stroke: 'stroke-green-text', fill: 'fill-green-text' };

export const shortDate = (startedAt: string): string =>
  new Date(startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const linePath = (
  values: readonly (number | undefined)[],
  x: (index: number) => number,
  y: (value: number) => number,
) =>
  values.reduce<string>((path, value, index) => {
    if (value === undefined) {
      return path;
    }
    const joined = index > 0 && values[index - 1] !== undefined;
    return `${path}${joined ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
  }, '');

/** Moves labels down, then back up from the bottom, by just enough that names at close values stay readable. */
const spreadLabels = <T extends { y: number }>(labels: readonly T[], bottom: number): T[] => {
  let above = TOP - LABEL_HEIGHT;
  const down = [...labels]
    .sort((left, right) => left.y - right.y)
    .map((label) => {
      above = Math.max(label.y, above + LABEL_HEIGHT);
      return { ...label, y: above };
    });
  let below = bottom + LABEL_HEIGHT;
  return down.reverse().map((label) => {
    below = Math.min(label.y, below - LABEL_HEIGHT);
    return { ...label, y: below };
  });
};

const Mark = ({ status, x, y }: { status: 'failed' | 'flaky'; x: number; y: number }) => {
  const path = status === 'failed' ? 'M-4 -4L4 4M4 -4L-4 4' : 'M0 -5L5 0L0 5L-5 0Z';
  return (
    <g transform={`translate(${x} ${y})`} data-mark={status}>
      <path d={path} className='fill-base-surface stroke-base-surface' strokeWidth={6} strokeLinecap='round' />
      <path
        d={path}
        className={status === 'failed' ? 'stroke-red-text' : 'fill-base-surface stroke-orange-text'}
        strokeWidth={2}
        strokeLinecap='round'
      />
    </g>
  );
};

/** A measure of one thing over runs: its line, the band of what is normal for it, and a crosshair to read a run. */
export const RunChart = ({
  label,
  runs,
  points,
  info,
  context = [],
  height = 148,
  activeRunId,
  onActiveRunChange,
  selectedRunId,
  onSelectRun,
}: RunChartProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const rootRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pointed, setPointed] = useState(false);
  const clipId = useId();

  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element) {
      return;
    }
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const right = context.length > 0 ? RIGHT_NAMED : RIGHT;
  const innerWidth = Math.max(0, width - LEFT - right);
  const innerHeight = height - TOP - BOTTOM;
  const bottom = TOP + innerHeight;
  const step = runs.length > 1 ? innerWidth / (runs.length - 1) : 0;

  const values = useMemo(() => points.map((point) => point?.value), [points]);
  const { baseline, domain, ticks, tickLabels } = useMemo(() => {
    const baseline = baselineOf(values, info);
    const domain = domainOf([...values, ...context.flatMap(({ values }) => values)], baseline, info);
    const ticks = ticksOf(domain, Math.max(2, Math.round(innerHeight / TICK_SPACING)));
    return { baseline, domain, ticks, tickLabels: formatTicks(ticks, info) };
  }, [values, context, info, innerHeight]);

  const xOf = (index: number) => (step === 0 ? LEFT + innerWidth / 2 : LEFT + index * step);
  const yOf = (value: number) => bottom - ((value - domain[0]) / (domain[1] - domain[0])) * innerHeight;

  const firstIndex = values.findIndex((value) => value !== undefined);
  const lastIndex = values.findLastIndex((value) => value !== undefined);
  const lastValue = values[lastIndex];
  const path = linePath(values, xOf, yOf);

  // Every date gets the same room, counted back from the latest run, which is the one always worth naming.
  const dateEvery = Math.max(1, Math.ceil(DATE_WIDTH / Math.max(step, 1)));
  const dates = runs.flatMap(({ run }, index) =>
    (runs.length - 1 - index) % dateEvery === 0 && xOf(index) >= LEFT
      ? [{ index, text: shortDate(run.startedAt) }]
      : [],
  );

  const activeIndex = runs.findIndex(({ run }) => run.id === activeRunId);
  const selectedIndex = runs.findIndex(({ run }) => run.id === selectedRunId);

  const indexAt = (event: MouseEvent<HTMLDivElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    return step === 0 ? 0 : Math.min(runs.length - 1, Math.max(0, Math.round((x - LEFT) / step)));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = activeIndex >= 0 ? activeIndex : runs.length - 1;
    const moves: Partial<Record<string, number>> = {
      ArrowLeft: from - 1,
      ArrowRight: from + 1,
      Home: 0,
      End: runs.length - 1,
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      onActiveRunChange?.(runs[Math.min(runs.length - 1, Math.max(0, next))]?.run.id);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const active = runs[from];
      if (active) {
        onSelectRun?.(active.run.id);
      }
    }
  };

  if (firstIndex === -1) {
    return (
      <Flex center classNames='text-xs text-fg-muted' style={{ height }}>
        {t('trends.no-values.message')}
      </Flex>
    );
  }

  const band = baseline && { top: yOf(baseline.high), bottom: yOf(baseline.low) };
  const bandTop = band && Math.max(TOP, band.top);
  const bandBottom = band && Math.min(bottom, band.bottom);
  // Which side of the band is worse depends on the measure, so the zones take their color from it.
  // The zones run past the plot where the band does, or a line along the plot's edge would fall outside.
  const [above, below] = info.direction === 'higher' ? [BETTER, WORSE] : [WORSE, BETTER];
  const zones = band
    ? [
        { key: 'above', top: 0, bottom: band.top, ...above },
        { key: 'within', top: band.top, bottom: band.bottom, ...WITHIN },
        { key: 'below', top: band.bottom, bottom: height, ...below },
      ]
    : [{ key: 'within', top: 0, bottom: height, ...WITHIN }];
  const lastY = lastValue === undefined ? undefined : yOf(lastValue);
  const toneAt = (value: number): Tone =>
    zones.find((zone) => yOf(value) >= zone.top && yOf(value) <= zone.bottom) ?? WITHIN;

  const names = spreadLabels(
    context.flatMap(({ id, label, values }) => {
      const last = values.findLast((value) => value !== undefined);
      return last === undefined ? [] : [{ id, label, y: yOf(last) }];
    }),
    bottom,
  );

  const active = runs[activeIndex];
  const current = runs[activeIndex >= 0 ? activeIndex : lastIndex];

  return (
    <div
      ref={rootRef}
      role='slider'
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={runs.length - 1}
      aria-valuenow={activeIndex >= 0 ? activeIndex : lastIndex}
      aria-valuetext={
        current &&
        `${shortDate(current.run.startedAt)}: ${formatValue(values[activeIndex >= 0 ? activeIndex : lastIndex], info)}`
      }
      className={mx('relative w-full dx-focus-ring-inset', onSelectRun && 'cursor-pointer')}
      style={{ height }}
      onPointerMove={(event) => {
        setPointed(true);
        const run = runs[indexAt(event)];
        if (run && run.run.id !== activeRunId) {
          onActiveRunChange?.(run.run.id);
        }
      }}
      onPointerLeave={() => {
        setPointed(false);
        onActiveRunChange?.(undefined);
      }}
      onClick={(event) => {
        const run = runs[indexAt(event)];
        if (run) {
          onSelectRun?.(run.run.id);
        }
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) {
          setPointed(true);
          onActiveRunChange?.(selectedRunId ?? runs[lastIndex]?.run.id);
        }
      }}
      onBlur={() => {
        setPointed(false);
        onActiveRunChange?.(undefined);
      }}
      onKeyDown={handleKeyDown}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden='true' className='block fill-none'>
          <defs>
            {zones.map((zone) => (
              <clipPath key={zone.key} id={`${clipId}-${zone.key}`}>
                <rect x={0} y={zone.top} width={width} height={Math.max(0, zone.bottom - zone.top)} />
              </clipPath>
            ))}
          </defs>
          {baseline && bandTop !== undefined && bandBottom !== undefined && (
            <>
              <rect
                x={LEFT}
                y={bandTop}
                width={innerWidth}
                height={Math.max(1, bandBottom - bandTop)}
                className='fill-fg opacity-10'
              />
              <line
                x1={LEFT}
                x2={LEFT + innerWidth}
                y1={yOf(baseline.median)}
                y2={yOf(baseline.median)}
                className='stroke-fg-muted'
                strokeDasharray='6 4'
              />
            </>
          )}
          {ticks.map((tick, index) => (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={LEFT + innerWidth}
                y1={yOf(tick)}
                y2={yOf(tick)}
                className='stroke-separator opacity-60'
              />
              <text
                x={LEFT - 8}
                y={yOf(tick)}
                dy='0.32em'
                textAnchor='end'
                className='fill-fg-muted text-[0.6875rem] tabular-nums'
              >
                {tickLabels[index]}
              </text>
            </g>
          ))}
          {dates.map(({ index, text }) => (
            <text
              key={index}
              x={xOf(index)}
              y={height - 4}
              textAnchor={index === runs.length - 1 && context.length === 0 ? 'end' : index === 0 ? 'start' : 'middle'}
              dx={index === runs.length - 1 && context.length === 0 ? RIGHT : 0}
              className='fill-fg-muted text-[0.6875rem] tabular-nums'
            >
              {text}
            </text>
          ))}
          {points.map((point, index) =>
            point === null && index > firstIndex && index < lastIndex ? (
              <circle key={index} cx={xOf(index)} cy={bottom} r={2.5} className='fill-base-surface stroke-fg-muted' />
            ) : null,
          )}
          {selectedIndex >= 0 && (
            <line
              x1={xOf(selectedIndex)}
              x2={xOf(selectedIndex)}
              y1={0}
              y2={bottom}
              className='stroke-focus'
              strokeWidth={1.5}
            />
          )}
          {active && (
            <line x1={xOf(activeIndex)} x2={xOf(activeIndex)} y1={0} y2={bottom} className='stroke-fg-muted' />
          )}
          {context.map(({ id, values }) => (
            <path key={id} d={linePath(values, xOf, yOf)} className='stroke-fg-muted opacity-70' strokeWidth={1.25} />
          ))}
          {names.map(({ id, label, y }) => (
            <text key={id} x={LEFT + innerWidth + 10} y={y} dy='0.32em' className='fill-fg-muted text-[0.6875rem]'>
              {label}
            </text>
          ))}
          {zones.map((zone) => (
            <path
              key={zone.key}
              d={path}
              clipPath={`url(#${clipId}-${zone.key})`}
              className={zone.stroke}
              strokeWidth={2}
              strokeLinejoin='round'
              strokeLinecap='round'
            />
          ))}
          {values.map((value, index) =>
            // A run alone between two gaps has no line to show it.
            value !== undefined &&
            index !== lastIndex &&
            values[index - 1] === undefined &&
            values[index + 1] === undefined ? (
              <circle key={index} cx={xOf(index)} cy={yOf(value)} r={2.5} className={toneAt(value).fill} />
            ) : null,
          )}
          {points.map((point, index) =>
            point?.value !== undefined && (point.status === 'failed' || point.status === 'flaky') ? (
              <Mark key={index} status={point.status} x={xOf(index)} y={yOf(point.value)} />
            ) : null,
          )}
          {lastY !== undefined && points[lastIndex]?.status !== 'failed' && points[lastIndex]?.status !== 'flaky' && (
            <circle
              cx={xOf(lastIndex)}
              cy={lastY}
              r={4}
              className={mx(lastValue !== undefined && toneAt(lastValue).fill, 'stroke-base-surface')}
              strokeWidth={2}
            />
          )}
          {[selectedIndex, activeIndex].map((index, order) => {
            const value = values[index];
            const status = points[index]?.status;
            // The crosshair already finds the run, and a dot would hide the shape that says it failed.
            const isMarked = order === 1 && (status === 'failed' || status === 'flaky');
            return value === undefined || isMarked ? null : (
              <circle
                key={order}
                cx={xOf(index)}
                cy={yOf(value)}
                r={order === 0 ? 6 : 4}
                className={order === 0 ? 'stroke-focus' : 'fill-fg stroke-base-surface'}
                strokeWidth={2}
              />
            );
          })}
        </svg>
      )}
      {active && width > 0 && (
        <RunReadout
          run={active}
          point={points[activeIndex] ?? null}
          previous={values.slice(0, activeIndex).findLast((value) => value !== undefined)}
          info={info}
          context={context.map(({ id, label, values }) => ({ id, label, value: values[activeIndex] }))}
          detailed={pointed}
          x={xOf(activeIndex)}
          width={width}
        />
      )}
    </div>
  );
};

RunChart.displayName = 'RunChart';

type RunReadoutProps = {
  run: RunSummary;
  point: RunPoint | null;
  previous?: number;
  info: MetricInfo;
  context: { id: string; label: string; value?: number }[];
  /** The chart under the pointer names the run; the linked ones only say what they measured in it. */
  detailed: boolean;
  x: number;
  width: number;
};

const RunReadout = ({ run: { run, source }, point, previous, info, context, detailed, x, width }: RunReadoutProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const change =
    point?.value === undefined || previous === undefined ? undefined : changeOf(point.value, previous, info);
  const flipped = x + TOOLTIP_GAP + (detailed ? TOOLTIP_WIDTH : TOOLTIP_WIDTH / 2) > width && x > width / 2;
  return (
    <div
      aria-hidden='true'
      className={mx(
        'absolute top-0 z-10 pointer-events-none rounded-sm border border-separator bg-popover-surface text-xs tabular-nums',
        detailed ? 'px-2 py-1.5 shadow-md' : 'px-1.5 py-0.5',
      )}
      // Placed in the chart's own pixels, which do not mirror with the text direction.
      style={{
        ...(flipped ? { right: width - x + TOOLTIP_GAP } : { left: x + TOOLTIP_GAP }),
        ...(detailed ? { width: TOOLTIP_WIDTH } : {}),
      }}
    >
      <Flex gap='xs' align='center' classNames='whitespace-nowrap'>
        {point && point.status !== 'passed' && <StatusMark status={point.status} size='xs' />}
        <span className={mx('font-medium', detailed && 'text-sm')}>
          {point ? formatValue(point.value, info) : t('trends.not-run.label')}
        </span>
        {change !== undefined && (
          <span className='text-fg-muted'>
            {formatChange(change, info)}
            {detailed && ` ${t('trends.previous.label')}`}
          </span>
        )}
      </Flex>
      {detailed && (
        <>
          {context.length > 0 && (
            <Grid cols={['fill', 'auto']} classNames='mt-1 text-fg-muted'>
              {context.map(({ id, label, value }) => (
                <React.Fragment key={id}>
                  <span className='truncate'>{label}</span>
                  <span className='text-end'>{formatValue(value, info)}</span>
                </React.Fragment>
              ))}
            </Grid>
          )}
          <Flex gap='xs' classNames='mt-1 text-fg-muted whitespace-nowrap'>
            <span>{shortDate(run.startedAt)}</span>
            <span className='font-mono'>{source.commit.slice(0, 7)}</span>
            <span className='truncate'>{run.name}</span>
          </Flex>
        </>
      )}
    </div>
  );
};
