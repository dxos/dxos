//
// Copyright 2026 DXOS.org
//

import { DXN } from '@dxos/keys';

import { RegistryNamespace } from './namespace.ts';

/** Cascade-disable confirmation dialog surface id. */
export const DISABLE_DEPENDENTS_DIALOG = DXN.make(`${RegistryNamespace.key}.disableDependentsDialog`);

/** Graph node id of the plugins panel in a space's settings section. */
export const SPACE_SETTINGS_ID = 'plugins';

/** Surface type of that panel's article. */
export const SPACE_SETTINGS_TYPE = `${RegistryNamespace.key}.space-settings`;

/** Graph node id of the services panel in a space's settings section. */
export const SPACE_SERVICES_ID = 'services';

/** Surface type of that panel's article. */
export const SPACE_SERVICES_TYPE = `${RegistryNamespace.key}.space-services`;

/** Companion variant of the services panel: the registries its search reaches. */
export const SPACE_SERVICES_REGISTRIES_VARIANT = 'registries';

/** Surface data of that companion. */
export const SPACE_SERVICES_REGISTRIES_DATA = `${RegistryNamespace.key}.space-services.registries`;
