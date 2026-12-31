import React from 'react';
import { ArrowRight, Calculator, Check, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { AiProposedAction } from '../../../engine/aiTools';

interface AiCalculatorActionCardsProps {
  action: AiProposedAction;
  isDark: boolean;
  isPending: boolean;
  mutedText: string;
  onUpdate: (next: AiProposedAction) => void;
}

export function isCalculatorProposedActionKind(kind: AiProposedAction['kind']): boolean {
  switch (kind) {
    case 'add_calculator_history':
    case 'update_calculator_state':
    case 'delete_calculator_history':
    case 'batch_delete_calculator_history':
    case 'clear_calculator_history':
    case 'focus_calculator':
      return true;
    default:
      return false;
  }
}

const MODE_LABELS: Record<'calc' | 'unit' | 'currency', string> = {
  calc: '计算',
  unit: '单位换算',
  currency: '汇率换算',
};

const TOOL_LABELS: Record<string, string> = {
  currency: '汇率转换',
  weight: '重量转换',
  area: '面积转换',
  length: '长度转换',
  volume: '体积转换',
  temp: '温度转换',
  speed: '速度转换',
  time: '时间转换',
  storage: '存储转换',
  radix: '进制转换',
  rmb: '大写数字',
  tax: '个税估算',
  mortgage: '房贷计算',
  bmi: 'BMI 计算',
};

export const AiCalculatorActionCards: React.FC<AiCalculatorActionCardsProps> = ({
  action,
  isDark,
  isPending,
  mutedText,
  onUpdate,
}) => {
  if (action.kind === 'add_calculator_history') {
    const p = action.payload;
    return (
      <div
        className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[12px] ${
          isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
        }`}
      >
        <Calculator className="h-4 w-4 shrink-0 text-[#ff9f0a]" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium tabular-nums">{p.expression}</div>
          <div className={`mt-0.5 text-[11px] ${mutedText}`}>
            {MODE_LABELS[p.mode]} · {p.targetKind === 'widget' ? '桌面计算器' : '独立计算器'}
          </div>
        </div>
        <div className="shrink-0 text-right text-[14px] font-semibold tabular-nums">
          = {p.result}
        </div>
      </div>
    );
  }

  if (action.kind === 'update_calculator_state') {
    const { patch, swapCurrencies, targetKind } = action.payload;
    const rows: string[] = [];
    if (patch.mode) rows.push(`模式：${MODE_LABELS[patch.mode]}`);
    if (typeof patch.scientific === 'boolean') {
      rows.push(`科学计算：${patch.scientific ? '开启' : '关闭'}`);
    }
    if (patch.angleUnit) rows.push(`角度单位：${patch.angleUnit.toUpperCase()}`);
    if (swapCurrencies) {
      rows.push(`互换币种：${patch.baseCurrency ?? ''} / ${patch.targetCurrency ?? ''}`);
    } else {
      if (patch.baseCurrency) rows.push(`源币种：${patch.baseCurrency}`);
      if (patch.targetCurrency) rows.push(`目标币种：${patch.targetCurrency}`);
    }
    if (patch.unitCategory) rows.push(`单位分类：${TOOL_LABELS[patch.unitCategory] ?? patch.unitCategory}`);
    if (patch.activeTool) rows.push(`工具面板：${TOOL_LABELS[patch.activeTool] ?? patch.activeTool}`);

    return (
      <div
        className={`rounded-[10px] px-3 py-2.5 text-[12px] ${
          isDark ? 'bg-white/[0.05] text-white/90' : 'bg-black/[0.035] text-[#1c1c1e]'
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#ff9f0a]" />
          <span>{targetKind === 'widget' ? '更新桌面计算器设置' : '更新独立计算器设置'}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {rows.map((text) => (
            <span
              key={text}
              className={`rounded-full px-2 py-0.5 text-[11px] ${
                isDark ? 'bg-white/[0.09] text-white/85' : 'bg-white text-[#3a3a3c] shadow-xs'
              }`}
            >
              {text}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'delete_calculator_history') {
    const p = action.payload;
    return (
      <div
        className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[12px] ${
          isDark ? 'bg-[#ff453a]/12 text-[#ff6961]' : 'bg-[#ff3b30]/8 text-[#d70015]'
        }`}
      >
        <Trash2 className="h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium tabular-nums">
            {p.expression} = {p.result}
          </div>
          <div className="mt-0.5 text-[11px] opacity-80">{MODE_LABELS[p.mode]}</div>
        </div>
      </div>
    );
  }

  if (action.kind === 'batch_delete_calculator_history') {
    const p = action.payload;
    const selectedCount = p.items.filter((i) => i.selected).length;
    return (
      <div className="space-y-1.5 text-[12px]">
        <div className={`flex items-center justify-between text-[11px] ${mutedText}`}>
          <span>
            已选 {selectedCount} / {p.items.length} 条记录
          </span>
          {p.reason && <span className="truncate">{p.reason}</span>}
        </div>
        <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
          {p.items.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!isPending}
              onClick={() => {
                if (!isPending) return;
                onUpdate({
                  ...action,
                  payload: {
                    ...p,
                    items: p.items.map((it) =>
                      it.id === item.id ? { ...it, selected: !it.selected } : it
                    ),
                  },
                });
              }}
              className={`flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left transition ${
                isDark
                  ? item.selected
                    ? 'bg-[#ff453a]/14 text-white/92'
                    : 'bg-white/[0.04] text-white/55'
                  : item.selected
                  ? 'bg-[#ff3b30]/8 text-[#1c1c1e]'
                  : 'bg-black/[0.03] text-[#8e8e93]'
              } ${isPending ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  item.selected
                    ? 'border-[#ff3b30] bg-[#ff3b30] text-white'
                    : isDark
                    ? 'border-white/25'
                    : 'border-black/20'
                }`}
              >
                {item.selected && <Check className="h-2.5 w-2.5" />}
              </span>
              <span className="min-w-0 flex-1 truncate tabular-nums">
                {item.expression} = {item.result}
              </span>
              <span className={`shrink-0 text-[10.5px] ${mutedText}`}>
                {MODE_LABELS[item.mode]}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (action.kind === 'clear_calculator_history') {
    const p = action.payload;
    return (
      <div
        className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[12px] ${
          isDark ? 'bg-[#ff453a]/12 text-[#ff6961]' : 'bg-[#ff3b30]/8 text-[#d70015]'
        }`}
      >
        <Trash2 className="h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            将清空全部 {p.count} 条计算历史记录
          </div>
          <div className="mt-0.5 text-[11px] opacity-80">
            确认后可随时点击撤销恢复
          </div>
        </div>
      </div>
    );
  }

  if (action.kind === 'focus_calculator') {
    const p = action.payload;
    const tags: string[] = [];
    if (p.activeTool) tags.push(TOOL_LABELS[p.activeTool] ?? p.activeTool);
    else if (p.activeTool === null) tags.push(p.scientific ? '科学计算' : '标准计算');
    else if (p.mode) tags.push(MODE_LABELS[p.mode]);
    if (typeof p.scientific === 'boolean' && p.activeTool !== null) {
      tags.push(p.scientific ? '科学模式' : '标准模式');
    }
    if (p.angleUnit) tags.push(p.angleUnit.toUpperCase());
    if (p.historyOpen) tags.push('展开历史面板');
    if (p.expression) tags.push(`算式：${p.expression}`);
    if (p.loanAmount) tags.push(`房贷：${p.loanAmount}`);
    if (p.taxSalary) tags.push(`收入：${p.taxSalary}`);
    if (p.radixInput) tags.push(`进制：${p.radixInput}`);
    if (p.rmbInput) tags.push(`大写：${p.rmbInput}`);
    if (p.bmiHeight || p.bmiWeight) tags.push(`BMI：${p.bmiHeight ?? '-'}cm/${p.bmiWeight ?? '-'}kg`);

    return (
      <div
        className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[12px] ${
          isDark ? 'bg-white/[0.05] text-white/92' : 'bg-[#007aff]/[0.06] text-[#1c1c1e]'
        }`}
      >
        <Calculator className="h-4 w-4 shrink-0 text-[#ff9f0a]" />
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            {p.summaryLabel || '打开并定位计算器窗口'}
          </div>
          {tags.length > 0 && (
            <div className={`mt-1 flex flex-wrap gap-1 text-[10.5px] ${mutedText}`}>
              {tags.map((tag) => (
                <span
                  key={tag}
                  className={`rounded-full px-1.5 py-0.5 ${
                    isDark ? 'bg-white/[0.08]' : 'bg-white/80'
                  }`}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <ArrowRight className={`h-3.5 w-3.5 shrink-0 ${mutedText}`} />
      </div>
    );
  }

  return null;
};
