import { describe, expect, it } from 'vitest';
import {
  analyzeWireColors,
  extractIoMapping,
  solveWiring,
  type Netlist,
} from '../src/index.js';

function makeProxBaseNetlist(
  polarity: 'PNP' | 'NPN',
  ssTarget: 'pwr_0v' | 'pwr_24v',
  options: {
    missingVpos?: boolean;
    missingVneg?: boolean;
    reversedPower?: boolean;
  } = {},
): Netlist {
  const edges: Netlist['edges'] = [
    { id: 'e_ac_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
    { id: 'e_ac_n', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
    { id: 'e_ss', from: ssTarget, to: 'plc_ss', wireColor: 'DC_BLUE' },
    { id: 'e_out', from: 'pxs1_out', to: 'plc_x11', wireColor: 'DC_BLUE' },
  ];

  if (options.reversedPower) {
    edges.push(
      { id: 'e_vp', from: 'pwr_0v', to: 'pxs1_vp', wireColor: 'DC_BLUE' },
      { id: 'e_vn', from: 'pwr_24v', to: 'pxs1_vn', wireColor: 'DC_BLUE' },
    );
  } else {
    if (!options.missingVpos) {
      edges.push({ id: 'e_vp', from: 'pwr_24v', to: 'pxs1_vp', wireColor: 'DC_BLUE' });
    }
    if (!options.missingVneg) {
      edges.push({ id: 'e_vn', from: 'pwr_0v', to: 'pxs1_vn', wireColor: 'DC_BLUE' });
    }
  }

  return {
    nodes: [
      { id: 'pwr_ac_l', type: 'POWER_AC_L' },
      { id: 'pwr_ac_n', type: 'POWER_AC_N' },
      { id: 'plc_ac_l', type: 'PLC_AC_L' },
      { id: 'plc_ac_n', type: 'PLC_AC_N' },
      { id: 'pwr_24v', type: 'POWER_POS' },
      { id: 'pwr_0v', type: 'POWER_GND' },
      { id: 'plc_ss', type: 'PLC_SS' },
      { id: 'plc_x11', type: 'PLC_IN', address: 'X11' },
      { id: 'pxs1_vp', type: 'PROX_VPOS', componentId: 'PXS1', sensorPolarity: polarity },
      { id: 'pxs1_vn', type: 'PROX_VNEG', componentId: 'PXS1', sensorPolarity: polarity },
      { id: 'pxs1_out', type: 'PROX_OUT', componentId: 'PXS1', sensorPolarity: polarity },
    ],
    edges,
  };
}

describe('Phase 8.1: 3-wire PNP/NPN proximity sensor & INV floating dry-contact island', () => {
  it('PNP sensor with S/S → 0V conducts when PXS1 is actuated and stays clean with zero diagnostics', () => {
    const net = makeProxBaseNetlist('PNP', 'pwr_0v');

    const offRes = solveWiring(net, { NFB: true, PXS1: false }, {});
    expect(offRes.shortCircuit).toBe(false);
    expect(offRes.plcInputs['X11']).toBe(false);
    expect(offRes.diagnostics).toEqual([]);
    expect(offRes.proxChannel?.sensors['PXS1']?.polarity).toBe('PNP');
    expect(offRes.proxChannel?.sensors['PXS1']?.polarityMatchesSs).toBe(true);
    expect(offRes.proxChannel?.sensors['PXS1']?.powerState).toBe('OK');

    const onRes = solveWiring(net, { NFB: true, PXS1: true }, {});
    expect(onRes.shortCircuit).toBe(false);
    expect(onRes.plcInputs['X11']).toBe(true);
    expect(onRes.diagnostics).toEqual([]);

    const ioMap = extractIoMapping(net);
    expect(ioMap.polarity).toBe('SOURCE');
    expect(ioMap.inputs.find((i) => i.address === 'X11')?.chainLabel).toContain('PXS1');
    expect(ioMap.inputs.find((i) => i.address === 'X11')?.chainLabel).toContain('PNP');
  });

  it('NPN sensor with S/S → +24V conducts when PXS1 is actuated and stays clean with zero diagnostics', () => {
    const net = makeProxBaseNetlist('NPN', 'pwr_24v');

    const offRes = solveWiring(net, { NFB: true, PXS1: false }, {});
    expect(offRes.shortCircuit).toBe(false);
    expect(offRes.plcInputs['X11']).toBe(false);
    expect(offRes.diagnostics).toEqual([]);
    expect(offRes.proxChannel?.sensors['PXS1']?.polarity).toBe('NPN');
    expect(offRes.proxChannel?.sensors['PXS1']?.polarityMatchesSs).toBe(true);

    const onRes = solveWiring(net, { NFB: true, PXS1: true }, {});
    expect(onRes.shortCircuit).toBe(false);
    expect(onRes.plcInputs['X11']).toBe(true);
    expect(onRes.diagnostics).toEqual([]);
  });

  it('detects PROX_POLARITY_MISMATCH and blocks conduction when PNP/NPN conflicts with PLC S/S', () => {
    // 1. PNP 感測器誤配 NPN 接法（S/S → +24V）
    const pnpOnNpn = makeProxBaseNetlist('PNP', 'pwr_24v');
    const res1 = solveWiring(pnpOnNpn, { NFB: true, PXS1: true }, {});
    expect(res1.plcInputs['X11']).toBe(false);
    expect(res1.diagnostics.some((d) => d.code === 'PROX_POLARITY_MISMATCH')).toBe(true);

    // 2. NPN 感測器誤配 PNP 接法（S/S → 0V）
    const npnOnPnp = makeProxBaseNetlist('NPN', 'pwr_0v');
    const res2 = solveWiring(npnOnPnp, { NFB: true, PXS1: true }, {});
    expect(res2.plcInputs['X11']).toBe(false);
    expect(res2.diagnostics.some((d) => d.code === 'PROX_POLARITY_MISMATCH')).toBe(true);
  });

  it('detects PROX_POWER_MISSING and PROX_POWER_REVERSED and blocks output conduction', () => {
    const missingVp = makeProxBaseNetlist('PNP', 'pwr_0v', { missingVpos: true });
    const resMissingVp = solveWiring(missingVp, { NFB: true, PXS1: true }, {});
    expect(resMissingVp.plcInputs['X11']).toBe(false);
    expect(resMissingVp.diagnostics.some((d) => d.code === 'PROX_POWER_MISSING')).toBe(true);

    const missingVn = makeProxBaseNetlist('PNP', 'pwr_0v', { missingVneg: true });
    const resMissingVn = solveWiring(missingVn, { NFB: true, PXS1: true }, {});
    expect(resMissingVn.plcInputs['X11']).toBe(false);
    expect(resMissingVn.diagnostics.some((d) => d.code === 'PROX_POWER_MISSING')).toBe(true);

    const reversed = makeProxBaseNetlist('PNP', 'pwr_0v', { reversedPower: true });
    const resReversed = solveWiring(reversed, { NFB: true, PXS1: true }, {});
    expect(resReversed.plcInputs['X11']).toBe(false);
    expect(resReversed.diagnostics.some((d) => d.code === 'PROX_POWER_REVERSED')).toBe(true);
  });

  it('Boundary #1: INV floating dry-contact island (COM4/Y14/Y15) toggles cleanly, classifies as DC_BLUE, and triggers AC_DC_MIXED if touched by AC 220V', () => {
    const invNet: Netlist = {
      nodes: [
        { id: 'pwr_ac_l', type: 'POWER_AC_L' },
        { id: 'pwr_ac_n', type: 'POWER_AC_N' },
        { id: 'plc_ac_l', type: 'PLC_AC_L' },
        { id: 'plc_ac_n', type: 'PLC_AC_N' },
        { id: 'plc_com4', type: 'PLC_COM', comGroup: 'COM4' },
        { id: 'plc_y14', type: 'PLC_OUT', address: 'Y14', comGroup: 'COM4' },
        { id: 'plc_y15', type: 'PLC_OUT', address: 'Y15', comGroup: 'COM4' },
        { id: 'inv_com', type: 'INV_COM', componentId: 'INV' },
        { id: 'inv_fwd', type: 'INV_FWD', componentId: 'INV' },
        { id: 'inv_sps', type: 'INV_SPS', componentId: 'INV' },
      ],
      edges: [
        { id: 'e_ac_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
        { id: 'e_ac_n', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
        { id: 'e_inv_com', from: 'plc_com4', to: 'inv_com', wireColor: 'DC_BLUE' },
        { id: 'e_inv_fwd', from: 'plc_y14', to: 'inv_fwd', wireColor: 'DC_BLUE' },
        { id: 'e_inv_sps', from: 'plc_y15', to: 'inv_sps', wireColor: 'DC_BLUE' },
      ],
    };

    // 1. 無外接 24V/AC 供電，純乾接點島仍可正確切換 INV_FWD / INV_SPS 且無任何錯誤診斷
    const offRes = solveWiring(invNet, { NFB: true }, { Y14: false, Y15: false });
    expect(offRes.shortCircuit).toBe(false);
    expect(offRes.diagnostics).toEqual([]);
    expect(offRes.plantLoads['INV_FWD']).toBe(false);
    expect(offRes.plantLoads['INV_SPS']).toBe(false);

    const lowRes = solveWiring(invNet, { NFB: true }, { Y14: true, Y15: false });
    expect(lowRes.plantLoads['INV_FWD']).toBe(true);
    expect(lowRes.plantLoads['INV_SPS']).toBe(false);

    const highRes = solveWiring(invNet, { NFB: true }, { Y14: true, Y15: true });
    expect(highRes.plantLoads['INV_FWD']).toBe(true);
    expect(highRes.plantLoads['INV_SPS']).toBe(true);

    // 2. analyzeWireColors 穩定將三條浮接乾接點線識別為 DC_BLUE（0 診斷），改錯成黃線則立刻抓出
    const colorOk = analyzeWireColors(invNet, { requireExplicitColor: true });
    expect(colorOk).toEqual([]);

    const badColorNet: Netlist = {
      ...invNet,
      edges: invNet.edges.map((e) =>
        e.id === 'e_inv_fwd' ? { ...e, wireColor: 'AC_YELLOW' } : e,
      ),
    };
    const colorBad = analyzeWireColors(badColorNet, { requireExplicitColor: true });
    expect(colorBad.some((d) => d.code === 'WIRE_COLOR_MISMATCH')).toBe(true);

    // 3. 任一腳（COM4 / INV_COM / INV_FWD）誤接 AC 220V 立即報 AC_DC_MIXED + shortCircuit
    const acMixedNet: Netlist = {
      ...invNet,
      edges: [
        ...invNet.edges,
        { id: 'e_bad_ac', from: 'plc_ac_l', to: 'plc_com4', wireColor: 'AC_YELLOW' },
      ],
    };
    const mixedRes = solveWiring(acMixedNet, { NFB: true }, { Y14: false, Y15: false });
    expect(mixedRes.shortCircuit).toBe(true);
    expect(mixedRes.diagnostics.some((d) => d.code === 'AC_DC_MIXED')).toBe(true);

    // 4. IO 對照表識別 COM4 為 DC 域且反查 Y14 -> INV_FWD / Y15 -> INV_SPS
    const ioMap = extractIoMapping(invNet);
    expect(ioMap.comGroups.find((g) => g.comGroup === 'COM4')?.powerDomain).toBe('DC');
    expect(ioMap.outputs.find((o) => o.address === 'Y14')?.loadIds).toContain('INV_FWD');
    expect(ioMap.outputs.find((o) => o.address === 'Y15')?.loadIds).toContain('INV_SPS');
  });
});
