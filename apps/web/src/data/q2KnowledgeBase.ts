import type { FailureReportItem } from '@laddernet/core-grader';
import type { Q1RagRuleEntry } from './q1KnowledgeBase.js';

const Q2_RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  ERR_Q2_INIT_STATE: {
    section: '官方 一（受電初始待機狀態）',
    title: '受電待機：全泵停止，HMI 7 顆指示燈全亮綠燈',
    officialRule:
      'NFB ON、水塔滿水（LS1U=OFF, LS1D=OFF）、蓄水池允許抽水（COS2=2）、EMS 與 TH1/TH2 正常時，MC1/MC2/BZ 全 OFF，HMI 全 7 燈（PL1–PL6, EMS）皆亮綠燈。',
    offlineChecklist: [
      '確認 HMI 24V/0V 已由外掛 DC 24V POWER 正確極性供電（藍色直流線）。',
      '檢查 M8002 初始化是否執行 ZRST S10 S500 與 SET S0，避免殘留異常步進狀態。',
      '確認 PL1–PL6/EMS 在 golden-hmi.json 均設為「未動作綠（GREEN）、動作／異常紅（RED）」。',
    ],
  },
  ERR_Q2_AUTO_PUMP1_START: {
    section: '官方 二-1（自動交替抽水 COS1=1）',
    title: '水塔低水位啟動 #1 抽水機，PL1 與 PL6 亮紅燈',
    officialRule:
      'COS1=1 且蓄水池允許抽水時，水塔降至下水位（LS1D=ON）應啟動 #1（MC1 ON、PL1 紅燈、PL6 紅燈「缺水」）。',
    offlineChecklist: [
      '確認 COS1 綁定正確：課本脈衝模式須由 M3 驅動 OUT C0 K3 與 [CMP K1 C0 M10]，M10 驅動 M101。',
      '檢查 LS1D（課本 X1）是否接至常開 a 接點，且進入 S20 後有正確條件 SET S21。',
    ],
  },
  ERR_Q2_RESERVOIR_EMPTY_STOP: {
    section: '官方 二-2（蓄水池缺水保護 COS2=1）',
    title: '蓄水池缺水應立即停泵，PL5 亮紅燈「缺水」',
    officialRule:
      '無論任何抽水模式，只要蓄水池浮球切換至缺水（COS2=1），所有抽水機必須立即停止運轉以防空轉燒毀，且 PL5 亮紅燈顯示「缺水」。',
    offlineChecklist: [
      '檢查主母線是否以 X3（COS2 位置 1）執行 ZRST S10 S99 並 SET S10（同時以 S300/S151/S200 互鎖）。',
      '確認 PL5（課本 Y15）由 X3 直接驅動並受 S300 閘控。',
    ],
  },
  ERR_Q2_RESERVOIR_RESUME: {
    section: '官方 二-3（蓄水池恢復供水）',
    title: '蓄水池恢復允許抽水且水塔仍缺水時自動復抽',
    officialRule:
      'COS2 由缺水（1）切回允許抽水（2）後，PL5 轉綠燈「允許抽水」；若水塔仍未滿水且處於缺水記憶狀態（Y16=ON），應自動重新抽水。',
    offlineChecklist: [
      '檢查水塔缺水鎖存 Y16（PL6）：LS1D(X1) 置位、!LS1U(!X2) 復位，確保回 S10→S20 時仍記得補水。',
    ],
  },
  ERR_Q2_AUTO_ALT_PUMP2: {
    section: '官方 二-4（自動輪換 #2 抽水機）',
    title: '滿水停止後下次低水位須自動輪換啟動 #2',
    officialRule:
      '自動交替模式下，#1 抽至滿水停止（S21→S22）後，下次水塔低水位必須改由 #2 接手（S22→S23），再下次輪回 #1。',
    offlineChecklist: [
      '檢查 S21 滿水條件（ANI X2）是否轉移至 S22（而非誤回 S20 造成永遠只跑 #1）。',
      '檢查 S23 滿水條件（ANI X2）是否轉移回 S20 形成雙機輪流循環。',
    ],
  },
  ERR_Q2_MANUAL_START_PUMP1: {
    section: '官方 三（手動交替抽水 COS1=0）',
    title: '手動交替下依序按放 PB2 交替啟停 #1 ↔ #2',
    officialRule:
      'COS1=0 且水塔未滿水、蓄水池允許抽水時，第 1 次按放 PB2 啟動 #1，第 2 次停止 #1，第 3 次啟動 #2，第 4 次停止 #2。',
    offlineChecklist: [
      '確認 HMI PB2 綁定內部 M2（不可綁定實體 X），並於 S30–S33 使用下降緣 LDF M2 觸發。',
      '確認 CMP K1 C0 M10 之等號結果 M11 正確驅動 M100（手動模式）。',
    ],
  },
  ERR_Q2_EMERGENCY_DUAL_START: {
    section: '官方 四（緊急抽水 COS1=2）',
    title: '緊急抽水遇低水位同步啟動 M1 與 M2，滿水雙停',
    officialRule:
      'COS1=2（CMP 結果 M12 → M102）且水塔低水位（LS1D=ON）時，M1 與 M2 必須同時抽水（PL1、PL2 皆亮紅），滿水後雙停。',
    offlineChecklist: [
      '確認 S41 內同時以 X13→OUT Y1 與 X14→OUT Y2 驅動雙泵，且於 !X2（滿水）轉回 S40。',
    ],
  },
  ERR_Q2_SINGLE_OL_SWAP_AND_BZ: {
    section: '官方 五-1（單機過載換機與 10s 警報）',
    title: '單機 TH 跳脫立即切換另一機，BZ 1Hz 響 10 秒自動停',
    officialRule:
      '運轉中單一 TH（如 TH1）跳脫時，立即切斷故障機並自動改由健康機（#2）接手，PL3 亮紅，BZ 以 1Hz（0.5s ON / 0.5s OFF）斷續響 10 秒後自動停響。',
    offlineChecklist: [
      '確認於 STL 前的主母線擷取 M35 = Y1 | Y2，避免 TH 跳脫同週期 Y 熄滅造成 S100 漏抓過載。',
      '確認 S101 使用 T101 K100（10s）並以 (!T101 AND M8013) → OUT Y0 實現 10 秒自動停響。',
    ],
  },
  ERR_Q2_SINGLE_OL_BZ_10S_AUTOSTOP: {
    section: '官方 五-1（單機過載 10 秒自動停響）',
    title: '單機過載 BZ 滿 10 秒必須自動停止鳴響',
    officialRule:
      '單機過載時 BZ 僅以 1Hz 斷續響 10 秒（T101 K100）後自動停響，但健康抽水機維持抽水且過載指示燈（PL3/PL4）維持紅燈。',
    offlineChecklist: [
      '檢查 S101 的 Y0 驅動條件是否確實串聯常閉接點 ANI T101。',
      '確認 T101 preset 為 K100（100ms × 100 = 10 秒）。',
    ],
  },
  ERR_Q2_DOUBLE_OL_BZ_NO_AUTOSTOP: {
    section: '官方 五-2（雙機過載警報）',
    title: '雙機過載 BZ 須 1Hz 持續斷續響（不可於 10 秒自動停）',
    officialRule:
      'TH1 與 TH2 均跳脫時，兩台抽水機立即全停，PL3/PL4 亮紅，BZ 同樣以 1Hz 斷續響，但不會於 10 秒自動停響，必須持續響至按下 HMI PB1（警報 OFF）才停響。',
    offlineChecklist: [
      '檢查 S102（雙機過載）不可串接 T101/T102 定時停響條件，應直接 LD M8013 → OUT Y0。',
      '確認單機過載已消音狀態（S104）在第二台 TH 跳脫時仍能正確轉入 S102 恢復鳴響。',
    ],
  },
  ERR_Q2_DOUBLE_OL_PB1_SILENCE: {
    section: '官方 五-2（PB1 消音）',
    title: '按下 HMI PB1（警報 OFF）後 BZ 應立即停響',
    officialRule:
      '雙機過載鳴響期間按下 HMI PB1（M1）應立即停止 BZ，但兩部抽水機維持停機、PL3/PL4 維持紅燈，直到 TH1 與 TH2 全部復歸。',
    offlineChecklist: [
      '檢查 S102 是否包含「LD M1 → SET S103」（雙機已消音狀態）。',
      '確認 HMI PB1 確實綁定寫入內部輔助繼電器 M1，且 HMI 已獲 DC 24V 供電。',
    ],
  },
  ERR_Q2_EMS_STOP: {
    section: '官方 §7.1（緊急停止 EMS）',
    title: '按 EMS 立即停泵消音，HMI EMS 燈亮紅「動作」',
    officialRule:
      '按下盤面緊急停止 EMS（1b NC）後，所有抽水機立即停止、BZ 停響，HMI EMS 燈亮紅「動作」。',
    offlineChecklist: [
      '確認 S150（監控 !X6）正確轉入 S151 並執行 ZRST S10 S99 與 ZRST S100 S104。',
      '確認 EMS 外部接線為常閉 NC（符合 §7.3）。',
    ],
  },
  ERR_Q2_TH_UNRESET_FLASH: {
    section: '官方 §7.2（TH 未復歸重啟／解除 EMS）',
    title: 'TH 未復歸解除 EMS 時過載燈須 1Hz 閃紅燈且 BZ 停響',
    officialRule:
      'TH 跳脫未復歸下解除 EMS 或重新啟動 PLC（NFB OFF→ON）時，未復歸 TH 對應的 PL3/PL4 須以 1Hz 紅燈閃爍顯示，BZ 停響，抽水機禁止啟動。',
    offlineChecklist: [
      '確認開機 M8002 AND !M34 與 S151 解除（X6 AND !M34）均轉入 S200。',
      '確認 S200 內以 (!X13 AND M8013 → OUT Y13)、(!X14 AND M8013 → OUT Y14) 驅動 1Hz 閃紅燈且不驅動 Y0(BZ)。',
    ],
  },
  ERR_Q2_OUTPUT_CONFIRM_CB1: {
    section: '官方 §7.4(1)-1（輸出確認：有輸出未吸合）',
    title: 'Y1 ON 但 CB1 跳開致 MC1 未吸合逾 2 秒 → 全負載 OFF、全 HMI 燈綠',
    officialRule:
      'PLC 有輸出（Y1/Y2 ON）但對應接觸器未吸合（X11/X12=OFF）持續 2 秒確認時間，必須強制所有負載與警報 OFF、所有 HMI 指示燈亮綠燈，且任何操作均無作用。',
    offlineChecklist: [
      '確認關卡 1 的 CB1/CB2（NC）確實串接於 Y1→MC1 與 Y2→MC2 之間，且 MC1-a/MC2-a 接回 X11/X12。',
      '確認主母線有 ((Y1 & !X11) | (!Y1 & X11) | (Y2 & !X12) | (!Y2 & X12)) → TMR T99 K20 → SET S300。',
      '確認 S300 執行 ZRST S0 S299 與 ZRST Y0 Y17，並將 COS1/X3 重置階梯串聯 ANI S300 防止解鎖。',
    ],
  },
  ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC: {
    section: '官方 §7.4(1)-2（輸出確認：無輸出誤吸合）',
    title: 'Y2 OFF 但 MC2 異常吸合逾 2 秒 → 鎖定全綠燈',
    officialRule:
      'PLC 未輸出但接觸器輔助接點卻異常閉合（如接點熔著或手動押入）持續 2 秒，同樣必須鎖定進入 S300（全負載 OFF、全 HMI 燈亮綠燈、操作無效）。',
    offlineChecklist: [
      '檢查輸出確認異互斥條件是否涵蓋「!Y1 & X11」與「!Y2 & X12」。',
    ],
  },
  ERR_Q2_UNRUNNING_TH_LOCK: {
    section: '官方 §7.4(2)（未運轉電動機 TH 動作）',
    title: '電動機未運轉時 TH 動作 → 立即鎖定全綠燈（含 PL3/PL4 皆綠）',
    officialRule:
      '當某台抽水機未運轉（!Y 且 !MC-a）卻觸發對應 TH 跳脫（LDF X13/X14）時，必須立即鎖定所有負載與警報 OFF、所有 HMI 燈亮綠燈（含對應過載燈亦亮綠燈），任何操作均無作用。',
    offlineChecklist: [
      '確認 §7.4(2) 階梯置於主母線「STL 區間之前」，避免馬達正常運轉跳脫時被誤判為未運轉。',
      '確認 PL3/PL4 輸出（Y13/Y14）皆串聯 ANI S300，保證鎖定時 7 顆燈全數亮綠燈。',
    ],
  },
  MISSING_HMI_DC_POWER: {
    section: '硬體接線：HMI 外掛 DC 24V 獨立供電',
    title: '人機介面（HMI）未正確獲得外掛 DC 24V 供電',
    officialRule:
      '01300 第二題 HMI 必須由外掛 DC 24V POWER 供應器以直流藍線正確極性供電（24V → HMI 24V、0V → HMI 0V），不可與 PLC 內部 +24V/0V 並聯混接。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，確認 AC 220V 黃線已接通 DC 24V POWER 的 L/N。',
      '確認直流藍線已將 PSU 24V → HMI 24V、PSU 0V → HMI 0V 且正負極未反接。',
    ],
  },
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §7.3（Fail-Safe 斷線保護）',
    title: 'TH1、TH2 或 EMS 控制接點必須接為常閉（NC）',
    officialRule:
      '積熱電驛 TH1、TH2 與緊急停止 EMS 連接至 PLC 的電路被切斷時，須等同跳脫或急停動作（強制使用常閉 b 接點）。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，確認 TH1、TH2、EMS 皆設為「b（NC）」符號。',
    ],
  },
};

export function lookupQ2RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = Q2_RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;

  if (failure.failCode.startsWith('ERR_HMI_')) {
    return {
      section: '官方 2-8～2-9（HMI 畫面與元件合規）',
      title: 'HMI 畫面元件、文字或綠紅配色未符合檢定規範',
      officialRule:
        '第二題須配置 14 處靜態文字（含考生姓名與崗位編號）、7 顆位元指示燈、2 顆僅寫入 M 區的按鈕與 1 顆 COS1 三段切換開關，所有指示燈與按鈕須設定為「未動作綠、動作／異常紅」。',
      offlineChecklist: [
        '切回「關卡 2：繪製 HMI」，檢視右側 5 項合規清單中未通過的細項並補齊。',
      ],
    };
  }

  return {
    section: '01300 第二題：兩部抽水機控制（含 HMI）',
    title: failure.errorMsg,
    officialRule:
      '請對照 docs/Q2_GROUND_TRUTH.md 確認對應模式（自動／手動／緊急）、單雙機過載警報與 §7.1–§7.4 保護互鎖邏輯。',
    offlineChecklist: [
      `失敗元件：${failure.failedComponent}（預期：${failure.expected}／實際：${failure.actual}）。`,
      '於關卡 3 階梯圖開啟「註解」檢視實體 X/Y 與 HMI M 綁定，並用「Ctrl+F」定位對應狀態或線圈。',
    ],
  };
}
