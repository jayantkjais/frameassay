import type { Result, DecisionKind } from '../../src/types.ts';

type Readout = { weight: number[], base: number, cut: number };
export function additionalSignal(report: Result, previous: DecisionKind, model: Readout): boolean;
