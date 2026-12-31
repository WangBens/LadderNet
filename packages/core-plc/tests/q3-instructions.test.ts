import { describe, expect, it } from 'vitest';
import {
  astToGrid,
  compileLadderToDsl,
  gridToAst,
  HmiRuntimeBridge,
  parseLadderCommand,
  PlcVM,
  type HmiScreenConfig,
  type LadderProgram,
} from '../src/index.js';

describe('Phase 5.1 core-plc Q3 ISA、二補數四則運算、雙軸定位與多頁 HMI', () => {
  it('16/32 位元二補數負數讀寫與 DDIV 商／餘數四字組語意（含原點左側負位置）', () => {
    const program: LadderProgram = {
      rungs: [
        // R0: D8350 = -4000 (-20.0 mm) → DDIV D8350 K20 D124 → 商 D124/D125 = -200, 餘數 D126/D127 = 0
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            {
              output: {
                type: 'COIL_MATH',
                op: 'DIV',
                is32Bit: true,
                s1: 'D8350',
                s2: 'K20',
                d: 'D124',
              },
            },
          ],
        },
        // R1: 驗證 MUL 16×16→32-bit（2200 × 20 = 44000 > 32767）存入 D12/D13
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            {
              output: {
                type: 'COIL_MATH',
                op: 'MUL',
                s1: 'D121',
                s2: 'K20',
                d: 'D12',
              },
            },
          ],
        },
        // R2: 驗證 DDIV D300 K60 D10 寫商到 D10/D11 且餘數會寫到 D12/D13（因此順序須先 DDIV 再 MUL）
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            {
              output: {
                type: 'COIL_MATH',
                op: 'DIV',
                is32Bit: true,
                s1: 'D300',
                s2: 'K60',
                d: 'D10',
              },
            },
          ],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    vm.writeDataRegister(8350, -4000, true);
    vm.writeDataRegister(121, 2200, false); // 220.0 mm
    vm.writeDataRegister(300, 120005, true); // ÷ 60 → 商 2000, 餘數 5

    vm.step({ X0: false }, 20);
    // -20.0 mm 無論以 16-bit 或 32-bit 讀取皆精確為 -200
    expect(vm.readDataRegister(124, false)).toBe(-200);
    expect(vm.readDataRegister(124, true)).toBe(-200);
    expect(vm.readDataRegister(126, true)).toBe(0);
    // 44000 以 32-bit 讀取精確無溢位
    expect(vm.readDataRegister(12, true)).toBe(44000);

    // 觸發 X0 後，DDIV D300 K60 D10 確實將餘數 5 寫入 D12/D13（覆寫 MUL 結果）
    vm.step({ X0: true }, 20);
    expect(vm.readDataRegister(10, true)).toBe(2000);
    expect(vm.readDataRegister(12, true)).toBe(5);
  });

  it('接點比較（16/32 位元）、Z0–Z7、INCP、MOVP、DMUL、DSUB、ZRST D 與動態計時器 OUT T11 D136', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X0' },
              { type: 'CONTACT_CMP', op: '<', s1: 'Z0', s2: 'K3' },
            ],
          },
          outputs: [
            { output: { type: 'COIL_INC', op: 'INC', pulse: true, operand: 'Z0' } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_CMP', op: '=', s1: 'Z0', s2: 'K2' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [
            {
              output: {
                type: 'COIL_TMR',
                operand: 'T11',
                preset: 0,
                presetOperand: 'D136',
              },
            },
          ],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'T11' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'X2' },
          outputs: [
            { output: { type: 'COIL_ZRST', start: 'D500', end: 'D510' } },
            { output: { type: 'COIL_RST', operand: 'Z0' } },
          ],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    vm.writeHmiRegister('D136', 5, false); // 0.5 秒 = 500ms
    vm.writeHmiRegister('D505', 999, false);

    // 兩次上升沿讓 Z0: 0 → 1 → 2
    vm.step({ X0: true }, 20);
    expect(vm.getMemorySnapshot().Z?.[0]).toBe(1);
    expect(vm.getMemorySnapshot().Y.Y0).toBe(false);

    vm.step({ X0: false }, 20);
    vm.step({ X0: true }, 20);
    expect(vm.getMemorySnapshot().Z?.[0]).toBe(2);
    expect(vm.getMemorySnapshot().Y.Y0).toBe(true);

    // 動態計時器 T11 D136 = 500ms（25 步 × 20ms）
    for (let i = 0; i < 24; i += 1) {
      vm.step({ X1: true }, 20);
    }
    expect(vm.getMemorySnapshot().Y.Y1).toBe(false);
    vm.step({ X1: true }, 20);
    expect(vm.getMemorySnapshot().Y.Y1).toBe(true);

    // ZRST D500 D510 + RST Z0
    vm.step({ X2: true }, 20);
    expect(vm.readDataRegister(505)).toBe(0);
    expect(vm.getMemorySnapshot().Z?.[0]).toBe(0);
  });

  it('C253 兩相 32 位元高速計數器加減計數、軸二 DDRVA / DDRVI 正反定位與 M8029 當掃描完成脈衝', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_CNT', operand: 'C253', preset: 2147483647 } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            {
              output: {
                type: 'COIL_POS',
                mode: 'DDRVA',
                s1: 'D12',
                s2: 'K2000',
                pulseOut: 'Y1',
                dirOut: 'Y5',
              },
            },
          ],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'M8029' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M50' } }],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M8359' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    vm.step({}, 20);
    vm.feedHscTicks(253, 15);
    vm.feedHscTicks(253, -4);
    expect(vm.getMemorySnapshot().C[253]?.acc).toBe(11);

    // 絕對定位至 +1000 脈波 @ 2000 Hz（每 20ms 送 40 脈波 → 25 步抵達）
    vm.writeDataRegister(12, 1000, true);
    for (let i = 0; i < 24; i += 1) {
      vm.step({ X0: true }, 20);
      expect(vm.getMemorySnapshot().M[8350]).toBe(true);
      expect(vm.getMemorySnapshot().M[50]).toBeFalsy();
    }
    vm.step({ X0: true }, 20);
    expect(vm.readDataRegister(8350, true)).toBe(1000);
    expect(vm.getMemorySnapshot().M[8029]).toBe(true);
    expect(vm.getMemorySnapshot().M[50]).toBe(true);
    expect(vm.getMemorySnapshot().M[8350]).toBe(false);

    // 驅動 X0 放開後 M8029 清除，再反向移動至 +400 脈波，並於途中以 M8359 急停（不發 M8029）
    vm.step({ X0: false }, 20);
    expect(vm.getMemorySnapshot().M[8029]).toBe(false);
    vm.writeDataRegister(12, 400, true);
    vm.step({ X0: true }, 20);
    expect(vm.getAxisTelemetry(2).direction).toBe(-1);
    expect(vm.readDataRegister(8350, true)).toBe(960);
    vm.step({ X0: true, X1: true }, 20);
    expect(vm.getAxisTelemetry(2).busy).toBe(false);
    expect(vm.getMemorySnapshot().M[8029]).toBe(false);
  });

  it('DZRN 兩段減速原點復歸（150 rpm → 觸 DOG 降 10 rpm → 離 DOG 清零 D8350 並發 M8029）', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            {
              output: {
                type: 'COIL_POS',
                mode: 'DZRN',
                s1: 'K5000',
                s2: 'K333',
                dogIn: 'X2',
                pulseOut: 'Y1',
              },
            },
          ],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    vm.writeDataRegister(8350, 5000, true);

    // 高速搜尋階段：5000 Hz × 20ms = -100 pulses/scan
    vm.step({ X0: true, X2: false }, 20);
    expect(vm.getAxisTelemetry(2).freqHz).toBe(5000);
    expect(vm.getAxisTelemetry(2).pulsesDelta).toBe(-100);
    expect(vm.getAxisTelemetry(2).dzrnCreeping).toBe(false);

    // 觸及 DOG 上緣：降速至 333 Hz（~6.66 pulses/scan）
    vm.step({ X0: true, X2: true }, 20);
    expect(vm.getAxisTelemetry(2).freqHz).toBe(333);
    expect(vm.getAxisTelemetry(2).dzrnCreeping).toBe(true);
    expect(vm.getAxisTelemetry(2).pulsesDelta).toBe(-6);

    // 離開 DOG 下緣：立即停止、歸零 D8350 並置位 M8029
    vm.step({ X0: true, X2: false }, 20);
    expect(vm.readDataRegister(8350, true)).toBe(0);
    expect(vm.getAxisTelemetry(2).busy).toBe(false);
    expect(vm.getMemorySnapshot().M[8029]).toBe(true);
  });

  it('3 格比較接點與 5 格定位指令之直打解析與 12 欄自動擴欄 Grid Round-Trip', () => {
    expect(parseLadderCommand('ld= z0 k0').ok).toBe(true);
    expect(parseLadderCommand('ldd<> d510 d520').ok).toBe(true);
    expect(parseLadderCommand('out t11 d136').ok).toBe(true);
    expect(parseLadderCommand('out c253 k2147483647').ok).toBe(true);
    expect(parseLadderCommand('ddiv d8350 k20 d124').ok).toBe(true);
    expect(parseLadderCommand('ddrva d12 d10 y1 y5').ok).toBe(true);
    expect(parseLadderCommand('dzrn k5000 k333 x2 y1').ok).toBe(true);

    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          stlState: 'S5',
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X6' },
              { type: 'CONTACT_NO', operand: 'X7' },
              { type: 'CONTACT_CMP', op: '<>', is32Bit: true, s1: 'D540', s2: 'K0' },
            ],
          },
          outputs: [
            {
              output: {
                type: 'COIL_POS',
                mode: 'DDRVI',
                s1: 'D540',
                s2: 'K50000',
                pulseOut: 'Y1',
                dirOut: 'Y5',
              },
            },
          ],
        },
        {
          rungIndex: 1,
          stlState: 'S30',
          condition: null,
          outputs: [
            {
              output: {
                type: 'COIL_POS',
                mode: 'DZRN',
                s1: 'K5000',
                s2: 'K333',
                dogIn: 'X2',
                pulseOut: 'Y1',
              },
            },
          ],
        },
        {
          rungIndex: 2,
          isRet: true,
          condition: null,
          outputs: [],
        },
      ],
    };

    const grid = astToGrid(prog);
    // R0 需要 STL(2) + X6(1) + X7(1) + D<>(3) + DDRVI(5) = 12 欄
    expect(grid.rungs[0]?.cols).toBe(12);
    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toHaveLength(0);
    expect(compiled.program?.rungs).toHaveLength(3);
  });

  it('零 DOM 多頁 HMI 契約：數值讀寫、小數格式化、displayMap、閃爍位元與跨頁警報彈窗', () => {
    const hmiCfg: HmiScreenConfig = {
      version: 1,
      questionId: 'q3',
      width: 800,
      height: 480,
      candidateName: '測試員',
      stationNo: '03',
      pages: [
        { id: 'jog_setup', title: '寸動設定畫面' },
        { id: 'pos_setup', title: '位置設定畫面' },
      ],
      alarms: [
        { id: 'ALM_LSL', bit: 'M350', message: '行程超出左極限', severity: 'ALARM' },
        { id: 'ALM_EMS', bit: 'M354', message: '緊急停機', severity: 'ALARM' },
      ],
      elements: [
        {
          id: 'el_jog_rpm',
          kind: 'NUMERIC_INPUT',
          pageId: 'jog_setup',
          targetId: 'JOG_RPM',
          label: '寸動速度',
          register: 'D100',
          unit: 'rpm',
          min: 10,
          max: 300,
          x: 100,
          y: 100,
        },
        {
          id: 'el_jog_khz',
          kind: 'NUMERIC_DISPLAY',
          pageId: 'jog_setup',
          targetId: 'JOG_KHZ',
          label: '寸動頻率',
          register: 'D104',
          is32Bit: true,
          decimals: 3,
          unit: 'kHz',
          x: 300,
          y: 100,
        },
        {
          id: 'el_mode',
          kind: 'NUMERIC_DISPLAY',
          targetId: 'MODE_TEXT',
          label: '模式',
          register: 'D109',
          displayMap: { 0: '單步運轉', 1: '連續運轉', 2: '定點設定' },
          x: 560,
          y: 20,
        },
        {
          id: 'el_pos_a',
          kind: 'NUMERIC_DISPLAY',
          pageId: 'pos_setup',
          targetId: 'POS_A',
          label: 'A 點',
          register: 'D120',
          decimals: 1,
          unit: 'mm',
          blinkBit: 'M190',
          x: 100,
          y: 200,
        },
        {
          id: 'el_go_pos',
          kind: 'PAGE_SWITCH',
          pageId: 'jog_setup',
          targetId: 'GO_POS_PAGE',
          label: '位置設定畫面',
          targetPageId: 'pos_setup',
          x: 600,
          y: 400,
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl({ rungs: [] }));
    const hmi = new HmiRuntimeBridge(hmiCfg);

    expect(hmi.getActivePageId()).toBe('jog_setup');
    hmi.applyAction('PRESS', 'GO_POS_PAGE');
    expect(hmi.getActivePageId()).toBe('pos_setup');

    hmi.applyAction('SET_REGISTER', 'JOG_RPM', 75);
    hmi.injectToVm(vm);
    expect(vm.readDataRegister(100)).toBe(75);

    // 寫入 Hz = 2500 → 顯示 2.500 kHz；模式 = 2 → 定點設定；M190 & M354 ON
    vm.writeDataRegister(104, 2500, true);
    vm.writeDataRegister(109, 2, false);
    vm.writeHmiBit('M190', true);
    vm.writeHmiBit('M354', true);
    vm.step({}, 20);

    const snap = hmi.readSnapshot(vm.getMemorySnapshot());
    expect(snap.numerics?.JOG_KHZ?.formattedText).toBe('2.500 kHz');
    expect(snap.numerics?.MODE_TEXT?.formattedText).toBe('定點設定');
    expect(snap.numerics?.POS_A?.blinking).toBe(true);
    expect(snap.alarms?.find((a) => a.id === 'ALM_EMS')?.active).toBe(true);
    expect(snap.alarms?.find((a) => a.id === 'ALM_LSL')?.active).toBe(false);

    // 嚴禁 HMI 寫入系統定位暫存器 D8350
    expect(() => vm.writeHmiRegister('D8350', 100, true)).toThrow();
  });

  it('跨 STL 定位完成轉移（STL S10 → S11）於本掃描尾端清除 M8029，排在前面的並行 STL S5 下一掃描讀到必為 false', () => {
    const program: LadderProgram = {
      rungs: [
        // 開機同時啟動並行 STL S5（排在前面）與 STL S10（排在後面）
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'S5' } },
            { output: { type: 'COIL_SET', operand: 'S10' } },
          ],
        },
        // 排在前面的並行 STL S5：若讀到殘留 M8029 就會誤觸發 M500
        {
          rungIndex: 1,
          stlState: 'S5',
          condition: { type: 'CONTACT_NO', operand: 'M8029' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M500' } }],
        },
        // 排在後面的 STL S10：單掃描完成 DDRVI（40 pulses @ 2000Hz / 20ms）並以 M8029 轉移 S11
        {
          rungIndex: 2,
          stlState: 'S10',
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            {
              output: {
                type: 'COIL_POS',
                mode: 'DDRVI',
                s1: 'K40',
                s2: 'K2000',
                pulseOut: 'Y1',
                dirOut: 'Y5',
              },
            },
          ],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'M8029' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S11' } }],
        },
        {
          rungIndex: 4,
          stlState: 'S11',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M501' } }],
        },
        {
          rungIndex: 5,
          isRet: true,
          condition: null,
          outputs: [],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    // Scan 1：M8002 同時啟用 S5 與 S10，S10 在本掃描完成定位並轉入 S11（離開 S10 時 S10 失能）
    vm.step({ X0: true }, 20);
    const snap1 = vm.getMemorySnapshot();
    expect(snap1.S[5]).toBe(true);
    expect(snap1.S[10]).toBe(false);
    expect(snap1.S[11]).toBe(true);
    // 本掃描尾端因 S10 已失能，M8029 必須已清除
    expect(snap1.M[8029]).toBe(false);
    expect(snap1.M[500]).toBeFalsy();

    // Scan 2：排在前面的 STL S5 執行時，看到的 M8029 必為 false（絕不可誤觸發 M500）
    vm.step({ X0: true }, 20);
    const snap2 = vm.getMemorySnapshot();
    expect(snap2.M[8029]).toBe(false);
    expect(snap2.M[500]).toBeFalsy();
    expect(snap2.M[501]).toBe(true);
  });

  it('setRtcClock() 支援設定任意虛擬起始時分秒，並於 powerCycle 跨分跨時精確遞增', () => {
    const vm = new PlcVM(compileLadderToDsl({ rungs: [] }));
    vm.setRtcClock(10, 59, 42);
    expect(vm.readDataRegister(8015)).toBe(10);
    expect(vm.readDataRegister(8014)).toBe(59);
    expect(vm.readDataRegister(8013)).toBe(42);

    // 推進 16s → 10:59:58
    for (let i = 0; i <= 800; i += 1) {
      vm.step({}, 20);
    }
    expect(vm.readDataRegister(8015)).toBe(10);
    expect(vm.readDataRegister(8014)).toBe(59);
    expect(vm.readDataRegister(8013)).toBe(58);

    // 斷電 3s → 11:00:01（同時跨分與跨時）
    vm.powerCycle(3000);
    expect(vm.readDataRegister(8015)).toBe(11);
    expect(vm.readDataRegister(8014)).toBe(0);
    expect(vm.readDataRegister(8013)).toBe(1);
  });
});
