import {
  assertCmpSourceOperand,
  assertReadableBitOperand,
  assertValidPreset,
  assertWritableCoilOperand,
  expandCmpDestinations,
  expandZrstRange,
} from './devices.js';
import {
  CompileError,
  type ConditionNode,
  type LadderProgram,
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
  endOperand?: string;
  s1?: string;
  s2?: string;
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

      // mode === 'AND'：串聯內嵌串聯直接依序串接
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

      // mode === 'OR'：並聯內嵌並聯直接依序並聯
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
        ['Y', 'M', 'S', 'T', 'C', 'D'],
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
      const preset = assertValidPreset(output.preset, 'TMR', rungIndex);
      out.push({ rungIndex, op: 'TMR', operand: target.normalized, preset });
      return;
    }
    case 'COIL_CNT': {
      const target = assertWritableCoilOperand(output.operand, ['C'], 'CNT', rungIndex);
      const preset = assertValidPreset(output.preset, 'CNT', rungIndex);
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

  return raw.map((inst, step): PlcInstruction => {
    const built: PlcInstruction = {
      step,
      rungIndex: inst.rungIndex,
      op: inst.op,
    };
    if (inst.operand !== undefined) {
      built.operand = inst.operand;
    }
    if (inst.preset !== undefined) {
      built.preset = inst.preset;
    }
    if (inst.endOperand !== undefined) {
      built.endOperand = inst.endOperand;
    }
    if (inst.s1 !== undefined) {
      built.s1 = inst.s1;
    }
    if (inst.s2 !== undefined) {
      built.s2 = inst.s2;
    }
    return built;
  });
}

/**
 * 將 PLC-DSL 指令陣列格式化為人類與 AI 可讀之文字指令表（例如 `0000 LD X0`）。
 */
export function formatDslToText(instructions: ReadonlyArray<PlcInstruction>): string {
  return instructions
    .map((inst) => {
      const stepStr = String(inst.step).padStart(4, '0');
      const parts: string[] = [stepStr, inst.op];
      if (inst.op === 'CMP') {
        if (inst.s1 !== undefined) parts.push(inst.s1);
        if (inst.s2 !== undefined) parts.push(inst.s2);
        if (inst.operand !== undefined) parts.push(inst.operand);
        return parts.join(' ');
      }
      if (inst.operand !== undefined) {
        parts.push(inst.operand);
      }
      if (inst.endOperand !== undefined) {
        parts.push(inst.endOperand);
      }
      if (inst.preset !== undefined) {
        parts.push(`K${inst.preset}`);
      }
      return parts.join(' ');
    })
    .join('\n');
}
