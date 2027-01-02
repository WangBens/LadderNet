import type { FailureReportItem, GradeReport } from '@laddernet/core-grader';
import type {
  Q1PlantSnapshot,
  Q2PlantSnapshot,
  Q3PlantSnapshot,
  Q4PlantSnapshot,
  Q5PlantSnapshot,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import {
  compileLadderToDsl,
  formatDslToText,
  getGridSymbolTokens,
  type HmiScreenConfig,
  type LadderProgram,
  type PlcInstruction,
  type PlcMemory,
} from '@laddernet/core-plc';
import {
  createWiringSolver,
  extractIoMapping,
  type IoMappingReport,
  type Netlist,
  type WiringSolveResult,
} from '@laddernet/core-wiring';
import { computeSliceHash } from './hash.js';
import { sliceForFailure } from './slicer.js';
import type { DebugSlice } from './types.js';

export type TutorQuestionKey = 'q1' | 'q2' | 'q3' | 'q4' | 'q5' | 'q6';
export type TutorStageKey = 'guide' | 'wiring' | 'hmi' | 'ladder' | 'simulate';

export type AnyTutorPlantSnapshot =
  | Q1PlantSnapshot
  | Q2PlantSnapshot
  | Q3PlantSnapshot
  | Q4PlantSnapshot
  | Q5PlantSnapshot
  | Q6PlantSnapshot;

export interface TutorContextInput {
  /** 題號（支援 'q1'–'q6' 或官方代碼 '01300-10802101'–'01300-10802106'） */
  questionId: string;
  stage: TutorStageKey;
  netlist: Netlist;
  wiringResult?: WiringSolveResult | null;
  program?: LadderProgram | null;
  hmiConfig?: HmiScreenConfig | null;
  plcMemory?: PlcMemory | null;
  plantSnapshot?: AnyTutorPlantSnapshot | null;
  gradeReport?: GradeReport | null;
  focusedFailure?: FailureReportItem | null;
  q6PlcInputType?: 'PNP' | 'NPN';
  /** 關卡 2／3 階梯圖目前游標所在階梯（超長程式優先保留鄰近區段） */
  activeRungIndex?: number;
  /** Token 預算上限（預設 2200） */
  maxTokens?: number;
}

export interface TutorSnapshotFingerprints {
  wiringLines: string[];
  plcRungLines: Array<{ rungIndex: number; text: string }>;
  hmiLines: string[];
  gradeLine: string;
  snapshotHash: string;
}

export interface TutorContextSnapshot {
  questionKey: TutorQuestionKey;
  stage: TutorStageKey;
  text: string;
  sections: {
    meta: string;
    wiring: string;
    plc: string;
    live: string;
    grade: string;
  };
  estimatedTokens: number;
  truncated: boolean;
  slice: DebugSlice | null;
  fingerprints: TutorSnapshotFingerprints;
}

interface QuestionMetaSpec {
  key: TutorQuestionKey;
  officialCode: string;
  title: string;
  plcModel: 'FX3U-32MR' | 'FX3U-32MT';
  hasHmi: boolean;
  hasExternalPsu: boolean;
  hasSafetyRelay: boolean;
  redLines: string;
}

const QUESTION_META: Readonly<Record<TutorQuestionKey, QuestionMetaSpec>> = {
  q1: {
    key: 'q1',
    officialCode: '01300-10802101',
    title: '第一題：自動啟閉控制（三段輸送帶＋安全電驛）',
    plcModel: 'FX3U-32MR',
    hasHmi: false,
    hasExternalPsu: true,
    hasSafetyRelay: true,
    redLines:
      '§4.1 PL1–PL3 須經對應 MC 常開輔點（禁 PLC 直驅）；§4.2 TH1–TH3 採 1b NC；§4.4 PB6 急停須經 SR 安全電驛不可直入 PLC；急停不可清積算計時器 T250–T254。',
  },
  q2: {
    key: 'q2',
    officialCode: '01300-10802102',
    title: '第二題：兩部抽水機控制（含 7 吋 HMI 設計）',
    plcModel: 'FX3U-32MR',
    hasHmi: true,
    hasExternalPsu: true,
    hasSafetyRelay: false,
    redLines:
      '§7.1 EMS 急停切斷；§7.2 TH 未復歸重送電須 1Hz 閃紅燈；§7.3 TH1/TH2/EMS 採 1b NC；§7.4 輸出確認（CB1/CB2 或異常吸合）與未運轉 TH 鎖定須 NFB 重啟復歸；HMI 按鈕禁綁實體 X。',
  },
  q3: {
    key: 'q3',
    officialCode: '01300-10802103',
    title: '第三題：多段定位控制（滾珠螺桿伺服滑台）',
    plcModel: 'FX3U-32MT',
    hasHmi: false,
    hasExternalPsu: true,
    hasSafetyRelay: false,
    redLines:
      '§9.1 伺服 CN1-7(OPC) 接 24V、CN1-24(SG) 接 0V；§9.2 LSL/LSR 採 Light-ON NC（L 接 V+）、DOG 採 Dark-ON NO（L 懸空）；§9.3 EMS 1b NC 且解除須延遲 5s 復歸；§9.4 手搖輪 C253 佔用 X3/X4 並保留 X5 空置。',
  },
  q4: {
    key: 'q4',
    officialCode: '01300-10802104',
    title: '第四題：粉料秤重控制（RS-485＋4 位 BCD 指撥）',
    plcModel: 'FX3U-32MR',
    hasHmi: false,
    hasExternalPsu: true,
    hasSafetyRelay: false,
    redLines:
      '§2.1 CH2 RS-485 連 FBs-1HLC5 與混壓 COM 隔離；§2.2 PB4(EMS)/TH 採 1b NC 斷線保護；§2.3 出料中斷電 ≤5s 自動續排、>5s 鎖定待手動清料；§2.4 LS-G 未關妥禁止下料；四段補償 0%/6%/12%/20%。',
  },
  q5: {
    key: 'q5',
    officialCode: '01300-10802105',
    title: '第五題：自動門開閉控制',
    plcModel: 'FX3U-32MR',
    hasHmi: false,
    hasExternalPsu: false,
    hasSafetyRelay: false,
    redLines:
      '§6.1 PL1/PL2 經 MC 輔點（禁 PLC 直驅）；§6.2 MC1↔MC2 外部常閉互鎖；§6.3 TH 採 1b NC；§6.4 停轉 TH 未復歸重啟鎖定且 BZ 1Hz；§6.5 CB1/CB2 與強制吸合輸出確認鎖定；全開 10s 預告、關門按 PB1 停 2s 反轉、PH 活體防夾。',
  },
  q6: {
    key: 'q6',
    officialCode: '01300-10802106',
    title: '第六題：污水池排放控制（SMC 緩啟動＋INV 變頻器）',
    plcModel: 'FX3U-32MR',
    hasHmi: false,
    hasExternalPsu: false,
    hasSafetyRelay: false,
    redLines:
      '§六.1 以 PL3 代測進水電磁閥 SV；§六.2 SMC_OL/INV_OL 採 1b NC；§六.3 PB6(EMS) 採 1b NC；§七 3 線近接開關 PNP(S/S→0V)/NPN(S/S→+24V) 極性匹配；變頻器乾接點 COM4 與 AC 隔離；COS=0 以 M8034 禁全部輸出。',
  },
};

const DEFAULT_MAX_TOKENS = 2200;
const IGNORED_LIVE_M = new Set([8000, 8011, 8012, 8013, 8014]);
const SPECIAL_LIVE_M = [8002, 8029, 8034, 8340, 8350, 8411] as const;
const SPECIAL_LIVE_D = [8340, 8341, 8350, 8351, 8400, 8401, 8420, 8421] as const;

export function normalizeTutorQuestionKey(questionId: string): TutorQuestionKey {
  const lower = questionId.trim().toLowerCase();
  if (lower === 'q6' || lower.endsWith('2106')) return 'q6';
  if (lower === 'q5' || lower.endsWith('2105')) return 'q5';
  if (lower === 'q4' || lower.endsWith('2104')) return 'q4';
  if (lower === 'q3' || lower.endsWith('2103')) return 'q3';
  if (lower === 'q2' || lower.endsWith('2102')) return 'q2';
  return 'q1';
}

/**
 * 純 TS 確定性中英混合 Token 估算器（繁體中文約 1.1 token/字、ASCII 約 0.28 token/字），
 * 零外部 tokenizer 依賴，確保前端與 M2 離線管線預算判定 100% 一致。
 */
export function estimateTutorTokens(text: string): number {
  let score = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x3000) {
      score += 1.1;
    } else if (code === 10 || code === 13) {
      score += 0.35;
    } else {
      score += 0.28;
    }
  }
  return Math.ceil(score);
}

function formatStageLabel(stage: TutorStageKey, hasHmi: boolean): string {
  switch (stage) {
    case 'guide':
      return '關卡 0：動作導覽';
    case 'wiring':
      return '關卡 1：外部接線';
    case 'hmi':
      return hasHmi ? '關卡 2：繪製 7 吋 HMI' : '關卡 1：外部接線';
    case 'ladder':
      return hasHmi ? '關卡 3：撰寫階梯圖' : '關卡 2：撰寫階梯圖';
    case 'simulate':
      return hasHmi ? '關卡 4：機台模擬與批改' : '關卡 3：機台模擬與批改';
  }
}

function buildMetaSection(meta: QuestionMetaSpec, stage: TutorStageKey): string {
  return [
    '[META]',
    `Q=${meta.key} (${meta.officialCode}) | ${meta.title}`,
    `PLC=${meta.plcModel} | STAGE=${formatStageLabel(stage, meta.hasHmi)}`,
    `REDLINES=${meta.redLines}`,
  ].join('\n');
}

function buildHmiSummaryLines(hmiConfig: HmiScreenConfig | null | undefined): string[] {
  if (!hmiConfig || hmiConfig.elements.length === 0) return [];
  const lines: string[] = [];
  for (const el of hmiConfig.elements) {
    if (el.kind === 'TEXT' || el.kind === 'PAGE_SWITCH') continue;
    if (el.kind === 'BIT_LAMP') {
      lines.push(`${el.targetId}(LAMP)=${el.device}[${el.offColor}/${el.onColor}]`);
    } else if (el.kind === 'BIT_SWITCH') {
      lines.push(`${el.targetId}(SW/${el.mode})=${el.device}`);
    } else if (el.kind === 'SELECTOR_3POS') {
      const bindDesc =
        el.binding.mode === 'PULSE_COUNTER'
          ? `PULSE:${el.binding.pulseDevice}`
          : `BITS:${Object.entries(el.binding.devices)
              .map(([k, v]) => `${k}:${v}`)
              .join(',')}`;
      lines.push(`${el.targetId}(COS3)=${bindDesc}`);
    } else if (el.kind === 'NUMERIC_DISPLAY' || el.kind === 'NUMERIC_INPUT') {
      const blink = el.blinkBit ? `,blink=${el.blinkBit}` : '';
      lines.push(`${el.targetId}(${el.kind === 'NUMERIC_INPUT' ? 'NUM_IN' : 'NUM'})=${el.register}${blink}`);
    }
  }
  return lines.sort();
}

function buildWiringSection(
  meta: QuestionMetaSpec,
  netlist: Netlist,
  ioMapping: IoMappingReport,
  solveRes: WiringSolveResult,
  hmiLines: string[],
  q6PlcInputType?: 'PNP' | 'NPN',
): { text: string; canonicalLines: string[] } {
  const pwrParts: string[] = [`PLC_AC=${ioMapping.plcAcPowered ? 'OK' : 'OFF'}`];
  if (meta.hasExternalPsu) {
    pwrParts.push(`PSU=${ioMapping.psuAcPowered ? 'OK' : 'OFF'}`);
  }
  if (meta.hasSafetyRelay) {
    pwrParts.push(
      `SR=${ioMapping.srDcPowered ? 'OK' : ioMapping.srPolarityReversed ? 'REV' : 'OFF'}`,
    );
  }
  if (meta.hasHmi || meta.key === 'q3' || meta.key === 'q4') {
    pwrParts.push(
      `HMI=${ioMapping.hmiDcPowered ? 'OK' : ioMapping.hmiPolarityReversed ? 'REV' : 'OFF'}`,
    );
  }

  const ssParts: string[] = [`SS=${ioMapping.polarityLabel}`];
  if (meta.key === 'q6') {
    ssParts.push(`INPUT_TYPE=${q6PlcInputType ?? 'PNP'}`);
  }

  const wiredInputs = ioMapping.inputs
    .filter((i) => i.wired)
    .map((i) => `${i.address}=${i.chainLabel}`);

  const wiredOutputs = ioMapping.outputs
    .filter((o) => o.wired)
    .map((o) => {
      const comC =
        o.comContacts.length > 0
          ? `+${o.comContacts.map((c) => `${c.componentId}(${c.contactType})`).join('&')}`
          : '';
      return `${o.address}[${o.comGroup}${comC}/${o.powerDomain}]=${o.chainLabel}`;
    });

  const diagCodes = Array.from(new Set(solveRes.diagnostics.map((d) => d.code))).sort();

  const lines: string[] = [
    '[WIRING]',
    `PWR: ${pwrParts.join(' ')} | ${ssParts.join(' | ')}`,
    `IN: ${wiredInputs.length > 0 ? wiredInputs.join('; ') : 'NONE'}`,
    `OUT: ${wiredOutputs.length > 0 ? wiredOutputs.join('; ') : 'NONE'}`,
  ];

  if (solveRes.servoChannel !== undefined && meta.key === 'q3') {
    const sc = solveRes.servoChannel;
    const sensorsStr = Object.entries(sc.sensorModes)
      .map(([k, mode]) => `${k}=${mode}`)
      .join(',');
    lines.push(
      `SERVO: OPC=${sc.opcPowered ? 'OK' : 'OFF'} SG=${sc.sgGrounded ? 'OK' : 'OFF'} AXIS=${sc.pulseAxis ?? '-'} PULSE=${sc.pulseWired ? 'OK' : 'OFF'} DIR=${sc.dirWired ? 'OK' : 'OFF'} RDY=${sc.rdyInputAddress ?? '-'} MPG=${sc.mpgPowered ? 'OK' : 'OFF'}${sc.mpgX5Occupied ? '(X5_CONFLICT!)' : ''}${sensorsStr ? ` SENSORS=[${sensorsStr}]` : ''}`,
    );
  }
  if (solveRes.commChannel !== undefined && meta.key === 'q4') {
    const cc = solveRes.commChannel;
    lines.push(
      `COMM: LC_PWR=${cc.modulePowered ? 'OK' : 'OFF'} RS485=${cc.rs485Connected ? (cc.polarityReversed ? 'REV' : 'OK') : 'OFF'} DSW=${cc.dswWired ? `${cc.dswDataStartX ?? '?'}/${cc.dswStrobeStartY ?? '?'}` : 'OFF'}`,
    );
  }
  if (solveRes.proxChannel !== undefined && meta.key === 'q6') {
    const pc = solveRes.proxChannel;
    const pxsSummary = Object.values(pc.sensors)
      .sort((a, b) => a.componentId.localeCompare(b.componentId))
      .map((s) =>
        `${s.componentId}:${s.outInputAddress ?? 'OFF'}(${s.polarity}/${s.powerState}/${s.polarityMatchesSs ? 'MATCH' : 'MISMATCH'})`,
      )
      .join(', ');
    lines.push(
      `PROX: ${pxsSummary || 'NONE'} | INV_COM=${pc.invComConnected ? 'OK' : 'OFF'} FWD=${pc.invFwdWired ? 'OK' : 'OFF'} SPS=${pc.invSpsWired ? 'OK' : 'OFF'}`,
    );
  }
  if (hmiLines.length > 0) {
    lines.push(`HMI: ${hmiLines.join('; ')}`);
  }
  lines.push(`DIAG: ${diagCodes.length > 0 ? diagCodes.join(', ') : 'NONE'}`);

  // 供 [STATE-DIFF] 使用之正規化接線指紋（嚴格不含座標與邊 ID）
  const canonicalLines: string[] = [
    `PWR:${pwrParts.join(' ')}|${ssParts.join('|')}`,
    ...wiredInputs.map((x) => `IN:${x}`),
    ...wiredOutputs.map((y) => `OUT:${y}`),
    ...diagCodes.map((d) => `DIAG:${d}`),
  ];

  // 防護：避免網表無任何接線時誤判零差異
  if (netlist.edges.length === 0 && canonicalLines.length === 1) {
    canonicalLines.push('EDGES:0');
  }

  return { text: lines.join('\n'), canonicalLines };
}

function buildCompactRungLines(program: LadderProgram): Array<{
  rungIndex: number;
  stlContext?: string;
  isInit: boolean;
  text: string;
}> {
  const byRung = new Map<number, PlcInstruction[]>();
  try {
    const dsl = compileLadderToDsl(program);
    for (const inst of dsl) {
      if (inst.op === 'END') continue;
      const list = byRung.get(inst.rungIndex) ?? [];
      list.push(inst);
      byRung.set(inst.rungIndex, list);
    }
  } catch {
    // 編譯未完成或含語法錯時，降級為 AST 精簡指令表示
  }

  const result: Array<{
    rungIndex: number;
    stlContext?: string;
    isInit: boolean;
    text: string;
  }> = [];
  let currentStl: string | undefined;

  for (const rung of program.rungs) {
    if (rung.isRet === true) {
      currentStl = undefined;
      result.push({
        rungIndex: rung.rungIndex,
        isInit: false,
        text: `R${rung.rungIndex}: RET`,
      });
      continue;
    }

    if (rung.stlState !== undefined) {
      currentStl = rung.stlState.trim().toUpperCase();
    }

    const insts = byRung.get(rung.rungIndex);
    let compactBody: string;
    if (insts !== undefined && insts.length > 0) {
      compactBody = formatDslToText(insts)
        .split('\n')
        .map((line) => line.replace(/^\s*\d+\s+/, '').trim())
        .filter((line) => line.length > 0)
        .join(' | ');
    } else if (rung.outputs.length > 0) {
      const outs = rung.outputs
        .map((b) => getGridSymbolTokens({ kind: 'OUTPUT', node: b.output }).tokens.join(' '))
        .join(' | ');
      compactBody = rung.stlState ? `STL ${rung.stlState} | ${outs}` : outs;
    } else if (rung.stlState !== undefined) {
      compactBody = `STL ${rung.stlState}`;
    } else {
      compactBody = '(空階梯)';
    }

    const stlTag =
      currentStl !== undefined && rung.stlState === undefined ? ` [${currentStl}]` : '';
    const isInit = currentStl === undefined && /\bM8002\b/.test(compactBody);
    const entry: { rungIndex: number; stlContext?: string; isInit: boolean; text: string } = {
      rungIndex: rung.rungIndex,
      isInit,
      text: `R${rung.rungIndex}${stlTag}: ${compactBody}`,
    };
    if (currentStl !== undefined) {
      entry.stlContext = currentStl;
    }
    result.push(entry);
  }

  return result;
}

function formatSliceCompactDsl(slice: DebugSlice): string[] {
  const lines: string[] = [
    `MODE=SLICE (${slice.rungs.length}/${slice.totalRungCount} 階, hash=${slice.sliceHash})`,
  ];
  for (const r of slice.rungs) {
    const compact = r.dslText
      .split('\n')
      .map((line) => line.replace(/^\s*(?:\d+|----+)\s*/, '').trim())
      .filter((line) => line.length > 0)
      .join(' | ');
    const stlTag = r.stlContext && !r.isStlHeader ? ` [${r.stlContext}]` : '';
    lines.push(`R${r.rungIndex}${stlTag}: ${compact}`);
  }
  if (slice.staticHints.length > 0) {
    lines.push('STATIC_HINTS:');
    for (const h of slice.staticHints.slice(0, 5)) {
      lines.push(`- [${h.severity}] ${h.title}: ${h.detail}`);
    }
  }
  return lines;
}

function selectBudgetedRungLines(
  allRungs: ReadonlyArray<{
    rungIndex: number;
    stlContext?: string;
    isInit: boolean;
    text: string;
  }>,
  tokenBudget: number,
  activeRungIndex: number | undefined,
  activeStlStates: ReadonlySet<string>,
): { lines: string[]; truncated: boolean } {
  if (allRungs.length === 0) {
    return { lines: ['(尚未撰寫階梯圖)'], truncated: false };
  }

  const fullText = allRungs.map((r) => r.text).join('\n');
  if (estimateTutorTokens(fullText) <= tokenBudget) {
    return { lines: allRungs.map((r) => r.text), truncated: false };
  }

  // 依優先級挑階梯：M8002 初始化、活躍 STL 狀態、游標鄰近階梯、尾端 RET
  const focusIdx =
    activeRungIndex !== undefined && activeRungIndex >= 0
      ? Math.min(activeRungIndex, allRungs.length - 1)
      : 0;

  const scored = allRungs.map((r, pos) => {
    let priority = 0;
    if (r.isInit) priority += 1000;
    if (r.stlContext !== undefined && activeStlStates.has(r.stlContext)) priority += 800;
    if (r.text.endsWith(': RET')) priority += 600;
    const dist = Math.abs(r.rungIndex - focusIdx);
    priority += Math.max(0, 500 - dist * 18);
    return { pos, rung: r, priority };
  });

  scored.sort((a, b) => b.priority - a.priority || a.pos - b.pos);

  const selectedPos = new Set<number>();
  let usedTokens = 30;
  for (const item of scored) {
    const cost = estimateTutorTokens(item.rung.text) + 1;
    if (selectedPos.size > 0 && usedTokens + cost > tokenBudget) continue;
    selectedPos.add(item.pos);
    usedTokens += cost;
  }

  const orderedPos = Array.from(selectedPos).sort((a, b) => a - b);
  const out: string[] = [`MODE=FULL_TRUNCATED (保留 ${orderedPos.length}/${allRungs.length} 階)`];
  let prevPos = -1;
  for (const pos of orderedPos) {
    if (pos > prevPos + 1) {
      const startR = allRungs[prevPos + 1]!.rungIndex;
      const endR = allRungs[pos - 1]!.rungIndex;
      const skipped = pos - prevPos - 1;
      out.push(`; ... (省略 R${startR}..R${endR} 共 ${skipped} 階)`);
    }
    out.push(allRungs[pos]!.text);
    prevPos = pos;
  }
  if (prevPos < allRungs.length - 1) {
    const startR = allRungs[prevPos + 1]!.rungIndex;
    const endR = allRungs[allRungs.length - 1]!.rungIndex;
    const skipped = allRungs.length - 1 - prevPos;
    out.push(`; ... (省略 R${startR}..R${endR} 共 ${skipped} 階)`);
  }

  return { lines: out, truncated: true };
}

function isQ1Snap(snap: AnyTutorPlantSnapshot): snap is Q1PlantSnapshot {
  return 'safetyRelay' in snap;
}
function isQ2Snap(snap: AnyTutorPlantSnapshot): snap is Q2PlantSnapshot {
  return 'pumps' in snap;
}
function isQ3Snap(snap: AnyTutorPlantSnapshot): snap is Q3PlantSnapshot {
  return 'slide' in snap;
}
function isQ4Snap(snap: AnyTutorPlantSnapshot): snap is Q4PlantSnapshot {
  return 'weightKg' in snap;
}
function isQ5Snap(snap: AnyTutorPlantSnapshot): snap is Q5PlantSnapshot {
  return 'door' in snap;
}
function isQ6Snap(snap: AnyTutorPlantSnapshot): snap is Q6PlantSnapshot {
  return 'smcProgress' in snap;
}

function formatPlantLiveLine(snap: AnyTutorPlantSnapshot): string {
  if (isQ1Snap(snap)) {
    const activeMotors = (['M1', 'M2', 'M3'] as const).filter((k) => snap.motors[k].running);
    const activeLoads = Object.entries(snap.loads)
      .filter(([, on]) => on)
      .map(([k]) => k);
    return `PLANT: NFB=${snap.controls.nfbOn ? 'ON' : 'OFF'} SR=${snap.safetyRelay.safeReady ? 'SAFE' : 'TRIP'} COS=${snap.controls.cosPosition} MOTORS=${activeMotors.join(',') || 'STOP'} LOADS=${activeLoads.join(',') || 'NONE'} ITEMS=${snap.items.length}`;
  }
  if (isQ2Snap(snap)) {
    const pumpsOn = (['M1', 'M2'] as const).filter((k) => snap.pumps[k].running);
    const thFlags = [
      snap.controls.th1Tripped ? 'TH1!' : '',
      snap.controls.th2Tripped ? 'TH2!' : '',
    ]
      .filter(Boolean)
      .join(',');
    return `PLANT: NFB=${snap.controls.nfbOn ? 'ON' : 'OFF'} WATER=${snap.waterLevelPct.toFixed(0)}% LS1D=${snap.ls1dLow ? 'LOW' : 'OK'} LS1U=${snap.ls1uNotFull ? 'NOT_FULL' : 'FULL'} COS2=${snap.controls.cos2Position} PUMPS=${pumpsOn.join(',') || 'STOP'} TH=${thFlags || 'OK'} EMS=${snap.controls.emsLatched ? 'ON' : 'OFF'}`;
  }
  if (isQ3Snap(snap)) {
    const s = snap.slide;
    return `PLANT: POS=${s.positionMm.toFixed(1)}mm RPM=${s.rpm.toFixed(0)} DIR=${s.direction} DOG=${s.dogActive ? '1' : '0'} LSL=${s.lslActive ? '1' : '0'} LSR=${s.lsrActive ? '1' : '0'} SERVO_RDY=${s.servoReady ? '1' : '0'} OPC=${s.opcPowered ? '1' : '0'} COS1=${snap.controls.cos1Position} COS2=${snap.controls.cos2Position} EMS=${snap.controls.emsLatched ? 'ON' : 'OFF'}`;
  }
  if (isQ4Snap(snap)) {
    return `PLANT: WEIGHT=${snap.weightKg.toFixed(1)}kg GATE=${snap.gateClosed ? 'CLOSED' : 'OPEN'} M1=${snap.m1Running ? 'RUN' : 'STOP'} LT=${snap.controls.lt1Full ? '1' : '0'}${snap.controls.lt2Full ? '1' : '0'}${snap.controls.lt3Full ? '1' : '0'} DSW=${snap.controls.dswValue} COS4=${snap.controls.cos4Position} EMS=${snap.controls.pb4EmsLatched ? 'ON' : 'OFF'} TH=${snap.controls.thTripped ? 'TRIP' : 'OK'}`;
  }
  if (isQ5Snap(snap)) {
    return `PLANT: DOOR=${snap.door.doorPosition.toFixed(0)}%(${snap.door.direction}) LS1=${snap.ls1Active ? 'ON' : 'OFF'} LS2=${snap.ls2Active ? 'ON' : 'OFF'} PH=${snap.controls.personPresent ? 'DET' : 'CLR'} COS=${snap.controls.cosPosition} TH=${snap.controls.thTripped ? 'TRIP' : 'OK'} INTERLOCK_FAULT=${snap.door.interlockFault ? 'YES' : 'NO'}`;
  }
  if (isQ6Snap(snap)) {
    const activePxs = (['PXS1', 'PXS2', 'PXS3', 'PXS4', 'PXS5', 'PXS6'] as const).filter(
      (k) => snap.pxsActive[k],
    );
    const olFlags = [
      snap.controls.smcOverload ? 'SMC!' : '',
      snap.controls.invOverload ? 'INV!' : '',
    ]
      .filter(Boolean)
      .join(',');
    return `PLANT: WATER=${snap.waterLevelPct.toFixed(0)}%(S${snap.waterLevelCode}) M1=${snap.m1State}(smc=${Math.round(snap.smcProgress * 100)}%) M2=${snap.m2SpeedMode}(${snap.invActualFreqHz.toFixed(0)}Hz) SV(PL3)=${snap.loads.PL3 ? 'ON' : 'OFF'} COS=${snap.controls.cosPosition} PXS=${activePxs.join(',') || 'NONE'} OL=${olFlags || 'OK'}`;
  }
  return 'PLANT: N/A';
}

function buildLiveSection(
  plcMemory: PlcMemory | null | undefined,
  plantSnapshot: AnyTutorPlantSnapshot | null | undefined,
  maxRegItems = 18,
): { text: string; activeStlStates: Set<string> } {
  const activeStlStates = new Set<string>();
  const lines: string[] = ['[LIVE]'];

  if (plcMemory !== null && plcMemory !== undefined) {
    lines.push(
      `SIM: PWR=${plcMemory.powered === false ? 'OFF' : 'ON'} t=${(plcMemory.elapsedMs / 1000).toFixed(1)}s scan=${plcMemory.scanCount}`,
    );

    const onX = Object.entries(plcMemory.X)
      .filter(([, v]) => v)
      .map(([k]) => k)
      .sort();
    const onY = Object.entries(plcMemory.Y)
      .filter(([, v]) => v)
      .map(([k]) => k)
      .sort();

    const onMNums: number[] = [];
    for (const [k, v] of Object.entries(plcMemory.M)) {
      if (!v) continue;
      const num = Number(k);
      if (IGNORED_LIVE_M.has(num)) continue;
      if (num >= 8000 && !(SPECIAL_LIVE_M as readonly number[]).includes(num)) continue;
      onMNums.push(num);
    }
    onMNums.sort((a, b) => a - b);
    const onM = onMNums.slice(0, 24).map((n) => `M${n}`);

    const onSNums: number[] = [];
    for (const [k, v] of Object.entries(plcMemory.S)) {
      if (!v) continue;
      const num = Number(k);
      onSNums.push(num);
      activeStlStates.add(`S${num}`);
    }
    onSNums.sort((a, b) => a - b);
    const onS = onSNums.map((n) => `S${n}`);

    const bitParts: string[] = [];
    if (onX.length > 0) bitParts.push(`X=${onX.join(',')}`);
    if (onY.length > 0) bitParts.push(`Y=${onY.join(',')}`);
    if (onM.length > 0) {
      bitParts.push(
        `M=${onM.join(',')}${onMNums.length > 24 ? `(+${onMNums.length - 24})` : ''}`,
      );
    }
    if (onS.length > 0) bitParts.push(`S=${onS.join(',')}`);
    lines.push(`ON_BITS: ${bitParts.length > 0 ? bitParts.join(' | ') : 'ALL_OFF'}`);

    const nzT: string[] = [];
    for (const [k, st] of Object.entries(plcMemory.T)) {
      if (st.accMs > 0 || st.done) {
        const accTenth = Math.round(st.accMs / 100);
        const preTenth = Math.round(st.presetMs / 100);
        nzT.push(`T${k}=${accTenth}/${preTenth}${st.done ? '(DN)' : ''}`);
      }
    }

    const nzC: string[] = [];
    for (const [k, st] of Object.entries(plcMemory.C)) {
      if (st.acc !== 0 || st.done) {
        nzC.push(`C${k}=${st.acc}/${st.preset}${st.done ? '(DN)' : ''}`);
      }
    }

    const nzDEntries: Array<[number, number]> = [];
    for (const [k, val] of Object.entries(plcMemory.D)) {
      if (val === 0) continue;
      const num = Number(k);
      if (num >= 8000 && !(SPECIAL_LIVE_D as readonly number[]).includes(num)) continue;
      nzDEntries.push([num, val]);
    }
    nzDEntries.sort((a, b) => a[0] - b[0]);
    const nzD = nzDEntries.slice(0, maxRegItems).map(([n, v]) => `D${n}=${v}`);

    const wordParts: string[] = [];
    if (nzT.length > 0) wordParts.push(`T:[${nzT.slice(0, 10).join(', ')}]`);
    if (nzC.length > 0) wordParts.push(`C:[${nzC.slice(0, 8).join(', ')}]`);
    if (nzD.length > 0) {
      wordParts.push(
        `D:[${nzD.join(', ')}${nzDEntries.length > maxRegItems ? `, +${nzDEntries.length - maxRegItems}` : ''}]`,
      );
    }
    if (wordParts.length > 0) {
      lines.push(`NZ_WORDS: ${wordParts.join(' | ')}`);
    }
  }

  if (plantSnapshot !== null && plantSnapshot !== undefined) {
    lines.push(formatPlantLiveLine(plantSnapshot));
  }

  if (lines.length === 1) {
    lines.push('(尚未啟動機台模擬)');
  }

  return { text: lines.join('\n'), activeStlStates };
}

function buildGradeSection(
  focusedFailure: FailureReportItem | null | undefined,
  gradeReport: GradeReport | null | undefined,
): { text: string; gradeLine: string } {
  if (focusedFailure !== null && focusedFailure !== undefined) {
    const tSec = (focusedFailure.timeMs / 1000).toFixed(2);
    const lines = [
      '[GRADE]',
      `FOCUS: ${focusedFailure.caseName} | TIER=${focusedFailure.tier} | CODE=${focusedFailure.failCode} | COMP=${focusedFailure.failedComponent} | t=${tSec}s`,
      `EXPECTED=${focusedFailure.expected} | ACTUAL=${focusedFailure.actual}`,
      `MSG=${focusedFailure.errorMsg}`,
    ];
    const gradeLine = `FOCUS:${focusedFailure.failCode}:${focusedFailure.failedComponent}@${tSec}s`;
    return { text: lines.join('\n'), gradeLine };
  }

  if (gradeReport !== null && gradeReport !== undefined) {
    const failedCases = gradeReport.caseResults.filter((c) => !c.passed);
    const summary = `RESULT=${gradeReport.passed ? 'PASS' : 'FAIL'} | PRIMARY=${gradeReport.primaryPassed}/${gradeReport.primaryTotal}(fail:${gradeReport.primaryFailed}) | SECONDARY_FAIL=${gradeReport.secondaryFailed}/${gradeReport.secondaryMaxAllowed}`;
    const lines = ['[GRADE]', summary];
    if (failedCases.length > 0) {
      const topFails = failedCases.slice(0, 3).map((c) => {
        const first = c.failures[0];
        const detail = first
          ? `${first.failCode}(${first.failedComponent}@${(first.timeMs / 1000).toFixed(1)}s)`
          : '未通過';
        return `${c.caseId}:${detail}`;
      });
      lines.push(
        `FAILED_CASES(${failedCases.length}): ${topFails.join('; ')}${failedCases.length > 3 ? ` (+${failedCases.length - 3})` : ''}`,
      );
    }
    const gradeLine = `${summary}|FAILED=${failedCases.map((c) => c.caseId).join(',')}`;
    return { text: lines.join('\n'), gradeLine };
  }

  return {
    text: '[GRADE]\n(尚未執行黑箱自動批改)',
    gradeLine: 'NONE',
  };
}

/**
 * 建構零 DOM 的 5 層壓縮 AI 助教快照（[META] / [WIRING] / [PLC] / [LIVE] / [GRADE]），
 * 嚴格控管 Token 預算上限（預設 ≤ 2200 tokens），並產出結構化指紋供多輪 [STATE-DIFF] 使用。
 */
export function buildTutorContext(input: TutorContextInput): TutorContextSnapshot {
  const questionKey = normalizeTutorQuestionKey(input.questionId);
  const meta = QUESTION_META[questionKey];
  const maxTokens = Math.max(400, input.maxTokens ?? DEFAULT_MAX_TOKENS);

  const ioMapping = extractIoMapping(input.netlist);
  const solveRes =
    input.wiringResult ?? createWiringSolver(input.netlist).solve({}, {});
  const hmiLines = buildHmiSummaryLines(input.hmiConfig);

  const metaSection = buildMetaSection(meta, input.stage);
  const wiringBuilt = buildWiringSection(
    meta,
    input.netlist,
    ioMapping,
    solveRes,
    hmiLines,
    input.q6PlcInputType,
  );
  const gradeBuilt = buildGradeSection(input.focusedFailure, input.gradeReport);
  let liveBuilt = buildLiveSection(input.plcMemory, input.plantSnapshot, 18);

  const allCompactRungs =
    input.program !== null && input.program !== undefined
      ? buildCompactRungLines(input.program)
      : [];

  let slice: DebugSlice | null = null;
  let plcSection: string;
  let truncated = false;

  const fixedTokens =
    estimateTutorTokens(metaSection) +
    estimateTutorTokens(wiringBuilt.text) +
    estimateTutorTokens(liveBuilt.text) +
    estimateTutorTokens(gradeBuilt.text) +
    40;
  const plcBudget = Math.max(180, maxTokens - fixedTokens);

  if (
    input.focusedFailure !== null &&
    input.focusedFailure !== undefined &&
    input.program !== null &&
    input.program !== undefined
  ) {
    slice = sliceForFailure(input.netlist, input.program, input.focusedFailure, {
      questionId: meta.officialCode,
      maxStlHops: 2,
      hmiConfig: input.hmiConfig ?? null,
    });
    const sliceLines = formatSliceCompactDsl(slice);
    const rawSlicePlc = ['[PLC]', ...sliceLines].join('\n');
    if (estimateTutorTokens(rawSlicePlc) <= plcBudget) {
      plcSection = rawSlicePlc;
    } else {
      // 若切片過長，保留前段與靜態提示並安全截斷
      const kept: string[] = ['[PLC]', sliceLines[0] ?? 'MODE=SLICE'];
      let used = estimateTutorTokens(kept.join('\n'));
      for (let i = 1; i < sliceLines.length; i += 1) {
        const line = sliceLines[i]!;
        const cost = estimateTutorTokens(line) + 1;
        if (used + cost > plcBudget - 20) {
          kept.push('; ... (切片過長已依 Token 預算安全裁切)');
          truncated = true;
          break;
        }
        kept.push(line);
        used += cost;
      }
      plcSection = kept.join('\n');
    }
  } else if (input.stage === 'wiring') {
    plcSection = `[PLC]\n(關卡 1 外部接線階段省略階梯圖以節省空間；目前程式共 ${allCompactRungs.length} 階)`;
  } else {
    const picked = selectBudgetedRungLines(
      allCompactRungs,
      plcBudget,
      input.activeRungIndex,
      liveBuilt.activeStlStates,
    );
    truncated = picked.truncated;
    plcSection = ['[PLC]', ...picked.lines].join('\n');
  }

  let text = [
    metaSection,
    wiringBuilt.text,
    plcSection,
    liveBuilt.text,
    gradeBuilt.text,
  ].join('\n\n');

  let estimatedTokens = estimateTutorTokens(text);

  // 若仍超標，縮減 [LIVE] 暫存器數量後重組
  if (estimatedTokens > maxTokens) {
    liveBuilt = buildLiveSection(input.plcMemory, input.plantSnapshot, 6);
    text = [
      metaSection,
      wiringBuilt.text,
      plcSection,
      liveBuilt.text,
      gradeBuilt.text,
    ].join('\n\n');
    estimatedTokens = estimateTutorTokens(text);
    truncated = true;
  }

  // 最終硬上限安全裁切（優先縮短 [PLC]，確保 [META]/[WIRING]/[GRADE] 完整保留）
  if (estimatedTokens > maxTokens) {
    const excessTokens = estimatedTokens - maxTokens + 24;
    const plcLines = plcSection.split('\n');
    let shaved = 0;
    while (plcLines.length > 3 && shaved < excessTokens) {
      const removed = plcLines.pop() ?? '';
      shaved += estimateTutorTokens(removed) + 1;
    }
    plcLines.push('; ... (已依 Token 預算安全裁切)');
    plcSection = plcLines.join('\n');
    text = [
      metaSection,
      wiringBuilt.text,
      plcSection,
      liveBuilt.text,
      gradeBuilt.text,
    ].join('\n\n');
    estimatedTokens = estimateTutorTokens(text);
    truncated = true;
  }

  // 極端情境（如極小 maxTokens 測試）：字元級硬保底裁切
  if (estimatedTokens > maxTokens) {
    const ratio = (maxTokens - 8) / Math.max(1, estimatedTokens);
    const targetLen = Math.max(60, Math.floor(text.length * ratio));
    text = `${text.slice(0, targetLen)}\n...(裁切)`;
    estimatedTokens = estimateTutorTokens(text);
    truncated = true;
  }

  const plcRungFingerprints = allCompactRungs.map((r) => ({
    rungIndex: r.rungIndex,
    text: r.text,
  }));

  const fpPayload = JSON.stringify({
    q: questionKey,
    w: wiringBuilt.canonicalLines,
    p: plcRungFingerprints,
    h: hmiLines,
    g: gradeBuilt.gradeLine,
  });

  return {
    questionKey,
    stage: input.stage,
    text,
    sections: {
      meta: metaSection,
      wiring: wiringBuilt.text,
      plc: plcSection,
      live: liveBuilt.text,
      grade: gradeBuilt.text,
    },
    estimatedTokens,
    truncated,
    slice,
    fingerprints: {
      wiringLines: wiringBuilt.canonicalLines,
      plcRungLines: plcRungFingerprints,
      hmiLines,
      gradeLine: gradeBuilt.gradeLine,
      snapshotHash: computeSliceHash(fpPayload),
    },
  };
}

/**
 * 計算多輪對話間之結構化狀態差異：
 * - 若學生未修改接線／HMI／階梯圖且批改結果未變，回傳 null（避免重複傳送快照浪費 Token）；
 * - 若有異動，回傳精簡 3–8 行 [STATE-DIFF] 區塊。
 */
export function computeTutorStateDiff(
  prev: TutorContextSnapshot,
  next: TutorContextSnapshot,
): string | null {
  if (prev.fingerprints.snapshotHash === next.fingerprints.snapshotHash) {
    return null;
  }

  const diffLines: string[] = [];

  // 1. 接線差異（新增／刪除）
  const prevW = new Set(prev.fingerprints.wiringLines);
  const nextW = new Set(next.fingerprints.wiringLines);
  const addedW = next.fingerprints.wiringLines.filter((l) => !prevW.has(l));
  const removedW = prev.fingerprints.wiringLines.filter((l) => !nextW.has(l));
  if (addedW.length > 0) {
    const preview = addedW.slice(0, 2).join('; ');
    diffLines.push(
      `+WIRING: ${preview}${addedW.length > 2 ? ` (+${addedW.length - 2} 項)` : ''}`,
    );
  }
  if (removedW.length > 0) {
    const preview = removedW.slice(0, 2).join('; ');
    diffLines.push(
      `-WIRING: ${preview}${removedW.length > 2 ? ` (+${removedW.length - 2} 項)` : ''}`,
    );
  }

  // 2. 階梯圖差異（變更／新增／刪除的 R# 階梯）
  const prevPlcMap = new Map<number, string>(
    prev.fingerprints.plcRungLines.map((r) => [r.rungIndex, r.text]),
  );
  const nextPlcMap = new Map<number, string>(
    next.fingerprints.plcRungLines.map((r) => [r.rungIndex, r.text]),
  );
  const changedRungs: string[] = [];
  const removedRungIndices: number[] = [];

  for (const r of next.fingerprints.plcRungLines) {
    const oldText = prevPlcMap.get(r.rungIndex);
    if (oldText !== r.text) {
      changedRungs.push(r.text);
    }
  }
  for (const r of prev.fingerprints.plcRungLines) {
    if (!nextPlcMap.has(r.rungIndex)) {
      removedRungIndices.push(r.rungIndex);
    }
  }
  if (changedRungs.length > 0) {
    for (const item of changedRungs.slice(0, 3)) {
      diffLines.push(`~PLC: ${item}`);
    }
    if (changedRungs.length > 3) {
      diffLines.push(`~PLC_MORE: 另有 ${changedRungs.length - 3} 條階梯變更`);
    }
  }
  if (removedRungIndices.length > 0) {
    diffLines.push(
      `-PLC: 移除 R${removedRungIndices.slice(0, 4).join(', R')}${removedRungIndices.length > 4 ? ` (+${removedRungIndices.length - 4})` : ''}`,
    );
  }

  // 3. HMI 差異（Q2）
  const prevH = new Set(prev.fingerprints.hmiLines);
  const nextH = new Set(next.fingerprints.hmiLines);
  const addedH = next.fingerprints.hmiLines.filter((l) => !prevH.has(l));
  const removedH = prev.fingerprints.hmiLines.filter((l) => !nextH.has(l));
  if (addedH.length > 0 || removedH.length > 0) {
    const parts: string[] = [];
    if (addedH.length > 0) parts.push(`+${addedH.slice(0, 2).join(',')}`);
    if (removedH.length > 0) parts.push(`-${removedH.slice(0, 2).join(',')}`);
    diffLines.push(`~HMI: ${parts.join(' | ')}`);
  }

  // 4. 批改結果差異
  if (prev.fingerprints.gradeLine !== next.fingerprints.gradeLine) {
    diffLines.push(`~GRADE: ${next.fingerprints.gradeLine}`);
  }

  if (diffLines.length === 0) {
    return null;
  }

  // 嚴格壓縮在 3–8 行以內（含 [STATE-DIFF] 標題列）
  const maxContentLines = 6;
  const bodyLines = diffLines.slice(0, maxContentLines);
  if (diffLines.length > maxContentLines) {
    bodyLines.push(`... (其餘 ${diffLines.length - maxContentLines} 項狀態差異略)`);
  }

  return ['[STATE-DIFF]', ...bodyLines].join('\n');
}
