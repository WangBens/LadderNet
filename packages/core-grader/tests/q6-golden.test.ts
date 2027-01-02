import { describe, expect, it } from 'vitest';
import { astToGrid, gridToAst, type LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q6GoldenLadderStl,
  q6GoldenNetlistNpn,
  q6GoldenNetlistPnp,
  q6TestbenchSuite,
} from '../../../data/questions/src/index.js';
import { runTestbench, validateWiringStage, type TestbenchSuite } from '../src/index.js';

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

describe('Phase 8.1: 第 6 題「污水池排放控制」PNP/NPN 雙黃金對稱、108 官方 7 大項 69/69 黑箱批改與 6 項破壞反例', () => {
  it('Boundary #3: PNP 與 NPN 雙黃金網表完全對稱，皆通過 10/10 外部接線審核', () => {
    // 結構對稱確認：S/S 與輸入共用電源剛好互換，PXS1–6 極性完全對稱
    expect(q6GoldenNetlistPnp.nodes.length).toBe(q6GoldenNetlistNpn.nodes.length);
    expect(q6GoldenNetlistPnp.edges.length).toBe(q6GoldenNetlistNpn.edges.length);

    const pnpSs = q6GoldenNetlistPnp.edges.find((e) => e.to === 'plc_ss');
    const npnSs = q6GoldenNetlistNpn.edges.find((e) => e.to === 'plc_ss');
    expect(pnpSs?.from).toBe('pwr_0v');
    expect(npnSs?.from).toBe('pwr_24v');

    const pnpAudit = validateWiringStage(q6GoldenNetlistPnp, 'q6', { plcInputType: 'PNP' });
    if (!pnpAudit.passed) {
      throw new Error(
        `Q6 PNP 接線審核未通過：${JSON.stringify(pnpAudit.checks.filter((c) => !c.passed), null, 2)}`,
      );
    }
    expect(pnpAudit.passed).toBe(true);
    expect(pnpAudit.passedCount).toBe(10);
    expect(pnpAudit.totalCount).toBe(10);

    const npnAudit = validateWiringStage(q6GoldenNetlistNpn, 'q6', { plcInputType: 'NPN' });
    if (!npnAudit.passed) {
      throw new Error(
        `Q6 NPN 接線審核未通過：${JSON.stringify(npnAudit.checks.filter((c) => !c.passed), null, 2)}`,
      );
    }
    expect(npnAudit.passed).toBe(true);
    expect(npnAudit.passedCount).toBe(10);
    expect(npnAudit.totalCount).toBe(10);
  });

  it('接線變體容許：SMC_OL 與 INV_OL 雙獨立 X 接法、以及省略 SMC_BYPASS（改用 PLC 計時）皆 10/10 通過', () => {
    // 1. 雙獨立過載接點（SMC_OL → X17, INV_OL → X20）
    const dualOlNet = cloneJson<Netlist>(q6GoldenNetlistPnp);
    dualOlNet.nodes.push({ id: 'plc_x20', type: 'PLC_IN', address: 'X20' });
    dualOlNet.edges = dualOlNet.edges.filter((e) => e.id !== 'e_smcol_invol' && e.id !== 'e_invol_x17');
    dualOlNet.edges.push(
      { id: 'e_smcol_x17', from: 'smc_ol_b', to: 'plc_x17', wireColor: 'DC_BLUE' },
      { id: 'e_24v_invol', from: 'smc_ol_a', to: 'inv_ol_a', wireColor: 'DC_BLUE' },
      { id: 'e_invol_x20', from: 'inv_ol_b', to: 'plc_x20', wireColor: 'DC_BLUE' },
    );
    const dualOlAudit = validateWiringStage(dualOlNet, 'q6', { plcInputType: 'PNP' });
    if (!dualOlAudit.passed) {
      throw new Error(
        `Q6 雙獨立 OL 接法失敗：${JSON.stringify(dualOlAudit.checks.filter((c) => !c.passed), null, 2)}`,
      );
    }
    expect(dualOlAudit.passed).toBe(true);

    // 2. 省略 SMC_BYPASS 接線（考生可改用 PLC 3 秒計時器判斷緩啟動完成）
    const noBypassNet = cloneJson<Netlist>(q6GoldenNetlistPnp);
    noBypassNet.edges = noBypassNet.edges.filter(
      (e) => e.id !== 'e_pb6_bypass' && e.id !== 'e_bypass_cos2' && e.id !== 'e_bypass_x7',
    );
    noBypassNet.edges.push({
      id: 'e_pb6_cos2',
      from: 'pb6_a',
      to: 'cos_2_a',
      wireColor: 'DC_BLUE',
    });
    const noBypassAudit = validateWiringStage(noBypassNet, 'q6', { plcInputType: 'PNP' });
    if (!noBypassAudit.passed) {
      throw new Error(
        `Q6 省略 SMC_BYPASS 失敗：${JSON.stringify(noBypassAudit.checks.filter((c) => !c.passed), null, 2)}`,
      );
    }
    expect(noBypassAudit.passed).toBe(true);
  });

  it('第 6 題並進分歧步進黃金程式完整通過 12 欄 gridToAst(astToGrid(...)) 無損轉換', () => {
    const grid = astToGrid(q6GoldenLadderStl);
    const compiled = gridToAst(grid);
    if (!compiled.ok) {
      throw new Error(`Q6 柵格轉換失敗：${JSON.stringify(compiled.errors, null, 2)}`);
    }
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toHaveLength(0);
    expect(compiled.program).not.toBeNull();
  });

  it(
    '第 6 題 PNP 與 NPN 雙黃金網表搭配同一支步進黃金程式皆 100% 通過官方 7 大項（壹～柒，精準 69 次要項、容許 ≤ 14、0 錯誤）',
    { timeout: 25000 },
    () => {
      const compiled = gridToAst(astToGrid(q6GoldenLadderStl));
      expect(compiled.ok).toBe(true);
      const program = compiled.program!;

      // 1. PNP 黃金網表
      const pnpReport = runTestbench(q6GoldenNetlistPnp, program, q6TestbenchSuite);
      if (!pnpReport.passed || pnpReport.primaryFailed > 0 || pnpReport.secondaryFailed > 0) {
        throw new Error(`Q6 PNP 黃金批改失敗：${JSON.stringify(pnpReport.failures, null, 2)}`);
      }
      expect(pnpReport.passed).toBe(true);
      expect(pnpReport.primaryFailed).toBe(0);
      expect(pnpReport.secondaryTotal).toBe(69);
      expect(pnpReport.secondaryFailed).toBe(0);
      expect(pnpReport.secondaryMaxAllowed).toBe(14);

      // 2. NPN 黃金網表（與 PNP 同一支階梯圖 100% 通關）
      const npnReport = runTestbench(q6GoldenNetlistNpn, program, q6TestbenchSuite);
      if (!npnReport.passed || npnReport.primaryFailed > 0 || npnReport.secondaryFailed > 0) {
        throw new Error(`Q6 NPN 黃金批改失敗：${JSON.stringify(npnReport.failures, null, 2)}`);
      }
      expect(npnReport.passed).toBe(true);
      expect(npnReport.primaryFailed).toBe(0);
      expect(npnReport.secondaryTotal).toBe(69);
      expect(npnReport.secondaryFailed).toBe(0);
      expect(npnReport.secondaryMaxAllowed).toBe(14);
    },
  );

  it('破壞反例 #1：PNP 感測器誤配 NPN 接線（S/S → +24V）同時被接線審核與 runTestbench 合規（PROX_POLARITY_MISMATCH）攔截', () => {
    // 1. 指定題型為 NPN 卻使用 PNP 黃金網表 → 審核不通過
    const wrongTypeAudit = validateWiringStage(q6GoldenNetlistPnp, 'q6', { plcInputType: 'NPN' });
    expect(wrongTypeAudit.passed).toBe(false);
    expect(wrongTypeAudit.checks.find((c) => c.id === 'CHECK_Q6_SS_POLARITY')?.passed).toBe(false);
    expect(wrongTypeAudit.checks.find((c) => c.id === 'CHECK_Q6_PXS_WIRING')?.passed).toBe(false);

    // 2. PNP 感測器硬將 S/S 改接 +24V → 觸發 PROX_POLARITY_MISMATCH 並於批改階段失敗
    const badPolarityNet = cloneJson<Netlist>(q6GoldenNetlistPnp);
    badPolarityNet.edges = badPolarityNet.edges.map((e) =>
      e.id === 'e_ss_0v' ? { ...e, from: 'pwr_24v' } : e,
    );
    const badAudit = validateWiringStage(badPolarityNet, 'q6', { plcInputType: 'PNP' });
    expect(badAudit.passed).toBe(false);

    const report = runTestbench(badPolarityNet, q6GoldenLadderStl, q6TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'PROX_POLARITY_MISMATCH')).toBe(true);
  });

  it('破壞反例 #2：PB6 (EMS) 誤接為 1a 常開接點，遭接線審核與 §六.2 合規攔截', () => {
    const noEmsNet = cloneJson<Netlist>(q6GoldenNetlistPnp);
    for (const n of noEmsNet.nodes) {
      if (n.componentId === 'PB6' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const audit = validateWiringStage(noEmsNet, 'q6', { plcInputType: 'PNP' });
    expect(audit.passed).toBe(false);
    expect(audit.checks.find((c) => c.id === 'CHECK_Q6_EMS_FAILSAFE_NC')?.passed).toBe(false);

    const report = runTestbench(noEmsNet, q6GoldenLadderStl, q6TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC')).toBe(true);
  });

  it('破壞反例 #3：SMC_OL 過載接點誤接為 1a 常開接點，遭接線審核與 §六.2 合規攔截', () => {
    const noOlNet = cloneJson<Netlist>(q6GoldenNetlistPnp);
    for (const n of noOlNet.nodes) {
      if (n.componentId === 'SMC_OL' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const audit = validateWiringStage(noOlNet, 'q6', { plcInputType: 'PNP' });
    expect(audit.passed).toBe(false);
    expect(audit.checks.find((c) => c.id === 'CHECK_Q6_OL_FAILSAFE_NC')?.passed).toBe(false);

    const report = runTestbench(noOlNet, q6GoldenLadderStl, q6TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC')).toBe(true);
  });

  it('COS 切換防呆：自動 (2) ↔ 手動 (1) 不經 0 直切時亦自動重置並進分支回歸待機', () => {
    const directSwitchSuite: TestbenchSuite = {
      questionId: 'q6',
      title: 'Q6 COS 2↔1 直切重置驗證',
      secondaryMaxAllowed: 0,
      cases: [
        {
          questionId: 'q6',
          caseId: 'COS_DIRECT',
          caseName: 'COS 2↔1 直切重置驗證',
          steps: [
            { action: 'SET_SWITCH' as const, target: 'WATER_LEVEL', value: '3', waitMs: 80 },
            { action: 'SET_SWITCH' as const, target: 'COS', value: '2', waitMs: 80 },
            {
              action: 'PRESS' as const,
              target: 'PB1',
              durationMs: 120,
              waitMs: 100,
              primaryExpect: { loads: { MC1: true, MC2: true, PL3: true, M2_LOW: true } },
              failCode: 'ERR_Q6_AUTO_START',
              errorMsg: '自動啟動失敗',
            },
            {
              action: 'SET_SWITCH' as const,
              target: 'COS',
              value: '1',
              waitMs: 120,
              primaryExpect: {
                loads: {
                  MC1: false,
                  MC2: false,
                  PL3: false,
                  M1_ACTIVE: false,
                  M2_ACTIVE: false,
                },
              },
              failCode: 'ERR_Q6_COS_DIRECT_2_TO_1',
              errorMsg: 'COS 2→1 直切須重置所有負載回歸手動待機',
            },
            {
              action: 'PRESS' as const,
              target: 'PB1',
              durationMs: 120,
              waitMs: 100,
              primaryExpect: { loads: { MC1: true, MC2: true, PL3: false } },
              failCode: 'ERR_Q6_MAN_PB1_AFTER_DIRECT',
              errorMsg: '直切至手動後按 PB1 須能正常投入 MC1/MC2',
            },
            {
              action: 'SET_SWITCH' as const,
              target: 'COS',
              value: '2',
              waitMs: 120,
              primaryExpect: { loads: { MC1: false, MC2: false, PL3: false } },
              failCode: 'ERR_Q6_COS_DIRECT_1_TO_2',
              errorMsg: 'COS 1→2 直切須重置所有負載回歸自動待機',
            },
          ],
        },
      ],
    };

    const report = runTestbench(q6GoldenNetlistPnp, q6GoldenLadderStl, directSwitchSuite);
    if (!report.passed) {
      throw new Error(`COS 1↔2 直切失敗：${JSON.stringify(report.failures, null, 2)}`);
    }
    expect(report.passed).toBe(true);
    expect(report.primaryFailed).toBe(0);
  });

  it('破壞反例 #4：移除 M8034 輸出禁止階梯 → 必於項次 陸（COS=0 停機禁止）檢出訊息碼外洩', { timeout: 15000 }, () => {
    const noM8034 = cloneJson<LadderProgram>(q6GoldenLadderStl);
    noM8034.rungs = noM8034.rungs.filter(
      (r) => !r.outputs.some((o) => o.output.type === 'COIL_OUT' && o.output.operand === 'M8034'),
    );
    const report = runTestbench(q6GoldenNetlistPnp, noM8034, q6TestbenchSuite);
    expect(report.secondaryFailed).toBe(2);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q6_STOP_COS0_ALL_OFF')).toBe(true);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q6_STOP_COS0_PB1_IGNORED')).toBe(true);
  });

  it('破壞反例 #5：破壞 M2 上下遲滯（改為降回 S3 即停而非 S2）→ 必於項次 貳遲滯步主要失敗', { timeout: 15000 }, () => {
    const badHyst = cloneJson<LadderProgram>(q6GoldenLadderStl);
    // Rung 20（S41 → S40）原為 CONTACT_NC X12（低於 S2），故意篡改為 CONTACT_NC X13（低於 S3）
    const s41StopRung = badHyst.rungs.find(
      (r) =>
        r.rungIndex === 20 &&
        r.outputs.some((o) => o.output.type === 'COIL_SET' && o.output.operand === 'S40'),
    );
    expect(s41StopRung).toBeDefined();
    if (s41StopRung) {
      s41StopRung.condition = { type: 'CONTACT_NC', operand: 'X13' };
    }

    const report = runTestbench(q6GoldenNetlistPnp, badHyst, q6TestbenchSuite);
    expect(report.passed).toBe(false);
    expect(report.primaryFailed).toBeGreaterThan(0);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q6_AUTO_HYST_S3_TO_S2')).toBe(true);
  });

  it('破壞反例 #6：移除 S100 急停／過載 PL4–PL6 1Hz 閃爍（Rung 47）→ 必於急停與過載步驟檢出多項失敗', { timeout: 15000 }, () => {
    const noFlash = cloneJson<LadderProgram>(q6GoldenLadderStl);
    const beforeCount = noFlash.rungs.length;
    noFlash.rungs = noFlash.rungs.filter((r) => r.rungIndex !== 47);
    expect(noFlash.rungs.length).toBe(beforeCount - 1);

    const report = runTestbench(q6GoldenNetlistPnp, noFlash, q6TestbenchSuite);
    expect(report.secondaryFailed).toBeGreaterThanOrEqual(6);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q6_SMC_OL_TRIP')).toBe(true);
    expect(report.failures.some((f) => f.failCode === 'ERR_Q6_SMC_OL_RESET_BZ_OFF')).toBe(true);
  });
});
