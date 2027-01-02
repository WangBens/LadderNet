import { describe, expect, it } from 'vitest';
import {
  compileLadderToDsl,
  parseLadderCommand,
  PlcVM,
  type LadderProgram,
} from '../src/index.js';

describe('Phase 8.1: M8034 output-disable mask & STL parallel divergence / ZRST Off-Cleanup', () => {
  it('parses OUT M8034, SET M8034, and RST M8034 cleanly', () => {
    for (const cmd of ['OUT M8034', 'out m8034', 'SET M8034', 'RST M8034']) {
      const parsed = parseLadderCommand(cmd);
      expect(parsed.ok, `${cmd} should parse cleanly`).toBe(true);
    }
  });

  it('M8034 Stage 3 mask forces all physical Y outputs OFF without clearing internal M/S states', () => {
    const program: LadderProgram = {
      rungs: [
        {
          rungIndex: 0,
          comment: 'X0 控制 M8034 輸出禁止',
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M8034' } }],
        },
        {
          rungIndex: 1,
          comment: '常態輸出 Y0 與鎖定內部狀態 M10 / S20',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            { output: { type: 'COIL_OUT', operand: 'Y0' } },
            { output: { type: 'COIL_SET', operand: 'M10' } },
            { output: { type: 'COIL_SET', operand: 'S20' } },
          ],
        },
        {
          rungIndex: 2,
          stlState: 'S20',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y4' } }],
        },
        {
          rungIndex: 3,
          isRet: true,
          condition: null,
          outputs: [],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // 1. M8034 = false：Y0 與 Y4 正常輸出
    const outNormal = vm.step({ X0: false }, 20);
    expect(outNormal['Y0']).toBe(true);
    expect(outNormal['Y4']).toBe(true);
    expect(vm.getMemorySnapshot().M[10]).toBe(true);
    expect(vm.getMemorySnapshot().S[20]).toBe(true);

    // 2. X0 = true → M8034 = true：全部實體 Y 輸出強制 OFF，但內部 M10 / S20 完整保留
    const outMasked = vm.step({ X0: true }, 20);
    expect(outMasked['Y0']).toBe(false);
    expect(outMasked['Y4']).toBe(false);
    const snapMasked = vm.getMemorySnapshot();
    expect(snapMasked.M[8034]).toBe(true);
    expect(snapMasked.M[10]).toBe(true);
    expect(snapMasked.S[20]).toBe(true);

    // 3. X0 = false → M8034 = false：實體 Y 輸出立即恢復
    const outRestored = vm.step({ X0: false }, 20);
    expect(outRestored['Y0']).toBe(true);
    expect(outRestored['Y4']).toBe(true);
  });

  it('Boundary #2: STL S100 ZRST S0 S99 releases all parallel branch coils via Off-Cleanup, and leaving S100 → S0 preserves main-bus Y4–Y6', () => {
    const program: LadderProgram = {
      rungs: [
        // 主母線：依 X11/X12/X13 驅動 Y4/Y5/Y6（水位訊息碼），並以 M8002 初始化 S1
        {
          rungIndex: 0,
          condition: { type: 'CONTACT_NO', operand: 'X11' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y4' } }],
        },
        {
          rungIndex: 1,
          condition: { type: 'CONTACT_NO', operand: 'X12' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y5' } }],
        },
        {
          rungIndex: 2,
          condition: { type: 'CONTACT_NO', operand: 'X13' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y6' } }],
        },
        {
          rungIndex: 3,
          condition: { type: 'CONTACT_NO', operand: 'M8002' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S1' } }],
        },
        {
          rungIndex: 4,
          condition: { type: 'CONTACT_NO', operand: 'X6' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S100' } }],
        },
        // STL S0：待機狀態
        {
          rungIndex: 5,
          stlState: 'S0',
          condition: { type: 'CONTACT_NO', operand: 'X0' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S1' } }],
        },
        // STL S1：單步並進分歧 5 條支線（S20/S30/S40/S50/S60）
        {
          rungIndex: 6,
          stlState: 'S1',
          condition: { type: 'CONTACT_NO', operand: 'X1' },
          outputs: [
            { output: { type: 'COIL_SET', operand: 'S20' } },
            { output: { type: 'COIL_SET', operand: 'S30' } },
            { output: { type: 'COIL_SET', operand: 'S40' } },
            { output: { type: 'COIL_SET', operand: 'S50' } },
            { output: { type: 'COIL_SET', operand: 'S60' } },
          ],
        },
        {
          rungIndex: 7,
          stlState: 'S20',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            { output: { type: 'COIL_OUT', operand: 'Y11' } },
            { output: { type: 'COIL_OUT', operand: 'Y13' } },
            { output: { type: 'COIL_OUT', operand: 'Y1' } },
          ],
        },
        {
          rungIndex: 8,
          stlState: 'S30',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            { output: { type: 'COIL_OUT', operand: 'Y12' } },
            { output: { type: 'COIL_OUT', operand: 'Y14' } },
            { output: { type: 'COIL_OUT', operand: 'Y15' } },
            { output: { type: 'COIL_OUT', operand: 'Y2' } },
          ],
        },
        {
          rungIndex: 9,
          stlState: 'S40',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y0' } }],
        },
        {
          rungIndex: 10,
          stlState: 'S50',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'Y3' } }],
        },
        {
          rungIndex: 11,
          stlState: 'S60',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [{ output: { type: 'COIL_OUT', operand: 'M60' } }],
        },
        // STL S100：急停／過載，執行 ZRST S0 S99 並以 X15 模擬 M8013 雙線圈閃爍覆寫主母線 Y4–Y6
        {
          rungIndex: 12,
          stlState: 'S100',
          condition: { type: 'CONTACT_NO', operand: 'M8000' },
          outputs: [
            { output: { type: 'COIL_ZRST', start: 'S0', end: 'S99' } },
            {
              condition: { type: 'CONTACT_NO', operand: 'X15' },
              output: { type: 'COIL_OUT', operand: 'Y4' },
            },
            {
              condition: { type: 'CONTACT_NO', operand: 'X15' },
              output: { type: 'COIL_OUT', operand: 'Y5' },
            },
            {
              condition: { type: 'CONTACT_NO', operand: 'X15' },
              output: { type: 'COIL_OUT', operand: 'Y6' },
            },
          ],
        },
        {
          rungIndex: 13,
          stlState: 'S100',
          condition: { type: 'CONTACT_NC', operand: 'X6' },
          outputs: [{ output: { type: 'COIL_SET', operand: 'S0' } }],
        },
        {
          rungIndex: 14,
          isRet: true,
          condition: null,
          outputs: [],
        },
      ],
    };

    const vm = new PlcVM(compileLadderToDsl(program));

    // Step 1: 啟動並進分歧 5 條支線（X1=true），所有分支線圈與主母線 Y4–Y6 全 ON
    vm.step({ X1: true, X6: false, X11: true, X12: true, X13: true, X15: false }, 20);
    const activeOut = vm.step({ X1: false, X6: false, X11: true, X12: true, X13: true, X15: false }, 20);
    for (const addr of ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y11', 'Y12', 'Y13', 'Y14', 'Y15']) {
      expect(activeOut[addr], `${addr} should be ON during parallel branches`).toBe(true);
    }
    const snapActive = vm.getMemorySnapshot();
    for (const s of [20, 30, 40, 50, 60]) {
      expect(snapActive.S[s], `S${s} should be active`).toBe(true);
    }

    // Step 2: X6=true, X15=false 進入 S100，執行 ZRST S0 S99 → 所有並進支線與線圈 Y0/Y1/Y2/Y3/Y11–Y15 立即釋放！
    const emsOut = vm.step({ X1: false, X6: true, X11: true, X12: true, X13: true, X15: false }, 20);
    for (const addr of ['Y0', 'Y1', 'Y2', 'Y3', 'Y11', 'Y12', 'Y13', 'Y14', 'Y15']) {
      expect(emsOut[addr], `${addr} must be released after ZRST S0 S99`).toBe(false);
    }
    // 雙線圈閃爍 OFF 半週期將 Y4–Y6 壓成 false
    expect(emsOut['Y4']).toBe(false);
    expect(emsOut['Y5']).toBe(false);
    expect(emsOut['Y6']).toBe(false);

    const snapEms = vm.getMemorySnapshot();
    expect(snapEms.S[100]).toBe(true);
    for (const s of [20, 30, 40, 50, 60]) {
      expect(snapEms.S[s], `S${s} must be cleared by ZRST S0 S99`).toBe(false);
    }

    // Step 3: X6=false（離開 S100 → S0，於 X15=true 閃爍亮半週期離開）→ 主母線驅動之 Y4–Y6 絕不可被 S100 Off-Cleanup 誤清（零單週期掉燈）！
    const exitScanOut = vm.step({ X1: false, X6: false, X11: true, X12: true, X13: true, X15: true }, 20);
    expect(vm.getMemorySnapshot().S[100]).toBe(false);
    expect(vm.getMemorySnapshot().S[0]).toBe(true);
    expect(exitScanOut['Y4']).toBe(true);
    expect(exitScanOut['Y5']).toBe(true);
    expect(exitScanOut['Y6']).toBe(true);

    // Step 4: 後續穩定週期（S0 待機、X15=false）主母線 Y4–Y6 持續保持 ON，所有已關閉並進分支輸出維持 OFF
    const stableOut = vm.step({ X1: false, X6: false, X11: true, X12: true, X13: true, X15: false }, 20);
    expect(stableOut['Y4']).toBe(true);
    expect(stableOut['Y5']).toBe(true);
    expect(stableOut['Y6']).toBe(true);
    for (const addr of ['Y0', 'Y1', 'Y2', 'Y3', 'Y11', 'Y12', 'Y13', 'Y14', 'Y15']) {
      expect(stableOut[addr]).toBe(false);
    }
  });
});
