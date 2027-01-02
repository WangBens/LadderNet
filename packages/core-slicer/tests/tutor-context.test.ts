import { runTestbench, type FailureReportItem } from '@laddernet/core-grader';
import {
  Q1PlantModel,
  Q2PlantModel,
  Q3PlantModel,
  Q4PlantModel,
  Q5PlantModel,
  Q6PlantModel,
} from '@laddernet/core-plant';
import type { LadderProgram, PlcMemory } from '@laddernet/core-plc';
import type { Netlist } from '@laddernet/core-wiring';
import {
  q1GoldenLadderStl,
  q1GoldenNetlist,
  q1TestbenchSuite,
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
  q6GoldenNetlistNpn,
  q6GoldenNetlistPnp,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import {
  buildTutorContext,
  computeTutorStateDiff,
  estimateTutorTokens,
} from '../src/tutor-context.js';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeSampleMemory(): PlcMemory {
  return {
    X: { X0: true, X1: false, X3: true },
    Y: { Y0: true, Y1: false, Y10: true },
    M: { 0: true, 10: true, 8000: true, 8013: true, 8034: false },
    S: { 20: true },
    T: {
      250: { en: true, accMs: 3200, presetMs: 5000, done: false },
      0: { en: false, accMs: 0, presetMs: 1000, done: false },
    },
    C: {
      0: { prevIn: false, acc: 2, preset: 3, done: false },
      253: { prevIn: false, acc: 1250, preset: 2147483647, done: false },
    },
    D: {
      0: 1000,
      1: 800,
      2: 450,
      5: 0,
      8340: 5000,
    },
    edgePrev: {},
    elapsedMs: 12400,
    scanCount: 620,
    powered: true,
  };
}

describe('Phase M1: core-slicer tutor-context (5-layer compressed snapshot & STATE-DIFF)', () => {
  it('builds 5-layer compressed snapshots across all 6 questions (Q1–Q6) within token budget', () => {
    const cases = [
      {
        id: 'q1',
        netlist: q1GoldenNetlist,
        program: q1GoldenLadderStl,
        hmi: null,
        plant: new Q1PlantModel().getSnapshot(),
        expectedPlc: 'FX3U-32MR',
        expectedPlantToken: 'MOTORS=',
      },
      {
        id: 'q2',
        netlist: q2GoldenNetlist,
        program: q2GoldenLadderStl,
        hmi: q2GoldenHmi,
        plant: new Q2PlantModel().getSnapshot(),
        expectedPlc: 'FX3U-32MR',
        expectedPlantToken: 'WATER=',
      },
      {
        id: 'q3',
        netlist: q3GoldenNetlist,
        program: q3GoldenLadderStl,
        hmi: q3BuiltinHmi,
        plant: new Q3PlantModel().getSnapshot(),
        expectedPlc: 'FX3U-32MT',
        expectedPlantToken: 'POS=',
      },
      {
        id: 'q4',
        netlist: q4GoldenNetlist,
        program: q4GoldenLadderStl,
        hmi: q4BuiltinHmi,
        plant: new Q4PlantModel().getSnapshot(),
        expectedPlc: 'FX3U-32MR',
        expectedPlantToken: 'WEIGHT=',
      },
      {
        id: 'q5',
        netlist: q5GoldenNetlist,
        program: q5GoldenLadderStl,
        hmi: null,
        plant: new Q5PlantModel().getSnapshot(),
        expectedPlc: 'FX3U-32MR',
        expectedPlantToken: 'DOOR=',
      },
      {
        id: 'q6',
        netlist: q6GoldenNetlistPnp,
        program: q6GoldenLadderStl,
        hmi: null,
        plant: new Q6PlantModel().getSnapshot(),
        expectedPlc: 'FX3U-32MR',
        expectedPlantToken: 'SV(PL3)=',
      },
    ] as const;

    const sampleMem = makeSampleMemory();

    for (const c of cases) {
      const snap = buildTutorContext({
        questionId: c.id,
        stage: 'simulate',
        netlist: c.netlist,
        program: c.program,
        hmiConfig: c.hmi,
        plcMemory: sampleMem,
        plantSnapshot: c.plant,
        q6PlcInputType: 'PNP',
      });

      expect(snap.questionKey).toBe(c.id);
      expect(snap.text).toContain('[META]');
      expect(snap.text).toContain('[WIRING]');
      expect(snap.text).toContain('[PLC]');
      expect(snap.text).toContain('[LIVE]');
      expect(snap.text).toContain('[GRADE]');
      expect(snap.sections.meta).toContain(`PLC=${c.expectedPlc}`);
      expect(snap.sections.live).toContain(c.expectedPlantToken);
      // 稀疏狀態：保留非零 T/C/D（含 C253），不輸出為 0 的 T0/D5 與雜訊 M8000/M8013
      expect(snap.sections.live).toContain('C253=1250');
      expect(snap.sections.live).toContain('T250=32/50');
      expect(snap.sections.live).not.toContain('D5=0');
      expect(snap.sections.live).not.toContain('M8013');
      // 嚴格剔除 React Flow 座標與 edge.id
      expect(snap.sections.wiring).not.toContain('"position"');
      expect(snap.sections.wiring).not.toContain('e_');
      // 嚴格守住 ≤ 2200 tokens 預算
      expect(snap.estimatedTokens).toBeLessThanOrEqual(2200);
      expect(estimateTutorTokens(snap.text)).toBeLessThanOrEqual(2200);
    }

    // Q6 NPN 極性獨立驗證
    const q6Npn = buildTutorContext({
      questionId: '01300-10802106',
      stage: 'wiring',
      netlist: q6GoldenNetlistNpn,
      program: q6GoldenLadderStl,
      q6PlcInputType: 'NPN',
    });
    expect(q6Npn.questionKey).toBe('q6');
    expect(q6Npn.sections.wiring).toContain('INPUT_TYPE=NPN');
    expect(q6Npn.sections.wiring).toContain('PROX:');
    // 關卡 1 接線階段省略階梯圖
    expect(q6Npn.sections.plc).toContain('關卡 1 外部接線階段省略階梯圖');
    expect(q6Npn.sections.plc).not.toContain('R0:');
  });

  it('uses sliceForFailure and includes staticHints when focusedFailure is provided', () => {
    // 故意將 Q1 TH1 改為 NO 製造跨層雙重反轉錯誤
    const badNet: Netlist = cloneJson(q1GoldenNetlist);
    for (const n of badNet.nodes) {
      if (n.componentId === 'TH1' && n.type === 'CONTACT_PIN') {
        n.contactType = 'NO';
      }
    }
    const report = runTestbench(badNet, q1GoldenLadderStl, q1TestbenchSuite);
    const firstFailure: FailureReportItem | undefined = report.caseResults
      .flatMap((c) => c.failures)
      .find((f) => f.failedComponent === 'TH1' || f.tier === 'PRIMARY');
    expect(firstFailure).toBeDefined();

    const snap = buildTutorContext({
      questionId: 'q1',
      stage: 'simulate',
      netlist: badNet,
      program: q1GoldenLadderStl,
      gradeReport: report,
      focusedFailure: firstFailure!,
    });

    expect(snap.slice).not.toBeNull();
    expect(snap.sections.plc).toContain('MODE=SLICE');
    expect(snap.sections.grade).toContain('FOCUS:');
    expect(snap.sections.grade).toContain(firstFailure!.failCode);
    expect(snap.estimatedTokens).toBeLessThanOrEqual(2200);
  });

  it('enforces token budget safely on huge ladder programs while preserving cursor neighborhood', () => {
    const hugeProgram: LadderProgram = {
      rungs: Array.from({ length: 320 }, (_, idx) => ({
        rungIndex: idx,
        condition: {
          type: 'SERIES',
          children: [
            { type: 'CONTACT_NO', operand: idx === 0 ? 'M8002' : 'X0' },
            { type: 'CONTACT_NC', operand: 'X1' },
            { type: 'CONTACT_NO', operand: `M${idx}` },
            { type: 'CONTACT_NC', operand: `M${idx + 1}` },
          ],
        },
        outputs: [
          { output: { type: 'COIL_OUT', operand: `M${idx + 2}` } },
          { output: { type: 'COIL_SET', operand: `M${idx + 3}` } },
        ],
      })),
    };

    const snap = buildTutorContext({
      questionId: 'q1',
      stage: 'ladder',
      netlist: q1GoldenNetlist,
      program: hugeProgram,
      activeRungIndex: 95,
      maxTokens: 2200,
    });

    expect(snap.truncated).toBe(true);
    expect(snap.estimatedTokens).toBeLessThanOrEqual(2200);
    expect(snap.sections.plc).toContain('R0:'); // 保留 M8002 初始化階
    expect(snap.sections.plc).toContain('R95:'); // 優先保留游標鄰近階梯
    expect(snap.sections.meta).toContain('[META]');
    expect(snap.sections.grade).toContain('[GRADE]');
  });

  it('computes null diff when unchanged and concise 3–8 line [STATE-DIFF] when wiring/ladder/HMI/grade change', () => {
    const baseSnap = buildTutorContext({
      questionId: 'q2',
      stage: 'ladder',
      netlist: q2GoldenNetlist,
      program: q2GoldenLadderStl,
      hmiConfig: q2GoldenHmi,
    });

    const identicalSnap = buildTutorContext({
      questionId: 'q2',
      stage: 'ladder',
      netlist: cloneJson(q2GoldenNetlist),
      program: cloneJson(q2GoldenLadderStl),
      hmiConfig: cloneJson(q2GoldenHmi),
    });

    expect(computeTutorStateDiff(baseSnap, identicalSnap)).toBeNull();

    // 修改一條接線、一階階梯圖與一個 HMI 綁定
    const modNet = cloneJson(q2GoldenNetlist);
    modNet.edges = modNet.edges.slice(0, -1);
    const modProg = cloneJson(q2GoldenLadderStl);
    modProg.rungs[0] = {
      rungIndex: 0,
      condition: { type: 'CONTACT_NO', operand: 'M8002' },
      outputs: [{ output: { type: 'COIL_SET', operand: 'M99' } }],
    };
    const modHmi = cloneJson(q2GoldenHmi);
    const lamp = modHmi.elements.find((e) => e.kind === 'BIT_LAMP');
    if (lamp && lamp.kind === 'BIT_LAMP') {
      lamp.device = 'Y17';
    }

    const nextSnap = buildTutorContext({
      questionId: 'q2',
      stage: 'ladder',
      netlist: modNet,
      program: modProg,
      hmiConfig: modHmi,
    });

    const diff = computeTutorStateDiff(baseSnap, nextSnap);
    expect(diff).not.toBeNull();
    expect(diff!.startsWith('[STATE-DIFF]')).toBe(true);
    const lineCount = diff!.split('\n').length;
    expect(lineCount).toBeGreaterThanOrEqual(2);
    expect(lineCount).toBeLessThanOrEqual(8);
    expect(diff!).toContain('~PLC:');
    expect(diff!).toContain('~HMI:');
  });
});
