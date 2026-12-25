import { describe, expect, it } from 'vitest';
import { SafetyRelayModel } from '../src/safety-relay.js';

describe('core-plant SafetyRelayModel (ISO 13849-1 Cat. 4)', () => {
  it('handles normal EMO press and release cleanly without latching a fault', () => {
    const sr = new SafetyRelayModel();
    expect(sr.getSnapshot()).toEqual({
      nfbOn: true,
      ch1Closed: true,
      ch2Closed: true,
      safeReady: true,
      faultLatched: false,
    });

    // 正常按下 EMO：雙通道同步斷開
    const pressed = sr.update(true, true, false, true);
    expect(pressed.ch1Closed).toBe(false);
    expect(pressed.ch2Closed).toBe(false);
    expect(pressed.safeReady).toBe(false);
    expect(pressed.faultLatched).toBe(false);

    // 正常旋開 EMO：雙通道同步閉合，立即恢復 safeReady
    const released = sr.update(true, false, false, true);
    expect(released.safeReady).toBe(true);
    expect(released.faultLatched).toBe(false);
  });

  it('implements Test Item 拾壹 (1~6): CB1 stuck-closed redundancy cutoff, fault latch, and synchronous EMO reset', () => {
    const sr = new SafetyRelayModel();

    // 1. CB1=ON（模擬 CH1 黏著）下運轉：此時 EMO 未按，兩通道皆閉合
    expect(sr.update(true, false, true, true).safeReady).toBe(true);

    // 2. 按下 PB6(EMO)：CH1 仍閉合、CH2 斷開 -> 備援切斷且鎖定故障
    const s2 = sr.update(true, true, true, true);
    expect(s2.ch1Closed).toBe(true);
    expect(s2.ch2Closed).toBe(false);
    expect(s2.safeReady).toBe(false);
    expect(s2.faultLatched).toBe(true);

    // 3. 解除 PB6 栓鎖（CB1 仍 ON）：因 faultLatched=true，safeReady 必維持 false
    const s3 = sr.update(true, false, true, true);
    expect(s3.safeReady).toBe(false);
    expect(s3.faultLatched).toBe(true);

    // 4a. 將 CB1 切回 OFF（尚未再按 EMO）：仍不可直接恢復
    const s4a = sr.update(true, false, false, true);
    expect(s4a.safeReady).toBe(false);
    expect(s4a.faultLatched).toBe(true);

    // 4b. 排除故障後再次按下 PB6(EMO)：雙通道同步斷開，解除 faultLatched
    const s4b = sr.update(true, true, false, true);
    expect(s4b.ch1Closed).toBe(false);
    expect(s4b.ch2Closed).toBe(false);
    expect(s4b.safeReady).toBe(false);
    expect(s4b.faultLatched).toBe(false);

    // 5. 再次解除 PB6 栓鎖：safeReady 恢復 true
    const s5 = sr.update(true, false, false, true);
    expect(s5.safeReady).toBe(true);
    expect(s5.faultLatched).toBe(false);
  });

  it('implements Test Item 拾壹 (7~11): CB2 open-circuit start-up check fault latch and reset', () => {
    const sr = new SafetyRelayModel();

    // 7. 按下 PB6(EMO)，並切 CB2=OFF
    sr.update(true, true, false, true);
    const s7 = sr.update(true, true, false, false);
    expect(s7.safeReady).toBe(false);

    // 8. 解除 PB6 栓鎖（CB2 仍 OFF）：CH1 閉合、CH2 斷開 -> 啟動檢查失敗並鎖定故障
    const s8 = sr.update(true, false, false, false);
    expect(s8.ch1Closed).toBe(true);
    expect(s8.ch2Closed).toBe(false);
    expect(s8.safeReady).toBe(false);
    expect(s8.faultLatched).toBe(true);

    // 9a. 將 CB2 切回 ON（尚未再按 EMO）：仍須維持故障鎖定
    const s9a = sr.update(true, false, false, true);
    expect(s9a.safeReady).toBe(false);
    expect(s9a.faultLatched).toBe(true);

    // 9b. 再次按下 PB6(EMO)：雙通道同步斷開清除故障鎖定
    const s9b = sr.update(true, true, false, true);
    expect(s9b.safeReady).toBe(false);
    expect(s9b.faultLatched).toBe(false);

    // 10. 解除 PB6 栓鎖：恢復 safeReady
    const s10 = sr.update(true, false, false, true);
    expect(s10.safeReady).toBe(true);
    expect(s10.faultLatched).toBe(false);
  });

  it('drops safeReady when NFB main power is turned OFF', () => {
    const sr = new SafetyRelayModel();
    expect(sr.update(false, false, false, true).safeReady).toBe(false);
  });
});
