import {
  assertReadableBitOperand,
  assertValidPreset,
  assertWritableCoilOperand,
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
  }
}

/**
 * 將結構化階梯圖 AST（LadderProgram）編譯為標準 PLC-DSL 線性指令陣列，
 * 並於結尾自動補發 END 指令。
 */
export function compileLadderToDsl(program: LadderProgram): PlcInstruction[] {
  const raw: RawInstruction[] = [];
  let maxRungIndex = 0;

  for (const rung of program.rungs) {
    if (rung.outputs.length === 0) {
      throw new CompileError(
        `第 ${rung.rungIndex} 條階梯（Rung）缺少任何輸出分支`,
        rung.rungIndex,
      );
    }

    maxRungIndex = Math.max(maxRungIndex, rung.rungIndex);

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
