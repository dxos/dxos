import yaml from 'js-yaml';
//
// Copyright 2022 DXOS.org
//
import { existsSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { v4 as uuid, validate as validateUuid } from 'uuid';

import { log } from '@dxos/log';

/**
 * Print observability banner once per installation.
 */
export const showObservabilityBanner = async (configDir: string, bannercb: (input: string) => void) => {
  const path = join(configDir, '.observability-banner-printed');
  if (existsSync(path)) {
    return;
  }
  bannercb(
    [
      'Basic observability data will be sent to the DXOS team in order to improve the product.',
      'This includes performance metrics, error logs, and usage data. No personally identifiable',
      'information, other than your public key, is included with this data and no private data',
      'ever leaves your devices. To disable sending observability data, set the environment',
      'variable DX_DISABLE_OBSERVABILITY=true.',
    ].join(' '),
  );

  await mkdir(configDir, { recursive: true });
  await writeFile(path, '', 'utf-8');
};

/**
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
export const isObservabilityDisabled = async (configDir: string): Promise<boolean> => {
  try {
    const observabilityState = await getObservabilityState(configDir);
    return observabilityState.disabled;
  } catch (err) {
    log.catch('Failed to check if observability is disabled, assuming it is', err);
    return true;
  }
};

/**
 * Stable per-installation id, minted on first read.
 *
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
export const getInstallationId = async (configDir: string): Promise<string | undefined> => {
  try {
    return (await getObservabilityState(configDir)).installationId;
  } catch (err) {
    log.catch('Failed to read the installation id', err);
    return undefined;
  }
};

/**
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
// NOTE: read-modify-write is not atomic; concurrent callers could overwrite each other.
// Acceptable here because writes are infrequent and triggered by explicit user action.
export const storeObservabilityDisabled = async (configDir: string, value: boolean) => {
  const observabilityState = await getObservabilityState(configDir);
  observabilityState.disabled = value;
  await writeFile(join(configDir, 'observability.yml'), yaml.dump(observabilityState), 'utf-8');
};

/** No-op in node: one process holds the only extension, and it changes the flag itself. */
export const subscribeObservabilityDisabled =
  (_configDir: string, _onChange: (disabled: boolean) => void): (() => void) =>
  () => {};

/**
 * The identity this installation has already been aliased to, so the transition from the
 * installation id is recorded once rather than on every run.
 *
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
export const getAliasedDid = async (configDir: string): Promise<string | undefined> => {
  try {
    return (await getObservabilityState(configDir)).aliasedDid;
  } catch (err) {
    log.catch('Failed to read the aliased identity', err);
    return undefined;
  }
};

/**
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
export const storeAliasedDid = async (configDir: string, did: string) => {
  const observabilityState = await getObservabilityState(configDir);
  observabilityState.aliasedDid = did;
  await writeFile(join(configDir, 'observability.yml'), yaml.dump(observabilityState), 'utf-8');
};

/**
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
export const getObservabilityGroup = async (configDir: string): Promise<string | undefined> => {
  const observabilityState = await getObservabilityState(configDir);
  return observabilityState.group;
};

/**
 * @param configDir - Filesystem path to the directory containing the `observability.yml` state file.
 */
export const storeObservabilityGroup = async (configDir: string, value: string) => {
  const observabilityState = await getObservabilityState(configDir);
  observabilityState.group = value;
  await writeFile(join(configDir, 'observability.yml'), yaml.dump(observabilityState), 'utf-8');
};

const getObservabilityState = async (configDir: string): Promise<PersistentObservabilityState> => {
  // check whether configDir exists and if it's a directory

  if (existsSync(configDir)) {
    if (!statSync(configDir).isDirectory()) {
      throw new Error(`Config directory ${configDir} exists but is not a directory`);
    }
  } else {
    await mkdir(configDir, { recursive: true });
  }

  const idPath = join(configDir, 'observability.yml');
  if (existsSync(idPath)) {
    const context = await readFile(idPath, 'utf-8');
    return validate(context) ?? initializeState(idPath);
  }

  return initializeState(idPath);
};

export type PersistentObservabilityState = {
  installationId: string;
  disabled: boolean;
  group?: string;
  aliasedDid?: string;
};

// create initial state and write to file, using environment variables to override defaults.
const initializeState = async (idPath: string): Promise<PersistentObservabilityState> => {
  // TODO(nf): read initial values from config or seed file
  const observabilityState = {
    installationId: uuid(),
    disabled: process.env.DX_DISABLE_OBSERVABILITY ? true : false,
    group: process.env.DX_OBSERVABILITY_GROUP ?? undefined,
  };

  await writeFile(
    idPath,
    '# This file is automatically generated by the @dxos/cli.\n' + yaml.dump(observabilityState),
    'utf-8',
  );

  return observabilityState;
};

/** Not applicable in Node.js contexts; OTEL log level override is browser-only. */
export const getOtelLogLevel = async (_namespace: string): Promise<string | null> => null;

/** Not applicable in Node.js contexts; OTEL log level override is browser-only. */
export const storeOtelLogLevel = async (_namespace: string, _value: string | null): Promise<void> => {};

const validate = (contextString: string) => {
  const context = yaml.load(contextString) as PersistentObservabilityState;
  if (Boolean(context.installationId) && validateUuid(context.installationId!)) {
    return {
      ...context,
      disabled: process.env.DX_DISABLE_OBSERVABILITY ? true : (context.disabled ?? false),
    };
  }
};
