import type { FailureReportItem } from '@laddernet/core-grader';
import type { Q1RagRuleEntry } from './q1KnowledgeBase.js';

const Q2_RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  MISSING_HMI_DC_POWER: {
    section: '關卡 1 電源規範（HMI 外掛 DC 24V 獨立供電）',
    title: '人機介面（HMI）未獲外掛 DC 24V POWER 正確供電',
    officialRule:
      '01300 第二題之人機介面（HMI）必須由外掛直流電源供應器（DC 24V POWER）以直流藍線正極對 24V、負極對 0V 獨立供電；未供電或極性反接時 HMI 強制黑屏離線，全部觸控操作與指示燈失效。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，確認 DC 24V POWER 的 AC L / N 已以黃線接入 AC 220V。',
      '確認 DC 24V POWER 的 24V → HMI 24V、0V → HMI 0V 已以直流藍線正確極性相連，且未與 PLC 內部 +24V/0V 並聯。',
    ],
  },
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §7.3（TH1/TH2/EMS 斷線等同動作 Fail-Safe）',
    title: 'TH1、TH2 或 EMS 須使用常閉 b 接點（NC）',
    officialRule:
      '當積熱電驛（TH1、TH2）或緊急停止開關（EMS）連接至 PLC 的控制接點電路被切斷時，必須等同於積熱電驛跳脫或緊急停止動作，故外部接線須使用常閉（NC）接點。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，確認 TH1、TH2 與 EMS 均設定為「常閉（b）」接點。',
      '檢查階梯圖：平時正常態 X13/X14/X6 為 ON，因此偵測跳脫或急停應使用常閉接點（LDI/ANI/LDF）。',
    ],
  },
  ERR_Q2_INIT_STATE: {
    section: '官方 初始受電待機',
    title: '受電初始滿水待機時全負載 OFF 且 HMI 7 燈全綠',
    officialRule:
      'NFB=ON、蓄水池允許抽水（COS2=2）、水塔滿水（LS1U=OFF, LS1D=OFF）且無過載／急停時，MC1/MC2/BZ 全停，HMI 上 PL1–PL6 與 EMS 共 7 顆指示燈須全亮綠燈（未動作）。',
    offlineChecklist: [
      '檢查關卡 2 HMI 設計：7 顆指示燈是否皆設定為「未動作綠（GREEN）、動作紅（RED）」。',
      '檢查 PLC 主母線：水滿（!X2）是否復位水塔缺水燈 Y16，且 M8002 已清除殘留步進狀態。',
    ],
  },
  ERR_Q2_AUTO_PUMP1_START: {
    section: '官方 一(1) 自動交替抽水（COS1=1）',
    title: '自動交替遇低水位（LS1D=ON）應先啟動 #1 抽水機',
    officialRule:
      'COS1 切於 1（自動交替）且蓄水池允許抽水時，水塔水位降至下水位（LS1D=ON）須啟動 #1 抽水機（MC1/PL1 紅燈、PL6 缺水紅燈），至上水位滿水（LS1U=OFF）停止。',
    offlineChecklist: [
      '確認 HMI COS1 的綁定模式（課本 M3 脈衝 ＋ C0 K3 ＋ [CMP K1 C0 M10] 或 3-Bit 直綁 M101/M100/M102）與階梯圖一致。',
      '檢查 STL S20 是否在 X1（LS1D）或 Y16 成立時轉移至 S21 並輸出 Y1（MC1）。',
    ],
  },
  ERR_Q2_AUTO_ALT_PUMP2: {
    section: '官方 一(1) 自動交替輪換',
    title: '第二次低水位須自動輪換啟動 #2 抽水機',
    officialRule:
      '自動交替模式下，#1 抽至滿水停止後（S21 → S22），下一次再降至低水位應輪換啟動 #2 抽水機（S22 → S23，MC2/PL2 紅燈），避免單機長期過度磨耗。',
    offlineChecklist: [
      '確認 S21 滿水（!X2）後轉移至待機狀態 S22（而非回到 S20）。',
      '確認 S22 再次遇低水位時轉移至 S23 並驅動 Y2（MC2）。',
    ],
  },
  ERR_Q2_RESERVOIR_EMPTY_STOP: {
    section: '官方 蓄水池缺水保護（COS2=1）',
    title: '蓄水池缺水時須立即停止抽水並令 PL5 亮紅燈',
    officialRule:
      '蓄水池浮球開關 COS2 切至位置 1（缺水）時，無論現行處於自動／手動／緊急抽水模式，均須立即切斷抽水機防空轉乾燒，並令 HMI PL5 亮紅燈顯示「缺水」。',
    offlineChecklist: [
      '檢查 COS2 位置 1（缺水）是否已正確接入 PLC（課本 X3）並驅動 PL5（Y15）。',
      '檢查主母線是否於 X3=ON 時執行 ZRST S10 S99 並回到 S10 等待 !X3 才恢復抽水。',
    ],
  },
  ERR_Q2_MANUAL_START_PUMP1: {
    section: '官方 一(2) 手動交替抽水（COS1=0）',
    title: '手動交替須以 PB2（手動操作）輪流啟停 #1 / #2',
    officialRule:
      'COS1 切於 0（手動交替）且蓄水池允許抽水、水塔未滿水時，第 1 次按放 PB2 啟動 #1、第 2 次停止 #1、第 3 次啟動 #2、第 4 次停止 #2，達滿水亦自動停機。',
    offlineChecklist: [
      '確認 HMI PB2 綁定 M 區位元（課本 M2，嚴禁綁定 X），且階梯圖使用邊緣觸發（LDF M2 或 LDP M2）避免按住連跳多狀態。',
      '確認 [CMP K1 C0 M10] 中 C0=1 時 M11(1=C0) → M100=ON 對應手動模式 S30。',
    ],
  },
  ERR_Q2_EMERGENCY_DUAL_START: {
    section: '官方 一(3) 緊急抽水（COS1=2）',
    title: '緊急抽水遇低水位應同步啟動 #1 與 #2 抽水機',
    officialRule:
      'COS1 切於 2（緊急抽水）且蓄水池允許抽水、水塔降至低水位時，#1 與 #2 須同時啟動全力抽水，達滿水（!X2）時同步停止。',
    offlineChecklist: [
      '確認 [CMP K1 C0 M10] 中 C0=2 時 M12(1<C0) → M102=ON 分派至緊急抽水 S40/S41。',
      '確認 S41 同時驅動 Y1（受 X13 保護）與 Y2（受 X14 保護），並於 LDI X2 返回 S40。',
    ],
  },
  ERR_Q2_SINGLE_OL_SWAP_AND_BZ: {
    section: '官方 五-1 單機過載保護與 10 秒警報',
    title: '單機過載須立即切換另台抽水並以 1Hz 響 BZ 10 秒',
    officialRule:
      '運轉中單一抽水機過載（如 TH1 跳脫）時，須立即停該機並自動由健康機（#2）接手，對應過載燈（PL3）亮紅，且 BZ 以 1Hz（0.5s ON / 0.5s OFF）斷續響 10 秒後自動停響。',
    offlineChecklist: [
      '檢查 S21/S31 在 !X13 且 X14=ON 時是否立即轉移至 S23/S33 讓 #2 接手。',
      '檢查過載監控 S100 是否在 STL 之前擷取運轉狀態（如 M35 = Y1|Y2），避免 Y1 同週期斷開造成 S100 漏抓跳脫。',
    ],
  },
  ERR_Q2_SINGLE_OL_BZ_10S_AUTOSTOP: {
    section: '官方 五-1 單機過載 10 秒自動停響',
    title: '單機過載 BZ 響滿 10 秒須自動停響',
    officialRule:
      '單機過載時 BZ 以 1Hz 斷續響滿 10 秒（T101 K100）後須自動停響，但過載指示燈（PL3/PL4）維持紅燈且另台健康機持續運轉。',
    offlineChecklist: [
      '確認單機過載狀態 S101 內具 100ms 計時器 T101 K100，並以 LDI T101 AND M8013 驅動 Y0（BZ）。',
    ],
  },
  ERR_Q2_DOUBLE_OL_BZ_NO_AUTOSTOP: {
    section: '官方 五-3 雙機過載持續 1Hz 警報',
    title: '雙機過載 BZ 須持續 1Hz 斷續響（不可於 10 秒自動停）',
    officialRule:
      '當 TH1 與 TH2 兩台均過載跳脫時，兩部抽水機立即全停，PL3/PL4 亮紅，且 BZ 以 1Hz（ON 0.5s / OFF 0.5s）持續斷續響，不於 10 秒自動停響，直到按下 HMI PB1（警報 OFF）才停響。',
    offlineChecklist: [
      '檢查雙機過載狀態 S102 是否直接以 LD M8013 → OUT Y0（勿串接 10 秒計時器常閉接點！）。',
      '確認 S101 單機過載中若第二台也跳脫（!X13 & !X14）有確實轉移進入 S102。',
    ],
  },
  ERR_Q2_DOUBLE_OL_PB1_SILENCE: {
    section: '官方 五-3 雙機過載 PB1 消音',
    title: '雙機過載按下 HMI PB1（警報 OFF）須停止 BZ 鳴響',
    officialRule:
      '雙機過載持續鳴響期間按下 HMI PB1（課本 M1），BZ 應立即停響並保持雙泵停機，直至 TH1 與 TH2 全部復歸始恢復待機。',
    offlineChecklist: [
      '確認 HMI PB1 綁定 M1 且於 S102 內透過 LD M1 → SET S103（消音鎖定態）停止輸出 Y0。',
    ],
  },
  ERR_Q2_TH_UNRESET_FLASH: {
    section: '官方 §7.2 TH 未復歸下解除 EMS 或重啟 PLC',
    title: '未復歸之過載燈須以 1Hz 紅燈閃爍且 BZ 停響',
    officialRule:
      '在 TH1 或 TH2 未復歸狀況下重啟 PLC 或解除已動作之 EMS 栓鎖時，未復歸 TH 對應之 PL3/PL4 須以 1Hz 閃紅燈（ON/OFF 各 0.5s）、BZ 停響且禁啟馬達，待全部 TH 復歸後始恢復待機。',
    offlineChecklist: [
      '檢查 M8002 開機與 S151（EMS 解除）在 !M34 時是否轉入 S200，並以 (!X13 & M8013 → Y13) / (!X14 & M8013 → Y14) 覆寫 1Hz 閃爍。',
    ],
  },
  ERR_Q2_OUTPUT_CONFIRM_CB1: {
    section: '官方 §7.4(1) PLC 輸出確認判斷（線圈未動作）',
    title: 'PLC 有輸出但 MC 未吸合（CB1/CB2 跳開）須鎖定全停全綠',
    officialRule:
      '當 PLC 有輸出（Y1/Y2=ON）卻因 CB1/CB2 跳開致對應 MC1-a/MC2-a（X11/X12）未閉合達確認時間（2 秒），所有負載與警報須全部 OFF、所有 HMI 指示燈亮綠燈、任何操作均無作用，須排除後 NFB OFF→ON 重啟。',
    offlineChecklist: [
      '檢查主母線是否以 (Y1&!X11 | !Y1&X11 | Y2&!X12 | !Y2&X12) 驅動 2 秒濾波計時器 T99 K20 → SET S300。',
      '確認關卡 2 HMI 將 PL1–PL6 綁定 Y11–Y16、EMS 綁定 Y17，且 STL S300 執行 ZRST S0 S299 與 ZRST Y0 Y17 強制全綠燈。',
    ],
  },
  ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC: {
    section: '官方 §7.4(1) PLC 輸出確認判斷（線圈誤動作）',
    title: 'PLC 未輸出但接觸器異常吸合須鎖定全停全綠',
    officialRule:
      '當 PLC 未輸出（Y1/Y2=OFF）但對應接觸器輔點（X11/X12）卻異常閉合達確認時間時，同樣須進入鎖定狀態（所有負載 OFF、所有 HMI 指示燈亮綠燈、任何操作無效）。',
    offlineChecklist: [
      '檢查 T99 條件是否同時涵蓋 (!Y1 & X11) 與 (!Y2 & X12) 兩項異常吸合分支。',
    ],
  },
  ERR_Q2_UNRUNNING_TH_LOCK: {
    section: '官方 §7.4(2) 未運轉電動機 TH 動作故障鎖定',
    title: '電動機未運轉時對應 TH 跳脫須鎖定全綠且操作無效',
    officialRule:
      '當 #1 或 #2 電動機未運轉（!Y & !MC輔點）卻發生其對應積熱電驛 TH 跳脫時，屬異常誤動作，所有負載與警報須全部 OFF、所有 HMI 指示燈亮綠燈、任何操作無效，僅 NFB OFF→ON 可復歸。',
    offlineChecklist: [
      '確認 ((LDF X13 & ANI Y1 & ANI X11) | (LDF X14 & ANI Y2 & ANI X12)) → SET S300 置於主母線且位於 STL 區間之前（避免正常運轉跳脫誤判）。',
      '確認主母線各指示燈（Y11–Y17）與模式切換重置皆串接 ANI S300，防止鎖定後仍誤亮紅燈或重啟步進。',
    ],
  },
};

export function lookupQ2RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = Q2_RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;

  if (failure.failCode.startsWith('ERR_HMI_')) {
    return {
      section: '關卡 2 人機介面（HMI）畫面合規檢核',
      title: 'HMI 畫面元件、文字或綠紅配色未符合 01300 官方規定',
      officialRule:
        '01300 第二題 HMI 須具備 14 處靜態文字（含應檢人姓名與崗位編號）、7 顆位元指示燈（PL1–PL6, EMS）、2 顆 M 區位元按鈕（PB1, PB2）、1 顆三段切換開關（COS1: 1/0/2），且全頁面按鈕與指示燈皆須「未動作綠、動作或異常紅」。',
      offlineChecklist: [
        '切回「關卡 2：繪製 HMI」，依右側 5 項合規清單逐一修正漏缺文字、位址或顏色。',
        '確認按鈕 PB1/PB2 與 COS1 僅寫入 M0–M1023，不可誤綁實體 X 輸入點。',
      ],
    };
  }

  return {
    section: `官方第二題（${failure.caseName}）`,
    title: failure.errorMsg || '兩部抽水機控制動作未符合官方規範',
    officialRule:
      '請比對 01300 第二題官方動作規範：確認外部接線（HMI 24V、NC Fail-Safe、CB1/CB2 串接）、HMI 位址綁定（M1/M2/M3 與 Y11–Y17）與步進階梯圖（CMP K1 C0 M10、單／雙過載 1Hz 警報與 §7.4 輸出確認鎖定）是否完全一致。',
    offlineChecklist: [
      `針對失敗目標 ${failure.failedComponent} 檢查外部 I/O 接線與 HMI 軟元件對照表。`,
      '檢查上方靜態程式切片中的主要條件、計時器 T99/T101 與 STL 狀態轉移。',
    ],
  };
}
