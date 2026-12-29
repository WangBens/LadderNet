import { solveWiring, type Netlist } from '@laddernet/core-wiring';
import { describe, expect, it } from 'vitest';
import { Q3PlantModel } from '../src/index.js';

function createMinimalQ3Netlist(opts?: {
  omitOpc?: boolean;
  omitSg?: boolean;
  lslDarkOn?: boolean;
  axis1?: boolean;
  occupyX5?: boolean;
}): Netlist {
  const pulseY = opts?.axis1 ? 'Y0' : 'Y1';
  const dirY = opts?.axis1 ? 'Y4' : 'Y5';
  const nodes: Netlist['nodes'] = [
    { id: 'ac_l', type: 'POWER_AC_L' },
    { id: 'ac_n', type: 'POWER_AC_N' },
    { id: 'plc_l', type: 'PLC_AC_L' },
    { id: 'plc_n', type: 'PLC_AC_N' },
    { id: 'psu_l', type: 'PSU_AC_L' },
    { id: 'psu_n', type: 'PSU_AC_N' },
    { id: 'psu_pos', type: 'PSU_DC_POS' },
    { id: 'psu_gnd', type: 'PSU_DC_GND' },
    { id: 'plc_ss', type: 'PLC_SS' },
    { id: 'x2', type: 'PLC_IN', address: 'X2' },
    { id: 'x3', type: 'PLC_IN', address: 'X3' },
    { id: 'x4', type: 'PLC_IN', address: 'X4' },
    { id: 'x5', type: 'PLC_IN', address: 'X5' },
    { id: 'x6', type: 'PLC_IN', address: 'X6' },
    { id: 'x7', type: 'PLC_IN', address: 'X7' },
    { id: 'x10', type: 'PLC_IN', address: 'X10' },
    { id: 'com1', type: 'PLC_COM', comGroup: 'COM1' },
    { id: 'com3', type: 'PLC_COM', comGroup: 'COM3' },
    { id: 'y_p', type: 'PLC_OUT', address: pulseY, comGroup: 'COM1' },
    { id: 'y_d', type: 'PLC_OUT', address: dirY, comGroup: 'COM1' },
    { id: 'y10', type: 'PLC_OUT', address: 'Y10', comGroup: 'COM3' },
    { id: 'y13', type: 'PLC_OUT', address: 'Y13', comGroup: 'COM3' },
    { id: 'mc1_a', type: 'LOAD_PIN', componentId: 'MC1', pin: 'A' },
    { id: 'mc1_b', type: 'LOAD_PIN', componentId: 'MC1', pin: 'B' },
    { id: 'sv_opc', type: 'SERVO_OPC' },
    { id: 'sv_sg', type: 'SERVO_SG' },
    { id: 'sv_pp', type: 'SERVO_PP' },
    { id: 'sv_np', type: 'SERVO_NP' },
    { id: 'sv_son', type: 'SERVO_SON' },
    { id: 'sv_rdy', type: 'SERVO_RDY' },
    { id: 'dog_vp', type: 'SENSOR_VPOS', componentId: 'DOG' },
    { id: 'dog_vn', type: 'SENSOR_VNEG', componentId: 'DOG' },
    { id: 'dog_l', type: 'SENSOR_L', componentId: 'DOG' },
    { id: 'dog_out', type: 'SENSOR_OUT', componentId: 'DOG' },
    { id: 'lsl_vp', type: 'SENSOR_VPOS', componentId: 'LSL' },
    { id: 'lsl_vn', type: 'SENSOR_VNEG', componentId: 'LSL' },
    { id: 'lsl_l', type: 'SENSOR_L', componentId: 'LSL' },
    { id: 'lsl_out', type: 'SENSOR_OUT', componentId: 'LSL' },
    { id: 'lsr_vp', type: 'SENSOR_VPOS', componentId: 'LSR' },
    { id: 'lsr_vn', type: 'SENSOR_VNEG', componentId: 'LSR' },
    { id: 'lsr_l', type: 'SENSOR_L', componentId: 'LSR' },
    { id: 'lsr_out', type: 'SENSOR_OUT', componentId: 'LSR' },
    { id: 'mpg_vp', type: 'MPG_VPOS' },
    { id: 'mpg_vn', type: 'MPG_VNEG' },
    { id: 'mpg_a', type: 'MPG_A' },
    { id: 'mpg_b', type: 'MPG_B' },
  ];

  const edges: Netlist['edges'] = [
    { id: 'e1', from: 'ac_l', to: 'plc_l', wireColor: 'AC_YELLOW' },
    { id: 'e2', from: 'ac_n', to: 'plc_n', wireColor: 'AC_YELLOW' },
    { id: 'e3', from: 'ac_l', to: 'psu_l', wireColor: 'AC_YELLOW' },
    { id: 'e4', from: 'ac_n', to: 'psu_n', wireColor: 'AC_YELLOW' },
    { id: 'e5', from: 'psu_pos', to: 'plc_ss', wireColor: 'DC_BLUE' },
    { id: 'e6', from: 'psu_gnd', to: 'com1', wireColor: 'DC_BLUE' },
    { id: 'e7', from: 'psu_gnd', to: 'com3', wireColor: 'DC_BLUE' },
    { id: 'e8', from: 'psu_pos', to: 'mc1_a', wireColor: 'DC_BLUE' },
    { id: 'e9', from: 'y13', to: 'mc1_b', wireColor: 'DC_BLUE' },
    { id: 'e10', from: 'y_p', to: 'sv_pp', wireColor: 'DC_BLUE' },
    { id: 'e11', from: 'y_d', to: 'sv_np', wireColor: 'DC_BLUE' },
    { id: 'e12', from: 'y10', to: 'sv_son', wireColor: 'DC_BLUE' },
    { id: 'e13', from: 'sv_rdy', to: 'x10', wireColor: 'DC_BLUE' },
    { id: 'e14', from: 'psu_pos', to: 'dog_vp', wireColor: 'DC_BLUE' },
    { id: 'e15', from: 'psu_gnd', to: 'dog_vn', wireColor: 'DC_BLUE' },
    { id: 'e16', from: 'dog_out', to: 'x2', wireColor: 'DC_BLUE' },
    { id: 'e17', from: 'psu_pos', to: 'lsl_vp', wireColor: 'DC_BLUE' },
    { id: 'e18', from: 'psu_gnd', to: 'lsl_vn', wireColor: 'DC_BLUE' },
    { id: 'e19', from: 'lsl_out', to: 'x6', wireColor: 'DC_BLUE' },
    { id: 'e20', from: 'psu_pos', to: 'lsr_vp', wireColor: 'DC_BLUE' },
    { id: 'e21', from: 'psu_gnd', to: 'lsr_vn', wireColor: 'DC_BLUE' },
    { id: 'e22', from: 'lsr_l', to: 'psu_pos', wireColor: 'DC_BLUE' },
    { id: 'e23', from: 'lsr_out', to: 'x7', wireColor: 'DC_BLUE' },
    { id: 'e24', from: 'psu_pos', to: 'mpg_vp', wireColor: 'DC_BLUE' },
    { id: 'e25', from: 'psu_gnd', to: 'mpg_vn', wireColor: 'DC_BLUE' },
    { id: 'e26', from: 'mpg_a', to: 'x3', wireColor: 'DC_BLUE' },
    { id: 'e27', from: 'mpg_b', to: 'x4', wireColor: 'DC_BLUE' },
  ];

  if (!opts?.omitOpc) {
    edges.push({ id: 'e_opc', from: 'psu_pos', to: 'sv_opc', wireColor: 'DC_BLUE' });
  }
  if (!opts?.omitSg) {
    edges.push({ id: 'e_sg', from: 'psu_gnd', to: 'sv_sg', wireColor: 'DC_BLUE' });
  }
  if (!opts?.lslDarkOn) {
    edges.push({ id: 'e_lsl_l', from: 'lsl_l', to: 'psu_pos', wireColor: 'DC_BLUE' });
  }
  if (opts?.occupyX5) {
    edges.push({ id: 'e_x5', from: 'psu_gnd', to: 'x5', wireColor: 'DC_BLUE' });
  }

  return { nodes, edges };
}

describe('Phase 5.1 Q3PlantModel 與 core-wiring 伺服 CN1／光電／MPG 物理閉迴路', () => {
  it('正常軸二與軸一接線：0.005 mm/pulse 位移換算、DOG/LSL/LSR 感測區間與 Light-ON/Dark-ON 分流', () => {
    const plant = new Q3PlantModel(50.0);
    const netAxis2 = createMinimalQ3Netlist();

    // Y13 (MC1) + Y10 (SON) ON → 伺服備妥 RDY = true → X10 = true
    const w1 = solveWiring(netAxis2, plant.getPhysicalInputs(), { Y10: true, Y13: true });
    expect(w1.ok).toBe(true);
    expect(w1.plantLoads.MC1).toBe(true);
    expect(w1.servoChannel?.pulseAxis).toBe(2);
    expect(w1.servoChannel?.opcPowered).toBe(true);
    expect(w1.servoChannel?.sgGrounded).toBe(true);
    expect(w1.servoChannel?.sonEnergized).toBe(true);
    expect(w1.servoChannel?.mpgPowered).toBe(true);
    expect(w1.servoChannel?.sensorModes.DOG).toBe('DARK_ON_NO');
    expect(w1.servoChannel?.sensorModes.LSL).toBe('LIGHT_ON_NC');
    expect(w1.servoChannel?.sensorModes.LSR).toBe('LIGHT_ON_NC');
    expect(w1.plcInputs.X2).toBe(false); // 50mm 不在 DOG (0..4mm)
    expect(w1.plcInputs.X6).toBe(true);  // Light-ON NC 正常導通
    expect(w1.plcInputs.X7).toBe(true);

    // 同步伺服備妥並送出 2000 脈波 (= +10.0 mm) @ 4000 Hz (120 rpm)
    plant.stepServoMotion(
      w1.plantLoads,
      {
        opcPowered: w1.servoChannel!.opcPowered,
        sgGrounded: w1.servoChannel!.sgGrounded,
        sonEnergized: w1.servoChannel!.sonEnergized,
        pulseWired: w1.servoChannel!.pulseWired,
        dirWired: w1.servoChannel!.dirWired,
        pulsesDelta: 2000,
        freqHz: 4000,
      },
      20,
    );
    expect(plant.getSnapshot().slide.servoReady).toBe(true);
    expect(plant.getSnapshot().slide.positionMm).toBeCloseTo(60.0, 3);
    expect(plant.getSnapshot().slide.rpm).toBeCloseTo(120, 1);
    expect(plant.getSnapshot().slide.direction).toBe('RIGHT');

    // 回授 RDY=true 後 X10 導通
    const wRdy = solveWiring(netAxis2, plant.getPhysicalInputs(), { Y10: true, Y13: true });
    expect(wRdy.plcInputs.X10).toBe(true);

    // 軸一（Y0/Y4）自動辨識
    const netAxis1 = createMinimalQ3Netlist({ axis1: true });
    const wA1 = solveWiring(netAxis1, plant.getPhysicalInputs(), { Y10: true, Y13: true });
    expect(wA1.servoChannel?.pulseAxis).toBe(1);
    expect(wA1.servoChannel?.pulseWired).toBe(true);
    expect(wA1.servoChannel?.dirWired).toBe(true);

    // DOG / LSL / LSR 實體位置感測驗證
    plant.applyAction('SET_SLIDE_POS', 'SLIDE', 2.0);
    expect(solveWiring(netAxis2, plant.getPhysicalInputs(), {}).plcInputs.X2).toBe(true);
    plant.applyAction('SET_SLIDE_POS', 'SLIDE', -20.5);
    expect(solveWiring(netAxis2, plant.getPhysicalInputs(), {}).plcInputs.X6).toBe(false);
    plant.applyAction('SET_SLIDE_POS', 'SLIDE', 320.5);
    expect(solveWiring(netAxis2, plant.getPhysicalInputs(), {}).plcInputs.X7).toBe(false);
  });

  it('故障現象精準重現：OPC 斷線滑台不動、SG 斷線 RDY 恆 OFF、LSL 未接 L→V+ 變 NO、X5 佔用衝突', () => {
    const plant = new Q3PlantModel(50.0);

    // 1. OPC 斷線：RDY 仍可 ON，但送脈波時實體滑台拒絕移動
    const netNoOpc = createMinimalQ3Netlist({ omitOpc: true });
    const wNoOpc = solveWiring(netNoOpc, plant.getPhysicalInputs(), { Y10: true, Y13: true });
    expect(wNoOpc.servoChannel?.opcPowered).toBe(false);
    plant.stepServoMotion(
      wNoOpc.plantLoads,
      {
        opcPowered: false,
        sgGrounded: true,
        sonEnergized: true,
        pulseWired: true,
        dirWired: true,
        pulsesDelta: 2000,
        freqHz: 4000,
      },
      20,
    );
    expect(plant.getSnapshot().slide.positionMm).toBeCloseTo(50.0, 3);
    expect(plant.getSnapshot().slide.direction).toBe('STOP');

    // 2. SG 斷線：SON 無法激磁且 RDY 恆 OFF
    const netNoSg = createMinimalQ3Netlist({ omitSg: true });
    const wNoSg = solveWiring(netNoSg, plant.getPhysicalInputs(), { Y10: true, Y13: true });
    expect(wNoSg.servoChannel?.sgGrounded).toBe(false);
    expect(wNoSg.servoChannel?.sonEnergized).toBe(false);
    plant.syncContactorFeedback(wNoSg.plantLoads, wNoSg.servoChannel);
    expect(plant.getSnapshot().slide.servoReady).toBe(false);
    expect(solveWiring(netNoSg, plant.getPhysicalInputs(), { Y10: true, Y13: true }).plcInputs.X10).toBe(false);

    // 3. LSL 未將 L 接至 V+ → 退化為 Dark-ON NO（正常狀態 X6 為 false！）
    const netDarkLsl = createMinimalQ3Netlist({ lslDarkOn: true });
    const wDark = solveWiring(netDarkLsl, plant.getPhysicalInputs(), {});
    expect(wDark.servoChannel?.sensorModes.LSL).toBe('DARK_ON_NO');
    expect(wDark.plcInputs.X6).toBe(false);

    // 4. 佔用 X5 觸發 MPG_X5_CONFLICT
    const netX5 = createMinimalQ3Netlist({ occupyX5: true });
    const wX5 = solveWiring(netX5, plant.getPhysicalInputs(), {});
    expect(wX5.ok).toBe(false);
    expect(wX5.diagnostics.some((d) => d.code === 'MPG_X5_CONFLICT')).toBe(true);
  });
});
