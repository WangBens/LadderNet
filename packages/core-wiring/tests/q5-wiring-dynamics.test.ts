import { describe, expect, it } from 'vitest';
import {
  analyzeWireColors,
  createWiringSolver,
  extractIoMapping,
  type Netlist,
} from '../src/index.js';

function buildQ5MinimalNetlist(): Netlist {
  return {
    nodes: [
      { id: 'pwr_ac_l', type: 'POWER_AC_L' },
      { id: 'pwr_ac_n', type: 'POWER_AC_N' },
      { id: 'plc_ac_l', type: 'PLC_AC_L' },
      { id: 'plc_ac_n', type: 'PLC_AC_N' },
      { id: 'pwr_24v', type: 'POWER_POS' },
      { id: 'pwr_0v', type: 'POWER_GND' },
      { id: 'plc_ss', type: 'PLC_SS' },
      { id: 'plc_x7', type: 'PLC_IN', address: 'X7' },
      { id: 'plc_x10', type: 'PLC_IN', address: 'X10' },
      { id: 'plc_com1', type: 'PLC_COM', comGroup: 'COM1' },
      { id: 'plc_y1', type: 'PLC_OUT', address: 'Y1', comGroup: 'COM1' },
      { id: 'plc_y2', type: 'PLC_OUT', address: 'Y2', comGroup: 'COM1' },
      { id: 'plc_y11', type: 'PLC_OUT', address: 'Y11', comGroup: 'COM1' },
      { id: 'plc_y12', type: 'PLC_OUT', address: 'Y12', comGroup: 'COM1' },
      // MC1 2a2b（index 0 NO = DC X7 回饋；index 1 NO/NC = AC PL1 並聯；index 0 NC = MC2 互鎖）
      { id: 'mc1_fb_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'A' },
      { id: 'mc1_fb_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 0, pin: 'B' },
      { id: 'mc1_no2_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 1, pin: 'A' },
      { id: 'mc1_no2_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NO', contactIndex: 1, pin: 'B' },
      { id: 'mc1_nc2_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NC', contactIndex: 1, pin: 'A' },
      { id: 'mc1_nc2_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NC', contactIndex: 1, pin: 'B' },
      { id: 'mc1_il_a', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NC', contactIndex: 0, pin: 'A' },
      { id: 'mc1_il_b', type: 'CONTACT_PIN', componentId: 'MC1', contactType: 'NC', contactIndex: 0, pin: 'B' },
      // MC2 2a2b
      { id: 'mc2_fb_a', type: 'CONTACT_PIN', componentId: 'MC2', contactType: 'NO', contactIndex: 0, pin: 'A' },
      { id: 'mc2_fb_b', type: 'CONTACT_PIN', componentId: 'MC2', contactType: 'NO', contactIndex: 0, pin: 'B' },
      { id: 'mc2_il_a', type: 'CONTACT_PIN', componentId: 'MC2', contactType: 'NC', contactIndex: 0, pin: 'A' },
      { id: 'mc2_il_b', type: 'CONTACT_PIN', componentId: 'MC2', contactType: 'NC', contactIndex: 0, pin: 'B' },
      // Loads
      { id: 'pl1_a', type: 'LOAD_PIN', componentId: 'PL1', pin: 'A' },
      { id: 'pl1_b', type: 'LOAD_PIN', componentId: 'PL1', pin: 'B' },
      { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
      { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
      { id: 'mc2_a', type: 'LOAD_PIN', componentId: 'MC2', pin: 'A' },
      { id: 'mc2_b', type: 'LOAD_PIN', componentId: 'MC2', pin: 'B' },
    ],
    edges: [
      { id: 'e1', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
      { id: 'e2', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
      { id: 'e3', from: 'plc_ac_l', to: 'plc_com1', wireColor: 'AC_YELLOW' },
      { id: 'e4', from: 'pwr_24v', to: 'plc_ss', wireColor: 'DC_BLUE' },
      { id: 'e5', from: 'pwr_0v', to: 'mc1_fb_a', wireColor: 'DC_BLUE' },
      { id: 'e6', from: 'mc1_fb_b', to: 'plc_x7', wireColor: 'DC_BLUE' },
      { id: 'e7', from: 'mc1_fb_a', to: 'mc2_fb_a', wireColor: 'DC_BLUE' },
      { id: 'e8', from: 'mc2_fb_b', to: 'plc_x10', wireColor: 'DC_BLUE' },
      // Y1 -> (MC1a-2 // MC1b-2) -> PL1 -> AC N
      { id: 'e9', from: 'plc_y1', to: 'mc1_no2_a', wireColor: 'AC_YELLOW' },
      { id: 'e10', from: 'mc1_no2_a', to: 'mc1_nc2_a', wireColor: 'AC_YELLOW' },
      { id: 'e11', from: 'mc1_no2_b', to: 'pl1_a', wireColor: 'AC_YELLOW' },
      { id: 'e12', from: 'mc1_nc2_b', to: 'pl1_a', wireColor: 'AC_YELLOW' },
      { id: 'e13', from: 'pl1_b', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
      // Y11 -> MC2b -> MC1 -> AC N；Y12 -> MC1b -> MC2 -> AC N
      { id: 'e14', from: 'plc_y11', to: 'mc2_il_a', wireColor: 'AC_YELLOW' },
      { id: 'e15', from: 'mc2_il_b', to: 'mc1_a', wireColor: 'AC_YELLOW' },
      { id: 'e16', from: 'mc1_b', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
      { id: 'e17', from: 'plc_y12', to: 'mc1_il_a', wireColor: 'AC_YELLOW' },
      { id: 'e18', from: 'mc1_il_b', to: 'mc2_a', wireColor: 'AC_YELLOW' },
      { id: 'e19', from: 'mc2_b', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
    ],
  };
}

describe('Q5 動態求解：MC 2a2b 交直流隔離、PL1 經 MC1a//MC1b 並聯與外部互鎖', () => {
  it('Y1 → (MC1a // MC1b) → PL1 在 MC1 吸合與釋放兩狀態皆可點亮，且 DC/AC 零混接誤報', () => {
    const netlist = buildQ5MinimalNetlist();
    const solver = createWiringSolver(netlist);

    // 1. MC1 釋放（門全開恆亮）：經 MC1b-2 導通
    const whenReleased = solver.solve({ MC1: false, MC2: false }, { Y1: true });
    expect(whenReleased.ok).toBe(true);
    expect(whenReleased.shortCircuit).toBe(false);
    expect(whenReleased.plantLoads.PL1).toBe(true);
    expect(whenReleased.plcInputs.X7).toBe(false);

    // 2. MC1 吸合（正轉開門閃爍）：經 MC1a-2 導通，且 DC X7 同步回授為 true
    const whenEnergized = solver.solve({ MC1: true, MC2: false }, { Y1: true });
    expect(whenEnergized.ok).toBe(true);
    expect(whenEnergized.shortCircuit).toBe(false);
    expect(whenEnergized.plantLoads.PL1).toBe(true);
    expect(whenEnergized.plcInputs.X7).toBe(true);

    // 3. Y1 OFF 時不論 MC1 狀態 PL1 皆為 false
    expect(solver.solve({ MC1: true, MC2: false }, { Y1: false }).plantLoads.PL1).toBe(false);
    expect(solver.solve({ MC1: false, MC2: false }, { Y1: false }).plantLoads.PL1).toBe(false);

    // 4. 交直流線色審核 0 誤報
    expect(analyzeWireColors(netlist, { requireExplicitColor: true })).toHaveLength(0);
    const io = extractIoMapping(netlist);
    expect(io.polarity).toBe('SINK');
    expect(io.plcAcPowered).toBe(true);
  });

  it('§6.2 外部常閉互鎖：MC1 吸合時強制切斷 MC2 線圈，反之亦然', () => {
    const solver = createWiringSolver(buildQ5MinimalNetlist());

    const idle = solver.solve({ MC1: false, MC2: false }, { Y11: true, Y12: true });
    expect(idle.plantLoads.MC1).toBe(true);
    expect(idle.plantLoads.MC2).toBe(true);

    const mc1On = solver.solve({ MC1: true, MC2: false }, { Y11: true, Y12: true });
    expect(mc1On.plantLoads.MC1).toBe(true);
    expect(mc1On.plantLoads.MC2).toBe(false);

    const mc2On = solver.solve({ MC1: false, MC2: true }, { Y11: true, Y12: true });
    expect(mc2On.plantLoads.MC1).toBe(false);
    expect(mc2On.plantLoads.MC2).toBe(true);
  });
});
