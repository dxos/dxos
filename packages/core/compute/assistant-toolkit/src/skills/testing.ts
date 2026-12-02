//
// Copyright 2025 DXOS.org
//

import { AiSession } from '@dxos/assistant';

export type TestStep = Pick<AiSession.RunProps, 'prompt' | 'system'> & {
  test?: () => Promise<void>;
};
