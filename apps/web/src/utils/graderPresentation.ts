import type {
  CaseGradeResult,
  FailureReportItem,
  GradeReport,
} from '@laddernet/core-grader';

export interface PriorityFixSuggestion {
  componentId: string;
  displayName: string;
  primaryHits: number;
  secondaryHits: number;
  totalHits: number;
  affectedCases: number;
  firstCaseId: string;
  firstFailure: FailureReportItem;
}

export interface CandidateGradeSummary {
  passed: boolean;
  /** 不含硬體／HMI 合規之官方功能測項總數（第 1 題 11 大項、第 2 題 9 大項） */
  functionalCaseCount: number;
  /** 主要功能有錯誤的功能測項數 */
  failedPrimaryCaseCount: number;
  /** 主要功能有錯誤的功能測項數（別名） */
  primaryFailedCaseCount: number;
  /** 主要通過但含次要扣分的功能測項數 */
  secondaryOnlyFailedCaseCount: number;
  /** 全部完全通過的功能測項數（主、次皆 0 錯） */
  passedFunctionalCaseCount: number;
  /** 全部完全通過的功能測項數（別名） */
  fullyPassedFunctionalCount: number;
  /** 硬體與 HMI 合規是否通過 */
  compliancePassed: boolean;
  complianceCaseId: string | null;
  /** 主要功能人話結論 */
  primaryHeadline: string;
  /** 次要功能人話結論 */
  secondaryHeadline: string;
  secondaryWithinLimit: boolean;
  secondaryOverBy: number;
  /** 影響最多評分點的前 2 項優先修復建議 */
  priorityFixes: PriorityFixSuggestion[];
  /** 一句話「離合格還差」行動建議 */
  prioritySummaryLine: string | null;
}

const COMPONENT_LABELS: Record<string, string> = {
  MC1: 'MC1（#1 馬達電磁接觸器）',
  MC2: 'MC2（#2 馬達電磁接觸器）',
  MC3: 'MC3（M3 第三段馬達）',
  PL1: 'PL1（#1 運轉指示燈）',
  PL2: 'PL2（#2 運轉指示燈）',
  PL3: 'PL3（M3 運轉／#1 過載指示燈）',
  PL4: 'PL4（電源／#2 過載指示燈）',
  PL5: 'PL5（過載／蓄水池指示燈）',
  PL6: 'PL6（水塔水位指示燈）',
  BZ: 'BZ（過載警報蜂鳴器）',
  PB6: 'PB6（緊急停止／安全電驛）',
  EMS: 'EMS（緊急停止開關／指示燈）',
  COS1: 'COS1（HMI 三段模式切換）',
  COS2: 'COS2（蓄水池浮球開關）',
  LS1D: 'LS1D（水塔下水位浮球）',
  LS1U: 'LS1U（水塔上水位浮球）',
  CB1: 'CB1（MC1 串接斷路器）',
  CB2: 'CB2（MC2 串接斷路器）',
  TH1: 'TH1（#1 積熱電驛）',
  TH2: 'TH2（#2 積熱電驛）',
  TH3: 'TH3（M3 積熱電驛）',
  SR: 'SR（安全電驛模組）',
  HMI: 'HMI（7 吋人機介面組態）',
  FORCE_MC1: 'MC1 強制吸合異常（輸出確認）',
  FORCE_MC2: 'MC2 強制吸合異常（輸出確認）',
  SERVO: 'SDE-010A2 伺服驅動器',
  SLIDE: '滾珠螺桿滑台定位機構',
  DOG: 'DOG（原點近點感測器）',
  LSL: 'LSL（左極限安全感測器）',
  LSR: 'LSR（右極限安全感測器）',
  MPG: 'MPG（手搖輪脈波產生器）',
  START: 'START（運轉啟動按鈕）',
  STOP: 'STOP（循環停止按鈕）',
  HOME: 'HOME（原點復歸按鈕）',
  SAVE: 'SAVE（位置教導儲存按鈕）',
  LT1: 'LT1（高位準偵測器 COS1）',
  LT2: 'LT2（中位準偵測器 COS2）',
  LT3: 'LT3（低位準偵測器 COS3）',
  COS4: 'COS4（1手動/0BZ停/2自動）',
  COS5: 'COS5 / LS-G（出料閘門限位）',
  PB1: 'PB1（按鈕開關）',
  PB2: 'PB2（按鈕開關）',
  PB3: 'PB3（復歸／出料按鈕）',
  PB4: 'PB4（緊急停止按鈕）',
  TH: 'TH（積熱電驛）',
  COS: 'COS（手動／自動模式選擇開關）',
  LS1: 'LS1（門全開極限開關）',
  LS2: 'LS2（門全閉極限開關）',
  PH: 'PH（紅外線活體感測器）',
  DSW: 'DSW（4 位 BCD 指撥開關）',
  LOADCELL: 'FBs-1HLC5 秤重模組（RS-485）',
  D0: 'HMI 設定值顯示（D0）',
  D1: 'HMI 切斷值顯示（D1）',
  D2: 'HMI 計量值顯示（D2）',
  D3: 'HMI 倒數計時器（D3）',
  // Phase 8.2：第 6 題實體與衍生元件標籤
  PB5: 'PB5（故障復歸／警報消音按鈕）',
  PXS1: 'PXS1（S1 水位近接開關）',
  PXS2: 'PXS2（S2 水位近接開關）',
  PXS3: 'PXS3（S3 水位近接開關）',
  PXS4: 'PXS4（S4 水位近接開關）',
  PXS5: 'PXS5（S5 水位近接開關）',
  PXS6: 'PXS6（S6 水位近接開關）',
  SMC_START: 'SMC 緩啟動控制電驛 R',
  SMC_BYPASS: 'SMC 緩啟動完成旁路接點',
  SMC_OL: 'SMC 緩啟動器過載接點',
  INV_FWD: 'INV 變頻器正轉指令 FWD',
  INV_SPS: 'INV 變頻器 40% 多段速指令 SPS',
  INV_OL: 'INV 變頻器過載接點',
  M1_STARTING: 'M1 泵浦（緩啟動 3 秒中）',
  M1_RUNNING: 'M1 泵浦（緩啟動完成全速）',
  M1_ACTIVE: 'M1 泵浦（3HP 抽水機）',
  M2_LOW: 'M2 泵浦（變頻 40% 低速 24Hz）',
  M2_HIGH: 'M2 泵浦（變頻 100% 高速 60Hz）',
  M2_ACTIVE: 'M2 泵浦（1HP 變頻抽水機）',
  SV: 'SV 污水進水電磁閥（以 PL3 代測）',
  PLC: 'PLC 主機',
  SYSTEM: '系統整體狀態',
};

export const FAIL_CODE_LABELS: Readonly<Record<string, string>> = {
  // 接線與供電診斷
  SHORT_CIRCUIT: '直流電源短路',
  AC_SHORT_CIRCUIT: '交流電源短路',
  AC_DC_MIXED: '交直流迴路混接',
  DC_SOURCE_CONFLICT: '雙直流電源並聯衝突',
  WIRE_COLOR_MISMATCH: '交直流線色錯誤',
  MISSING_PLC_AC_POWER: 'PLC 尚未接 AC 電源',
  MISSING_PSU_AC_POWER: '外掛 PSU 尚未接 AC 電源',
  MISSING_SR_DC_POWER: '安全電驛尚未接 DC 24V',
  MISSING_HMI_DC_POWER: 'HMI 尚未接外掛 DC 24V',
  MISSING_SS_POWER: 'PLC 共用端 S/S 尚未供電',
  MISSING_LOADCELL_POWER: '秤重模組 FBs-1HLC5 尚未接 DC 24V 電源',
  LOADCELL_POLARITY_REVERSED: '秤重模組 FBs-1HLC5 DC 24V 電源極性反接',
  RS485_SHORT_CIRCUIT: 'RS-485 通訊線 D+ 與 D- 短路',
  RS485_POLARITY_REVERSED: 'RS-485 通訊線 D+ 與 D- 極性接反',
  MISSING_RS485_WIRING: 'PLC CH2 與 FBs-1HLC5 RS-485 尚未接妥',
  MISSING_DSW_WIRING: '4 位 BCD 指撥開關 DSW 尚未接線完整',

  // 第 4 題官方 5 大項（55 次要點）
  ERR_Q4_COMP_LT3: '低位準 LT3（6% 補償）切斷值 D1 或計量值 D2 不符',
  ERR_Q4_COMP_LT2: '中位準 LT2（12% 補償）切斷值 D1 不符',
  ERR_Q4_COMP_LT1: '高位準 LT1（20% 補償）切斷值 D1 不符',
  ERR_Q4_COMP_DSW_DYNAMIC_6: '動態變更指撥設定值時 LT3（6% 補償）切斷值 D1 未正確重算',
  ERR_Q4_COMP_DSW_DYNAMIC_12: '動態變更指撥設定值時 LT2（12% 補償）切斷值 D1 未正確重算',
  ERR_Q4_COMP_DSW_DYNAMIC_20: '動態變更指撥設定值時 LT1（20% 補償）切斷值 D1 未正確重算',
  ERR_Q4_MANUAL_PB3_OPEN: '手動按 PB3 未開啟出料閘門 MC2 / PL2',
  ERR_Q4_LSG_INTERLOCK_MANUAL: '出料閘門未關妥（LS-G 未動作）時按 PB2 應禁止下料',
  ERR_Q4_MANUAL_POST_ZERO_5S: '手動出料歸零後 5 秒倒數關閘期間狀態不符',
  ERR_Q4_MANUAL_GATE_CLOSE: '手動出料歸零滿 5 秒後閘門未關閉復歸',
  ERR_Q4_MANUAL_FILL_A: '手動 LT1 滿位（20% 補償）下料狀態不符',
  ERR_Q4_MANUAL_STOP_10: '手動達 LT1 切斷值 A 後 M1/PL1 未停止',
  ERR_Q4_MANUAL_FILL_B: '手動切至 LT2（12% 補償）續下料狀態不符',
  ERR_Q4_MANUAL_STOP_30: '手動達 LT2 切斷值 B 後 M1/PL1 未停止',
  ERR_Q4_MANUAL_FILL_C: '手動切至 LT3（6% 補償）續下料狀態不符',
  ERR_Q4_MANUAL_STOP_40: '手動達 LT3 切斷值 C 後 M1/PL1 未停止',
  ERR_Q4_MANUAL_LOW_LT3_BLOCK: '料位低於 LT3（0% 補償）時應鎖住禁止下料',
  ERR_Q4_MANUAL_RESUME_LT3: '恢復 LT3 滿位後手動下料恢復異常',
  ERR_Q4_MANUAL_CUTOFF_STOP: '手動按住 PB2 達切斷值（D2 ≥ D1）時未強制停止下料',
  ERR_Q4_MANUAL_DISCHARGE_40: '手動出料排空流程狀態不符',
  ERR_Q4_AUTO_RESIDUAL_15S: '自動模式有殘留料時 15 秒倒數或 PB1 封鎖不符',
  ERR_Q4_AUTO_RESIDUAL_DISCHARGE: '殘料 15 秒到未自動開啟 MC2/PL2 排空',
  ERR_Q4_AUTO_RESIDUAL_DONE: '殘料排空歸零後未立即關閘復歸',
  ERR_Q4_AUTO_LSG_START_BLOCK: '閘門未關妥（LS-G 未動作）時按 PB1 應禁止自動計量',
  ERR_Q4_AUTO_LT2_BLOCK: '自動模式料位低於 LT2 時按 PB1 必須封鎖禁止啟動下料',
  ERR_Q4_AUTO_BATCH1_FILL: '自動第 1 次計量下料（MC1/PL1）不符',
  ERR_Q4_AUTO_BATCH1_WAIT5S: '自動第 1 次下料達切斷值後 5 秒倒數停頓不符',
  ERR_Q4_AUTO_BATCH1_DISCHARGE: '自動第 1 次開閘出料（MC2/PL2）不符',
  ERR_Q4_AUTO_LSG_INTERBATCH_BLOCK: '自動批次間閘門未關妥（LS-G 未動作）時不可進入下一階段',
  ERR_Q4_AUTO_WAIT3S_1: '自動第 1 次排空後 3 秒倒數待機不符',
  ERR_Q4_AUTO_BATCH2_FILL: '自動第 2 次計量下料不符',
  ERR_Q4_AUTO_BATCH2_WAIT5S: '自動第 2 次下料後 5 秒倒數不符',
  ERR_Q4_AUTO_BATCH2_DISCHARGE: '自動第 2 次開閘出料不符',
  ERR_Q4_AUTO_WAIT3S_2: '自動第 2 次排空後 3 秒倒數待機不符',
  ERR_Q4_AUTO_BATCH3_FILL: '自動第 3 次計量下料不符',
  ERR_Q4_AUTO_BATCH3_WAIT5S: '自動第 3 次下料後 5 秒倒數不符',
  ERR_Q4_AUTO_BATCH3_DISCHARGE: '自動第 3 次開閘出料不符',
  ERR_Q4_AUTO_COOLDOWN_10S_BLOCK: '自動 3 次完成後 10 秒冷卻倒數期間應封鎖 PB1',
  ERR_Q4_AUTO_CYCLE2_START: '10 秒冷卻結束後按 PB1 未能啟動下一週期',
  ERR_Q4_EMS_FILL_BZ: '下料中按緊急停止 PB4 未停機或 BZ 未 0.5s 斷續響',
  ERR_Q4_EMS_COS0_PL3: '急停後切 COS4=0 未消音 BZ 或未點亮警報燈 PL3',
  ERR_Q4_EMS_RECOVER_15S: '解除急停回自動模式時殘料 15 秒倒數不符',
  ERR_Q4_EMS_RESIDUAL_DISCHARGE: '急停復歸 15 秒到未自動排清殘料',
  ERR_Q4_EMS_RESTART_FILL: '急停殘料排清後重新啟動下料不符',
  ERR_Q4_EMS_RESTART_WAIT5S: '急停復歸再啟動後 5 秒倒數不符',
  ERR_Q4_EMS_RESTART_DISCHARGE: '急停復歸再啟動後開閘出料不符',
  ERR_Q4_EMS_DISCHARGE_BZ: '出料中按緊急停止 PB4 未關閘或 BZ 未 0.5s 斷續響',
  ERR_Q4_EMS_DISCHARGE_PL3: '出料中急停切 COS4=0 未消音 BZ 或未亮 PL3',
  ERR_Q4_EMS_DISCHARGE_RECOVER_15S: '出料中急停解除復歸後 15 秒殘料清料不符',
  ERR_Q4_TH_OVERLOAD: '積熱電驛 TH 跳脫未全停機、BZ 未連續響或復歸狀態不符',
  ERR_Q4_TH_RESET_BZ_OFF: '積熱電驛 TH 復歸後警報蜂鳴器 BZ 未立即停響',
  ERR_Q4_OUTAGE_START_DISCHARGE: '停電測試前置開閘出料狀態不符',
  ERR_Q4_OUTAGE_UNDER_5S_RESUME: '出料中斷電 ≤5 秒復電後未自動維持出料（MC2/PL2）',
  ERR_Q4_OUTAGE_OVER_5S_LOCK: '出料中斷電 >5 秒復電後不可自動續排，須鎖定待手動清料',
  ERR_Q4_OUTAGE_OVER_5S_PB1_BLOCKED: '斷電 >5 秒復電鎖定期間按 PB1 必須無作用',
  ERR_Q4_OUTAGE_OVER_5S_PB3: '斷電 >5 秒復電後於 COS4=2 按 PB3 未開啟出料閘門',
  ERR_Q4_OUTAGE_PB3_HOLD_5S: '斷電 >5 秒手動清料歸零後 5 秒倒數續開不符',
  ERR_Q4_OUTAGE_PB3_RECOVER: '斷電 >5 秒手動清料歸零滿 5 秒後未關閘復歸',

  // 編譯與硬體合規
  ERR_COMPILE_FAILED: '階梯圖編譯失敗',
  ERR_PRIMARY_MISMATCH: '主要控制動作不符',
  ERR_SECONDARY_MISMATCH: '次要指示燈／警報不符',
  ERR_PL_DIRECT_PLC_DRIVE: '運轉燈未經 MC 輔助接點（禁止 PLC 直驅）',
  ERR_MC_INTERLOCK_MISSING: 'MC1 與 MC2 缺少外部常閉硬體互鎖',
  ERR_EMO_DIRECT_TO_PLC: '緊急停止未經安全電驛切斷',
  ERR_TH_NOT_FAILSAFE_NC: '保護開關未採常閉 (NC) 接法',
  ERR_SERVO_OPC_OPEN: '伺服脈波光耦共陽極 OPC 未接 24V',
  ERR_SERVO_OPC_MISSING: '伺服 CN1-7 (OPC) 未接 24V（滑台無法位移）',
  ERR_SERVO_SG_OPEN: '伺服訊號地 SG 未接回直流 0V',
  ERR_SERVO_SG_MISSING: '伺服 CN1-24 (SG) 未接 0V（SON/RDY 失效）',
  ERR_LIMIT_NOT_FAILSAFE_NC: '左右極限 LSL/LSR 未採 Light-ON 常閉 (NC) 安全接法',
  ERR_LIMIT_NOT_LIGHT_ON_NC: '左右極限 LSL/LSR 未將 L 跨接 V+（Light-ON NC）',
  ERR_DOG_NOT_DARK_ON_NO: '原點光電 DOG 未採 Dark-ON 常開 (NO) 接法（L 腳須懸空）',
  MPG_X5_CONFLICT: '手搖輪 C253 佔用 X4/X5，嚴禁重複接線至 X5',
  PROX_POWER_MISSING: '3 線式近接開關（PXS1–PXS6）缺少 DC 24V 供電或未接 OUT',
  PROX_POWER_REVERSED: '3 線式近接開關（PXS1–PXS6）DC 24V 電源正負極反接',
  PROX_POLARITY_MISMATCH: '3 線式近接開關（PNP/NPN）與 PLC 輸入共用端 S/S 極性不符',
  // 第 6 題官方 7 大項（69 次要點）
  ERR_Q6_INIT_IDLE: '受電初始停機狀態不應有馬達、接觸器或電磁閥動作',
  ERR_Q6_AUTO_START_PB1: '自動模式按 PB1 未投入 MC1/MC2 或未開啟 SV (PL3)',
  ERR_Q6_AUTO_S1: '水位升至 S1 未亮訊息碼 1 (PL6) 或馬達誤動作',
  ERR_Q6_AUTO_S2_STARTING: '水位升至 S2 未啟動 M1 緩啟動或 PL1 未 1Hz 閃爍',
  ERR_Q6_AUTO_S2_RUNNING: '緩啟動滿 3 秒後 M1 未轉額定正轉或 PL1 未轉恆亮',
  ERR_Q6_AUTO_S3_M2_LOW: '水位升至 S3 未啟動 M2 40% 低速或 PL2 未閃爍',
  ERR_Q6_AUTO_HYST_S3_TO_S2: '水位由 S3 降至 S2 遲滯區間 M2 不應提前停機',
  ERR_Q6_AUTO_S2_BACK_S3: '水位自 S2 再升回 S3 維持狀態異常',
  ERR_Q6_AUTO_S4_M2_HIGH: '水位升至 S4 未切換 M2 100% 高速或 PL2 未恆亮',
  ERR_Q6_AUTO_S5_BZ: '水位升至 S5 未亮訊息碼 5 或 BZ 未 1Hz 斷續響',
  ERR_Q6_AUTO_S5_PB5_MUTE: '水位 S5 按 PB5 未能消音 BZ',
  ERR_Q6_AUTO_S5_TO_S4: '水位降至 S4 訊息碼或 BZ 重置異常',
  ERR_Q6_AUTO_S5_RETRIGGER_BZ: '水位降至 S4 再升回 S5 時 BZ 未重新 1Hz 斷續響',
  ERR_Q6_AUTO_S6_SV_OFF: '水位升至 S6 未切斷 SV (PL3 熄) 或未亮訊息碼 6',
  ERR_Q6_AUTO_S6_TO_S5_SV_HOLD_OFF: '水位自 S6 降至 S5 時 SV (PL3) 不可提前重開',
  ERR_Q6_AUTO_S5_PB5_MUTE_2: '水位下降於 S5 按 PB5 未消音或 SV 誤開',
  ERR_Q6_AUTO_S5_TO_S4_SV_ON: '水位下降低於 S5 至 S4 時未重新開啟 SV (PL3)',
  ERR_Q6_AUTO_S4_TO_S3_M2_LOW: '水位下降低於 S4 至 S3 未切回 M2 40% 低速與 PL2 閃爍',
  ERR_Q6_AUTO_EMS_STOP: '自動運轉中按 PB6 (EMS) 未全停或 PL4–PL6 未同步閃爍',
  ERR_Q6_AUTO_EMS_UNLATCH_HOLD: '解除 EMS 栓鎖未按 PB5 前須維持閃爍且不可自啟',
  ERR_Q6_AUTO_EMS_PB5_RESET: '解除 EMS 後按 PB5 未恢復待機或訊息碼顯示異常',
  ERR_Q6_AUTO_RESUME_S3_STARTING: '水位在 S3 復歸按 PB1 未同時啟動 M1 緩啟動與 M2 40%',
  ERR_Q6_AUTO_RESUME_S3_RUNNING: '水位在 S3 復歸滿 3 秒後 M1 未轉恆亮全速',
  ERR_Q6_AUTO_DOWN_S2: '水位降至 S2 時 M1/M2(40%) 未持續運轉',
  ERR_Q6_AUTO_DOWN_S1_M2_STOP: '水位低於 S2 降至 S1 未停止 M2 或 M1 誤停',
  ERR_Q6_AUTO_DOWN_S0_M1_STOP: '水位低於 S1 未停止 M1 或 SV 誤關閉',
  ERR_Q6_MAN_SV_IDLE: '手動模式按 PB1 前不應有負載動作',
  ERR_Q6_MAN_PB1_MC: '手動模式按 PB1 未投入 MC1 與 MC2',
  ERR_Q6_MAN_S5_CODE: '手動模式水位 S5 訊息碼顯示異常或 BZ 誤響',
  ERR_Q6_MAN_SV_S5_BLOCK: '手動模式水位達 S5 時按 PB2 應禁止開啟 SV',
  ERR_Q6_MAN_SV_S1_READY: '手動模式水位降至 S1 狀態異常',
  ERR_Q6_MAN_SV_ON_1: '手動模式第 1 次按 PB2 未開啟 SV (PL3)',
  ERR_Q6_MAN_SV_OFF_1: '手動模式第 2 次按 PB2 未關閉 SV (PL3)',
  ERR_Q6_MAN_SV_ON_2: '手動模式第 3 次按 PB2 未再次開啟 SV',
  ERR_Q6_MAN_SV_OFF_2: '手動模式第 4 次按 PB2 未再次關閉 SV',
  ERR_Q6_MAN_M1_S3_CODE: '手動 M1 測試水位 S3 待機顯示異常',
  ERR_Q6_MAN_M1_START_1: '手動第 1 次按 PB3 未啟動 M1 緩啟動或 PL1 未閃爍',
  ERR_Q6_MAN_M1_RUN_1: '手動 M1 緩啟動滿 3 秒未轉恆亮全速',
  ERR_Q6_MAN_M1_STOP_1: '手動第 2 次按 PB3 未停止 M1',
  ERR_Q6_MAN_M1_START_2: '手動第 3 次按 PB3 未重啟 M1 緩啟動',
  ERR_Q6_MAN_M1_RUN_2: '手動第 3 次按 PB3 滿 3 秒未轉恆亮全速',
  ERR_Q6_MAN_M1_EMS: '手動 M1 運轉中按 EMS 未停機或 PL4–PL6 未閃爍',
  ERR_Q6_MAN_M1_EMS_HOLD: '手動 M1 解除 EMS 未按 PB5 前未維持閃爍停機',
  ERR_Q6_MAN_M1_EMS_RESET: '手動 M1 按 PB5 未恢復待機',
  ERR_Q6_MAN_M1_RESTART_1: '手動 M1 復歸後按 PB1+PB3 未啟動緩啟動',
  ERR_Q6_MAN_M1_RESTART_2: '手動 M1 復歸再啟動滿 3 秒未轉全速恆亮',
  ERR_Q6_MAN_M1_LOW_S2_STOP: '手動 M1 水位低於 S2 未立即停機',
  ERR_Q6_MAN_M1_LOW_S2_BLOCK: '手動模式水位低於 S2 按 PB3 應禁止啟動 M1',
  ERR_Q6_MAN_M2_S5_CODE: '手動 M2 測試水位 S5 待機顯示異常',
  ERR_Q6_MAN_M2_START_1: '手動第 1 次按 PB4 未啟動 M2 40% 或 PL2 未恆亮',
  ERR_Q6_MAN_M2_STOP_1: '手動第 2 次按 PB4 未停止 M2',
  ERR_Q6_MAN_M2_START_2: '手動第 3 次按 PB4 未重啟 M2 40% 低速',
  ERR_Q6_MAN_M2_EMS: '手動 M2 運轉中按 EMS 未停機或 PL4–PL6 未閃爍',
  ERR_Q6_MAN_M2_EMS_HOLD: '手動 M2 解除 EMS 未按 PB5 前未維持閃爍停機',
  ERR_Q6_MAN_M2_EMS_RESET: '手動 M2 按 PB5 未恢復待機',
  ERR_Q6_MAN_M2_RESTART: '手動 M2 復歸後按 PB1+PB4 未重啟 40% 低速',
  ERR_Q6_MAN_M2_LOW_S3_STOP: '手動 M2 水位低於 S3 未立即停機',
  ERR_Q6_STOP_COS0_ALL_OFF: 'COS 切至 0 時所有馬達、燈號（含訊息碼）與警報未全熄',
  ERR_Q6_STOP_COS0_PB1_IGNORED: 'COS=0 停機下按 PB1 必須無作用',
  ERR_Q6_OL_PRE_S2_START: '過載測試前置 S2 緩啟動異常',
  ERR_Q6_OL_PRE_S2_RUN: '過載測試前置 S2 全速異常',
  ERR_Q6_OL_PRE_S5: '過載測試前置 S5 全速與 BZ 斷續響異常',
  ERR_Q6_SMC_OL_TRIP: '緩啟動器 SMC 過載未全停、BZ 未恆響或 PL4–PL6 未閃爍',
  ERR_Q6_SMC_OL_RESET_BZ_OFF: 'SMC 過載復歸後 BZ 未停響或 PL4–PL6 未續閃',
  ERR_Q6_SMC_OL_PB5_RECOVER: 'SMC 過載復歸後按 PB5 未恢復待機',
  ERR_Q6_OL_RESUME_S5_START: 'S5 復歸按 PB1 未同步啟動 M1 緩啟動、M2 100% 與 BZ 斷續響',
  ERR_Q6_OL_RESUME_S5_RUN: 'S5 復歸滿 3 秒後 M1 未轉恆亮全速',
  ERR_Q6_INV_OL_TRIP: '變頻器 INV 過載未全停、BZ 未恆響或 PL4–PL6 未閃爍',
  ERR_Q6_INV_OL_RESET_BZ_OFF: 'INV 過載復歸後 BZ 未停響或 PL4–PL6 未續閃',
  ERR_Q6_INV_OL_PB5_RECOVER: 'INV 過載復歸後按 PB5 未恢復待機',
  // 第 3 題官方 9 大項
  ERR_Q3_POWER_ON_DELAY_EARLY: '送電未滿 5 秒前 MC1/SON 提前吸合',
  ERR_Q3_POWER_ON_READY: '送電滿 5 秒後 MC1 未吸合就緒',
  ERR_Q3_JOG_FREQ_CALC: '寸動／連續速度與輸出頻率 kHz 換算不符',
  ERR_Q3_MOVE_STEP_10: '移動量第 1 次切換未變為 10 mm',
  ERR_Q3_MOVE_STEP_20: '移動量第 2 次切換未變為 20 mm',
  ERR_Q3_MOVE_STEP_WRAP: '移動量第 3 次切換未循環回 5 mm',
  ERR_Q3_JOG_PLUS_STEP: '短按 JOG+ 單步進給距離或轉速不符',
  ERR_Q3_JOG_MINUS_STEP: '短按 JOG- 反向單步進給距離或轉速不符',
  ERR_Q3_JOG_PLUS_STEP_10MM: '切換移動量 10mm 後短按 JOG+ 實走位移不符',
  ERR_Q3_JOG_BEFORE_TC_PREMATURE: '長按 JOG 未滿 TC 時間前提前啟動高速連續進給',
  ERR_Q3_JOG_PLUS_CONT: '長按 JOG+ 超過 TC 未轉高速連續右行',
  ERR_Q3_JOG_PLUS_STOP: '放開 JOG+ 後滑台未立即停止',
  ERR_Q3_JOG_MINUS_CONT: '長按 JOG- 超過 TC 未轉高速連續左行',
  ERR_Q3_HOME_HIGH_SPEED: '按 HOME 後 150rpm 復歸或 A 點閃爍不符',
  ERR_Q3_HOME_CREEP_DOG: '觸及 DOG 後未減速至 10rpm 爬行',
  ERR_Q3_HOME_DONE: '離開 DOG 下緣後未停於 0.0mm 或 A 未停閃',
  ERR_Q3_MPG_X1: '手搖輪 ×1 倍率位移量不符',
  ERR_Q3_MPG_X10: '手搖輪 ×10 倍率位移量不符',
  ERR_Q3_MPG_X100_B: '手搖輪 ×100 倍率位移量不符',
  ERR_Q3_SAVE_B: '按 SAVE 存入 B 點或 3 秒閃爍不符',
  ERR_Q3_SAVE_C: '按 SAVE 存入 C 點或 3 秒閃爍不符',
  ERR_Q3_SAVE_D: '按 SAVE 存入 D 點或 3 秒閃爍不符',
  ERR_Q3_LSR_PROTECT: '觸及右極限 LSR 未停機或未彈出 M351',
  ERR_Q3_LSR_JOG_PLUS_BLOCKED: '位於右極限 LSR 時按 JOG+ 未禁止越限右行',
  ERR_Q3_LSR_JOG_MINUS_ESCAPE: '位於右極限 LSR 時按 JOG- 無法反向點動脫離或清除 M351',
  ERR_Q3_LSL_PROTECT_NEG: '觸及左極限 LSL 未停機、未彈 M350 或負值不符',
  ERR_Q3_LSL_JOG_MINUS_BLOCKED: '位於左極限 LSL 時按 JOG- 未禁止越限左行',
  ERR_Q3_LSL_JOG_PLUS_ESCAPE: '位於左極限 LSL 時按 JOG+ 無法正向點動脫離或清除 M350',
  ERR_Q3_STEP_MODE_LABEL: 'COS1=0 單步模式顯示不符',
  ERR_Q3_STEP_TO_B: '單步往 B 點速度或 B 閃爍不符',
  ERR_Q3_STEP_AT_B: '單步抵達 B 點停止位置或停閃不符',
  ERR_Q3_STEP_B_TO_C_REV: '單步由 B 往 C 反向左行定位不符',
  ERR_Q3_STEP_C_TO_D: '單步由 C 往 D 右行定位不符',
  ERR_Q3_STEP_D_TO_A: '單步由 D 回原點 A 復歸不符',
  ERR_Q3_STEP_RETURNED_A: '單步回到原點 A 停止狀態不符',
  ERR_Q3_STEP_MID_COS1_HOLD: '陸-12：單步途中切 COS1=1 應維持現狀',
  ERR_Q3_STEP_ARRIVE_B_MODE_CHANGE: '陸-13：抵達 B 後應停住並轉連續模式顯示',
  ERR_Q3_NON_ORIGIN_START_IGNORED: '陸-14：非原點按 START 必須無作用',
  ERR_Q3_AUTO_DWELL_B: '連續運轉到達 B 後停留時間不符',
  ERR_Q3_AUTO_DWELL_A_T0: '連續運轉回到原點 A 後未完整停留 T0 時間',
  ERR_Q3_AUTO_DWELL_B_T1: '連續運轉抵達 B 點後未完整停留 T1 時間',
  ERR_Q3_AUTO_DWELL_C_T2: '連續運轉抵達 C 點後未完整停留 T2 時間',
  ERR_Q3_AUTO_DWELL_D_T3: '連續運轉抵達 D 點後未完整停留 T3 時間',
  ERR_Q3_AUTO_LEAVE_B_AFTER_T1: 'B 點停留 T1 屆滿後未準時往 C 移動',
  ERR_Q3_AUTO_LEAVE_C_AFTER_T2: 'C 點停留 T2 屆滿後未準時往 D 移動',
  ERR_Q3_AUTO_LEAVE_D_AFTER_T3: 'D 點停留 T3 屆滿後未準時回原點 A',
  ERR_Q3_AUTO_SECOND_CYCLE: '連續運轉未自動進入第二循環',
  ERR_Q3_AUTO_STOP_NO_IMMEDIATE_HALT: '柒-13：連續運轉按 STOP 不可中途急停',
  ERR_Q3_AUTO_STOP_FINISH_AT_A: '按 STOP 完成本循環回原點後未停機',
  ERR_Q3_AUTO_COS1_SWITCH_HOLD: '捌-6：連續途中切 COS1=0 應續完本循環',
  ERR_Q3_AUTO_COS1_FINISH_SINGLE: '捌-10：完循環回原點後未轉單步停機',
  ERR_Q3_EMS_HALT: '玖-4：壓下 EMS 未立即切斷 MC1 或未彈 M354',
  ERR_Q3_EMS_5S_DELAY_EARLY: '玖-6：解除 EMS 未滿 5 秒前 MC1 提前吸合',
  ERR_Q3_EMS_5S_RECOVER: '玖-6：解除 EMS 滿 5 秒後 MC1 未重新吸合',
  ERR_Q3_EMS_HOME_RECOVER: '玖-7～9：急停復歸後按 HOME 回原點失敗',

  // HMI 合規（同時涵蓋 runner.ts 產出之 ERR_HMI_HMI_CHECK_* 完整鍵名與舊別名）
  ERR_HMI_HMI_CHECK_LAMPS: 'HMI 7 顆位元指示燈（PL1–PL6 / EMS）配置或軟元件綁定不符',
  ERR_HMI_HMI_CHECK_SWITCHES: 'HMI 位元按鈕（PB1 / PB2）配置不符或違規綁定實體 X',
  ERR_HMI_HMI_CHECK_COS1: 'HMI 三段切換開關 COS1 設定不符或 M 區位址衝突',
  ERR_HMI_HMI_CHECK_TEXTS: 'HMI 14 處靜態文字或應檢人姓名／崗位編號未填妥',
  ERR_HMI_HMI_CHECK_COLORS: 'HMI 配色不符（須為未動作綠、動作／異常紅）',
  ERR_HMI_LAMPS: 'HMI 指示燈配置不符',
  ERR_HMI_SWITCHES: 'HMI 按鈕配置不符',
  ERR_HMI_COS1: 'HMI 三段開關 COS1 設定不符',
  ERR_HMI_TEXTS: 'HMI 文字標籤配置不符',
  ERR_HMI_META: 'HMI 標題／姓名崗位未填妥',

  // 第 1 題官方 11 大項
  ERR_Q1_POWER_STANDBY: '送電待機狀態不符',
  ERR_Q1_COS_BZ_TEST_ON: 'COS 切換測試 BZ 未響',
  ERR_Q1_COS_BZ_TEST_OFF: 'COS 切回原位 BZ 未停',
  ERR_Q1_START_STAGE1: '順序啟動第 1 段（M1）不符',
  ERR_Q1_START_STAGE2_EARLY: 'M2 提前於 5 秒前啟動',
  ERR_Q1_START_STAGE2: '順序啟動第 2 段（M1+M2）不符',
  ERR_Q1_START_STAGE3: '順序啟動第 3 段（全速運轉）不符',
  ERR_Q1_STOP_STAGE1: '按 PB1 停機第 1 段（停 M1）不符',
  ERR_Q1_STOP_STAGE2: '停機清料第 2 段（10 秒後停 M2）不符',
  ERR_Q1_STOP_STAGE3: '停機清料第 3 段（15 秒後停 M3）不符',
  ERR_Q1_STOP_STAGE4: '清料結束回到待機狀態不符',
  ERR_Q1_IDLE_PB1_S1: '待機按 PB1 清料第 1 段不符',
  ERR_Q1_IDLE_PB1_S2: '待機按 PB1 清料第 2 段不符',
  ERR_Q1_IDLE_PB1_S3: '待機按 PB1 清料第 3 段不符',
  ERR_Q1_IDLE_PB1_S4: '待機按 PB1 清料結束狀態不符',
  ERR_Q1_MIDSTART_PB1_S1: '啟動中途按 PB1 清料第 1 段不符',
  ERR_Q1_MIDSTART_PB1_S2: '啟動中途按 PB1 清料第 2 段不符',
  ERR_Q1_MIDSTART_PB1_S3: '啟動中途按 PB1 清料第 3 段不符',
  ERR_Q1_MIDSTART_PB1_S4: '啟動中途按 PB1 清料結束狀態不符',
  ERR_Q1_EMO_STOP_BZ: '急停切斷馬達與 BZ 1Hz 警報不符',
  ERR_Q1_EMO_RELEASE_HOLD: '急停釋放尚未按 PB2 應維持待機',
  ERR_Q1_EMO_RESUME_M1M2: '急停解除再按 PB2 恢復運轉不符',
  ERR_Q1_EMO_REMAINING_TIME: '急停解除後剩餘積算計時延續不符',
  ERR_Q1_M1_ONLY_TH1_STOP: 'M1 單轉時 TH1 跳脫停機不符',
  ERR_Q1_M1_COS2_SILENCE: 'TH1 跳脫後切 COS 位置 2 消音不符',
  ERR_Q1_M1_COS2_REMIND: 'TH1 復歸後 COS 仍在位置 2 提醒不符',
  ERR_Q1_M1M2_TH1_M2_ONLY: 'M1+M2 運轉時 TH1 跳脫 M2 清料不符',
  ERR_Q1_M1M2_TH1_M3_EARLY_JOIN: 'M1+M2 時 TH1 跳脫 M3 提前投入不符',
  ERR_Q1_M1M2_TH1_M3_CLEAR: 'M1+M2 時 TH1 跳脫 M3 續跑清料不符',
  ERR_Q1_M1M2_TH1_STOP: 'M1+M2 時 TH1 跳脫清料結束不符',
  ERR_Q1_M1M2_TH2_STOP: 'M1+M2 運轉時 TH2 跳脫停機不符',
  ERR_Q1_M2M3_TH2_M3: 'M2+M3 運轉時 TH2 跳脫 M3 清料不符',
  ERR_Q1_M2M3_TH2_STOP: 'M2+M3 運轉時 TH2 跳脫清料結束不符',
  ERR_Q1_M2M3_TH3_STOP: 'M2+M3 運轉時 TH3 跳脫即時停機不符',
  ERR_Q1_M2M3_COS2_SILENCE: '過載後切 COS 位置 2 消音不符',
  ERR_Q1_M2M3_COS2_REMIND: '過載復歸後 COS 仍在位置 2 提醒不符',
  ERR_Q1_FULL_TH1_M2M3: '全速時 TH1 跳脫 M2+M3 清料不符',
  ERR_Q1_FULL_TH1_M3: '全速時 TH1 跳脫 10 秒後 M3 清料不符',
  ERR_Q1_FULL_TH1_STOP: '全速時 TH1 跳脫清料結束不符',
  ERR_Q1_FULL_TH1_RESET: '全速時 TH1 復歸後燈號狀態不符',
  ERR_Q1_FULL_TH2_M3: '全速時 TH2 跳脫 M3 清料不符',
  ERR_Q1_FULL_TH2_STOP: '全速時 TH2 跳脫清料結束不符',
  ERR_Q1_FULL_TH3_STOP: '全速時 TH3 跳脫即時全停不符',
  ERR_Q1_FULL_TH3_RESET: '全速時 TH3 復歸後狀態不符',
  ERR_Q1_TH3_LOCK_PB2: '過載未復歸前按 PB2 應禁止啟動',
  ERR_Q1_TH3_LOCK_PB1: '過載未復歸前按 PB1 應禁止清料',
  ERR_Q1_COS2_SILENCE: '切 COS 位置 2 警報消音不符',
  ERR_Q1_COS2_RESET_REMINDER: '復歸後 COS 未切回位置 1 提醒不符',
  ERR_Q1_COS1_RECOVER: 'COS 切回位置 1 後恢復待機不符',
  ERR_Q1_DUAL_UNLOCK_STAGE1: '雙重異常僅排除一項時應維持鎖定',
  ERR_Q1_DUAL_UNLOCK_STAGE2: '雙重異常解除流程狀態不符',
  ERR_Q1_DUAL_UNLOCK_DONE: '雙重異常完全排除後恢復運轉不符',
  ERR_Q1_SR_CB1_REDUNDANCY: '安全電驛 CB1 通道斷路備援切斷不符',
  ERR_Q1_SR_CB1_LATCH: '安全電驛 CB1 故障鎖定不符',
  ERR_Q1_SR_CB1_RECOVER: '安全電驛 CB1 故障排除復歸不符',
  ERR_Q1_SR_CB1_RESTART: '安全電驛 CB1 復歸後再啟動不符',
  ERR_Q1_SR_CB2_STARTUP_CHECK: '安全電驛 CB2 啟動自我檢查不符',
  ERR_Q1_SR_CB2_RECOVER: '安全電驛 CB2 故障排除復歸不符',
  ERR_Q1_SR_CB2_RESTART: '安全電驛 CB2 復歸後再啟動不符',

  // 第 2 題官方 9 大項
  ERR_Q2_INIT_STATE: '送電待機初始狀態不符',
  ERR_Q2_AUTO_PUMP1_START: '自動交替 #1 抽水機啟動不符',
  ERR_Q2_AUTO_PUMP1_FULL_STOP: '自動模式水塔滿水停機不符',
  ERR_Q2_AUTO_ALT_PUMP2: '自動交替切換至 #2 抽水機不符',
  ERR_Q2_AUTO_ALT_BACK_PUMP1: '自動交替切回 #1 抽水機不符',
  ERR_Q2_MANUAL_START_PUMP1: '手動交替按 PB2 啟動 #1 不符',
  ERR_Q2_MANUAL_STOP_PUMP1: '手動模式放開 PB2 停機不符',
  ERR_Q2_MANUAL_ALT_PUMP2: '手動交替再次按 PB2 換 #2 不符',
  ERR_Q2_MANUAL_FULL_STOP: '手動模式水塔滿水停止抽水不符',
  ERR_Q2_EMERGENCY_DUAL_START: '緊急抽水雙機同時運轉不符',
  ERR_Q2_EMERGENCY_DUAL_STOP: '緊急抽水水塔滿水雙機停機不符',
  ERR_Q2_RESERVOIR_EMPTY_STOP: '蓄水池缺水保護停機不符',
  ERR_Q2_RESERVOIR_RESUME: '蓄水池恢復允許抽水狀態不符',
  ERR_Q2_SINGLE_OL_SWAP_AND_BZ: '單機過載自動換機與 BZ 1Hz 警報不符',
  ERR_Q2_SINGLE_OL_TH2_SWAP_TO_PUMP1: '#2 運轉中 TH2 跳脫未立即切由 #1 接手或 BZ 警報異常',
  ERR_Q2_SINGLE_OL_PB1_EARLY_MUTE: '單機過載警報未滿 10 秒按 PB1 無法提前消音',
  ERR_Q2_SINGLE_OL_BZ_10S_AUTOSTOP: '單機過載 BZ 10 秒自動停響不符',
  ERR_Q2_SINGLE_OL_RESET: '單機過載 TH 復歸後狀態不符',
  ERR_Q2_DOUBLE_OL_STOP_AND_BZ_1HZ: '雙機過載全停與 BZ 1Hz 斷續警報不符',
  ERR_Q2_DOUBLE_OL_BZ_NO_AUTOSTOP: '雙機過載 BZ 不可於 10 秒自動停響',
  ERR_Q2_DOUBLE_OL_PB1_SILENCE: '雙機過載按 PB1 無法消音',
  ERR_Q2_TH_UNRESET_FLASH: 'TH 未復歸仍應維持過載燈 1Hz 閃爍',
  ERR_Q2_TH_UNRESET_NFB_REBOOT_FLASH: '§7.2：TH 未復歸重送電（NFB OFF→ON）未閃紅燈或誤動',
  ERR_Q2_TH_RESET_RECOVER: '雙機 TH 復歸後恢復待機不符',
  ERR_Q2_EMS_STOP: '按 EMS 緊急停止切斷與 HMI 紅燈不符',
  ERR_Q2_OUTPUT_CONFIRM_CB1: '輸出確認異常（CB1 斷開 MC1 未吸合）未鎖定',
  ERR_Q2_OUTPUT_CONFIRM_CB2: '輸出確認異常（CB2 斷開 MC2 未吸合）未鎖定',
  ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC: '輸出確認異常（MC 意外吸合）未鎖定',
  ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC1: '輸出確認異常（MC1 意外吸合）未鎖定',
  ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC2: '輸出確認異常（MC2 意外吸合）未鎖定',
  ERR_Q2_FORCE_MC1_STAYS_LOCKED: '§7.4(1)：MC1 異常吸合鎖定後未重啟前須持續鎖定',
  ERR_Q2_FORCE_MC2_STAYS_LOCKED: '§7.4(1)：MC2 異常吸合鎖定後未重啟前須持續鎖定',
  ERR_Q2_FAULT_LOCK_NO_OP: '輸出確認故障鎖定期間應禁止操作',
  ERR_Q2_NFB_REBOOT_RECOVER: '故障排除後 NFB 重新送電復歸不符',
  ERR_Q2_UNRUNNING_TH_LOCK: '未運轉機組 TH 跳脫異常未鎖定',
  ERR_Q2_UNRUNNING_TH1_STAYS_LOCKED: '§7.4(2)：#1 未運轉 TH1 鎖定後未重啟前不可解除',
  ERR_Q2_UNRUNNING_TH2_LOCK: '§7.4(2)：#2 未運轉時 TH2 跳脫異常未觸發鎖定',
  ERR_Q2_UNRUNNING_TH2_STAYS_LOCKED: '§7.4(2)：#2 未運轉 TH2 鎖定後未重啟前不可解除',
  ERR_Q2_UNRUNNING_TH_STAYS_LOCKED: '未運轉 TH 故障鎖定期間不應自行解除',
  ERR_Q2_UNRUNNING_TH_NFB_RECOVER: '未運轉 TH 異常排除後 NFB 重送電復歸不符',

  // 第 5 題官方 12 大項（壹～拾貳，101 次要點）
  ERR_Q5_POWER_STANDBY: '壹：送電初始待機時 MC1 / MC2 必須停止',
  ERR_Q5_2_1_IDLE_CLOSED: '貳-1：手動模式門全閉（LS2 ON）應亮 PL2',
  ERR_Q5_2_2_MANUAL_OPEN: '貳-2：手動按 PB1 開門應正轉、PL1 閃且滅 PL2',
  ERR_Q5_2_3_FULL_OPEN: '貳-3：抵全開 LS1 ON 應停轉且 PL1 恆亮',
  ERR_Q5_2_4_MANUAL_CLOSE: '貳-4：手動按 PB2 關門應反轉、PL2 閃且滅 PL1',
  ERR_Q5_2_5_FULL_CLOSED: '貳-5：抵全閉 LS2 ON 應停轉且 PL2 恆亮',
  ERR_Q5_3_1_OPEN: '參-1：手動按 PB1 開門狀態不符',
  ERR_Q5_3_2_NFB_OFF: '參-2：開門中途停電（NFB OFF）須全滅停轉',
  ERR_Q5_3_3_NFB_ON_MID: '參-3：手動中途復電應待機全滅不動',
  ERR_Q5_3_4_RESUME_OPEN: '參-4：中途復電按 PB1 續開門不符',
  ERR_Q5_3_5_LS1_ON: '參-5：復電開抵全開（LS1 ON）狀態不符',
  ERR_Q5_3_6_CLOSE: '參-6：手動按 PB2 關門狀態不符',
  ERR_Q5_3_7_NFB_OFF2: '參-7：關門中途停電（NFB OFF）須全滅停轉',
  ERR_Q5_3_8_NFB_ON2: '參-8：關門中途復電待機狀態不符',
  ERR_Q5_3_9_RESUME_CLOSE: '參-9：中途復電按 PB2 續關門不符',
  ERR_Q5_3_10_1_2S_PAUSE: '參-10(1)：關門中按 PB1 未立即停轉並維持 2 秒延時',
  ERR_Q5_3_10_2_OPEN_AFTER_2S: '參-10(2)：停轉滿 2 秒後未自動正轉開門',
  ERR_Q5_3_11_LS1_ON: '參-11：反轉開抵全開（LS1 ON）狀態不符',
  ERR_Q5_4_1_MANUAL_CLOSE: '肆-1：手動按 PB2 關門狀態不符',
  ERR_Q5_4_2_COS_TO_AUTO: '肆-2：關門中途切 COS=2 未立即亮 PL3 或中斷關門',
  ERR_Q5_4_3_LS2_ON: '肆-3：切自動後抵全閉應亮 PL2 與 PL3',
  ERR_Q5_5_1_AUTO_OPEN: '伍-1：自動模式按 PB1 開門狀態不符',
  ERR_Q5_5_2_1_PRECLOSE_10S: '伍-2(1)：抵全開未進入 10 秒預告（PL1 亮、PL3 1Hz 閃）',
  ERR_Q5_5_2_PRECLOSE_BEFORE_10S: '伍-2：10 秒預告未滿提前關門或 PL3 提前停閃',
  ERR_Q5_5_2_2_AUTO_CLOSE_START: '伍-2(2)：預告滿 10 秒未自動反轉關門',
  ERR_Q5_5_3_LS1_OFF: '伍-3：離開全開極限後 PL1 未滅或關門異常',
  ERR_Q5_5_4_LS2_ON: '伍-4：自動關抵全閉應停轉亮 PL2、PL3',
  ERR_Q5_6_1_OPEN: '陸-1：自動模式開門狀態不符',
  ERR_Q5_6_2_NFB_OFF: '陸-2：自動開門中途停電須全滅',
  ERR_Q5_6_3_NFB_ON: '陸-3：自動中途復電應亮 PL3 待機',
  ERR_Q5_6_4_RESUME_OPEN: '陸-4：自動復電按 PB1 續開門不符',
  ERR_Q5_6_5_1_PRECLOSE: '陸-5(1)：自動復電抵全開未進 10 秒預告',
  ERR_Q5_6_5_2_AUTO_CLOSE: '陸-5(2)：10 秒屆滿未自動反轉關門',
  ERR_Q5_6_6_LS1_OFF: '陸-6：離開 LS1 後 PL1 未滅或關門異常',
  ERR_Q5_6_7_NFB_OFF2: '陸-7：自動關門中途停電須全滅',
  ERR_Q5_6_8_NFB_ON2: '陸-8：自動關門中途復電應亮 PL3 待機',
  ERR_Q5_6_9_RESUME_CLOSE: '陸-9：自動復電按 PB2 續關門不符',
  ERR_Q5_6_10_LS2_ON: '陸-10：抵全閉 LS2 ON 應亮 PL2、PL3',
  ERR_Q5_7_1_OPEN: '柒-1：自動模式按 PB1 開門狀態不符',
  ERR_Q5_7_2_1_PRECLOSE_EARLY: '柒-2(1)：抵全開進入 10 秒預告狀態不符',
  ERR_Q5_7_2_2_EARLY_PB2_CLOSE: '柒-2(2)：預告 <10s 按 PB2 未立即反轉關門',
  ERR_Q5_7_3_1_AUTO_2S_PAUSE: '柒-3(1)：自動關門中按 PB1 未停轉 2 秒並維持 PL3 亮',
  ERR_Q5_7_3_2_AUTO_OPEN_AFTER_2S: '柒-3(2)：停轉滿 2 秒後未自動正轉開門',
  ERR_Q5_7_4_COS_TO_MANUAL_MID: '柒-4：自動開門中途切 COS=1 未熄 PL3 或中斷開門',
  ERR_Q5_7_5_MANUAL_STOP_LS1: '柒-5：切手動抵全開應停住亮 PL1 不自動關門',
  ERR_Q5_7_6_1_FULL_OPEN_COS_AUTO: '柒-6(1)：門全開切 COS=2 未立即開始 10 秒預告',
  ERR_Q5_7_6_2_AUTO_CLOSE_START: '柒-6(2)：10 秒屆滿未自動反轉關門',
  ERR_Q5_7_7_LS1_OFF: '柒-7：LS1 OFF 後 PL1 未滅或關門異常',
  ERR_Q5_7_8_LS2_ON: '柒-8：抵全閉 LS2 ON 應亮 PL2、PL3',
  ERR_Q5_8_1_OPEN: '捌-1：自動開門狀態不符',
  ERR_Q5_8_2_PH_OPEN_IGNORE: '捌-2：開門中活體接近應無作用且 BZ 不可響',
  ERR_Q5_8_3_PH_LEAVE_IGNORE: '捌-3：開門中活體離開應無作用',
  ERR_Q5_8_4_TH_TRIP_OPEN: '捌-4：自動開門中 TH 跳脫應續開至全開且 BZ 恆響',
  ERR_Q5_8_5_LS1_TH_HOLD: '捌-5：TH 未復歸抵全開應停轉且 PL1/PL3/BZ 恆 ON',
  ERR_Q5_8_6_PB2_BLOCKED: '捌-6：TH 未復歸按 PB2 應封鎖無作用',
  ERR_Q5_8_7_PB3_MUTE: '捌-7：過載按 PB3 應消音 BZ 並改亮 PL4 1Hz 閃爍',
  ERR_Q5_8_8_1_TH_RESET_PRECLOSE: '捌-8(1)：全開復歸 TH 應滅 PL4 並啟動 10 秒預告',
  ERR_Q5_8_8_2_AUTO_CLOSE: '捌-8(2)：預告滿 10 秒未自動反轉關門',
  ERR_Q5_8_9_LS1_OFF: '捌-9：LS1 OFF 後 PL1 未滅或關門異常',
  ERR_Q5_8_10_CLOSE_TH_REVERSE: '捌-10：自動關門中 TH 跳脫應立即反轉開門且 BZ 恆響',
  ERR_Q5_8_11_MID_TH_RESET_KEEP_BZ: '捌-11：開門中途復歸 TH（未按 PB3）須續響 BZ 至全開',
  ERR_Q5_8_12_1_LS1_CLEAR_BZ: '捌-12(1)：抵全開且 TH 已復歸應停 BZ 並進 10 秒預告',
  ERR_Q5_8_12_2_AUTO_CLOSE: '捌-12(2)：10 秒屆滿未自動反轉關門',
  ERR_Q5_8_13_LS1_OFF: '捌-13：LS1 OFF 後關門狀態不符',
  ERR_Q5_8_14_PH_REVERSE: '捌-14：自動關門中活體接近須立刻反轉開門且 BZ 響',
  ERR_Q5_8_15_PH_LEAVE_KEEP_BZ: '捌-15：開門中途活體離開，抵全開前 BZ 仍須續響',
  ERR_Q5_8_16_1_LS1_CLEAR_PH_BZ: '捌-16(1)：抵全開且活體已離，BZ 停響並進 10 秒預告',
  ERR_Q5_8_16_2_AUTO_CLOSE: '捌-16(2)：10 秒屆滿未自動反轉關門',
  ERR_Q5_8_17_LS1_OFF: '捌-17：LS1 OFF 後關門狀態不符',
  ERR_Q5_8_18_LS2_ON: '捌-18：抵全閉 LS2 ON 應亮 PL2、PL3',
  ERR_Q5_9_1_OPEN: '玖-1：手動開門狀態不符',
  ERR_Q5_9_2_PH_OPEN_IGNORE: '玖-2：手動開門中活體接近應無作用',
  ERR_Q5_9_3_PH_LEAVE_IGNORE: '玖-3：手動開門中活體離開應無作用',
  ERR_Q5_9_4_TH_OPEN: '玖-4：手動開門中 TH 跳脫應續開且 BZ 恆響',
  ERR_Q5_9_5_LS1_BZ: '玖-5：抵全開應停轉亮 PL1 且 BZ 恆響',
  ERR_Q5_9_6_TH_RESET: '玖-6：全開下 TH 復歸應停 BZ 維持 PL1 亮',
  ERR_Q5_9_7_PB1_NOOP: '玖-7：全開按 PB1 應無作用',
  ERR_Q5_9_8_CLOSE: '玖-8：手動按 PB2 關門狀態不符',
  ERR_Q5_9_9_CLOSE_TH_REVERSE: '玖-9：手動關門中 TH 跳脫應立即反轉開門且 BZ 響',
  ERR_Q5_9_10_PB3_MID_OPEN: '玖-10：開門中途按 PB3 應消音 BZ 且 PL1/PL4 同閃',
  ERR_Q5_9_11_TH_RESET_PL4_OFF: '玖-11：按 PB3 後開門中途復歸 TH，PL4 須立刻熄滅且 BZ 不復響',
  ERR_Q5_9_12_LS1_ON: '玖-12：抵全開應停轉亮 PL1',
  ERR_Q5_9_13_CLOSE2: '玖-13：再按 PB2 關門狀態不符',
  ERR_Q5_9_14_PH_REVERSE: '玖-14：手動關門中活體接近應立即反轉開門且 BZ 響',
  ERR_Q5_9_15_LS1_PH_STILL_BZ: '玖-15：抵全開而活體尚未離開，BZ 仍須續響',
  ERR_Q5_9_16_PH_LEAVE_CLEAR: '玖-16：活體離開後 BZ 應立即停響恢復全開待機',
  ERR_Q5_10_1_STOP_TH_NOOP: '拾-1：電動機未運轉時 TH 跳脫應無作用（BZ 不響）',
  ERR_Q5_10_2_NFB_OFF: '拾-2：NFB OFF 停電時須全滅',
  ERR_Q5_10_3_BOOT_TH_LOCK: '拾-3（§6.4）：TH 未復歸重啟須全燈熄且 BZ 1Hz 斷續響',
  ERR_Q5_10_4_BOOT_TH_BLOCK_PB: '拾-4（§6.4）：開機過載鎖定期間按 PB1/PB2 須無作用',
  ERR_Q5_10_5_TH_RESET_RECOVER: '拾-5（§6.4）：TH 復歸後應停 BZ 並恢復正常待機',
  ERR_Q5_11_1_INIT_OPEN: '拾壹-1：門全開待機狀態不符',
  ERR_Q5_11_2_CLOSE_RUN: '拾壹-2：按 PB2 關門狀態不符',
  ERR_Q5_11_3_CB2_LOCKOUT: '拾壹-3（§6.5）：CB2 跳開 MC2 未同步未觸發全部 OFF 鎖定',
  ERR_Q5_11_4_LOCKED_NOOP: '拾壹-4（§6.5）：輸出確認鎖定後按 PB1/PB2 應無作用',
  ERR_Q5_11_5_CB2_RESTART: '拾壹-5：復歸 CB2 並重啟 PLC 後未解除鎖定',
  ERR_Q5_11_6_OPEN_RUN: '拾壹-6：重啟後按 PB1 開門狀態不符',
  ERR_Q5_11_7_CB1_LOCKOUT: '拾壹-7（§6.5）：CB1 跳開 MC1 未同步未觸發全部 OFF 鎖定',
  ERR_Q5_11_8_CB1_LOCKED_NOOP: '拾壹-8（§6.5）：CB1 鎖定後按 PB1/PB2 應無作用',
  ERR_Q5_11_9_CB1_RESTART: '拾壹-9：復歸 CB1 並重啟 PLC 後未解除鎖定',
  ERR_Q5_12_1_FORCE_MC_LOCKOUT: '拾貳-1（§6.5）：PLC 未輸出卻壓下 MC 閉合桿未觸發全部 OFF 鎖定',
  ERR_Q5_12_2_FORCE_LOCKED_NOOP: '拾貳-2（§6.5）：強制吸合鎖定後按 PB1/PB2 應無作用',
  ERR_Q5_12_3_RESTART_RECOVER: '拾貳-3（§6.5）：重啟 PLC 後未恢復初始狀態',
  ERR_Q5_12_4_FORCE_MC2_LOCKOUT: '拾貳（§6.5）：PLC 未輸出卻壓下 MC2 閉合桿未觸發全部 OFF 鎖定',
  ERR_Q5_12_5_FORCE_MC2_LOCKED_NOOP: '拾貳（§6.5）：FORCE_MC2 鎖定期間按 PB1 應無作用',
};

/**
 * 將所有內部錯誤碼與硬體診斷碼轉譯為考生可直接閱讀的繁體中文說明，絕不裸露 ERR_* / MISSING_* 原始代碼。
 */
export function translateFailCode(failCode: string): string {
  const exact = FAIL_CODE_LABELS[failCode];
  if (exact !== undefined) return exact;
  if (failCode.startsWith('ERR_HMI_')) return 'HMI 畫面合規檢核未過';
  if (failCode.startsWith('ERR_Q1_')) return '第 1 題時序動作檢核未過';
  if (failCode.startsWith('ERR_Q2_')) return '第 2 題控制動作檢核未過';
  if (failCode.startsWith('ERR_Q3_')) return '第 3 題定位控制動作檢核未過';
  if (failCode.startsWith('ERR_Q4_')) return '第 4 題粉料秤重動作檢核未過';
  if (failCode.startsWith('ERR_Q5_')) return '第 5 題自動門控制動作檢核未過';
  if (failCode.startsWith('ERR_Q6_')) return '第 6 題污水池排放動作檢核未過';
  if (failCode.startsWith('PROX_')) return '3 線近接開關供電或 PNP/NPN 極性異常';
  if (failCode.startsWith('RS485_') || failCode.startsWith('LOADCELL_') || failCode.startsWith('MISSING_DSW')) {
    return '秤重通訊或指撥接線異常';
  }
  if (failCode.startsWith('MISSING_')) return '外部供電或必要接線尚未接妥';
  return '檢核項目未通過';
}

export function isComplianceCase(c: CaseGradeResult): boolean {
  return (
    c.caseId === '合規' ||
    c.caseId === 'HMI' ||
    c.caseId === 'COMPLIANCE' ||
    c.caseId === 'CASE_COMPLIANCE' ||
    c.caseName.includes('合規')
  );
}

const QUESTION_COMPONENT_LABEL_OVERRIDES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  q6: {
    PL3: 'PL3（SV 污水進水閥代測燈）',
  },
};

function normalizeQuestionKeyForLabel(questionId?: string): string | undefined {
  if (!questionId) return undefined;
  const lower = questionId.trim().toLowerCase();
  if (lower === 'q6' || lower.endsWith('2106')) return 'q6';
  if (lower === 'q5' || lower.endsWith('2105')) return 'q5';
  if (lower === 'q4' || lower.endsWith('2104')) return 'q4';
  if (lower === 'q3' || lower.endsWith('2103')) return 'q3';
  if (lower === 'q2' || lower.endsWith('2102')) return 'q2';
  if (lower === 'q1' || lower.endsWith('2101')) return 'q1';
  return lower;
}

export function getCandidateComponentLabel(
  componentId: string,
  questionId?: string,
): string {
  const qKey = normalizeQuestionKeyForLabel(questionId);
  const override =
    qKey !== undefined
      ? QUESTION_COMPONENT_LABEL_OVERRIDES[qKey]?.[componentId]
      : undefined;
  return override ?? COMPONENT_LABELS[componentId] ?? componentId;
}

/**
 * 將底層 GradeReport 轉譯為考生友善的術科評定摘要：
 * - 先給結論（合格 / 不合格），統一主次項口徑（fullyPassed + primaryFailed + secondaryOnlyFailed === functionalCaseCount）
 * - 自動統計影響最多評分點（PRIMARY 優先加權）的前 2 個優先修復元件，供一鍵展開與銜接 AI 跨層除錯
 */
export function summarizeGradeForCandidate(
  report: GradeReport,
  questionId?: string,
): CandidateGradeSummary {
  const complianceCases = report.caseResults.filter(isComplianceCase);
  const complianceCase =
    complianceCases.find((c) => !c.passed) ?? complianceCases[0] ?? null;
  const functionalCases = report.caseResults.filter((c) => !isComplianceCase(c));

  const functionalCaseCount = functionalCases.length;
  const failedPrimaryCaseCount = functionalCases.filter(
    (c) => c.primaryFailed > 0,
  ).length;
  const secondaryOnlyFailedCaseCount = functionalCases.filter(
    (c) => c.primaryFailed === 0 && !c.passed,
  ).length;
  const passedFunctionalCaseCount = functionalCases.filter((c) => c.passed).length;
  const compliancePassed = complianceCases.every((c) => c.passed);

  const secondaryOverBy = Math.max(
    0,
    report.secondaryFailed - report.secondaryMaxAllowed,
  );
  const secondaryWithinLimit = secondaryOverBy === 0;

  let primaryHeadline: string;
  if (report.primaryFailed === 0 && compliancePassed) {
    if (secondaryOnlyFailedCaseCount === 0) {
      primaryHeadline = `主要功能：全部通過（${functionalCaseCount} 大項全數達成，0 錯誤）`;
    } else {
      primaryHeadline = `主要功能：全部通過（0 項主要錯誤；另有 ${secondaryOnlyFailedCaseCount} 大項含次要扣分）`;
    }
  } else if (!compliancePassed && failedPrimaryCaseCount === 0) {
    primaryHeadline = '主要功能：硬體／HMI 合規項目未通過（0 容錯）';
  } else if (!compliancePassed) {
    primaryHeadline = `主要功能：未通過（${functionalCaseCount} 大項中 ${failedPrimaryCaseCount} 項未達成，另含合規違規，0 容錯）`;
  } else {
    primaryHeadline = `主要功能：未通過（${functionalCaseCount} 大項中 ${failedPrimaryCaseCount} 項未達成，0 容錯）`;
  }

  const secondaryHeadline = secondaryWithinLimit
    ? report.secondaryFailed === 0
      ? `次要功能錯誤：0 項（門檻 ≤ ${report.secondaryMaxAllowed} 項，全數通過）`
      : `次要功能錯誤：${report.secondaryFailed} 項（門檻 ≤ ${report.secondaryMaxAllowed} 項，尚在容許內）`
    : `次要功能錯誤：${report.secondaryFailed} 項（門檻 ≤ ${report.secondaryMaxAllowed} 項，超標 ${secondaryOverBy} 項）`;

  // 統計影響最多評分點的元件（PRIMARY 優先，其次總失敗次數）
  const aggMap = new Map<
    string,
    {
      componentId: string;
      primaryHits: number;
      secondaryHits: number;
      caseIds: Set<string>;
      firstCaseId: string;
      firstFailure: FailureReportItem;
    }
  >();

  for (const c of report.caseResults) {
    for (const f of c.failures) {
      const compId = f.failedComponent || 'SYSTEM';
      const existing = aggMap.get(compId);
      if (existing === undefined) {
        aggMap.set(compId, {
          componentId: compId,
          primaryHits: f.tier === 'PRIMARY' ? 1 : 0,
          secondaryHits: f.tier === 'SECONDARY' ? 1 : 0,
          caseIds: new Set([c.caseId]),
          firstCaseId: c.caseId,
          firstFailure: f,
        });
      } else {
        if (f.tier === 'PRIMARY') existing.primaryHits += 1;
        else existing.secondaryHits += 1;
        existing.caseIds.add(c.caseId);
        // 若首筆原本為 SECONDARY 而後續遇到 PRIMARY，優先指向 PRIMARY 失敗
        if (existing.firstFailure.tier !== 'PRIMARY' && f.tier === 'PRIMARY') {
          existing.firstCaseId = c.caseId;
          existing.firstFailure = f;
        }
      }
    }
  }

  const sorted = Array.from(aggMap.values()).sort((a, b) => {
    const aHasPrimary = a.primaryHits > 0 ? 1 : 0;
    const bHasPrimary = b.primaryHits > 0 ? 1 : 0;
    if (aHasPrimary !== bHasPrimary) return bHasPrimary - aHasPrimary;
    const aScore = a.primaryHits * 3 + a.secondaryHits;
    const bScore = b.primaryHits * 3 + b.secondaryHits;
    if (aScore !== bScore) return bScore - aScore;
    return b.caseIds.size - a.caseIds.size;
  });

  const resolvedQuestionId = questionId ?? report.questionId;
  const priorityFixes: PriorityFixSuggestion[] = sorted.slice(0, 2).map((entry) => ({
    componentId: entry.componentId,
    displayName: getCandidateComponentLabel(entry.componentId, resolvedQuestionId),
    primaryHits: entry.primaryHits,
    secondaryHits: entry.secondaryHits,
    totalHits: entry.primaryHits + entry.secondaryHits,
    affectedCases: entry.caseIds.size,
    firstCaseId: entry.firstCaseId,
    firstFailure: entry.firstFailure,
  }));

  let prioritySummaryLine: string | null = null;
  if (!report.passed && priorityFixes.length === 1) {
    prioritySummaryLine = `建議先修好 ${priorityFixes[0]!.displayName}（影響 ${priorityFixes[0]!.affectedCases} 個測項、共 ${priorityFixes[0]!.totalHits} 處評分點）。`;
  } else if (!report.passed && priorityFixes.length >= 2) {
    prioritySummaryLine = `建議先修好 ${priorityFixes[0]!.displayName} 與 ${priorityFixes[1]!.displayName}，這兩項影響最多評分點。`;
  }

  return {
    passed: report.passed,
    functionalCaseCount,
    failedPrimaryCaseCount,
    primaryFailedCaseCount: failedPrimaryCaseCount,
    secondaryOnlyFailedCaseCount,
    passedFunctionalCaseCount,
    fullyPassedFunctionalCount: passedFunctionalCaseCount,
    compliancePassed,
    complianceCaseId: complianceCase?.caseId ?? null,
    primaryHeadline,
    secondaryHeadline,
    secondaryWithinLimit,
    secondaryOverBy,
    priorityFixes,
    prioritySummaryLine,
  };
}
