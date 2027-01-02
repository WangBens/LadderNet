import type { FailureReportItem } from '@laddernet/core-grader';
import type { Q1RagRuleEntry } from './q1KnowledgeBase.js';

const Q6_RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  PROX_POLARITY_MISMATCH: {
    section: '官方 §七 近接開關極性規定（PNP 源型 vs NPN 漏型）',
    title: '3 線式近接開關（PXS1–PXS6）極性與 PLC S/S 接線不符',
    officialRule:
      '依 108 第六題 §七，PNP 型近接開關動作時輸出 +24V，PLC S/S 必須接 0V（源型 Source）且一般開關共用 +24V；NPN 型動作時輸出 0V，PLC S/S 必須接 +24V（漏型 Sink）且一般開關共用 0V。',
    offlineChecklist: [
      '檢查關卡 1 頂部所選模式（PNP / NPN）是否與 PLC S/S 接線一致。',
      'PNP 模式確認 S/S → 0V；NPN 模式確認 S/S → +24V，且全部開關／過載共線與 S/S 呈互補極性。',
    ],
  },
  PROX_POWER_MISSING: {
    section: '官方 §七 3 線式近接開關供電',
    title: '近接開關 PXS1–PXS6 缺少 DC 24V（V+ 棕 / V- 藍）工作電源',
    officialRule:
      '3 線式電感近接開關內部含震盪與電晶體輸出級，V+（棕線）必須接 +24V、V-（藍線）必須接 0V，缺任一極皆無法驅動輸出。',
    offlineChecklist: [
      '確認 6 顆近接開關的 V+ 全部串接至 PLC 內部 +24V、V- 全部串接至 PLC 內部 0V。',
    ],
  },
  PROX_POWER_REVERSED: {
    section: '官方 §七 3 線式近接開關供電極性',
    title: '近接開關 V+ / V- 直流電源極性反接',
    officialRule:
      '近接開關 V+（棕）接反至 0V 或 V-（藍）接反至 +24V 會導致感測器無輸出甚至損壞。',
    offlineChecklist: [
      '檢查 PXS1–PXS6 頂部左側「+」接 +24V、右側「-」接 0V。',
    ],
  },
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §六.2 / §六.3 其它規定（過載與急停 1b NC 斷線保護）',
    title: 'PB6 (EMS)、SMC_OL 或 INV_OL 誤接為常開 1a 接點',
    officialRule:
      '依 §六.2 與 §六.3，過載接點（SMC / INV）與緊急停止開關（PB6）連接 PLC 之線路切斷時必須等同跳脫／急停，因此外部接線一律須採常閉 1b (NC) 接點。',
    offlineChecklist: [
      '切回關卡 1，將 PB6 切換為常閉 b 接點，並確認 SMC / INV 主體頂部過載端子設為 Tc–Tb (1b)。',
      '確認階梯圖使用 LDI X6 / LDI X17（常閉接點）作為觸發異常條件。',
    ],
  },
  ERR_Q6_AUTO_HYST_S3_TO_S2: {
    section: '官方 項次 貳-5（M2 上下不對稱遲滯控制）',
    title: '水位自 S3 降至 S2 時 M2 誤提前停機（破壞遲滯帶）',
    officialRule:
      '自動操作時 M2 於上升至 S3 加入 40% 低速，但水位下降至 S2 時 M2 必須維持 40% 運轉（PL2 閃爍），直到低於 S2（降至 S1，即 PXS2 OFF）才可停止 M2。',
    offlineChecklist: [
      '檢查自動 M2 低速步進（S41）退回 S40 的條件應為 LDI X12（PXS2 OFF），切勿誤寫為 LDI X13（PXS3 OFF）。',
    ],
  },
  ERR_Q6_STOP_COS0_ALL_OFF: {
    section: '官方 項次 陸（COS=0 停機全部輸出禁止）',
    title: 'COS 切至 0 停機時仍有指示燈（如水位訊息碼 PL4–PL6）未熄滅',
    officialRule:
      '當 COS 切於「0 停機」時，所有電動機、指示燈（含主母線驅動之水位訊息碼 PL4–PL6）及警報均須 OFF，且按任何按鈕皆無作用。',
    offlineChecklist: [
      '於主母線加入「LDI X0 ANDI X10 → OUT M8034」統一禁止全部實體 Y 輸出。',
      '同步透過「(LD X0 OR X10) → PLF M11 → SET S0」在切離手／自動時重置並進步進狀態。',
    ],
  },
  ERR_Q6_SMC_OL_TRIP: {
    section: '官方 項次 柒（SMC / INV 雙過載與急停差異）',
    title: '過載跳脫時須全停、BZ 恆響且 PL4–PL6 同步 1Hz 閃爍',
    officialRule:
      '運轉中 SMC 或 INV 過載跳脫時須立即停轉 M1/M2、切斷 MC1/MC2 與 SV (PL3)、BZ 恆響、PL4–PL6 以 1Hz 同步閃爍；過載復歸後 BZ 停響，按 PB5 方恢復初始待機。',
    offlineChecklist: [
      '確認異常步進 S100 執行 ZRST S0 S99 切斷全部分支，並以 M8013 雙線圈驅動 Y4/Y5/Y6 閃爍。',
      '確認 S100 中以 LDI X17 驅動 Y0 (BZ) 恆響（不含 M8013），且 S100→S0 須同時滿足 X6 AND X17 AND X5。',
    ],
  },
};

const Q6_DEFAULT_RULE: Q1RagRuleEntry = {
  section: '108 第六題 01300-10802106「污水池排放控制」綜合檢核',
  title: '請依序檢查 3 線近接極性、並進分歧條件、遲滯界線與 M8034 輸出禁止',
  officialRule:
    '第 6 題結合自動 12 步上下遲滯（M1: S2啟/S1停、M2: S3 40%/S4 100%/S2停、SV: S6關/S5開、BZ: S5 1Hz）、手動水位限制（SV<S5、M1≥S2、M2≥S3 40% 恆亮）、COS=0 M8034 全禁、以及 EMS / 雙過載保護。',
  offlineChecklist: [
    '先核對右側 I/O 對照表：PNP/NPN 極性、6 顆 PXS1–6、INV COM/FWD/SPS 無壓隔離與 EMS/OL 1b NC。',
    '檢查階梯圖並進分歧：S1（自動）同時 SET S20/S30/S40/S50/S60；S2（手動）同時 SET S20/S70/S80/S90。',
    '檢查手動 M2（S91）PL2 須恆亮（不串 M8013），而自動 M2 40%（S41）PL2 須 1Hz 閃爍。',
  ],
};

export function lookupQ6RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = Q6_RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;
  if (failure.failCode.startsWith('ERR_Q6_STOP_COS0_')) {
    return Q6_RULE_BY_FAIL_CODE.ERR_Q6_STOP_COS0_ALL_OFF!;
  }
  if (failure.failCode.includes('OL_')) {
    return Q6_RULE_BY_FAIL_CODE.ERR_Q6_SMC_OL_TRIP!;
  }
  if (failure.failCode.startsWith('PROX_')) {
    return Q6_RULE_BY_FAIL_CODE.PROX_POLARITY_MISMATCH!;
  }
  return Q6_DEFAULT_RULE;
}
