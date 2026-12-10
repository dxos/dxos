//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { ContentBlock } from '@dxos/types';

import { ViewportOperation, ViewportService } from '#types';

const handler: Operation.WithHandler<typeof ViewportOperation.CaptureSurface> = ViewportOperation.CaptureSurface.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ id, role, maxWidth }) {
      const viewport = yield* ViewportService.ViewportService;
      const image = yield* viewport.screenshot({ id, role, maxWidth });
      // A content-block result reaches the model as an image part rather than as JSON text.
      return ContentBlock.ContentBlockResult.make({
        content: [
          ContentBlock.Text.make({
            text: `Screenshot of ${role ? `${role} surface` : 'surface'} ${id} (${image.width}x${image.height} px).`,
          }),
          ContentBlock.Image.make({
            source: { type: 'base64', mediaType: image.mediaType, data: image.data },
          }),
        ],
      });
    }),
  ),
);

export default handler;
