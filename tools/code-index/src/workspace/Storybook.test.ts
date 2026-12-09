//
// Copyright 2026 DXOS.org
//

import { type Server, createServer } from 'node:http';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Ontology from '../Ontology.ts';
import * as Storybook from './Storybook.ts';

/** Two entries as the deployed `index.json` has them, and a docs page, which links to no story. */
const INDEX = {
  v: 5,
  entries: {
    'apps-composer-app-aboutdialog--default': {
      type: 'story',
      id: 'apps-composer-app-aboutdialog--default',
      title: 'apps/composer-app/AboutDialog',
      name: 'Default',
      importPath: '../../packages/plugins/plugin-onboarding/src/components/AboutDialog/AboutDialog.stories.tsx',
      exportName: 'Default',
    },
    'apps-composer-app-aboutdialog--with-edge-environment': {
      type: 'story',
      id: 'apps-composer-app-aboutdialog--with-edge-environment',
      title: 'apps/composer-app/AboutDialog',
      name: 'With Edge Environment',
      importPath: '../../packages/plugins/plugin-onboarding/src/components/AboutDialog/AboutDialog.stories.tsx',
      exportName: 'WithEdgeEnvironment',
    },
    'apps-composer-app-aboutdialog--docs': {
      type: 'docs',
      id: 'apps-composer-app-aboutdialog--docs',
      importPath: '../../packages/plugins/plugin-onboarding/src/components/AboutDialog/AboutDialog.stories.tsx',
    },
  },
};

const PATH = 'packages/plugins/plugin-onboarding/src/components/AboutDialog/AboutDialog.stories.tsx';
const story = (name: string) => `sym:${Ontology.symbolIri(PATH, name).value}`;

describe('Storybook', () => {
  let server: Server;
  let base: string;
  let requests = 0;

  beforeAll(async () => {
    server = createServer((request, response) => {
      requests++;
      response.writeHead(request.url === '/index.json' ? 200 : 404, { 'content-type': 'application/json' });
      response.end(JSON.stringify(INDEX));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  test('a story links to the published one by its file and export, a story file to its first', ({ expect }) => {
    const index = Storybook.parseIndex(INDEX);
    const base = 'https://storybook.example';
    expect(Storybook.storyUrl(index, base, story('WithEdgeEnvironment'))).toBe(
      'https://storybook.example/?path=/story/apps-composer-app-aboutdialog--with-edge-environment',
    );
    expect(Storybook.storyUrl(index, base, `stf:${Ontology.fileIri(PATH).value}`)).toBe(
      'https://storybook.example/?path=/story/apps-composer-app-aboutdialog--default',
    );
    expect(Storybook.storyUrl(index, base, story('Missing'))).toBeUndefined();
    expect(Storybook.storyUrl(index, base, 'repo:x')).toBeUndefined();
  });

  test('the index is fetched once and kept; an unreachable Storybook links nothing', async ({ expect }) => {
    const links = await EffectEx.runPromise(Storybook.make(base));
    expect(await EffectEx.runPromise(links.url(story('Default')))).toBe(
      `${base.replace(/\/$/, '')}/?path=/story/apps-composer-app-aboutdialog--default`,
    );
    await EffectEx.runPromise(links.url(story('WithEdgeEnvironment')));
    expect(requests).toBe(1);
    const offline = await EffectEx.runPromise(Storybook.make('http://127.0.0.1:1'));
    expect(await EffectEx.runPromise(offline.url(story('Default')))).toBeUndefined();
  });
});
