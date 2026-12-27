import { getTimerSpec, parseDeviceAddress } from './devices.js';
import type { LadderProgram, OutputNode } from './types.js';

export interface WatchDeviceSpec {
  family: 'T' | 'C';
  index: number;
  address: string;
  /** 選填語意標籤（如題目導覽設定檔提供的「M1→M2」） */
  label?: string;
  /** 設定值 K（計時器為刻度數，計數器為次數） */
  preset: number;
  /** 僅計時器使用：每刻度毫秒數（100ms / 10ms / 1ms） */
  unitMs?: 1 | 10 | 100;
  /** 僅計時器使用：是否為積算型計時器（T246–T255） */
  retentive?: boolean;
}

function recordOutput(
  out: OutputNode,
  timers: Map<number, WatchDeviceSpec>,
  counters: Map<number, WatchDeviceSpec>,
): void {
  if (out.type === 'COIL_TMR') {
    const parsed = parseDeviceAddress(out.operand);
    if (parsed?.family === 'T' && !timers.has(parsed.value)) {
      const spec = getTimerSpec(parsed.value);
      timers.set(parsed.value, {
        family: 'T',
        index: parsed.value,
        address: parsed.normalized,
        preset: out.preset,
        unitMs: spec.unitMs,
        retentive: spec.retentive,
      });
    }
  } else if (out.type === 'COIL_CNT') {
    const parsed = parseDeviceAddress(out.operand);
    if (parsed?.family === 'C' && !counters.has(parsed.value)) {
      counters.set(parsed.value, {
        family: 'C',
        index: parsed.value,
        address: parsed.normalized,
        preset: out.preset,
      });
    }
  }
}

/**
 * Phase 3.5：從使用者編譯後之階梯圖 AST 動態掃描所有使用到的 T 計時器與 C 計數器，
 * 供關卡 3 底部動態軟元件監視列即時呈現秒數／計數進度（純函式、零 DOM、不綁定特定題目）。
 */
export function extractProgramWatchDevices(
  program: LadderProgram,
): WatchDeviceSpec[] {
  const timers = new Map<number, WatchDeviceSpec>();
  const counters = new Map<number, WatchDeviceSpec>();

  for (const rung of program.rungs) {
    for (const br of rung.outputs) {
      recordOutput(br.output, timers, counters);
    }
  }

  const sortedTimers = Array.from(timers.values()).sort((a, b) => a.index - b.index);
  const sortedCounters = Array.from(counters.values()).sort((a, b) => a.index - b.index);
  return [...sortedTimers, ...sortedCounters];
}
