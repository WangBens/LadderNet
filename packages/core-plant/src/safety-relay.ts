import type { SafetyRelayState } from './types.js';

/**
 * ISO 13849-1 Cat. 4 雙通道安全電驛模組（對齊 Q1_GROUND_TRUTH.md §2）。
 *
 * 雙通道輸入：
 * - CH1（並接 CB1）：ch1Closed = !emoLatched || cb1On
 * - CH2（串接 CB2）：ch2Closed = !emoLatched && cb2On
 *
 * 備援性與啟動檢查（Start-up / Off Check）邏輯：
 * - 任一通道斷開立即切斷 safeReady = false。
 * - 若兩通道狀態不一致（ch1 !== ch2），置位 faultLatched = true。
 * - 故障鎖定後，即使故障排除仍禁止恢復，必須經過「雙通道同步斷開」清除 faultLatched，
 *   再「雙通道同步閉合」方可恢復 safeReady = true。
 */
export class SafetyRelayModel {
  private state: SafetyRelayState;

  constructor(initial?: {
    nfbOn?: boolean;
    emoLatched?: boolean;
    cb1On?: boolean;
    cb2On?: boolean;
  }) {
    this.state = {
      nfbOn: false,
      ch1Closed: false,
      ch2Closed: false,
      safeReady: false,
      faultLatched: false,
    };
    this.update(
      initial?.nfbOn ?? true,
      initial?.emoLatched ?? false,
      initial?.cb1On ?? false,
      initial?.cb2On ?? true,
    );
  }

  public update(
    nfbOn: boolean,
    emoLatched: boolean,
    cb1On: boolean,
    cb2On: boolean,
  ): SafetyRelayState {
    if (!nfbOn) {
      this.state = {
        nfbOn: false,
        ch1Closed: false,
        ch2Closed: false,
        safeReady: false,
        faultLatched: false,
      };
      return this.getSnapshot();
    }

    const ch1Closed = !emoLatched || cb1On;
    const ch2Closed = !emoLatched && cb2On;

    let safeReady = this.state.safeReady;
    let faultLatched = this.state.faultLatched;

    if (!ch1Closed && !ch2Closed) {
      // 雙通道同步斷開：安全停機並解除單通道不一致故障鎖定
      safeReady = false;
      faultLatched = false;
    } else if (ch1Closed !== ch2Closed) {
      // 單通道不一致：觸發備援停機或啟動檢查失敗，鎖定故障
      safeReady = false;
      faultLatched = true;
    } else {
      // 雙通道同步閉合：僅在無故障鎖定時允許恢復 safeReady
      safeReady = !faultLatched;
    }

    this.state = {
      nfbOn: true,
      ch1Closed,
      ch2Closed,
      safeReady,
      faultLatched,
    };
    return this.getSnapshot();
  }

  public reset(): void {
    this.state = {
      nfbOn: false,
      ch1Closed: false,
      ch2Closed: false,
      safeReady: false,
      faultLatched: false,
    };
    this.update(true, false, false, true);
  }

  public getSnapshot(): SafetyRelayState {
    return { ...this.state };
  }
}
