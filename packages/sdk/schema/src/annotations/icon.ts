//
// Copyright 2025 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation } from '@dxos/echo';

export const IconAnnotationId = '@dxos/schema/IconAnnotationId';

export const IconAnnotation = Annotation.make({ id: IconAnnotationId, schema: Schema.String, legacyId: true });
