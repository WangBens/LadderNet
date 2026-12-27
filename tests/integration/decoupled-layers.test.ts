import { describe, expect, it } from 'vitest';
import { stepClosedLoop } from '@laddernet/core-grader';
import { Q1PlantModel } from '@laddernet/core-plant';
import {
  compileLadderToDsl,
  PlcVM,
  type LadderProgram,
} from '@laddernet/core-plc';
import { solveWiring, type Netlist } from '@laddernet/core-wiring';
import { q1GoldenLadderStl, q1GoldenNetlist } from '@laddernet/questions';

/**
 * 確定性三層閉迴路單步驅動器（Physical Plant <-> core-wiring <-> core-plc）。
 * 嚴格鎖定 dtMs = 20ms，且此函式完全不感知任何 PLC X/Y 編號。
 */
class HeadlessThreeLayerRig {
  private readonly vm: PlcVM;
  private lastPlcOutputs: Record<string, boolean> = {};

  constructor(
    private readonly netlist: Netlist,
    program: LadderProgram,
  ) {
    this.vm = new PlcVM(compileLadderToDsl(program));
  }

  public tick(
    physicalInputs: Record<string, boolean>,
    dtMs = 20,
  ): Record<string, boolean> {
    // 1. 由實體開關狀態計算 PLC 輸入 X
    const preSolve = solveWiring(this.netlist, physicalInputs, this.lastPlcOutputs);
    if (!preSolve.ok || preSolve.shortCircuit) {
      throw new Error(
        `接線求解失敗：${preSolve.diagnostics.map((d) => `${d.code}:${d.message}`).join('; ')}`,
      );
    }

    // 2. PLC VM 執行三階段掃描
    this.lastPlcOutputs = this.vm.step(preSolve.plcInputs, dtMs);

    // 3. 輸出刷新回接線層，取得實體負載導通狀態
    const postSolve = solveWiring(this.netlist, physicalInputs, this.lastPlcOutputs);
    if (!postSolve.ok || postSolve.shortCircuit) {
      throw new Error(
        `輸出刷新接線求解失敗：${postSolve.diagnostics.map((d) => `${d.code}:${d.message}`).join('; ')}`,
      );
    }

    return postSolve.plantLoads;
  }
}

/**
 * 黑箱實體層驗收測試函式：只操作 PB_START / PB_STOP，只檢核 MC1。
 * 嚴格禁止出現任何 X / Y 位址或 NO / NC 假設。
 */
function assertStartStopPhysicalBehavior(
  netlist: Netlist,
  program: LadderProgram,
): { passed: boolean; reason?: string } {
  const rig = new HeadlessThreeLayerRig(netlist, program);

  // 初始待機：MC1 應為 OFF
  let loads = rig.tick({ PB_START: false, PB_STOP: false });
  if (loads.MC1 !== false) {
    return { passed: false, reason: '待機時 MC1 應為 OFF' };
  }

  // 按下啟動按鈕 PB_START：MC1 應立即吸合
  loads = rig.tick({ PB_START: true, PB_STOP: false });
  if (loads.MC1 !== true) {
    return { passed: false, reason: '按下 PB_START 後 MC1 未吸合' };
  }

  // 放開啟動按鈕：MC1 應維持自保持（連續 5 個掃描週期 = 100ms）
  for (let i = 0; i < 5; i += 1) {
    loads = rig.tick({ PB_START: false, PB_STOP: false });
    if (loads.MC1 !== true) {
      return { passed: false, reason: '放開 PB_START 後 MC1 未自保持' };
    }
  }

  // 按下停止按鈕 PB_STOP：MC1 應立即釋放
  loads = rig.tick({ PB_START: false, PB_STOP: true });
  if (loads.MC1 !== false) {
    return { passed: false, reason: '按下 PB_STOP 後 MC1 未停止' };
  }

  // 放開停止按鈕：MC1 應保持 OFF
  loads = rig.tick({ PB_START: false, PB_STOP: false });
  if (loads.MC1 !== false) {
    return { passed: false, reason: '放開 PB_STOP 後 MC1 誤重新吸合' };
  }

  return { passed: true };
}

describe('Phase 1 Core Acceptance #10: Three-layer decoupled integration', () => {
  it('passes Scenario A: Sink wiring PB_START(NO)->X0, PB_STOP(NO)->X1, Y0->MC1 with ANI X1', () => {
    const netlistA: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'plc_x1', type: 'PLC_IN', address: 'X1' },
        { id: 'plc_com0', type: 'PLC_COM', comGroup: 'COM0' },
        { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM0' },
        { id: 'start_no_a', type: 'CONTACT_PIN', componentId: 'PB_START', contactType: 'NO', pin: 'A' },
        { id: 'start_no_b', type: 'CONTACT_PIN', componentId: 'PB_START', contactType: 'NO', pin: 'B' },
        { id: 'stop_no_a', type: 'CONTACT_PIN', componentId: 'PB_STOP', contactType: 'NO', pin: 'A' },
        { id: 'stop_no_b', type: 'CONTACT_PIN', componentId: 'PB_STOP', contactType: 'NO', pin: 'B' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e_ss', from: 'pwr_24v', to: 'plc_ss' },
        { id: 'e_x0a', from: 'plc_x0', to: 'start_no_a' },
        { id: 'e_x0b', from: 'start_no_b', to: 'pwr_0v' },
        { id: 'e_x1a', from: 'plc_x1', to: 'stop_no_a' },
        { id: 'e_x1b', from: 'stop_no_b', to: 'pwr_0v' },
        { id: 'e_com', from: 'pwr_24v', to: 'plc_com0' },
        { id: 'e_y0a', from: 'plc_y0', to: 'mc1_a' },
        { id: 'e_y0b', from: 'mc1_b', to: 'pwr_0v' },
      ],
    };

    const programA: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X0' },
                  { type: 'CONTACT_NO', operand: 'Y0' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X1' }, // ANI X1（對應外部 NO 停止鈕）
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    expect(assertStartStopPhysicalBehavior(netlistA, programA)).toEqual({ passed: true });
  });

  it('passes Scenario B using the EXACT SAME physical test function after rewiring to Source, PB_START(NO)->X5, PB_STOP(NC)->X10, Y3->MC1 with AND X10', () => {
    const netlistB: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x5', type: 'PLC_IN', address: 'X5' },
        { id: 'plc_x10', type: 'PLC_IN', address: 'X10' },
        { id: 'plc_com0', type: 'PLC_COM', comGroup: 'COM0' },
        { id: 'plc_y3', type: 'PLC_OUT', address: 'Y3', comGroup: 'COM0' },
        { id: 'start_no_a', type: 'CONTACT_PIN', componentId: 'PB_START', contactType: 'NO', pin: 'A' },
        { id: 'start_no_b', type: 'CONTACT_PIN', componentId: 'PB_START', contactType: 'NO', pin: 'B' },
        { id: 'stop_nc_a', type: 'CONTACT_PIN', componentId: 'PB_STOP', contactType: 'NC', pin: 'A' },
        { id: 'stop_nc_b', type: 'CONTACT_PIN', componentId: 'PB_STOP', contactType: 'NC', pin: 'B' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        // 源型（Source）：S/S 接 0V，按鈕接 24V+
        { id: 'e_ss', from: 'pwr_0v', to: 'plc_ss' },
        { id: 'e_x5a', from: 'plc_x5', to: 'start_no_a' },
        { id: 'e_x5b', from: 'start_no_b', to: 'pwr_24v' },
        { id: 'e_x10a', from: 'plc_x10', to: 'stop_nc_a' },
        { id: 'e_x10b', from: 'stop_nc_b', to: 'pwr_24v' },
        // 輸出端反向接法（COM0 接 0V，負載另一腳接 24V+）亦須正常驅動
        { id: 'e_com', from: 'pwr_0v', to: 'plc_com0' },
        { id: 'e_y3a', from: 'plc_y3', to: 'mc1_a' },
        { id: 'e_y3b', from: 'mc1_b', to: 'pwr_24v' },
      ],
    };

    const programB: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X5' },
                  { type: 'CONTACT_NO', operand: 'Y3' },
                ],
              },
              { type: 'CONTACT_NO', operand: 'X10' }, // AND X10（對應外部 NC 停止鈕）
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y3' } }],
        },
      ],
    };

    expect(assertStartStopPhysicalBehavior(netlistB, programB)).toEqual({ passed: true });

    // 反例驗證：若外部接 NC 但程式誤用 ANI X10（經典跨層雙重反轉錯誤），實體測試必失敗
    const buggyProgram: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X5' },
                  { type: 'CONTACT_NO', operand: 'Y3' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X10' }, // 誤用 ANI X10
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y3' } }],
        },
      ],
    };

    const buggyResult = assertStartStopPhysicalBehavior(netlistB, buggyProgram);
    expect(buggyResult.passed).toBe(false);
  });

  it('Phase 3.5: NFB OFF -> ON performs authentic PLC cold restart (all loads OFF, M8002 re-triggers STL S0, T250 retentive preserved)', () => {
    const plant = new Q1PlantModel();
    const vm = new PlcVM(compileLadderToDsl(q1GoldenLadderStl));
    let lastOutputs: Record<string, boolean> = {};

    const stepMs = (ms: number) => {
      const ticks = Math.round(ms / 20);
      for (let i = 0; i < ticks; i += 1) {
        const res = stepClosedLoop(plant, q1GoldenNetlist, vm, lastOutputs, 20);
        lastOutputs = res.plcOutputs;
      }
    };

    // 1. 送電待機並按 PB2 啟動 M1 運行 2 秒（T250 累積 2000ms，處於步進狀態 S21）
    stepMs(100);
    expect(plant.getSnapshot().loads.PL4).toBe(true);
    plant.applyAction('PRESS', 'PB2');
    stepMs(200);
    plant.applyAction('RELEASE', 'PB2');
    stepMs(1800);

    expect(plant.getSnapshot().loads.MC1).toBe(true);
    expect(vm.getMemorySnapshot().S[21]).toBe(true);
    const t250BeforeOff = vm.getMemorySnapshot().T[250]?.accMs ?? 0;
    expect(t250BeforeOff).toBeGreaterThanOrEqual(1500);

    // 2. 切斷主斷路器 NFB = OFF：PLC 停止掃描、M8000=false、全部負載與指示燈立刻熄滅
    const scansBeforeOff = vm.getMemorySnapshot().scanCount;
    plant.applyAction('SET_SWITCH', 'NFB', false);
    stepMs(200);

    const offSnap = plant.getSnapshot();
    const offMem = vm.getMemorySnapshot();
    expect(offSnap.loads.MC1).toBe(false);
    expect(offSnap.loads.PL1).toBe(false);
    expect(offSnap.loads.PL4).toBe(false);
    expect(offSnap.loads.BZ).toBe(false);
    expect(offMem.powered).toBe(false);
    expect(offMem.M[8000]).toBe(false);
    expect(offMem.scanCount).toBe(scansBeforeOff); // 斷電期間停止掃描！
    expect(offMem.T[250]?.accMs).toBe(t250BeforeOff); // 積算計時器斷電不歸零

    // 3. 重新送上主斷路器 NFB = ON：自動觸發冷重啟（M8002 重新置位 S0/S20 待機，M1 不暴衝，PL4 恢復恆亮）
    plant.applyAction('SET_SWITCH', 'NFB', true);
    const firstOnTick = stepClosedLoop(plant, q1GoldenNetlist, vm, lastOutputs, 20);
    lastOutputs = firstOnTick.plcOutputs;
    expect(vm.getMemorySnapshot().M[8002]).toBe(true); // 復電首週期觸發開機脈波！
    expect(vm.getMemorySnapshot().S[20]).toBe(true); // Q1 STL 由 M8002 -> S0 當週期轉入雙步進待機 S20/S80
    expect(vm.getMemorySnapshot().S[80]).toBe(true);

    stepMs(200);
    const restoredSnap = plant.getSnapshot();
    const restoredMem = vm.getMemorySnapshot();
    expect(restoredMem.powered).toBe(true);
    expect(restoredMem.M[8000]).toBe(true);
    expect(restoredMem.S[21]).not.toBe(true); // 舊運轉步進已清除
    expect(restoredMem.S[20]).toBe(true); // 已由 M8002 -> S0 重新進入安全待機狀態
    expect(restoredSnap.loads.MC1).toBe(false); // 復電絕不自動暴衝
    expect(restoredSnap.loads.PL4).toBe(true); // 電源燈恢復恆亮
  });
});
