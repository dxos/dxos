//
// Copyright 2026 DXOS.org
//

import * as Mandelbrot from '@dxos/plugin-compute-samples/Mandelbrot';

import { type ProcessContextValue, makeProcessContext } from './process-context.tsx';

export type ComputeContextValue = ProcessContextValue<Mandelbrot.Params, Mandelbrot.Input, Mandelbrot.Output>;

const { Provider, useProcesses } = makeProcessContext<Mandelbrot.Params, Mandelbrot.Input, Mandelbrot.Output>({
  name: 'Mandelbrot',
  definition: Mandelbrot.Process,
});

/** Shares the Mandelbrot processes between the story's modules. */
export const ComputeProvider = Provider;

export const useCompute = useProcesses;
