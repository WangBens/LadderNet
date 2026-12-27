import { describe, expect, it } from 'vitest';
import { extractIoMapping, type Netlist } from '../src/index.js';

function createBasePlcNetlist(): Netlist {
  return {
    nodes: [
      { id: 'pwr_24v', type: 'POWER_POS' },
      { id: 'pwr_0v', type: 'POWER_GND' },
      { id: 'plc_ss', type: 'PLC_SS' },
      { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
      { id: 'plc_x3', type: 'PLC_IN', address: 'X3' },
      { id: 'plc_x10', type: 'PLC_IN', address: 'X10' },
      { id: 'plc_com1', type: 'PLC_COM', comGroup: 'COM1' },
      { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM1' },
      { id: 'plc_com2', type: 'PLC_COM', comGroup: 'COM2' },
      { id: 'plc_y4', type: 'PLC_OUT', address: 'Y4', comGroup: 'COM2' },
      { id: 'plc_y5', type: 'PLC_OUT', address: 'Y5', comGroup: 'COM2' },

      { id: 'pb2_a', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', contactIndex: 0, pin: 'A' },
      { id: 'pb2_b', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NO', contactIndex: 0, pin: 'B' },
      { id: 'th1_a', type: 'CONTACT_PIN', componentId: 'TH1', contactType: 'NC', contactIndex: 0, pin: 'A' },
      { id: 'th1_b', type: 'CONTACT_PIN', componentId: 'TH1', contactType: 'NC', contactIndex: 0, pin: 'B' },
      { id: 'sr_no1_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'A' },
      { id: 'sr_no1_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'B' },
      { id: 'mc1_no_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'A' },
      { id: 'mc1_no_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'B' },

      { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
      { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      { id: 'pl1_a', type: 'LOAD_PIN', componentId: 'PL1', pin: 'A' },
      { id: 'pl1_b', type: 'LOAD_PIN', componentId: 'PL1', pin: 'B' },
      { id: 'pl2_a', type: 'LOAD_PIN', componentId: 'PL2', pin: 'A' },
      { id: 'pl2_b', type: 'LOAD_PIN', componentId: 'PL2', pin: 'B' },
    ],
    edges: [],
  };
}

describe('Phase 2.7: extractIoMapping() topology analyzer', () => {
  it('extracts Sink polarity, X contact chains, COM SR cutoff, and Y->MC1(NO)->PL1 chains while immune to daisy-chained 0V', () => {
    const netlist = createBasePlcNetlist();
    netlist.edges = [
      { id: 'e_ss', from: 'pwr_24v', to: 'plc_ss' },
      { id: 'e_x0_a', from: 'plc_x0', to: 'pb2_a' },
      { id: 'e_x0_b', from: 'pb2_b', to: 'pwr_0v' },
      { id: 'e_x3_a', from: 'plc_x3', to: 'th1_a' },
      { id: 'e_x3_b', from: 'th1_b', to: 'pwr_0v' },

      { id: 'e_com1_a', from: 'pwr_24v', to: 'sr_no1_a' },
      { id: 'e_com1_b', from: 'sr_no1_b', to: 'plc_com1' },
      { id: 'e_y0_a', from: 'plc_y0', to: 'mc1_a' },
      // 共地串接：mc1_b -> pl1_b -> pl2_b -> pwr_0v（不應誤把 PL1/PL2 歸給 Y0）
      { id: 'e_gnd_1', from: 'mc1_b', to: 'pl1_b' },
      { id: 'e_gnd_2', from: 'pl1_b', to: 'pl2_b' },
      { id: 'e_gnd_3', from: 'pl2_b', to: 'pwr_0v' },

      { id: 'e_com2', from: 'pwr_24v', to: 'plc_com2' },
      { id: 'e_y4_a', from: 'plc_y4', to: 'mc1_no_a' },
      { id: 'e_y4_b', from: 'mc1_no_b', to: 'pl1_a' },
      { id: 'e_y5_a', from: 'plc_y5', to: 'pl2_a' },
    ];

    const report = extractIoMapping(netlist);
    expect(report.polarity).toBe('SINK');

    const x0 = report.inputs.find((i) => i.address === 'X0');
    const x3 = report.inputs.find((i) => i.address === 'X3');
    const x10 = report.inputs.find((i) => i.address === 'X10');
    expect(x0?.wired).toBe(true);
    expect(x0?.chainLabel).toBe('PB2 (NO)');
    expect(x3?.wired).toBe(true);
    expect(x3?.chainLabel).toBe('TH1 (NC)');
    expect(x10?.wired).toBe(false);

    const com1 = report.comGroups.find((c) => c.comGroup === 'COM1');
    expect(com1?.powerSource).toBe('POWER_POS');
    expect(com1?.seriesContacts).toHaveLength(1);
    expect(com1?.seriesContacts[0]?.componentId).toBe('SR');
    expect(com1?.label).toContain('SR(NO)');

    const y0 = report.outputs.find((o) => o.address === 'Y0');
    const y4 = report.outputs.find((o) => o.address === 'Y4');
    const y5 = report.outputs.find((o) => o.address === 'Y5');
    expect(y0?.loadIds).toEqual(['MC1']);
    expect(y0?.chainLabel).toBe('MC1');
    expect(y0?.comContacts[0]?.componentId).toBe('SR');
    expect(y4?.loadIds).toEqual(['PL1']);
    expect(y4?.chainLabel).toBe('MC1(NO) → PL1');
    expect(y5?.loadIds).toEqual(['PL2']);
    expect(y5?.chainLabel).toBe('PL2');
  });

  it('detects Source polarity (S/S -> 0V, switches -> 24V+) and unwired S/S cleanly', () => {
    const sourceNetlist = createBasePlcNetlist();
    sourceNetlist.edges = [
      { id: 'e_ss', from: 'pwr_0v', to: 'plc_ss' },
      { id: 'e_x10_a', from: 'plc_x10', to: 'pb2_a' },
      { id: 'e_x10_b', from: 'pb2_b', to: 'pwr_24v' },
    ];
    const sourceReport = extractIoMapping(sourceNetlist);
    expect(sourceReport.polarity).toBe('SOURCE');
    expect(sourceReport.inputs.find((i) => i.address === 'X10')?.chainLabel).toBe('PB2 (NO)');

    const emptyReport = extractIoMapping(createBasePlcNetlist());
    expect(emptyReport.polarity).toBe('UNWIRED');
    expect(emptyReport.inputs.every((i) => !i.wired)).toBe(true);
    expect(emptyReport.outputs.every((o) => !o.wired)).toBe(true);
  });

  it('extracts 3-pin COS (位置1/NC & 位置2/NO), AC output powerDomain, wireColors, and plcAcPowered', () => {
    const nl: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'pwr_ac_l', type: 'POWER_AC_L' },
        { id: 'pwr_ac_n', type: 'POWER_AC_N' },
        { id: 'plc_ac_l', type: 'PLC_AC_L' },
        { id: 'plc_ac_n', type: 'PLC_AC_N' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'plc_x1', type: 'PLC_IN', address: 'X1' },
        { id: 'plc_com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM1' },
        { id: 'cos_com', type: 'CONTACT_PIN', componentId: 'COS', contactIndex: 0, pin: 'COM' },
        { id: 'cos_1', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NC', contactIndex: 0, pin: 'B' },
        { id: 'cos_2', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NO', contactIndex: 0, pin: 'B' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
        { id: 'e_n', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
        { id: 'e_ss', from: 'pwr_24v', to: 'plc_ss', wireColor: 'DC_BLUE' },
        { id: 'e_c', from: 'cos_com', to: 'pwr_0v', wireColor: 'DC_BLUE' },
        { id: 'e_x0', from: 'plc_x0', to: 'cos_1', wireColor: 'DC_BLUE' },
        { id: 'e_x1', from: 'plc_x1', to: 'cos_2', wireColor: 'DC_BLUE' },
        { id: 'e_com1', from: 'pwr_ac_l', to: 'plc_com1', wireColor: 'AC_YELLOW' },
        { id: 'e_y0', from: 'plc_y0', to: 'mc1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc1', from: 'mc1_b', to: 'pwr_ac_n', wireColor: 'AC_YELLOW' },
      ],
    };

    const report = extractIoMapping(nl);
    expect(report.plcAcPowered).toBe(true);
    expect(report.inputs.find((i) => i.address === 'X0')?.chainLabel).toBe('COS (位置1/NC)');
    expect(report.inputs.find((i) => i.address === 'X1')?.chainLabel).toBe('COS (位置2/NO)');

    const com1 = report.comGroups.find((g) => g.comGroup === 'COM1');
    expect(com1?.powerDomain).toBe('AC');
    expect(com1?.powerSource).toBe('POWER_AC_L');

    const y0 = report.outputs.find((o) => o.address === 'Y0');
    expect(y0?.powerDomain).toBe('AC');
    expect(y0?.wireColors).toEqual(['AC_YELLOW']);
    expect(y0?.chainLabel).toBe('MC1');
  });

  it('Phase 2.10: tracks external PSU AC power, SR DC polarity, internal DC usage, and PSU_DC COM groups', () => {
    const nl: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'pwr_ac_l', type: 'POWER_AC_L' },
        { id: 'pwr_ac_n', type: 'POWER_AC_N' },
        { id: 'psu_ac_l', type: 'PSU_AC_L' },
        { id: 'psu_ac_n', type: 'PSU_AC_N' },
        { id: 'psu_dc_pos', type: 'PSU_DC_POS' },
        { id: 'psu_dc_gnd', type: 'PSU_DC_GND' },
        { id: 'sr_dc_pos', type: 'SR_DC_POS' },
        { id: 'sr_dc_gnd', type: 'SR_DC_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'plc_com4', type: 'PLC_COM', comGroup: 'COM4' },
        { id: 'plc_y14', type: 'PLC_OUT', address: 'Y14', comGroup: 'COM4' },
        { id: 'pb1_a', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NO', contactIndex: 0, pin: 'A' },
        { id: 'pb1_b', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NO', contactIndex: 0, pin: 'B' },
        { id: 'sv1_a', type: 'LOAD_PIN', componentId: 'SV1', pin: 'A' },
        { id: 'sv1_b', type: 'LOAD_PIN', componentId: 'SV1', pin: 'B' },
      ],
      edges: [
        { id: 'e_psu_l', from: 'pwr_ac_l', to: 'psu_ac_l', wireColor: 'AC_YELLOW' },
        { id: 'e_psu_n', from: 'pwr_ac_n', to: 'psu_ac_n', wireColor: 'AC_YELLOW' },
        { id: 'e_sr_p', from: 'psu_dc_pos', to: 'sr_dc_pos', wireColor: 'DC_BLUE' },
        { id: 'e_sr_g', from: 'psu_dc_gnd', to: 'sr_dc_gnd', wireColor: 'DC_BLUE' },
        { id: 'e_ss', from: 'psu_dc_pos', to: 'plc_ss', wireColor: 'DC_BLUE' },
        { id: 'e_x0a', from: 'plc_x0', to: 'pb1_a', wireColor: 'DC_BLUE' },
        { id: 'e_x0b', from: 'pb1_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
        { id: 'e_com4', from: 'psu_dc_pos', to: 'plc_com4', wireColor: 'DC_BLUE' },
        { id: 'e_y14', from: 'plc_y14', to: 'sv1_a', wireColor: 'DC_BLUE' },
        { id: 'e_sv1', from: 'sv1_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
      ],
    };

    const report = extractIoMapping(nl);
    expect(report.psuAcPowered).toBe(true);
    expect(report.srDcPowered).toBe(true);
    expect(report.srPolarityReversed).toBe(false);
    expect(report.usesPlcInternalDc24v).toBe(false);
    expect(report.usesExternalPsuDc24v).toBe(true);
    expect(report.polarity).toBe('SINK');
    expect(report.inputs.find((i) => i.address === 'X0')?.chainLabel).toBe('PB1 (NO)');
    expect(report.comGroups.find((g) => g.comGroup === 'COM4')?.powerSource).toBe('PSU_DC_POS');
    expect(report.outputs.find((o) => o.address === 'Y14')?.powerDomain).toBe('DC');
    expect(report.outputs.find((o) => o.address === 'Y14')?.chainLabel).toBe('SV1');
  });
});
