import { describe, expect, it } from 'vitest';
import type { CalculatorWidgetData, Screen, WidgetData } from '../../types';
import {
  classifyUserQueryIntent,
  collectCalculatorWidgets,
  executeProposedAction,
  executeReadOnlyTool,
  isDeleteProposedAction,
  parseToolCallToProposedAction,
  revertProposedAction,
  type AiActionStoreDeps,
  type AiWorkspaceSnapshot,
} from '../aiTools';

function createMockCalculatorStore(
  initialScreens: Screen[] = [],
  initialStandalone?: CalculatorWidgetData
) {
  let screens = structuredClone(initialScreens);
  let standalone = initialStandalone ? structuredClone(initialStandalone) : undefined;

  const deps: AiActionStoreDeps = {
    todos: [],
    todosHistory: [],
    notes: [],
    habits: [],
    calendarEvents: [],
    screens,
    get standaloneCalculatorData() {
      return standalone;
    },
    addCalendarEvent: () => '',
    removeCalendarEvent: () => {},
    restoreCalendarEvents: () => {},
    addTodo: () => '',
    updateTodo: () => {},
    completeTodo: () => {},
    uncompleteTodo: () => {},
    removeTodo: () => {},
    removeTodoHistory: () => {},
    restoreTodos: () => {},
    restoreTodoHistoryItem: () => {},
    addNote: () => '',
    removeNote: () => {},
    restoreNotes: () => {},
    addHabit: () => '',
    removeHabit: () => {},
    restoreHabits: () => {},
    toggleHabitCheckIn: () => {},
    updateScreenItem: (screenId, itemId, patch) => {
      screens = screens.map((sc) =>
        sc.id !== screenId
          ? sc
          : {
              ...sc,
              layout: sc.layout.map((it) =>
                it.id === itemId ? { ...it, data: { ...it.data, ...patch } as WidgetData } : it
              ),
            }
      );
      deps.screens = screens;
    },
    commitGridLayout: (screenId, layout) => {
      screens = screens.map((sc) => (sc.id === screenId ? { ...sc, layout } : sc));
      deps.screens = screens;
    },
    updateStandaloneCalculator: (patch) => {
      standalone = {
        ...(standalone ?? { type: 'calculator', mode: 'calc' }),
        ...patch,
      };
    },
  };

  return {
    deps,
    getScreens: () => screens,
    getStandalone: () => standalone,
  };
}

function makeSnapshot(screens: Screen[], standalone?: CalculatorWidgetData): AiWorkspaceSnapshot {
  return {
    calendars: [],
    calendarEvents: [],
    todoLists: [],
    todos: [],
    notes: [],
    habits: [],
    calculatorWidgets: collectCalculatorWidgets(screens),
    standaloneCalculatorData: standalone,
    lang: 'zh-CN',
  };
}

function makeCalcScreen(): Screen {
  return {
    id: 'scr-1',
    name: '主屏',
    layout: [
      {
        id: 'calc-1',
        position: { x: 0, y: 0, w: 2, h: 2 },
        data: {
          type: 'calculator',
          mode: 'calc',
          scientific: false,
          angleUnit: 'deg',
          baseCurrency: 'USD',
          targetCurrency: 'CNY',
          unitCategory: 'length',
          history: [
            { id: 'h1', expression: '1+2', result: '3', mode: 'calc', createdAt: 1000 },
            { id: 'h2', expression: '10 USD -> CNY', result: '72', mode: 'currency', createdAt: 2000 },
          ],
        },
      },
    ],
  };
}

describe('calculator all-in-AI tools', () => {
  it('recognizes calculator queries as workspace intent', () => {
    expect(classifyUserQueryIntent('帮我打开房贷计算器算月供')).toBe('workspace');
    expect(classifyUserQueryIntent('清空计算历史')).toBe('workspace');
    expect(classifyUserQueryIntent('calculate bmi 175 68')).toBe('workspace');
  });

  it('collects calculator widgets from screens and stacks', () => {
    const stackScreen: Screen = {
      id: 'scr-s',
      name: '堆叠屏',
      layout: [
        {
          id: 'stk-1',
          position: { x: 0, y: 0, w: 2, h: 2 },
          data: {
            type: 'stack',
            items: [
              { type: 'calculator', mode: 'currency', baseCurrency: 'EUR', targetCurrency: 'CNY' },
            ],
          },
        },
      ],
    };
    const refs = collectCalculatorWidgets([makeCalcScreen(), stackScreen]);
    expect(refs).toHaveLength(2);
    expect(refs[0].refId).toBe('scr-1:calc-1');
    expect(refs[1].refId).toBe('scr-s:stk-1:0');
    expect(refs[1].stackIndex).toBe(0);
  });

  it('executes all 9 read-only and pure calculation tools', async () => {
    const snap = makeSnapshot([makeCalcScreen()]);

    const queryRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '1', type: 'function', function: { name: 'query_calculator', arguments: JSON.stringify({ keyword: 'USD' }) } },
        snap
      )
    );
    expect(queryRes.ok).toBe(true);
    expect(queryRes.widgets[0].totalHistoryCount).toBe(2);
    expect(queryRes.widgets[0].matchedHistoryCount).toBe(1);

    const evalRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '2', type: 'function', function: { name: 'evaluate_calculator', arguments: JSON.stringify({ expression: 'sin(30)+2^3', angleUnit: 'deg' }) } },
        snap
      )
    );
    expect(evalRes.ok).toBe(true);
    expect(evalRes.value).toBeCloseTo(8.5, 6);

    const curRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '3', type: 'function', function: { name: 'convert_calculator_currency', arguments: JSON.stringify({ amount: 100, from: 'USD', to: 'CNY' }) } },
        snap
      )
    );
    expect(curRes.ok).toBe(true);
    expect(curRes.result).toBeGreaterThan(0);

    const unitRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '4', type: 'function', function: { name: 'convert_calculator_unit', arguments: JSON.stringify({ category: 'length', value: 1, fromUnit: 'km', toUnit: 'm' }) } },
        snap
      )
    );
    expect(unitRes.ok).toBe(true);
    expect(unitRes.result).toBe(1000);

    const radixRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '5', type: 'function', function: { name: 'convert_calculator_radix', arguments: JSON.stringify({ value: 'FF', fromBase: 16 }) } },
        snap
      )
    );
    expect(radixRes.ok).toBe(true);
    expect(radixRes.dec).toBe('255');
    expect(radixRes.bin).toBe('11111111');

    const rmbRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '6', type: 'function', function: { name: 'convert_calculator_amount_words', arguments: JSON.stringify({ amount: 100, lang: 'both' }) } },
        snap
      )
    );
    expect(rmbRes.ok).toBe(true);
    expect(rmbRes.rmbZh).toBe('壹佰元整');
    expect(rmbRes.wordsEn).toBe('One Hundred Dollars Only');

    const taxRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '7', type: 'function', function: { name: 'calculate_calculator_tax', arguments: JSON.stringify({ region: 'CN', grossIncome: 18000, deductionA: 3500, deductionB: 2000 }) } },
        snap
      )
    );
    expect(taxRes.ok).toBe(true);
    expect(taxRes.taxable).toBe(7500);

    const mortgageRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '8', type: 'function', function: { name: 'calculate_calculator_mortgage', arguments: JSON.stringify({ principal: 100, years: 30, annualRatePct: 3.5, mode: 'equal_payment' }) } },
        snap
      )
    );
    expect(mortgageRes.ok).toBe(true);
    expect(mortgageRes.monthlyPayment).toBeGreaterThan(4000);

    const bmiRes = JSON.parse(
      await executeReadOnlyTool(
        { id: '9', type: 'function', function: { name: 'calculate_calculator_bmi', arguments: JSON.stringify({ heightCm: 175, weightKg: 68, standard: 'cn' }) } },
        snap
      )
    );
    expect(bmiRes.ok).toBe(true);
    expect(bmiRes.levelZh).toBe('正常');
  });

  it('adds, updates, deletes, batch deletes, clears and reverts widget calculator state', () => {
    const store = createMockCalculatorStore([makeCalcScreen()]);
    const snap = makeSnapshot(store.getScreens());

    const addAction = parseToolCallToProposedAction(
      { id: 'a1', type: 'function', function: { name: 'add_calculator_history', arguments: JSON.stringify({ expression: '6*7' }) } },
      snap
    )!;
    expect(addAction.kind).toBe('add_calculator_history');
    expect(addAction.kind === 'add_calculator_history' && addAction.payload.result).toBe('42');
    const addExec = executeProposedAction(addAction, store.deps);
    expect(addExec.ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(3);
    expect(revertProposedAction(addExec.undoData!, store.deps).ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(2);

    const updateAction = parseToolCallToProposedAction(
      { id: 'a2', type: 'function', function: { name: 'update_calculator_state', arguments: JSON.stringify({ scientific: true, angleUnit: 'rad', swapCurrencies: true }) } },
      snap
    )!;
    const updExec = executeProposedAction(updateAction, store.deps);
    expect(updExec.ok).toBe(true);
    const updated = collectCalculatorWidgets(store.getScreens())[0].data;
    expect(updated.scientific).toBe(true);
    expect(updated.angleUnit).toBe('rad');
    expect(updated.baseCurrency).toBe('CNY');
    expect(updated.targetCurrency).toBe('USD');
    expect(revertProposedAction(updExec.undoData!, store.deps).ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.scientific).toBe(false);

    const delAction = parseToolCallToProposedAction(
      { id: 'a3', type: 'function', function: { name: 'delete_calculator_history', arguments: JSON.stringify({ historyId: 'h1' }) } },
      snap
    )!;
    expect(isDeleteProposedAction(delAction)).toBe(true);
    const delExec = executeProposedAction(delAction, store.deps);
    expect(delExec.ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(1);
    expect(revertProposedAction(delExec.undoData!, store.deps).ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(2);

    const batchAction = parseToolCallToProposedAction(
      { id: 'a4', type: 'function', function: { name: 'batch_delete_calculator_history', arguments: JSON.stringify({ mode: 'currency' }) } },
      makeSnapshot(store.getScreens())
    )!;
    expect(isDeleteProposedAction(batchAction)).toBe(true);
    const batchExec = executeProposedAction(batchAction, store.deps);
    expect(batchExec.ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(1);
    expect(revertProposedAction(batchExec.undoData!, store.deps).ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(2);

    const clearAction = parseToolCallToProposedAction(
      { id: 'a5', type: 'function', function: { name: 'clear_calculator_history', arguments: '{}' } },
      makeSnapshot(store.getScreens())
    )!;
    expect(isDeleteProposedAction(clearAction)).toBe(true);
    const clearExec = executeProposedAction(clearAction, store.deps);
    expect(clearExec.ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(0);
    expect(revertProposedAction(clearExec.undoData!, store.deps).ok).toBe(true);
    expect(collectCalculatorWidgets(store.getScreens())[0].data.history).toHaveLength(2);
  });

  it('falls back to standalone calculator when no widget exists', () => {
    const store = createMockCalculatorStore([], {
      type: 'calculator',
      mode: 'calc',
      history: [{ id: 's1', expression: '2+2', result: '4', mode: 'calc', createdAt: 100 }],
    });
    const snap = makeSnapshot([], store.getStandalone());

    const focusAction = parseToolCallToProposedAction(
      { id: 'f1', type: 'function', function: { name: 'focus_calculator', arguments: JSON.stringify({ activeTool: 'mortgage', loanAmount: '150', loanYears: '30', loanRate: '3.2' }) } },
      snap
    )!;
    expect(focusAction.kind).toBe('focus_calculator');
    expect(executeProposedAction(focusAction, store.deps).ok).toBe(true);

    const addAction = parseToolCallToProposedAction(
      { id: 'f2', type: 'function', function: { name: 'add_calculator_history', arguments: JSON.stringify({ expression: '9*9' }) } },
      snap
    )!;
    expect(addAction.kind === 'add_calculator_history' && addAction.payload.targetKind).toBe('standalone');
    const exec = executeProposedAction(addAction, store.deps);
    expect(exec.ok).toBe(true);
    expect(store.getStandalone()?.history).toHaveLength(2);
    expect(revertProposedAction(exec.undoData!, store.deps).ok).toBe(true);
    expect(store.getStandalone()?.history).toHaveLength(1);
  });
});
