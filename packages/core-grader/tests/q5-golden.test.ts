import { describe, expect, it } from 'vitest';
import {
  astToGrid,
  compileLadderToDsl,
  gridToAst,
  PlcVM,
  type LadderProgram,
} from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q5GoldenLadderStl,
  q5GoldenNetlist,
  q5TestbenchSuite,
} from '../../../data/questions/src/index.js';
import { runTestbench, validateWiringStage } from '../src/index.js';

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

describe('Phase 7.1: 第 5 題「自動門開閉控制」外部接線、108 官方 12 大項 101/101 黑箱批改與 6 項破壞反例', () => {
  it('第 5 題黃金接線通過 10/10 外部接線審核（§6.1 PL經MC、§6.2 外部互鎖、§6.3 TH 1b、CB1/CB2、內建 DC 24V）', () => {
    const audit = validateWiringStage(q5GoldenNetlist, 'q5');
    if (!audit.passed) {
      const failed = audit.checks.filter((c) => !c.passed);
      throw new Error(`Q5 接線審核未通過：${JSON.stringify(failed, null, 2)}`);
    }
    expect(audit.passed).toBe(true);
    expect(audit.passedCount).toBe(10);
    expect(audit.totalCount).toBe(10);
  });

  it('§6.1 容許雙輸出點合法接法（Y1→MC1a→PL1 ＋ Y5→MC1b→PL1；Y2→MC2a→PL2 ＋ Y6→MC2b→PL2）且保留螺絲跨接', () => {
    const dualOutNet = cloneJson<Netlist>(q5GoldenNetlist);
    // 拆除原本 Y1 共接 MC1a/MC1b 並聯，改為 Y1→MC1a→PL1 與 Y5→MC1b→PL1
    dualOutNet.edges = dualOutNet.edges.filter(
      (e) => e.id !== 'e_mc1no2_nc2_a' && e.id !== 'e_mc2no2_nc2_a',
    );
    dualOutNet.edges.push(
      { id: 'e_y5_mc1nc2', from: 'plc_y5', to: 'mc1_nc2_a', wireColor: 'AC_YELLOW' },
      { id: 'e_y6_mc2nc2', from: 'plc_y6', to: 'mc2_nc2_a', wireColor: 'AC_YELLOW' },
    );

    // 同時模擬在 MC1 螺絲上做外部 AC L 共線跨接（驗證邏輯斷開內部接點不會誤斷螺絲跨接）
    const audit = validateWiringStage(dualOutNet, 'q5');
    if (!audit.passed) {
      const failed = audit.checks.filter((c) => !c.passed);
      throw new Error(`Q5 雙輸出合法接法審核未通過：${JSON.stringify(failed, null, 2)}`);
    }
    expect(audit.passed).toBe(true);
  });

  it('第 5 題步進黃金程式完整通過 12 欄 gridToAst(astToGrid(...)) 雙向無損轉換', () => {
    const grid = astToGrid(q5GoldenLadderStl);
    const compiled = gridToAst(grid);
    if (!compiled.ok) {
      throw new Error(`Q5 柵格轉換失敗：${JSON.stringify(compiled.errors, null, 2)}`);
    }
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toHaveLength(0);
    expect(compiled.program).not.toBeNull();
  });

  it(
    '第 5 題黃金接線 ＋ 黃金步進程式 100% 通過官方 12 大項（壹～拾貳）與 §6 合規（次要總項數精確 101、0 錯誤）',
    { timeout: 15000 },
    () => {
      const grid = astToGrid(q5GoldenLadderStl);
      const compiled = gridToAst(grid);
      expect(compiled.ok).toBe(true);

      const report = runTestbench(q5GoldenNetlist, compiled.program!, q5TestbenchSuite);
      if (!report.passed || report.secondaryFailed > 0 || report.primaryFailed > 0) {
        throw new Error(`Q5 黃金批改失敗：${JSON.stringify(report.failures, null, 2)}`);
      }
      expect(report.passed).toBe(true);
      expect(report.primaryFailed).toBe(0);
      expect(report.secondaryTotal).toBe(101);
      expect(report.secondaryFailed).toBe(0);
      expect(report.secondaryMaxAllowed).toBe(21);
      // 合規 + 壹～拾貳 共 13 組案例
      expect(report.caseResults).toHaveLength(13);
      expect(report.caseResults.every((c) => c.passed)).toBe(true);
    },
  );

  // === 6 項強制破壞反例 ===

  it(
    '破壞反例 1（§6.1）：將 PL1 改由 PLC 輸出 Y1 直接驅動（繞過 MC1 輔助接點）→ 必須被 ERR_PL_DIRECT_PLC_DRIVE 檢出',
    { timeout: 15000 },
    () => {
      const directPlNet = cloneJson<Netlist>(q5GoldenNetlist);
      directPlNet.edges.push({
        id: 'e_illegal_y1_pl1',
        from: 'plc_y1',
        to: 'pl1_a',
        wireColor: 'AC_YELLOW',
      });

      const wiringAudit = validateWiringStage(directPlNet, 'q5');
      expect(wiringAudit.passed).toBe(false);
      expect(wiringAudit.checks.find((c) => c.id === 'CHECK_Q5_PL_VIA_MC')?.passed).toBe(false);

      const report = runTestbench(directPlNet, q5GoldenLadderStl, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_PL_DIRECT_PLC_DRIVE')).toBe(true);
    },
  );

  it(
    '破壞反例 2（§6.2）：移除 MC1 / MC2 外部常閉互鎖接點（改為直連線圈）→ 必須被 ERR_MC_INTERLOCK_MISSING 檢出',
    { timeout: 15000 },
    () => {
      const noInterlockNet = cloneJson<Netlist>(q5GoldenNetlist);
      noInterlockNet.edges = noInterlockNet.edges.filter(
        (e) => e.id !== 'e_cb1_mc2il' && e.id !== 'e_mc2il_mc1',
      );
      noInterlockNet.edges.push({
        id: 'e_cb1_mc1_direct',
        from: 'cb1_b',
        to: 'mc1_a',
        wireColor: 'AC_YELLOW',
      });

      const wiringAudit = validateWiringStage(noInterlockNet, 'q5');
      expect(wiringAudit.passed).toBe(false);
      expect(wiringAudit.checks.find((c) => c.id === 'CHECK_Q5_MC_INTERLOCK')?.passed).toBe(false);

      const report = runTestbench(noInterlockNet, q5GoldenLadderStl, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_MC_INTERLOCK_MISSING')).toBe(true);
    },
  );

  it(
    '破壞反例 3（§6.3）：將積熱電驛 TH 改接 NO (a 接點) 違反斷線即跳脫 → 必須被 ERR_TH_NOT_FAILSAFE_NC 檢出',
    { timeout: 15000 },
    () => {
      const thNoNet = cloneJson<Netlist>(q5GoldenNetlist);
      for (const n of thNoNet.nodes) {
        if (n.componentId === 'TH') {
          n.contactType = 'NO';
        }
      }

      const wiringAudit = validateWiringStage(thNoNet, 'q5');
      expect(wiringAudit.passed).toBe(false);
      expect(wiringAudit.checks.find((c) => c.id === 'CHECK_Q5_TH_FAILSAFE_NC')?.passed).toBe(false);

      const report = runTestbench(thNoNet, q5GoldenLadderStl, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC')).toBe(true);
    },
  );

  it(
    '破壞反例 4（關門中按 PB1 漏 2 秒延時）：將 S22/S33 按 PB1 改為直接轉開門（跳過 2s 停轉）→ 項次 參／柒 檢出不合格',
    { timeout: 15000 },
    () => {
      const no2sProg = cloneJson<LadderProgram>(q5GoldenLadderStl);
      // R29 原為 SET S23（手動 2s），改為直接 SET S21；R55 原為 SET S34（自動 2s），改為直接 SET S31
      const r29 = no2sProg.rungs.find((r) => r.rungIndex === 29);
      const r55 = no2sProg.rungs.find((r) => r.rungIndex === 55);
      if (r29?.outputs[0]?.output.type === 'COIL_SET') r29.outputs[0].output.operand = 'S21';
      if (r55?.outputs[0]?.output.type === 'COIL_SET') r55.outputs[0].output.operand = 'S31';

      const report = runTestbench(q5GoldenNetlist, no2sProg, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(
        report.failures.some(
          (f) => f.failCode === 'ERR_Q5_3_10_1_2S_PAUSE' || f.failCode === 'ERR_Q5_7_3_1_AUTO_2S_PAUSE',
        ),
      ).toBe(true);
    },
  );

  it(
    '破壞反例 5（§6.4 開機過載未鎖定）：移除 S0 轉移之 /M2 封鎖使開機過載下指示燈仍亮且可操作 → 項次 拾 檢出不合格',
    { timeout: 15000 },
    () => {
      const noBootLockProg = cloneJson<LadderProgram>(q5GoldenLadderStl);
      // 移除 R11 / R12 中之 LDI M2（還原未封鎖 S0→S20/S30 的錯誤寫法）
      for (const idx of [11, 12]) {
        const rung = noBootLockProg.rungs.find((r) => r.rungIndex === idx);
        if (rung?.condition?.type === 'SERIES') {
          rung.condition.children = rung.condition.children.filter(
            (c) => !(c.type === 'CONTACT_NC' && c.operand === 'M2'),
          );
        }
      }

      const report = runTestbench(q5GoldenNetlist, noBootLockProg, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(
        report.failures.some(
          (f) =>
            f.failCode === 'ERR_Q5_10_3_BOOT_TH_LOCK' ||
            f.failCode === 'ERR_Q5_10_4_BOOT_TH_BLOCK_PB',
        ),
      ).toBe(true);
    },
  );

  it(
    '破壞反例 6（§6.5 輸出確認缺失）：移除輸出確認故障鎖定 M50 → 項次 拾壹／拾貳 必須檢出不合格',
    { timeout: 15000 },
    () => {
      const noOutputCheckProg = cloneJson<LadderProgram>(q5GoldenLadderStl);
      // 令 R1 條件改為永假（移除 T50 觸發 M50 鎖定）
      const r0 = noOutputCheckProg.rungs.find((r) => r.rungIndex === 0);
      if (r0 !== undefined) {
        r0.condition = { type: 'CONTACT_NC', operand: 'M8000' };
      }

      const report = runTestbench(q5GoldenNetlist, noOutputCheckProg, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(
        report.failures.some(
          (f) =>
            f.failCode === 'ERR_Q5_11_3_CB2_LOCKOUT' ||
            f.failCode === 'ERR_Q5_11_4_LOCKED_NOOP' ||
            f.failCode === 'ERR_Q5_12_1_FORCE_MC_LOCKOUT' ||
            f.failCode === 'ERR_Q5_12_2_FORCE_LOCKED_NOOP',
        ),
      ).toBe(true);
    },
  );

  it(
    'Hardening P1 反例 7（§6.5 單側缺失）：僅刪除 !Y12 & X10（FORCE_MC2）輸出確認分支 → 項次 拾貳必判不合格',
    { timeout: 15000 },
    () => {
      const noForceMc2Prog = cloneJson<LadderProgram>(q5GoldenLadderStl);
      const r0 = noForceMc2Prog.rungs.find((r) => r.rungIndex === 0);
      if (r0?.condition?.type === 'PARALLEL') {
        // 僅刪除 index=3（!Y12 & X10），保留其餘 3 支分支
        r0.condition.children = r0.condition.children.filter((_, idx) => idx !== 3);
      }

      const report = runTestbench(q5GoldenNetlist, noForceMc2Prog, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q5_12_4_FORCE_MC2_LOCKOUT')).toBe(
        true,
      );
    },
  );

  it(
    'Hardening P1 反例 8（10s 預告提前關門）：將 T30 由 K100 篡改為 K80 (8.0s) → 項次 伍 ~8.5s 時間窗必判不合格',
    { timeout: 15000 },
    () => {
      const earlyCloseProg = cloneJson<LadderProgram>(q5GoldenLadderStl);
      const r46 = earlyCloseProg.rungs.find((r) => r.rungIndex === 46);
      if (r46?.outputs[0]?.output.type === 'COIL_TMR') {
        r46.outputs[0].output.preset = 80;
      }

      const report = runTestbench(q5GoldenNetlist, earlyCloseProg, q5TestbenchSuite);
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q5_5_2_PRECLOSE_BEFORE_10S')).toBe(
        true,
      );
    },
  );

  it('Hardening P0：S32 自動全開 10s 預告與 S20 手動按 PB2 皆須受門口光電 !X6 保護不夾人', () => {
    const vm = new PlcVM(compileLadderToDsl(q5GoldenLadderStl));
    // 1. COS=1 手動、門全開 (LS1 ON → X4=false, X5=true)、TH 正常 (X15=true)、門口有人遮斷光電 (X6=true)
    const baseManualOpen = {
      X0: false,
      X1: false,
      X2: false,
      X3: false,
      X4: false,
      X5: true,
      X6: true,
      X7: false,
      X10: false,
      X15: true,
    };
    vm.step(baseManualOpen, 20);
    vm.step(baseManualOpen, 20);
    expect(vm.getMemorySnapshot().S[20]).toBe(true);
    // 門口有人時按 PB2 (X2=true) 不可進入手動關門 S22
    vm.step({ ...baseManualOpen, X2: true }, 20);
    expect(vm.getMemorySnapshot().S[22]).toBeFalsy();

    // 2. 全開切 COS=2 自動進入 S32（10s 預告），門口持續有人 (X6=true) 達 12s 皆不可啟動關門 S33
    const autoPreCloseBlocked = { ...baseManualOpen, X0: true, X6: true };
    for (let i = 0; i < 600; i += 1) {
      vm.step(autoPreCloseBlocked, 20);
    }
    expect(vm.getMemorySnapshot().S[32]).toBe(true);
    expect(vm.getMemorySnapshot().S[33]).toBeFalsy();
    // 即使在 S32 門口有人時按 PB2 (X2=true) 亦不可關門
    vm.step({ ...autoPreCloseBlocked, X2: true }, 20);
    expect(vm.getMemorySnapshot().S[33]).toBeFalsy();
  });
});
