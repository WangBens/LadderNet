import { describe, expect, it } from 'vitest';
import { extractIoMapping } from '../src/io-mapping.js';
import { analyzeWireColors, solveWiring } from '../src/solver.js';
import type { Netlist } from '../src/types.js';

describe('core-wiring solveWiring', () => {
  it('rejects invalid octal addresses in netlist or plcOutputs', () => {
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x8', type: 'PLC_IN', address: 'X8' },
        { id: 'plc_y9', type: 'PLC_OUT', address: 'Y9' },
      ],
      edges: [],
    };

    const res = solveWiring(netlist, {}, {});
    expect(res.ok).toBe(false);
    expect(res.shortCircuit).toBe(false);
    expect(res.diagnostics.map((d) => d.code)).toEqual([
      'INVALID_ADDRESS',
      'INVALID_ADDRESS',
    ]);

    const resBadOut = solveWiring(
      {
        nodes: [{ id: 'pwr_24v', type: 'POWER_POS' }],
        edges: [],
      },
      {},
      { Y18: true },
    );
    expect(resBadOut.ok).toBe(false);
    expect(resBadOut.diagnostics[0]?.code).toBe('INVALID_ADDRESS');
  });

  it('detects direct short circuit between 24V+ and 0V', () => {
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
      ],
      edges: [{ id: 'e_short', from: 'pwr_24v', to: 'pwr_0v' }],
    };

    const res = solveWiring(netlist, {}, {});
    expect(res.ok).toBe(false);
    expect(res.shortCircuit).toBe(true);
    expect(res.diagnostics[0]?.code).toBe('SHORT_CIRCUIT');
    expect(res.plcInputs).toEqual({});
    expect(res.plantLoads).toEqual({});
  });

  it('detects dynamic short circuit when a switch closes across 24V+ and 0V or Y closes without a load', () => {
    const switchShortNetlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'pb1_a', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NO', pin: 'A' },
        { id: 'pb1_b', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NO', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'pwr_24v', to: 'pb1_a' },
        { id: 'e2', from: 'pb1_b', to: 'pwr_0v' },
      ],
    };

    // 開關未按下時無短路
    expect(solveWiring(switchShortNetlist, { PB1: false }, {}).shortCircuit).toBe(false);
    // 按下即短路
    const resShort = solveWiring(switchShortNetlist, { PB1: true }, {});
    expect(resShort.ok).toBe(false);
    expect(resShort.shortCircuit).toBe(true);

    // PLC 輸出未串負載直通電源：Y0=false 正常，Y0=true 立刻短路
    const yShortNetlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'com0', type: 'PLC_COM', comGroup: 'COM0' },
        { id: 'y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM0' },
      ],
      edges: [
        { id: 'e1', from: 'pwr_24v', to: 'com0' },
        { id: 'e2', from: 'y0', to: 'pwr_0v' },
      ],
    };
    expect(solveWiring(yShortNetlist, {}, { Y0: false }).shortCircuit).toBe(false);
    expect(solveWiring(yShortNetlist, {}, { Y0: true }).shortCircuit).toBe(true);
  });

  it('does not create zero-impedance internal edges inside PLC_SS, PLC_IN, or LOAD_PIN', () => {
    // S/S 接 24V+、X0 接 0V、負載 MC1 兩腳分別接 24V+ 與 0V：必須正常導通且絕不能誤報短路
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'pwr_24v', to: 'plc_ss' },
        { id: 'e2', from: 'plc_x0', to: 'pwr_0v' },
        { id: 'e3', from: 'pwr_24v', to: 'mc1_a' },
        { id: 'e4', from: 'mc1_b', to: 'pwr_0v' },
      ],
    };

    const res = solveWiring(netlist, {}, {});
    expect(res.ok).toBe(true);
    expect(res.shortCircuit).toBe(false);
    expect(res.plcInputs.X0).toBe(true);
    expect(res.plantLoads.MC1).toBe(true);
  });

  it('supports Sink (NPN) and Source (PNP) polarity switching and reports MISSING_SS_POWER / POLARITY_MISMATCH', () => {
    const makeNetlist = (ssTarget: 'pwr_24v' | 'pwr_0v' | null, pbReturn: 'pwr_24v' | 'pwr_0v'): Netlist => ({
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'pb1_a', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NO', pin: 'A' },
        { id: 'pb1_b', type: 'CONTACT_PIN', componentId: 'PB1', contactType: 'NO', pin: 'B' },
      ],
      edges: [
        ...(ssTarget ? [{ id: 'e_ss', from: ssTarget, to: 'plc_ss' }] : []),
        { id: 'e_x', from: 'plc_x0', to: 'pb1_a' },
        { id: 'e_ret', from: 'pb1_b', to: pbReturn },
      ],
    });

    // Sink: S/S -> 24V+, PB1 -> 0V
    const sinkNet = makeNetlist('pwr_24v', 'pwr_0v');
    expect(solveWiring(sinkNet, { PB1: false }, {}).plcInputs.X0).toBe(false);
    const sinkOn = solveWiring(sinkNet, { PB1: true }, {});
    expect(sinkOn.ok).toBe(true);
    expect(sinkOn.plcInputs.X0).toBe(true);

    // Source: S/S -> 0V, PB1 -> 24V+
    const sourceNet = makeNetlist('pwr_0v', 'pwr_24v');
    expect(solveWiring(sourceNet, { PB1: false }, {}).plcInputs.X0).toBe(false);
    const sourceOn = solveWiring(sourceNet, { PB1: true }, {});
    expect(sourceOn.ok).toBe(true);
    expect(sourceOn.plcInputs.X0).toBe(true);

    // Missing S/S
    const missingSs = makeNetlist(null, 'pwr_0v');
    const missingRes = solveWiring(missingSs, { PB1: true }, {});
    expect(missingRes.ok).toBe(false);
    expect(missingRes.shortCircuit).toBe(false);
    expect(missingRes.plcInputs.X0).toBe(false);
    expect(missingRes.diagnostics.some((d) => d.code === 'MISSING_SS_POWER')).toBe(true);

    // Polarity mismatch: Sink S/S -> 24V+, but PB1 returns to 24V+
    const mismatchNet = makeNetlist('pwr_24v', 'pwr_24v');
    const mismatchRes = solveWiring(mismatchNet, { PB1: true }, {});
    expect(mismatchRes.ok).toBe(false);
    expect(mismatchRes.shortCircuit).toBe(false);
    expect(mismatchRes.plcInputs.X0).toBe(false);
    expect(mismatchRes.diagnostics.some((d) => d.code === 'POLARITY_MISMATCH')).toBe(true);
  });

  it('distinguishes NO vs NC external contacts accurately', () => {
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x1', type: 'PLC_IN', address: 'X1' },
        { id: 'pb2_nc_a', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NC', pin: 'A' },
        { id: 'pb2_nc_b', type: 'CONTACT_PIN', componentId: 'PB2', contactType: 'NC', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'pwr_24v', to: 'plc_ss' },
        { id: 'e2', from: 'plc_x1', to: 'pb2_nc_a' },
        { id: 'e3', from: 'pb2_nc_b', to: 'pwr_0v' },
      ],
    };

    // 未按下時 NC 預設導通 -> X1 = true
    expect(solveWiring(netlist, { PB2: false }, {}).plcInputs.X1).toBe(true);
    // 按下時 NC 斷開 -> X1 = false
    expect(solveWiring(netlist, { PB2: true }, {}).plcInputs.X1).toBe(false);
  });

  it('supports multiple independent contacts of the same type via contactIndex (e.g. EMO 2b)', () => {
    // EMO 具備兩組獨立 NC 接點：
    // contactIndex=0 接 PLC X0（狀態回報），contactIndex=1 串聯於 COM0 與 24V+ 之間（硬體切斷輸出）
    // 兩組接點互不連通，不會把 0V 與 24V+ 短路！
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'plc_com0', type: 'PLC_COM', comGroup: 'COM0' },
        { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM0' },
        { id: 'emo_b1_a', type: 'CONTACT_PIN', componentId: 'EMO', contactType: 'NC', contactIndex: 0, pin: 'A' },
        { id: 'emo_b1_b', type: 'CONTACT_PIN', componentId: 'EMO', contactType: 'NC', contactIndex: 0, pin: 'B' },
        { id: 'emo_b2_a', type: 'CONTACT_PIN', componentId: 'EMO', contactType: 'NC', contactIndex: 1, pin: 'A' },
        { id: 'emo_b2_b', type: 'CONTACT_PIN', componentId: 'EMO', contactType: 'NC', contactIndex: 1, pin: 'B' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e_ss', from: 'pwr_24v', to: 'plc_ss' },
        // Channel 0: X0 -> EMO_NC[0] -> 0V
        { id: 'e_ch0_a', from: 'plc_x0', to: 'emo_b1_a' },
        { id: 'e_ch0_b', from: 'emo_b1_b', to: 'pwr_0v' },
        // Channel 1: 24V+ -> EMO_NC[1] -> COM0 -> (Y0) -> MC1 -> 0V
        { id: 'e_ch1_a', from: 'pwr_24v', to: 'emo_b2_a' },
        { id: 'e_ch1_b', from: 'emo_b2_b', to: 'plc_com0' },
        { id: 'e_load_a', from: 'plc_y0', to: 'mc1_a' },
        { id: 'e_load_b', from: 'mc1_b', to: 'pwr_0v' },
      ],
    };

    // EMO 未按下、Y0=true：無短路、X0=true、MC1=true
    const normal = solveWiring(netlist, { EMO: false }, { Y0: true });
    expect(normal.ok).toBe(true);
    expect(normal.shortCircuit).toBe(false);
    expect(normal.plcInputs.X0).toBe(true);
    expect(normal.plantLoads.MC1).toBe(true);

    // EMO 按下（硬體 NC 串聯切斷 COM0 電源）：即使 Y0=true，MC1 仍須強制為 false，且 X0 亦斷開
    const tripped = solveWiring(netlist, { EMO: true }, { Y0: true });
    expect(tripped.ok).toBe(true);
    expect(tripped.shortCircuit).toBe(false);
    expect(tripped.plcInputs.X0).toBe(false);
    expect(tripped.plantLoads.MC1).toBe(false);
  });

  it('de-energizes load when an external NC switch in series cuts PLC_COM power even if Y=true', () => {
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'th1_nc_a', type: 'CONTACT_PIN', componentId: 'TH1', contactType: 'NC', pin: 'A' },
        { id: 'th1_nc_b', type: 'CONTACT_PIN', componentId: 'TH1', contactType: 'NC', pin: 'B' },
        { id: 'com0', type: 'PLC_COM', comGroup: 'COM0' },
        { id: 'y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM0' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e1', from: 'pwr_24v', to: 'th1_nc_a' },
        { id: 'e2', from: 'th1_nc_b', to: 'com0' },
        { id: 'e3', from: 'y0', to: 'mc1_a' },
        { id: 'e4', from: 'mc1_b', to: 'pwr_0v' },
      ],
    };

    // TH1 正常（NC 閉合）+ Y0=true -> MC1 導通
    expect(solveWiring(netlist, { TH1: false }, { Y0: true }).plantLoads.MC1).toBe(true);
    // TH1 跳脫（NC 斷開切斷 COM0 電源）+ Y0=true -> MC1 必為 false
    expect(solveWiring(netlist, { TH1: true }, { Y0: true }).plantLoads.MC1).toBe(false);
  });

  it('isolates independent PLC_COM groups (COM0 vs COM1) and normalizes leading-zero addresses', () => {
    const netlist: Netlist = {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'com0', type: 'PLC_COM', comGroup: 'COM0' },
        { id: 'com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'y0', type: 'PLC_OUT', address: 'Y000', comGroup: 'COM0' },
        { id: 'y4', type: 'PLC_OUT', address: 'Y004', comGroup: 'COM1' },
        { id: 'pl1_a', type: 'LOAD_PIN', componentId: 'PL1', pin: 'A' },
        { id: 'pl1_b', type: 'LOAD_PIN', componentId: 'PL1', pin: 'B' },
        { id: 'pl2_a', type: 'LOAD_PIN', componentId: 'PL2', pin: 'A' },
        { id: 'pl2_b', type: 'LOAD_PIN', componentId: 'PL2', pin: 'B' },
      ],
      edges: [
        // 僅 COM0 接 24V+，COM1 懸空
        { id: 'e1', from: 'pwr_24v', to: 'com0' },
        { id: 'e2', from: 'y0', to: 'pl1_a' },
        { id: 'e3', from: 'pl1_b', to: 'pwr_0v' },
        { id: 'e4', from: 'y4', to: 'pl2_a' },
        { id: 'e5', from: 'pl2_b', to: 'pwr_0v' },
      ],
    };

    const res = solveWiring(netlist, {}, { Y0: true, Y04: true });
    expect(res.ok).toBe(true);
    expect(res.plantLoads.PL1).toBe(true);
    expect(res.plantLoads.PL2).toBe(false);
  });
});

describe('Phase 2.9: Dual AC/DC Power Domains, PLC L/N Impedance, SR Isolation, 3-Pin COS & Wire Color Analysis', () => {
  function createDualDomainNetlist(): Netlist {
    return {
      nodes: [
        { id: 'pwr_24v', type: 'POWER_POS' },
        { id: 'pwr_0v', type: 'POWER_GND' },
        { id: 'pwr_ac_l', type: 'POWER_AC_L' },
        { id: 'pwr_ac_n', type: 'POWER_AC_N' },
        { id: 'plc_ac_l', type: 'PLC_AC_L' },
        { id: 'plc_ac_n', type: 'PLC_AC_N' },
        { id: 'plc_ac_g', type: 'PLC_AC_G' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'plc_x1', type: 'PLC_IN', address: 'X1' },
        { id: 'plc_x2', type: 'PLC_IN', address: 'X2' },
        { id: 'plc_com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM1' },
        { id: 'plc_com2', type: 'PLC_COM', comGroup: 'COM2' },
        { id: 'plc_y4', type: 'PLC_OUT', address: 'Y4', comGroup: 'COM2' },
        // 3 腳 COS（COM / 1[NC] / 2[NO]）
        { id: 'cos_com', type: 'CONTACT_PIN', componentId: 'COS', contactIndex: 0, pin: 'COM' },
        { id: 'cos_1', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NC', contactIndex: 0, pin: 'B' },
        { id: 'cos_2', type: 'CONTACT_PIN', componentId: 'COS', contactType: 'NO', contactIndex: 0, pin: 'B' },
        // 安全電驛 SR 獨立乾接點 a1 (DC) 與 a2 (AC)
        { id: 'sr_no0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'A' },
        { id: 'sr_no0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'B' },
        { id: 'sr_no1_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'A' },
        { id: 'sr_no1_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'B' },
        // MC1 線圈與獨立 MC1-a 常開輔點
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
        { id: 'mc1_no0_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'A' },
        { id: 'mc1_no0_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'B' },
        { id: 'pl1_a', type: 'LOAD_PIN', componentId: 'PL1', pin: 'A' },
        { id: 'pl1_b', type: 'LOAD_PIN', componentId: 'PL1', pin: 'B' },
      ],
      edges: [
        // PLC AC 受電（黃線）
        { id: 'e_ac_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
        { id: 'e_ac_n', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
        // DC 24V 輸入（藍線）：SR a1 走 DC、3 腳 COS 雙投接 X0(位置1/NC) 與 X1(位置2/NO)
        { id: 'e_ss', from: 'pwr_24v', to: 'plc_ss', wireColor: 'DC_BLUE' },
        { id: 'e_cos_com', from: 'cos_com', to: 'pwr_0v', wireColor: 'DC_BLUE' },
        { id: 'e_cos_1', from: 'plc_x0', to: 'cos_1', wireColor: 'DC_BLUE' },
        { id: 'e_cos_2', from: 'plc_x1', to: 'cos_2', wireColor: 'DC_BLUE' },
        { id: 'e_sr_dc_a', from: 'plc_x2', to: 'sr_no0_a', wireColor: 'DC_BLUE' },
        { id: 'e_sr_dc_b', from: 'sr_no0_b', to: 'pwr_0v', wireColor: 'DC_BLUE' },
        // AC 220V 輸出（黃線）：SR a2 走 AC 切斷 COM1、COM2 驅動 Y4 -> MC1-a -> PL1
        { id: 'e_sr_ac_a', from: 'pwr_ac_l', to: 'sr_no1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_sr_ac_b', from: 'sr_no1_b', to: 'plc_com1', wireColor: 'AC_YELLOW' },
        { id: 'e_y0_mc1', from: 'plc_y0', to: 'mc1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc1_n', from: 'mc1_b', to: 'pwr_ac_n', wireColor: 'AC_YELLOW' },
        { id: 'e_com2', from: 'pwr_ac_l', to: 'plc_com2', wireColor: 'AC_YELLOW' },
        { id: 'e_y4_mc1a', from: 'plc_y4', to: 'mc1_no0_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc1a_pl1', from: 'mc1_no0_b', to: 'pl1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_pl1_n', from: 'pl1_b', to: 'pwr_ac_n', wireColor: 'AC_YELLOW' },
      ],
    };
  }

  it('solves isolated AC/DC domains cleanly without false AC_SHORT_CIRCUIT or AC_DC_MIXED, and toggles 3-pin COS', () => {
    const nl = createDualDomainNetlist();

    // COS 位置 1 (false)：X0 (NC) = true, X1 (NO) = false；SR a1 走 DC 與 a2 走 AC 互不干擾
    const pos1 = solveWiring(nl, { COS: false, SR: true, MC1: true }, { Y0: true, Y4: true });
    expect(pos1.ok).toBe(true);
    expect(pos1.shortCircuit).toBe(false);
    expect(pos1.plcInputs.X0).toBe(true);
    expect(pos1.plcInputs.X1).toBe(false);
    expect(pos1.plcInputs.X2).toBe(true);
    expect(pos1.plantLoads.MC1).toBe(true);
    expect(pos1.plantLoads.PL1).toBe(true);

    // COS 位置 2 (true)：X0 (NC) = false, X1 (NO) = true；SR=false 同時切斷 DC X2 與 AC MC1
    const pos2 = solveWiring(nl, { COS: true, SR: false, MC1: false }, { Y0: true, Y4: true });
    expect(pos2.ok).toBe(true);
    expect(pos2.plcInputs.X0).toBe(false);
    expect(pos2.plcInputs.X1).toBe(true);
    expect(pos2.plcInputs.X2).toBe(false);
    expect(pos2.plantLoads.MC1).toBe(false);
    expect(pos2.plantLoads.PL1).toBe(false);

    // 全部線色正確 -> 0 錯誤
    expect(analyzeWireColors(nl, { requireExplicitColor: true })).toEqual([]);
  });

  it('detects AC_SHORT_CIRCUIT, AC_DC_MIXED (direct & cross-load), and MISSING_PLC_AC_POWER', () => {
    // 1. AC L 直接短接 AC N
    const acShort = createDualDomainNetlist();
    acShort.edges.push({ id: 'e_ac_short', from: 'pwr_ac_l', to: 'pwr_ac_n', wireColor: 'AC_YELLOW' });
    const acShortRes = solveWiring(acShort, { SR: true }, {});
    expect(acShortRes.ok).toBe(false);
    expect(acShortRes.shortCircuit).toBe(true);
    expect(acShortRes.diagnostics[0]?.code).toBe('AC_SHORT_CIRCUIT');

    // 2. DC 24V 直接連通 AC L
    const mixedDirect = createDualDomainNetlist();
    mixedDirect.edges.push({ id: 'e_mix', from: 'pwr_24v', to: 'pwr_ac_l', wireColor: 'AC_YELLOW' });
    const mixedRes = solveWiring(mixedDirect, { SR: true }, {});
    expect(mixedRes.ok).toBe(false);
    expect(mixedRes.shortCircuit).toBe(true);
    expect(mixedRes.diagnostics[0]?.code).toBe('AC_DC_MIXED');

    // 3. 單一負載跨接 AC (Y0) 與 DC (0V)
    const mixedLoad = createDualDomainNetlist();
    mixedLoad.edges = mixedLoad.edges.map((e) =>
      e.id === 'e_mc1_n' ? { ...e, to: 'pwr_0v' } : e,
    );
    const mixedLoadRes = solveWiring(mixedLoad, { SR: true }, { Y0: true });
    expect(mixedLoadRes.ok).toBe(false);
    expect(mixedLoadRes.shortCircuit).toBe(true);
    expect(mixedLoadRes.diagnostics[0]?.code).toBe('AC_DC_MIXED');

    // 4. PLC 缺少交流受電（拔掉 L 線）
    const noAcPower = createDualDomainNetlist();
    noAcPower.edges = noAcPower.edges.filter((e) => e.id !== 'e_ac_l');
    const noAcRes = solveWiring(noAcPower, { SR: true }, { Y0: true });
    expect(noAcRes.ok).toBe(false);
    expect(noAcRes.shortCircuit).toBe(false);
    expect(noAcRes.diagnostics[0]?.code).toBe('MISSING_PLC_AC_POWER');
    expect(noAcRes.plcInputs.X2).toBe(false);
    expect(noAcRes.plantLoads.MC1).toBe(false);
  });

  it('catches wrong wire color even on statically floating series mid-segments like Y4 -> MC1-a', () => {
    const nl = createDualDomainNetlist();
    // 邊界防呆 #1：把串聯中段 Y4 -> MC1-a（靜態 OFF 時兩端皆斷開）誤改成 DC 藍線，仍必須精準檢出
    nl.edges = nl.edges.map((e) =>
      e.id === 'e_y4_mc1a' ? { ...e, wireColor: 'DC_BLUE' } : e,
    );
    // 同時把 DC 輸入線誤改成 AC 黃線
    nl.edges = nl.edges.map((e) =>
      e.id === 'e_sr_dc_a' ? { ...e, wireColor: 'AC_YELLOW' } : e,
    );

    const colorDiags = analyzeWireColors(nl, { requireExplicitColor: true });
    expect(colorDiags).toHaveLength(2);
    expect(colorDiags.every((d) => d.code === 'WIRE_COLOR_MISMATCH')).toBe(true);
    expect(colorDiags.some((d) => d.involvedEdgeIds?.includes('e_y4_mc1a'))).toBe(true);
    expect(colorDiags.some((d) => d.involvedEdgeIds?.includes('e_sr_dc_a'))).toBe(true);
  });
});

describe('Phase 2.10: External PSU (AC220V -> DC24V), DC_SOURCE_CONFLICT & SR Strict Polarity', () => {
  function createExternalPsuNetlist(): Netlist {
    return {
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
        { id: 'plc_ac_l', type: 'PLC_AC_L' },
        { id: 'plc_ac_n', type: 'PLC_AC_N' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x0', type: 'PLC_IN', address: 'X0' },
        { id: 'plc_com1', type: 'PLC_COM', comGroup: 'COM1' },
        { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'COM1' },
        { id: 'sr_no0_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'A' },
        { id: 'sr_no0_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 0, pin: 'B' },
        { id: 'sr_no1_a', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'A' },
        { id: 'sr_no1_b', type: 'CONTACT_PIN', componentId: 'SR', contactType: 'NO', contactIndex: 1, pin: 'B' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      ],
      edges: [
        { id: 'e_plc_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
        { id: 'e_psu_l', from: 'plc_ac_l', to: 'psu_ac_l', wireColor: 'AC_YELLOW' },
        { id: 'e_plc_n', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
        { id: 'e_psu_n', from: 'plc_ac_n', to: 'psu_ac_n', wireColor: 'AC_YELLOW' },
        { id: 'e_sr_pos', from: 'psu_dc_pos', to: 'sr_dc_pos', wireColor: 'DC_BLUE' },
        { id: 'e_sr_gnd', from: 'psu_dc_gnd', to: 'sr_dc_gnd', wireColor: 'DC_BLUE' },
        { id: 'e_ss', from: 'psu_dc_pos', to: 'plc_ss', wireColor: 'DC_BLUE' },
        { id: 'e_x0_a', from: 'plc_x0', to: 'sr_no0_a', wireColor: 'DC_BLUE' },
        { id: 'e_x0_b', from: 'sr_no0_b', to: 'psu_dc_gnd', wireColor: 'DC_BLUE' },
        { id: 'e_sr_ac_a', from: 'pwr_ac_l', to: 'sr_no1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_sr_ac_b', from: 'sr_no1_b', to: 'plc_com1', wireColor: 'AC_YELLOW' },
        { id: 'e_y0_mc1', from: 'plc_y0', to: 'mc1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc1_n', from: 'mc1_b', to: 'pwr_ac_n', wireColor: 'AC_YELLOW' },
      ],
    };
  }

  it('powers DC inputs and SR contacts via external PSU only when PSU AC L/N is connected', () => {
    const nl = createExternalPsuNetlist();
    const okRes = solveWiring(nl, { SR: true }, { Y0: true });
    expect(okRes.ok).toBe(true);
    expect(okRes.plcInputs.X0).toBe(true);
    expect(okRes.plantLoads.MC1).toBe(true);
    expect(analyzeWireColors(nl, { requireExplicitColor: true })).toEqual([]);

    // 拔掉 PSU AC L 線 -> PSU 失電，X0 與經 SR 切斷之 MC1 皆為 false 且回報 MISSING_PSU_AC_POWER
    const noPsuAc: Netlist = {
      nodes: nl.nodes,
      edges: nl.edges.filter((e) => e.id !== 'e_psu_l'),
    };
    const unpowered = solveWiring(noPsuAc, { SR: true }, { Y0: true });
    expect(unpowered.ok).toBe(false);
    expect(unpowered.diagnostics.some((d) => d.code === 'MISSING_PSU_AC_POWER')).toBe(true);
    expect(unpowered.plcInputs.X0).toBe(false);
    expect(unpowered.plantLoads.MC1).toBe(false);
  });

  it('rejects reversed SR DC 24V polarity and forces SR contacts Fail-Safe open', () => {
    const nl = createExternalPsuNetlist();
    // 將 SR 24V+ 與 0V 反接
    nl.edges = nl.edges.map((e) => {
      if (e.id === 'e_sr_pos') return { ...e, to: 'sr_dc_gnd' };
      if (e.id === 'e_sr_gnd') return { ...e, to: 'sr_dc_pos' };
      return e;
    });

    const revRes = solveWiring(nl, { SR: true }, { Y0: true });
    expect(revRes.ok).toBe(false);
    expect(revRes.shortCircuit).toBe(false);
    const srDiag = revRes.diagnostics.find((d) => d.code === 'MISSING_SR_DC_POWER');
    expect(srDiag).toBeDefined();
    expect(srDiag?.message).toContain('極性反接');
    // Fail-Safe：SR 反接失磁，安全接點強制斷開
    expect(revRes.plcInputs.X0).toBe(false);
    expect(revRes.plantLoads.MC1).toBe(false);
  });

  it('detects DC_SOURCE_CONFLICT when PLC internal 24V/0V is paralleled with external PSU DC', () => {
    const nl = createExternalPsuNetlist();
    nl.edges.push({
      id: 'e_dc_conflict',
      from: 'pwr_24v',
      to: 'psu_dc_pos',
      wireColor: 'DC_BLUE',
    });

    const conflict = solveWiring(nl, { SR: true }, { Y0: true });
    expect(conflict.ok).toBe(false);
    expect(conflict.shortCircuit).toBe(true);
    expect(conflict.diagnostics[0]?.code).toBe('DC_SOURCE_CONFLICT');
  });

  it('Phase 3.1: keeps PLC internal +24V/0V and external PSU 24V/0V strictly isolated and prevents false cross-domain input conduction', () => {
    const nl = createExternalPsuNetlist();
    // 課本隔離模式：外掛 PSU 供電給 SR (A1/A2)，PLC 內部 0V 接 S/S（源型）、PLC 內部 +24V 經 SR_NO_0 接 X0 -> 正常導通！
    nl.edges = nl.edges.filter((e) => e.id !== 'e_ss' && e.id !== 'e_x0_b');
    nl.edges.push(
      { id: 'e_ss_int_0v', from: 'pwr_0v', to: 'plc_ss', wireColor: 'DC_BLUE' },
      { id: 'e_sr_int_24v', from: 'pwr_24v', to: 'sr_no0_b', wireColor: 'DC_BLUE' },
    );

    const isolatedOk = solveWiring(nl, { SR: true }, { Y0: true });
    expect(isolatedOk.ok).toBe(true);
    expect(isolatedOk.shortCircuit).toBe(false);
    expect(isolatedOk.plcInputs.X0).toBe(true);
    expect(isolatedOk.plantLoads.MC1).toBe(true);

    // 跨電源假導通防護：S/S 接 PLC 內部 0V，但 X0 誤接至「外掛 PSU 24V+」（未共地不同直流源），X0 必須維持 false 不可假導通！
    const crossDomain: Netlist = {
      nodes: nl.nodes,
      edges: nl.edges.map((e) =>
        e.id === 'e_sr_int_24v'
          ? { ...e, from: 'psu_dc_pos' }
          : e,
      ),
    };
    const crossRes = solveWiring(crossDomain, { SR: true }, { Y0: true });
    expect(crossRes.plcInputs.X0).toBe(false);
    expect(crossRes.ok).toBe(false);
    expect(crossRes.diagnostics.some((d) => d.code === 'POLARITY_MISMATCH')).toBe(true);
  });

  it('Phase 3.5: supports generalized MC 2a2b dry contacts simultaneously across AC lamp series, AC external NC interlock, and DC X-input feedback without AC_DC_MIXED', () => {
    const netlist: Netlist = {
      nodes: [
        // AC 220V 電源與 PLC 受電
        { id: 'ac_l', type: 'POWER_AC_L' },
        { id: 'ac_n', type: 'POWER_AC_N' },
        { id: 'plc_l', type: 'PLC_AC_L' },
        { id: 'plc_n', type: 'PLC_AC_N' },
        // PLC 內部 DC 24V 與 X10 回授輸入
        { id: 'dc_24v', type: 'POWER_POS' },
        { id: 'dc_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x10', type: 'PLC_IN', address: 'X10' },
        // PLC 繼電器輸出 C0 -> Y0(MC1), Y1(MC2), Y11(PL1)
        { id: 'plc_c0', type: 'PLC_COM', comGroup: 'C0' },
        { id: 'plc_y0', type: 'PLC_OUT', address: 'Y0', comGroup: 'C0' },
        { id: 'plc_y1', type: 'PLC_OUT', address: 'Y1', comGroup: 'C0' },
        { id: 'plc_y11', type: 'PLC_OUT', address: 'Y11', comGroup: 'C0' },
        // MC1 / MC2 線圈與 PL1 指示燈
        { id: 'mc1_coil_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_coil_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
        { id: 'mc2_coil_a', type: 'LOAD_PIN', componentId: 'MC2', pin: 'A' },
        { id: 'mc2_coil_b', type: 'LOAD_PIN', componentId: 'MC2', pin: 'B' },
        { id: 'pl1_a', type: 'LOAD_PIN', componentId: 'PL1', pin: 'A' },
        { id: 'pl1_b', type: 'LOAD_PIN', componentId: 'PL1', pin: 'B' },
        // MC1 乾接點 #0 (NO): AC 串接 PL1
        { id: 'mc1_no0_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'A' },
        { id: 'mc1_no0_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'B' },
        // MC1 乾接點 #1 (NO): DC 24V 回授至 PLC X10
        { id: 'mc1_no1_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 1, pin: 'A' },
        { id: 'mc1_no1_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 1, pin: 'B' },
        // MC1 乾接點 #0 (NC): AC 外部常閉互鎖切斷 MC2 線圈
        { id: 'mc1_nc0_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NC', contactIndex: 0, pin: 'A' },
        { id: 'mc1_nc0_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NC', contactIndex: 0, pin: 'B' },
      ],
      edges: [
        // PLC AC 受電與 C0
        { id: 'e_plcl', from: 'ac_l', to: 'plc_l', wireColor: 'AC_YELLOW' },
        { id: 'e_plcn', from: 'ac_n', to: 'plc_n', wireColor: 'AC_YELLOW' },
        { id: 'e_c0', from: 'ac_l', to: 'plc_c0', wireColor: 'AC_YELLOW' },
        // DC Source 接法：0V -> S/S，+24V -> MC1-a(#1) -> X10
        { id: 'e_ss', from: 'dc_0v', to: 'plc_ss', wireColor: 'DC_BLUE' },
        { id: 'e_fb1', from: 'dc_24v', to: 'mc1_no1_a', wireColor: 'DC_BLUE' },
        { id: 'e_fb2', from: 'mc1_no1_b', to: 'plc_x10', wireColor: 'DC_BLUE' },
        // Y0 -> MC1 線圈 -> N
        { id: 'e_mc1a', from: 'plc_y0', to: 'mc1_coil_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc1b', from: 'mc1_coil_b', to: 'ac_n', wireColor: 'AC_YELLOW' },
        // Y1 -> MC1-b(#0 常閉互鎖) -> MC2 線圈 -> N
        { id: 'e_mc2a', from: 'plc_y1', to: 'mc1_nc0_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc2b', from: 'mc1_nc0_b', to: 'mc2_coil_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc2c', from: 'mc2_coil_b', to: 'ac_n', wireColor: 'AC_YELLOW' },
        // Y11 -> MC1-a(#0) -> PL1 -> N
        { id: 'e_pl1a', from: 'plc_y11', to: 'mc1_no0_a', wireColor: 'AC_YELLOW' },
        { id: 'e_pl1b', from: 'mc1_no0_b', to: 'pl1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_pl1c', from: 'pl1_b', to: 'ac_n', wireColor: 'AC_YELLOW' },
      ],
    };

    // 1. MC1 未吸合（MC1=false）：X10=false、PL1=false、但 MC1-b 閉合故 Y1 可驅動 MC2=true；且零交直流混接與錯色
    const colorDiags = analyzeWireColors(netlist, { requireExplicitColor: true });
    expect(colorDiags).toEqual([]);

    const offRes = solveWiring(netlist, { MC1: false }, { Y0: false, Y1: true, Y11: true });
    expect(offRes.ok).toBe(true);
    expect(offRes.shortCircuit).toBe(false);
    expect(offRes.plcInputs.X10).toBe(false);
    expect(offRes.plantLoads.PL1).toBe(false);
    expect(offRes.plantLoads.MC2).toBe(true);

    // 2. MC1 吸合（MC1=true）：DC 回授 X10=true、AC 指示燈 PL1=true、AC 外部常閉互鎖切斷 MC2=false！
    const onRes = solveWiring(netlist, { MC1: true }, { Y0: true, Y1: true, Y11: true });
    expect(onRes.ok).toBe(true);
    expect(onRes.shortCircuit).toBe(false);
    expect(onRes.plcInputs.X10).toBe(true);
    expect(onRes.plantLoads.PL1).toBe(true);
    expect(onRes.plantLoads.MC1).toBe(true);
    expect(onRes.plantLoads.MC2).toBe(false);

    // 3. extractIoMapping 準確反推輸入回授與輸出常閉互鎖鏈
    const ioMap = extractIoMapping(netlist);
    const x10 = ioMap.inputs.find((i) => i.address === 'X10');
    expect(x10?.wired).toBe(true);
    expect(x10?.chainLabel).toContain('MC1 (NO)');
    const y1 = ioMap.outputs.find((o) => o.address === 'Y1');
    expect(y1?.wired).toBe(true);
    expect(y1?.chainLabel).toContain('MC1(NC)');
    expect(y1?.chainLabel).toContain('MC2');
  });

  it('Phase 4.1: verifies HMI DC 24V power from external PSU (valid, missing, reversed polarity, wrong color) and CB1 series NC trip', () => {
    const buildQ2MiniNetlist = (): Netlist => ({
      nodes: [
        { id: 'ac_l', type: 'POWER_AC_L' },
        { id: 'ac_n', type: 'POWER_AC_N' },
        { id: 'plc_l', type: 'PLC_AC_L' },
        { id: 'plc_n', type: 'PLC_AC_N' },
        { id: 'psu_l', type: 'PSU_AC_L' },
        { id: 'psu_n', type: 'PSU_AC_N' },
        { id: 'psu_24v', type: 'PSU_DC_POS' },
        { id: 'psu_0v', type: 'PSU_DC_GND' },
        { id: 'hmi_24v', type: 'HMI_DC_POS' },
        { id: 'hmi_0v', type: 'HMI_DC_GND' },
        { id: 'hmi_g', type: 'HMI_DC_G' },
        { id: 'plc_24v', type: 'POWER_POS' },
        { id: 'plc_0v', type: 'POWER_GND' },
        { id: 'plc_ss', type: 'PLC_SS' },
        { id: 'plc_x11', type: 'PLC_IN', address: 'X11' },
        { id: 'plc_c1', type: 'PLC_COM', comGroup: 'C1' },
        { id: 'plc_y1', type: 'PLC_OUT', address: 'Y1', comGroup: 'C1' },
        { id: 'cb1_a', type: 'CONTACT_PIN', componentId: 'CB1', contactType: 'NC', pin: 'A' },
        { id: 'cb1_b', type: 'CONTACT_PIN', componentId: 'CB1', contactType: 'NC', pin: 'B' },
        { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
        { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
        { id: 'mc1_fb_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', pin: 'A' },
        { id: 'mc1_fb_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', pin: 'B' },
      ],
      edges: [
        { id: 'e_plc_l', from: 'ac_l', to: 'plc_l', wireColor: 'AC_YELLOW' },
        { id: 'e_plc_n', from: 'ac_n', to: 'plc_n', wireColor: 'AC_YELLOW' },
        { id: 'e_psu_l', from: 'ac_l', to: 'psu_l', wireColor: 'AC_YELLOW' },
        { id: 'e_psu_n', from: 'ac_n', to: 'psu_n', wireColor: 'AC_YELLOW' },
        { id: 'e_hmi_p', from: 'psu_24v', to: 'hmi_24v', wireColor: 'DC_BLUE' },
        { id: 'e_hmi_g', from: 'psu_0v', to: 'hmi_0v', wireColor: 'DC_BLUE' },
        { id: 'e_ss', from: 'plc_0v', to: 'plc_ss', wireColor: 'DC_BLUE' },
        { id: 'e_mc1fb1', from: 'plc_24v', to: 'mc1_fb_a', wireColor: 'DC_BLUE' },
        { id: 'e_mc1fb2', from: 'mc1_fb_b', to: 'plc_x11', wireColor: 'DC_BLUE' },
        { id: 'e_c1', from: 'ac_l', to: 'plc_c1', wireColor: 'AC_YELLOW' },
        { id: 'e_y1_cb1', from: 'plc_y1', to: 'cb1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_cb1_mc1', from: 'cb1_b', to: 'mc1_a', wireColor: 'AC_YELLOW' },
        { id: 'e_mc1_n', from: 'mc1_b', to: 'ac_n', wireColor: 'AC_YELLOW' },
      ],
    });

    // 1. 正常受電、CB1 閉合（CB1=false）時 Y1 驅動 MC1；CB1 跳開（CB1=true）切斷 MC1
    const nl = buildQ2MiniNetlist();
    expect(analyzeWireColors(nl, { requireExplicitColor: true })).toEqual([]);
    const okRes = solveWiring(nl, { CB1: false, MC1: true }, { Y1: true });
    expect(okRes.ok).toBe(true);
    expect(okRes.plantLoads.MC1).toBe(true);
    expect(okRes.plcInputs.X11).toBe(true);

    const trippedRes = solveWiring(nl, { CB1: true, MC1: false }, { Y1: true });
    expect(trippedRes.ok).toBe(true);
    expect(trippedRes.plantLoads.MC1).toBe(false);

    const ioOk = extractIoMapping(nl);
    expect(ioOk.hmiDcPowered).toBe(true);
    expect(ioOk.hmiPoweredByPsu).toBe(true);
    expect(ioOk.hmiPolarityReversed).toBe(false);

    // 2. 未接 HMI 電源 → MISSING_HMI_DC_POWER
    const noHmi: Netlist = {
      nodes: nl.nodes,
      edges: nl.edges.filter((e) => e.id !== 'e_hmi_p'),
    };
    const noHmiRes = solveWiring(noHmi, { CB1: false }, { Y1: false });
    expect(noHmiRes.ok).toBe(false);
    expect(noHmiRes.diagnostics.some((d) => d.code === 'MISSING_HMI_DC_POWER')).toBe(true);
    expect(extractIoMapping(noHmi).hmiDcPowered).toBe(false);

    // 3. HMI 正負極反接 → MISSING_HMI_DC_POWER (極性反接)
    const revHmi: Netlist = {
      nodes: nl.nodes,
      edges: nl.edges.map((e) => {
        if (e.id === 'e_hmi_p') return { ...e, to: 'hmi_0v' };
        if (e.id === 'e_hmi_g') return { ...e, to: 'hmi_24v' };
        return e;
      }),
    };
    const revRes = solveWiring(revHmi, { CB1: false }, { Y1: false });
    expect(revRes.ok).toBe(false);
    expect(
      revRes.diagnostics.find((d) => d.code === 'MISSING_HMI_DC_POWER')?.message,
    ).toContain('極性反接');
    expect(extractIoMapping(revHmi).hmiPolarityReversed).toBe(true);

    // 4. HMI 電源線誤用黃線 → WIRE_COLOR_MISMATCH
    const wrongColor: Netlist = {
      nodes: nl.nodes,
      edges: nl.edges.map((e) => (e.id === 'e_hmi_p' ? { ...e, wireColor: 'AC_YELLOW' } : e)),
    };
    expect(analyzeWireColors(wrongColor, { requireExplicitColor: true }).length).toBeGreaterThan(0);
  });
});
