import { execFileSync } from 'node:child_process';
import {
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
  q6GoldenNetlistNpn,
  q6GoldenNetlistPnp,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';

function runBatchEvaluate(
  cliRelPath: string,
  payloads: ReadonlyArray<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const ndjson = payloads.map((p) => JSON.stringify(p)).join('\n') + '\n';
  const stdout = execFileSync('node', [cliRelPath, '--batch'], {
    input: ndjson,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return stdout
    .trim()
    .split('\n')
    .filter((line: string) => line.trim().length > 0)
    .map((line: string) => JSON.parse(line) as Record<string, unknown>);
}

describe('Phase M2 ai-pipeline evaluate.mjs (Q1–Q6 5-layer snapshot, whitelist & STATE-DIFF)', () => {
  it('evaluates Q1–Q6 (including Q2 HMI & Q6 PNP/NPN) with valid 5-layer context <= 2200 tokens and M1-aligned whitelists', () => {
    const payloads: Array<Record<string, unknown>> = [
      {
        mutationId: 'golden_q1',
        mode: 'GRADE',
        questionId: 'q1',
        netlist: q1GoldenNetlist,
        ladder: q1GoldenLadderStl,
      },
      {
        mutationId: 'golden_q2',
        mode: 'GRADE',
        questionId: 'q2',
        netlist: q2GoldenNetlist,
        ladder: q2GoldenLadderStl,
        hmiConfig: q2GoldenHmi,
      },
      {
        mutationId: 'golden_q3',
        mode: 'GRADE',
        questionId: 'q3',
        netlist: q3GoldenNetlist,
        ladder: q3GoldenLadderStl,
        hmiConfig: q3BuiltinHmi,
      },
      {
        mutationId: 'golden_q4',
        mode: 'GRADE',
        questionId: 'q4',
        netlist: q4GoldenNetlist,
        ladder: q4GoldenLadderStl,
        hmiConfig: q4BuiltinHmi,
      },
      {
        mutationId: 'golden_q5',
        mode: 'GRADE',
        questionId: 'q5',
        netlist: q5GoldenNetlist,
        ladder: q5GoldenLadderStl,
      },
      {
        mutationId: 'golden_q6_pnp',
        mode: 'GRADE',
        questionId: 'q6',
        q6PlcInputType: 'PNP',
        netlist: q6GoldenNetlistPnp,
        ladder: q6GoldenLadderStl,
      },
      {
        mutationId: 'golden_q6_npn',
        mode: 'GRADE',
        questionId: 'q6',
        q6PlcInputType: 'NPN',
        netlist: q6GoldenNetlistNpn,
        ladder: q6GoldenLadderStl,
      },
    ];

    const results = runBatchEvaluate('ai-pipeline/evaluate.mjs', payloads);
    expect(results).toHaveLength(7);

    for (const res of results) {
      expect(res.ok).toBe(true);
      expect(res.passed).toBe(true);

      const ctx = res.tutorContext as {
        text: string;
        estimatedTokens: number;
        questionKey: string;
      };
      expect(ctx.estimatedTokens).toBeGreaterThan(50);
      expect(ctx.estimatedTokens).toBeLessThanOrEqual(2200);
      expect(ctx.text).toContain('[META]');
      expect(ctx.text).toContain('[WIRING]');
      expect(ctx.text).toContain('[GRADE]');

      const wl = res.whitelist as {
        questionId: string;
        rungCount: number;
        wiringNodeIds: string[];
        wiringPinIds: string[];
        hmiTargetIds?: string[];
        plantComponentIds: string[];
        guideUnitIds: string[];
      };
      expect(wl.rungCount).toBeGreaterThan(0);
      expect(wl.wiringNodeIds).toContain('plc_unit');
      expect(wl.wiringPinIds.length).toBeGreaterThan(5);
      expect(wl.plantComponentIds.length).toBeGreaterThan(5);
      expect(wl.guideUnitIds.length).toBeGreaterThan(0);

      if (wl.questionId === 'q2') {
        expect(wl.hmiTargetIds?.length ?? 0).toBeGreaterThan(0);
        expect(wl.hmiTargetIds).toContain('PL1');
      } else {
        expect(wl.hmiTargetIds ?? []).toHaveLength(0);
      }
    }
  });

  it('supports dual-snapshot STATE-DIFF mode and FREE_SIM live physical telemetry via cli/evaluate.mjs', () => {
    const q6Broken = JSON.parse(JSON.stringify(q6GoldenNetlistPnp)) as {
      nodes: Array<Record<string, unknown>>;
      edges: Array<Record<string, string>>;
    };
    for (const edge of q6Broken.edges) {
      if (edge.to === 'plc_ss' && edge.from === 'pwr_0v') {
        edge.from = 'pwr_24v';
      }
    }

    const results = runBatchEvaluate('ai-pipeline/cli/evaluate.mjs', [
      {
        mutationId: 'q6_dual_diff',
        mode: 'GRADE',
        questionId: 'q6',
        q6PlcInputType: 'PNP',
        netlist: q6Broken,
        ladder: q6GoldenLadderStl,
        after: {
          netlist: q6GoldenNetlistPnp,
          ladder: q6GoldenLadderStl,
          q6PlcInputType: 'PNP',
        },
      },
      {
        mutationId: 'q2_free_sim',
        mode: 'FREE_SIM',
        questionId: 'q2',
        netlist: q2GoldenNetlist,
        ladder: q2GoldenLadderStl,
        hmiConfig: q2GoldenHmi,
        simActions: [
          { action: 'SET_SWITCH', target: 'COS1', value: '1', advanceMs: 200 },
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 1000 },
        ],
      },
    ]);

    expect(results).toHaveLength(2);

    const diffRes = results[0]!;
    expect(diffRes.ok).toBe(true);
    expect(diffRes.passed).toBe(false);
    expect(diffRes.fixOutcome).toBe('FIXED');
    expect(typeof diffRes.stateDiff).toBe('string');
    expect(diffRes.stateDiff as string).toContain('[STATE-DIFF]');
    expect(diffRes.stateDiff as string).toContain('RESULT=PASS');

    const simRes = results[1]!;
    expect(simRes.ok).toBe(true);
    expect(simRes.mode).toBe('FREE_SIM');
    const liveSection = (simRes.tutorContext as { sections: { live: string } }).sections.live;
    expect(liveSection).toContain('[LIVE]');
    expect(liveSection).toContain('PUMPS=M1');
  });
});
