#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

/**
 * Regenerates DEMOS.md: every committed flow (`packages/<package>/autocue/<name>.mjs`) and every bundle published to
 * dx.pub, joined by the flow each bundle's demos were recorded from.
 *
 *   node .agents/skills/autocue/scripts/index.mjs [--offline]
 *
 * Bundles are the `autocue/<slug>/autocue.json` manifests in the `agent-artifacts` bucket, listed with the same R2 keys
 * `pack.mjs --upload` uses. `--offline`, or a listing that fails, falls back to the dx.pub slugs DEMOS.md already
 * links. A row's Shows text is kept across runs, so it can be edited by hand; an empty one is filled from the flow's
 * doc comment. A flow with no dx.pub bundle keeps the video link it had (older takes predate dx.pub).
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..');
const ROOT = path.resolve(SKILL, '../../..');
const OUT = path.join(SKILL, 'DEMOS.md');
const DEMOS = 'https://dx.pub/demo/';
const UPLOAD = path.resolve(SKILL, '../hosting-artifacts/scripts/upload-artifact.mjs');

const offline = process.argv.includes('--offline');

const GROUPS = [
  { title: 'Apps', match: (file) => file.startsWith('packages/apps/') },
  { title: 'Plugins', match: (file) => file.startsWith('packages/plugins/') },
  { title: 'Stories', match: (file) => file.startsWith('packages/stories/') },
  { title: 'SDK, UI and devtools', match: () => true },
];

/** `m:ss`. */
const duration = (seconds) => {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
};

const cell = (text) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** The flow's doc comment: the first `/** … *\/` block that carries a tag, else the first one after the header. */
const docComment = (source) => {
  const blocks = [...source.matchAll(/\/\*\*([\s\S]*?)\*\//g)].map(([, body]) =>
    body
      .split('\n')
      .map((line) => line.replace(/^\s*\* ?/, ''))
      .join('\n'),
  );
  const block = blocks.find((body) => /^@(title|mdl|app)\b/m.test(body)) ?? blocks[0] ?? '';
  const prose = block.split(/^@/m)[0].split(/\n\s*\n/)[0];
  const tag = (name) => [...block.matchAll(new RegExp(`^@${name}\\s+(.+)$`, 'gm'))].map(([, value]) => value.trim());
  return { prose: prose.replace(/\s+/g, ' ').trim(), title: tag('title')[0], mdl: tag('mdl') };
};

/** `packages/plugins/plugin-chess/PLUGIN.mdl test QA-1` reads `plugin-chess QA-1`; another spec adds its name. */
const testLabel = (mdl) =>
  mdl
    .map((value) => {
      const [file, , ...test] = value.split(/\s+/);
      const name = path.basename(file, '.mdl');
      const owner = file.match(/^packages\/[^/]+\/([^/]+)\//)?.[1] ?? path.basename(path.dirname(file));
      return [['APP', 'PLUGIN', 'SPEC'].includes(name) ? owner : `${owner} ${name}`, test.join(' ')].join(' ').trim();
    })
    .join(', ');

/** The first sentence, so a long description stays a table cell. */
const firstSentence = (text) => {
  const match = text.match(/^(.+?[.!?])(\s|$)/);
  return (match ? match[1] : text).slice(0, 240);
};

/** The rows the current DEMOS.md has, by flow path, so hand edits and pre-dx.pub videos survive. */
const previousRows = () => {
  const rows = new Map();
  if (!existsSync(OUT)) {
    return rows;
  }
  for (const line of readFileSync(OUT, 'utf8').split('\n')) {
    const link = line.match(/^\| \[[^\]]+\]\(\.\.\/\.\.\/\.\.\/([^)]+\.mjs)\)/);
    if (!link) {
      continue;
    }
    const cells = line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((value) => value.trim());
    rows.set(link[1], { shows: cells[1], test: cells[2], video: cells[3] });
  }
  return rows;
};

/** The Bundles rows the current DEMOS.md has, by slug, so a bundle whose manifest fails to load keeps its row. */
const previousBundles = () => {
  const rows = new Map();
  if (!existsSync(OUT)) {
    return rows;
  }
  for (const line of readFileSync(OUT, 'utf8').split('\n')) {
    const slug = line.match(/^\| \[.*\]\(https:\/\/dx\.pub\/demo\/([^/)]+)\/\) `/)?.[1];
    slug && rows.set(slug, line);
  }
  return rows;
};

const committedFlows = () =>
  spawnSync('git', ['ls-files', 'packages/**/autocue/*.mjs'], { cwd: ROOT, encoding: 'utf8' })
    .stdout.split('\n')
    .filter((file) => file && /\/autocue\/[^/]+\.mjs$/.test(file))
    // A module without `steps` is a helper its flows import.
    .filter((file) => /export const steps\b/.test(readFileSync(path.join(ROOT, file), 'utf8')))
    .sort();

const listSlugs = () => {
  if (!offline) {
    const result = spawnSync(process.execPath, [UPLOAD, '--list', 'autocue/'], { encoding: 'utf8' });
    const slugs = [...result.stdout.matchAll(/autocue\/([^/\s]+)\/autocue\.json/g)].map(([, slug]) => slug);
    if (result.status === 0 && slugs.length > 0) {
      return { slugs, source: 'bucket' };
    }
    console.warn(`index: listing the bucket failed (${result.stderr.trim() || 'no bundles'}); using DEMOS.md's links`);
  }
  const text = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  const slugs = [...new Set([...text.matchAll(/dx\.pub\/demo\/([^/)#\s]+)/g)].map(([, slug]) => slug))];
  return { slugs, source: 'DEMOS.md' };
};

const fetchManifest = async (slug) => {
  try {
    const response = await fetch(`${DEMOS}${slug}/autocue.json`);
    if (!response.ok) {
      console.warn(`index: ${slug}: HTTP ${response.status}`);
      return undefined;
    }
    const manifest = await response.json();
    return {
      slug,
      title: manifest.title,
      created: manifest.created ?? slug.slice(0, 10),
      demos: (manifest.demos ?? []).map((demo) => ({
        id: demo.id,
        title: demo.title,
        duration: demo.duration ?? 0,
        flow: demo.recording?.flow ?? demo.script?.path,
      })),
    };
  } catch (err) {
    console.warn(`index: ${slug}: ${err.message}`);
    return undefined;
  }
};

/** Newest first by when the bundle was packed: two takes uploaded the same day sort by time, not by slug. */
const newestFirst = (a, b) => b.created.localeCompare(a.created) || b.slug.localeCompare(a.slug);

const fetchAll = async (slugs, concurrency = 8) => {
  const bundles = [];
  const failed = new Set();
  const queue = [...slugs];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (queue.length > 0) {
        const slug = queue.shift();
        const manifest = await fetchManifest(slug);
        manifest ? bundles.push(manifest) : failed.add(slug);
      }
    }),
  );
  return { bundles: bundles.sort(newestFirst), failed };
};

const main = async () => {
  const flows = committedFlows();
  const previous = previousRows();
  const previousBundleRows = previousBundles();
  const { slugs, source } = listSlugs();
  const { bundles, failed } = await fetchAll(slugs);
  // A slug whose manifest did not load (offline, or a transient error) keeps what DEMOS.md already says about it.
  const kept = [...failed].filter((slug) => previousBundleRows.has(slug));
  failed.size > 0 && console.warn(`index: ${failed.size} manifests did not load; keeping their rows`);
  /** The newest slug a video cell links that failed to load, if any. */
  const failedLink = (video) =>
    [...(video ?? '').matchAll(/dx\.pub\/demo\/([^/)#\s]+)/g)]
      .map(([, slug]) => slug)
      .filter((slug) => failed.has(slug))
      .sort()
      .at(-1);

  // Newest bundle first, so each flow's first entry is its latest take.
  const takes = new Map();
  for (const bundle of bundles) {
    for (const demo of bundle.demos) {
      if (demo.flow?.startsWith('packages/')) {
        takes.set(demo.flow, [...(takes.get(demo.flow) ?? []), { bundle, demo }]);
      }
    }
  }

  const row = (file) => {
    const doc = docComment(readFileSync(path.join(ROOT, file), 'utf8'));
    const before = previous.get(file);
    const name = file.replace(/^packages\/(?:[^/]+\/)?([^/]+)\/autocue\/(.+)\.mjs$/, '$1/$2');
    const shows = before?.shows && before.shows !== '—' ? before.shows : cell(firstSentence(doc.prose)) || '—';
    const test = doc.mdl.length > 0 ? testLabel(doc.mdl) : before?.test || '—';
    const [latest, ...older] = takes.get(file) ?? [];
    const unloaded = failedLink(before?.video);
    let video = before?.video && (!before.video.includes('dx.pub/demo/') || unloaded) ? before.video : '—';
    // A take that loaded replaces the old link unless the link's bundle, which did not load, may be newer. Both dates
    // come from slugs, which carry the packer's local date; `created` is UTC and would not compare.
    if (latest && (!unloaded || latest.bundle.slug.slice(0, 10) > unloaded.slice(0, 10))) {
      const anchor = latest.bundle.demos.length > 1 ? `#${latest.demo.id}` : '';
      video = `[${latest.bundle.slug.slice(0, 10)} · ${duration(latest.demo.duration)}](${DEMOS}${latest.bundle.slug}/${anchor})`;
      older.length > 0 && (video += ` +${older.length}`);
    }
    return `| [${name}](../../../${file}) | ${shows} | ${cell(test)} | ${video} |`;
  };

  const lines = [
    '# Autocue demos',
    '',
    'Every committed autocue flow, the `.mdl` test it was written from, and its latest video on dx.pub, then every',
    'bundle on dx.pub. **Regenerate it, do not add rows by hand:** run `node .agents/skills/autocue/scripts/index.mjs`',
    'after committing a flow and after `pack.mjs --upload`. Shows is kept across runs, so edit it freely; an empty one',
    "is filled from the flow's doc comment. `+N` counts a flow's earlier takes, listed under Bundles.",
    '',
    `${flows.length} flows, ${bundles.length + kept.length} bundles (listed from the ${source === 'bucket' ? '`agent-artifacts` bucket' : 'links already here'}).`,
  ];
  const remaining = new Set(flows);
  for (const group of GROUPS) {
    const files = [...remaining].filter(group.match);
    if (files.length === 0) {
      continue;
    }
    files.forEach((file) => remaining.delete(file));
    lines.push('', `## ${group.title}`, '', '| Flow | Shows | Test | Video |', '| --- | --- | --- | --- |');
    lines.push(...files.map(row));
  }

  lines.push(
    '',
    '## Bundles',
    '',
    'Every bundle on dx.pub, newest first. A flow outside the repository was a rehearsal take.',
    '',
    '| Bundle | Demos | Length |',
    '| --- | --- | --- |',
  );
  const bundleRows = bundles.map((bundle) => {
    const demos = bundle.demos
      .map((demo) =>
        flows.includes(demo.flow)
          ? `${demo.title} ([flow](../../../${demo.flow}))`
          : `${demo.title} (no committed flow)`,
      )
      .join('; ');
    const length = duration(bundle.demos.reduce((sum, demo) => sum + demo.duration, 0));
    return {
      slug: bundle.slug,
      created: bundle.created,
      line: `| [${cell(bundle.title ?? bundle.slug)}](${DEMOS}${bundle.slug}/) \`${bundle.slug}\` | ${cell(demos)} | ${length} |`,
    };
  });
  for (const slug of kept) {
    bundleRows.push({ slug, created: slug.slice(0, 10), line: previousBundleRows.get(slug) });
  }
  lines.push(...bundleRows.sort(newestFirst).map(({ line }) => line));

  writeFileSync(OUT, `${lines.join('\n')}\n`);
  console.log(`index: ${path.relative(ROOT, OUT)}: ${flows.length} flows, ${bundleRows.length} bundles`);
};

await main();
