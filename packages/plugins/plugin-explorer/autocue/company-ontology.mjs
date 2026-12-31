//
// Copyright 2026 DXOS.org
//

/**
 * One graph from the five services of a fictional company, Alien Labs: where each value comes from, what two services
 * disagree on, who may read a facet, and which operations a person may run.
 *
 * @title Company ontology
 * @mdl packages/plugins/plugin-explorer/PLUGIN.mdl test QA-3
 * @app storybook-react via `DX_STORIES=plugins/plugin-explorer moon run storybook-react:serve -- --port=9010`, story
 *   `plugins-plugin-explorer-containers-companyontology--ontology` in isolation mode (`/iframe.html?id=…&viewMode=story`)
 *
 * Open the story once before the take, so that the preview is bundled. Every reload makes a new identity, so `goto` the
 * story again for a fresh run.
 */

/** A beat for the viewer after a visible change. */
const BEAT = 1_800;

const PERSON = 'org.dxos.type.person';
const ITEM = '[data-testid="company.item"]';

/** The object the engineer looks at: two services disagree on his job title, and he is not the engineer. */
const SUBJECT = 'Dario Kessler';
const ENGINEER = 'Omar Haddad';
const DEAL = 'Northpine Robotics: 2027 renewal';

const card = (title) =>
  `[data-testid="column-browser.column"] >> nth=0 >> [data-testid="object-card"]:has-text("${title}")`;

const facet = (name, state) =>
  `${ITEM} [data-testid="company.item.facet"][data-facet="${name}"][data-state="${state}"]`;

const operation = (name) => `${ITEM} [data-testid="company.item.operation"][data-operation="${name}"]`;

const waitFor = (page, selector) => page.locator(selector).first().waitFor({ timeout: 20_000 });

/** Opens the browser on the persons from their box in the ontology. */
const browsePersons = async (demo, page) => {
  await demo.click({
    selector: `[data-testid="schema-diagram.entity"][data-typename="${PERSON}"] [data-testid="schema-diagram.browse"]`,
    label: 'Person',
  });
  await waitFor(page, card(SUBJECT));
};

const openPerson = async (demo, page, name) => {
  await demo.click({ selector: card(name), label: name });
  await waitFor(page, `[data-testid="company.item.title"]:has-text("${name}")`);
  await waitFor(page, `${ITEM} [data-testid="company.neighbour"]`);
};

/** Scrolls the item view so that `selector` stands `offset` pixels below its top. */
const scrollItem = async (page, selector, offset = 80) => {
  await page
    .locator(selector)
    .first()
    .evaluate((element, offset) => {
      let viewport = element.parentElement;
      while (
        viewport &&
        !(viewport.scrollHeight > viewport.clientHeight + 1 && getComputedStyle(viewport).overflowY !== 'visible')
      ) {
        viewport = viewport.parentElement;
      }
      const top = element.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
      viewport.scrollTo({ top: top - offset, behavior: 'smooth' });
    }, offset);
  await page.waitForTimeout(700);
};

export const steps = [
  {
    name: 'One graph from five services',
    run: async ({ demo, page }) => {
      await waitFor(page, `[data-testid="company.readers"][data-typename="${PERSON}"]`);
      await demo.caption({
        value: 'One graph from five services',
        subtitle: 'Alien Labs is a fictional company. Each type names the services that feed it.',
        position: 'bottom',
      });
      await page.waitForTimeout(BEAT);
      await demo.hover({ selector: '[data-testid="company.mount"] >> nth=1' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open a person: each value shows its source',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Open a person: each value shows its source',
        subtitle: 'Facets from GitHub, Slack, Linear and the CRM, joined by foreign keys',
      });
      await browsePersons(demo, page);
      await openPerson(demo, page, ENGINEER);
      for (const name of ['githubAccount', 'slackProfile', 'linearUser', 'crmUser']) {
        await waitFor(page, facet(name, 'present'));
      }
      await page.waitForTimeout(BEAT);
      await scrollItem(page, '[data-testid="company.item.keys"]', 480);
      await waitFor(page, '[data-testid="company.item.keys"]:has-text("github.com")');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Two services disagree on a job title',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Two services disagree on a job title',
        subtitle: 'The person has the one from the directory, and still shows the one from the CRM',
      });
      await openPerson(demo, page, SUBJECT);
      await scrollItem(page, '[data-testid="company.item.fields"]');
      const conflict = `${ITEM} [data-testid="company.item.conflict"][data-conflict="jobTitle"]`;
      await demo.click({ selector: `${conflict} [data-testid="company.item.conflict.toggle"]`, label: '1 conflict' });
      await waitFor(page, `${conflict} [data-state="not used"]:has-text("VP Sales, Americas")`);
      await page.waitForTimeout(400);
      await demo.thumbnail();
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Walk the graph from card to card',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Walk the graph from card to card',
        subtitle: 'From a person to a deal that he owns',
        position: 'top',
      });
      await scrollItem(page, '[data-testid="company.neighbours.graph"]');
      await page.waitForTimeout(BEAT / 2);
      await demo.click({ selector: `[data-testid="company.neighbours.card"]:has-text("${DEAL}")`, label: DEAL });
      await waitFor(page, `[data-testid="company.item.title"]:has-text("${DEAL}")`);
      await waitFor(page, `[data-testid="company.neighbours.card"][data-direction="out"]:has-text("${SUBJECT}")`);
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'View as an engineer: compensation is withheld',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'View as an engineer: compensation is withheld',
        subtitle: 'The engineer has the person, and a lock in place of the facet',
        position: 'bottom',
      });
      await demo.click({ selector: '[data-testid="company.reader"]', label: 'View as' });
      await demo.click({ selector: `[role="option"]:has-text("${ENGINEER}")`, label: ENGINEER });
      // The story fills a space for each viewer on first use, which leaves the page blank for a few seconds.
      await demo.speed({ factor: 8 });
      await waitFor(page, '[data-testid="company.visible"]:has-text("withheld")');
      await waitFor(page, `[data-testid="company.readers"][data-typename="${PERSON}"]`);
      await demo.speed({ factor: 1 });
      await browsePersons(demo, page);
      await openPerson(demo, page, SUBJECT);
      await waitFor(page, facet('compensation', 'withheld'));
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Click the lock to see why',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Click the lock to see why',
        subtitle: 'Access names the permission that no grant of his gives',
      });
      await demo.click({ selector: '[data-testid="company.item.withheld"]', label: 'withheld' });
      await waitFor(page, '[data-testid="company.access.explained"] [data-answer="denied"]');
      // The pointer is left over an operation, whose card would open over the page.
      await demo.hover({ selector: '[data-testid="company.access.explained"]' });
      await page.waitForTimeout(BEAT * 1.75);
    },
  },
  {
    name: 'A group holds grants across services',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'A group holds grants across services',
        subtitle: 'Engineering: GitHub, Linear and Slack. Each pill is one grant.',
      });
      await demo.click({ selector: '[data-testid="company.access.section.groups"]', label: 'Groups' });
      await demo.click({ selector: '[data-group="engineering"]', label: 'Engineering' });
      const given = '[data-testid="company.access.given"]';
      await waitFor(page, `${given} [data-system="slack"]`);
      await demo.hover({ selector: `${given} [data-testid="company.access.scope"]:has-text("cairn-cli")` });
      await waitFor(page, '[data-testid="company.access.grant"]');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Services list operations, the vault its credentials',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Services list operations, the vault its credentials',
        subtitle: 'The values are masked: a person is granted an operation, never a credential',
      });
      await demo.click({ selector: '[data-testid="company.access.section.services"]', label: 'Services' });
      await waitFor(page, '[data-testid="company.access.operation"]');
      await demo.hover({ selector: '[data-testid="company.access.vault-note"]' });
      await waitFor(page, '[data-testid="company.access.credential"]');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Run an operation: one accepted, one denied',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Run an operation: one accepted, one denied',
        subtitle: 'The same person, the same engineer. The demo checks the call and changes no data.',
      });
      await demo.click({ selector: '[data-testid="company.tab.ontology"]', label: 'Ontology' });
      await waitFor(page, `[data-testid="company.item.title"]:has-text("${SUBJECT}")`);
      await scrollItem(page, '[data-testid="company.item.operations"]', 240);
      for (const [name, outcome] of [
        ['Summarize open work', 'Called'],
        ['updateCompensation', 'Denied'],
      ]) {
        await demo.click({ selector: `${operation(name)} [data-testid="company.item.operation.run"]`, label: name });
        await waitFor(page, `${operation(name)} [data-outcome="${outcome}"]`);
        await page.waitForTimeout(BEAT / 2);
      }
      await page.waitForTimeout(BEAT / 2);
    },
  },
  {
    name: 'One graph, with access checked on each facet and operation',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'One graph, with access checked on each facet and operation',
        subtitle: 'Each value has its source, and no caller holds a credential',
      });
      await scrollItem(page, '[data-testid="company.item.fields"]');
      await waitFor(page, facet('compensation', 'withheld'));
      await page.waitForTimeout(7_000);
    },
  },
];
