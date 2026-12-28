import type { HmiScreenConfig } from '@laddernet/core-plc';
import { extractIoMapping } from '@laddernet/core-wiring';
import {
  q1GoldenNetlist,
  q2GoldenHmi,
  q2GoldenNetlist,
} from '@laddernet/questions';
import { describe, expect, it } from 'vitest';
import { buildDeviceCommentMap } from '../src/utils/deviceComments.js';

describe('buildDeviceCommentMap (Phase 4.2)', () => {
  it('maps Q1 physical X/Y addresses from ioMapping', () => {
    const io = extractIoMapping(q1GoldenNetlist);
    const map = buildDeviceCommentMap(io);
    expect(map.X1).toBeTruthy();
    expect(map.X2).toBeTruthy();
    expect(map.Y0).toBeTruthy();
    expect(map.Y1).toBeTruthy();
    expect(map.Y11).toBeTruthy();
  });

  it('maps Q2 PULSE_COUNTER HMI bindings alongside physical I/O', () => {
    const io = extractIoMapping(q2GoldenNetlist);
    const map = buildDeviceCommentMap(io, q2GoldenHmi);
    expect(map.X1).toContain('LS1D');
    expect(map.X2).toContain('LS1U');
    expect(map.Y1).toContain('MC1');
    expect(map.M1).toContain('PB1');
    expect(map.M2).toContain('PB2');
    expect(map.M3).toContain('COS1');
    expect(map.Y11).toContain('PL1');
    expect(map.Y17).toContain('EMS');
  });

  it('maps THREE_BIT_DIRECT selector bindings cleanly', () => {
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
    expect(map.M101).toContain('自動');
    expect(map.M100).toContain('手動');
    expect(map.M102).toContain('緊急');
  });
});
