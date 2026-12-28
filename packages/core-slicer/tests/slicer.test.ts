import type { FailureReportItem } from '@laddernet/core-grader';
import type { LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q1GoldenLadder,
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q2GoldenLadderStl,
  q2GoldenNetlist,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import { computeSliceHash, sliceForFailure } from '../src/index.js';

function makeFailure(overrides: Partial<FailureReportItem> = {}): FailureReportItem {
  return {
    caseName: '貳、正常操作',
    stepIndex: 0,
    timeMs: 1000,
    tier: 'PRIMARY',
    failCode: 'ERR_Q1_START_STAGE1',
    errorMsg: '測試失敗項目',
    failedComponent: 'MC1',
    expected: 'MC1 = ON',
    actual: 'MC1 = OFF',
    ...overrides,
  };
}

describe('packages/core-slicer: backward static program slicing & cross-layer hints', () => {
  it('slices traditional Q1 golden ladder cleanly for PL5 and BZ with dramatic compression', () => {
    const pl5Slice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadder,
      makeFailure({
        tier: 'SECONDARY',
        failCode: 'ERR_Q1_TH1_PL5',
        failedComponent: 'PL5',
      }),
    );

    expect(pl5Slice.targetOutputs).toEqual(['Y15']);
    expect(pl5Slice.includedRungIndices).toEqual([24]);
    expect(pl5Slice.totalRungCount).toBe(26);
    expect(pl5Slice.relevantInputs.map((i) => i.address)).toEqual(['X11', 'X12', 'X13']);
    expect(pl5Slice.relevantOutputs.map((o) => o.address)).toEqual(['Y15']);
    expect(pl5Slice.dslSliceText).toContain('OUT Y15');

    const bzSlice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadder,
      makeFailure({
        tier: 'SECONDARY',
        failCode: 'ERR_Q1_COS_BZ_TEST_ON',
        failedComponent: 'BZ',
      }),
    );

    expect(bzSlice.targetOutputs).toEqual(['Y0']);
    expect(bzSlice.includedRungIndices).toEqual([1, 20, 25]);
    expect(bzSlice.includedRungIndices.length).toBeLessThan(6);
    expect(bzSlice.relevantInputs.map((i) => i.address)).toContain('X17');
    expect(bzSlice.wiringSummaryText).toContain('COS');
  });

  it('automatically links external auxiliary contact MC1(NO) -> Y1 when slicing PL1 failure', () => {
    const pl1Slice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadder,
      makeFailure({
        tier: 'SECONDARY',
        failCode: 'ERR_Q1_STOP_STAGE1',
        failedComponent: 'PL1',
      }),
    );

    expect(pl1Slice.targetOutputs).toEqual(['Y11']);
    expect(pl1Slice.relevantOutputs.map((o) => o.address)).toContain('Y11');
    expect(pl1Slice.relevantOutputs.map((o) => o.address)).toContain('Y1');
    expect(pl1Slice.includedRungIndices).toContain(21); // Y11 rung
    expect(pl1Slice.includedRungIndices).toContain(19); // Y1 motor rung
    expect(pl1Slice.includedRungIndices).not.toContain(24); // PL5 excluded
    expect(pl1Slice.includedRungIndices).not.toContain(25); // BZ excluded
    expect(pl1Slice.staticHints.some((h) => h.code === 'AUX_CONTACT_INTERLOCK')).toBe(true);
  });

  it('slices cyclic Q1 STL step-ladder with maxStlHops anti-bloat and never pulls in whole program', () => {
    // 1. PL5 (Y15) 切片：僅取主母線 M100/Y15（R5、R6）與急停遮罩 ZRST Y1 Y17（R0、R36~R39），絕不拖入馬達步進 S20~S33
    const pl5StlSlice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadderStl,
      makeFailure({
        tier: 'SECONDARY',
        failCode: 'ERR_Q1_TH1_PL5',
        failedComponent: 'PL5',
      }),
    );
    expect(pl5StlSlice.targetOutputs).toEqual(['Y15']);
    expect(pl5StlSlice.includedRungIndices).toEqual([0, 5, 6, 36, 37, 38, 39]);
    expect(pl5StlSlice.includedRungIndices).not.toContain(13); // S21 excluded
    expect(pl5StlSlice.includedRungIndices.length).toBeLessThan(pl5StlSlice.totalRungCount / 4);

    // 2. BZ (Y0) 切片：僅取主母線 M100/M102/Y0 與急停支路 S80/S81（加初始化 S0/S20 與 RET），絕不拉入馬達運轉步進 S21~S32！
    const bzStlSlice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadderStl,
      makeFailure({
        tier: 'SECONDARY',
        failCode: 'ERR_Q1_COS_BZ_TEST_ON',
        failedComponent: 'BZ',
      }),
    );
    expect(bzStlSlice.targetOutputs).toEqual(['Y0']);
    expect(bzStlSlice.includedRungIndices).toContain(8); // main bus Y0
    expect(bzStlSlice.includedRungIndices).toContain(37); // STL S81 Y0
    expect(bzStlSlice.includedRungIndices).not.toContain(13); // S21 excluded
    expect(bzStlSlice.includedRungIndices).not.toContain(17); // S22 excluded
    expect(bzStlSlice.includedRungIndices).not.toContain(27); // S31 excluded
    expect(bzStlSlice.includedRungIndices.length).toBeLessThan(bzStlSlice.totalRungCount / 2);

    // 3. MC1 (Y1) 切片：包含驅動 Y1 之 S21/S22/S23/S31、前置 S20、S81 急停遮罩、M8002 初始化與 RET，排除 S32/S33 與 PL2~PL5/BZ
    const mc1StlSlice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadderStl,
      makeFailure({
        failCode: 'ERR_Q1_START_STAGE1',
        failedComponent: 'MC1',
      }),
    );
    expect(mc1StlSlice.targetOutputs).toEqual(['Y1']);
    expect(mc1StlSlice.includedRungIndices).toContain(0); // M8002 -> SET S0
    expect(mc1StlSlice.includedRungIndices).toContain(13); // [STL S21] OUT Y1
    expect(mc1StlSlice.includedRungIndices).toContain(39); // [RET]
    expect(mc1StlSlice.includedRungIndices).not.toContain(31); // [STL S32] excluded
    expect(mc1StlSlice.includedRungIndices).not.toContain(34); // [STL S33] excluded
    expect(mc1StlSlice.includedRungIndices).not.toContain(1); // PL1 excluded
    expect(mc1StlSlice.includedRungIndices).not.toContain(8); // BZ excluded
    expect(mc1StlSlice.includedRungIndices.length).toBeLessThan(mc1StlSlice.totalRungCount);
    // 不同 STL 區間與主母線預設值覆寫合法，不可誤報雙線圈覆蓋
    expect(mc1StlSlice.staticHints.some((h) => h.code === 'DOUBLE_COIL_OVERRIDE')).toBe(false);

    // 3. 嚴格驗證 maxStlHops 對長循環步進圖（S0->S20->S21->S22->S23->S24->S0）之精準上限控制
    const cyclicNetlist: Netlist = {
      nodes: [
        { id: 'p24', type: 'POWER_POS' },
        { id: 'p0', type: 'POWER_GND' },
        { id: 'ss', type: 'PLC_SS' },
        { id: 'x0', type: 'PLC_IN', address: 'X0' },
        { id: 'pb_a', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', pin: 'A' },
        { id: 'pb_b', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', pin: 'B' },
        { id: 'com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'y2', type: 'PLC_OUT', address: 'Y2', comGroup: 'COM1' },
        { id: 'mc3_a', type: 'LOAD_PIN', componentId: 'MC3', pin: 'A' },
        { id: 'mc3_b', type: 'LOAD_PIN', componentId: 'MC3', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'p24', to: 'ss' },
        { id: 'e2', from: 'x0', to: 'pb_a' },
        { id: 'e3', from: 'pb_b', to: 'p0' },
        { id: 'e4', from: 'p24', to: 'com1' },
        { id: 'e5', from: 'y2', to: 'mc3_a' },
        { id: 'e6', from: 'mc3_b', to: 'p0' },
      ],
    };

    const cyclicStl: LadderProgram = {
      rungs: [
        { rungIndex: 0, condition: { type: 'CONTACT_NO', operand: 'M8002' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S0' } }] },
        { rungIndex: 1, stlState: 'S0', condition: { type: 'CONTACT_NO', operand: 'X0' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S20' } }] },
        { rungIndex: 2, stlState: 'S20', condition: { type: 'CONTACT_NO', operand: 'X0' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S21' } }] },
        { rungIndex: 3, stlState: 'S21', condition: { type: 'CONTACT_NO', operand: 'X0' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S22' } }] },
        { rungIndex: 4, stlState: 'S22', condition: { type: 'CONTACT_NO', operand: 'X0' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S23' } }] },
        {
          rungIndex: 5,
          stlState: 'S23',
          condition: null,
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y2' } }],
        },
        { rungIndex: 6, condition: { type: 'CONTACT_NO', operand: 'X0' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S24' } }] },
        { rungIndex: 7, stlState: 'S24', condition: { type: 'CONTACT_NO', operand: 'X0' }, outputs: [{ output: { type: 'COIL_SET', operand: 'S0' } }] },
        { rungIndex: 8, isRet: true, condition: null, outputs: [] },
      ],
    };

    const hop1 = sliceForFailure(
      cyclicNetlist,
      cyclicStl,
      makeFailure({ failedComponent: 'MC3' }),
      { maxStlHops: 1 },
    );
    expect(hop1.includedRungIndices).toContain(0); // M8002 -> SET S0
    expect(hop1.includedRungIndices).toContain(4); // S22 -> SET S23 (hop 1)
    expect(hop1.includedRungIndices).toContain(5); // S23 -> OUT Y2 (hop 0)
    expect(hop1.includedRungIndices).toContain(6); // S23 -> SET S24 (hop 0 exit)
    expect(hop1.includedRungIndices).toContain(8); // RET
    expect(hop1.includedRungIndices).not.toContain(2); // S20 excluded by maxStlHops=1
    expect(hop1.includedRungIndices).not.toContain(7); // S24 excluded by maxStlHops=1

    const hop2 = sliceForFailure(
      cyclicNetlist,
      cyclicStl,
      makeFailure({ failedComponent: 'MC3' }),
      { maxStlHops: 2 },
    );
    expect(hop2.includedRungIndices).toContain(3); // S21 -> SET S22 (hop 2)
    expect(hop2.includedRungIndices).not.toContain(1); // S0 transition excluded at hop 2
    expect(hop2.includedRungIndices).not.toContain(7); // S24 cycle tail excluded
  });

  it('detects cross-layer NC wiring + ladder ANI double inversion and double-coil overrides', () => {
    const netlist: Netlist = {
      nodes: [
        { id: 'p24', type: 'POWER_POS' },
        { id: 'p0', type: 'POWER_GND' },
        { id: 'ss', type: 'PLC_SS' },
        { id: 'x0', type: 'PLC_IN', address: 'X0' },
        { id: 'x1', type: 'PLC_IN', address: 'X1' },
        { id: 'pb2_a', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', pin: 'A' },
        { id: 'pb2_b', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', pin: 'B' },
        { id: 'pb1_a', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NC', pin: 'A' },
        { id: 'pb1_b', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NC', pin: 'B' },
        { id: 'com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM1' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'p24', to: 'ss' },
        { id: 'e2', from: 'x0', to: 'pb2_a' },
        { id: 'e3', from: 'pb2_b', to: 'p0' },
        { id: 'e4', from: 'x1', to: 'pb1_a' },
        { id: 'e5', from: 'pb1_b', to: 'p0' },
        { id: 'e6', from: 'p24', to: 'com1' },
        { id: 'e7', from: 'y0', to: 'mc1_a' },
        { id: 'e8', from: 'mc1_b', to: 'p0' },
      ],
    };

    // 經典考生跨層錯誤：PB1 外部已接 NC，程式又誤寫 ANI X1（且故意加入雙線圈 OUT Y0）
    const buggyProgram: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          comment: '起保停（誤將外接 NC 之 PB1 寫成 ANI X1）',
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
              { type: 'CONTACT_NC', operand: 'X1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          comment: '不當雙線圈覆寫 OUT Y0',
          condition: { type: 'CONTACT_NO', operand: 'M5' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const slice = sliceForFailure(netlist, buggyProgram, makeFailure({ failedComponent: 'MC1' }));
    expect(slice.wiringSummaryText).toContain('X1 <- PB1 (NC)');
    expect(slice.staticHints.some((h) => h.code === 'NC_CONTACT_DOUBLE_INVERSION')).toBe(true);
    expect(slice.staticHints.some((h) => h.code === 'DOUBLE_COIL_OVERRIDE')).toBe(true);
  });

  it('tracks ZRST range expansion and produces deterministic 16-hex sliceHash', () => {
    const sliceA = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadder,
      makeFailure({ failedComponent: 'MC1' }),
    );
    const sliceB = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadder,
      makeFailure({ failedComponent: 'MC1' }),
    );

    // rungIndex=3/5/6/18 含有 ZRST M0 M10，須因涵蓋 M0/M10 而正確被納入切片
    expect(sliceA.includedRungIndices).toContain(3);
    expect(sliceA.includedRungIndices).toContain(18);
    expect(sliceA.sliceHash).toMatch(/^[0-9a-f]{16}$/);
    expect(sliceA.sliceHash).toBe(sliceB.sliceHash);

    const sliceDifferent = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadder,
      makeFailure({ failCode: 'ERR_DIFFERENT_CASE', failedComponent: 'MC1' }),
    );
    expect(sliceDifferent.sliceHash).not.toBe(sliceA.sliceHash);
    expect(computeSliceHash('abc')).toBe(computeSliceHash('abc'));
    expect(computeSliceHash('abc')).not.toBe(computeSliceHash('abd'));
  });

  it('Phase 4.1: traces CMP K1 C0 M10 multi-destination writes and C0 source reads on Q2 STL ladder', () => {
    const slice = sliceForFailure(
      q2GoldenNetlist,
      q2GoldenLadderStl,
      makeFailure({
        caseName: '項次 二：自動交替抽水',
        failCode: 'ERR_Q2_AUTO_PUMP1_START',
        failedComponent: 'MC1',
      }),
    );

    // MC1 -> Y1 (S21/S31/S41) -> 往前追蹤 S11 -> M101/M100/M102 -> M10/M11/M12 -> CMP K1 C0 M10 (rung 10) -> CNT C0 K3 (rung 8)
    expect(slice.targetOutputs).toContain('Y1');
    expect(slice.includedRungIndices).toContain(27); // STL S21 -> OUT Y1
    expect(slice.includedRungIndices.length).toBeLessThan(q2GoldenLadderStl.rungs.length);
  });
});
