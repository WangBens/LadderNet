import { describe, expect, it } from 'vitest';
import {
  computeOrthogonalJunctionDots,
  parseOrthogonalPath,
  type OrthogonalEdgeInput,
} from '../src/utils/wireGeometry.js';

describe('Phase 3.2: orthogonal wire geometric T-junction dot detection', () => {
  it('parses M/L/H/V/Q orthogonal SVG paths cleanly', () => {
    const pts = parseOrthogonalPath('M 423 74L 423 54L 473 54L 473 74');
    expect(pts).toEqual([
      { x: 423, y: 74 },
      { x: 423, y: 54 },
      { x: 473, y: 54 },
      { x: 473, y: 74 },
    ]);
  });

  it('draws blue T-junction dots on top +24V busbar and ignores simple 90-degree L-corners', () => {
    const edges: OrthogonalEdgeInput[] = [
      // +24V -> PB1 -> PB2 -> SR 13-14 藍色水平母線（±0.6px 浮點微差測試）
      {
        id: 'e1',
        fromPin: 'pwr_24v',
        toPin: 'pb1_sw_a',
        wireColor: 'DC_BLUE',
        svgPath: 'M 223 245 L 223 54 L 423 54 L 423 74',
      },
      {
        id: 'e2',
        fromPin: 'pb1_sw_a',
        toPin: 'pb2_sw_a',
        wireColor: 'DC_BLUE',
        svgPath: 'M 423.4 74 L 423.4 54.5 L 473 54.5 L 473 74',
      },
      {
        id: 'e3',
        fromPin: 'pb2_sw_a',
        toPin: 'sr_no0_a',
        wireColor: 'DC_BLUE',
        svgPath: 'M 473 74 L 473 54 L 673 54 L 673 74',
      },
    ];

    const res = computeOrthogonalJunctionDots(edges);
    // 應只在 PB1 (423, 54) 與 PB2 (473, 54) 畫藍點；L 轉角 (223, 54) 與 (673, 54) 嚴禁畫點！
    expect(res.dots).toHaveLength(2);
    expect(res.dots.every((d) => d.color === 'DC_BLUE' && d.rayCount === 3)).toBe(true);
    const xs = res.dots.map((d) => Math.round(d.x)).sort((a, b) => a - b);
    expect(xs).toEqual([423, 473]);
    expect(res.pinsCoveredByBusDot.has('pb1_sw_a')).toBe(true);
    expect(res.pinsCoveredByBusDot.has('pb2_sw_a')).toBe(true);
  });

  it('draws yellow T-dots on R1 busbar and emits ZERO dot where unconnected Y2->MC2 crosses R1', () => {
    const edges: OrthogonalEdgeInput[] = [
      // R1 黃色母線：plc_ac_l -> C0 -> C1 -> C2 -> C4
      {
        id: 'e_r1_0',
        fromPin: 'plc_ac_l',
        toPin: 'plc_c0',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 130, y: 290 },
          { x: 110, y: 290 },
          { x: 110, y: 428 },
          { x: 223, y: 428 },
          { x: 223, y: 408 },
        ],
      },
      {
        id: 'e_r1_1',
        fromPin: 'plc_c0',
        toPin: 'plc_c1',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 223, y: 408 },
          { x: 223, y: 428 },
          { x: 327, y: 428 },
          { x: 327, y: 408 },
        ],
      },
      {
        id: 'e_r1_2',
        fromPin: 'plc_c1',
        toPin: 'plc_c2',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 327, y: 408 },
          { x: 327, y: 428 },
          { x: 431, y: 428 },
          { x: 431, y: 408 },
        ],
      },
      {
        id: 'e_r1_4',
        fromPin: 'plc_c2',
        toPin: 'plc_c4',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 431, y: 408 },
          { x: 431, y: 428 },
          { x: 831, y: 428 },
          { x: 831, y: 408 },
        ],
      },
      // 無電氣連接垂直支線：Y2 (479, 408) -> MC2 (479, 454)，直接穿越 y=428 水平母線！
      {
        id: 'e_y2_mc2',
        fromPin: 'plc_y2',
        toPin: 'mc2_a',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 479, y: 408 },
          { x: 479, y: 454 },
        ],
      },
    ];

    const res = computeOrthogonalJunctionDots(edges);
    // C0 (223, 428), C1 (327, 428), C2 (431, 428) 為真正 T 字接點
    const xs = res.dots.map((d) => Math.round(d.x)).sort((a, b) => a - b);
    expect(xs).toEqual([223, 327, 431]);
    expect(res.dots.every((d) => d.color === 'AC_YELLOW')).toBe(true);
    // 驗證異電位十字交叉點 (479, 428) 嚴格無圓點！
    expect(res.dots.some((d) => Math.abs(d.x - 479) < 5)).toBe(false);
  });

  it('draws 4-way yellow junction dot at MC1/MC2/MC3 -> SR 23-24 tie point and flags mixed AC/DC color', () => {
    const mcEdges: OrthogonalEdgeInput[] = [
      {
        id: 'e_mc1',
        fromPin: 'mc1_b',
        toPin: 'mc2_b',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 375, y: 522 },
          { x: 375, y: 542 },
          { x: 479, y: 542 },
          { x: 479, y: 522 },
        ],
      },
      {
        id: 'e_mc3',
        fromPin: 'mc3_b',
        toPin: 'mc2_b',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 527, y: 522 },
          { x: 527, y: 542 },
          { x: 479, y: 542 },
          { x: 479, y: 522 },
        ],
      },
      {
        id: 'e_sr23',
        fromPin: 'mc2_b',
        toPin: 'sr_no1_a',
        wireColor: 'AC_YELLOW',
        points: [
          { x: 479, y: 522 },
          { x: 479, y: 562 },
        ],
      },
    ];

    const res = computeOrthogonalJunctionDots(mcEdges);
    expect(res.dots).toHaveLength(1);
    expect(Math.round(res.dots[0]!.x)).toBe(479);
    expect(Math.round(res.dots[0]!.y)).toBe(542);
    expect(res.dots[0]!.rayCount).toBe(4);
    expect(res.dots[0]!.color).toBe('AC_YELLOW');

    // 混色檢核：其中一條誤用藍線時標示 MIXED
    const mixedEdges = mcEdges.map((e, i) =>
      i === 1 ? { ...e, wireColor: 'DC_BLUE' as const } : e,
    );
    const mixedRes = computeOrthogonalJunctionDots(mixedEdges);
    expect(mixedRes.dots[0]!.color).toBe('MIXED');
  });
});

import {
  arePinsInSameNet,
  computeSharedBusPaths,
  rebalanceSameColorNetMst,
  type PinAnchor,
  type Point2D,
  type SimpleWireEdge,
} from '../src/utils/wireGeometry.js';

describe('Phase 3.6: same-net detection, MST shortest-path & Shared Bus Y routing', () => {
  it('detects direct and transitive same-net connectivity via arePinsInSameNet', () => {
    const edges: SimpleWireEdge[] = [
      { id: 'e1', from: 'pwr_24v', to: 'pb1_sw_a', wireColor: 'DC_BLUE' },
      { id: 'e2', from: 'pb1_sw_a', to: 'sr_no0_a', wireColor: 'DC_BLUE' },
    ];
    expect(arePinsInSameNet(edges, 'pwr_24v', 'sr_no0_a')).toBe(true);
    expect(arePinsInSameNet(edges, 'sr_no0_a', 'pwr_24v')).toBe(true);
    expect(arePinsInSameNet(edges, 'pwr_24v', 'pb2_sw_a')).toBe(false);
  });

  it('re-chains arbitrary star click order into Manhattan MST without merging different colors', () => {
    const coords = new Map<string, Point2D>([
      ['pwr_24v', { x: 223, y: 245 }],
      ['pb1_sw_a', { x: 423, y: 74 }],
      ['pb2_sw_a', { x: 473, y: 74 }],
      ['sr_no0_a', { x: 673, y: 74 }],
      ['plc_ac_l', { x: 130, y: 290 }],
    ]);

    // 使用者刻意亂序星狀點擊：+24V -> SR、+24V -> PB2、+24V -> PB1（外加一條不同色黃線）
    const rawEdges: SimpleWireEdge[] = [
      { id: 'e_sr', from: 'pwr_24v', to: 'sr_no0_a', wireColor: 'DC_BLUE' },
      { id: 'e_pb2', from: 'pwr_24v', to: 'pb2_sw_a', wireColor: 'DC_BLUE' },
      { id: 'e_pb1', from: 'pwr_24v', to: 'pb1_sw_a', wireColor: 'DC_BLUE' },
      { id: 'e_ac', from: 'sr_no0_a', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
    ];

    const rebalanced = rebalanceSameColorNetMst(
      rawEdges,
      coords,
      'pwr_24v',
      'DC_BLUE',
      (from, to, color, idx) => ({ id: `mst_${idx}`, from, to, wireColor: color }),
    );

    const blueEdges = rebalanced.filter((e) => e.wireColor === 'DC_BLUE');
    const yellowEdges = rebalanced.filter((e) => e.wireColor === 'AC_YELLOW');
    expect(blueEdges).toHaveLength(3);
    // 不同色的黃線完全保留不被合併
    expect(yellowEdges).toEqual([rawEdges[3]]);

    const pairs = blueEdges
      .map((e) => [e.from, e.to].sort().join('--'))
      .sort();
    expect(pairs).toEqual([
      'pb1_sw_a--pb2_sw_a',
      'pb1_sw_a--pwr_24v',
      'pb2_sw_a--sr_no0_a',
    ]);
  });

  it('converges unequal-Y top pins onto ONE single Shared Bus Y and draws crisp blue T-dots', () => {
    const anchors = new Map<string, PinAnchor>([
      ['pwr_24v', { x: 223, y: 245, side: 'top' }],
      ['pb1_sw_a', { x: 423, y: 74, side: 'top' }],
      // PB2 刻意向上偏移 8px（y=66），確認所有橫線仍 100% 共線於 66 - 22 = 44，絕不出現雙平行線！
      ['pb2_sw_a', { x: 473, y: 66, side: 'top' }],
      ['sr_no0_a', { x: 673, y: 74, side: 'top' }],
    ]);
    const edges: SimpleWireEdge[] = [
      { id: 'e1', from: 'pwr_24v', to: 'pb1_sw_a', wireColor: 'DC_BLUE' },
      { id: 'e2', from: 'pb1_sw_a', to: 'pb2_sw_a', wireColor: 'DC_BLUE' },
      { id: 'e3', from: 'pb2_sw_a', to: 'sr_no0_a', wireColor: 'DC_BLUE' },
    ];

    const routed = computeSharedBusPaths(edges, anchors);
    expect(routed.size).toBe(3);

    const horizontalYs = new Set<number>();
    const junctionInputs: OrthogonalEdgeInput[] = [];
    for (const e of edges) {
      const r = routed.get(e.id)!;
      for (let i = 0; i < r.points.length - 1; i += 1) {
        const a = r.points[i]!;
        const b = r.points[i + 1]!;
        if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 1) {
          horizontalYs.add(a.y);
        }
      }
      junctionInputs.push({
        id: e.id,
        fromPin: e.from,
        toPin: e.to,
        wireColor: 'DC_BLUE',
        points: r.points,
      });
    }

    // 所有水平母線段僅有單一高度 y = 44（零雙平行線！）
    expect(Array.from(horizontalYs)).toEqual([44]);

    const junc = computeOrthogonalJunctionDots(junctionInputs);
    expect(junc.dots).toHaveLength(2);
    expect(junc.dots.map((d) => Math.round(d.x)).sort((a, b) => a - b)).toEqual([423, 473]);
    expect(junc.dots.every((d) => d.y === 44 && d.color === 'DC_BLUE')).toBe(true);
  });

  it('keeps opposite-facing 2-pin vertical connections straight without detouring onto any bus', () => {
    const anchors = new Map<string, PinAnchor>([
      ['pb2_sw_b', { x: 473, y: 152, side: 'bottom' }],
      ['plc_x2', { x: 473.5, y: 245, side: 'top' }],
    ]);
    const edges: SimpleWireEdge[] = [
      { id: 'e_pb2_x2', from: 'pb2_sw_b', to: 'plc_x2', wireColor: 'DC_BLUE' },
    ];

    const routed = computeSharedBusPaths(edges, anchors);
    const r = routed.get('e_pb2_x2')!;
    expect(r.points).toHaveLength(2);
    expect(r.points[0]!.x).toBe(473);
    expect(r.points[1]!.x).toBe(473);
    expect(r.points[0]!.y).toBe(152);
    expect(r.points[1]!.y).toBe(245);
  });
});
