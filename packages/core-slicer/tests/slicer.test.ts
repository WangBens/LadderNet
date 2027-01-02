import type { FailureReportItem } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q1GoldenLadder,
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q2GoldenHmi,
  q2GoldenLadderStl,
  q2GoldenNetlist,
  q3BuiltinHmi,
  q3GoldenLadderStl,
  q3GoldenNetlist,
  q4BuiltinHmi,
  q4GoldenLadderStl,
  q4GoldenNetlist,
  q5GoldenLadderStl,
  q5GoldenNetlist,
  q6GoldenLadderStl,
  q6GoldenNetlistPnp,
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

  it('Hardening v2: detects single-TH (Q4/Q5) wired as NO and provides offline hint for Q5 ERR_MC_INTERLOCK_MISSING', () => {
    // 1. Q5 單顆 TH 誤接 NO → NO_CONTACT_EXPECTED_NC 必命中
    const thNoNet: Netlist = JSON.parse(JSON.stringify(q5GoldenNetlist)) as Netlist;
    for (const n of thNoNet.nodes) {
      if (n.componentId === 'TH' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const thSlice = sliceForFailure(
      thNoNet,
      q5GoldenLadderStl,
      makeFailure({
        caseName: '§6 其它規定合規檢核',
        failCode: 'ERR_TH_NOT_FAILSAFE_NC',
        failedComponent: 'BZ',
      }),
    );
    expect(thSlice.staticHints.some((h) => h.code === 'NO_CONTACT_EXPECTED_NC')).toBe(true);

    // 2. Q5 §6.2 缺少外部互鎖 ERR_MC_INTERLOCK_MISSING → 提供免費離線 §6.2 互鎖提示
    const interlockSlice = sliceForFailure(
      q5GoldenNetlist,
      q5GoldenLadderStl,
      makeFailure({
        caseName: '§6 其它規定合規檢核',
        failCode: 'ERR_MC_INTERLOCK_MISSING',
        failedComponent: 'MC1/MC2',
        errorMsg: 'MC1 與 MC2 缺少外部常閉硬體互鎖',
      }),
    );
    const interlockHint = interlockSlice.staticHints.find(
      (h) => h.code === 'COMPLIANCE_WIRING_FAULT',
    );
    expect(interlockHint).toBeDefined();
    expect(interlockHint?.title).toContain('§6.2');
    expect(interlockHint?.detail).toContain('MC2b');
  });

  it('Hardening v3: slices Q2 virtual HMI lamps (PL1/PL3) via hmiConfig without false MISSING_OUTPUT_WIRING', () => {
    const pl1Slice = sliceForFailure(
      q2GoldenNetlist,
      q2GoldenLadderStl,
      makeFailure({
        caseName: '一、自動交替抽水',
        tier: 'SECONDARY',
        failCode: 'ERR_Q2_AUTO_PUMP1_PL1',
        failedComponent: 'PL1',
      }),
      { questionId: 'q2', hmiConfig: q2GoldenHmi },
    );

    expect(pl1Slice.targetOutputs).toContain('Y11');
    expect(pl1Slice.rungs.length).toBeGreaterThan(0);
    expect(pl1Slice.dslSliceText).toContain('Y11');
    expect(pl1Slice.wiringSummaryText).toContain('PL1 (BIT_LAMP) -> Y11');
    expect(pl1Slice.staticHints.some((h) => h.code === 'MISSING_OUTPUT_WIRING')).toBe(false);

    const pl3Slice = sliceForFailure(
      q2GoldenNetlist,
      q2GoldenLadderStl,
      makeFailure({
        caseName: '五、過載及警報',
        tier: 'SECONDARY',
        failCode: 'ERR_Q2_TH1_PL3_FLASH',
        failedComponent: 'PL3',
      }),
      { questionId: 'q2', hmiConfig: q2GoldenHmi },
    );

    expect(pl3Slice.targetOutputs).toContain('Y13');
    expect(pl3Slice.rungs.length).toBeGreaterThan(0);
    expect(pl3Slice.dslSliceText).toContain('Y13');
    expect(pl3Slice.staticHints.some((h) => h.code === 'MISSING_OUTPUT_WIRING')).toBe(false);

    // 變更 HMI 綁定（PL1 改綁 Y12）時 sliceHash 必須改變以防快取誤碰撞
    const altHmi = JSON.parse(JSON.stringify(q2GoldenHmi)) as typeof q2GoldenHmi;
    const pl1El = altHmi.elements.find((e) => e.kind === 'BIT_LAMP' && e.targetId === 'PL1');
    if (pl1El && pl1El.kind === 'BIT_LAMP') {
      pl1El.device = 'Y12';
    }
    const altSlice = sliceForFailure(
      q2GoldenNetlist,
      q2GoldenLadderStl,
      makeFailure({
        caseName: '一、自動交替抽水',
        tier: 'SECONDARY',
        failCode: 'ERR_Q2_AUTO_PUMP1_PL1',
        failedComponent: 'PL1',
      }),
      { questionId: 'q2', hmiConfig: altHmi },
    );
    expect(altSlice.targetOutputs).toContain('Y12');
    expect(altSlice.sliceHash).not.toBe(pl1Slice.sliceHash);
  });

  it('Hardening v3: slices Q3 SLIDE / D124 / M351 and Q4 D1 / D2 with full 32-bit math, DSW & ADPRW tracking', () => {
    // 1. Q3 SLIDE → 反查 SERVO_PP/SERVO_NP/SERVO_SON/MC1（Y1/Y5/Y10/Y13）切出定位階梯
    const slideSlice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({
        caseName: '肆、原點復歸',
        failCode: 'ERR_Q3_HOME_DONE',
        failedComponent: 'SLIDE',
      }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(slideSlice.targetOutputs).toEqual(expect.arrayContaining(['Y1', 'Y5', 'Y10', 'Y13']));
    expect(slideSlice.rungs.length).toBeGreaterThan(0);
    expect(slideSlice.dslSliceText).toMatch(/DDRVA|DDRVI|DZRN/);

    // 2. Q3 D124（目前位置 0.1mm）→ 切出 STL S4 DDIV D8350 K20 D124（含 Rung 6）
    const d124Slice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({
        caseName: '伍、手搖輪教導',
        failCode: 'ERR_Q3_MPG_X1',
        failedComponent: 'D124',
      }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(d124Slice.targetOutputs).toContain('D124');
    expect(d124Slice.rungs.length).toBeGreaterThan(0);
    expect(d124Slice.includedRungIndices).toContain(6);
    expect(d124Slice.dslSliceText).toContain('DDIV');

    // 3. Q3 M351（右極限警報位元）→ 切出 Rung 9 LDI X7 -> OUT M351
    const m351Slice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({
        caseName: '伍、極限保護',
        failCode: 'ERR_Q3_LSR_PROTECT',
        failedComponent: 'M351',
      }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(m351Slice.targetOutputs).toContain('M351');
    expect(m351Slice.rungs.length).toBeGreaterThan(0);
    expect(m351Slice.includedRungIndices).toContain(9);
    expect(m351Slice.dslSliceText).toContain('M351');

    // 4. Q4 D1（四段補償切斷值）→ 切出 DSW (R12)、四段補償率 (R16–19) 與 MUL/DDIV/SUB (R20)
    const d1Slice = sliceForFailure(
      q4GoldenNetlist,
      q4GoldenLadderStl,
      makeFailure({
        caseName: '壹、檢視計量值與切斷值',
        failCode: 'ERR_Q4_COMP_LT1',
        failedComponent: 'D1',
      }),
      { questionId: 'q4', hmiConfig: q4BuiltinHmi },
    );
    expect(d1Slice.targetOutputs).toContain('D1');
    expect(d1Slice.rungs.length).toBeGreaterThan(0);
    expect(d1Slice.includedRungIndices).toContain(12); // DSW -> D0
    expect(d1Slice.includedRungIndices).toContain(20); // MUL / DDIV / SUB -> D1
    expect(d1Slice.dslSliceText).toContain('DSW');
    expect(d1Slice.dslSliceText).toContain('DDIV');

    // 5. Q4 D2（Modbus 秤重計量值）→ 切出 ADPRW + DDIV (R23) 與 MOV D110 D2 (R24)
    const d2Slice = sliceForFailure(
      q4GoldenNetlist,
      q4GoldenLadderStl,
      makeFailure({
        caseName: '壹、檢視計量值與切斷值',
        failCode: 'ERR_Q4_COMP_LT3',
        failedComponent: 'D2',
      }),
      { questionId: 'q4', hmiConfig: q4BuiltinHmi },
    );
    expect(d2Slice.targetOutputs).toContain('D2');
    expect(d2Slice.rungs.length).toBeGreaterThan(0);
    expect(d2Slice.includedRungIndices).toContain(23); // ADPRW + DDIV
    expect(d2Slice.includedRungIndices).toContain(24); // MOV D110 D2
    expect(d2Slice.dslSliceText).toContain('ADPRW');
  });

  it('Hardening v4: matches HMI register (D104) / blinkBit (M190) bindings and pulls main-bus D8420/D8421 init rung into ADPRW slices', () => {
    // 1. Q3 failedComponent = 'D104'（targetId 為 DD104、register 為 D104）須命中並顯示 [相關 HMI 元件綁定]
    const d104Slice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({
        caseName: '貳、寸動進給速度換算',
        failCode: 'ERR_Q3_JOG_FREQ_CALC',
        failedComponent: 'D104',
      }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(d104Slice.targetOutputs).toContain('D104');
    expect(d104Slice.includedRungIndices).toContain(6);
    expect(d104Slice.wiringSummaryText).toContain('[相關 HMI 元件綁定]');
    expect(d104Slice.wiringSummaryText).toContain('DD104 (NUMERIC_DISPLAY) -> D104');

    // 2. Q3 failedComponent = 'M190'（A 點 D120 之 blinkBit）須命中並顯示 [相關 HMI 元件綁定]
    const m190Slice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({
        caseName: '肆、原點復歸',
        failCode: 'ERR_Q3_HOME_HIGH_SPEED',
        failedComponent: 'M190',
      }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(m190Slice.targetOutputs).toContain('M190');
    expect(m190Slice.includedRungIndices).toContain(4);
    expect(m190Slice.wiringSummaryText).toContain('[相關 HMI 元件綁定]');
    expect(m190Slice.wiringSummaryText).toContain('D120 (NUMERIC_DISPLAY 閃爍位元) -> M190');

    // 3. 主母線設定 D8420 / D8421 通訊參數時，切片 ADPRW 目標 D2 須自動帶入該主母線通訊初始化階梯
    const customAdprwProg: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          comment: '主母線初始化 CH2 RS-485 參數',
          condition: { type: 'CONTACT_NO', operand: 'M8411' },
          outputs: [
            { output: { type: 'COIL_MOV', s: 'H1091', d: 'D8420' } },
            { output: { type: 'COIL_MOV', s: 'H1', d: 'D8421' } },
          ],
        },
        {
          rungIndex: 1,
          comment: '無關階梯',
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M99' } }],
        },
        {
          rungIndex: 2,
          comment: '讀取秤重值並轉存 D2',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            {
              output: {
                type: 'COIL_ADPRW',
                station: 'H1',
                funcCode: 'H3',
                modbusAddr: 'K2306',
                count: 'H2',
                dest: 'D100',
              },
            },
            { output: { type: 'COIL_MOV', s: 'D100', d: 'D2' } },
          ],
        },
      ],
    };
    const adprwSlice = sliceForFailure(
      q4GoldenNetlist,
      customAdprwProg,
      makeFailure({
        caseName: '壹、秤重讀值',
        failCode: 'ERR_Q4_COMP_LT3',
        failedComponent: 'D2',
      }),
      { questionId: 'q4', hmiConfig: q4BuiltinHmi },
    );
    expect(adprwSlice.includedRungIndices).toContain(0); // D8420 / D8421 主母線初始化必帶入
    expect(adprwSlice.includedRungIndices).toContain(2); // ADPRW + MOV D100 D2
    expect(adprwSlice.includedRungIndices).not.toContain(1); // 無關階梯排除
  });

  it('Hardening v5: slices Q2 HMI BIT_LAMP bound to physical input X6 via forcedInputAddrs without MISSING_OUTPUT_WIRING', () => {
    const emsX6Hmi: HmiScreenConfig = {
      ...q2GoldenHmi,
      elements: q2GoldenHmi.elements.map((el) =>
        el.kind === 'BIT_LAMP' && el.targetId === 'EMS'
          ? { ...el, device: 'X6', invert: true }
          : el,
      ),
    };

    const emsSlice = sliceForFailure(
      q2GoldenNetlist,
      q2GoldenLadderStl,
      makeFailure({
        caseName: '七、EMS 急停與 TH 未復歸解除',
        failCode: 'ERR_Q2_EMS_STOP',
        failedComponent: 'EMS',
      }),
      { questionId: 'q2', hmiConfig: emsX6Hmi },
    );

    expect(emsSlice.rungs.length).toBeGreaterThan(0);
    expect(emsSlice.wiringSummaryText).toContain('[相關 HMI 元件綁定]');
    expect(emsSlice.wiringSummaryText).toContain('EMS (BIT_LAMP) -> X6');
    expect(emsSlice.staticHints.some((h) => h.code === 'MISSING_OUTPUT_WIRING')).toBe(false);
  });

  it('Hardening v5: handles Q3 SERVO compliance slicing/hints and keeps M8003 non-expandable', () => {
    // 1. Q3 failedComponent='SERVO' + failCode='ERR_SERVO_OPC_MISSING' 須切出有效階梯並給出 COMPLIANCE_WIRING_FAULT 離線指引
    const servoSlice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({
        caseName: '§9 其他規定（伺服驅動器 CN1 接線）',
        failCode: 'ERR_SERVO_OPC_MISSING',
        failedComponent: 'SERVO',
        errorMsg: '缺少 CN1-7 (OPC) → DC 24V+ 接線',
      }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(servoSlice.rungs.length).toBeGreaterThan(0);
    const opcHint = servoSlice.staticHints.find((h) => h.code === 'COMPLIANCE_WIRING_FAULT');
    expect(opcHint).toBeDefined();
    expect(opcHint?.detail).toContain('OPC');
    expect(opcHint?.detail).toContain('SG');

    // 同步確認其餘 Q3 合規錯誤碼亦觸發 COMPLIANCE_WIRING_FAULT
    for (const [failCode, failedComponent, expectedKeyword] of [
      ['ERR_LIMIT_NOT_LIGHT_ON_NC', 'LSL', 'Light-ON'],
      ['ERR_DOG_NOT_DARK_ON_NO', 'DOG', 'Dark-ON'],
      ['MPG_X5_CONFLICT', 'MPG', 'X5'],
    ] as const) {
      const s = sliceForFailure(
        q3GoldenNetlist,
        q3GoldenLadderStl,
        makeFailure({
          caseName: '§9 其他規定',
          failCode,
          failedComponent,
        }),
        { questionId: 'q3', hmiConfig: q3BuiltinHmi },
      );
      const hint = s.staticHints.find((h) => h.code === 'COMPLIANCE_WIRING_FAULT');
      expect(hint, `${failCode} should emit COMPLIANCE_WIRING_FAULT`).toBeDefined();
      expect(hint?.detail).toContain(expectedKeyword);
    }

    // 2. M8003 屬唯讀系統繼電器，讀取 M8003 時絕不排入待展開寫入依賴佇列
    const m8003Prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          comment: '使用 M8003 驅動 Y0',
          condition: { type: 'CONTACT_NO', operand: 'M8003' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          comment: '合成異常寫入 M8003（若 M8003 被當成可展開內部繼電器就會被誤拉入）',
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M8003' } }],
        },
      ],
    };
    const m8003Slice = sliceForFailure(
      q1GoldenNetlist,
      m8003Prog,
      makeFailure({
        caseName: '測試 M8003',
        failCode: 'ERR_TEST',
        failedComponent: 'Y0',
      }),
      { questionId: 'q1' },
    );
    expect(m8003Slice.includedRungIndices).toEqual([0]);
    expect(m8003Slice.includedRungIndices).not.toContain(1);
  });

  it('Phase 8.1: slices Q6 SMC/INV/SV/M1_RUNNING/M2_HIGH, includes M8034 rung, maps PXS1–6, and gives PROX_POLARITY_MISMATCH hint', () => {
    // 1. M1_RUNNING → 展開至 MC1/SMC_START（Y11/Y13），且自動納入主母線 M8034 輸出禁止階梯與 PXS 3線輸入
    const m1Slice = sliceForFailure(
      q6GoldenNetlistPnp,
      q6GoldenLadderStl,
      makeFailure({
        caseName: '貳、自動操作',
        failCode: 'ERR_Q6_AUTO_S4_M1_RUN',
        failedComponent: 'M1_RUNNING',
      }),
      { questionId: 'q6' },
    );
    expect(m1Slice.targetOutputs).toEqual(expect.arrayContaining(['Y11', 'Y13']));
    expect(m1Slice.dslSliceText).toContain('M8034');
    expect(m1Slice.rungs.length).toBeGreaterThan(0);

    // 2. M2_HIGH → 展開至 MC2/INV_FWD/INV_SPS（Y12/Y14/Y15）
    const m2Slice = sliceForFailure(
      q6GoldenNetlistPnp,
      q6GoldenLadderStl,
      makeFailure({
        caseName: '貳、自動操作',
        failCode: 'ERR_Q6_AUTO_S5_M2_HIGH',
        failedComponent: 'M2_HIGH',
      }),
      { questionId: 'q6' },
    );
    expect(m2Slice.targetOutputs).toEqual(expect.arrayContaining(['Y12', 'Y14', 'Y15']));
    expect(m2Slice.dslSliceText).toContain('Y14');
    expect(m2Slice.dslSliceText).toContain('Y15');

    // 3. SV → 反查 PL3（Y3）
    const svSlice = sliceForFailure(
      q6GoldenNetlistPnp,
      q6GoldenLadderStl,
      makeFailure({
        caseName: '貳、自動操作',
        failCode: 'ERR_Q6_AUTO_S1_SV_ON',
        failedComponent: 'SV',
      }),
      { questionId: 'q6' },
    );
    expect(svSlice.targetOutputs).toContain('Y3');
    expect(svSlice.rungs.length).toBeGreaterThan(0);
    expect(svSlice.wiringSummaryText).toContain('PXS');

    // 4. PROX_POLARITY_MISMATCH → 給出免費離線 COMPLIANCE_WIRING_FAULT 提示
    const proxHintSlice = sliceForFailure(
      q6GoldenNetlistPnp,
      q6GoldenLadderStl,
      makeFailure({
        caseName: '§七 近接開關極性合規',
        failCode: 'PROX_POLARITY_MISMATCH',
        failedComponent: 'PXS1',
        errorMsg: 'PXS1 極性與 PLC S/S 衝突',
      }),
      { questionId: 'q6' },
    );
    const proxHint = proxHintSlice.staticHints.find((h) => h.code === 'COMPLIANCE_WIRING_FAULT');
    expect(proxHint).toBeDefined();
    expect(proxHint?.detail).toContain('PNP');
    expect(proxHint?.detail).toContain('NPN');
  });

  it('Phase 8 Polish (#4): NC_CONTACT_DOUBLE_INVERSION flags M-relay self-hold latches but never false-flags legitimate NC EMS/stop/fault rungs', () => {
    const ncStopNetlist: Netlist = {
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

    // 1. 正例：M 輔助繼電器自保持起保停誤對外接 NC 的 PB1 寫 ANI X1 → 必命中 NC_CONTACT_DOUBLE_INVERSION
    const mSelfHoldBuggy: LadderProgram = {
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
                  { type: 'CONTACT_NO', operand: 'M10' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M10' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M10' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };
    const posSlice = sliceForFailure(
      ncStopNetlist,
      mSelfHoldBuggy,
      makeFailure({ failedComponent: 'MC1' }),
    );
    expect(posSlice.staticHints.some((h) => h.code === 'NC_CONTACT_DOUBLE_INVERSION')).toBe(true);

    // 2. 反例：合法的 NC 急停／停機／警報觸發階梯（Q6 LDI X6->SET S100 與 LDI X17->OUT Y0 BZ、Q1 LDI X1->SET S31、Q3 LDI X7->OUT M351）
    //    全部絕不可誤報 NC_CONTACT_DOUBLE_INVERSION
    const q6Mc1Slice = sliceForFailure(
      q6GoldenNetlistPnp,
      q6GoldenLadderStl,
      makeFailure({ failCode: 'ERR_Q6_AUTO_S4_M1_RUN', failedComponent: 'M1_RUNNING' }),
      { questionId: 'q6' },
    );
    expect(q6Mc1Slice.staticHints.some((h) => h.code === 'NC_CONTACT_DOUBLE_INVERSION')).toBe(false);

    const q6BzSlice = sliceForFailure(
      q6GoldenNetlistPnp,
      q6GoldenLadderStl,
      makeFailure({ failCode: 'ERR_Q6_OL_SMC_BZ', failedComponent: 'BZ' }),
      { questionId: 'q6' },
    );
    expect(q6BzSlice.staticHints.some((h) => h.code === 'NC_CONTACT_DOUBLE_INVERSION')).toBe(false);

    const q1StlSlice = sliceForFailure(
      q1GoldenNetlist,
      q1GoldenLadderStl,
      makeFailure({ failCode: 'ERR_Q1_START_STAGE1', failedComponent: 'MC1' }),
      { questionId: 'q1' },
    );
    expect(q1StlSlice.staticHints.some((h) => h.code === 'NC_CONTACT_DOUBLE_INVERSION')).toBe(false);

    const q3AlarmSlice = sliceForFailure(
      q3GoldenNetlist,
      q3GoldenLadderStl,
      makeFailure({ failCode: 'ERR_Q3_LSR_PROTECT', failedComponent: 'M351' }),
      { questionId: 'q3', hmiConfig: q3BuiltinHmi },
    );
    expect(q3AlarmSlice.staticHints.some((h) => h.code === 'NC_CONTACT_DOUBLE_INVERSION')).toBe(false);
  });

  it('Phase 8 Polish (#5): LATCHED_DEVICE_RETENTION_HINT fires for FX3U retentive M500–M1023 / C100–C199 on power/restart failures and stays silent otherwise', () => {
    const simpleNetlist: Netlist = {
      nodes: [
        { id: 'p24', type: 'POWER_POS' },
        { id: 'p0', type: 'POWER_GND' },
        { id: 'ss', type: 'PLC_SS' },
        { id: 'x0', type: 'PLC_IN', address: 'X0' },
        { id: 'pb_a', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', pin: 'A' },
        { id: 'pb_b', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', pin: 'B' },
        { id: 'com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM1' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'p24', to: 'ss' },
        { id: 'e2', from: 'x0', to: 'pb_a' },
        { id: 'e3', from: 'pb_b', to: 'p0' },
        { id: 'e4', from: 'p24', to: 'com1' },
        { id: 'e5', from: 'y0', to: 'mc1_a' },
        { id: 'e6', from: 'mc1_b', to: 'p0' },
      ],
    };

    const retentiveMProg: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M500' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M500' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    // 1. 正例 A：M500（停電保持區）＋ 斷電復電相關失敗 → 命中 LATCHED_DEVICE_RETENTION_HINT (MEDIUM)
    const hitM = sliceForFailure(
      simpleNetlist,
      retentiveMProg,
      makeFailure({
        caseName: '伍、出料斷電復電檢核',
        failCode: 'ERR_Q4_POWER_OUTAGE_RESTORE',
        errorMsg: 'NFB 斷電冷重啟後狀態仍殘留未清除',
        failedComponent: 'MC1',
      }),
    );
    const mHint = hitM.staticHints.find((h) => h.code === 'LATCHED_DEVICE_RETENTION_HINT');
    expect(mHint).toBeDefined();
    expect(mHint?.severity).toBe('MEDIUM');
    expect(mHint?.relatedDevices).toContain('M500');

    // 2. 正例 B：C100（停電保持計數器）＋ 冷重啟鎖定失敗 → 命中 LATCHED_DEVICE_RETENTION_HINT
    const retentiveCProg: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_CNT', operand: 'C100', preset: 3 } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'C100' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };
    const hitC = sliceForFailure(
      simpleNetlist,
      retentiveCProg,
      makeFailure({
        caseName: '復電初始化檢核',
        failCode: 'ERR_COLD_RESTART_LATCH',
        errorMsg: '停電重啟後計數值殘留',
        failedComponent: 'MC1',
      }),
    );
    const cHint = hitC.staticHints.find((h) => h.code === 'LATCHED_DEVICE_RETENTION_HINT');
    expect(cHint).toBeDefined();
    expect(cHint?.relatedDevices).toContain('C100');

    // 3. 反例 A：使用一般非保持區 M10 / C0，即使為斷電失敗也不得誤報
    const generalProg: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M10' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M10' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };
    const missGeneral = sliceForFailure(
      simpleNetlist,
      generalProg,
      makeFailure({
        caseName: '伍、出料斷電復電檢核',
        failCode: 'ERR_Q4_POWER_OUTAGE_RESTORE',
        errorMsg: 'NFB 斷電復電異常',
        failedComponent: 'MC1',
      }),
    );
    expect(
      missGeneral.staticHints.some((h) => h.code === 'LATCHED_DEVICE_RETENTION_HINT'),
    ).toBe(false);

    // 4. 反例 B：雖有 M500，但失敗項目與斷電／重啟／保持無關，不得無故彈出干擾提示
    const missNonPower = sliceForFailure(
      simpleNetlist,
      retentiveMProg,
      makeFailure({
        caseName: '貳、正常啟動順序',
        failCode: 'ERR_Q1_START_STAGE1',
        errorMsg: '馬達未於 5 秒內啟動',
        failedComponent: 'MC1',
      }),
    );
    expect(
      missNonPower.staticHints.some((h) => h.code === 'LATCHED_DEVICE_RETENTION_HINT'),
    ).toBe(false);
  });
});
