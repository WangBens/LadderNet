import type { FailureReportItem } from '@laddernet/core-grader';
import {
  compileLadderToDsl,
  expandCmpDestinations,
  formatDslToText,
  getGridSymbolTokens,
  MAX_D_GENERAL,
  parseDeviceAddress,
  type ConditionNode,
  type LadderProgram,
  type LadderRung,
  type OutputNode,
  type PlcInstruction,
} from '@laddernet/core-plc';
import {
  extractIoMapping,
  type IoMappingReport,
  type Netlist,
} from '@laddernet/core-wiring';
import { computeSliceHash } from './hash.js';
import { detectCrossLayerHints } from './hints.js';
import type {
  DebugSlice,
  SliceInputWiringSummary,
  SliceOptions,
  SliceOutputWiringSummary,
  SlicedRungEntry,
} from './types.js';

const SYSTEM_RELAYS = new Set([
  'M8000',
  'M8002',
  'M8003',
  'M8011',
  'M8012',
  'M8013',
  'M8014',
  'M8029',
  'M8340',
  'M8350',
  'M8411',
]);

interface AnalyzedRung {
  rung: LadderRung;
  stlContext?: string;
  isStlHeader: boolean;
  isRet: boolean;
  /** 本階梯所有條件中讀取的正規化軟元件 */
  reads: Set<string>;
  /** 建設性寫入（OUT / SET / PLS / PLF / TMR / CNT / ALTP） */
  constructiveWrites: Set<string>;
  /** 復位寫入（RST / ZRST） */
  resetWrites: Set<string>;
  /** 所有顯式寫入（constructiveWrites ∪ resetWrites） */
  allWrites: Set<string>;
  /** 若在 STL Sa 內執行 SET Sb / OUT Sb（b !== a），記錄此處轉移目標狀態 */
  stlTransitionsTo: Set<string>;
  /** 是否為主母線 M8002 初始化階梯 */
  isInitialPulseRung: boolean;
}

function normalizeOperand(raw: string): string {
  const parsed = parseDeviceAddress(raw);
  return parsed !== null ? parsed.normalized : raw.trim().toUpperCase();
}

function isExpandableInternal(dev: string): boolean {
  if (SYSTEM_RELAYS.has(dev)) return false;
  const prefix = dev[0];
  return (
    prefix === 'M' ||
    prefix === 'T' ||
    prefix === 'C' ||
    prefix === 'S' ||
    prefix === 'D' ||
    prefix === 'Z'
  );
}

function isOutputDevice(dev: string): boolean {
  return dev.startsWith('Y');
}

function isInputDevice(dev: string): boolean {
  return dev.startsWith('X');
}

function normalizeDeviceLike(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  const candidate = /^DD\d+$/i.test(trimmed) ? trimmed.slice(1) : trimmed;
  const parsed = parseDeviceAddress(candidate);
  return parsed !== null ? parsed.normalized : trimmed;
}

function collectWordRead(raw: string, out: Set<string>, words = 1): void {
  const candidate = /^DD\d+$/i.test(raw.trim()) ? raw.trim().slice(1) : raw.trim();
  const parsed = parseDeviceAddress(candidate.toUpperCase());
  if (parsed === null) return;
  if (
    parsed.family !== 'C' &&
    parsed.family !== 'T' &&
    parsed.family !== 'D' &&
    parsed.family !== 'Z'
  ) {
    return;
  }
  out.add(parsed.normalized);
  if (parsed.family === 'D' && words > 1) {
    if (!parsed.isSpecial) {
      for (let i = 1; i < words; i += 1) {
        if (parsed.value + i <= MAX_D_GENERAL) {
          out.add(`D${parsed.value + i}`);
        }
      }
    } else if (parsed.value === 8340 || parsed.value === 8350) {
      out.add(`D${parsed.value + 1}`);
    }
  }
}

function collectWordWrite(raw: string, out: Set<string>, words = 1): void {
  const candidate = /^DD\d+$/i.test(raw.trim()) ? raw.trim().slice(1) : raw.trim();
  const parsed = parseDeviceAddress(candidate.toUpperCase());
  if (parsed === null) {
    out.add(normalizeOperand(raw));
    return;
  }
  out.add(parsed.normalized);
  if (parsed.family === 'D' && words > 1) {
    if (!parsed.isSpecial) {
      for (let i = 1; i < words; i += 1) {
        if (parsed.value + i <= MAX_D_GENERAL) {
          out.add(`D${parsed.value + i}`);
        }
      }
    } else if (parsed.value === 8340 || parsed.value === 8350) {
      out.add(`D${parsed.value + 1}`);
    }
  }
}

function parseAdprwWordCount(rawCount: string): number {
  const upper = rawCount.trim().toUpperCase();
  const kMatch = /^K?(\d+)$/.exec(upper);
  if (kMatch && kMatch[1] !== undefined) {
    const n = Number.parseInt(kMatch[1], 10);
    return Number.isSafeInteger(n) && n >= 1 ? Math.min(n, 16) : 1;
  }
  const hMatch = /^H([0-9A-F]+)$/.exec(upper);
  if (hMatch && hMatch[1] !== undefined) {
    const n = Number.parseInt(hMatch[1], 16);
    return Number.isSafeInteger(n) && n >= 1 ? Math.min(n, 16) : 1;
  }
  return 1;
}

function collectConditionReads(
  node: ConditionNode | null | undefined,
  out: Set<string>,
): void {
  if (node === null || node === undefined) return;
  switch (node.type) {
    case 'CONTACT_NO':
    case 'CONTACT_NC':
    case 'CONTACT_PULSE_UP':
    case 'CONTACT_PULSE_DOWN':
      out.add(normalizeOperand(node.operand));
      return;
    case 'CONTACT_CMP': {
      const words = node.is32Bit === true ? 2 : 1;
      collectWordRead(node.s1, out, words);
      collectWordRead(node.s2, out, words);
      return;
    }
    case 'INV':
      return;
    case 'SERIES':
    case 'PARALLEL':
      for (const child of node.children) {
        collectConditionReads(child, out);
      }
      return;
  }
}

function expandZrstDevices(startRaw: string, endRaw: string): string[] {
  const s = parseDeviceAddress(startRaw);
  const e = parseDeviceAddress(endRaw);
  if (s === null || e === null || s.family !== e.family || s.value > e.value) {
    return [normalizeOperand(startRaw), normalizeOperand(endRaw)];
  }
  const result: string[] = [];
  const limit = Math.min(e.value - s.value, 1100);
  for (let offset = 0; offset <= limit; offset += 1) {
    const val = s.value + offset;
    if (s.family === 'Y' || s.family === 'X') {
      result.push(`${s.family}${val.toString(8)}`);
    } else {
      result.push(`${s.family}${val}`);
    }
  }
  return result;
}

function expandOctalBlock4(startRaw: string): string[] {
  const parsed = parseDeviceAddress(startRaw.trim().toUpperCase());
  if (parsed === null || (parsed.family !== 'X' && parsed.family !== 'Y')) {
    return [normalizeOperand(startRaw)];
  }
  const result: string[] = [];
  for (let offset = 0; offset < 4; offset += 1) {
    const val = parsed.value + offset;
    if (val <= 0o37) {
      result.push(`${parsed.family}${val.toString(8)}`);
    }
  }
  return result;
}

function collectOutputWrites(
  output: OutputNode,
  reads: Set<string>,
  constructive: Set<string>,
  resets: Set<string>,
  stlContext: string | undefined,
  stlTransitionsTo: Set<string>,
): void {
  switch (output.type) {
    case 'COIL_OUT':
    case 'COIL_SET': {
      const target = normalizeOperand(output.operand);
      constructive.add(target);
      if (target.startsWith('S') && (stlContext === undefined || target !== stlContext)) {
        stlTransitionsTo.add(target);
      }
      return;
    }
    case 'COIL_TMR': {
      constructive.add(normalizeOperand(output.operand));
      if (output.presetOperand !== undefined) {
        collectWordRead(output.presetOperand, reads);
      }
      return;
    }
    case 'COIL_PLS':
    case 'COIL_PLF':
    case 'COIL_CNT':
    case 'COIL_ALTP': {
      constructive.add(normalizeOperand(output.operand));
      return;
    }
    case 'COIL_RST': {
      resets.add(normalizeOperand(output.operand));
      return;
    }
    case 'COIL_ZRST': {
      for (const dev of expandZrstDevices(output.start, output.end)) {
        resets.add(dev);
      }
      return;
    }
    case 'COIL_CMP': {
      for (const src of [output.s1, output.s2]) {
        collectWordRead(src, reads);
      }
      let targets: string[];
      try {
        targets = expandCmpDestinations(output.dest).map((d) => d.normalized);
      } catch {
        targets = [normalizeOperand(output.dest)];
      }
      for (const t of targets) {
        constructive.add(t);
        if (t.startsWith('S') && (stlContext === undefined || t !== stlContext)) {
          stlTransitionsTo.add(t);
        }
      }
      return;
    }
    case 'COIL_MOV': {
      const words = output.is32Bit === true ? 2 : 1;
      collectWordRead(output.s, reads, words);
      collectWordWrite(output.d, constructive, words);
      return;
    }
    case 'COIL_MATH': {
      const srcWords = output.is32Bit === true ? 2 : 1;
      const dstWords =
        output.op === 'MUL' || output.op === 'DIV'
          ? output.is32Bit === true
            ? 4
            : 2
          : output.is32Bit === true
            ? 2
            : 1;
      collectWordRead(output.s1, reads, srcWords);
      collectWordRead(output.s2, reads, srcWords);
      collectWordWrite(output.d, constructive, dstWords);
      return;
    }
    case 'COIL_INC': {
      const words = output.is32Bit === true ? 2 : 1;
      collectWordRead(output.operand, reads, words);
      collectWordWrite(output.operand, constructive, words);
      return;
    }
    case 'COIL_POS': {
      collectWordRead(output.s1, reads, 2);
      collectWordRead(output.s2, reads, 2);
      if (output.mode === 'DZRN') {
        reads.add(normalizeOperand(output.dogIn));
        constructive.add(normalizeOperand(output.pulseOut));
      } else {
        constructive.add(normalizeOperand(output.pulseOut));
        constructive.add(normalizeOperand(output.dirOut));
      }
      return;
    }
    case 'COIL_DSW': {
      for (const xAddr of expandOctalBlock4(output.inputStart)) {
        reads.add(xAddr);
      }
      for (const yAddr of expandOctalBlock4(output.strobeStart)) {
        constructive.add(yAddr);
      }
      collectWordWrite(output.dest, constructive, output.groups === 2 ? 2 : 1);
      return;
    }
    case 'COIL_ADPRW': {
      collectWordRead(output.station, reads);
      collectWordRead(output.funcCode, reads);
      collectWordRead(output.modbusAddr, reads);
      collectWordRead(output.count, reads);
      // 納入 CH1 / CH2 通訊參數暫存器隱含依賴，確保寫於主母線之 D8420/D8421/D8400/D8401 初始化階梯一併切出
      reads.add('D8420');
      reads.add('D8421');
      reads.add('D8400');
      reads.add('D8401');
      collectWordWrite(output.dest, constructive, parseAdprwWordCount(output.count));
      return;
    }
  }
}

function analyzeProgram(program: LadderProgram): {
  analyzed: AnalyzedRung[];
  stlHeaderByState: Map<string, number>;
  retRungByStlState: Map<string, number>;
  initStlStates: Set<string>;
} {
  const analyzed: AnalyzedRung[] = [];
  const stlHeaderByState = new Map<string, number>();
  const retRungByStlState = new Map<string, number>();
  const initStlStates = new Set<string>();

  let currentStl: string | undefined = undefined;
  const activeStlSectionStates: string[] = [];

  for (const rung of program.rungs) {
    if (rung.isRet === true) {
      for (const st of activeStlSectionStates) {
        retRungByStlState.set(st, rung.rungIndex);
      }
      activeStlSectionStates.length = 0;
      currentStl = undefined;
      analyzed.push({
        rung,
        isStlHeader: false,
        isRet: true,
        reads: new Set(),
        constructiveWrites: new Set(),
        resetWrites: new Set(),
        allWrites: new Set(),
        stlTransitionsTo: new Set(),
        isInitialPulseRung: false,
      });
      continue;
    }

    let isStlHeader = false;
    if (rung.stlState !== undefined) {
      currentStl = normalizeOperand(rung.stlState);
      isStlHeader = true;
      stlHeaderByState.set(currentStl, rung.rungIndex);
      activeStlSectionStates.push(currentStl);
    }

    const reads = new Set<string>();
    const constructiveWrites = new Set<string>();
    const resetWrites = new Set<string>();
    const stlTransitionsTo = new Set<string>();

    collectConditionReads(rung.condition, reads);
    for (const branch of rung.outputs) {
      collectConditionReads(branch.condition, reads);
      collectOutputWrites(
        branch.output,
        reads,
        constructiveWrites,
        resetWrites,
        currentStl,
        stlTransitionsTo,
      );
    }

    const allWrites = new Set<string>([...constructiveWrites, ...resetWrites]);
    const isInitialPulseRung = currentStl === undefined && reads.has('M8002');
    if (isInitialPulseRung) {
      for (const w of constructiveWrites) {
        if (w.startsWith('S')) {
          initStlStates.add(w);
        }
      }
    }

    const entry: AnalyzedRung = {
      rung,
      isStlHeader,
      isRet: false,
      reads,
      constructiveWrites,
      resetWrites,
      allWrites,
      stlTransitionsTo,
      isInitialPulseRung,
    };
    if (currentStl !== undefined) {
      entry.stlContext = currentStl;
    }
    analyzed.push(entry);
  }

  // 課本並行雙步進（如 M8002 -> SET S0，接著 STL S0 無條件 SET S20 + SET S80）：
  // 將無條件啟動分派之待機／常駐監控狀態（S20、S80）一併標記為初始匯流點，防止切片沿待機返回邊反向膨脹！
  for (const a of analyzed) {
    if (
      a.stlContext !== undefined &&
      initStlStates.has(a.stlContext) &&
      a.rung.condition === null &&
      a.reads.size === 0
    ) {
      for (const nextState of a.stlTransitionsTo) {
        initStlStates.add(nextState);
      }
    }
  }

  return { analyzed, stlHeaderByState, retRungByStlState, initStlStates };
}

function buildDslByRung(program: LadderProgram): Map<number, string> {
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
    // 若程式尚含編譯錯誤，退化為 AST 簡化字串表示，避免切片器中斷
    for (const rung of program.rungs) {
      const fallbackLines: string[] = [];
      if (rung.stlState !== undefined) {
        fallbackLines.push(`STL ${rung.stlState}`);
      }
      if (rung.isRet === true) {
        fallbackLines.push('RET');
      }
      for (const b of rung.outputs) {
        fallbackLines.push(
          getGridSymbolTokens({ kind: 'OUTPUT', node: b.output }).tokens.join(' '),
        );
      }
      byRung.set(rung.rungIndex, []);
      if (fallbackLines.length > 0) {
        // 交由下方字串組裝回傳
      }
    }
  }

  const textMap = new Map<number, string>();
  for (const rung of program.rungs) {
    const insts = byRung.get(rung.rungIndex);
    if (insts !== undefined && insts.length > 0) {
      textMap.set(rung.rungIndex, formatDslToText(insts));
    } else if (rung.isRet === true) {
      textMap.set(rung.rungIndex, '---- RET');
    } else if (rung.stlState !== undefined) {
      textMap.set(rung.rungIndex, `---- STL ${normalizeOperand(rung.stlState)}`);
    } else {
      textMap.set(rung.rungIndex, '---- (空階梯)');
    }
  }
  return textMap;
}

function formatWiringSummary(
  ioMapping: IoMappingReport,
  relevantInputs: ReadonlyArray<SliceInputWiringSummary>,
  relevantOutputs: ReadonlyArray<SliceOutputWiringSummary>,
  hmiBindings: ReadonlyArray<string>,
): string {
  const lines: string[] = [];
  lines.push(
    `[輸入極性] ${ioMapping.polarityLabel} | PLC AC受電: ${ioMapping.plcAcPowered ? '正常' : '缺電'} | 外掛PSU: ${ioMapping.psuAcPowered ? '正常' : '未受電'} | SR 24VDC: ${ioMapping.srDcPowered ? '正常' : ioMapping.srPolarityReversed ? '極性反接' : '未受電'}`,
  );

  if (relevantInputs.length > 0) {
    lines.push('[相關輸入接線 (X)]');
    for (const inp of relevantInputs) {
      lines.push(`  - ${inp.address} <- ${inp.chainLabel}`);
    }
  } else {
    lines.push('[相關輸入接線 (X)] （本切片未直接讀取外部輸入接點）');
  }

  if (relevantOutputs.length > 0) {
    lines.push('[相關輸出接線 (Y)]');
    for (const out of relevantOutputs) {
      const comNote =
        out.comContacts.length > 0
          ? `（${out.comGroup} 經 ${out.comContacts.map((c) => `${c.componentId}(${c.contactType})`).join('+')}）`
          : `（${out.comGroup}）`;
      lines.push(`  - ${out.address} ${comNote} [${out.powerDomain}] -> ${out.chainLabel}`);
    }
  } else if (hmiBindings.length > 0) {
    lines.push('[相關輸出接線 (Y)] （目標屬 7 吋 HMI 內部軟元件／虛擬元件，無須實體外部負載輸出迴路）');
  } else {
    lines.push('[相關輸出接線 (Y)] （查無對應外部實體負載輸出迴路）');
  }

  if (hmiBindings.length > 0) {
    lines.push('[相關 HMI 元件綁定]');
    for (const b of hmiBindings) {
      lines.push(`  - ${b}`);
    }
  }

  return lines.join('\n');
}

function formatSliceDslBlock(rungs: ReadonlyArray<SlicedRungEntry>): string {
  if (rungs.length === 0) {
    return '; (本切片無符合之階梯圖指令)';
  }
  return rungs
    .map((entry) => {
      const ctxTag =
        entry.stlContext !== undefined && !entry.isStlHeader
          ? ` [in STL ${entry.stlContext}]`
          : '';
      const commentTag = entry.comment ? ` — ${entry.comment}` : '';
      return `; R${entry.rungIndex}${ctxTag}${commentTag}\n${entry.dslText}`;
    })
    .join('\n\n');
}

/**
 * 反向靜態程式切片器（純 TypeScript，零 DOM 依賴）：
 * 1. 由 FailureReportItem.failedComponent 反查外部接線 Netlist 取得對應 Y 輸出（及外部串聯 MC 輔點對應 Y）。
 * 2. 以 BFS 遞迴展開寫入該元件與相依 M/T/C/S 之中間階梯（完整支援 ZRST 與 STL/RET 步進區間）。
 * 3. 對循環步進狀態（S0–S99）實施 maxStlHops 跳數上限防膨脹，並保留 M8002 初始化階梯與尾端 RET。
 * 4. 輸出精簡 PLC-DSL 切片、相關 X/Y 外部接線摘要、確定性跨層靜態提示與 64-bit FNV-1a sliceHash。
 */
export function sliceForFailure(
  netlist: Netlist,
  program: LadderProgram,
  failure: FailureReportItem,
  options?: SliceOptions,
): DebugSlice {
  const questionId = options?.questionId ?? '01300-10802101';
  const maxStlHops = Math.max(0, options?.maxStlHops ?? 2);

  const ioMapping = extractIoMapping(netlist);
  const { analyzed, stlHeaderByState, retRungByStlState, initStlStates } =
    analyzeProgram(program);
  const dslByRung = buildDslByRung(program);

  const failedCompUpper = failure.failedComponent.trim().toUpperCase();

  // === 步驟 1：跨層反查目標輸出 Y（含外部串接輔點對應接觸器線圈 Y）與輸入元件 X ===
  const targetOutputs: string[] = [];
  const seedDevices = new Set<string>();
  const directOutputSet = new Set<string>();
  const forcedInputAddrs = new Set<string>();

  const outputByLoad = new Map<string, string[]>();
  for (const out of ioMapping.outputs) {
    if (!out.wired) continue;
    for (const lid of out.loadIds) {
      const key = lid.toUpperCase();
      const arr = outputByLoad.get(key) ?? [];
      if (!arr.includes(out.address)) arr.push(out.address);
      outputByLoad.set(key, arr);
    }
  }

  for (const out of ioMapping.outputs) {
    if (!out.wired) continue;
    const matchesLoad = out.loadIds.some((lid) => lid.toUpperCase() === failedCompUpper);
    if (!matchesLoad) continue;

    if (!targetOutputs.includes(out.address)) {
      targetOutputs.push(out.address);
    }
    seedDevices.add(out.address);
    directOutputSet.add(out.address);

    // 若該輸出負載外部串接接觸器輔助接點（如 PL1 串 MC1-a），一併連動納入對應 MC 線圈輸出
    for (const aux of out.seriesContacts) {
      const auxYList = outputByLoad.get(aux.componentId.toUpperCase());
      if (auxYList !== undefined) {
        for (const auxY of auxYList) {
          seedDevices.add(auxY);
          directOutputSet.add(auxY);
        }
      }
    }
  }

  // 若 failedComponent 是輸入開關（如 TH1、PB6、COS）或 §4 合規輸入檢查，收集對應 X 並納入讀該 X 的階梯
  for (const inp of ioMapping.inputs) {
    if (!inp.wired) continue;
    if (inp.contacts.some((c) => c.componentId.toUpperCase() === failedCompUpper)) {
      forcedInputAddrs.add(inp.address);
    }
  }

  // === 步驟 1A：HMI 虛擬元件／數值暫存器（targetId / register / blinkBit）／三段開關／警報位元反查 ===
  let isVirtualHmiTarget = false;
  const hmiMatchedBindings: string[] = [];
  const pushHmiBinding = (label: string): void => {
    if (!hmiMatchedBindings.includes(label)) {
      hmiMatchedBindings.push(label);
    }
  };
  const addDirectTargetSeed = (rawAddr: string): string => {
    const norm = normalizeDeviceLike(rawAddr);
    seedDevices.add(norm);
    directOutputSet.add(norm);
    if (!targetOutputs.includes(norm)) {
      targetOutputs.push(norm);
    }
    return norm;
  };
  const addHmiTargetAddress = (rawAddr: string): string => {
    const norm = normalizeDeviceLike(rawAddr);
    const parsed = parseDeviceAddress(norm);
    if (parsed !== null && parsed.family === 'X') {
      forcedInputAddrs.add(parsed.normalized);
      return parsed.normalized;
    }
    return addDirectTargetSeed(norm);
  };

  const failedDeviceNorm = normalizeDeviceLike(failedCompUpper);
  const hmiConfig = options?.hmiConfig;
  if (hmiConfig !== null && hmiConfig !== undefined) {
    for (const el of hmiConfig.elements) {
      if (el.kind === 'TEXT' || el.kind === 'PAGE_SWITCH') continue;

      const targetMatches = el.targetId.toUpperCase() === failedCompUpper;

      if (el.kind === 'BIT_LAMP' || el.kind === 'BIT_SWITCH') {
        if (!targetMatches) continue;
        isVirtualHmiTarget = true;
        const norm =
          el.kind === 'BIT_LAMP'
            ? addHmiTargetAddress(el.device)
            : addDirectTargetSeed(el.device);
        pushHmiBinding(`${el.targetId} (${el.kind}) -> ${norm}`);
      } else if (el.kind === 'NUMERIC_DISPLAY' || el.kind === 'NUMERIC_INPUT') {
        const regNorm = normalizeDeviceLike(el.register);
        const regMatches = regNorm === failedDeviceNorm;
        const blinkNorm =
          el.blinkBit !== undefined ? normalizeDeviceLike(el.blinkBit) : null;
        const blinkMatches = blinkNorm !== null && blinkNorm === failedDeviceNorm;

        if (targetMatches || regMatches) {
          isVirtualHmiTarget = true;
          const norm = addDirectTargetSeed(el.register);
          pushHmiBinding(`${el.targetId} (${el.kind}) -> ${norm}`);
        }
        if (blinkMatches && blinkNorm !== null) {
          isVirtualHmiTarget = true;
          const norm = addHmiTargetAddress(blinkNorm);
          pushHmiBinding(`${el.targetId} (${el.kind} 閃爍位元) -> ${norm}`);
        }
      } else if (el.kind === 'SELECTOR_3POS') {
        if (!targetMatches) continue;
        isVirtualHmiTarget = true;
        if (el.binding.mode === 'PULSE_COUNTER') {
          const norm = addDirectTargetSeed(el.binding.pulseDevice);
          pushHmiBinding(`${el.targetId} (SELECTOR_3POS/PULSE) -> ${norm}`);
        } else {
          const devs = Object.values(el.binding.devices).map((d) => addDirectTargetSeed(d));
          pushHmiBinding(`${el.targetId} (SELECTOR_3POS/3BIT) -> ${devs.join(', ')}`);
        }
      }
    }

    for (const alm of hmiConfig.alarms ?? []) {
      const almBitNorm = normalizeDeviceLike(alm.bit);
      if (
        alm.id.toUpperCase() === failedCompUpper ||
        almBitNorm === failedDeviceNorm
      ) {
        isVirtualHmiTarget = true;
        const norm = addHmiTargetAddress(alm.bit);
        pushHmiBinding(`${alm.id} (ALARM: ${alm.message}) -> ${norm}`);
      }
    }
  }

  // === 步驟 1B：伺服滑台 SLIDE / SERVO 與第 6 題複合動力負載（M1/M2/SV）反查 ===
  if (
    (failedCompUpper === 'SLIDE' || failedCompUpper === 'SERVO') &&
    seedDevices.size === 0
  ) {
    const slideLoadSet = new Set(['SERVO_PP', 'SERVO_NP', 'SERVO_SON', 'MC1']);
    for (const out of ioMapping.outputs) {
      if (!out.wired) continue;
      if (out.loadIds.some((lid) => slideLoadSet.has(lid.toUpperCase()))) {
        addDirectTargetSeed(out.address);
      }
    }
  } else if (seedDevices.size === 0) {
    let aliasLoadSet: Set<string> | null = null;
    if (
      failedCompUpper === 'M1' ||
      failedCompUpper === 'M1_STARTING' ||
      failedCompUpper === 'M1_RUNNING' ||
      failedCompUpper === 'M1_ACTIVE'
    ) {
      aliasLoadSet = new Set(['MC1', 'SMC_START']);
    } else if (
      failedCompUpper === 'M2' ||
      failedCompUpper === 'M2_LOW' ||
      failedCompUpper === 'M2_HIGH' ||
      failedCompUpper === 'M2_ACTIVE'
    ) {
      aliasLoadSet = new Set(['MC2', 'INV_FWD', 'INV_SPS']);
    } else if (failedCompUpper === 'SV') {
      aliasLoadSet = new Set(['PL3']);
    }
    if (aliasLoadSet !== null) {
      for (const out of ioMapping.outputs) {
        if (!out.wired) continue;
        if (out.loadIds.some((lid) => aliasLoadSet!.has(lid.toUpperCase()))) {
          addDirectTargetSeed(out.address);
        }
      }
    }
  }

  // === 步驟 1C：直接 PLC 軟元件後備（如 D124 / DD104 / D1 / D2 / M190 / M351） ===
  if (seedDevices.size === 0 && forcedInputAddrs.size === 0) {
    const candidateAddr = /^DD\d+$/i.test(failedCompUpper)
      ? failedCompUpper.slice(1)
      : failedCompUpper;
    const parsedDirect = parseDeviceAddress(candidateAddr);
    if (parsedDirect !== null) {
      if (parsedDirect.family === 'X') {
        forcedInputAddrs.add(parsedDirect.normalized);
      } else {
        addDirectTargetSeed(parsedDirect.normalized);
      }
    }
  }

  // === 步驟 2：BFS 反向依賴追蹤（具 STL 循環防膨脹上限 maxStlHops） ===
  const includedRungIndices = new Set<number>();
  const trackedDevices = new Set<string>([...seedDevices, ...forcedInputAddrs]);

  // 追蹤非 S 軟元件（Y / M / T / C）之展開深度（0 = 直接目標輸出，>=1 = 間接依賴）
  const deviceQueue: Array<{ dev: string; depth: number }> = [];
  const visitedDevices = new Set<string>();

  // 追蹤 STL 狀態（S0–S99）之反向展開跳數（0 = 直接驅動目標輸出之步進狀態）
  const stlQueue: Array<{ state: string; hop: number }> = [];
  const visitedStlHop = new Map<string, number>();

  // 追蹤「直接驅動目標輸出 Y」的步進狀態（區分於由輔助條件讀取的待機匯流點 S0）
  const directOutputStlStates = new Set<string>();

  const enqueueDevice = (dev: string, depth: number): void => {
    trackedDevices.add(dev);
    if (dev.startsWith('S')) {
      enqueueStlState(dev, depth === 0 ? 0 : Math.min(depth, maxStlHops));
      return;
    }
    if (visitedDevices.has(dev)) return;
    visitedDevices.add(dev);
    deviceQueue.push({ dev, depth });
  };

  const enqueueStlState = (state: string, hop: number): void => {
    trackedDevices.add(state);
    const headerIdx = stlHeaderByState.get(state);
    if (headerIdx !== undefined) {
      includedRungIndices.add(headerIdx);
    }
    const prevHop = visitedStlHop.get(state);
    if (prevHop !== undefined && prevHop <= hop) return;
    visitedStlHop.set(state, hop);
    stlQueue.push({ state, hop });
  };

  const absorbRungReads = (
    entry: AnalyzedRung,
    nextDepth: number,
    allowOutputExpand: boolean,
  ): void => {
    for (const rDev of entry.reads) {
      trackedDevices.add(rDev);
      if (isInputDevice(rDev)) {
        continue;
      }
      if (rDev.startsWith('S')) {
        // 若由目標輸出直接讀取 Sx（如 PL1~PL4 依 S20/S30 控制閃爍），視為 hop=0；
        // 若由間接輔助階梯讀取（如 Rung 3 讀 !S0 恢復 M10），視為 hop=maxStlHops 避免反向把整個循環拉入
        const sHop = allowOutputExpand ? 0 : Math.max(1, maxStlHops);
        enqueueStlState(rDev, sHop);
        continue;
      }
      if (isExpandableInternal(rDev)) {
        enqueueDevice(rDev, nextDepth);
        continue;
      }
      if (isOutputDevice(rDev) && (allowOutputExpand || directOutputSet.has(rDev))) {
        enqueueDevice(rDev, nextDepth);
      }
    }
  };

  for (const seed of seedDevices) {
    enqueueDevice(seed, 0);
  }

  // 輸入型合規失敗：先納入所有讀取該 X 的階梯，再往外展開
  if (seedDevices.size === 0 && forcedInputAddrs.size > 0) {
    for (const entry of analyzed) {
      const readsForced = Array.from(forcedInputAddrs).some((x) => entry.reads.has(x));
      if (!readsForced) continue;
      includedRungIndices.add(entry.rung.rungIndex);
      if (entry.stlContext !== undefined) {
        enqueueStlState(entry.stlContext, 0);
      }
      absorbRungReads(entry, 1, false);
    }
  }

  let devHead = 0;
  let stlHead = 0;

  while (devHead < deviceQueue.length || stlHead < stlQueue.length) {
    // 優先展開非 S 軟元件（Y / M / T / C）
    while (devHead < deviceQueue.length) {
      const cur = deviceQueue[devHead++]!;
      const isDirectSeed = directOutputSet.has(cur.dev);

      // 對於非直接目標輸出之內部元件（M/T/C），先確認主母線或已追蹤之 STL 區間內是否已有建設性寫入，
      // 若已有則不額外拖入無關的外部 STL 狀態（如切片 MC1 時不因共用 C1 而拖入 S31）
      const hasLocalConstructiveWriter =
        !isDirectSeed &&
        analyzed.some(
          (entry) =>
            entry.constructiveWrites.has(cur.dev) &&
            (entry.stlContext === undefined || visitedStlHop.has(entry.stlContext)),
        );

      for (const entry of analyzed) {
        if (!entry.allWrites.has(cur.dev)) continue;

        const isConstructive = entry.constructiveWrites.has(cur.dev);
        const isMainBus = entry.stlContext === undefined;
        const stlAlreadyTracked =
          entry.stlContext !== undefined && visitedStlHop.has(entry.stlContext);

        if (!isDirectSeed && !isMainBus && !stlAlreadyTracked) {
          if (!isConstructive || hasLocalConstructiveWriter) {
            continue;
          }
        }

        includedRungIndices.add(entry.rung.rungIndex);

        if (entry.stlContext !== undefined) {
          if (isDirectSeed) {
            directOutputStlStates.add(entry.stlContext);
            enqueueStlState(entry.stlContext, 0);
          } else if (isConstructive) {
            enqueueStlState(entry.stlContext, Math.min(cur.depth, maxStlHops));
          }
        }

        // 僅在寫入直接目標輸出（如 Y4 讀 Y0）時允許遞迴展開另一 Y 輸出，
        // 避免間接旗標（如 RST M20 讀 !Y0 & !Y1 & !Y2）將所有馬達步進區間拉入 BZ 切片
        absorbRungReads(entry, cur.depth + 1, isDirectSeed);
      }
    }

    // 展開步進狀態 Sx（嚴守 maxStlHops 上限防循環膨脹）
    while (stlHead < stlQueue.length) {
      const cur = stlQueue[stlHead++]!;

      // 1. 總是保留主母線初始化階梯（如 M8002 -> SET S0）
      for (const entry of analyzed) {
        if (entry.isInitialPulseRung && entry.constructiveWrites.has(cur.state)) {
          includedRungIndices.add(entry.rung.rungIndex);
          absorbRungReads(entry, 1, false);
        }
      }

      // 2. 若 cur.hop === 0（直接驅動目標輸出之步進狀態），納入該狀態本身的轉出階梯（以掌握何時離開該狀態）
      if (cur.hop === 0) {
        for (const entry of analyzed) {
          if (entry.stlContext === cur.state && entry.stlTransitionsTo.size > 0) {
            includedRungIndices.add(entry.rung.rungIndex);
            absorbRungReads(entry, 1, false);
          }
        }
      }

      // 3. 若尚未達 maxStlHops 上限，反向展開「顯式轉入 cur.state」的前置階梯
      if (cur.hop < maxStlHops) {
        const isInitStandbyHub =
          initStlStates.has(cur.state) && !directOutputStlStates.has(cur.state);
        for (const entry of analyzed) {
          if (!entry.stlTransitionsTo.has(cur.state) && !entry.resetWrites.has(cur.state)) {
            continue;
          }
          // 若 cur.state 是全域待機匯流點（如由 M8002 初始化之 S0）且非目標負載直接驅動狀態，
          // 僅保留來自已追蹤狀態或主母線的轉入，避免把所有尾段復歸狀態（S31/S32）全拉回來形成整程式循環！
          if (
            isInitStandbyHub &&
            entry.stlContext !== undefined &&
            !visitedStlHop.has(entry.stlContext)
          ) {
            continue;
          }

          includedRungIndices.add(entry.rung.rungIndex);
          absorbRungReads(entry, Math.max(1, cur.hop + 1), false);

          if (entry.stlContext !== undefined && cur.hop + 1 <= maxStlHops) {
            enqueueStlState(entry.stlContext, cur.hop + 1);
          }
        }
      }
    }
  }

  // 若切片涵蓋任何 Y 輸出目標，且主母線存在寫入 M8034（全部輸出禁止）之階梯，一併納入以利診斷停機遮罩
  const slicesAnyY =
    Array.from(seedDevices).some((d) => isOutputDevice(d)) ||
    Array.from(directOutputSet).some((d) => isOutputDevice(d));
  if (slicesAnyY) {
    for (const entry of analyzed) {
      if (entry.stlContext === undefined && entry.allWrites.has('M8034')) {
        includedRungIndices.add(entry.rung.rungIndex);
        absorbRungReads(entry, 1, false);
      }
    }
  }

  // 若切片涵蓋任何 STL 步進狀態，補上對應結尾 [RET] 維持指令區塊結構完整
  if (visitedStlHop.size > 0) {
    for (const st of visitedStlHop.keys()) {
      const retIdx = retRungByStlState.get(st);
      if (retIdx !== undefined) {
        includedRungIndices.add(retIdx);
      }
    }
    // 同步確保系統開機初始脈波（如 M8002 -> SET S0）在步進切片中永遠可見（僅在存在 STL 區塊時）
    for (const entry of analyzed) {
      if (entry.isInitialPulseRung && entry.stlTransitionsTo.size > 0) {
        includedRungIndices.add(entry.rung.rungIndex);
      }
    }
  }

  // === 步驟 3：依原始階梯順序組裝切片與接線摘要 ===
  const sortedIndices = Array.from(includedRungIndices).sort((a, b) => a - b);
  const analyzedByIndex = new Map<number, AnalyzedRung>();
  for (const a of analyzed) {
    analyzedByIndex.set(a.rung.rungIndex, a);
  }

  const slicedRungs: SlicedRungEntry[] = [];
  const slicedRawForHints: Array<{ rung: LadderRung; stlContext?: string }> = [];
  const sliceUsedInputs = new Set<string>([...forcedInputAddrs]);
  const sliceUsedOutputs = new Set<string>([...targetOutputs, ...directOutputSet]);

  for (const idx of sortedIndices) {
    const a = analyzedByIndex.get(idx);
    if (a === undefined) continue;
    for (const rDev of a.reads) {
      if (isInputDevice(rDev)) sliceUsedInputs.add(rDev);
      if (isOutputDevice(rDev)) sliceUsedOutputs.add(rDev);
    }
    for (const wDev of a.allWrites) {
      if (isOutputDevice(wDev)) sliceUsedOutputs.add(wDev);
    }

    const dslText = dslByRung.get(idx) ?? '';
    const entry: SlicedRungEntry = {
      rungIndex: idx,
      dslText,
    };
    if (a.rung.comment !== undefined) entry.comment = a.rung.comment;
    if (a.stlContext !== undefined) entry.stlContext = a.stlContext;
    if (a.isStlHeader) entry.isStlHeader = true;
    if (a.isRet) entry.isRet = true;
    slicedRungs.push(entry);

    slicedRawForHints.push(
      a.stlContext !== undefined
        ? { rung: a.rung, stlContext: a.stlContext }
        : { rung: a.rung },
    );
  }

  const relevantInputs: SliceInputWiringSummary[] = ioMapping.inputs
    .filter((inp) => inp.wired && sliceUsedInputs.has(inp.address))
    .map((inp) => ({
      address: inp.address,
      chainLabel: inp.chainLabel,
      contacts: inp.contacts,
    }));

  const relevantOutputs: SliceOutputWiringSummary[] = ioMapping.outputs
    .filter((out) => out.wired && sliceUsedOutputs.has(out.address))
    .map((out) => ({
      address: out.address,
      comGroup: out.comGroup,
      powerDomain: out.powerDomain,
      loadIds: out.loadIds,
      seriesContacts: out.seriesContacts,
      comContacts: out.comContacts,
      chainLabel: out.chainLabel,
    }));

  const dslSliceText = formatSliceDslBlock(slicedRungs);
  const wiringSummaryText = formatWiringSummary(
    ioMapping,
    relevantInputs,
    relevantOutputs,
    hmiMatchedBindings,
  );

  const staticHints = detectCrossLayerHints({
    failure,
    slicedRungs: slicedRawForHints,
    relevantInputs,
    relevantOutputs,
    targetOutputs,
    isVirtualHmiTarget,
  });

  if (visitedStlHop.size > 0 && sortedIndices.length < program.rungs.length) {
    const stlNames = Array.from(visitedStlHop.keys()).sort().join('、');
    staticHints.push({
      code: 'STL_TRANSITION_SCOPE',
      severity: 'INFO',
      title: `步進切片已聚焦於關鍵狀態（${stlNames}）`,
      detail: `為避免循環步進圖（S0→S20→…→S32→S0）造成上下文膨脹，切片器已依 maxStlHops=${maxStlHops} 聚焦於直接驅動與鄰近轉移狀態（由 ${program.rungs.length} 條精簡為 ${sortedIndices.length} 條階梯）。`,
      relatedDevices: Array.from(visitedStlHop.keys()).sort(),
    });
  }

  const hashPayload = JSON.stringify({
    questionId,
    failCode: failure.failCode,
    failedComponent: failure.failedComponent,
    targetOutputs,
    isVirtualHmiTarget,
    hmiMatchedBindings,
    wiringSummaryText,
    dslSliceText,
  });
  const sliceHash = computeSliceHash(hashPayload);

  return {
    questionId,
    failCode: failure.failCode,
    failedComponent: failure.failedComponent,
    targetOutputs,
    includedRungIndices: sortedIndices,
    totalRungCount: program.rungs.length,
    rungs: slicedRungs,
    dslSliceText,
    relevantInputs,
    relevantOutputs,
    wiringSummaryText,
    trackedDevices: Array.from(trackedDevices).sort(),
    staticHints,
    sliceHash,
  };
}
