import { describe, expect, it } from 'vitest';
import { solveWiring } from '../src/solver.js';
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
