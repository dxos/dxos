//
// Copyright 2026 DXOS.org
//

import * as Mandelbrot from '@dxos/plugin-compute-samples/Mandelbrot';

import { type ProcessContextValue, makeProcessContext } from './process-context.tsx';

export type ComputeContextValue = ProcessContextValue<
  Mandelbrot.MandelbrotParams,
  Mandelbrot.MandelbrotInput,
  Mandelbrot.MandelbrotOutput
>;

const { Provider, useProcesses } = makeProcessContext<
  Mandelbrot.MandelbrotParams,
  Mandelbrot.MandelbrotInput,
  Mandelbrot.MandelbrotOutput
>({
  name: 'Mandelbrot',
  definition: Mandelbrot.MandelbrotProcess,
});

/** Shares the Mandelbrot processes between the story's modules. */
export const ComputeProvider = Provider;

export const useCompute = useProcesses;
