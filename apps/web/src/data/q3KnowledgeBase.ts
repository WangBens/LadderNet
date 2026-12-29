import type { FailureReportItem } from '@laddernet/core-grader';
import type { Q1RagRuleEntry } from './q1KnowledgeBase.js';

const Q3_RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  ERR_SERVO_OPC_MISSING: {
    section: '關卡 1 伺服 CN1-7 (OPC) 脈波電源迴路',
    title: '伺服驅動器 CN1-7 (OPC) 未接 DC 24V+，滑台無法實際位移',
    officialRule:
      '士林 SDE-010A2 開集極脈波輸入必須將 CN1-7 (OPC) 接至外掛 PSU DC 24V+ 作為光耦合上拉電源；若斷線，PLC 雖會持續累計 D8350/D8340 脈波數，但實體伺服馬達與滑台完全不會移動。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，以直流藍線將外掛 PSU 24V+ 接至伺服驅動器 CN1-7 (OPC)。',
      '確認伺服驅動器面板上的「OPC 24V✓」狀態燈亮起。',
    ],
  },
  ERR_SERVO_SG_MISSING: {
    section: '關卡 1 伺服 CN1-24 (SG) 控制 0V 共用端',
    title: '伺服驅動器 CN1-24 (SG) 未接 DC 0V，導致 SON 失效且 RDY 恆 OFF',
    officialRule:
      'CN1-24 (SG) 為伺服控制訊號（SON 與 RDY 開集極輸出）的 0V 共用參考點，必須以藍線接至外掛 PSU 0V；未接時激磁 SON 與備妥回授 RDY (X10) 全數無效。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，以直流藍線將外掛 PSU 0V 接至伺服驅動器 CN1-24 (SG)。',
      '確認 FX3U-32MT 下排輸出共用端 COM1–COM3 也已接妥 PSU 0V。',
    ],
  },
  ERR_LIMIT_NOT_LIGHT_ON_NC: {
    section: '官方 §9 其他規定（極限光電 Light-ON NC 斷線保護）',
    title: '左／右極限槽型光電（LSL / LSR）須將 L 腳接至 V+（Light-ON NC）',
    officialRule:
      '依 108 第三題規範，左極限 LSL 與右極限 LSR 須採「入光動作（Light-ON，NC 邏輯）」，讓正常行程內輸入點（X6/X7）常時 ON，一旦遮光或斷線即刻轉 OFF 停止進給並觸發極限警報（M350/M351）。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，以直流藍線將 LSL 與 LSR 的 L 腳分別跨接至各自的 V+ 腳（確認感測器顯示 Light-ON）。',
      '原點 DOG 感測器則維持 L 腳懸空（Dark-ON NO），遮光進入原點區間才導通 X2。',
    ],
  },
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §9 其他規定（EMS 1b NC 斷線急停）',
    title: '緊急停止開關 EMS 須採常閉 b 接點（NC）',
    officialRule:
      '緊急停止按鈕 EMS 連接至 PLC 輸入點（X17）必須採常閉 1b 接點，使正常時輸入點常通 ON、壓下或斷線時立即切斷 MC1/SON 並顯示 M354「緊急停機」。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，點選 EMS 元件切換為常閉（b）接點。',
      '確認階梯圖中於 LDI X17（急停動作）時立即切斷 Y13 (MC1)、Y10 (SON) 並驅動 M354。',
    ],
  },
  ERR_Q3_POWER_ON_DELAY_EARLY: {
    section: '官方 項次 壹（送電 5 秒延遲激磁）',
    title: '送電未滿 5 秒前 MC1/SON 不可提前吸合',
    officialRule:
      'NFB 送電啟動後，須經過 5 秒安全延遲（例如 T1 K50），期間伺服主電源 MC1 與激磁 SON 維持 OFF，滿 5 秒後始可吸合進入待機準備狀態。',
    offlineChecklist: [
      '檢查初始化送電延遲計時器設定值是否為 K50（100ms × 50 = 5.0 秒）。',
      '確認 Y13 (MC1) 與 Y10 (SON) 均串接延遲完成接點（如 T1）且受 X17 (EMS) 保護。',
    ],
  },
  ERR_Q3_JOG_FREQ_CALC: {
    section: '官方 項次 貳（寸動／連續進給速度轉脈波頻率）',
    title: '寸動 D100 / 連續 D102 (rpm) 換算 DD104 / DD106 (Hz) 不符',
    officialRule:
      '在電子齒輪比 2000 pulse/rev（導程 10 mm/rev）下，脈波頻率公式為 f(Hz) = rpm × 2000 ÷ 60 = rpm × 100 ÷ 3（例：75 rpm → 2500 Hz 顯示 2.500 kHz；120 rpm → 4000 Hz 顯示 4.000 kHz）。',
    offlineChecklist: [
      '檢查程式是否使用 32 位元乘除（如 MUL D100 K100 D200 → DDIV D200 K3 D104）避免 16 位元溢位。',
      '確認 D104/D105 (DD104) 與 D106/D107 (DD106) 未被其他暫存器覆寫。',
    ],
  },
  ERR_Q3_HOME_HIGH_SPEED: {
    section: '官方 項次 肆（原點復歸 DZRN 二段減速與 A 點閃爍）',
    title: '按 HOME 後應以 150 rpm 左行復歸、觸 DOG 降 10 rpm 且 A 點 (M190) 1Hz 閃爍',
    officialRule:
      '按 HOME (M103) 啟動 DZRN 原點復歸：高速 150 rpm（5000 Hz）向左尋找 DOG (X2)，觸及 DOG 上緣降為爬行 10 rpm（333 Hz），離開 DOG 下緣即停於 0.0 mm、歸零 D8350/D124，全程 A 點數值（M190）1Hz 閃爍。',
    offlineChecklist: [
      '確認 DZRN 參數為 [DZRN K5000 K333 X2 Y1]（軸一則為 Y0）且方向由驅動器/Y5 控制向左。',
      '確認原點復歸狀態期間有以 M8013（1Hz）驅動 M190 閃爍，完成後停止閃爍。',
    ],
  },
  ERR_Q3_STEP_B_TO_C_REV: {
    section: '官方 項次 陸（單步運轉 B→C 反向定位）',
    title: '單步運轉由 B(140mm) 往 C(80mm) 須正確反向左行',
    officialRule:
      '使用絕對定位指令 DDRVA 時，當目標位置 C (80.0 mm) 小於目前位置 B (140.0 mm)，PLC 自動切換方向接點（Y5/Y4）反向左行並以 SP2 (D142) 速度精準停於 C 點，期間 C 點 (M192) 1Hz 閃爍。',
    offlineChecklist: [
      '確認絕對定位使用 DDRVA（非相對 DDRVI），且將 0.1 mm 單位乘以 K20（20 pulse / 0.1 mm）轉為目標脈波數。',
      '確認位置暫存器 D124 以 DDIV D8350 K20 D124 正確換算並支援負位置二補數。',
    ],
  },
  ERR_Q3_AUTO_STOP_NO_IMMEDIATE_HALT: {
    section: '官方 項次 柒（連續運轉途中按 STOP 須完循環回原點停機）',
    title: '連續運轉途中按 STOP 不可中途急停，須完成本循環回到原點 A 才停機',
    officialRule:
      '連續自動運轉中按下 HMI STOP (M102) 時，僅記憶「循環結束停機旗標（如 SET M12）」，滑台必須走完剩餘點位並以 150→10 rpm 回到原點 A (0.0 mm) 後才停止，絕不可在中途直接跳回待機。',
    offlineChecklist: [
      '檢查 M102 (STOP) 階梯：應為 SET M12 旗標（不可直接 ZRST 步進區間）。',
      '檢查連續循環回到原點 A 後，於判斷 M12=ON 時才停止下一輪並返回待機 S0。',
    ],
  },
  ERR_Q3_EMS_5S_DELAY_EARLY: {
    section: '官方 項次 玖（EMS 解除後 5 秒延遲重啟保護）',
    title: '解除 EMS 栓鎖後未滿 5 秒不可提前激磁或允許啟動',
    officialRule:
      '壓下 EMS 立即切斷 MC1/SON 並彈出 M354「緊急停機」；當 EMS 栓鎖解除（X17 恢復 ON）後，必須重新計時 5 秒（T1 K50）後 MC1 與 SON 才可再次吸合，且須回原點始可重新運轉。',
    offlineChecklist: [
      '確認 EMS 壓下時同步復位送電延遲計時器 T1 與全部運轉步進狀態，確保解除 EMS 後重新倒數完整 5 秒。',
    ],
  },
};

export function lookupQ3RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = Q3_RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;

  return {
    section: `官方第三題（${failure.caseName}）`,
    title: failure.errorMsg || '多段行程定位與顯示控制未符合官方規範',
    officialRule:
      '請比對 01300 第三題 108 官方規範：確認 FX3U-32MT 汲極接線（S/S→24V+、COM→0V）、SDE-010A2 CN1 四迴路（OPC/SG/PP-NP/SON/RDY）、光電模式（DOG Dark-ON / LSL·LSR Light-ON NC）、5 秒延遲激磁與 DDRVA/DZRN/C253 步進邏輯。',
    offlineChecklist: [
      `針對失敗目標 ${failure.failedComponent} 檢查右側 I/O 與 HMI 暫存器對照表。`,
      '檢查上方靜態程式切片中的定位指令參數（脈波數＝0.1mm×20、頻率＝rpm×100÷3）與 STL 狀態轉移。',
    ],
  };
}
