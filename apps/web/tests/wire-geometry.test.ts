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
