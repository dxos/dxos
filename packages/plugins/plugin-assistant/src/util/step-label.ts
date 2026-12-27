//
// Copyright 2026 DXOS.org
//

/** What tool names start with; a name that starts with anything else names a thing, which the agent is "using". */
const VERBS = new Set(
  `accept add adjust analyze annotate answer append apply ask assign attach automate bind build call cancel check
  classify clear close collect complete configure confirm connect convert copy count crawl create curate customize
  delegate delete deploy describe disable disconnect dismiss download draft draw drop duplicate edit enable enrich
  ensure execute expose export extract fetch file find finish fork generate get grant handle import index insert
  inspect install invite invoke join keep link list load lookup mark merge migrate move navigate open pause place plan
  play post present print process propose publish push query read rebuild recall record recover redeem refresh register
  reject release remember remove rename render reorder replace reply request research reset resolve respond restore
  resume revert revoke run save scaffold schedule score scroll search select send set share show start stop submit
  subscribe suggest summarize switch sync transcribe translate triage unbind undo unpublish unsubscribe update upload
  upsert validate verify view wait watch write`.split(/\s+/),
);

/** Those whose last consonant doubles; in others of the same shape the stress is earlier ("opening"). */
const DOUBLING = new Set(['drop', 'get', 'plan', 'reset', 'run', 'set', 'stop', 'submit']);

/** Names of products and people keep their capital, which the names of tools do not tell from a title's. */
const PROPER_NOUNS = new Set(
  'Anthropic Bitcoin Bluesky Claude Cloudflare Composer Discord Gmail Google Jira Linear Markdown Notion Slack Trello'.split(
    ' ',
  ),
);

/** Says that a tool is in use, from its name alone: "Query Objects" is "Querying objects…". */
export const toolStepLabel = (name: string): string => {
  // Only a name in one piece, as others have such words of their own ("GitHub").
  const words = (/\s/.test(name) ? name : name.replace(/([a-z\d])([A-Z][a-z])/g, '$1 $2'))
    .split(/[\s_-]+/)
    .filter((word) => word.length > 0);
  // Code the agent wrote, whose own title may say what is not for everyone.
  if (words.length === 0 || name === 'eval') {
    return 'Running code…';
  }
  const [first, ...rest] = words;
  const verb = first.toLowerCase();
  if (!VERBS.has(verb)) {
    return `Using ${words.map(toLower).join(' ')}…`;
  }
  return `${[capitalize(toContinuous(verb)), ...rest.map(toLower)].join(' ')}…`;
};

const toContinuous = (verb: string): string => {
  if (DOUBLING.has(verb)) {
    return `${verb}${verb.at(-1)}ing`;
  }
  return `${/[^e]e$/.test(verb) ? verb.slice(0, -1) : verb}ing`;
};

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Leaves acronyms and names such as "GitHub" as they are. */
const toLower = (word: string): string =>
  PROPER_NOUNS.has(word) || /[A-Z]/.test(word.slice(1)) ? word : word.toLowerCase();
