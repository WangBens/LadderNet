import { describe, expect, it } from 'vitest';
import type { Netlist } from '@laddernet/core-wiring';
import { q1GoldenNetlist } from '@laddernet/questions';
import { getQuestionWiringPowerSpec, validateWiringStage } from '../src/index.js';

function cloneNetlist(netlist: Netlist): Netlist {
  return JSON.parse(JSON.stringify(netlist)) as Netlist;
}

describe('Phase 3.1: validateWiringStage() — FX3G/3U MR (C0–C5) + Dual-DC Isolation + XPS-AF 10-Check Audit Engine', () => {
  it('passes all 10 checks on textbook FX3G/3U golden netlist (Source PLC internal +24V/0V, external PSU -> XPS-AF A1/A2, 2-pin COS, SR 23-24 on T1 return)', () => {
    const spec = getQuestionWiringPowerSpec('q1');
    expect(spec.requiresExternalPsu).toBe(true);
    expect(spec.allowPlcInternalDc24v).toBe(true);
    expect(spec.requiresSrDcPower).toBe(true);

    const res = validateWiringStage(q1GoldenNetlist, 'q1');
    expect(res.passed).toBe(true);
    expect(res.passedCount).toBe(10);
    expect(res.totalCount).toBe(10);
    expect(res.ioMapping.polarity).toBe('SOURCE');
    expect(res.ioMapping.plcAcPowered).toBe(true);
    expect(res.ioMapping.psuAcPowered).toBe(true);
    expect(res.ioMapping.srDcPowered).toBe(true);
    expect(res.ioMapping.srPoweredByPsu).toBe(true);
    expect(res.ioMapping.usesPlcInternalDc24v).toBe(true);
    expect(res.ioMapping.usesExternalPsuDc24v).toBe(true);
    expect(res.ioMapping.inputs.find((i) => i.address === 'X1')?.chainLabel).toBe('PB1 (NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X6')?.chainLabel).toBe('SR (NO)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X16')?.chainLabel).toBe('COS (位置1/NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X17')?.chainLabel).toBe('COS (位置2/NO)');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y1')?.chainLabel).toBe('MC1 → SR(NO)');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y11')?.chainLabel).toBe('MC1(NO) → PL1');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y11')?.powerDomain).toBe('AC');
  });

  it('allows free wiring: single-pin COS, Sink mode on external PSU, SR 23-24 on R1 COM side, and direct XPS-AF 13/14 & 23/24 terminals', () => {
    const freeNetlist = cloneNetlist(q1GoldenNetlist);

    // 1. 切換為外掛 PSU Sink 漏型（S/S -> PSU 24V+，輸入開關改接 PSU 0V，完全不碰 PLC 內部 24V/0V）
    for (const edge of freeNetlist.edges) {
      if (edge.id === 'e_ss_0v') {
        edge.from = 'psu_dc_pos';
      } else if (edge.id === 'e_dc_bus_1') {
        edge.from = 'psu_dc_gnd';
      }
    }

    // 2. COS 僅接單腳（拔掉 X16 只留 X17）且 PB1 改接 NO -> 皆應允許通關
    freeNetlist.edges = freeNetlist.edges.filter((e) => e.id !== 'e_x16_cos1');
    for (const node of freeNetlist.nodes) {
      if (node.componentId === 'PB1') {
        node.contactType = 'NO';
      }
    }

    // 3. 邊界防呆 #4：直接改從 XPS-AF 本體下方 13/14 與 23/24 端子拉線，且將 23/24 改置於 R1 (COM 供電側) 切斷 C1/C2！
    freeNetlist.edges = freeNetlist.edges.filter(
      (e) =>
        e.id !== 'e_dc_bus_3' &&
        e.id !== 'e_dc_bus_4' &&
        e.id !== 'e_x6_sr' &&
        e.id !== 'e_r1_c1' &&
        e.id !== 'e_r1_c2' &&
        e.id !== 'e_r1_c4' &&
        e.id !== 'e_mc_bus_sr23' &&
        e.id !== 'e_t1_sr24' &&
        e.id !== 'e_t1_pl1',
    );
    freeNetlist.edges.push(
      // DC 輸入母線改繞過直式 sr_no0 直接接 XPS-AF 13/14 並進 X20
      { id: 'e_bus_skip_sr0', from: 'pb2_sw_a', to: 'th1_sw_a', wireColor: 'DC_BLUE' },
      { id: 'e_xps13_pwr', from: 'pb2_sw_a', to: 'xps_13', wireColor: 'DC_BLUE' },
      { id: 'e_xps14_x20', from: 'xps_14', to: 'plc_x20', wireColor: 'DC_BLUE' },
      // R1 側經 XPS-AF 23/24 供電給 C1/C2（馬達群組），C4/C5 改直接從 C0 逐點串接不受切斷
      { id: 'e_r1_c4_direct', from: 'plc_c0', to: 'plc_c4', wireColor: 'AC_YELLOW' },
      { id: 'e_r1_xps23', from: 'plc_c0', to: 'xps_23', wireColor: 'AC_YELLOW' },
      { id: 'e_xps24_c1', from: 'xps_24', to: 'plc_c1', wireColor: 'AC_YELLOW' },
      { id: 'e_c1_c2', from: 'plc_c1', to: 'plc_c2', wireColor: 'AC_YELLOW' },
      // MC1~MC3 底部直接回 T1（不經 sr_no1）
      { id: 'e_t1_mc_direct', from: 'bz_b', to: 'mc2_b', wireColor: 'AC_YELLOW' },
      { id: 'e_t1_pl1_direct', from: 'mc2_b', to: 'pl1_b', wireColor: 'AC_YELLOW' },
    );

    const res = validateWiringStage(freeNetlist, 'q1');
    expect(res.passed).toBe(true);
    expect(res.passedCount).toBe(10);
    expect(res.ioMapping.polarity).toBe('SINK');
    expect(res.ioMapping.usesPlcInternalDc24v).toBe(false);
    expect(res.ioMapping.inputs.find((i) => i.address === 'X1')?.chainLabel).toBe('PB1 (NO)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X20')?.chainLabel).toBe('SR (NO)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X17')?.chainLabel).toBe('COS (位置2/NO)');
  });

  it('catches DC/AC short, AC/DC mix, DC_SOURCE_CONFLICT, missing PSU AC, SR on PLC internal 24V, SR reversed polarity, COM domain mismatch, and wire color errors', () => {
    // 1. PSU DC 短路
    const shortNl = cloneNetlist(q1GoldenNetlist);
    shortNl.edges.push({ id: 'e_short', from: 'psu_dc_pos', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' });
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
    mixNl.edges.push({ id: 'e_mix', from: 'psu_dc_pos', to: 'pwr_ac_l', wireColor: 'AC_YELLOW' });
    const mixRes = validateWiringStage(mixNl, 'q1');
    expect(mixRes.passed).toBe(false);
    expect(mixRes.checks.find((c) => c.id === 'CHECK_NO_SHORT_OR_CONFLICT')?.passed).toBe(false);

    // 4. PLC 內部 24V 與外掛 PSU 24V 並聯（DC_SOURCE_CONFLICT）
    const dcConflictNl = cloneNetlist(q1GoldenNetlist);
    dcConflictNl.edges.push({ id: 'e_dc_par', from: 'pwr_24v', to: 'psu_dc_pos', wireColor: 'DC_BLUE' });
    const dcConflictRes = validateWiringStage(dcConflictNl, 'q1');
    expect(dcConflictRes.passed).toBe(false);
    expect(dcConflictRes.checks.find((c) => c.id === 'CHECK_NO_SHORT_OR_CONFLICT')?.passed).toBe(false);

    // 5. 外掛 PSU 缺少 AC 電源（拔掉 e_ac_l_psu，改讓 PLC L 直接連 AC L）
    const noPsuAc = cloneNetlist(q1GoldenNetlist);
    noPsuAc.edges = noPsuAc.edges.filter((e) => e.id !== 'e_ac_l_psu' && e.id !== 'e_ac_l_plc');
    noPsuAc.edges.push({ id: 'e_plc_only_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' });
    const noPsuRes = validateWiringStage(noPsuAc, 'q1');
    expect(noPsuRes.passed).toBe(false);
    expect(noPsuRes.checks.find((c) => c.id === 'CHECK_PLC_AND_PSU_POWER')?.passed).toBe(false);
    expect(noPsuRes.checks.find((c) => c.id === 'CHECK_SR_DC_POWER')?.passed).toBe(false);

    // 6. XPS-AF (A1/A2) 改接 PLC 內部 24V 而非外掛 PSU：第 3 項須攔截
    const srOnIntNl = cloneNetlist(q1GoldenNetlist);
    srOnIntNl.edges = srOnIntNl.edges.map((e) => {
      if (e.id === 'e_psu_sr_a1') return { ...e, from: 'pwr_24v' };
      if (e.id === 'e_psu_sr_a2') return { ...e, from: 'pwr_0v' };
      return e;
    });
    const srOnIntRes = validateWiringStage(srOnIntNl, 'q1');
    expect(srOnIntRes.passed).toBe(false);
    expect(srOnIntRes.checks.find((c) => c.id === 'CHECK_SR_DC_POWER')?.passed).toBe(false);

    // 7. 安全電驛 SR DC 24V 正負極反接
    const srRevNl = cloneNetlist(q1GoldenNetlist);
    srRevNl.edges = srRevNl.edges.map((e) => {
      if (e.id === 'e_psu_sr_a1') return { ...e, to: 'sr_dc_gnd' };
      if (e.id === 'e_psu_sr_a2') return { ...e, to: 'sr_dc_pos' };
      return e;
    });
    const srRevRes = validateWiringStage(srRevNl, 'q1');
    expect(srRevRes.passed).toBe(false);
    const srCheck = srRevRes.checks.find((c) => c.id === 'CHECK_SR_DC_POWER');
    expect(srCheck?.passed).toBe(false);
    expect(srCheck?.detail).toContain('極性反接');

    // 8. 未接 S/S
    const noSs = cloneNetlist(q1GoldenNetlist);
    noSs.edges = noSs.edges.filter((e) => e.id !== 'e_ss_0v');
    const noSsRes = validateWiringStage(noSs, 'q1');
    expect(noSsRes.passed).toBe(false);
    expect(noSsRes.checks.find((c) => c.id === 'CHECK_SS_POWER')?.passed).toBe(false);

    // 9. PB1 與 PB2 共用同一 X1
    const sharedX = cloneNetlist(q1GoldenNetlist);
    for (const edge of sharedX.edges) {
      if (edge.id === 'e_x2_pb2') edge.to = 'plc_x1';
    }
    const sharedXRes = validateWiringStage(sharedX, 'q1');
    expect(sharedXRes.passed).toBe(false);
    expect(sharedXRes.checks.find((c) => c.id === 'CHECK_REQUIRED_INPUTS')?.passed).toBe(false);

    // 10. TH1 誤改為 NO
    const thNo = cloneNetlist(q1GoldenNetlist);
    for (const n of thNo.nodes) {
      if (n.componentId === 'TH1') n.contactType = 'NO';
    }
    const thNoRes = validateWiringStage(thNo, 'q1');
    expect(thNoRes.passed).toBe(false);
    expect(thNoRes.checks.find((c) => c.id === 'CHECK_INPUT_SAFETY_COMPLIANCE')?.passed).toBe(false);

    // 11. Y / COM 交直流電源域不符：將 C5 改接 PSU DC 24V 驅動額定 AC 220V 之 PL4/PL5
    const dcC5Nl = cloneNetlist(q1GoldenNetlist);
    dcC5Nl.edges = dcC5Nl.edges.filter(
      (e) => e.id !== 'e_r1_c5' && e.id !== 'e_t1_pl4' && e.id !== 'e_t1_pl5',
    );
    dcC5Nl.edges.push(
      { id: 'e_c5_dc', from: 'psu_dc_pos', to: 'plc_c5', wireColor: 'DC_BLUE' },
      { id: 'e_pl4_dc', from: 'pl4_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
      { id: 'e_pl5_dc', from: 'pl5_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
    );
    const dcC5Res = validateWiringStage(dcC5Nl, 'q1');
    expect(dcC5Res.passed).toBe(false);
    const loadCheck = dcC5Res.checks.find((c) => c.id === 'CHECK_REQUIRED_LOADS');
    expect(loadCheck?.passed).toBe(false);
    expect(loadCheck?.detail).toContain('AC 220V');

    // 12. 同 COM 群組（C5）混接 AC 與 DC 額定負載（透過可擴充規格驗證）
    const mixedComSpecRes = validateWiringStage(q1GoldenNetlist, 'q1', {
      loadPowerDomains: { PL5: 'DC' },
    });
    expect(mixedComSpecRes.passed).toBe(false);
    expect(mixedComSpecRes.checks.find((c) => c.id === 'CHECK_REQUIRED_LOADS')?.detail).toContain(
      'C5',
    );

    // 13. PL1 誤串接 MC2(NO) 而非 MC1(NO)
    const crossMc = cloneNetlist(q1GoldenNetlist);
    crossMc.edges = crossMc.edges.filter(
      (e) => e.id !== 'e_y11_mc1a' && e.id !== 'e_mc1a_pl1',
    );
    crossMc.edges.push(
      { id: 'e_cross_1', from: 'plc_y11', to: 'mc2_no0_a', wireColor: 'AC_YELLOW' },
      { id: 'e_cross_2', from: 'mc2_no0_b', to: 'pl1_a', wireColor: 'AC_YELLOW' },
    );
    const crossRes = validateWiringStage(crossMc, 'q1');
    expect(crossRes.passed).toBe(false);
    expect(crossRes.checks.find((c) => c.id === 'CHECK_PL_MC_INTERLOCK')?.passed).toBe(false);

    // 14. MC1~MC3 繞過安全電驛 SR 23-24 直接接 T1
    const noSrCut = cloneNetlist(q1GoldenNetlist);
    noSrCut.edges = noSrCut.edges.filter(
      (e) => e.id !== 'e_mc_bus_sr23' && e.id !== 'e_t1_sr24' && e.id !== 'e_t1_pl1',
    );
    noSrCut.edges.push(
      { id: 'e_mc_direct_t1', from: 'bz_b', to: 'mc2_b', wireColor: 'AC_YELLOW' },
      { id: 'e_pl1_direct_t1', from: 'mc2_b', to: 'pl1_b', wireColor: 'AC_YELLOW' },
    );
    const noSrRes = validateWiringStage(noSrCut, 'q1');
    expect(noSrRes.passed).toBe(false);
    expect(noSrRes.checks.find((c) => c.id === 'CHECK_SR_MOTOR_CUTOFF')?.passed).toBe(false);

    // 15. 串聯中段 Y11 -> MC1-a 誤改成 DC 藍線，第 10 項必須精準抓出
    const badMidColor = cloneNetlist(q1GoldenNetlist);
    badMidColor.edges = badMidColor.edges.map((e) =>
      e.id === 'e_y11_mc1a' ? { ...e, wireColor: 'DC_BLUE' } : e,
    );
    const badMidRes = validateWiringStage(badMidColor, 'q1');
    expect(badMidRes.passed).toBe(false);
    expect(badMidRes.passedCount).toBe(9);
    const colorCheck = badMidRes.checks.find((c) => c.id === 'CHECK_WIRE_COLORS');
    expect(colorCheck?.passed).toBe(false);
    expect(colorCheck?.detail).toContain('Y11');
    expect(colorCheck?.detail).toContain('MC1');
  });
});
