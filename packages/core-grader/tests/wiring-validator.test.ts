import { describe, expect, it } from 'vitest';
import type { Netlist } from '@laddernet/core-wiring';
import { q1GoldenNetlist } from '@laddernet/questions';
import { validateWiringStage } from '../src/index.js';

function cloneNetlist(netlist: Netlist): Netlist {
  return JSON.parse(JSON.stringify(netlist)) as Netlist;
}

describe('Phase 2.7 / 2.9: validateWiringStage() — 9-Check AC/DC Free-Wiring Audit Engine', () => {
  it('passes all 9 checks on Q1 dual-domain (AC yellow + DC blue) golden netlist', () => {
    const res = validateWiringStage(q1GoldenNetlist, 'q1');
    expect(res.passed).toBe(true);
    expect(res.passedCount).toBe(9);
    expect(res.totalCount).toBe(9);
    expect(res.ioMapping.polarity).toBe('SINK');
    expect(res.ioMapping.plcAcPowered).toBe(true);
    expect(res.ioMapping.inputs.find((i) => i.address === 'X6')?.chainLabel).toBe('COS (位置2/NO)');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y4')?.chainLabel).toBe('MC1(NO) → PL1');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y4')?.powerDomain).toBe('AC');
  });

  it('allows free wiring: PB1 as NC, 3-pin COS on pos 1 (NC), SR feedback as SR_NC, shifted X12/Y14, and Source polarity', () => {
    const freeNetlist = cloneNetlist(q1GoldenNetlist);

    // 1. 切換為 Source 極性（S/S -> 0V，所有輸入開關改接 24V+，維持 DC 藍線）
    for (const edge of freeNetlist.edges) {
      if (edge.id === 'e_ss') {
        edge.from = 'pwr_0v';
      } else if (edge.to === 'pwr_0v') {
        edge.to = 'pwr_24v';
      }
    }

    // 2. PB1 改接 NC（仍應允許通關！）
    for (const node of freeNetlist.nodes) {
      if (node.componentId === 'PB1') {
        node.contactType = 'NC';
      }
    }

    // 3. 3 腳 COS 改接位置 1（cos_1 / NC）仍應允許通關並正確顯示 COS (位置1/NC)
    for (const edge of freeNetlist.edges) {
      if (edge.id === 'e_x6_a') {
        edge.to = 'cos_1';
      }
    }

    // 4. SR 進 PLC 輸入端改用 SR_NC_0 並移至 X12
    freeNetlist.edges = freeNetlist.edges.filter(
      (e) => e.id !== 'e_x2_a' && e.id !== 'e_x2_b',
    );
    freeNetlist.edges.push(
      { id: 'e_sr_nc_x12', from: 'plc_x12', to: 'sr_nc0_a', wireColor: 'DC_BLUE' },
      { id: 'e_sr_nc_pwr', from: 'sr_nc0_b', to: 'pwr_24v', wireColor: 'DC_BLUE' },
    );

    // 5. PB2 移至 X20，PL5 移至 COM4 的 Y14（以 AC 黃線補接 COM4 -> AC L）
    for (const edge of freeNetlist.edges) {
      if (edge.id === 'e_x0_a') edge.from = 'plc_x20';
      if (edge.id === 'e_y10_a') edge.from = 'plc_y14';
    }
    freeNetlist.edges.push({
      id: 'e_com4',
      from: 'pwr_ac_l_bot',
      to: 'plc_com4',
      wireColor: 'AC_YELLOW',
    });

    const res = validateWiringStage(freeNetlist, 'q1');
    expect(res.passed).toBe(true);
    expect(res.passedCount).toBe(9);
    expect(res.ioMapping.polarity).toBe('SOURCE');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X1')?.chainLabel).toBe('PB1 (NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X6')?.chainLabel).toBe('COS (位置1/NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X12')?.chainLabel).toBe('SR (NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X20')?.chainLabel).toBe('PB2 (NO)');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y14')?.chainLabel).toBe('PL5');
  });

  it('catches DC/AC short, AC/DC mix, missing PLC L/N, missing S/S, shared X, TH as NO, cross MC, SR cutoff, and series mid-segment wire color errors', () => {
    // 1. DC 短路
    const shortNl = cloneNetlist(q1GoldenNetlist);
    shortNl.edges.push({ id: 'e_short', from: 'pwr_24v', to: 'pwr_0v', wireColor: 'DC_BLUE' });
    const shortRes = validateWiringStage(shortNl, 'q1');
    expect(shortRes.passed).toBe(false);
    expect(shortRes.checks.find((c) => c.id === 'CHECK_NO_SHORT_OR_CONFLICT')?.passed).toBe(false);

    // 2. AC 短路
    const acShortNl = cloneNetlist(q1GoldenNetlist);
    acShortNl.edges.push({ id: 'e_ac_short', from: 'pwr_ac_l', to: 'pwr_ac_n', wireColor: 'AC_YELLOW' });
    const acShortRes = validateWiringStage(acShortNl, 'q1');
    expect(acShortRes.passed).toBe(false);
    expect(acShortRes.checks.find((c) => c.id === 'CHECK_NO_SHORT_OR_CONFLICT')?.passed).toBe(false);

    // 3. 交直流混接
    const mixNl = cloneNetlist(q1GoldenNetlist);
    mixNl.edges.push({ id: 'e_mix', from: 'pwr_24v', to: 'pwr_ac_l', wireColor: 'AC_YELLOW' });
    const mixRes = validateWiringStage(mixNl, 'q1');
    expect(mixRes.passed).toBe(false);
    expect(mixRes.checks.find((c) => c.id === 'CHECK_NO_SHORT_OR_CONFLICT')?.passed).toBe(false);

    // 4. PLC 缺少交流 L/N 受電
    const noAcPlc = cloneNetlist(q1GoldenNetlist);
    noAcPlc.edges = noAcPlc.edges.filter((e) => e.id !== 'e_plc_ac_l');
    const noAcRes = validateWiringStage(noAcPlc, 'q1');
    expect(noAcRes.passed).toBe(false);
    expect(noAcRes.checks.find((c) => c.id === 'CHECK_PLC_AC_POWER')?.passed).toBe(false);

    // 5. 未接 S/S
    const noSs = cloneNetlist(q1GoldenNetlist);
    noSs.edges = noSs.edges.filter((e) => e.id !== 'e_ss');
    const noSsRes = validateWiringStage(noSs, 'q1');
    expect(noSsRes.passed).toBe(false);
    expect(noSsRes.checks.find((c) => c.id === 'CHECK_SS_POWER')?.passed).toBe(false);

    // 6. PB1 與 PB2 共用同一 X0
    const sharedX = cloneNetlist(q1GoldenNetlist);
    for (const edge of sharedX.edges) {
      if (edge.id === 'e_x1_a') edge.from = 'plc_x0';
    }
    const sharedXRes = validateWiringStage(sharedX, 'q1');
    expect(sharedXRes.passed).toBe(false);
    expect(sharedXRes.checks.find((c) => c.id === 'CHECK_REQUIRED_INPUTS')?.passed).toBe(false);

    // 7. TH1 誤改為 NO
    const thNo = cloneNetlist(q1GoldenNetlist);
    for (const n of thNo.nodes) {
      if (n.componentId === 'TH1') n.contactType = 'NO';
    }
    const thNoRes = validateWiringStage(thNo, 'q1');
    expect(thNoRes.passed).toBe(false);
    expect(thNoRes.checks.find((c) => c.id === 'CHECK_INPUT_SAFETY_COMPLIANCE')?.passed).toBe(false);

    // 8. PL1 誤串接 MC2(NO) 而非 MC1(NO)
    const crossMc = cloneNetlist(q1GoldenNetlist);
    crossMc.edges = crossMc.edges.filter(
      (e) => e.id !== 'e_y4_mc1_a' && e.id !== 'e_mc1_pl1_a',
    );
    crossMc.edges.push(
      { id: 'e_cross_1', from: 'plc_y4', to: 'mc2_no0_a', wireColor: 'AC_YELLOW' },
      { id: 'e_cross_2', from: 'mc2_no0_b', to: 'pl1_a', wireColor: 'AC_YELLOW' },
    );
    const crossRes = validateWiringStage(crossMc, 'q1');
    expect(crossRes.passed).toBe(false);
    expect(crossRes.checks.find((c) => c.id === 'CHECK_PL_MC_INTERLOCK')?.passed).toBe(false);

    // 9. BZ 誤接至被 SR 切斷的 COM1（Y3）
    const bzOnCom1 = cloneNetlist(q1GoldenNetlist);
    for (const edge of bzOnCom1.edges) {
      if (edge.id === 'e_y11_a') edge.from = 'plc_y3';
    }
    const bzRes = validateWiringStage(bzOnCom1, 'q1');
    expect(bzRes.passed).toBe(false);
    expect(bzRes.checks.find((c) => c.id === 'CHECK_SR_MOTOR_CUTOFF')?.passed).toBe(false);

    // 10. COM1 繞過安全電驛直接接 AC L
    const noSrCut = cloneNetlist(q1GoldenNetlist);
    noSrCut.edges = noSrCut.edges.filter(
      (e) => e.id !== 'e_com1_sr_a' && e.id !== 'e_com1_sr_b',
    );
    noSrCut.edges.push({
      id: 'e_com1_direct',
      from: 'pwr_ac_l_bot',
      to: 'plc_com1',
      wireColor: 'AC_YELLOW',
    });
    const noSrRes = validateWiringStage(noSrCut, 'q1');
    expect(noSrRes.passed).toBe(false);
    expect(noSrRes.checks.find((c) => c.id === 'CHECK_SR_MOTOR_CUTOFF')?.passed).toBe(false);

    // 11. 邊界防呆 #1：把串聯中段 Y4 -> MC1-a（靜態 OFF 浮空段）誤改成 DC 藍線，第 9 項必須精準抓出
    const badMidColor = cloneNetlist(q1GoldenNetlist);
    badMidColor.edges = badMidColor.edges.map((e) =>
      e.id === 'e_y4_mc1_a' ? { ...e, wireColor: 'DC_BLUE' } : e,
    );
    const badMidRes = validateWiringStage(badMidColor, 'q1');
    expect(badMidRes.passed).toBe(false);
    expect(badMidRes.passedCount).toBe(8);
    const colorCheck = badMidRes.checks.find((c) => c.id === 'CHECK_WIRE_COLORS');
    expect(colorCheck?.passed).toBe(false);
    expect(colorCheck?.detail).toContain('Y4');
    expect(colorCheck?.detail).toContain('MC1');

    // 12. 把 DC 輸入線（e_x0_a）誤改成 AC 黃線，第 9 項必須精準抓出
    const badDcColor = cloneNetlist(q1GoldenNetlist);
    badDcColor.edges = badDcColor.edges.map((e) =>
      e.id === 'e_x0_a' ? { ...e, wireColor: 'AC_YELLOW' } : e,
    );
    const badDcRes = validateWiringStage(badDcColor, 'q1');
    expect(badDcRes.passed).toBe(false);
    expect(badDcRes.checks.find((c) => c.id === 'CHECK_WIRE_COLORS')?.passed).toBe(false);
  });
});
