import { expandCmpDestinations, getTimerSpec, MAX_M_GENERAL } from './devices.js';
import type { GridCellSymbol } from './grid-types.js';
import {
  SHORTHAND_DEVICE_TOKEN_RE,
  type CommandPreviewHint,
  type ParsedLadderCommandResult,
} from './command-catalog.js';

/**
 * 為浮動指令條產生即時動態預覽提示（由 command-parser.ts 注入 parseLadderCommand 避免循環依賴）。
 */
export function describeCommandPreviewWithParser(
  rawInput: string,
  parseFn: (raw: string) => ParsedLadderCommandResult,
): CommandPreviewHint | null {
  const cleaned = rawInput.replace(/\u3000/g, ' ').trim();
  if (cleaned === '') return null;

  const upper = cleaned.toUpperCase();
  if (upper === 'X') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '直接輸入 X0–X37（例：x0）→ 常開接點',
    };
  }
  if (upper === 'Y') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '直接輸入 Y0–Y37（例：y0）→ 輸出線圈 (Y)；作接點請輸入 ld y0 / or y0',
    };
  }
  if (upper === 'M') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: `直接輸入 M0–M${MAX_M_GENERAL} / M8013 → 常開接點；作線圈請輸入 out m100`,
    };
  }
  if (upper === 'T') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '輸入 t250 → 接點；輸入 t250 k50 → 100ms 積算計時器 [TMR T250 K50]（5.0s）',
    };
  }
  if (upper === 'C') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '輸入 c0 → 計數器常開接點；輸入 c0 k3 → 計數器 [CNT C0 K3]',
    };
  }

  const parsed = parseFn(cleaned);
  if (!parsed.ok) return null;

  const firstTok = upper.split(/\s+/)[0] ?? '';
  const isShorthand = SHORTHAND_DEVICE_TOKEN_RE.test(firstTok);
  const cmd = parsed.command;

  if (cmd.kind === 'STL_HEADER') {
    return {
      kind: 'READY',
      badge: '步進起點',
      text: `Enter → 步進狀態接點 [STL ${cmd.operand}]`,
    };
  }
  if (cmd.kind === 'STL_RET') {
    return {
      kind: 'READY',
      badge: '步進結束',
      text: 'Enter → 結束步進區間 [RET]',
    };
  }
  if (cmd.kind === 'CONTACT_SERIAL') {
    const node = cmd.node;
    if (node.type === 'INV') {
      return { kind: 'READY', badge: '邏輯反相', text: 'Enter → 運算反相 ─╱─ (INV)' };
    }
    if (node.type === 'CONTACT_CMP') {
      const op = `${node.is32Bit === true ? 'D' : ''}${node.op}`;
      return {
        kind: 'READY',
        badge: '比較接點',
        text: `Enter → 比較接點 [${op} ${node.s1} ${node.s2}]`,
      };
    }
    if (node.type === 'CONTACT_NO') {
      if (isShorthand && node.operand.startsWith('T')) {
        return {
          kind: 'READY',
          badge: '計時接點',
          text: `Enter → 常開接點 ${node.operand}（加輸入 K50 可改建計時器線圈）`,
        };
      }
      if (isShorthand && node.operand.startsWith('C')) {
        return {
          kind: 'READY',
          badge: '計數接點',
          text: `Enter → 常開接點 ${node.operand}（加輸入 K3 可改建計數器線圈）`,
        };
      }
      return { kind: 'READY', badge: '常開接點', text: `Enter → 常開接點 ${node.operand}` };
    }
    if (node.type === 'CONTACT_NC') {
      return { kind: 'READY', badge: '常閉接點', text: `Enter → 常閉接點 /${node.operand}` };
    }
    if (node.type === 'CONTACT_PULSE_UP') {
      return { kind: 'READY', badge: '上升沿', text: `Enter → 上升沿接點 ↑${node.operand}` };
    }
    return { kind: 'READY', badge: '下降沿', text: `Enter → 下降沿接點 ↓${node.operand}` };
  }

  if (cmd.kind === 'CONTACT_PARALLEL') {
    const node = cmd.node;
    if (node.type === 'CONTACT_NO') {
      return { kind: 'READY', badge: '並聯常開', text: `Enter → 並聯常開接點 ${node.operand}` };
    }
    if (node.type === 'CONTACT_NC') {
      return { kind: 'READY', badge: '並聯常閉', text: `Enter → 並聯常閉接點 /${node.operand}` };
    }
    if (node.type === 'CONTACT_PULSE_UP') {
      return { kind: 'READY', badge: '並聯上升沿', text: `Enter → 並聯上升沿接點 ↑${node.operand}` };
    }
    if (node.type === 'CONTACT_PULSE_DOWN') {
      return { kind: 'READY', badge: '並聯下降沿', text: `Enter → 並聯下降沿接點 ↓${node.operand}` };
    }
    if (node.type === 'CONTACT_CMP') {
      const op = `${node.is32Bit === true ? 'D' : ''}${node.op}`;
      return {
        kind: 'READY',
        badge: '並聯比較',
        text: `Enter → 並聯比較接點 [${op} ${node.s1} ${node.s2}]`,
      };
    }
    return null;
  }

  const out = cmd.node;
  switch (out.type) {
    case 'COIL_OUT':
      return {
        kind: 'READY',
        badge: '輸出線圈',
        text:
          isShorthand && out.operand.startsWith('Y')
            ? `Enter → 輸出線圈 (${out.operand})（作接點請打 ld ${out.operand.toLowerCase()} / or ${out.operand.toLowerCase()}）`
            : `Enter → 輸出線圈 (${out.operand})`,
      };
    case 'COIL_TMR': {
      if (out.presetOperand !== undefined) {
        return {
          kind: 'READY',
          badge: '動態計時器',
          text: `Enter → 動態計時器 [OUT ${out.operand} ${out.presetOperand}]（設定值讀自 ${out.presetOperand}）`,
        };
      }
      const idx = Number.parseInt(out.operand.slice(1), 10);
      const spec = getTimerSpec(Number.isNaN(idx) ? 0 : idx);
      const sec = (out.preset * spec.unitMs) / 1000;
      const secText =
        spec.unitMs === 1
          ? `${sec.toFixed(3)}s`
          : spec.unitMs === 10
            ? `${sec.toFixed(2)}s`
            : `${sec.toFixed(1)}s`;
      return {
        kind: 'READY',
        badge: spec.retentive ? '積算計時器' : '計時器',
        text: `Enter → ${spec.retentive ? '積算計時器' : '計時器'} [TMR ${out.operand} K${out.preset}]（${secText}，${spec.unitMs}ms 基準）`,
      };
    }
    case 'COIL_CNT':
      return {
        kind: 'READY',
        badge: '計數器',
        text: `Enter → 計數器 [CNT ${out.operand} K${out.preset}]`,
      };
    case 'COIL_SET':
      return { kind: 'READY', badge: '置位', text: `Enter → 鎖定置位 [SET ${out.operand}]` };
    case 'COIL_RST':
      return { kind: 'READY', badge: '復位', text: `Enter → 復位清除 [RST ${out.operand}]` };
    case 'COIL_PLS':
      return { kind: 'READY', badge: '上升脈波', text: `Enter → 單週期脈波 [PLS ${out.operand}]` };
    case 'COIL_PLF':
      return { kind: 'READY', badge: '下降脈波', text: `Enter → 單週期脈波 [PLF ${out.operand}]` };
    case 'COIL_ALTP':
      return { kind: 'READY', badge: '交替輸出', text: `Enter → 單鈕交替 [ALTP ${out.operand}]` };
    case 'COIL_ZRST':
      return {
        kind: 'READY',
        badge: '區間復位',
        text: `Enter → 區間復位 [ZRST ${out.start} ${out.end}]`,
      };
    case 'COIL_CMP': {
      let detail = '';
      try {
        const [d0, d1, d2] = expandCmpDestinations(out.dest);
        detail = `（${d0.normalized}:> ${d1.normalized}:= ${d2.normalized}:<）`;
      } catch {
        detail = '';
      }
      return {
        kind: 'READY',
        badge: '數值比較',
        text: `Enter → 比較指令 [CMP ${out.s1} ${out.s2} ${out.dest}]${detail}`,
      };
    }
    case 'COIL_MOV': {
      const op = `${out.is32Bit === true ? 'D' : ''}MOV${out.pulse === true ? 'P' : ''}`;
      return { kind: 'READY', badge: '資料搬移', text: `Enter → [${op} ${out.s} ${out.d}]` };
    }
    case 'COIL_MATH': {
      const op = `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''}`;
      return {
        kind: 'READY',
        badge: '數值運算',
        text: `Enter → [${op} ${out.s1} ${out.s2} ${out.d}]`,
      };
    }
    case 'COIL_INC': {
      const op = `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''}`;
      return { kind: 'READY', badge: '遞增／遞減', text: `Enter → [${op} ${out.operand}]` };
    }
    case 'COIL_POS': {
      if (out.mode === 'DZRN') {
        return {
          kind: 'READY',
          badge: '原點復歸',
          text: `Enter → [DZRN ${out.s1} ${out.s2} ${out.dogIn} ${out.pulseOut}]`,
        };
      }
      return {
        kind: 'READY',
        badge: out.mode === 'DDRVA' ? '絕對定位' : '相對定位',
        text: `Enter → [${out.mode} ${out.s1} ${out.s2} ${out.pulseOut} ${out.dirOut}]`,
      };
    }
    case 'COIL_DSW':
      return {
        kind: 'READY',
        badge: '指撥讀取',
        text: `Enter → [DSW ${out.inputStart} ${out.strobeStart} ${out.dest} K${out.groups}]`,
      };
    case 'COIL_ADPRW':
      return {
        kind: 'READY',
        badge: 'MODBUS 讀寫',
        text: `Enter → [ADPRW ${out.station} ${out.funcCode} ${out.modbusAddr} ${out.count} ${out.dest}]`,
      };
  }
}

/**
 * 將既有柵格儲存格符號反轉格式化為 GX Works2 直打指令字串（供雙擊就地編輯預填）。
 */
export function formatCellSymbolToCommand(sym: GridCellSymbol, col: number): string {
  if (sym.kind === 'STL') {
    return `STL ${sym.operand}`;
  }
  if (sym.kind === 'RET') {
    return 'RET';
  }
  if (sym.kind === 'CONTACT') {
    const isFirst = col === 0;
    switch (sym.node.type) {
      case 'CONTACT_NO':
        return `${isFirst ? 'LD' : 'AND'} ${sym.node.operand}`;
      case 'CONTACT_NC':
        return `${isFirst ? 'LDI' : 'ANI'} ${sym.node.operand}`;
      case 'CONTACT_PULSE_UP':
        return `${isFirst ? 'LDP' : 'ANDP'} ${sym.node.operand}`;
      case 'CONTACT_PULSE_DOWN':
        return `${isFirst ? 'LDF' : 'ANDF'} ${sym.node.operand}`;
      case 'CONTACT_CMP':
        return `${isFirst ? 'LD' : 'AND'}${sym.node.is32Bit === true ? 'D' : ''}${sym.node.op} ${sym.node.s1} ${sym.node.s2}`;
      case 'INV':
        return 'INV';
    }
  }

  const out = sym.node;
  switch (out.type) {
    case 'COIL_OUT':
      return `OUT ${out.operand}`;
    case 'COIL_TMR':
      return `OUT ${out.operand} ${out.presetOperand ?? `K${out.preset}`}`;
    case 'COIL_CNT':
      return `OUT ${out.operand} K${out.preset}`;
    case 'COIL_SET':
      return `SET ${out.operand}`;
    case 'COIL_RST':
      return `RST ${out.operand}`;
    case 'COIL_PLS':
      return `PLS ${out.operand}`;
    case 'COIL_PLF':
      return `PLF ${out.operand}`;
    case 'COIL_ALTP':
      return `ALTP ${out.operand}`;
    case 'COIL_ZRST':
      return `ZRST ${out.start} ${out.end}`;
    case 'COIL_CMP':
      return `CMP ${out.s1} ${out.s2} ${out.dest}`;
    case 'COIL_MOV':
      return `${out.is32Bit === true ? 'D' : ''}MOV${out.pulse === true ? 'P' : ''} ${out.s} ${out.d}`;
    case 'COIL_MATH':
      return `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''} ${out.s1} ${out.s2} ${out.d}`;
    case 'COIL_INC':
      return `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''} ${out.operand}`;
    case 'COIL_POS':
      return out.mode === 'DZRN'
        ? `DZRN ${out.s1} ${out.s2} ${out.dogIn} ${out.pulseOut}`
        : `${out.mode} ${out.s1} ${out.s2} ${out.pulseOut} ${out.dirOut}`;
    case 'COIL_DSW':
      return `DSW ${out.inputStart} ${out.strobeStart} ${out.dest} K${out.groups}`;
    case 'COIL_ADPRW':
      return `ADPRW ${out.station} ${out.funcCode} ${out.modbusAddr} ${out.count} ${out.dest}`;
  }
}
