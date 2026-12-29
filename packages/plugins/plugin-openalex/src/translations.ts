//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { OpenAlexNamespace } from './namespace.ts';
import * as Publication from './types/Publication.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Publication.Publication)]: {
        'typename.label': 'Publication',
        'typename.label_zero': 'Works',
        'typename.label_one': 'Publication',
        'typename.label_other': 'Works',
        'object-name.placeholder': 'New work',
      },
      [OpenAlexNamespace.key]: {
        'plugin.name': 'OpenAlex',
        'pdf-loading.message': 'Reading the PDF…',
        'abstract.label': 'Abstract',
        'pdf.label': 'PDF',
        'pdf-read.label': 'Read PDF',
        'pdf-open.label': 'Open PDF at publisher',
        'pdf-close.label': 'Back to publication',
      },
    },
  },
] as const satisfies Theme.Resource[];
