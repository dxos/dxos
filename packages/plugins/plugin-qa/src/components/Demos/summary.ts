//
// Copyright 2026 DXOS.org
//

import { type Artifact, type Demo, testId } from '@dxos/qa';

import { type Flow, packageLabel } from '#model';

const TITLE_SEPARATOR = ' › ';

/** A demo recorded again has the same test, so the run is part of what names it. */
export const demoId = ({ run, test }: Demo): string => `${run.run.id}/${testId(test)}`;

export const demoTitle = ({ test: { path } }: Demo): string =>
  path.length > 1 ? path.slice(1).join(TITLE_SEPARATOR) : path[0];

export const demoPackage = ({ test: { path } }: Demo): string | undefined =>
  path.length > 1 ? packageLabel(path[0]) : undefined;

/** The first of a kind that can be fetched; without a link there is only its name. */
const linked = ({ test }: Demo, kind: Artifact['kind']): Artifact | undefined =>
  test.artifacts?.find((artifact) => artifact.kind === kind && artifact.url !== undefined);

export const demoStill = (demo: Demo): string | undefined => linked(demo, 'screenshot')?.url;

export const demoVideo = (demo: Demo): Artifact | undefined => linked(demo, 'video');

/** Whoever pushed the run wrote its address, so nothing but a web page is linked. */
export const hostedUrl = ({ run: { run } }: Demo): string | undefined =>
  run.url !== undefined && URL.canParse(run.url) && new URL(run.url).protocol === 'https:' ? run.url : undefined;

export type DemoFlow = { id: string; test: string; title?: string };

/** The flows a demo shows, with their titles where the specs of this repository have them. */
export const demoFlows = ({ test }: Demo, flows: readonly Flow[]): DemoFlow[] =>
  (test.flows ?? []).map((id) => {
    const flow = flows.find((candidate) => candidate.id === id);
    return flow ? { id, test: flow.test, title: flow.title } : { id, test: id };
  });
