import { describe, expect, it } from 'vitest';
import { astToGrid } from '../src/ast-to-grid.js';
import { compileLadderToDsl } from '../src/compiler.js';
import { evaluateGridPowerFlow } from '../src/grid-monitor.js';
import {
  InvalidAddressError,
  VmRuntimeError,
  type LadderProgram,
  type PlcInstruction,
} from '../src/types.js';
import { PlcVM } from '../src/vm.js';

describe('core-plc PlcVM execution semantics', () => {
  it('supports traditional self-holding and forward/reverse interlock logic', () => {
    // Rung 0: (X0 OR Y0) AND !X2 AND !Y1 -> OUT Y0 (FWD)
    // Rung 1: (X1 OR Y1) AND !X2 AND !Y0 -> OUT Y1 (REV)
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X0' },
                  { type: 'CONTACT_NO', operand: 'Y0' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X2' },
              { type: 'CONTACT_NC', operand: 'Y1' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          condition: {
            type: 'SERIES',
            children: [
              {
                type: 'PARALLEL',
                children: [
                  { type: 'CONTACT_NO', operand: 'X1' },
                  { type: 'CONTACT_NO', operand: 'Y1' },
                ],
              },
              { type: 'CONTACT_NC', operand: 'X2' },
              { type: 'CONTACT_NC', operand: 'Y0' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // 按下 X0 啟動正轉
    expect(vm.step({ X0: true, X1: false, X2: false }, 20)).toEqual({ Y0: true, Y1: false });
    // 放開 X0，Y0 應自保持
    expect(vm.step({ X0: false, X1: false, X2: false }, 20)).toEqual({ Y0: true, Y1: false });
    // 正轉中按下反轉 X1，因互鎖 (!Y0) Y1 不可導通
    expect(vm.step({ X0: false, X1: true, X2: false }, 20)).toEqual({ Y0: true, Y1: false });
    // 按下停止 X2，解除自保持
    expect(vm.step({ X0: false, X1: false, X2: true }, 20)).toEqual({ Y0: false, Y1: false });
    // 停止後再按 X1 啟動反轉
    expect(vm.step({ X0: false, X1: true, X2: false }, 20)).toEqual({ Y0: false, Y1: true });
    expect(vm.step({ X0: false, X1: false, X2: false }, 20)).toEqual({ Y0: false, Y1: true });
  });

  it('implements double-coil last-write-wins semantics', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    // X0=true 使前一條寫 Y0=true，但後一條 X1=false 覆寫為 false
    expect(vm.step({ X0: true, X1: false }, 20).Y0).toBe(false);
    // 後一條 X1=true 覆寫為 true
    expect(vm.step({ X0: false, X1: true }, 20).Y0).toBe(true);
  });

  it('executes single-scan pulse instructions (PLS, PLF, LDP, LDF, ANDP, ANDF, ORP, ORF)', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_PLS', operand: 'M0' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_PLF', operand: 'M1' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_PULSE_UP', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_PULSE_DOWN', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
        {
          rungIndex: 4,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X1' },
              { type: 'CONTACT_PULSE_UP', operand: 'X2' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y2' } }],
        },
        {
          rungIndex: 5,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X1' },
              { type: 'CONTACT_PULSE_DOWN', operand: 'X2' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y3' } }],
        },
        {
          rungIndex: 6,
          condition: {
            type: 'PARALLEL',
            children: [
              { type: 'CONTACT_NO', operand: 'X3' },
              { type: 'CONTACT_PULSE_UP', operand: 'X4' },
              { type: 'CONTACT_PULSE_DOWN', operand: 'X5' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y4' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // Scan 0: X0/X2/X4 上升沿 -> M0=true, Y0=true, Y2=true, Y4=true; X5=true 為之後下降沿做準備
    let out = vm.step({ X0: true, X1: true, X2: true, X3: false, X4: true, X5: true }, 20);
    let mem = vm.getMemorySnapshot();
    expect(mem.M[0]).toBe(true);
    expect(mem.M[1]).toBe(false);
    expect(out.Y0).toBe(true);
    expect(out.Y1).toBe(false);
    expect(out.Y2).toBe(true);
    expect(out.Y3).toBe(false);
    expect(out.Y4).toBe(true);

    // Scan 1: 持續為 true -> 上升沿單週期脈波立刻歸 false
    out = vm.step({ X0: true, X1: true, X2: true, X3: false, X4: true, X5: true }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.M[0]).toBe(false);
    expect(mem.M[1]).toBe(false);
    expect(out.Y0).toBe(false);
    expect(out.Y1).toBe(false);
    expect(out.Y2).toBe(false);
    expect(out.Y3).toBe(false);
    expect(out.Y4).toBe(false);

    // Scan 2: X0/X2/X5 下降沿 -> M1=true, Y1=true, Y3(ANDF)=true, Y4(ORF)=true
    out = vm.step({ X0: false, X1: true, X2: false, X3: false, X4: true, X5: false }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.M[0]).toBe(false);
    expect(mem.M[1]).toBe(true);
    expect(out.Y0).toBe(false);
    expect(out.Y1).toBe(true);
    expect(out.Y3).toBe(true);
    expect(out.Y4).toBe(true);

    // Scan 3: 持續為 false -> 下降沿脈波歸 false
    out = vm.step({ X0: false, X1: true, X2: false, X3: false, X4: false, X5: false }, 20);
    mem = vm.getMemorySnapshot();
    expect(mem.M[1]).toBe(false);
    expect(out.Y1).toBe(false);
    expect(out.Y3).toBe(false);
    expect(out.Y4).toBe(false);
  });

  it('implements TMR reset-on-power-loss, full timeout, and immediate done on K0', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_TMR', operand: 'T0', preset: 10 } }], // 1000ms
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'T0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [{ output: { type: 'COIL_TMR', operand: 'T1', preset: 0 } }], // K0
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'T1' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // TMR K0 通電當週期立即 done = true
    const first = vm.step({ X0: true, X1: true }, 20);
    expect(first.Y1).toBe(true);
    expect(vm.getMemorySnapshot().T[1]?.done).toBe(true);

    // T0 累加到 600ms（已跑 1 次 20ms，再跑 29 次）
    for (let i = 0; i < 29; i += 1) {
      vm.step({ X0: true, X1: false }, 20);
    }
    expect(vm.getMemorySnapshot().T[0]?.accMs).toBe(600);
    expect(vm.getMemorySnapshot().T[0]?.done).toBe(false);

    // 條件斷開：立即歸零且 done=false
    vm.step({ X0: false, X1: false }, 20);
    expect(vm.getMemorySnapshot().T[0]?.accMs).toBe(0);
    expect(vm.getMemorySnapshot().T[0]?.done).toBe(false);

    // 重新持續通電 49 次（980ms）仍未導通，第 50 次（1000ms）導通
    for (let i = 0; i < 49; i += 1) {
      const res = vm.step({ X0: true, X1: false }, 20);
      expect(res.Y0).toBe(false);
    }
    const doneRes = vm.step({ X0: true, X1: false }, 20);
    expect(doneRes.Y0).toBe(true);
    expect(vm.getMemorySnapshot().T[0]?.accMs).toBe(1000);
    expect(vm.getMemorySnapshot().T[0]?.done).toBe(true);
  });

  it('implements CNT rising-edge counting, hold-on-power-loss, and RST clearing', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_CNT', operand: 'C0', preset: 3 } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [{ output: { type: 'COIL_RST', operand: 'C0' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'C0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // 第 1 次上升沿，且持續按住不重複計數
    vm.step({ X0: true, X1: false }, 20);
    vm.step({ X0: true, X1: false }, 20);
    vm.step({ X0: true, X1: false }, 20);
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(1);
    expect(vm.getMemorySnapshot().C[0]?.done).toBe(false);

    // 放開再按第 2 次
    vm.step({ X0: false, X1: false }, 20);
    vm.step({ X0: true, X1: false }, 20);
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(2);
    expect(vm.getMemorySnapshot().C[0]?.done).toBe(false);

    // 放開再按第 3 次 -> done = true
    vm.step({ X0: false, X1: false }, 20);
    let out = vm.step({ X0: true, X1: false }, 20);
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(3);
    expect(out.Y0).toBe(true);

    // 條件斷開仍須保持導通
    out = vm.step({ X0: false, X1: false }, 20);
    expect(out.Y0).toBe(true);

    // RST C0 歸零
    out = vm.step({ X0: false, X1: true }, 20);
    expect(vm.getMemorySnapshot().C[0]?.acc).toBe(0);
    expect(vm.getMemorySnapshot().C[0]?.done).toBe(false);
    expect(out.Y0).toBe(false);
  });

  it('maintains special relays (M8000, M8002, M8013) and executes INV, ALTP, ZRST, MPS/MRD/MPP', () => {
    const program: LadderProgram = {
      rungs: [
        // M8002 僅首週期 SET M0
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'M0' } }],
        },
        // M8013 1Hz 方波 -> Y0
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M8013' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        // X0 單鍵交替 ALTP Y1
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_ALTP', operand: 'Y1' } }],
        },
        // X1 -> INV -> Y2
        {
          rungIndex: 3,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X1' },
              { type: 'INV' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y2' } }],
        },
        // 單一 Rung 多分支輸出（MPS/MRD/MPP）不互相干擾
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'X2' },
          outputs: [
            {
              condition: { type: 'CONTACT_NO', operand: 'X3' },
              output: { type: 'COIL_SET', operand: 'Y7' },
            },
            {
              output: { type: 'COIL_SET', operand: 'Y10' },
            },
            {
              condition: { type: 'CONTACT_NC', operand: 'X3' },
              output: { type: 'COIL_SET', operand: 'Y11' },
            },
          ],
        },
        // X4 -> ZRST Y7 Y11（測試跨八進位區間 Y7, Y10, Y11 清除）
        {
          rungIndex: 5,
          condition: { type: 'CONTACT_NO', operand: 'X4' },
          outputs: [{ output: { type: 'COIL_ZRST', start: 'Y7', end: 'Y11' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // Scan 0 (t = 0ms): M8000=true, M8002=true, M8013=true, INV(false)=true
    let out = vm.step({ X0: true, X1: false, X2: true, X3: true, X4: false }, 500);
    let mem = vm.getMemorySnapshot();
    expect(mem.M[8000]).toBe(true);
    expect(mem.M[8002]).toBe(true);
    expect(mem.M[0]).toBe(true);
    expect(out.Y0).toBe(true);   // M8013 @ 0ms
    expect(out.Y1).toBe(true);   // ALTP toggle 1 -> ON
    expect(out.Y2).toBe(true);   // INV(X1=false)
    // Multi-output branch isolation: X2=true, X3=true -> Y7=true, Y10=true, Y11=false
    expect(out.Y7).toBe(true);
    expect(out.Y10).toBe(true);
    expect(out.Y11).toBe(false);

    // Scan 1 (t = 500ms): M8002=false, M8013=false; X0 維持 true 不再反轉; X3=false -> Y11=true
    out = vm.step({ X0: true, X1: true, X2: true, X3: false, X4: false }, 500);
    mem = vm.getMemorySnapshot();
    expect(mem.M[8002]).toBe(false);
    expect(out.Y0).toBe(false);  // M8013 @ 500ms
    expect(out.Y1).toBe(true);   // ALTP 尚未再次上升沿
    expect(out.Y2).toBe(false);  // INV(X1=true)
    expect(out.Y11).toBe(true);

    // Scan 2 (t = 1000ms): M8013=true; 放開 X0 後再按 X0 -> ALTP 切回 false; X4=true -> ZRST Y7..Y11
    vm.step({ X0: false, X1: false, X2: false, X3: false, X4: false }, 250);
    out = vm.step({ X0: true, X1: false, X2: false, X3: false, X4: true }, 250);
    expect(out.Y0).toBe(true);   // M8013 @ 1000ms
    expect(out.Y1).toBe(false);  // ALTP toggle 2 -> OFF
    expect(out.Y7).toBe(false);  // ZRST cleared Y7
    expect(out.Y10).toBe(false); // ZRST cleared Y10
    expect(out.Y11).toBe(false); // ZRST cleared Y11
  });

  it('clears evaluation stack across rungIndex transitions and normalizes octal input keys', () => {
    // 1. 驗證 vm.step 入口八進位正規化（X000 -> X0, X010 -> X10）與拒絕非法鍵（X8）
    const normProgram: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: {
            type: 'SERIES',
            children: [
              { type: 'CONTACT_NO', operand: 'X0' },
              { type: 'CONTACT_NO', operand: 'X10' },
            ],
          },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
      ],
    };
    const vm = new PlcVM(compileLadderToDsl(normProgram));
    expect(vm.step({ X000: true, X010: true, X001: false }, 20)).toEqual({
      Y0: true,
      Y1: false,
    });
    expect(() => vm.step({ X8: true }, 20)).toThrow(InvalidAddressError);
    expect(() => vm.step({ Y0: true }, 20)).toThrow(InvalidAddressError);

    // 2. 驗證跨 Rung 堆疊強制清空：若 Rung 1 缺少 LD 而誤以 AND 開頭，不可承接 Rung 0 殘留堆疊
    const brokenCrossRung: PlcInstruction[] = [
      { step: 0, rungIndex: 0, op: 'LD', operand: 'X0' },
      { step: 1, rungIndex: 0, op: 'OUT', operand: 'Y0' },
      { step: 2, rungIndex: 1, op: 'AND', operand: 'X1' }, // 若未清堆疊會誤用 Rung 0 的值！
      { step: 3, rungIndex: 1, op: 'OUT', operand: 'Y1' },
      { step: 4, rungIndex: 2, op: 'END' },
    ];
    const brokenVm = new PlcVM(brokenCrossRung);
    expect(() => brokenVm.step({ X0: true, X1: true }, 20)).toThrow(VmRuntimeError);
  });

  it('Phase 3.1: implements FX3G/3U retentive timers (T250–T255 100ms, T246–T249 1ms), 10ms T200, ZRST T250 T254, and extended M/S 0–499 ranges', () => {
    const program: LadderProgram = {
      rungs: [
        // 100ms 積算計時器 T250 K10 (= 1000ms)
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_TMR', operand: 'T250', preset: 10 } }],
        },
        // 10ms 通用計時器 T200 K20 (= 200ms)
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_TMR', operand: 'T200', preset: 20 } }],
        },
        // 1ms 積算計時器 T246 K100 (= 100ms)
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_TMR', operand: 'T246', preset: 100 } }],
        },
        // 區間復位 ZRST T250 T254 與 ZRST S20 S100 與 M499 寫入
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [
            { output: { type: 'COIL_ZRST', start: 'T250', end: 'T254' } },
            { output: { type: 'COIL_ZRST', start: 'S20', end: 'S100' } },
            { output: { type: 'COIL_SET', operand: 'M499' } },
          ],
        },
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'T250' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // 通電 600ms (30 ticks * 20ms)：T200(200ms) 與 T246(100ms) 皆已導通，T250 累計 600ms 未滿 1000ms
    for (let i = 0; i < 30; i += 1) {
      vm.step({ X0: true, X1: false }, 20);
    }
    let snap = vm.getMemorySnapshot();
    expect(snap.T[250]?.accMs).toBe(600);
    expect(snap.T[250]?.done).toBe(false);
    expect(snap.T[200]?.done).toBe(true);
    expect(snap.T[246]?.done).toBe(true);

    // 斷電（X0=false）：通用型 T200 立即歸零；積算型 T250 保持 600ms、T246 保持 done=true
    vm.step({ X0: false, X1: false }, 20);
    snap = vm.getMemorySnapshot();
    expect(snap.T[200]?.accMs).toBe(0);
    expect(snap.T[200]?.done).toBe(false);
    expect(snap.T[250]?.accMs).toBe(600);
    expect(snap.T[250]?.en).toBe(false);
    expect(snap.T[250]?.done).toBe(false);
    expect(snap.T[246]?.done).toBe(true);

    // 再次通電 400ms (20 ticks * 20ms)：T250 接續累計至 1000ms 導通 Y0！
    let out: Record<string, boolean> = {};
    for (let i = 0; i < 20; i += 1) {
      out = vm.step({ X0: true, X1: false }, 20);
    }
    expect(vm.getMemorySnapshot().T[250]?.accMs).toBe(1000);
    expect(vm.getMemorySnapshot().T[250]?.done).toBe(true);
    expect(out.Y0).toBe(true);

    // 再次斷電：T250 仍保持 done=true 且 Y0 維持 true
    out = vm.step({ X0: false, X1: false }, 20);
    expect(vm.getMemorySnapshot().T[250]?.done).toBe(true);
    expect(out.Y0).toBe(true);

    // 執行 ZRST T250 T254（X1=true）：T250 立即歸零、Y0 轉 false，且 M499=true
    out = vm.step({ X0: false, X1: true }, 20);
    snap = vm.getMemorySnapshot();
    expect(snap.T[250]?.accMs).toBe(0);
    expect(snap.T[250]?.done).toBe(false);
    expect(snap.M[499]).toBe(true);
    expect(out.Y0).toBe(false);
  });

  it('Phase 3.5: supports powerOff() blackout (M8000=false, grid flow dark) and powerCycle() cold restart (clears M/S/T0-245/C, preserves T246-T255, re-arms M8002)', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'S0' } },
            { output: { type: 'COIL_SET', operand: 'M10' } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'M1' } },
            { output: { type: 'COIL_SET', operand: 'S20' } },
            { output: { type: 'COIL_TMR', operand: 'T0', preset: 20 } },
            { output: { type: 'COIL_TMR', operand: 'T250', preset: 20 } },
            { output: { type: 'COIL_CNT', operand: 'C0', preset: 5 } },
            { output: { type: 'COIL_OUT', operand: 'Y0' } },
          ],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y1' } }],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));
    const grid = astToGrid(program);

    // 初始掃描：M8002 置位 S0 與 M10；X0 推動 M1/S20/T0/T250/C0/Y0/Y1
    for (let i = 0; i < 20; i += 1) {
      vm.step({ X0: true }, 20);
    }
    let snap = vm.getMemorySnapshot();
    expect(snap.powered).toBe(true);
    expect(snap.M[8000]).toBe(true);
    expect(snap.M[8002]).toBe(false);
    expect(snap.M[1]).toBe(true);
    expect(snap.S[20]).toBe(true);
    expect(snap.T[0]?.accMs).toBeGreaterThan(0);
    expect(snap.T[250]?.accMs).toBeGreaterThan(0);
    expect(snap.C[0]?.acc).toBe(1);
    expect(snap.Y.Y0).toBe(true);
    expect(snap.Y.Y1).toBe(true);

    const retainedAccBeforeOff = snap.T[250]!.accMs;

    // 1. NFB 斷電（powerOff）：全部 Y 強制歸零、M8000=false、階梯圖電力流全部熄滅
    const offOut = vm.powerOff(20);
    expect(vm.isPowered()).toBe(false);
    expect(offOut.Y0).toBe(false);
    expect(offOut.Y1).toBe(false);
    snap = vm.getMemorySnapshot();
    expect(snap.powered).toBe(false);
    expect(snap.M[8000]).toBe(false);
    expect(snap.T[250]?.accMs).toBe(retainedAccBeforeOff);
    expect(snap.T[250]?.en).toBe(false);

    const darkFlow = evaluateGridPowerFlow(grid, snap);
    for (const rungFlow of darkFlow.rungs) {
      expect(rungFlow.energizedCells.flat().every((v) => v === false)).toBe(true);
      expect(rungFlow.energizedHWires.flat().every((v) => v === false)).toBe(true);
      expect(rungFlow.energizedVWires.flat().every((v) => v === false)).toBe(true);
    }

    // 2. NFB 復電冷重啟（powerCycle）：清非積算元件、保留 T250、重新武裝 M8002
    vm.powerCycle();
    expect(vm.isPowered()).toBe(true);
    const preBootSnap = vm.getMemorySnapshot();
    expect(preBootSnap.T[0]).toBeUndefined(); // powerCycle 立刻清除通用計時器 T0
    expect(preBootSnap.T[250]?.accMs).toBe(retainedAccBeforeOff); // 積算計時器 T250 完整保留！

    const bootOut = vm.step({ X0: false }, 20);
    snap = vm.getMemorySnapshot();
    expect(snap.M[8000]).toBe(true);
    expect(snap.M[8002]).toBe(true); // 復電首週期觸發開機脈波！
    expect(snap.S[0]).toBe(true); // 由 M8002 重新置位
    expect(snap.M[10]).toBe(true); // 由 M8002 重新置位
    expect(snap.M[1]).toBeUndefined(); // 一般輔助繼電器已清除
    expect(snap.S[20]).toBeUndefined(); // 舊步進狀態已清除
    expect(snap.T[0]?.accMs ?? 0).toBe(0); // 通用計時器 T0 已歸零
    expect(snap.T[0]?.done ?? false).toBe(false);
    expect(snap.C[0]?.acc ?? 0).toBe(0); // 一般計數器 C0 已清除
    expect(snap.T[250]?.accMs).toBe(retainedAccBeforeOff); // 積算計時器 T250 復電後仍完整保留！
    expect(bootOut.Y0).toBe(false);
    expect(bootOut.Y1).toBe(true);

    // 復電次週期：M8002 歸零
    vm.step({ X0: false }, 20);
    expect(vm.getMemorySnapshot().M[8002]).toBe(false);
  });

  it('Hardening v4: FX3U CNT saturates at preset (K0=K1), RST/ZRST C blocks same-scan CNT, M8003, M900, C100/C253 latch, unknown opcode & MPS > 11', () => {
    // 1. CNT 達設定值後停止累加（K3 上限 3；K0 同 K1 上限 1）
    const cntProg: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            { output: { type: 'COIL_CNT', operand: 'C0', preset: 3 } },
            { output: { type: 'COIL_CNT', operand: 'C1', preset: 0 } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'M8003' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X2' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'M900' } },
            { output: { type: 'COIL_CNT', operand: 'C100', preset: 5 } },
          ],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_CNT', operand: 'C253', preset: 1000 } }],
        },
      ],
    };
    const vm = new PlcVM(compileLadderToDsl(cntProg));

    // 首掃描：M8002=true, M8003=false -> Y0=false；第 1 次上升沿 C0=1, C1=1(done)
    let out = vm.step({ X0: true, X2: true }, 20);
    let snap = vm.getMemorySnapshot();
    expect(snap.M[8002]).toBe(true);
    expect(snap.M[8003]).toBe(false);
    expect(out.Y0).toBe(false);
    expect(snap.C[0]?.acc).toBe(1);
    expect(snap.C[0]?.done).toBe(false);
    expect(snap.C[1]?.acc).toBe(1);
    expect(snap.C[1]?.done).toBe(true);
    expect(snap.M[900]).toBe(true);
    expect(snap.C[100]?.acc).toBe(1);

    // 饋入高速計數器 C253 脈波
    vm.feedHscTicks(253, 42);
    expect(vm.getMemorySnapshot().C[253]?.acc).toBe(42);

    // 第 2 掃描起 M8003 恆為 true -> Y0=true；連續 5 次上升沿後 C0 仍鎖定在 3、C1 鎖定在 1
    for (let k = 0; k < 5; k += 1) {
      vm.step({ X0: false, X2: false }, 20);
      out = vm.step({ X0: true, X2: false }, 20);
    }
    snap = vm.getMemorySnapshot();
    expect(snap.M[8003]).toBe(true);
    expect(out.Y0).toBe(true);
    expect(snap.C[0]?.acc).toBe(3);
    expect(snap.C[0]?.done).toBe(true);
    expect(snap.C[1]?.acc).toBe(1);
    expect(snap.C[1]?.done).toBe(true);

    // powerOff() 熄滅 M8003
    vm.powerOff(20);
    expect(vm.getMemorySnapshot().M[8003]).toBe(false);

    // powerCycle() 保留停電保持區 M900 / C100 / C253，清除一般計數器 C0 / C1
    vm.powerCycle(1000);
    const afterCycle = vm.getMemorySnapshot();
    expect(afterCycle.M[900]).toBe(true);
    expect(afterCycle.C[100]?.acc).toBe(1);
    expect(afterCycle.C[100]?.prevIn).toBe(false);
    expect(afterCycle.C[253]?.acc).toBe(42);
    expect(afterCycle.C[253]?.prevIn).toBe(false);
    expect(afterCycle.C[0]).toBeUndefined();
    expect(afterCycle.C[1]).toBeUndefined();

    // 復電首掃描 M8003 再次為 false，次掃描恢復 true
    vm.step({ X0: false, X2: false }, 20);
    expect(vm.getMemorySnapshot().M[8003]).toBe(false);
    vm.step({ X0: false, X2: false }, 20);
    expect(vm.getMemorySnapshot().M[8003]).toBe(true);

    // 2. M8003 為唯讀系統特殊繼電器，不可寫入線圈
    expect(() =>
      compileLadderToDsl({
        rungs: [
          {
            rungIndex: 0,
            condition: { type: 'CONTACT_NO', operand: 'X0' },
            outputs: [{ output: { type: 'COIL_OUT', operand: 'M8003' } }],
          },
        ],
      }),
    ).toThrow(InvalidAddressError);

    // 3. RST C0 / ZRST C2 C3 常 ON 排在 CNT 前方時，同掃描觸發上升沿必須封鎖計數（acc 維持 0）
    const rstBeforeCnt: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [
            { output: { type: 'COIL_RST', operand: 'C0' } },
            { output: { type: 'COIL_ZRST', start: 'C2', end: 'C3' } },
          ],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [
            { output: { type: 'COIL_CNT', operand: 'C0', preset: 1 } },
            { output: { type: 'COIL_CNT', operand: 'C2', preset: 1 } },
          ],
        },
      ],
    };
    const vmRst = new PlcVM(compileLadderToDsl(rstBeforeCnt));
    vmRst.step({ X0: false, X1: true }, 20);
    vmRst.step({ X0: true, X1: true }, 20); // RST 有效下同掃描出現 X0 上升沿
    expect(vmRst.getMemorySnapshot().C[0]?.acc).toBe(0);
    expect(vmRst.getMemorySnapshot().C[0]?.done).toBe(false);
    expect(vmRst.getMemorySnapshot().C[2]?.acc).toBe(0);
    expect(vmRst.getMemorySnapshot().C[2]?.done).toBe(false);

    // 4. 非法 Opcode 必須明確拋出 VmRuntimeError（絕不靜默略過）
    const bogusInst = {
      step: 0,
      rungIndex: 0,
      op: 'BOGUS_OP' as unknown as PlcInstruction['op'],
    };
    expect(() => new PlcVM([bogusInst, { step: 1, rungIndex: 1, op: 'END' }])).toThrow(
      VmRuntimeError,
    );

    // 5. 單條 Rung 連續 MPS 超過 FX3U 11 層硬體上限必須拋出 VmRuntimeError
    const deepMpsInsts: PlcInstruction[] = [
      { step: 0, rungIndex: 0, op: 'LD', operand: 'X0' },
    ];
    for (let d = 1; d <= 12; d += 1) {
      deepMpsInsts.push({ step: d, rungIndex: 0, op: 'MPS' });
    }
    deepMpsInsts.push({ step: 13, rungIndex: 0, op: 'OUT', operand: 'Y0' });
    deepMpsInsts.push({ step: 14, rungIndex: 1, op: 'END' });
    const deepMpsVm = new PlcVM(deepMpsInsts);
    expect(() => deepMpsVm.step({ X0: true }, 20)).toThrow(VmRuntimeError);
  });
});
