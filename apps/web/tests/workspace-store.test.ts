import type { Netlist } from '@laddernet/core-wiring';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { q1GoldenNetlist } from '@laddernet/questions';
import { loadQuestionUi } from '../src/questions/registry.js';
import { useLadderStore, useWiringStore } from '../src/store/useWorkspaceStore.js';

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('Phase 3.6: strict user-netlist preservation & smart addWire guards', () => {
  beforeAll(async () => {
    await loadQuestionUi('q1');
  });

  beforeEach(() => {
    useWiringStore.getState().setActiveQuestion('q1');
    useLadderStore.getState().clearProgram();
  });

  it('intercepts redundant same-net wire additions and returns ALREADY_CONNECTED', () => {
    const store = useWiringStore.getState();
    store.placeComponent('PB1');
    store.placeComponent('PB2');

    const r1 = useWiringStore.getState().addWire('psu_dc_pos', 'pb1_sw_a', 'DC_BLUE');
    const r2 = useWiringStore.getState().addWire('pb1_sw_a', 'pb2_sw_a', 'DC_BLUE');
    const r3 = useWiringStore.getState().addWire('psu_dc_pos', 'pb2_sw_a', 'DC_BLUE');

    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true });
    expect(r3).toEqual({ ok: false, reason: 'ALREADY_CONNECTED' });
    expect(useWiringStore.getState().netlist.edges).toHaveLength(2);
  });

  it('NEVER overwrites custom user wiring across Stage 1 -> 2 -> 3 -> 0 -> 3 or demo ladder loading', () => {
    // 將標準接線中的 PB2 由 X2 改接到 X5（完全合法自由接線），作為使用者自訂接線
    const customNetlist: Netlist = cloneJson(q1GoldenNetlist);
    for (const e of customNetlist.edges) {
      if (e.from === 'plc_x2') e.from = 'plc_x5';
      if (e.to === 'plc_x2') e.to = 'plc_x5';
    }

    useWiringStore.getState().importNetlist(customNetlist);
    const audit = useWiringStore.getState().runWiringAudit();
    expect(audit.passed).toBe(true);

    // 進入關卡 2、載入兩套示範階梯圖、F4 轉換、進入關卡 3、切往關卡 0 再切回關卡 3
    useWiringStore.getState().setStage(2);
    useLadderStore.getState().loadGoldenProgram();
    useLadderStore.getState().loadGoldenStlProgram();
    const f4 = useLadderStore.getState().convertF4();
    expect(f4.ok).toBe(true);

    useWiringStore.getState().setStage(3);
    useWiringStore.getState().setStage(0);
    useWiringStore.getState().setStage(3);

    // 使用者自訂的 PB2 -> X5 接線必須 100% 完好保留，絕不可被偷換成 X2
    const finalEdges = useWiringStore.getState().netlist.edges;
    const hasCustomX5 = finalEdges.some(
      (e) =>
        (e.from === 'pb2_sw_b' && e.to === 'plc_x5') ||
        (e.to === 'pb2_sw_b' && e.from === 'plc_x5'),
    );
    const hasGoldenX2 = finalEdges.some(
      (e) => e.from === 'plc_x2' || e.to === 'plc_x2',
    );
    expect(hasCustomX5).toBe(true);
    expect(hasGoldenX2).toBe(false);
  });

  it('applies standard golden wiring ONLY when loadGoldenWiring or skipWiringAndEnterStage2 is explicitly called', () => {
    expect(useWiringStore.getState().netlist.edges).toHaveLength(0);

    useWiringStore.getState().skipWiringAndEnterStage2();
    expect(useWiringStore.getState().stage).toBe(2);
    expect(useWiringStore.getState().wiringStagePassed).toBe(true);
    expect(useWiringStore.getState().netlist.edges.length).toBeGreaterThan(30);
  });
});
