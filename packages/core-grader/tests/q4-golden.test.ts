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
  q4BuiltinHmi,
  q4GoldenLadderStl,
  q4GoldenNetlist,
  q4TestbenchSuite,
} from '../../../data/questions/src/index.js';
import { runTestbench, validateWiringStage } from '../src/index.js';

function cloneJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

describe('Phase 6.1: 第 4 題「粉料秤重控制系統」外部接線審核、5 大項 55/55 黑箱批改與 6 項破壞反例', () => {
  it('第 4 題黃金接線通過 10/10 外部接線審核（混壓 AC/DC COM、RS-485、4 位 DSW 與 PB4/TH 1b）', () => {
    const audit = validateWiringStage(q4GoldenNetlist, 'q4');
    if (!audit.passed) {
      const failed = audit.checks.filter((c) => !c.passed);
      throw new Error(`Q4 接線審核未通過：${JSON.stringify(failed, null, 2)}`);
    }
    expect(audit.passed).toBe(true);
    expect(audit.passedCount).toBe(10);
    expect(audit.totalCount).toBe(10);
  });

  it(
    '第 4 題黃金步進階梯圖 100% 通過 5 大項 55/55 黑箱批改與 12 欄往返批改',
    { timeout: 15000 },
    () => {
      const report = runTestbench(q4GoldenNetlist, q4GoldenLadderStl, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });

      if (!report.passed) {
        throw new Error(
          `Q4 黃金批改失敗：${JSON.stringify(report.failures.slice(0, 8), null, 2)}`,
        );
      }

      expect(report.passed).toBe(true);
      expect(report.primaryFailed).toBe(0);
      expect(report.secondaryTotal).toBe(55);
      expect(report.secondaryFailed).toBe(0);
      expect(report.secondaryMaxAllowed).toBe(11);

      // 驗證經 12 欄柵格 astToGrid -> gridToAst 往返後同樣 55/55 通過
      const roundTrip = gridToAst(astToGrid(q4GoldenLadderStl, 12));
      expect(roundTrip.ok).toBe(true);
      const rtReport = runTestbench(q4GoldenNetlist, roundTrip.program!, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(rtReport.passed).toBe(true);
      expect(rtReport.secondaryTotal).toBe(55);
      expect(rtReport.secondaryFailed).toBe(0);
    },
  );

  it(
    '破壞反例 1：RS-485 D+/D- 接反 → 接線審核抓出 RS485_POLARITY_REVERSED 且黑箱批改讀不到重量失敗',
    { timeout: 15000 },
    () => {
      const reversedNetlist: Netlist = cloneJson(q4GoldenNetlist);
      for (const edge of reversedNetlist.edges) {
        if (edge.id === 'e_rs485_dp') edge.to = 'lc_dn';
        if (edge.id === 'e_rs485_dn') edge.to = 'lc_dp';
      }
      const audit = validateWiringStage(reversedNetlist, 'q4');
      expect(audit.passed).toBe(false);
      const rs485Check = audit.checks.find((c) => c.id === 'CHECK_LOADCELL_RS485');
      expect(rs485Check?.passed).toBe(false);
      expect(rs485Check?.detail).toContain('RS485_POLARITY_REVERSED');

      const report = runTestbench(reversedNetlist, q4GoldenLadderStl, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(report.primaryFailed).toBeGreaterThan(0);
    },
  );

  it(
    '破壞反例 2：補償值沿用前導版固定 ×0.9（10%）未隨 LT1–LT3 料位切換 → 壹／貳切斷值失敗',
    { timeout: 15000 },
    () => {
      const badCompProg: LadderProgram = cloneJson(q4GoldenLadderStl);
      for (const rung of badCompProg.rungs) {
        if (rung.rungIndex >= 16 && rung.rungIndex <= 19) {
          for (const br of rung.outputs) {
            if (br.output.type === 'COIL_MOV' && br.output.d === 'D10') {
              br.output.s = 'K10';
            }
          }
        }
      }
      const report = runTestbench(q4GoldenNetlist, badCompProg, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(
        report.failures.some(
          (f) => f.failCode === 'ERR_Q4_COMP_LT3' || f.failCode === 'ERR_Q4_COMP_LT1',
        ),
      ).toBe(true);
    },
  );

  it(
    '破壞反例 3：移除手動 S22 之 LS-G (/X5) 閘門關妥連鎖 → 貳-2 閘門未關妥仍啟動 M1 被精準攔截',
    { timeout: 15000 },
    () => {
      const noLsGProg: LadderProgram = cloneJson(q4GoldenLadderStl);
      const s22 = noLsGProg.rungs.find((r) => r.rungIndex === 35);
      if (s22?.condition?.type === 'SERIES') {
        s22.condition.children = s22.condition.children.filter(
          (c) => !(c.type === 'CONTACT_NC' && c.operand === 'X5'),
        );
      }
      const report = runTestbench(q4GoldenNetlist, noLsGProg, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q4_LSG_INTERLOCK_MANUAL')).toBe(
        true,
      );
    },
  );

  it(
    '破壞反例 4：自動操作漏計 3 次或省略 10 秒冷卻（C0 改 K1 直接回 S33）→ 參自動流程失敗',
    { timeout: 15000 },
    () => {
      const no3CyclesProg: LadderProgram = cloneJson(q4GoldenLadderStl);
      const cntRung = no3CyclesProg.rungs.find((r) => r.rungIndex === 11);
      if (cntRung?.outputs[0]?.output.type === 'COIL_CNT') {
        cntRung.outputs[0].output.preset = 1;
      }
      const report = runTestbench(q4GoldenNetlist, no3CyclesProg, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(
        report.failures.some((f) => f.caseName.startsWith('參')),
      ).toBe(true);
    },
  );

  it(
    '破壞反例 5：出料斷電 >5 秒誤自動續排（將 D<= D240 K5 放寬為 K60）→ 伍-3 精準攔截失敗',
    { timeout: 15000 },
    () => {
      const badOutageProg: LadderProgram = cloneJson(q4GoldenLadderStl);
      const bootRung = badOutageProg.rungs.find((r) => r.rungIndex === 2);
      if (bootRung !== undefined) {
        for (const br of bootRung.outputs) {
          if (br.condition?.type === 'SERIES') {
            for (const c of br.condition.children) {
              if (c.type === 'CONTACT_CMP' && c.s1 === 'D240') {
                c.s2 = 'K60';
              }
            }
          }
        }
      }
      const report = runTestbench(q4GoldenNetlist, badOutageProg, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q4_OUTAGE_OVER_5S_LOCK')).toBe(
        true,
      );
    },
  );

  it(
    '破壞反例 6：EMS (PB4) 或 TH 誤改接 a (NO) 接點 → 接線審核與 §2 其它規定斷線保護皆攔截失敗',
    { timeout: 15000 },
    () => {
      const badPb4Netlist: Netlist = cloneJson(q4GoldenNetlist);
      for (const n of badPb4Netlist.nodes) {
        if (n.componentId === 'PB4' && n.type === 'CONTACT_PIN') {
          n.contactType = 'NO';
        }
      }
      const auditPb4 = validateWiringStage(badPb4Netlist, 'q4');
      expect(auditPb4.passed).toBe(false);
      expect(auditPb4.checks.find((c) => c.id === 'CHECK_Q4_FAILSAFE_NC')?.passed).toBe(false);

      const reportPb4 = runTestbench(badPb4Netlist, q4GoldenLadderStl, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(reportPb4.passed).toBe(false);
      expect(reportPb4.failures.some((f) => f.failCode === 'ERR_TH_NOT_FAILSAFE_NC')).toBe(true);

      const badThNetlist: Netlist = cloneJson(q4GoldenNetlist);
      for (const n of badThNetlist.nodes) {
        if (n.componentId === 'TH' && n.type === 'CONTACT_PIN') {
          n.contactType = 'NO';
        }
      }
      const auditTh = validateWiringStage(badThNetlist, 'q4');
      expect(auditTh.passed).toBe(false);
      expect(auditTh.checks.find((c) => c.id === 'CHECK_Q4_FAILSAFE_NC')?.passed).toBe(false);
    },
  );

  it('Hardening P1 反例 7：不同輸入共用同一 X 端子（PB1/PB2 併接 X6，或 PB1 衝突 DSW 資料線 X14）→ 接線審核必敗並列出衝突端子', () => {
    // 1. PB2 併接至 X6（與 PB1 共用）
    const sharedPbNet: Netlist = cloneJson(q4GoldenNetlist);
    sharedPbNet.edges = sharedPbNet.edges.map((e) =>
      e.id === 'e_pb2_x7' ? { ...e, to: 'plc_x6' } : e,
    );
    const auditShared = validateWiringStage(sharedPbNet, 'q4');
    expect(auditShared.passed).toBe(false);
    const fieldCheck = auditShared.checks.find((c) => c.id === 'CHECK_Q4_FIELD_INPUTS');
    expect(fieldCheck?.passed).toBe(false);
    expect(fieldCheck?.detail).toContain('X6');

    // 2. PB1 誤接至 DSW 資料線 X14
    const dswCollisionNet: Netlist = cloneJson(q4GoldenNetlist);
    dswCollisionNet.edges = dswCollisionNet.edges.map((e) =>
      e.id === 'e_pb1_x6' ? { ...e, to: 'plc_x14' } : e,
    );
    const auditDsw = validateWiringStage(dswCollisionNet, 'q4');
    expect(auditDsw.passed).toBe(false);
    expect(auditDsw.checks.find((c) => c.id === 'CHECK_Q4_FIELD_INPUTS')?.detail).toContain('X14');
  });

  it(
    'Hardening P1 反例 8：RTC 小時乘數 MUL D8015 K3600 篡改為 K3 → 跨分跨時斷電（10:59:57→11:00:00）必判不合格',
    { timeout: 15000 },
    () => {
      const badHourMul: LadderProgram = cloneJson(q4GoldenLadderStl);
      const r0 = badHourMul.rungs.find((r) => r.rungIndex === 0);
      if (r0 !== undefined) {
        for (const br of r0.outputs) {
          if (br.output.type === 'COIL_MATH' && br.output.s1 === 'D8015' && br.output.s2 === 'K3600') {
            br.output.s2 = 'K3';
          }
        }
      }
      const report = runTestbench(q4GoldenNetlist, badHourMul, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q4_OUTAGE_UNDER_5S_RESUME')).toBe(
        true,
      );
    },
  );

  it(
    'Hardening P1 反例 9：RTC 分鐘乘數 MUL D8014 K60 篡改為 K1 → 跨分跨時斷電（10:59:57→11:00:00）必判不合格',
    { timeout: 15000 },
    () => {
      const badMinMul: LadderProgram = cloneJson(q4GoldenLadderStl);
      const r0 = badMinMul.rungs.find((r) => r.rungIndex === 0);
      if (r0 !== undefined) {
        for (const br of r0.outputs) {
          if (br.output.type === 'COIL_MATH' && br.output.s1 === 'D8014' && br.output.s2 === 'K60') {
            br.output.s2 = 'K1';
          }
        }
      }
      const report = runTestbench(q4GoldenNetlist, badMinMul, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q4_OUTAGE_UNDER_5S_RESUME')).toBe(
        true,
      );
    },
  );

  it(
    'Hardening P1 反例 10：寫死 D1 補償基準 K1000 不依指撥 DSW (D0) 動態換算 → Case 壹 SET_DSW 1255 必判不合格',
    { timeout: 15000 },
    () => {
      const hardcodedD1: LadderProgram = cloneJson(q4GoldenLadderStl);
      const r20 = hardcodedD1.rungs.find((r) => r.rungIndex === 20);
      if (r20 !== undefined) {
        for (const br of r20.outputs) {
          if (br.output.type === 'COIL_MATH' && br.output.s1 === 'D0') {
            br.output.s1 = 'K1000';
          }
        }
      }
      const report = runTestbench(q4GoldenNetlist, hardcodedD1, q4TestbenchSuite, {
        hmiConfig: q4BuiltinHmi,
      });
      expect(report.passed).toBe(false);
      expect(report.failures.some((f) => f.failCode === 'ERR_Q4_COMP_DSW_DYNAMIC_20')).toBe(true);
    },
  );

  it('Hardening P0：驗證 Q4 跨午夜斷電 23:59:55→00:00:05 判定 >5s、>163.8kg DDIV 無溢位與 S20 直按 PB2 進 S22', () => {
    const vm = new PlcVM(compileLadderToDsl(q4GoldenLadderStl));
    vm.setRtcClock(23, 59, 54);
    vm.setDswValue(2000); // 200.0 kg × 20% = 40000 (> 32767 16-bit 上限)
    // 模擬 LT1–LT3 全滿 (X0/X1/X2=true)、COS4=1 手動 (X3=true)、閘門關妥 (X5=false)、PB4/TH NC 正常 (X11/X12=true)
    const baseIn = {
      X0: true,
      X1: true,
      X2: true,
      X3: true,
      X4: false,
      X5: false,
      X6: false,
      X7: false,
      X10: false,
      X11: true,
      X12: true,
    };
    vm.step(baseIn, 20);
    vm.step(baseIn, 20);
    // 驗證 >163.8kg DDIV 無溢位：2000 - 400 = 1600
    expect(vm.readDataRegister(0)).toBe(2000);
    expect(vm.readDataRegister(1)).toBe(1600);

    // 驗證 Rung 31 (STL S20)：閘門關妥 (/X5)、M21 就緒、高於 LT3 (M2) 直接按 PB2 (X7) 進入 S22
    vm.writeHmiBit('M21', true);
    vm.step({ ...baseIn, X7: true }, 20);
    expect(vm.getMemorySnapshot().S[22]).toBe(true);

    // 切入 S21 手動出料（D212=K2, M500=true）於 23:59:55 斷電 10s → 00:00:05 必須判定 >5s 進入 S45 鎖定
    vm.step({ ...baseIn, X10: true }, 20);
    for (let i = 0; i < 50; i += 1) {
      vm.step(baseIn, 20);
    }
    expect(vm.readDataRegister(212)).toBe(2);
    expect(vm.getMemorySnapshot().M[500]).toBe(true);
    vm.powerCycle(10000);
    vm.step(baseIn, 20);
    expect(vm.readDataRegister(240, true)).toBe(10);
    expect(vm.getMemorySnapshot().M[501]).toBe(true);
    expect(vm.getMemorySnapshot().S[45]).toBe(true);
  });
});
