import type { CalculatorWidgetData } from '../types';
import type { CalculatorFocusRequest } from './ai-tools/types';

export const OPEN_CALCULATOR_EVENT = 'tabos:open-calculator';

interface StandaloneCalculatorBridge {
  get: () => CalculatorWidgetData;
  update: (patch: Partial<CalculatorWidgetData>) => void;
}

let bridge: StandaloneCalculatorBridge | null = null;

export function registerStandaloneCalculatorBridge(
  get: () => CalculatorWidgetData,
  update: (patch: Partial<CalculatorWidgetData>) => void
): () => void {
  bridge = { get, update };
  return () => {
    if (bridge?.get === get && bridge?.update === update) {
      bridge = null;
    }
  };
}

export function getStandaloneCalculatorData(): CalculatorWidgetData | undefined {
  return bridge?.get();
}

export function updateStandaloneCalculatorData(patch: Partial<CalculatorWidgetData>): void {
  bridge?.update(patch);
}

export function dispatchOpenCalculator(request?: CalculatorFocusRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<CalculatorFocusRequest | undefined>(OPEN_CALCULATOR_EVENT, {
      detail: request,
    })
  );
}
