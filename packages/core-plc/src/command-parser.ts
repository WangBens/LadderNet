import {
  assertCmpSourceOperand,
  assertDswBlockOperand,
  assertTimerPresetOperand,
  assertWordDestOperand,
  assertWordSourceOperand,
  expandCmpDestinations,
  HSC_COUNTERS,
  isValidOctalAddress,
  MAX_C,
  MAX_D_GENERAL,
  MAX_M_GENERAL,
  MAX_Z_GENERAL,
  parseDeviceAddress,
  resolvePositioningAxis,
  WRITABLE_SPECIAL_DATA_REGISTERS,
  WRITABLE_SPECIAL_RELAYS,
  type DeviceFamily,
  type ParsedDevice,
} from './devices.js';
import type { ContactCellNode } from './grid-types.js';
import type { CmpOperator, MathOperator, OutputNode } from './types.js';
import {
  filterCommandSuggestions,
  LADDER_COMMAND_CATALOG,
  SHORTHAND_DEVICE_TOKEN_RE,
  suggestOctalCorrection,
  type CommandPreviewHint,
  type FilterCommandOptions,
  type LadderCommandCatalogEntry,
  type LadderCommandCategory,
  type LadderCommandError,
  type LadderCommandErrorCode,
  type OutputCommandMnemonic,
  type ParallelContactMnemonic,
  type ParsedCommandPlacement,
  type ParsedLadderCommandResult,
  type SerialContactMnemonic,
} from './command-catalog.js';
import {
  describeCommandPreviewWithParser,
  formatCellSymbolToCommand,
} from './command-format.js';

export {
  filterCommandSuggestions,
  formatCellSymbolToCommand,
  LADDER_COMMAND_CATALOG,
  suggestOctalCorrection,
  type CommandPreviewHint,
  type FilterCommandOptions,
  type LadderCommandCatalogEntry,
  type LadderCommandCategory,
  type LadderCommandError,
  type LadderCommandErrorCode,
  type OutputCommandMnemonic,
  type ParallelContactMnemonic,
  type ParsedCommandPlacement,
  type ParsedLadderCommandResult,
  type SerialContactMnemonic,
};

const MAX_PRESET_K = 32767;

type AddressValidation =
  | { ok: true; device: ParsedDevice }
  | { ok: false; error: LadderCommandError };

function validateOperandToken(rawToken: string): AddressValidation {
  const upper = rawToken.toUpperCase();

  if (/^[XY][0-9]+$/.test(upper)) {
    if (!isValidOctalAddress(upper)) {
      const suggestion = suggestOctalCorrection(upper);
      if (suggestion !== null) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OCTAL_ADDRESS',
            message: `非法八進位位址 ${upper}（三菱 FX 的 X/Y 不可含 8 或 9，建議改為 ${suggestion}）`,
            badToken: rawToken,
            suggestion,
          },
        };
      }
      const prefix = upper[0] ?? 'X';
      return {
        ok: false,
        error: {
          code: 'INVALID_OCTAL_ADDRESS',
          message: `八進位位址 ${upper} 超出範圍（合法範圍：${prefix}0–${prefix}37）`,
          badToken: rawToken,
        },
      };
    }
  }

  const parsed = parseDeviceAddress(upper);
  if (parsed === null) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ADDRESS',
        message: `無效的軟元件位址：${upper}（支援 X0–X37、Y0–Y37、M0–M${MAX_M_GENERAL}、T0–T255、C0–C${MAX_C}/C253、S0–S599、D0–D${MAX_D_GENERAL}、Z0–Z${MAX_Z_GENERAL}）`,
        badToken: rawToken,
      },
    };
  }

  return { ok: true, device: parsed };
}

function validateWritableDevice(
  device: ParsedDevice,
  rawToken: string,
  allowedFamilies: ReadonlyArray<DeviceFamily>,
  opName: string,
): LadderCommandError | null {
  if (device.family === 'X') {
    return {
      code: 'READONLY_OR_UNSUPPORTED_TARGET',
      message: `輸入元件 ${device.normalized} 為外部唯讀接點，不可作為 ${opName} 輸出目標`,
      badToken: rawToken,
    };
  }
  if (device.isSpecial) {
    const allowedSpecialM =
      device.family === 'M' &&
      WRITABLE_SPECIAL_RELAYS.has(device.value) &&
      (opName === 'OUT' || opName === 'SET' || opName === 'RST');
    const allowedSpecialD =
      device.family === 'D' &&
      (device.value === 8340 ||
        device.value === 8350 ||
        WRITABLE_SPECIAL_DATA_REGISTERS.has(device.value)) &&
      opName === 'RST';
    if (!allowedSpecialM && !allowedSpecialD) {
      return {
        code: 'READONLY_OR_UNSUPPORTED_TARGET',
        message: `系統特殊軟元件 ${device.normalized} 為唯讀元件，不可作為 ${opName} 寫入目標`,
        badToken: rawToken,
      };
    }
  }
  if (!allowedFamilies.includes(device.family)) {
    return {
      code: 'READONLY_OR_UNSUPPORTED_TARGET',
      message: `指令 ${opName} 僅支援寫入 ${allowedFamilies.join(' / ')}，不可使用 ${device.normalized}`,
      badToken: rawToken,
    };
  }
  return null;
}

type PresetValidation =
  | { ok: true; preset: number }
  | { ok: false; error: LadderCommandError };

function parsePresetToken(
  rawToken: string,
  opName: 'TMR' | 'CNT',
  counterIndex?: number,
): PresetValidation {
  const upper = rawToken.toUpperCase();
  const maxVal =
    opName === 'CNT' && counterIndex !== undefined && HSC_COUNTERS.has(counterIndex)
      ? 2147483647
      : MAX_PRESET_K;
  const match = /^K?(-?[0-9]+)$/.exec(upper);
  if (!match || match[1] === undefined) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PRESET',
        message: `指令 ${opName} 的設定值 ${upper} 格式無效（請輸入如 K50 或 50，範圍 0–${maxVal}）`,
        badToken: rawToken,
      },
    };
  }
  const value = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(value) || value < 0 || value > maxVal) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PRESET',
        message: `指令 ${opName} 的常數設定值 ${upper} 超出範圍（必須為 K0–K${maxVal} 之整數）`,
        badToken: rawToken,
      },
    };
  }
  return { ok: true, preset: value };
}

const SERIAL_CONTACT_TYPE_MAP: Record<
  Exclude<SerialContactMnemonic, 'INV' | 'LD_CMP' | 'AND_CMP'>,
  'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN'
> = {
  LD: 'CONTACT_NO',
  AND: 'CONTACT_NO',
  LDI: 'CONTACT_NC',
  ANI: 'CONTACT_NC',
  LDP: 'CONTACT_PULSE_UP',
  ANDP: 'CONTACT_PULSE_UP',
  LDF: 'CONTACT_PULSE_DOWN',
  ANDF: 'CONTACT_PULSE_DOWN',
};

const PARALLEL_CONTACT_TYPE_MAP: Record<
  Exclude<ParallelContactMnemonic, 'OR_CMP'>,
  'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN'
> = {
  OR: 'CONTACT_NO',
  ORI: 'CONTACT_NC',
  ORP: 'CONTACT_PULSE_UP',
  ORF: 'CONTACT_PULSE_DOWN',
};

const CONTACT_CMP_CMD_RE = /^(LD|AND|OR)?(D)?(=|<>|>=|<=|>|<)$/;
const MOV_CMD_RE = /^(D)?MOV(P)?$/;
const MATH_CMD_RE = /^(D)?(ADD|SUB|MUL|DIV)(P)?$/;
const INC_CMD_RE = /^(D)?(INC|DEC)(P)?$/;

/**
 * 解析三菱 GX Works2 鍵盤直打指令文字（大小寫不拘、容忍多餘空白與全形空白）。
 * 支援所有接點指令、並聯接點、INV、OUT/OUT T/OUT C、TMR/CNT、SET/RST/PLS/PLF/ALTP/ZRST。
 */
export function parseLadderCommand(rawInput: string): ParsedLadderCommandResult {
  const cleaned = rawInput.replace(/\u3000/g, ' ').trim();
  if (cleaned === '') {
    return {
      ok: false,
      error: {
        code: 'EMPTY_INPUT',
        message: '請輸入三菱階梯圖指令（例如 LD X0、OR Y0、OUT T0 K50）',
      },
    };
  }

  const rawTokens = cleaned.split(/\s+/);
  const rawCmd = rawTokens[0]!;
  const cmd = rawCmd.toUpperCase();

  // 1. INV（無操作數）
  if (cmd === 'INV') {
    if (rawTokens.length > 1) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 INV 不需要操作數，請直接輸入 INV',
          badToken: rawTokens[1]!,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'CONTACT_SERIAL',
        mnemonic: 'INV',
        node: { type: 'INV' },
      },
      normalizedText: 'INV',
    };
  }

  // 1b. STL / RET（三菱 FX 步進階梯圖指令）
  if (cmd === 'STL') {
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 STL 缺少步進狀態元件位址（支援 S0–S599，例：STL S0）',
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 STL 僅接受 1 個步進狀態元件（例：STL S20）',
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    const writeErr = validateWritableDevice(addr.device, rawOp, ['S'], 'STL');
    if (writeErr !== null) return { ok: false, error: writeErr };
    return {
      ok: true,
      command: {
        kind: 'STL_HEADER',
        mnemonic: 'STL',
        operand: addr.device.normalized,
      },
      normalizedText: `STL ${addr.device.normalized}`,
    };
  }

  if (cmd === 'RET') {
    if (rawTokens.length > 1) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 RET 不需要操作數，請直接輸入 RET',
          badToken: rawTokens[1]!,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'STL_RET',
        mnemonic: 'RET',
      },
      normalizedText: 'RET',
    };
  }

  // 1c. Phase 5.1：16/32 位元接點比較（LD=/LD<>/LDD<>/AND=/OR=/= Z0 K0 等）
  const cmpContactMatch = CONTACT_CMP_CMD_RE.exec(cmd);
  if (cmpContactMatch !== null) {
    const modePrefix = (cmpContactMatch[1] ?? 'LD') as 'LD' | 'AND' | 'OR';
    const is32Bit = cmpContactMatch[2] === 'D';
    const cmpOp = cmpContactMatch[3] as CmpOperator;
    if (rawTokens.length < 3) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `比較接點 ${cmd} 需要 2 個來源操作數（例：${cmd} Z0 K0）`,
        },
      };
    }
    if (rawTokens.length > 3) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `比較接點 ${cmd} 僅接受 2 個來源操作數`,
          badToken: rawTokens[3]!,
        },
      };
    }
    try {
      const s1 = assertWordSourceOperand(rawTokens[1]!, is32Bit, cmd);
      const s2 = assertWordSourceOperand(rawTokens[2]!, is32Bit, cmd);
      const node: ContactCellNode = {
        type: 'CONTACT_CMP',
        op: cmpOp,
        s1: s1.normalized,
        s2: s2.normalized,
        ...(is32Bit ? { is32Bit: true } : {}),
      };
      const normalizedOp = `${modePrefix}${is32Bit ? 'D' : ''}${cmpOp}`;
      return {
        ok: true,
        command:
          modePrefix === 'OR'
            ? { kind: 'CONTACT_PARALLEL', mnemonic: 'OR_CMP', node }
            : {
                kind: 'CONTACT_SERIAL',
                mnemonic: modePrefix === 'AND' ? 'AND_CMP' : 'LD_CMP',
                node,
              },
        normalizedText: `${normalizedOp} ${s1.normalized} ${s2.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[1]!,
        },
      };
    }
  }

  // 2. 串聯／載入接點（LD/LDI/AND/ANI/LDP/LDF/ANDP/ANDF）
  if (cmd in SERIAL_CONTACT_TYPE_MAP) {
    const mnemonic = cmd as Exclude<SerialContactMnemonic, 'INV' | 'LD_CMP' | 'AND_CMP'>;
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${mnemonic} 缺少軟元件位址（例：${mnemonic} X0）`,
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${mnemonic} 僅接受 1 個軟元件操作數`,
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    if (addr.device.family === 'D' || addr.device.family === 'Z') {
      return {
        ok: false,
        error: {
          code: 'READONLY_OR_UNSUPPORTED_TARGET',
          message: `暫存器 ${addr.device.normalized}（D / Z）不可作為位元接點，請改用 X / Y / M / T / C / S`,
          badToken: rawOp,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'CONTACT_SERIAL',
        mnemonic,
        node: {
          type: SERIAL_CONTACT_TYPE_MAP[mnemonic],
          operand: addr.device.normalized,
        },
      },
      normalizedText: `${mnemonic} ${addr.device.normalized}`,
    };
  }

  // 3. 並聯接點（OR/ORI/ORP/ORF）
  if (cmd in PARALLEL_CONTACT_TYPE_MAP) {
    const mnemonic = cmd as Exclude<ParallelContactMnemonic, 'OR_CMP'>;
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${mnemonic} 缺少軟元件位址（例：${mnemonic} Y0）`,
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${mnemonic} 僅接受 1 個軟元件操作數`,
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    if (addr.device.family === 'D' || addr.device.family === 'Z') {
      return {
        ok: false,
        error: {
          code: 'READONLY_OR_UNSUPPORTED_TARGET',
          message: `暫存器 ${addr.device.normalized}（D / Z）不可作為位元接點，請改用 X / Y / M / T / C / S`,
          badToken: rawOp,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'CONTACT_PARALLEL',
        mnemonic,
        node: {
          type: PARALLEL_CONTACT_TYPE_MAP[mnemonic],
          operand: addr.device.normalized,
        },
      },
      normalizedText: `${mnemonic} ${addr.device.normalized}`,
    };
  }

  // 4. OUT（智慧派發：OUT Y0/M1/S0 -> COIL_OUT；OUT T0 K50 -> COIL_TMR；OUT C0 K3 -> COIL_CNT）
  if (cmd === 'OUT') {
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 OUT 缺少目標軟元件（例：OUT Y0、OUT T0 K50、OUT C0 K3）',
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;

    if (addr.device.family === 'T') {
      if (rawTokens.length < 3) {
        return {
          ok: false,
          error: {
            code: 'MISSING_OPERAND',
            message: `計時器指令 OUT ${addr.device.normalized} 缺少時間設定值（例：OUT ${addr.device.normalized} K50）`,
          },
        };
      }
      if (rawTokens.length > 3) {
        return {
          ok: false,
          error: {
            code: 'TOO_MANY_OPERANDS',
            message: '計時器指令參數過多，標準格式為 OUT T0 K50',
            badToken: rawTokens[3]!,
          },
        };
      }
      if (/^[DZ][0-9]+$/i.test(rawTokens[2]!)) {
        try {
          const reg = assertTimerPresetOperand(rawTokens[2]!);
          return {
            ok: true,
            command: {
              kind: 'OUTPUT',
              mnemonic: 'TMR',
              node: {
                type: 'COIL_TMR',
                operand: addr.device.normalized,
                preset: 0,
                presetOperand: reg.normalized,
              },
            },
            normalizedText: `OUT ${addr.device.normalized} ${reg.normalized}`,
          };
        } catch (err) {
          return {
            ok: false,
            error: {
              code: 'INVALID_ADDRESS',
              message: err instanceof Error ? err.message : String(err),
              badToken: rawTokens[2]!,
            },
          };
        }
      }
      const preset = parsePresetToken(rawTokens[2]!, 'TMR');
      if (!preset.ok) return preset;
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'TMR',
          node: {
            type: 'COIL_TMR',
            operand: addr.device.normalized,
            preset: preset.preset,
          },
        },
        normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
      };
    }

    if (addr.device.family === 'C') {
      if (rawTokens.length < 3) {
        return {
          ok: false,
          error: {
            code: 'MISSING_OPERAND',
            message: `計數器指令 OUT ${addr.device.normalized} 缺少計數設定值（例：OUT ${addr.device.normalized} K3）`,
          },
        };
      }
      if (rawTokens.length > 3) {
        return {
          ok: false,
          error: {
            code: 'TOO_MANY_OPERANDS',
            message: '計數器指令參數過多，標準格式為 OUT C0 K3',
            badToken: rawTokens[3]!,
          },
        };
      }
      const preset = parsePresetToken(rawTokens[2]!, 'CNT', addr.device.value);
      if (!preset.ok) return preset;
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'CNT',
          node: {
            type: 'COIL_CNT',
            operand: addr.device.normalized,
            preset: preset.preset,
          },
        },
        normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
      };
    }

    const writeErr = validateWritableDevice(addr.device, rawOp, ['Y', 'M', 'S'], 'OUT');
    if (writeErr !== null) return { ok: false, error: writeErr };
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `線圈指令 OUT ${addr.device.normalized} 不需要設定值（僅 OUT T / OUT C 支援常數 K）`,
          badToken: rawTokens[2]!,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: 'OUT',
        node: { type: 'COIL_OUT', operand: addr.device.normalized },
      },
      normalizedText: `OUT ${addr.device.normalized}`,
    };
  }

  // 5. TMR / CNT 別名
  if (cmd === 'TMR' || cmd === 'CNT') {
    const isTmr = cmd === 'TMR';
    const expectedFamily: DeviceFamily = isTmr ? 'T' : 'C';
    const example = isTmr ? 'TMR T0 K50' : 'CNT C0 K3';

    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${cmd} 缺少軟元件與設定值（例：${example}）`,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    const writeErr = validateWritableDevice(addr.device, rawOp, [expectedFamily], cmd);
    if (writeErr !== null) return { ok: false, error: writeErr };

    if (rawTokens.length < 3) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${cmd} ${addr.device.normalized} 缺少常數設定值 K（例：${example}）`,
        },
      };
    }
    if (rawTokens.length > 3) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 參數過多，標準格式為 ${example}`,
          badToken: rawTokens[3]!,
        },
      };
    }
    if (isTmr && /^[DZ][0-9]+$/i.test(rawTokens[2]!)) {
      try {
        const reg = assertTimerPresetOperand(rawTokens[2]!);
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'TMR',
            node: {
              type: 'COIL_TMR',
              operand: addr.device.normalized,
              preset: 0,
              presetOperand: reg.normalized,
            },
          },
          normalizedText: `TMR ${addr.device.normalized} ${reg.normalized}`,
        };
      } catch (err) {
        return {
          ok: false,
          error: {
            code: 'INVALID_ADDRESS',
            message: err instanceof Error ? err.message : String(err),
            badToken: rawTokens[2]!,
          },
        };
      }
    }
    const preset = parsePresetToken(
      rawTokens[2]!,
      cmd,
      isTmr ? undefined : addr.device.value,
    );
    if (!preset.ok) return preset;

    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: cmd,
        node: isTmr
          ? { type: 'COIL_TMR', operand: addr.device.normalized, preset: preset.preset }
          : { type: 'COIL_CNT', operand: addr.device.normalized, preset: preset.preset },
      },
      normalizedText: `${cmd} ${addr.device.normalized} K${preset.preset}`,
    };
  }

  // 6. 單操作數應用指令（SET / RST / PLS / PLF / ALTP）
  if (
    cmd === 'SET' ||
    cmd === 'RST' ||
    cmd === 'PLS' ||
    cmd === 'PLF' ||
    cmd === 'ALTP'
  ) {
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${cmd} 缺少目標軟元件（例：${cmd} ${cmd === 'RST' ? 'C0' : 'M0'}）`,
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 僅接受 1 個目標軟元件`,
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;

    const allowed: ReadonlyArray<DeviceFamily> =
      cmd === 'RST'
        ? ['Y', 'M', 'S', 'T', 'C', 'D', 'Z']
        : cmd === 'PLS' || cmd === 'PLF'
          ? ['Y', 'M']
          : ['Y', 'M', 'S'];

    const writeErr = validateWritableDevice(addr.device, rawOp, allowed, cmd);
    if (writeErr !== null) return { ok: false, error: writeErr };

    const nodeTypeMap = {
      SET: 'COIL_SET',
      RST: 'COIL_RST',
      PLS: 'COIL_PLS',
      PLF: 'COIL_PLF',
      ALTP: 'COIL_ALTP',
    } as const;

    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: cmd,
        node: {
          type: nodeTypeMap[cmd],
          operand: addr.device.normalized,
        },
      },
      normalizedText: `${cmd} ${addr.device.normalized}`,
    };
  }

  // 7. 雙操作數區間復位（ZRST）
  if (cmd === 'ZRST') {
    if (rawTokens.length < 3) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 ZRST 需要起始與結束兩個同類型軟元件（例：ZRST M0 M20）',
        },
      };
    }
    if (rawTokens.length > 3) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 ZRST 僅接受 2 個操作數（起始與結束軟元件）',
          badToken: rawTokens[3]!,
        },
      };
    }
    const rawStart = rawTokens[1]!;
    const rawEnd = rawTokens[2]!;
    const startAddr = validateOperandToken(rawStart);
    if (!startAddr.ok) return startAddr;
    const endAddr = validateOperandToken(rawEnd);
    if (!endAddr.ok) return endAddr;

    const allowedZrst: ReadonlyArray<DeviceFamily> = ['Y', 'M', 'S', 'T', 'C', 'D', 'Z'];
    const startErr = validateWritableDevice(startAddr.device, rawStart, allowedZrst, 'ZRST');
    if (startErr !== null) return { ok: false, error: startErr };
    const endErr = validateWritableDevice(endAddr.device, rawEnd, allowedZrst, 'ZRST');
    if (endErr !== null) return { ok: false, error: endErr };

    if (startAddr.device.family !== endAddr.device.family) {
      return {
        ok: false,
        error: {
          code: 'INVALID_RANGE',
          message: `ZRST 起始元件 ${startAddr.device.normalized} 與結束元件 ${endAddr.device.normalized} 類型必須一致`,
          badToken: rawEnd,
        },
      };
    }
    if (startAddr.device.value > endAddr.device.value) {
      return {
        ok: false,
        error: {
          code: 'INVALID_RANGE',
          message: `ZRST 起始位址 ${startAddr.device.normalized} 不可大於結束位址 ${endAddr.device.normalized}`,
          badToken: rawEnd,
        },
      };
    }
    if (
      startAddr.device.family === 'C' &&
      (HSC_COUNTERS.has(startAddr.device.value) ||
        HSC_COUNTERS.has(endAddr.device.value)) &&
      startAddr.device.value !== endAddr.device.value
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_RANGE',
          message: `ZRST 不可跨越一般計數器（C0–C${MAX_C}）與高速計數器（C253）區間：${startAddr.device.normalized}..${endAddr.device.normalized}`,
          badToken: rawEnd,
        },
      };
    }

    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: 'ZRST',
        node: {
          type: 'COIL_ZRST',
          start: startAddr.device.normalized,
          end: endAddr.device.normalized,
        },
      },
      normalizedText: `ZRST ${startAddr.device.normalized} ${endAddr.device.normalized}`,
    };
  }

  // 7b. 三操作數數值比較指令（CMP S1 S2 D，FNC 10）
  if (cmd === 'CMP') {
    if (rawTokens.length < 4) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 CMP 需要 3 個操作數：來源 1、來源 2 與起始目標位元（例：CMP K1 C0 M10）',
        },
      };
    }
    if (rawTokens.length > 4) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 CMP 僅接受 3 個操作數（例：CMP K1 C0 M10）',
          badToken: rawTokens[4]!,
        },
      };
    }
    try {
      const s1 = assertCmpSourceOperand(rawTokens[1]!);
      const s2 = assertCmpSourceOperand(rawTokens[2]!);
      const [d0] = expandCmpDestinations(rawTokens[3]!);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'CMP',
          node: {
            type: 'COIL_CMP',
            s1: s1.normalized,
            s2: s2.normalized,
            dest: d0.normalized,
          },
        },
        normalizedText: `CMP ${s1.normalized} ${s2.normalized} ${d0.normalized}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: msg,
          badToken: rawTokens[3]!,
        },
      };
    }
  }

  // 7c. Phase 5.1：MOV / MOVP / DMOV / DMOVP
  const movMatch = MOV_CMD_RE.exec(cmd);
  if (movMatch !== null) {
    const is32Bit = movMatch[1] === 'D';
    const pulse = movMatch[2] === 'P';
    if (rawTokens.length !== 3) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 3 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 需要 2 個操作數：來源與目標（例：${cmd} K0 Z0）`,
        },
      };
    }
    try {
      const s = assertWordSourceOperand(rawTokens[1]!, is32Bit, cmd);
      const d = assertWordDestOperand(rawTokens[2]!, is32Bit ? 2 : 1, cmd);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'MOV',
          node: {
            type: 'COIL_MOV',
            ...(is32Bit ? { is32Bit: true } : {}),
            ...(pulse ? { pulse: true } : {}),
            s: s.normalized,
            d: d.normalized,
          },
        },
        normalizedText: `${cmd} ${s.normalized} ${d.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[2]!,
        },
      };
    }
  }

  // 7d. Phase 5.1：ADD / SUB / MUL / DIV（含 32-bit D 與脈衝 P）
  const mathMatch = MATH_CMD_RE.exec(cmd);
  if (mathMatch !== null) {
    const is32Bit = mathMatch[1] === 'D';
    const mathOp = mathMatch[2] as MathOperator;
    const pulse = mathMatch[3] === 'P';
    if (rawTokens.length !== 4) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 4 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 需要 3 個操作數：來源 1、來源 2 與目標（例：${cmd} D121 K20 D12）`,
        },
      };
    }
    try {
      const s1 = assertWordSourceOperand(rawTokens[1]!, is32Bit, cmd);
      const s2 = assertWordSourceOperand(rawTokens[2]!, is32Bit, cmd);
      const wordsNeeded: 1 | 2 | 4 =
        mathOp === 'MUL' || mathOp === 'DIV' ? (is32Bit ? 4 : 2) : is32Bit ? 2 : 1;
      const d = assertWordDestOperand(rawTokens[3]!, wordsNeeded, cmd);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'MATH',
          node: {
            type: 'COIL_MATH',
            op: mathOp,
            ...(is32Bit ? { is32Bit: true } : {}),
            ...(pulse ? { pulse: true } : {}),
            s1: s1.normalized,
            s2: s2.normalized,
            d: d.normalized,
          },
        },
        normalizedText: `${cmd} ${s1.normalized} ${s2.normalized} ${d.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[3]!,
        },
      };
    }
  }

  // 7e. Phase 5.1：INC / INCP / DEC / DECP
  const incMatch = INC_CMD_RE.exec(cmd);
  if (incMatch !== null) {
    const is32Bit = incMatch[1] === 'D';
    const incOp = incMatch[2] as 'INC' | 'DEC';
    const pulse = incMatch[3] === 'P';
    if (rawTokens.length !== 2) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 2 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 需要 1 個目標暫存器（例：${cmd} Z0）`,
        },
      };
    }
    try {
      const d = assertWordDestOperand(rawTokens[1]!, is32Bit ? 2 : 1, cmd);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'INC',
          node: {
            type: 'COIL_INC',
            op: incOp,
            ...(is32Bit ? { is32Bit: true } : {}),
            ...(pulse ? { pulse: true } : {}),
            operand: d.normalized,
          },
        },
        normalizedText: `${cmd} ${d.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[1]!,
        },
      };
    }
  }

  // 7f. Phase 5.1：定位指令 DDRVI / DDRVA / DZRN（5 詞元）
  if (cmd === 'DDRVI' || cmd === 'DDRVA' || cmd === 'DZRN') {
    if (rawTokens.length !== 5) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 5 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message:
            cmd === 'DZRN'
              ? '指令 DZRN 需要 4 個操作數：復歸頻率、爬行頻率、原點 DOG 與脈波輸出（例：DZRN K5000 K333 X2 Y1）'
              : `指令 ${cmd} 需要 4 個操作數：脈波數、頻率、脈波輸出與方向輸出（例：${cmd} D12 D10 Y1 Y5）`,
        },
      };
    }
    try {
      const s1 = assertWordSourceOperand(rawTokens[1]!, true, cmd);
      const s2 = assertWordSourceOperand(rawTokens[2]!, true, cmd);
      if (cmd === 'DZRN') {
        const dogAddr = validateOperandToken(rawTokens[3]!);
        if (!dogAddr.ok) return dogAddr;
        const { device: pulseDev } = resolvePositioningAxis(rawTokens[4]!, 'DZRN');
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'POS',
            node: {
              type: 'COIL_POS',
              mode: 'DZRN',
              s1: s1.normalized,
              s2: s2.normalized,
              dogIn: dogAddr.device.normalized,
              pulseOut: pulseDev.normalized,
            },
          },
          normalizedText: `DZRN ${s1.normalized} ${s2.normalized} ${dogAddr.device.normalized} ${pulseDev.normalized}`,
        };
      }
      const { device: pulseDev } = resolvePositioningAxis(rawTokens[3]!, cmd);
      const dirAddr = validateOperandToken(rawTokens[4]!);
      if (!dirAddr.ok) return dirAddr;
      const dirErr = validateWritableDevice(dirAddr.device, rawTokens[4]!, ['Y'], cmd);
      if (dirErr !== null) return { ok: false, error: dirErr };
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'POS',
          node: {
            type: 'COIL_POS',
            mode: cmd,
            s1: s1.normalized,
            s2: s2.normalized,
            pulseOut: pulseDev.normalized,
            dirOut: dirAddr.device.normalized,
          },
        },
        normalizedText: `${cmd} ${s1.normalized} ${s2.normalized} ${pulseDev.normalized} ${dirAddr.device.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[3]!,
        },
      };
    }
  }

  // 7g. Phase 6.1：指撥開關讀取 DSW（5 詞元：DSW X14 Y10 D0 K1）
  if (cmd === 'DSW') {
    if (rawTokens.length !== 5) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 5 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: '指令 DSW 需要 4 個操作數：X 起始、Y 選位起始、目標暫存器與組數 K1/K2（例：DSW X14 Y10 D0 K1）',
        },
      };
    }
    try {
      const inStart = assertDswBlockOperand(rawTokens[1]!, 'X');
      const strobeStart = assertDswBlockOperand(rawTokens[2]!, 'Y');
      const groupMatch = /^K?([12])$/i.exec(rawTokens[4]!.trim());
      if (!groupMatch || groupMatch[1] === undefined) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PRESET',
            message: `指令 DSW 組數僅支援 K1（4 位數）或 K2（8 位數），收到：${rawTokens[4]!}`,
            badToken: rawTokens[4]!,
          },
        };
      }
      const groups: 1 | 2 = groupMatch[1] === '2' ? 2 : 1;
      const dest = assertWordDestOperand(rawTokens[3]!, groups === 2 ? 2 : 1, 'DSW');
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'DSW',
          node: {
            type: 'COIL_DSW',
            inputStart: inStart.normalized,
            strobeStart: strobeStart.normalized,
            dest: dest.normalized,
            groups,
          },
        },
        normalizedText: `DSW ${inStart.normalized} ${strobeStart.normalized} ${dest.normalized} K${groups}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[1]!,
        },
      };
    }
  }

  // 7h. Phase 6.1：MODBUS RTU 主站讀寫 ADPRW（6 詞元：ADPRW H1 H3 K2306 H2 D100）
  if (cmd === 'ADPRW') {
    if (rawTokens.length !== 6) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 6 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message:
            '指令 ADPRW 需要 5 個操作數：站號、指令碼、MODBUS 位址、元件數與目的暫存器（例：ADPRW H1 H3 K2306 H2 D100）',
        },
      };
    }
    try {
      const station = assertWordSourceOperand(rawTokens[1]!, false, 'ADPRW');
      const funcCode = assertWordSourceOperand(rawTokens[2]!, false, 'ADPRW');
      const modbusAddr = assertWordSourceOperand(rawTokens[3]!, false, 'ADPRW');
      const count = assertWordSourceOperand(rawTokens[4]!, false, 'ADPRW');
      const dest = assertWordDestOperand(rawTokens[5]!, 1, 'ADPRW');
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'ADPRW',
          node: {
            type: 'COIL_ADPRW',
            station: station.normalized,
            funcCode: funcCode.normalized,
            modbusAddr: modbusAddr.normalized,
            count: count.normalized,
            dest: dest.normalized,
          },
        },
        normalizedText: `ADPRW ${station.normalized} ${funcCode.normalized} ${modbusAddr.normalized} ${count.normalized} ${dest.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[5]!,
        },
      };
    }
  }

  // 8. Phase 2.8.5：省略指令名之軟元件簡寫（x0/t0/c0/m0/m8013/s0 -> 常開接點；y0 -> 輸出線圈；t0 k50 / t11 d136 / c0 k3 -> 計時／計數線圈）
  if (SHORTHAND_DEVICE_TOKEN_RE.test(cmd)) {
    const addr = validateOperandToken(rawCmd);
    if (!addr.ok) return addr;

    if (addr.device.family === 'D' || addr.device.family === 'Z') {
      return {
        ok: false,
        error: {
          code: 'READONLY_OR_UNSUPPORTED_TARGET',
          message: `暫存器 ${addr.device.normalized}（D / Z）不可作為位元接點或輸出線圈，請改用 X / Y / M / T / C / S`,
          badToken: rawCmd,
        },
      };
    }

    if (rawTokens.length === 2) {
      if (addr.device.family === 'T') {
        if (/^[DZ][0-9]+$/i.test(rawTokens[1]!)) {
          try {
            const reg = assertTimerPresetOperand(rawTokens[1]!);
            return {
              ok: true,
              command: {
                kind: 'OUTPUT',
                mnemonic: 'TMR',
                node: {
                  type: 'COIL_TMR',
                  operand: addr.device.normalized,
                  preset: 0,
                  presetOperand: reg.normalized,
                },
              },
              normalizedText: `OUT ${addr.device.normalized} ${reg.normalized}`,
            };
          } catch (err) {
            return {
              ok: false,
              error: {
                code: 'INVALID_ADDRESS',
                message: err instanceof Error ? err.message : String(err),
                badToken: rawTokens[1]!,
              },
            };
          }
        }
        const preset = parsePresetToken(rawTokens[1]!, 'TMR');
        if (!preset.ok) return preset;
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'TMR',
            node: {
              type: 'COIL_TMR',
              operand: addr.device.normalized,
              preset: preset.preset,
            },
          },
          normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
        };
      }
      if (addr.device.family === 'C') {
        const preset = parsePresetToken(rawTokens[1]!, 'CNT', addr.device.value);
        if (!preset.ok) return preset;
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'CNT',
            node: {
              type: 'COIL_CNT',
              operand: addr.device.normalized,
              preset: preset.preset,
            },
          },
          normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
        };
      }
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `簡寫 ${addr.device.normalized} 不需要額外參數（僅 T / C 簡寫支援常數設定值，例：t0 k50、c0 k3）`,
          badToken: rawTokens[1]!,
        },
      };
    }

    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '簡寫輸入參數過多（接點如 x0、線圈如 y0、計時／計數器如 t0 k50 / c0 k3）',
          badToken: rawTokens[2]!,
        },
      };
    }

    if (addr.device.family === 'Y') {
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'OUT',
          node: { type: 'COIL_OUT', operand: addr.device.normalized },
        },
        normalizedText: `OUT ${addr.device.normalized}`,
      };
    }

    return {
      ok: true,
      command: {
        kind: 'CONTACT_SERIAL',
        mnemonic: 'LD',
        node: { type: 'CONTACT_NO', operand: addr.device.normalized },
      },
      normalizedText: `LD ${addr.device.normalized}`,
    };
  }

  return {
    ok: false,
    error: {
      code: 'UNKNOWN_COMMAND',
      message: `不支援的指令「${cmd}」（支援 LD/LDI/AND/ANI/OR/ORI/LDP/LDF/ANDP/ANDF/ORP/ORF/INV/OUT/TMR/CNT/SET/RST/PLS/PLF/ALTP/ZRST/STL/RET，或直接簡寫 x0、y0、t0 k50、c0 k3）`,
      badToken: rawCmd,
    },
  };
}

/**
 * 為浮動指令條產生即時動態預覽提示（委派至 command-format.ts）。
 */
export function describeCommandPreview(rawInput: string): CommandPreviewHint | null {
  return describeCommandPreviewWithParser(rawInput, parseLadderCommand);
}
