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
  PB1: 'PB1（自動計量按鈕）',
  PB2: 'PB2（手動計量按鈕）',
  PB3: 'PB3（手動出料按鈕）',
  PB4: 'PB4（緊急停止按鈕）',
  TH: 'TH（M1 下料馬達 15A 積熱電驛）',
  DSW: 'DSW（4 位 BCD 指撥開關）',
  LOADCELL: 'FBs-1HLC5 稱重模組（RS-485）',
  D0: 'HMI 設定值顯示（D0）',
  D1: 'HMI 切斷值顯示（D1）',
  D2: 'HMI 計量值顯示（D2）',
  D3: 'HMI 倒數計時器（D3）',
  PLC: 'PLC 主機',
  SYSTEM: '系統整體狀態',
};

const FAIL_CODE_LABELS: Record<string, string> = {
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
  MISSING_LOADCELL_POWER: '稱重模組 FBs-1HLC5 尚未接 DC 24V 電源',
  LOADCELL_POLARITY_REVERSED: '稱重模組 FBs-1HLC5 DC 24V 電源極性反接',
  RS485_SHORT_CIRCUIT: 'RS-485 通訊線 D+ 與 D- 短路',
  RS485_POLARITY_REVERSED: 'RS-485 通訊線 D+ 與 D- 極性接反',
  MISSING_RS485_WIRING: 'PLC CH2 與 FBs-1HLC5 RS-485 尚未接妥',
  MISSING_DSW_WIRING: '4 位 BCD 指撥開關 DSW 尚未接線完整',

  // 第 4 題官方 5 大項（55 次要點）
  ERR_Q4_COMP_LT3: '低位準 LT3（6% 補償）切斷值 D1 或計量值 D2 不符',
  ERR_Q4_COMP_LT2: '中位準 LT2（12% 補償）切斷值 D1 不符',
  ERR_Q4_COMP_LT1: '高位準 LT1（20% 補償）切斷值 D1 不符',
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
  ERR_Q4_MANUAL_DISCHARGE_40: '手動出料排空流程狀態不符',
  ERR_Q4_AUTO_RESIDUAL_15S: '自動模式有殘留料時 15 秒倒數或 PB1 封鎖不符',
  ERR_Q4_AUTO_RESIDUAL_DISCHARGE: '殘料 15 秒到未自動開啟 MC2/PL2 排空',
  ERR_Q4_AUTO_RESIDUAL_DONE: '殘料排空歸零後未立即關閘復歸',
  ERR_Q4_AUTO_LSG_START_BLOCK: '閘門未關妥（LS-G 未動作）時按 PB1 應禁止自動計量',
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
  ERR_Q4_OUTAGE_START_DISCHARGE: '停電測試前置開閘出料狀態不符',
  ERR_Q4_OUTAGE_UNDER_5S_RESUME: '出料中斷電 ≤5 秒復電後未自動維持出料（MC2/PL2）',
  ERR_Q4_OUTAGE_OVER_5S_LOCK: '出料中斷電 >5 秒復電後不可自動續排，須鎖定待手動清料',
  ERR_Q4_OUTAGE_OVER_5S_PB3: '斷電 >5 秒復電後於 COS4=2 按 PB3 未開啟出料閘門',
  ERR_Q4_OUTAGE_PB3_HOLD_5S: '斷電 >5 秒手動清料歸零後 5 秒倒數續開不符',
  ERR_Q4_OUTAGE_PB3_RECOVER: '斷電 >5 秒手動清料歸零滿 5 秒後未關閘復歸',

  // 編譯與硬體合規
  ERR_COMPILE_FAILED: '階梯圖編譯失敗',
  ERR_PRIMARY_MISMATCH: '主要控制動作不符',
  ERR_SECONDARY_MISMATCH: '次要指示燈／警報不符',
  ERR_PL_DIRECT_PLC_DRIVE: '運轉燈未串接 MC 輔助接點',
  ERR_EMO_DIRECT_TO_PLC: '緊急停止未經安全電驛切斷',
  ERR_TH_NOT_FAILSAFE_NC: '保護開關未採常閉 (NC) 接法',
  ERR_SERVO_OPC_OPEN: '伺服脈波光耦共陽極 OPC 未接 24V',
  ERR_SERVO_OPC_MISSING: '伺服 CN1-7 (OPC) 未接 24V（滑台無法位移）',
  ERR_SERVO_SG_OPEN: '伺服訊號地 SG 未接回直流 0V',
  ERR_SERVO_SG_MISSING: '伺服 CN1-24 (SG) 未接 0V（SON/RDY 失效）',
  ERR_LIMIT_NOT_FAILSAFE_NC: '左右極限 LSL/LSR 未採 Light-ON 常閉 (NC) 安全接法',
  ERR_LIMIT_NOT_LIGHT_ON_NC: '左右極限 LSL/LSR 未將 L 跨接 V+（Light-ON NC）',
  MPG_X5_CONFLICT: '手搖輪 C253 佔用 X4/X5，嚴禁重複接線至 X5',
  // 第 3 題官方 9 大項
  ERR_Q3_POWER_ON_DELAY_EARLY: '送電未滿 5 秒前 MC1/SON 提前吸合',
  ERR_Q3_POWER_ON_READY: '送電滿 5 秒後 MC1 未吸合就緒',
  ERR_Q3_JOG_FREQ_CALC: '寸動／連續速度與輸出頻率 kHz 換算不符',
  ERR_Q3_MOVE_STEP_10: '移動量第 1 次切換未變為 10 mm',
  ERR_Q3_MOVE_STEP_20: '移動量第 2 次切換未變為 20 mm',
  ERR_Q3_MOVE_STEP_WRAP: '移動量第 3 次切換未循環回 5 mm',
  ERR_Q3_JOG_PLUS_STEP: '短按 JOG+ 單步進給距離或轉速不符',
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
  ERR_Q3_LSL_PROTECT_NEG: '觸及左極限 LSL 未停機、未彈 M350 或負值不符',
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
  ERR_Q3_AUTO_SECOND_CYCLE: '連續運轉未自動進入第二循環',
  ERR_Q3_AUTO_STOP_NO_IMMEDIATE_HALT: '柒-13：連續運轉按 STOP 不可中途急停',
  ERR_Q3_AUTO_STOP_FINISH_AT_A: '按 STOP 完成本循環回原點後未停機',
  ERR_Q3_AUTO_COS1_SWITCH_HOLD: '捌-6：連續途中切 COS1=0 應續完本循環',
  ERR_Q3_AUTO_COS1_FINISH_SINGLE: '捌-10：完循環回原點後未轉單步停機',
  ERR_Q3_EMS_HALT: '玖-4：壓下 EMS 未立即切斷 MC1 或未彈 M354',
  ERR_Q3_EMS_5S_DELAY_EARLY: '玖-6：解除 EMS 未滿 5 秒前 MC1 提前吸合',
  ERR_Q3_EMS_5S_RECOVER: '玖-6：解除 EMS 滿 5 秒後 MC1 未重新吸合',
  ERR_Q3_EMS_HOME_RECOVER: '玖-7～9：急停復歸後按 HOME 回原點失敗',

  // HMI 合規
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
  ERR_Q2_SINGLE_OL_BZ_10S_AUTOSTOP: '單機過載 BZ 10 秒自動停響不符',
  ERR_Q2_SINGLE_OL_RESET: '單機過載 TH 復歸後狀態不符',
  ERR_Q2_DOUBLE_OL_STOP_AND_BZ_1HZ: '雙機過載全停與 BZ 1Hz 斷續警報不符',
  ERR_Q2_DOUBLE_OL_BZ_NO_AUTOSTOP: '雙機過載 BZ 不可於 10 秒自動停響',
  ERR_Q2_DOUBLE_OL_PB1_SILENCE: '雙機過載按 PB1 無法消音',
  ERR_Q2_TH_UNRESET_FLASH: 'TH 未復歸仍應維持過載燈 1Hz 閃爍',
  ERR_Q2_TH_RESET_RECOVER: '雙機 TH 復歸後恢復待機不符',
  ERR_Q2_EMS_STOP: '按 EMS 緊急停止切斷與 HMI 紅燈不符',
  ERR_Q2_OUTPUT_CONFIRM_CB1: '輸出確認異常（CB1 斷開 MC1 未吸合）未鎖定',
  ERR_Q2_OUTPUT_CONFIRM_UNEXPECTED_MC: '輸出確認異常（MC 意外吸合）未鎖定',
  ERR_Q2_FAULT_LOCK_NO_OP: '輸出確認故障鎖定期間應禁止操作',
  ERR_Q2_NFB_REBOOT_RECOVER: '故障排除後 NFB 重新送電復歸不符',
  ERR_Q2_UNRUNNING_TH_LOCK: '未運轉機組 TH 跳脫異常未鎖定',
  ERR_Q2_UNRUNNING_TH_STAYS_LOCKED: '未運轉 TH 故障鎖定期間不應自行解除',
  ERR_Q2_UNRUNNING_TH_NFB_RECOVER: '未運轉 TH 異常排除後 NFB 重送電復歸不符',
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
  if (failCode.startsWith('RS485_') || failCode.startsWith('LOADCELL_') || failCode.startsWith('MISSING_DSW')) {
    return '稱重通訊或指撥接線異常';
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

export function getCandidateComponentLabel(componentId: string): string {
  return COMPONENT_LABELS[componentId] ?? componentId;
}

/**
 * 將底層 GradeReport 轉譯為考生友善的術科評定摘要：
 * - 先給結論（合格 / 不合格），統一主次項口徑（fullyPassed + primaryFailed + secondaryOnlyFailed === functionalCaseCount）
 * - 自動統計影響最多評分點（PRIMARY 優先加權）的前 2 個優先修復元件，供一鍵展開與銜接 AI 跨層除錯
 */
export function summarizeGradeForCandidate(
  report: GradeReport,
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

  const priorityFixes: PriorityFixSuggestion[] = sorted.slice(0, 2).map((entry) => ({
    componentId: entry.componentId,
    displayName: getCandidateComponentLabel(entry.componentId),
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
