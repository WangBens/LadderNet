import { describe, expect, it } from 'vitest';
import {
  astToGrid,
  compileLadderToDsl,
  gridToAst,
  parseLadderCommand,
  PlcVM,
  type LadderProgram,
  type ModbusSlaveDevice,
} from '../src/index.js';

function createMockScaleSlave(
  initialRawValue: number,
  stationId = 1,
  baudRate = 19200,
): { slave: ModbusSlaveDevice; setRaw: (v: number) => void; getWritten: () => Map<number, number> } {
  let raw = initialRawValue;
  const written = new Map<number, number>();
  const slave: ModbusSlaveDevice = {
    stationId,
    baudRate,
    readHoldingRegisters(startAddr: number, count: number): number[] | null {
      if (startAddr === 2306 && count === 2) {
        const low = raw & 0xffff;
        const high = (raw >>> 16) & 0xffff;
        return [low, high];
      }
      if (written.has(startAddr) && count === 1) {
        return [written.get(startAddr)! & 0xffff];
      }
      return null;
    },
    writeSingleRegister(addr: number, value: number): boolean {
      written.set(addr, value & 0xffff);
      return true;
    },
  };
  return {
    slave,
    setRaw(v: number) {
      raw = v;
    },
    getWritten() {
      return written;
    },
  };
}

describe('Phase 6.1: Q4 指令集（Hxxxx、PLS/PLF、DSW、ADPRW、M8011、停電保持與確定性 RTC）', () => {
  it('支援十六進位常數 Hxxxx（MOV / 比較接點 / 直打解析器）與 D8420/D8421 寫入', () => {
    const parsedMov = parseLadderCommand('mov h1091 d8420');
    expect(parsedMov.ok).toBe(true);
    if (parsedMov.ok) {
      expect(parsedMov.normalizedText).toBe('MOV H1091 D8420');
    }

    const parsedDsw = parseLadderCommand('dsw x014 y010 d0 k1');
    expect(parsedDsw.ok).toBe(true);
    if (parsedDsw.ok) {
      expect(parsedDsw.normalizedText).toBe('DSW X14 Y10 D0 K1');
    }

    const parsedAdprw = parseLadderCommand('adprw h1 h3 k2306 h2 d100');
    expect(parsedAdprw.ok).toBe(true);
    if (parsedAdprw.ok) {
      expect(parsedAdprw.normalizedText).toBe('ADPRW H1 H3 K2306 H2 D100');
    }

    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8411' },
          outputs: [
            { output: { type: 'COIL_MOV', s: 'H1091', d: 'D8420' } },
            { output: { type: 'COIL_MOV', s: 'H1', d: 'D8421' } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_CMP', op: '=', s1: 'D8420', s2: 'H1091' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(prog));
    const y = vm.step({}, 20);
    expect(vm.readDataRegister(8420)).toBe(0x1091);
    expect(vm.readDataRegister(8421)).toBe(1);
    expect(y.Y0).toBe(true);
  });

  it('PLS / PLF 上升沿與下降沿單掃描脈波輸出（主母線與 STL Off-Cleanup）', () => {
    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_PLS', operand: 'M100' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_PLF', operand: 'M101' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'M100' },
          outputs: [{ output: { type: 'COIL_INC', op: 'INC', operand: 'D10' } }],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'M101' },
          outputs: [{ output: { type: 'COIL_INC', op: 'INC', operand: 'D11' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(prog));
    vm.step({ X0: false }, 20);
    expect(vm.readDataRegister(10)).toBe(0);
    expect(vm.readDataRegister(11)).toBe(0);

    // 上升沿：M100 僅 ON 一個掃描
    vm.step({ X0: true }, 20);
    expect(vm.getMemorySnapshot().M[100]).toBe(true);
    expect(vm.readDataRegister(10)).toBe(1);

    // 持續按住：M100 回落為 false，D10 不再累加
    vm.step({ X0: true }, 20);
    expect(vm.getMemorySnapshot().M[100]).toBe(false);
    expect(vm.readDataRegister(10)).toBe(1);

    // 下降沿：M101 僅 ON 一個掃描
    vm.step({ X0: false }, 20);
    expect(vm.getMemorySnapshot().M[101]).toBe(true);
    expect(vm.readDataRegister(11)).toBe(1);

    vm.step({ X0: false }, 20);
    expect(vm.getMemorySnapshot().M[101]).toBe(false);
    expect(vm.readDataRegister(11)).toBe(1);
  });

  it('DSW (FNC 72) 讀取 4 位 BCD 指撥數值並檢核外部接線位址匹配', () => {
    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            {
              output: {
                type: 'COIL_DSW',
                inputStart: 'X14',
                strobeStart: 'Y10',
                dest: 'D0',
                groups: 1,
              },
            },
          ],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(prog));
    vm.setDswValue(1234);
    vm.setCommChannelStatus({
      modulePowered: true,
      rs485Connected: true,
      polarityReversed: false,
      dswWired: true,
      dswDataStartX: 'X14',
      dswStrobeStartY: 'Y10',
    });
    vm.step({}, 20);
    expect(vm.readDataRegister(0)).toBe(1234);

    // 實體接線錯誤或未接妥時應歸零
    vm.setCommChannelStatus({
      modulePowered: true,
      rs485Connected: true,
      polarityReversed: false,
      dswWired: false,
      dswDataStartX: null,
      dswStrobeStartY: null,
    });
    vm.step({}, 20);
    expect(vm.readDataRegister(0)).toBe(0);
  });

  it('ADPRW (FNC 276) 透過 M8011 於 20ms 步長週期輪詢 FBs-1HLC5 42307、置位 M8029 並於 RS-485 反接時失敗', () => {
    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8411' },
          outputs: [
            { output: { type: 'COIL_MOV', s: 'H1091', d: 'D8420' } },
            { output: { type: 'COIL_MOV', s: 'H1', d: 'D8421' } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_PULSE_UP', operand: 'M8011' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M20' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'M20' },
          outputs: [
            {
              output: {
                type: 'COIL_ADPRW',
                station: 'H1',
                funcCode: 'H3',
                modbusAddr: 'K2306',
                count: 'H2',
                dest: 'D100',
              },
            },
            { output: { type: 'COIL_MATH', op: 'DIV', is32Bit: true, s1: 'D100', s2: 'K10', d: 'D110' } },
          ],
        },
        {
          rungIndex: 3,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'M20' },
              { type: 'CONTACT_NO', operand: 'M8029' },
            ],
          },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'M21' } },
            { output: { type: 'COIL_RST', operand: 'M20' } },
          ],
        },
        // 額外測試 H6 單暫存器寫入
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            {
              output: {
                type: 'COIL_ADPRW',
                station: 'H1',
                funcCode: 'H6',
                modbusAddr: 'H10',
                count: 'K0',
                dest: 'D50',
              },
            },
          ],
        },
      ],
    };

    const mock = createMockScaleSlave(12340); // 123.4 kg
    const vm = new PlcVM(compileLadderToDsl(prog));
    vm.registerModbusSlave(mock.slave);
    vm.setCommChannelStatus({
      modulePowered: true,
      rs485Connected: true,
      polarityReversed: false,
      dswWired: true,
      dswDataStartX: 'X14',
      dswStrobeStartY: 'Y10',
    });

    // Scan 0：M8011 上升沿觸發，成功讀出 12340 → D110=1234，M21=true 且 M20 自動復位
    vm.step({}, 20);
    expect(vm.readDataRegister(100, true)).toBe(12340);
    expect(vm.readDataRegister(110)).toBe(1234);
    expect(vm.getMemorySnapshot().M[21]).toBe(true);
    expect(vm.getMemorySnapshot().M[20]).toBe(false);

    // 變更重量至 85.0 kg (8500)：經過 2 次 20ms 掃描後 M8011 再次上升沿輪詢更新（驗證無 20ms 混疊）
    mock.setRaw(8500);
    vm.step({}, 20);
    vm.step({}, 20);
    expect(vm.readDataRegister(100, true)).toBe(8500);
    expect(vm.readDataRegister(110)).toBe(850);

    // 測試 H6 單暫存器寫入
    vm.writeDataRegister(50, 777);
    vm.step({ X0: true }, 20);
    expect(mock.getWritten().get(0x10)).toBe(777);
    expect(vm.getMemorySnapshot().M[8029]).toBe(true);

    // RS-485 D+/D- 反接：讀不到新重量且不置位 M8029，M20 無法復位
    mock.setRaw(19990);
    vm.setCommChannelStatus({
      modulePowered: true,
      rs485Connected: false,
      polarityReversed: true,
      dswWired: true,
      dswDataStartX: 'X14',
      dswStrobeStartY: 'Y10',
    });
    vm.step({}, 20);
    vm.step({}, 20);
    expect(vm.readDataRegister(100, true)).toBe(8500);
    expect(vm.getMemorySnapshot().M[20]).toBe(true);
    expect(vm.getMemorySnapshot().M[8029]).toBe(false);
  });

  it('FX3U 停電保持區（M500–M599 / S500–S599 / D200–D511 / T246–T255）＋確定性 RTC（D8013–D8019）與 hardReset()', () => {
    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'M10' } },
            { output: { type: 'COIL_SET', operand: 'M500' } },
            { output: { type: 'COIL_SET', operand: 'S500' } },
            { output: { type: 'COIL_MOV', s: 'K42', d: 'D10' } },
            { output: { type: 'COIL_MOV', s: 'K1234', d: 'D210' } },
            { output: { type: 'COIL_TMR', operand: 'T250', preset: 100 } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [
            { output: { type: 'COIL_MOV', s: 'D8013', d: 'D220' } },
            { output: { type: 'COIL_MOV', s: 'D8014', d: 'D221' } },
            { output: { type: 'COIL_MOV', s: 'D8015', d: 'D222' } },
          ],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(prog));
    // 基準時間為 08:00:00
    vm.step({ X0: true }, 20);
    expect(vm.readDataRegister(222)).toBe(8);
    expect(vm.readDataRegister(221)).toBe(0);
    expect(vm.readDataRegister(220)).toBe(0);

    // 運作 1 秒（50 ticks * 20ms）
    for (let i = 0; i < 50; i += 1) {
      vm.step({ X0: true }, 20);
    }
    expect(vm.getMemorySnapshot().D[8013]).toBe(1);

    // 模擬斷電 10 秒後復電
    vm.powerOff(0);
    vm.powerCycle(10000);
    vm.step({ X0: false }, 20);

    const snap = vm.getMemorySnapshot();
    // 一般區清零
    expect(snap.M[10]).toBeFalsy();
    expect(vm.readDataRegister(10)).toBe(0);
    // 停電保持區完整保留
    expect(snap.M[500]).toBe(true);
    expect(snap.S[500]).toBe(true);
    expect(vm.readDataRegister(210)).toBe(1234);
    expect(snap.T[250]?.accMs).toBeGreaterThanOrEqual(1000);
    // RTC 前進至 08:00:11（D8013 = 11）且於 M8002 首掃描即可讀到最新時間
    expect(vm.readDataRegister(220)).toBe(11);
    expect(vm.readDataRegister(222)).toBe(8);

    // hardReset() 清空含停電保持區與 RTC
    vm.hardReset();
    const clean = vm.getMemorySnapshot();
    expect(clean.M[500]).toBeFalsy();
    expect(clean.S[500]).toBeFalsy();
    expect(vm.readDataRegister(210)).toBe(0);
    expect(clean.D[8013]).toBe(0);
    expect(clean.D[8015]).toBe(8);
  });

  it('5 格 DSW 與 6 格 ADPRW 可於 12 欄自動擴欄柵格完成 astToGrid → gridToAst 零錯誤往返', () => {
    const prog: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          stlState: 'S1',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            {
              output: {
                type: 'COIL_DSW',
                inputStart: 'X14',
                strobeStart: 'Y10',
                dest: 'D0',
                groups: 1,
              },
            },
          ],
        },
        {
          rungIndex: 1,
          stlState: 'S2',
          condition: { type: 'CONTACT_NO', operand: 'M20' },
          outputs: [
            {
              output: {
                type: 'COIL_ADPRW',
                station: 'H1',
                funcCode: 'H3',
                modbusAddr: 'K2306',
                count: 'H2',
                dest: 'D100',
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

    const grid = astToGrid(prog, 12);
    const compiled = gridToAst(grid);
    expect(compiled.ok).toBe(true);
    expect(compiled.errors).toEqual([]);
    expect(compiled.program).toEqual(prog);
  });
});
