import { describe, expect, it } from 'vitest';
import type { Netlist } from '@laddernet/core-wiring';
import { q1GoldenNetlist } from '@laddernet/questions';
import { getQuestionWiringPowerSpec, validateWiringStage } from '../src/index.js';

function cloneNetlist(netlist: Netlist): Netlist {
  return JSON.parse(JSON.stringify(netlist)) as Netlist;
}

describe('Phase 2.7 / 2.9 / 2.10: validateWiringStage() — 10-Check Single-AC + External PSU + Y/COM Audit Engine', () => {
  it('passes all 10 checks on Q1 single-AC daisy-chained + external PSU golden netlist', () => {
    const spec = getQuestionWiringPowerSpec('q1');
    expect(spec.requiresExternalPsu).toBe(true);
    expect(spec.allowPlcInternalDc24v).toBe(false);
    expect(spec.requiresSrDcPower).toBe(true);

    const res = validateWiringStage(q1GoldenNetlist, 'q1');
    expect(res.passed).toBe(true);
    expect(res.passedCount).toBe(10);
    expect(res.totalCount).toBe(10);
    expect(res.ioMapping.polarity).toBe('SINK');
    expect(res.ioMapping.plcAcPowered).toBe(true);
    expect(res.ioMapping.psuAcPowered).toBe(true);
    expect(res.ioMapping.srDcPowered).toBe(true);
    expect(res.ioMapping.usesPlcInternalDc24v).toBe(false);
    expect(res.ioMapping.usesExternalPsuDc24v).toBe(true);
    expect(res.ioMapping.inputs.find((i) => i.address === 'X6')?.chainLabel).toBe('COS (位置2/NO)');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y4')?.chainLabel).toBe('MC1(NO) → PL1');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y4')?.powerDomain).toBe('AC');
  });

  it('allows free wiring: PB1 as NC, 3-pin COS on pos 1 (NC), SR feedback as SR_NC, shifted X12/Y14, and Source polarity on external PSU', () => {
    const freeNetlist = cloneNetlist(q1GoldenNetlist);

    // 1. 切換為 Source 極性（S/S -> PSU 0V，所有輸入開關改接 PSU 24V+，保留 SR 24V+/0V 正確極性）
    for (const edge of freeNetlist.edges) {
      if (edge.id === 'e_ss') {
        edge.from = 'psu_dc_gnd';
      } else if (edge.id === 'e_x0_b') {
        edge.from = 'psu_dc_pos';
      } else if (edge.id === 'e_x2_b') {
        edge.to = 'psu_dc_pos';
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
      { id: 'e_sr_nc_pwr', from: 'sr_nc0_b', to: 'psu_dc_pos', wireColor: 'DC_BLUE' },
    );

    // 5. PB2 移至 X20，PL5 移至 COM4 的 Y14（從 COM3 逐點串接 AC L 至 COM4）
    for (const edge of freeNetlist.edges) {
      if (edge.id === 'e_x0_a') edge.from = 'plc_x20';
      if (edge.id === 'e_y10_a') edge.from = 'plc_y14';
    }
    freeNetlist.edges.push({
      id: 'e_com4',
      from: 'plc_com3',
      to: 'plc_com4',
      wireColor: 'AC_YELLOW',
    });

    const res = validateWiringStage(freeNetlist, 'q1');
    expect(res.passed).toBe(true);
    expect(res.passedCount).toBe(10);
    expect(res.ioMapping.polarity).toBe('SOURCE');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X1')?.chainLabel).toBe('PB1 (NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X6')?.chainLabel).toBe('COS (位置1/NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X12')?.chainLabel).toBe('SR (NC)');
    expect(res.ioMapping.inputs.find((i) => i.address === 'X20')?.chainLabel).toBe('PB2 (NO)');
    expect(res.ioMapping.outputs.find((o) => o.address === 'Y14')?.chainLabel).toBe('PL5');
  });

  it('catches DC/AC short, AC/DC mix, DC_SOURCE_CONFLICT, missing PLC/PSU AC, Q1 internal DC24V misuse, SR reversed polarity, COM domain mismatch, and wire color errors', () => {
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

    // 5. 外掛 PSU 缺少 AC 電源（拔掉 e_psu_ac_l）
    const noPsuAc = cloneNetlist(q1GoldenNetlist);
    noPsuAc.edges = noPsuAc.edges.filter((e) => e.id !== 'e_psu_ac_l');
    const noPsuRes = validateWiringStage(noPsuAc, 'q1');
    expect(noPsuRes.passed).toBe(false);
    expect(noPsuRes.checks.find((c) => c.id === 'CHECK_PLC_AND_PSU_POWER')?.passed).toBe(false);
    expect(noPsuRes.checks.find((c) => c.id === 'CHECK_SR_DC_POWER')?.passed).toBe(false);

    // 6. Q1 違規改用 PLC 內部 DC 24V/0V 供電（未並聯，純改接 PLC 內部 24V）
    const internalDcNl = cloneNetlist(q1GoldenNetlist);
    internalDcNl.edges = internalDcNl.edges.map((e) => ({
      ...e,
      from:
        e.from === 'psu_dc_pos'
          ? 'pwr_24v'
          : e.from === 'psu_dc_gnd'
            ? 'pwr_0v'
            : e.from,
      to: e.to === 'psu_dc_pos' ? 'pwr_24v' : e.to === 'psu_dc_gnd' ? 'pwr_0v' : e.to,
    }));
    const intDcRes = validateWiringStage(internalDcNl, 'q1');
    expect(intDcRes.passed).toBe(false);
    const pwrCheck = intDcRes.checks.find((c) => c.id === 'CHECK_PLC_AND_PSU_POWER');
    expect(pwrCheck?.passed).toBe(false);
    expect(pwrCheck?.detail).toContain('PLC 內部 24V');

    // 7. 安全電驛 SR DC 24V 正負極反接
    const srRevNl = cloneNetlist(q1GoldenNetlist);
    srRevNl.edges = srRevNl.edges.map((e) => {
      if (e.id === 'e_sr_dc_pos') return { ...e, to: 'sr_dc_gnd' };
      if (e.id === 'e_sr_dc_gnd') return { ...e, to: 'sr_dc_pos' };
      if (e.id === 'e_x2_b') return { ...e, to: 'psu_dc_gnd' };
      return e;
    });
    const srRevRes = validateWiringStage(srRevNl, 'q1');
    expect(srRevRes.passed).toBe(false);
    const srCheck = srRevRes.checks.find((c) => c.id === 'CHECK_SR_DC_POWER');
    expect(srCheck?.passed).toBe(false);
    expect(srCheck?.detail).toContain('極性反接');

    // 8. 未接 S/S
    const noSs = cloneNetlist(q1GoldenNetlist);
    noSs.edges = noSs.edges.filter((e) => e.id !== 'e_ss');
    const noSsRes = validateWiringStage(noSs, 'q1');
    expect(noSsRes.passed).toBe(false);
    expect(noSsRes.checks.find((c) => c.id === 'CHECK_SS_POWER')?.passed).toBe(false);

    // 9. PB1 與 PB2 共用同一 X0
    const sharedX = cloneNetlist(q1GoldenNetlist);
    for (const edge of sharedX.edges) {
      if (edge.id === 'e_x1_a') edge.from = 'plc_x0';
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

    // 11. Y / COM 交直流電源域不符：將 COM3 改接 PSU DC 24V 驅動額定 AC 220V 之 PL5/BZ
    const dcCom3Nl = cloneNetlist(q1GoldenNetlist);
    dcCom3Nl.edges = dcCom3Nl.edges.filter(
      (e) => e.id !== 'e_com3' && e.id !== 'e_y10_b' && e.id !== 'e_y11_b',
    );
    dcCom3Nl.edges.push(
      { id: 'e_com3_dc', from: 'psu_dc_pos', to: 'plc_com3', wireColor: 'DC_BLUE' },
      { id: 'e_pl5_dc', from: 'pl5_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
      { id: 'e_bz_dc', from: 'bz_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
    );
    const dcCom3Res = validateWiringStage(dcCom3Nl, 'q1');
    expect(dcCom3Res.passed).toBe(false);
    const loadCheck = dcCom3Res.checks.find((c) => c.id === 'CHECK_REQUIRED_LOADS');
    expect(loadCheck?.passed).toBe(false);
    expect(loadCheck?.detail).toContain('AC 220V');

    // 12. 同 COM 群組混接 AC 與 DC 額定負載（透過可擴充規格驗證）
    const mixedComSpecRes = validateWiringStage(q1GoldenNetlist, 'q1', {
      loadPowerDomains: { BZ: 'DC' },
    });
    expect(mixedComSpecRes.passed).toBe(false);
    expect(mixedComSpecRes.checks.find((c) => c.id === 'CHECK_REQUIRED_LOADS')?.detail).toContain(
      'COM3',
    );

    // 13. PL1 誤串接 MC2(NO) 而非 MC1(NO)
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

    // 14. COM1 繞過安全電驛直接接 AC L
    const noSrCut = cloneNetlist(q1GoldenNetlist);
    noSrCut.edges = noSrCut.edges.filter(
      (e) => e.id !== 'e_com1_sr_a' && e.id !== 'e_com1_sr_b',
    );
    noSrCut.edges.push({
      id: 'e_com1_direct',
      from: 'pwr_ac_l',
      to: 'plc_com1',
      wireColor: 'AC_YELLOW',
    });
    const noSrRes = validateWiringStage(noSrCut, 'q1');
    expect(noSrRes.passed).toBe(false);
    expect(noSrRes.checks.find((c) => c.id === 'CHECK_SR_MOTOR_CUTOFF')?.passed).toBe(false);

    // 15. 串聯中段 Y4 -> MC1-a 誤改成 DC 藍線，第 10 項必須精準抓出
    const badMidColor = cloneNetlist(q1GoldenNetlist);
    badMidColor.edges = badMidColor.edges.map((e) =>
      e.id === 'e_y4_mc1_a' ? { ...e, wireColor: 'DC_BLUE' } : e,
    );
    const badMidRes = validateWiringStage(badMidColor, 'q1');
    expect(badMidRes.passed).toBe(false);
    expect(badMidRes.passedCount).toBe(9);
    const colorCheck = badMidRes.checks.find((c) => c.id === 'CHECK_WIRE_COLORS');
    expect(colorCheck?.passed).toBe(false);
    expect(colorCheck?.detail).toContain('Y4');
    expect(colorCheck?.detail).toContain('MC1');
  });
});
