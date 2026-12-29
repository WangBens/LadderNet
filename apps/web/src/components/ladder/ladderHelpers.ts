import {
  getTimerSpec,
  type ContactCellNode,
  type OutputNode,
  type PlcMemory,
} from '@laddernet/core-plc';
import type { GridCursor } from '../../store/gridEditOps.js';

export type StampTool = 'NONE' | 'NO' | 'NC' | 'PU' | 'PD' | 'OUT' | 'APP';

export interface DragState {
  kind: 'BRANCH' | 'WIRE' | 'ERASE';
  rungIdx: number;
  startRow: number;
  startCol: number;
  curRow: number;
  curCol: number;
}

export interface CommandBarPos {
  top: number;
  left: number;
  placeAbove: boolean;
  maxDropdownHeight: number;
}

export interface CommandBarState {
  target: GridCursor;
  value: string;
  activeIdx: number;
  userSelectedSuggestion: boolean;
  appOnlyWhenEmpty: boolean;
  initialSelectRange: [number, number] | null;
  error: string | null;
  suggestion: string | null;
  badToken: string | null;
  pos: CommandBarPos;
}

export const STL_ZONE_PALETTE: ReadonlyArray<string> = [
  '#f59e0b', // 琥珀橘 (S0)
  '#10b981', // 翠綠 (S20)
  '#38bdf8', // 天藍 (S21)
  '#a855f7', // 紫羅蘭 (S22)
  '#f43f5e', // 玫紅
  '#14b8a6', // 青綠
  '#eab308', // 金黃
  '#fb7185', // 珊瑚粉
];

export interface RungZoneMeta {
  zoneKind: 'MAIN' | 'STL_START' | 'STL_BODY' | 'RET';
  stlState: string | null;
  stlColor: string | null;
  isTrailingBlank: boolean;
}

export function contactGraphic(node: ContactCellNode): { top: string; sym: string } {
  switch (node.type) {
    case 'CONTACT_NO':
      return { top: node.operand, sym: '┤ ├' };
    case 'CONTACT_NC':
      return { top: node.operand, sym: '┤/├' };
    case 'CONTACT_PULSE_UP':
      return { top: node.operand, sym: '┤↑├' };
    case 'CONTACT_PULSE_DOWN':
      return { top: node.operand, sym: '┤↓├' };
    case 'INV':
      return { top: 'INV', sym: '╱' };
    case 'CONTACT_CMP':
      return {
        top: `${node.is32Bit ? 'D' : ''}${node.op}`,
        sym: `${node.s1},${node.s2}`,
      };
  }
}

export function getOutputLiveReadout(
  output: OutputNode,
  mem: PlcMemory | null,
): string | null {
  if (mem === null) return null;
  if (output.type === 'COIL_TMR') {
    const idx = Number.parseInt(output.operand.slice(1), 10);
    const t = mem.T[idx];
    const spec = getTimerSpec(idx);
    const curTicks = Math.floor((t?.accMs ?? 0) / spec.unitMs);
    let presetTicks = output.preset;
    if (output.presetOperand?.startsWith('D')) {
      const dIdx = Number.parseInt(output.presetOperand.slice(1), 10);
      if (Number.isFinite(dIdx)) {
        presetTicks = mem.D[dIdx] ?? output.preset;
      }
    }
    return `${curTicks}/${presetTicks}`;
  }
  if (output.type === 'COIL_CNT') {
    const idx = Number.parseInt(output.operand.slice(1), 10);
    const c = mem.C[idx];
    return `${c?.acc ?? 0}/${output.preset}`;
  }
  return null;
}

export function findTokenRangeInValue(
  value: string,
  token: string,
): [number, number] | null {
  const upperVal = value.toUpperCase();
  const upperTok = token.toUpperCase();
  const idx = upperVal.indexOf(upperTok);
  if (idx < 0) return null;
  return [idx, idx + token.length];
}
