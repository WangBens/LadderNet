import type {
  ConditionNode,
  LadderProgram,
  LadderRung,
  OutputBranch,
  OutputNode,
} from '@laddernet/core-plc';

export type CursorTarget =
  | { kind: 'EMPTY_COND'; rungIdx: number }
  | { kind: 'COND'; rungIdx: number; path: number[] }
  | { kind: 'OUTPUT'; rungIdx: number; branchIdx: number };

export interface ContactInsertion {
  type: 'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN';
  operand: string;
}

/**
 * 將某個 Rung 內的條件葉節點與輸出分支攤平為線性游標序列，供方向鍵瀏覽使用。
 */
export function collectRungCursorTargets(
  rung: LadderRung,
  rungIdx: number,
): CursorTarget[] {
  const targets: CursorTarget[] = [];

  const visitCondition = (node: ConditionNode, path: number[]): void => {
    if (node.type === 'SERIES' || node.type === 'PARALLEL') {
      for (let i = 0; i < node.children.length; i += 1) {
        const child = node.children[i];
        if (child !== undefined) {
          visitCondition(child, [...path, i]);
        }
      }
      return;
    }
    targets.push({ kind: 'COND', rungIdx, path });
  };

  if (rung.condition === null) {
    targets.push({ kind: 'EMPTY_COND', rungIdx });
  } else {
    visitCondition(rung.condition, []);
  }

  for (let b = 0; b < rung.outputs.length; b += 1) {
    targets.push({ kind: 'OUTPUT', rungIdx, branchIdx: b });
  }

  return targets;
}

export function isSameCursor(a: CursorTarget, b: CursorTarget): boolean {
  if (a.kind !== b.kind || a.rungIdx !== b.rungIdx) return false;
  if (a.kind === 'EMPTY_COND' && b.kind === 'EMPTY_COND') return true;
  if (a.kind === 'OUTPUT' && b.kind === 'OUTPUT') return a.branchIdx === b.branchIdx;
  if (a.kind === 'COND' && b.kind === 'COND') {
    return (
      a.path.length === b.path.length &&
      a.path.every((v, idx) => v === b.path[idx])
    );
  }
  return false;
}

function insertIntoConditionTree(
  root: ConditionNode,
  path: number[],
  newNode: ConditionNode,
  mode: 'SERIES' | 'PARALLEL',
): ConditionNode {
  if (path.length === 0) {
    if (root.type === mode) {
      return { type: mode, children: [...root.children, newNode] };
    }
    return { type: mode, children: [root, newNode] };
  }

  const head = path[0];
  const rest = path.slice(1);
  if (
    head === undefined ||
    (root.type !== 'SERIES' && root.type !== 'PARALLEL')
  ) {
    return root;
  }

  // 若剛好位於最後一層且父節點已是目標 mode，直接插入於該子節點後方以保持樹扁平
  if (rest.length === 0 && root.type === mode) {
    const nextChildren = [...root.children];
    nextChildren.splice(head + 1, 0, newNode);
    return { type: mode, children: nextChildren };
  }

  const nextChildren = root.children.map((child, idx) =>
    idx === head ? insertIntoConditionTree(child, rest, newNode, mode) : child,
  );
  return { type: root.type, children: nextChildren };
}

function deleteFromConditionTree(
  root: ConditionNode,
  path: number[],
): ConditionNode | null {
  if (path.length === 0) {
    return null;
  }
  if (root.type !== 'SERIES' && root.type !== 'PARALLEL') {
    return root;
  }
  const head = path[0];
  const rest = path.slice(1);
  if (head === undefined) return root;

  const nextChildren: ConditionNode[] = [];
  for (let i = 0; i < root.children.length; i += 1) {
    const child = root.children[i];
    if (child === undefined) continue;
    if (i === head) {
      const updated = deleteFromConditionTree(child, rest);
      if (updated !== null) {
        nextChildren.push(updated);
      }
    } else {
      nextChildren.push(child);
    }
  }

  if (nextChildren.length === 0) {
    return null;
  }
  if (nextChildren.length === 1) {
    return nextChildren[0] ?? null;
  }
  return { type: root.type, children: nextChildren };
}

export function applyInsertContact(
  program: LadderProgram,
  cursor: CursorTarget,
  contact: ContactInsertion,
  mode: 'SERIES' | 'PARALLEL',
): LadderProgram {
  const rung = program.rungs[cursor.rungIdx];
  if (rung === undefined) return program;

  const newNode: ConditionNode = {
    type: contact.type,
    operand: contact.operand,
  };

  let nextCondition: ConditionNode;
  if (rung.condition === null) {
    nextCondition = newNode;
  } else if (cursor.kind === 'COND') {
    nextCondition = insertIntoConditionTree(rung.condition, cursor.path, newNode, mode);
  } else {
    // 游標位於 OUTPUT 或 EMPTY_COND：追加至主幹尾端
    nextCondition = insertIntoConditionTree(rung.condition, [], newNode, mode);
  }

  const nextRungs = program.rungs.map((r, idx) =>
    idx === cursor.rungIdx ? { ...r, condition: nextCondition } : r,
  );
  return { rungs: nextRungs };
}

export function applyInsertOutput(
  program: LadderProgram,
  cursor: CursorTarget,
  output: OutputNode,
): LadderProgram {
  const rung = program.rungs[cursor.rungIdx];
  if (rung === undefined) return program;

  const nextOutputs: OutputBranch[] = [...rung.outputs];
  if (cursor.kind === 'OUTPUT' && nextOutputs[cursor.branchIdx] !== undefined) {
    const existing = nextOutputs[cursor.branchIdx]!;
    nextOutputs[cursor.branchIdx] = { ...existing, output };
  } else {
    nextOutputs.push({ output });
  }

  const nextRungs = program.rungs.map((r, idx) =>
    idx === cursor.rungIdx ? { ...r, outputs: nextOutputs } : r,
  );
  return { rungs: nextRungs };
}

export function applyAddOutputBranch(
  program: LadderProgram,
  rungIdx: number,
  output: OutputNode,
): LadderProgram {
  const rung = program.rungs[rungIdx];
  if (rung === undefined) return program;

  const nextRungs = program.rungs.map((r, idx) =>
    idx === rungIdx ? { ...r, outputs: [...r.outputs, { output }] } : r,
  );
  return { rungs: nextRungs };
}

export function applyDeleteAtCursor(
  program: LadderProgram,
  cursor: CursorTarget,
): LadderProgram {
  const rung = program.rungs[cursor.rungIdx];
  if (rung === undefined) return program;

  if (cursor.kind === 'COND' && rung.condition !== null) {
    const nextCondition = deleteFromConditionTree(rung.condition, cursor.path);
    const nextRungs = program.rungs.map((r, idx) =>
      idx === cursor.rungIdx ? { ...r, condition: nextCondition } : r,
    );
    return { rungs: nextRungs };
  }

  if (cursor.kind === 'OUTPUT') {
    if (rung.outputs.length > 1) {
      const nextOutputs = rung.outputs.filter((_, idx) => idx !== cursor.branchIdx);
      const nextRungs = program.rungs.map((r, idx) =>
        idx === cursor.rungIdx ? { ...r, outputs: nextOutputs } : r,
      );
      return { rungs: nextRungs };
    }
    // 僅剩單一輸出時，若程式尚有其他 Rung 則移除本 Rung
    if (program.rungs.length > 1) {
      const nextRungs = program.rungs
        .filter((_, idx) => idx !== cursor.rungIdx)
        .map((r, i) => ({ ...r, rungIndex: i }));
      return { rungs: nextRungs };
    }
  }

  return program;
}

export function reindexRungs(rungs: LadderRung[]): LadderRung[] {
  return rungs.map((r, i) => ({ ...r, rungIndex: i }));
}

export function suggestOctalCorrection(raw: string): string | null {
  const m = /^([XY])0*([0-9]+)$/.exec(raw.trim().toUpperCase());
  if (!m) return null;
  const prefix = m[1];
  const digits = m[2];
  if (!prefix || !digits) return null;
  if (digits.includes('8') || digits.includes('9')) {
    const dec = Number.parseInt(digits, 10);
    if (!Number.isNaN(dec) && dec >= 8 && dec <= 31) {
      return `${prefix}${dec.toString(8)}`;
    }
    return `${prefix}10`;
  }
  return null;
}
