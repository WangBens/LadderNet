import {
  assertCmpSourceOperand,
  assertDswBlockOperand,
  assertReadableBitOperand,
  assertTimerPresetOperand,
  assertValidPreset,
  assertWordDestOperand,
  assertWordSourceOperand,
  assertWritableCoilOperand,
  expandCmpDestinations,
  expandZrstRange,
  resolvePositioningAxis,
} from './devices.js';
import {
  CompileError,
  type CmpOperator,
  type ConditionNode,
  type LadderProgram,
  type MathOperator,
  type Opcode,
  type OutputNode,
  type PlcInstruction,
} from './types.js';

type CompileMode = 'LD' | 'AND' | 'OR';

interface RawInstruction {
  rungIndex: number;
  op: Opcode;
  operand?: string;
  preset?: number;
  presetOperand?: string;
  endOperand?: string;
  s1?: string;
  s2?: string;
  s3?: string;
  s4?: string;
  dirOperand?: string;
  is32Bit?: boolean;
}

function contactOpcodeForMode(
  nodeType: 'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN',
  mode: CompileMode,
): Opcode {
  switch (nodeType) {
    case 'CONTACT_NO':
      return mode === 'LD' ? 'LD' : mode === 'AND' ? 'AND' : 'OR';
    case 'CONTACT_NC':
      return mode === 'LD' ? 'LDI' : mode === 'AND' ? 'ANI' : 'ORI';
    case 'CONTACT_PULSE_UP':
      return mode === 'LD' ? 'LDP' : mode === 'AND' ? 'ANDP' : 'ORP';
    case 'CONTACT_PULSE_DOWN':
      return mode === 'LD' ? 'LDF' : mode === 'AND' ? 'ANDF' : 'ORF';
  }
}

function cmpContactOpcodeForMode(op: CmpOperator, mode: CompileMode): Opcode {
  const suffix =
    op === '='
      ? 'EQ'
      : op === '<>'
        ? 'NE'
        : op === '>'
          ? 'GT'
          : op === '>='
            ? 'GE'
            : op === '<'
              ? 'LT'
              : 'LE';
  return `${mode}_${suffix}` as Opcode;
}

function mathOpcode(op: MathOperator, is32Bit: boolean, pulse: boolean): Opcode {
  return `${is32Bit ? 'D' : ''}${op}${pulse ? 'P' : ''}` as Opcode;
}

function compileCondition(
  node: ConditionNode,
  mode: CompileMode,
  rungIndex: number,
  out: RawInstruction[],
): void {
  switch (node.type) {
    case 'CONTACT_NO':
    case 'CONTACT_NC':
    case 'CONTACT_PULSE_UP':
    case 'CONTACT_PULSE_DOWN': {
      const parsed = assertReadableBitOperand(node.operand, rungIndex);
      out.push({
        rungIndex,
        op: contactOpcodeForMode(node.type, mode),
        operand: parsed.normalized,
      });
      return;
    }

    case 'CONTACT_CMP': {
      const is32 = node.is32Bit === true;
      const opLabel = `${mode}${is32 ? 'D' : ''}${node.op}`;
      const s1 = assertWordSourceOperand(node.s1, is32, opLabel, rungIndex);
      const s2 = assertWordSourceOperand(node.s2, is32, opLabel, rungIndex);
      out.push({
        rungIndex,
        op: cmpContactOpcodeForMode(node.op, mode),
        s1: s1.normalized,
        s2: s2.normalized,
        ...(is32 ? { is32Bit: true } : {}),
      });
      return;
    }

    case 'INV': {
      if (mode !== 'AND') {
        throw new CompileError(
          'INV 指令不可置於條件區塊或 SERIES 首位，且不可直接作為獨立並聯分支',
          rungIndex,
        );
      }
      out.push({ rungIndex, op: 'INV' });
      return;
    }

    case 'SERIES': {
      if (node.children.length === 0) {
        throw new CompileError('SERIES 條件節點的 children 不可為空陣列', rungIndex);
      }
      const first = node.children[0];
      if (first === undefined || first.type === 'INV') {
        throw new CompileError('INV 不可置於 SERIES 節點首位', rungIndex);
      }

      if (node.children.length === 1) {
        compileCondition(first, mode, rungIndex, out);
        return;
      }

      if (mode === 'OR') {
        compileCondition(first, 'LD', rungIndex, out);
        for (let i = 1; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child !== undefined) {
            compileCondition(child, 'AND', rungIndex, out);
          }
        }
        out.push({ rungIndex, op: 'ORB' });
        return;
      }

      if (mode === 'LD') {
        compileCondition(first, 'LD', rungIndex, out);
        for (let i = 1; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child !== undefined) {
            compileCondition(child, 'AND', rungIndex, out);
          }
        }
        return;
      }

      for (const child of node.children) {
        compileCondition(child, 'AND', rungIndex, out);
      }
      return;
    }

    case 'PARALLEL': {
      if (node.children.length === 0) {
        throw new CompileError('PARALLEL 條件節點的 children 不可為空陣列', rungIndex);
      }
      const first = node.children[0];
      if (first === undefined) {
        throw new CompileError('PARALLEL 條件節點的 children 不可為空陣列', rungIndex);
      }

      if (node.children.length === 1) {
        compileCondition(first, mode, rungIndex, out);
        return;
      }

      if (mode === 'AND') {
        compileCondition(first, 'LD', rungIndex, out);
        for (let i = 1; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child !== undefined) {
            compileCondition(child, 'OR', rungIndex, out);
          }
        }
        out.push({ rungIndex, op: 'ANB' });
        return;
      }

      if (mode === 'LD') {
        compileCondition(first, 'LD', rungIndex, out);
        for (let i = 1; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child !== undefined) {
            compileCondition(child, 'OR', rungIndex, out);
          }
        }
        return;
      }

      for (const child of node.children) {
        compileCondition(child, 'OR', rungIndex, out);
      }
      return;
    }
  }
}

function compileOutput(
  output: OutputNode,
  rungIndex: number,
  out: RawInstruction[],
): void {
  switch (output.type) {
    case 'COIL_OUT': {
      const target = assertWritableCoilOperand(output.operand, ['Y', 'M', 'S'], 'OUT', rungIndex);
      out.push({ rungIndex, op: 'OUT', operand: target.normalized });
      return;
    }
    case 'COIL_SET': {
      const target = assertWritableCoilOperand(output.operand, ['Y', 'M', 'S'], 'SET', rungIndex);
      out.push({ rungIndex, op: 'SET', operand: target.normalized });
      return;
    }
    case 'COIL_RST': {
      const target = assertWritableCoilOperand(
        output.operand,
        ['Y', 'M', 'S', 'T', 'C', 'D', 'Z'],
        'RST',
        rungIndex,
      );
      out.push({ rungIndex, op: 'RST', operand: target.normalized });
      return;
    }
    case 'COIL_PLS': {
      const target = assertWritableCoilOperand(output.operand, ['Y', 'M'], 'PLS', rungIndex);
      out.push({ rungIndex, op: 'PLS', operand: target.normalized });
      return;
    }
    case 'COIL_PLF': {
      const target = assertWritableCoilOperand(output.operand, ['Y', 'M'], 'PLF', rungIndex);
      out.push({ rungIndex, op: 'PLF', operand: target.normalized });
      return;
    }
    case 'COIL_TMR': {
      const target = assertWritableCoilOperand(output.operand, ['T'], 'TMR', rungIndex);
      if (output.presetOperand !== undefined) {
        const reg = assertTimerPresetOperand(output.presetOperand, rungIndex);
        out.push({
          rungIndex,
          op: 'TMR',
          operand: target.normalized,
          preset: 0,
          presetOperand: reg.normalized,
        });
      } else {
        const preset = assertValidPreset(output.preset, 'TMR', rungIndex);
        out.push({ rungIndex, op: 'TMR', operand: target.normalized, preset });
      }
      return;
    }
    case 'COIL_CNT': {
      const target = assertWritableCoilOperand(output.operand, ['C'], 'CNT', rungIndex);
      const preset = assertValidPreset(output.preset, 'CNT', rungIndex, target.value);
      out.push({ rungIndex, op: 'CNT', operand: target.normalized, preset });
      return;
    }
    case 'COIL_ALTP': {
      const target = assertWritableCoilOperand(output.operand, ['Y', 'M', 'S'], 'ALTP', rungIndex);
      out.push({ rungIndex, op: 'ALTP', operand: target.normalized });
      return;
    }
    case 'COIL_ZRST': {
      const expanded = expandZrstRange(output.start, output.end, rungIndex);
      const first = expanded[0];
      const last = expanded[expanded.length - 1];
      if (first === undefined || last === undefined) {
        throw new CompileError('ZRST 區間展開失敗', rungIndex);
      }
      out.push({
        rungIndex,
        op: 'ZRST',
        operand: first.normalized,
        endOperand: last.normalized,
      });
      return;
    }
    case 'COIL_CMP': {
      const s1 = assertCmpSourceOperand(output.s1, rungIndex);
      const s2 = assertCmpSourceOperand(output.s2, rungIndex);
      const [dest0] = expandCmpDestinations(output.dest, rungIndex);
      out.push({
        rungIndex,
        op: 'CMP',
        s1: s1.normalized,
        s2: s2.normalized,
        operand: dest0.normalized,
      });
      return;
    }
    case 'COIL_MOV': {
      const is32 = output.is32Bit === true;
      const pulse = output.pulse === true;
      const op: Opcode = is32
        ? pulse
          ? 'DMOVP'
          : 'DMOV'
        : pulse
          ? 'MOVP'
          : 'MOV';
      const s = assertWordSourceOperand(output.s, is32, op, rungIndex);
      const d = assertWordDestOperand(output.d, is32 ? 2 : 1, op, rungIndex);
      out.push({
        rungIndex,
        op,
        s1: s.normalized,
        operand: d.normalized,
      });
      return;
    }
    case 'COIL_MATH': {
      const is32 = output.is32Bit === true;
      const pulse = output.pulse === true;
      const op = mathOpcode(output.op, is32, pulse);
      const s1 = assertWordSourceOperand(output.s1, is32, op, rungIndex);
      const s2 = assertWordSourceOperand(output.s2, is32, op, rungIndex);
      const wordsNeeded: 1 | 2 | 4 =
        output.op === 'MUL' || output.op === 'DIV'
          ? is32
            ? 4
            : 2
          : is32
            ? 2
            : 1;
      const d = assertWordDestOperand(output.d, wordsNeeded, op, rungIndex);
      out.push({
        rungIndex,
        op,
        s1: s1.normalized,
        s2: s2.normalized,
        operand: d.normalized,
      });
      return;
    }
    case 'COIL_INC': {
      const is32 = output.is32Bit === true;
      const pulse = output.pulse === true;
      const op = `${is32 ? 'D' : ''}${output.op}${pulse ? 'P' : ''}` as Opcode;
      const d = assertWordDestOperand(output.operand, is32 ? 2 : 1, op, rungIndex);
      out.push({
        rungIndex,
        op,
        operand: d.normalized,
      });
      return;
    }
    case 'COIL_POS': {
      if (output.mode === 'DZRN') {
        const s1 = assertWordSourceOperand(output.s1, true, 'DZRN', rungIndex);
        const s2 = assertWordSourceOperand(output.s2, true, 'DZRN', rungIndex);
        const dog = assertReadableBitOperand(output.dogIn, rungIndex);
        const { device: pulseDev } = resolvePositioningAxis(
          output.pulseOut,
          'DZRN',
          rungIndex,
        );
        out.push({
          rungIndex,
          op: 'DZRN',
          s1: s1.normalized,
          s2: s2.normalized,
          dirOperand: dog.normalized,
          operand: pulseDev.normalized,
        });
        return;
      }

      const op = output.mode;
      const s1 = assertWordSourceOperand(output.s1, true, op, rungIndex);
      const s2 = assertWordSourceOperand(output.s2, true, op, rungIndex);
      const { device: pulseDev } = resolvePositioningAxis(output.pulseOut, op, rungIndex);
      const dirDev = assertWritableCoilOperand(output.dirOut, ['Y'], op, rungIndex);
      out.push({
        rungIndex,
        op,
        s1: s1.normalized,
        s2: s2.normalized,
        operand: pulseDev.normalized,
        dirOperand: dirDev.normalized,
      });
      return;
    }
    case 'COIL_DSW': {
      const inStart = assertDswBlockOperand(output.inputStart, 'X', rungIndex);
      const strobeStart = assertDswBlockOperand(output.strobeStart, 'Y', rungIndex);
      const groups = output.groups === 2 ? 2 : 1;
      const dest = assertWordDestOperand(output.dest, groups === 2 ? 2 : 1, 'DSW', rungIndex);
      out.push({
        rungIndex,
        op: 'DSW',
        s1: inStart.normalized,
        s2: strobeStart.normalized,
        operand: dest.normalized,
        preset: groups,
      });
      return;
    }
    case 'COIL_ADPRW': {
      const station = assertWordSourceOperand(output.station, false, 'ADPRW', rungIndex);
      const funcCode = assertWordSourceOperand(output.funcCode, false, 'ADPRW', rungIndex);
      const modbusAddr = assertWordSourceOperand(output.modbusAddr, false, 'ADPRW', rungIndex);
      const count = assertWordSourceOperand(output.count, false, 'ADPRW', rungIndex);
      const dest = assertWordDestOperand(output.dest, 1, 'ADPRW', rungIndex);
      out.push({
        rungIndex,
        op: 'ADPRW',
        s1: station.normalized,
        s2: funcCode.normalized,
        s3: modbusAddr.normalized,
        s4: count.normalized,
        operand: dest.normalized,
      });
      return;
    }
  }
}

/**
 * 將結構化階梯圖 AST（LadderProgram）編譯為標準 PLC-DSL 線性指令陣列，
 * 並於結尾自動補發 END 指令。
 */
export function compileLadderToDsl(program: LadderProgram): PlcInstruction[] {
  const raw: RawInstruction[] = [];
  let maxRungIndex = 0;
  let inStl = false;
  let lastStlRungIndex = 0;

  for (const rung of program.rungs) {
    maxRungIndex = Math.max(maxRungIndex, rung.rungIndex);

    // 獨立 [RET] 階梯：結束步進區間並返回主母線
    if (rung.isRet === true) {
      if (!inStl) {
        throw new CompileError(
          'RET 指令不可置於尚未開啟步進狀態（STL）的主母線區間',
          rung.rungIndex,
        );
      }
      if (rung.stlState !== undefined || rung.condition !== null || rung.outputs.length > 0) {
        throw new CompileError(
          'RET 必須位於獨立階梯，不可與 STL、接點條件或輸出線圈共用同一階梯',
          rung.rungIndex,
        );
      }
      raw.push({ rungIndex: rung.rungIndex, op: 'RET' });
      inStl = false;
      continue;
    }

    // 步進狀態階梯 [STL Sx]（允許單獨成標題列，或於同階梯直接串接條件／多輸出）
    if (rung.stlState !== undefined) {
      const stlDev = assertWritableCoilOperand(rung.stlState, ['S'], 'STL', rung.rungIndex);
      raw.push({ rungIndex: rung.rungIndex, op: 'STL', operand: stlDev.normalized });
      inStl = true;
      lastStlRungIndex = rung.rungIndex;

      if (rung.outputs.length === 0) {
        if (rung.condition !== null) {
          throw new CompileError(
            `步進階梯 [STL ${stlDev.normalized}] 有前置接點條件但缺少輸出線圈`,
            rung.rungIndex,
          );
        }
        continue;
      }
    } else if (rung.outputs.length === 0) {
      throw new CompileError(
        `第 ${rung.rungIndex} 條階梯（Rung）缺少任何輸出分支`,
        rung.rungIndex,
      );
    }

    // 省略接點直連左母線或步進副母線時，一律補 LD M8000（確保多輸出 MPS/MPP 堆疊非空）
    if (rung.condition === null) {
      raw.push({ rungIndex: rung.rungIndex, op: 'LD', operand: 'M8000' });
    } else {
      compileCondition(rung.condition, 'LD', rung.rungIndex, raw);
    }

    if (rung.outputs.length === 1) {
      const branch = rung.outputs[0];
      if (branch !== undefined) {
        if (branch.condition !== undefined) {
          compileCondition(branch.condition, 'AND', rung.rungIndex, raw);
        }
        compileOutput(branch.output, rung.rungIndex, raw);
      }
    } else {
      const lastIdx = rung.outputs.length - 1;
      for (let i = 0; i < rung.outputs.length; i += 1) {
        const branch = rung.outputs[i];
        if (branch === undefined) {
          continue;
        }
        if (i === 0) {
          raw.push({ rungIndex: rung.rungIndex, op: 'MPS' });
        } else if (i < lastIdx) {
          raw.push({ rungIndex: rung.rungIndex, op: 'MRD' });
        } else {
          raw.push({ rungIndex: rung.rungIndex, op: 'MPP' });
        }

        if (branch.condition !== undefined) {
          compileCondition(branch.condition, 'AND', rung.rungIndex, raw);
        }
        compileOutput(branch.output, rung.rungIndex, raw);
      }
    }
  }

  if (inStl) {
    throw new CompileError(
      '已開啟步進階梯圖區間（STL），請於步進流程末尾補上 RET 指令返回主母線',
      lastStlRungIndex,
    );
  }

  raw.push({
    rungIndex: program.rungs.length > 0 ? maxRungIndex + 1 : 0,
    op: 'END',
  });

  // FX3U 硬體規格驗證：單一階梯內巢狀 MPS 堆疊深度不可超過 11 層
  let curRung = -1;
  let mpsDepth = 0;
  for (const inst of raw) {
    if (inst.op === 'STL' || inst.op === 'RET' || inst.op === 'END' || inst.rungIndex !== curRung) {
      mpsDepth = 0;
      curRung = inst.rungIndex;
    }
    if (inst.op === 'MPS') {
      mpsDepth += 1;
      if (mpsDepth > 11) {
        throw new CompileError(
          `第 ${inst.rungIndex} 條階梯之 MPS 分支堆疊深度超過 FX3U 硬體上限（11 層）`,
          inst.rungIndex,
        );
      }
    } else if (inst.op === 'MPP' && mpsDepth > 0) {
      mpsDepth -= 1;
    }
  }

  return raw.map((inst, step): PlcInstruction => {
    const built: PlcInstruction = {
      step,
      rungIndex: inst.rungIndex,
      op: inst.op,
    };
    if (inst.operand !== undefined) built.operand = inst.operand;
    if (inst.preset !== undefined) built.preset = inst.preset;
    if (inst.presetOperand !== undefined) built.presetOperand = inst.presetOperand;
    if (inst.endOperand !== undefined) built.endOperand = inst.endOperand;
    if (inst.s1 !== undefined) built.s1 = inst.s1;
    if (inst.s2 !== undefined) built.s2 = inst.s2;
    if (inst.s3 !== undefined) built.s3 = inst.s3;
    if (inst.s4 !== undefined) built.s4 = inst.s4;
    if (inst.dirOperand !== undefined) built.dirOperand = inst.dirOperand;
    if (inst.is32Bit === true) built.is32Bit = true;
    return built;
  });
}

function formatCmpOpName(op: Opcode, is32Bit?: boolean): string {
  const [prefix, suffix] = op.split('_') as [string, string];
  const sym =
    suffix === 'EQ'
      ? '='
      : suffix === 'NE'
        ? '<>'
        : suffix === 'GT'
          ? '>'
          : suffix === 'GE'
            ? '>='
            : suffix === 'LT'
              ? '<'
              : '<=';
  return `${prefix}${is32Bit ? 'D' : ''}${sym}`;
}

/**
 * 將 PLC-DSL 指令陣列格式化為人類與 AI 可讀之文字指令表（例如 `0000 LD X0`）。
 */
export function formatDslToText(instructions: ReadonlyArray<PlcInstruction>): string {
  return instructions
    .map((inst) => {
      const stepStr = String(inst.step).padStart(4, '0');
      if (inst.op.includes('_')) {
        return [stepStr, formatCmpOpName(inst.op, inst.is32Bit), inst.s1 ?? '', inst.s2 ?? '']
          .filter(Boolean)
          .join(' ');
      }
      if (inst.op === 'CMP') {
        return [stepStr, 'CMP', inst.s1 ?? '', inst.s2 ?? '', inst.operand ?? '']
          .filter(Boolean)
          .join(' ');
      }
      if (inst.op === 'MOV' || inst.op === 'MOVP' || inst.op === 'DMOV' || inst.op === 'DMOVP') {
        return [stepStr, inst.op, inst.s1 ?? '', inst.operand ?? ''].filter(Boolean).join(' ');
      }
      if (
        inst.op === 'ADD' ||
        inst.op === 'ADDP' ||
        inst.op === 'DADD' ||
        inst.op === 'DADDP' ||
        inst.op === 'SUB' ||
        inst.op === 'SUBP' ||
        inst.op === 'DSUB' ||
        inst.op === 'DSUBP' ||
        inst.op === 'MUL' ||
        inst.op === 'MULP' ||
        inst.op === 'DMUL' ||
        inst.op === 'DMULP' ||
        inst.op === 'DIV' ||
        inst.op === 'DIVP' ||
        inst.op === 'DDIV' ||
        inst.op === 'DDIVP'
      ) {
        return [stepStr, inst.op, inst.s1 ?? '', inst.s2 ?? '', inst.operand ?? '']
          .filter(Boolean)
          .join(' ');
      }
      if (inst.op === 'DDRVI' || inst.op === 'DDRVA') {
        return [
          stepStr,
          inst.op,
          inst.s1 ?? '',
          inst.s2 ?? '',
          inst.operand ?? '',
          inst.dirOperand ?? '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      if (inst.op === 'DZRN') {
        return [
          stepStr,
          'DZRN',
          inst.s1 ?? '',
          inst.s2 ?? '',
          inst.dirOperand ?? '',
          inst.operand ?? '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      if (inst.op === 'DSW') {
        return [
          stepStr,
          'DSW',
          inst.s1 ?? '',
          inst.s2 ?? '',
          inst.operand ?? '',
          inst.preset !== undefined ? `K${inst.preset}` : '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      if (inst.op === 'ADPRW') {
        return [
          stepStr,
          'ADPRW',
          inst.s1 ?? '',
          inst.s2 ?? '',
          inst.s3 ?? '',
          inst.s4 ?? '',
          inst.operand ?? '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      const parts: string[] = [stepStr, inst.op];
      if (inst.operand !== undefined) parts.push(inst.operand);
      if (inst.endOperand !== undefined) parts.push(inst.endOperand);
      if (inst.presetOperand !== undefined) {
        parts.push(inst.presetOperand);
      } else if (inst.preset !== undefined) {
        parts.push(`K${inst.preset}`);
      }
      return parts.join(' ');
    })
    .join('\n');
}
