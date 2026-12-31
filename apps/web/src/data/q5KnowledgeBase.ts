import type { FailureReportItem } from '@laddernet/core-grader';
import type { Q1RagRuleEntry } from './q1KnowledgeBase.js';

const Q5_RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  ERR_PL_DIRECT_PLC_DRIVE: {
    section: '官方 §6.1 其它規定（PL1 / PL2 運轉指示經 MC 接點）',
    title: 'PL1 / PL2 不可由 PLC 輸出直接驅動，須經對應 MC1 / MC2 輔助接點',
    officialRule:
      '依 108 第五題 §6.1，PL1（正轉閃／全開亮）與 PL2（反轉閃／全閉亮）作為運轉指示時不可由 PLC 接點直驅，必須經由 MC1 / MC2 實體輔助接點控制（單輸出 MCa//MCb 並聯或雙輸出 MCa+MCb 皆合規）。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，確認 Y1 輸出先經過 MC1a-2 // MC1b-2（或獨立兩路 Y 經 MC1a 與 MC1b）才接往 PL1，不可留有 Y1 直連 PL1 之旁路。',
      '同步確認 Y2 輸出經過 MC2a-2 // MC2b-2 才接往 PL2。',
    ],
  },
  ERR_MC_INTERLOCK_MISSING: {
    section: '官方 §6.2 其它規定（MC1 與 MC2 外部常閉硬體互鎖）',
    title: '正轉接觸器 MC1 與反轉接觸器 MC2 必須做外部常閉硬體互鎖',
    officialRule:
      '依 §6.2，MC1 線圈迴路必須串接 MC2 常閉輔助接點（MC2b-1），MC2 線圈迴路必須串接 MC1 常閉輔助接點（MC1b-1），防止正反轉同時激磁造成三相相間短路。',
    offlineChecklist: [
      '檢查關卡 1 接線：Y11 → CB1 → MC2b-1 (NC) → MC1 線圈 → AC N。',
      '檢查關卡 1 接線：Y12 → CB2 → MC1b-1 (NC) → MC2 線圈 → AC N。',
    ],
  },
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §6.3 其它規定（TH 積熱電驛 1b NC 斷線即跳脫）',
    title: '電動門馬達積熱電驛 TH (9A) 須採常閉 1b 接點',
    officialRule:
      '依 §6.3，TH 控制接點連接 PLC 之電路被切斷時等同過載跳脫，故外部須接為常閉 b 接點（正常時輸入 ON、跳脫或斷線時輸入 OFF）。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，將 TH 切換為常閉（b）接點。',
      '確認階梯圖偵測過載採用常閉接點 LDI X15（而非 LD X15）。',
    ],
  },
  ERR_Q5_3_10_1_2S_PAUSE: {
    section: '官方 項次 參-10 / 柒-3（關門中按 PB1 延時 2 秒反轉開門）',
    title: '關門進行中按 PB1 必須先停轉 2 秒，不可立即啟動開門',
    officialRule:
      '無論手動（COS=1）或自動（COS=2）關門進行中按下 PB1，必須立即切斷 MC2 停止關門，並以計時器（T23 / T34 K20）延時停轉 2.0 秒後，始啟動 MC1 正轉開門（自動模式下延時期間須維持 PL3 恆亮）。',
    offlineChecklist: [
      '確認關門步進狀態（S22 / S33）遇 PB1 時先轉移至 2 秒延時中繼狀態（S23 / S34），勿直接轉回開門狀態。',
      '確認計時器設定值為 K20（20 × 100ms = 2.0s），且停轉期間 MC1 與 MC2 均為 OFF。',
    ],
  },
  ERR_Q5_5_2_1_PRECLOSE_10S: {
    section: '官方 項次 伍-2 / 柒-6（自動模式全開 10 秒預告關門）',
    title: '自動模式抵全開（LS1 ON）須停轉並以 PL3 1Hz 閃爍預告 10 秒',
    officialRule:
      'COS=2 門抵全開時須停轉、保持 PL1 恆亮並以 M8013 驅動 PL3 1Hz 閃爍 10 秒（T30 K100）；滿 10 秒後自動啟動 MC2 反轉關門（PL3 轉恆亮、PL2 閃爍），預告未滿前按 PB2 則立刻提前關門。',
    offlineChecklist: [
      '確認自動全開狀態串聯 /M0 與 /M3 才啟動 T30 K100（過載未復歸或活體未離時不可閃 PL3 或計時）。',
      '確認門全開手動待機（S20）下切 COS=2 時，立即轉移進入自動預告狀態（S30）。',
    ],
  },
  ERR_Q5_8_11_MID_TH_RESET_KEEP_BZ: {
    section: '官方 項次 捌-11 與 玖-11（2019 紅字過載復歸細則）',
    title: '開門中途復歸 TH：未按 PB3 續響 BZ 至全開；先按 PB3 則即刻滅 PL4',
    officialRule:
      '運轉中 TH 跳脫後鎖定過載旗標 M0 至「門全開（LS1 ON）且 TH 已復歸」方解除：若未按 PB3 而於開門中途復歸 TH（捌-11），M0 仍鎖定故 BZ 續響至全開；若已按 PB3 消音（M1 ON）後再於中途復歸 TH（玖-11），因 PL4 串聯 /TH(LDI X15) 故 PL4 即刻熄滅且 BZ 不復響。',
    offlineChecklist: [
      '確認過載鎖定 M0 之 RST 條件為「TH 正常（X15 ON）AND 門全開（LDI X4）」。',
      '確認故障燈 PL4 條件為「M1 AND LDI X15 AND M8013 AND LDI M50」，並確認 M1 保持至 M0 解除。',
    ],
  },
  ERR_Q5_8_15_PH_LEAVE_KEEP_BZ: {
    section: '官方 項次 捌-14～16 / 玖-14～16（紅外線活體防夾 PH 記憶）',
    title: '關門中活體接近立即反轉開門，且 BZ 須至「門全開且活體已離」才停響',
    officialRule:
      '開門中活體接近無作用；關門中活體接近立即反轉開門（零 2s 延時）並鎖定防夾警報 M3（BZ 恆響）。若中途活體離開，M3 仍維持至抵 LS1 全開；若抵全開而活體尚未離開，M3 仍維持至活體離開。',
    offlineChecklist: [
      '確認防夾鎖定 M3 僅於關門狀態（S22 / S33）遇 PH 觸發，並以 (LS1 未抵 OR PH 仍在) 自保持。',
      '確認自動全開預告計時 T30 串聯 LDI M3，確保活體未離前不會提前進入 10 秒倒數。',
    ],
  },
  ERR_Q5_10_3_BOOT_TH_LOCK: {
    section: '官方 §6.4 其它規定（項次 拾：停轉 TH 無作用 ＋ 開機過載鎖定）',
    title: 'TH 未復歸下重新啟動 PLC：所有指示燈全熄、BZ 1Hz 斷續響、封鎖按鈕',
    officialRule:
      '停轉狀態 TH 跳脫無作用（拾-1）；但若於 TH 未復歸狀態重新送電（M8002），須立即鎖定開機過載 M2 至 TH 復歸：期間全部指示燈（PL1–PL4）熄滅、BZ 依 M8013 以 1Hz 斷續響、按 PB1/PB2 無作用。',
    offlineChecklist: [
      '確認開機過載 M2 由 (M8002 OR M2) AND LDI X15 AND LDI M50 自保持。',
      '確認初始步進 STL S0 轉移至 S20 / S30 的條件皆串聯 LDI M2，避免開機過載期間誤亮 PL1 或 PL3！',
      '確認運轉過載 M0 觸發條件串聯 LDI S0 / LDI S20 / LDI S30 / LDI M8002 / LDI M2，確保停轉跳脫不誤響。',
    ],
  },
  ERR_Q5_11_3_CB2_LOCKOUT: {
    section: '官方 §6.5 其它規定（項次 拾壹、拾貳：PLC 輸出確認判斷與鎖定）',
    title: 'PLC 輸出與 MC 實體回授不一致時，所有負載、指示燈與警報必須全鎖 OFF',
    officialRule:
      '同時監測 (Y11≠X7) 與 (Y12≠X10)，若持續超過 0.3s（T50 K3）即置位輸出確認鎖定 M50、執行 ZRST 清除所有步進與輸出，且一般迴路（M0–M3、BZ、PL4）均串聯 LDI M50 封鎖，直到故障排除並 NFB OFF→ON 冷重啟始恢復。',
    offlineChecklist: [
      '確認關卡 1 已將 MC1a-1 / MC2a-1 回授接點接入獨立 X 點，且 CB1 / CB2 正確串接於 MC1 / MC2 線圈。',
      '確認輸出確認 T50 採四路 XOR 條件：(Y11·/X7) OR (/Y11·X7) OR (Y12·/X10) OR (/Y12·X10)。',
      '確認 M50 觸發時同步 ZRST S0–S199、M0–M10、Y0–Y17，並在一般階梯輸出串聯 LDI M50。',
    ],
  },
};

export function lookupQ5RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = Q5_RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;

  const fc = failure.failCode;
  if (fc.startsWith('ERR_Q5_3_10_') || fc.startsWith('ERR_Q5_7_3_')) {
    return Q5_RULE_BY_FAIL_CODE.ERR_Q5_3_10_1_2S_PAUSE!;
  }
  if (
    fc.startsWith('ERR_Q5_5_') ||
    fc.startsWith('ERR_Q5_6_5_') ||
    fc.startsWith('ERR_Q5_7_2_') ||
    fc.startsWith('ERR_Q5_7_6_')
  ) {
    return Q5_RULE_BY_FAIL_CODE.ERR_Q5_5_2_1_PRECLOSE_10S!;
  }
  if (fc.includes('_PH_')) {
    return Q5_RULE_BY_FAIL_CODE.ERR_Q5_8_15_PH_LEAVE_KEEP_BZ!;
  }
  if (fc.startsWith('ERR_Q5_8_') || fc.startsWith('ERR_Q5_9_')) {
    return Q5_RULE_BY_FAIL_CODE.ERR_Q5_8_11_MID_TH_RESET_KEEP_BZ!;
  }
  if (fc.startsWith('ERR_Q5_10_')) {
    return Q5_RULE_BY_FAIL_CODE.ERR_Q5_10_3_BOOT_TH_LOCK!;
  }
  if (fc.startsWith('ERR_Q5_11_') || fc.startsWith('ERR_Q5_12_')) {
    return Q5_RULE_BY_FAIL_CODE.ERR_Q5_11_3_CB2_LOCKOUT!;
  }

  return {
    section: '108 工業配線乙級 第五題「自動門開閉控制」（01300-10802105）',
    title: `${failure.failedComponent} 動作與官方 12 大項 101 點規格不符`,
    officialRule:
      '請對照關卡 1（§6.1 PL1/PL2 經 MC、§6.2 MC1↔MC2 外部互鎖、§6.3 TH 1b、§6.5 MC 回授與 CB1/CB2）與關卡 2 階梯圖之手動／自動 10s 預告、2s 反轉、活體防夾 PH、TH 過載及 §6.4/§6.5 鎖定邏輯。',
    offlineChecklist: [
      '先確認關卡 1 外部接線審核 10/10 通過（尤其 MC1/MC2 2a2b 接點與 CB1/CB2 串接方向）。',
      '再檢查階梯圖一般階梯 S 狀態條件、T23/T30/T34/T50 計時器與 M0–M3/M50 鎖定邏輯。',
    ],
  };
}
