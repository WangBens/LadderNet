import { describe, expect, it } from 'vitest';
import {
  compileLadderToDsl,
  HmiRuntimeBridge,
  PlcVM,
  validateHmiConfig,
  type HmiScreenConfig,
  type LadderProgram,
} from '../src/index.js';

function makeValidQ2Hmi(mode: 'PULSE_COUNTER' | 'THREE_BIT_DIRECT'): HmiScreenConfig {
  const texts = Array.from({ length: 14 }, (_, i) => ({
    id: `txt_${i + 1}`,
    kind: 'TEXT' as const,
    text: i === 8 ? '王小明 崗位：001' : `標籤 ${i + 1}`,
    x: 10,
    y: i * 20,
  }));

  return {
    version: 1,
    questionId: 'q2',
    width: 800,
    height: 480,
    candidateName: '王小明',
    stationNo: '001',
    elements: [
      ...texts,
      { id: 'l1', kind: 'BIT_LAMP', targetId: 'PL1', label: 'PL1', device: 'Y11', offColor: 'GREEN', onColor: 'RED', x: 100, y: 100 },
      { id: 'l2', kind: 'BIT_LAMP', targetId: 'PL2', label: 'PL2', device: 'Y12', offColor: 'GREEN', onColor: 'RED', x: 160, y: 100 },
      { id: 'l3', kind: 'BIT_LAMP', targetId: 'PL3', label: 'PL3', device: 'Y13', offColor: 'GREEN', onColor: 'RED', x: 100, y: 160 },
      { id: 'l4', kind: 'BIT_LAMP', targetId: 'PL4', label: 'PL4', device: 'Y14', offColor: 'GREEN', onColor: 'RED', x: 160, y: 160 },
      { id: 'l5', kind: 'BIT_LAMP', targetId: 'PL5', label: 'PL5', device: 'Y15', offColor: 'GREEN', onColor: 'RED', offText: '允許抽水', onText: '缺水', x: 100, y: 40 },
      { id: 'l6', kind: 'BIT_LAMP', targetId: 'PL6', label: 'PL6', device: 'Y16', offColor: 'GREEN', onColor: 'RED', offText: '滿水', onText: '缺水', x: 160, y: 40 },
      { id: 'l7', kind: 'BIT_LAMP', targetId: 'EMS', label: 'EMS', device: 'Y17', offColor: 'GREEN', onColor: 'RED', offText: '未動作', onText: '動作', x: 220, y: 40 },
      { id: 's1', kind: 'BIT_SWITCH', targetId: 'PB1', label: '警報OFF', device: 'M1', mode: 'MOMENTARY', offColor: 'GREEN', onColor: 'RED', x: 300, y: 200 },
      { id: 's2', kind: 'BIT_SWITCH', targetId: 'PB2', label: '手動操作', device: 'M2', mode: 'MOMENTARY', offColor: 'GREEN', onColor: 'RED', x: 380, y: 200 },
      {
        id: 'cos1',
        kind: 'SELECTOR_3POS',
        targetId: 'COS1',
        label: '模式切換',
        positions: ['1', '0', '2'],
        initialPosition: '1',
        binding:
          mode === 'PULSE_COUNTER'
            ? { mode: 'PULSE_COUNTER', pulseDevice: 'M3', cycleOrder: ['1', '0', '2'] }
            : { mode: 'THREE_BIT_DIRECT', devices: { '1': 'M101', '0': 'M100', '2': 'M102' } },
        x: 340,
        y: 120,
      },
    ],
  };
}

describe('Phase 4.1: zero-DOM HMI RuntimeBridge & validateHmiConfig', () => {
  it('validates compliant Q2 HMI (both PULSE_COUNTER & THREE_BIT_DIRECT) and rejects X-bound switches or bad colors', () => {
    expect(validateHmiConfig(makeValidQ2Hmi('PULSE_COUNTER'), 'q2').passed).toBe(true);
    expect(validateHmiConfig(makeValidQ2Hmi('THREE_BIT_DIRECT'), 'q2').passed).toBe(true);

    // 禁止按鈕綁定實體 X 輸入
    const badSwitch = makeValidQ2Hmi('THREE_BIT_DIRECT');
    const pb1 = badSwitch.elements.find((e) => e.id === 's1');
    if (pb1?.kind === 'BIT_SWITCH') pb1.device = 'X1';
    const resX = validateHmiConfig(badSwitch, 'q2');
    expect(resX.passed).toBe(false);
    expect(resX.checks.find((c) => c.id === 'HMI_CHECK_SWITCHES')?.passed).toBe(false);

    // 配色違規（非綠/紅）
    const badColor = makeValidQ2Hmi('PULSE_COUNTER');
    const pl1 = badColor.elements.find((e) => e.id === 'l1');
    if (pl1?.kind === 'BIT_LAMP') pl1.onColor = 'AMBER';
    const resCol = validateHmiConfig(badColor, 'q2');
    expect(resCol.passed).toBe(false);
    expect(resCol.checks.find((c) => c.id === 'HMI_CHECK_COLORS')?.passed).toBe(false);
  });

  it('drives textbook COS1 PULSE_COUNTER (M3 -> C0 -> CMP K1 C0 M10) accurately across 1->2->0 and blocks when unpowered', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_PULSE_UP', operand: 'M3' },
          outputs: [{ output: { type: 'COIL_CNT', operand: 'C0', preset: 3 } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'C0' },
          outputs: [{ output: { type: 'COIL_RST', operand: 'C0' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_CMP', s1: 'K1', s2: 'C0', dest: 'M10' } }],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'M10' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M101' } }],
        },
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'M11' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M100' } }],
        },
        {
          rungIndex: 5,
          condition: { type: 'CONTACT_NO', operand: 'M12' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M102' } }],
        },
        {
          rungIndex: 6,
          condition: { type: 'CONTACT_NO', operand: 'M1' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y11' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    const bridge = new HmiRuntimeBridge(makeValidQ2Hmi('PULSE_COUNTER'));

    const tick = () => {
      bridge.injectToVm(vm);
      vm.step({}, 20);
      return bridge.readSnapshot(vm.getMemorySnapshot());
    };

    // 初始位置 1 -> M101 ON
    tick();
    expect(vm.getMemorySnapshot().M[101]).toBe(true);

    // 直接由位置 1 切到位置 2（需自動發 2 顆脈波）
    bridge.applyAction('SET_SWITCH', 'COS1', '2');
    for (let i = 0; i < 6; i += 1) tick();
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(2);
    expect(vm.getMemorySnapshot().M[102]).toBe(true);
    expect(vm.getMemorySnapshot().M[101]).toBe(false);

    // 再切到位置 0（2 -> 1 -> 0 需 2 顆脈波繞回 1）
    bridge.applyAction('SET_SWITCH', 'COS1', '0');
    for (let i = 0; i < 6; i += 1) tick();
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(1);
    expect(vm.getMemorySnapshot().M[100]).toBe(true);

    // HMI 斷電離線時：所有燈號 OFF 且按 PB1 無效
    bridge.setPowered(false);
    bridge.applyAction('PRESS', 'PB1');
    const offSnap = tick();
    expect(offSnap.powered).toBe(false);
    expect(offSnap.lamps['PL1']?.color).toBe('OFF');
    expect(vm.getMemorySnapshot().Y['Y11']).toBe(false);
  });
});
