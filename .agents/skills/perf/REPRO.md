# Repro: from a field report to a scenario

A report says "it is slow when I do X". Until X is a scenario with a number, no fix can be shown
to help. A scenario is a spec under `packages/apps/composer-app/src/playwright/scenarios/`, built
and served like the projects flow, with its own fixture, stages and (once calibrated) budgets.

## 1. Capture the field evidence

If the slow app is still running, profile it before it is closed. Any browser with a debugging
port works: a dev tab, a preview, the desktop app.

For the user's own Chrome, ask them to open `chrome://inspect/#remote-debugging` and turn on
**Allow remote debugging for this browser instance**. That listens on 9222 with no restart and keeps
their profile, so the capture sees their real spaces. Chrome asks them to click Allow on each
connection, so run `pnpm perf relay` in the background first: it holds one approved connection and
shares it, so every later `--attach 9333` capture or CDP script needs no further approval. The relay
asks for Allow once when it starts. Do not ask them to relaunch Chrome with
`--remote-debugging-port`: since Chrome 136 that flag needs a separate `--user-data-dir`, which has
none of their data.

```bash
pnpm perf relay                                                               # background; Allow once
pnpm perf capture --attach 9333 --seconds 30                                  # while the user repeats X
pnpm perf capture --attach 9333 --url localhost:5173 --reload --seconds 20    # profile a page load
```

`--url` keeps only realms whose URL contains the text, so the user's other tabs are left alone. It also keeps
every worker of a page it matches, whatever the worker's own URL: Chrome may list a worker without one.
`--reload` reloads the matched page once profiling runs and also profiles the workers the load
starts, from their first instruction; without it the database worker a reload replaces is missed.

The capture keeps a profile per realm and prints the hot functions. Its run name is the
`--capture` argument below. With no live app, use the report's own evidence (a trace, the PostHog lag gauge,
the steps) and skip the signature check.

## 2. Write the scenario

```bash
pnpm perf scenario new <name> --reproduces '<what the report said, in one line>'
```

Fill in the spec it writes:

- **fixture**: the data the report needs, built outside every stage (`perf/fixture.ts` builds the
  projects fixture). Size it like the reporter's space, not like a demo.
- **stages**: one per step the report describes, named for the step. Each id becomes a metric
  suffix (`wall > first-answer`).
- **navigates**: set it when a step reloads or navigates the page. The harness then leaves the
  coordinator shared worker unattached; an inspector session on it breaks a reload.

`scenarios/perf-reload-populated.spec.ts` is a worked example.

## 3. Prove it before using it

```bash
pnpm perf run --scenario <name> -n 1              # does it run, is the symptom in the numbers?
git commit                                        # check measures committed trees
pnpm perf scenario check <name> --capture <run>   # without --capture when there was no live app
```

Never hillclimb on a scenario that has not passed `check`. It passes only when an A/A run makes no
false call, an injected slowdown sized from the A/A run is caught, and, given a capture, at least
half the capture's hot functions are among the scenario's. A scenario that fails that last test
reproduces some other problem; change the fixture or the steps, not the bar. Without a capture,
`check` reports the field reproduction unverified, which is enough to go on only when the run shows
the report's symptom, and the scenario's PR then says it is unverified. A run that does not show the report's symptom at all needs
a bigger or older fixture before it needs `check`.

## 4. Land it

The scenario lands in its own PR, before any fix, so a fix's PR can show
`pnpm perf compare --base main --scenario <name>` against it. Calibrate budgets from a few runs
with `scripts/score-perf.ts calibrate` when the scenario should be trended. Scenarios run only on
request; adding one to the nightly is a workflow change of its own.
