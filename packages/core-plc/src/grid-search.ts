import type { GridCellSymbol, GridSearchMatch, LadderGridProgram } from './grid-types.js';

function collectSymbolSearchTerms(sym: GridCellSymbol): { terms: string[]; label: string } {
  if (sym.kind === 'STL') {
    return {
      terms: ['STL', sym.operand, `STL ${sym.operand}`],
      label: `STL ${sym.operand}`,
    };
  }
  if (sym.kind === 'RET') {
    return {
      terms: ['RET'],
      label: 'RET',
    };
  }
  if (sym.kind === 'CONTACT') {
    const node = sym.node;
    if (node.type === 'INV') {
      return { terms: ['INV'], label: 'INV' };
    }
    if (node.type === 'CONTACT_CMP') {
      const op = `${node.is32Bit === true ? 'D' : ''}${node.op}`;
      return {
        terms: [op, node.s1, node.s2, `${op} ${node.s1} ${node.s2}`],
        label: `${op} ${node.s1} ${node.s2}`,
      };
    }
    const prefix =
      node.type === 'CONTACT_NO'
        ? 'NO'
        : node.type === 'CONTACT_NC'
          ? 'NC'
          : node.type === 'CONTACT_PULSE_UP'
            ? '↑'
            : '↓';
    return {
      terms: [node.operand],
      label: `${prefix} ${node.operand}`,
    };
  }

  const out = sym.node;
  switch (out.type) {
    case 'COIL_OUT':
      return {
        terms: ['OUT', out.operand, `OUT ${out.operand}`],
        label: `OUT ${out.operand}`,
      };
    case 'COIL_SET':
      return {
        terms: ['SET', out.operand, `SET ${out.operand}`],
        label: `SET ${out.operand}`,
      };
    case 'COIL_RST':
      return {
        terms: ['RST', out.operand, `RST ${out.operand}`],
        label: `RST ${out.operand}`,
      };
    case 'COIL_PLS':
      return {
        terms: ['PLS', out.operand, `PLS ${out.operand}`],
        label: `PLS ${out.operand}`,
      };
    case 'COIL_PLF':
      return {
        terms: ['PLF', out.operand, `PLF ${out.operand}`],
        label: `PLF ${out.operand}`,
      };
    case 'COIL_ALTP':
      return {
        terms: ['ALTP', out.operand, `ALTP ${out.operand}`],
        label: `ALTP ${out.operand}`,
      };
    case 'COIL_TMR': {
      const k = out.presetOperand ?? `K${out.preset}`;
      return {
        terms: ['OUT', 'TMR', out.operand, k, `OUT ${out.operand} ${k}`, `TMR ${out.operand} ${k}`],
        label: `OUT ${out.operand} ${k}`,
      };
    }
    case 'COIL_CNT': {
      const k = `K${out.preset}`;
      return {
        terms: ['OUT', 'CNT', out.operand, k, `OUT ${out.operand} ${k}`, `CNT ${out.operand} ${k}`],
        label: `OUT ${out.operand} ${k}`,
      };
    }
    case 'COIL_ZRST':
      return {
        terms: ['ZRST', out.start, out.end, `ZRST ${out.start} ${out.end}`],
        label: `ZRST ${out.start} ${out.end}`,
      };
    case 'COIL_CMP':
      return {
        terms: ['CMP', out.s1, out.s2, out.dest, `CMP ${out.s1} ${out.s2} ${out.dest}`],
        label: `CMP ${out.s1} ${out.s2} ${out.dest}`,
      };
    case 'COIL_MOV': {
      const op = `${out.is32Bit === true ? 'D' : ''}MOV${out.pulse === true ? 'P' : ''}`;
      return {
        terms: [op, out.s, out.d, `${op} ${out.s} ${out.d}`],
        label: `${op} ${out.s} ${out.d}`,
      };
    }
    case 'COIL_MATH': {
      const op = `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''}`;
      return {
        terms: [op, out.s1, out.s2, out.d, `${op} ${out.s1} ${out.s2} ${out.d}`],
        label: `${op} ${out.s1} ${out.s2} ${out.d}`,
      };
    }
    case 'COIL_INC': {
      const op = `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''}`;
      return {
        terms: [op, out.operand, `${op} ${out.operand}`],
        label: `${op} ${out.operand}`,
      };
    }
    case 'COIL_POS': {
      if (out.mode === 'DZRN') {
        return {
          terms: [
            'DZRN',
            out.s1,
            out.s2,
            out.dogIn,
            out.pulseOut,
            `DZRN ${out.s1} ${out.s2} ${out.dogIn} ${out.pulseOut}`,
          ],
          label: `DZRN ${out.s1} ${out.s2} ${out.dogIn} ${out.pulseOut}`,
        };
      }
      return {
        terms: [
          out.mode,
          out.s1,
          out.s2,
          out.pulseOut,
          out.dirOut,
          `${out.mode} ${out.s1} ${out.s2} ${out.pulseOut} ${out.dirOut}`,
        ],
        label: `${out.mode} ${out.s1} ${out.s2} ${out.pulseOut} ${out.dirOut}`,
      };
    }
    case 'COIL_DSW':
      return {
        terms: [
          'DSW',
          out.inputStart,
          out.strobeStart,
          out.dest,
          `K${out.groups}`,
          `DSW ${out.inputStart} ${out.strobeStart} ${out.dest} K${out.groups}`,
        ],
        label: `DSW ${out.inputStart} ${out.strobeStart} ${out.dest} K${out.groups}`,
      };
    case 'COIL_ADPRW':
      return {
        terms: [
          'ADPRW',
          out.station,
          out.funcCode,
          out.modbusAddr,
          out.count,
          out.dest,
          `ADPRW ${out.station} ${out.funcCode} ${out.modbusAddr} ${out.count} ${out.dest}`,
        ],
        label: `ADPRW ${out.station} ${out.funcCode} ${out.modbusAddr} ${out.count} ${out.dest}`,
      };
  }
}

/**
 * 純函式搜尋 2D 柵格階梯圖內之軟元件（如 X0, Y4, M10, T0, C1, S0）、
 * 指令名（STL, SET, OUT, TMR, CNT, ZRST 等）與階梯註解，依掃描順序回傳全部命中位置。
 */
export function searchLadderGrid(
  grid: LadderGridProgram,
  rawQuery: string,
): GridSearchMatch[] {
  const trimmed = rawQuery.trim();
  if (trimmed.length === 0) {
    return [];
  }
  const qUpper = trimmed.toUpperCase();
  const qLower = trimmed.toLowerCase();
  const matches: GridSearchMatch[] = [];

  for (let rungIdx = 0; rungIdx < grid.rungs.length; rungIdx += 1) {
    const rung = grid.rungs[rungIdx];
    if (rung === undefined) continue;

    if (rung.comment !== undefined && rung.comment.toLowerCase().includes(qLower)) {
      matches.push({
        rungIdx,
        row: 0,
        col: 0,
        kind: 'COMMENT',
        label: `R${String(rungIdx).padStart(2, '0')} 註解: ${rung.comment}`,
      });
    }

    for (let r = 0; r < rung.rows; r += 1) {
      for (let c = 0; c < rung.cols; c += 1) {
        const sym = rung.cells[r]?.[c] ?? null;
        if (sym === null) continue;
        const { terms, label } = collectSymbolSearchTerms(sym);
        if (terms.some((t) => t.toUpperCase().includes(qUpper))) {
          matches.push({
            rungIdx,
            row: r,
            col: c,
            kind: 'SYMBOL',
            label,
          });
        }
      }
    }
  }

  return matches;
}
