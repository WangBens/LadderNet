import { extractIoMapping } from '@laddernet/core-wiring';
import {
  q1GoldenNetlist,
  q2GoldenHmi,
  q2GoldenNetlist,
} from '@laddernet/questions';
import type { HmiScreenConfig } from '@laddernet/core-plc';
import { describe, expect, it } from 'vitest';
import {
  buildDeviceCommentMap,
  extractHmiDeviceBindings,
} from '../src/utils/deviceComments.js';

describe('Phase 4.2: Device Comment Map & HMI Binding Reference', () => {
  it('builds physical comments for Q1 external I/O without HMI', () => {
    const io = extractIoMapping(q1GoldenNetlist);
    const map = buildDeviceCommentMap(io, null);

    expect(map['X1']).toBe('PB1停');
    expect(map['X2']).toBe('PB2啟');
    expect(map['X6']).toBe('SR急停');
    expect(map['Y0']).toBe('BZ警報');
    expect(map['Y1']).toBe('MC1');
    expect(map['Y14']).toBe('PL4');
  });

  it('merges Q2 external wiring and golden HMI PULSE_COUNTER bindings cleanly', () => {
    const io = extractIoMapping(q2GoldenNetlist);
    const map = buildDeviceCommentMap(io, q2GoldenHmi);

    // 外部實體輸入／輸出
    expect(map['X1']).toBe('下浮球');
    expect(map['X2']).toBe('上浮球');
    expect(map['X3']).toBe('COS2池');
    expect(map['X6']).toBe('EMS急停');
    expect(map['X11']).toBe('MC1輔');
    expect(map['X13']).toBe('TH1載');
    expect(map['Y0']).toBe('BZ警報');
    expect(map['Y1']).toBe('MC1');
    expect(map['Y2']).toBe('MC2');

    // HMI 燈號與按鈕／三段開關脈衝
    expect(map['Y11']).toBe('PL1#1運');
    expect(map['Y16']).toBe('PL6水塔');
    expect(map['Y17']).toBe('EMS燈');
    expect(map['M1']).toBe('PB1警關');
    expect(map['M2']).toBe('PB2手動');
    expect(map['M3']).toBe('COS1脈衝');

    const rows = extractHmiDeviceBindings(q2GoldenHmi);
    expect(rows.length).toBe(10); // 7 燈 + 2 鈕 + 1 脈衝切換
    expect(rows.some((r) => r.address === 'M3' && r.category === 'SELECTOR')).toBe(
      true,
    );
  });

  it('supports THREE_BIT_DIRECT COS1 mode in device comments and HMI reference rows', () => {
    const io = extractIoMapping(q2GoldenNetlist);
    const directHmi: HmiScreenConfig = {
      ...q2GoldenHmi,
      elements: q2GoldenHmi.elements.map((el) =>
        el.kind === 'SELECTOR_3POS'
          ? {
              ...el,
              binding: {
                mode: 'THREE_BIT_DIRECT',
                devices: { '1': 'M101', '0': 'M100', '2': 'M102' },
              },
            }
          : el,
      ),
    };

    const map = buildDeviceCommentMap(io, directHmi);
    expect(map['M101']).toBe('COS1自');
    expect(map['M100']).toBe('COS1手');
    expect(map['M102']).toBe('COS1緊');

    const rows = extractHmiDeviceBindings(directHmi);
    expect(rows.filter((r) => r.category === 'SELECTOR')).toHaveLength(3);
  });
});
