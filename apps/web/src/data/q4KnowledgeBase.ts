import type { FailureReportItem } from '@laddernet/core-grader';
import type { Q1RagRuleEntry } from './q1KnowledgeBase.js';

const Q4_RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §2 其它規定（PB4 / TH 1b NC 斷線保護）',
    title: '緊急停止 PB4 (EMS) 與積熱電驛 TH 皆須採常閉 1b 接點',
    officialRule:
      '依 108 第四題規範，PB4（EMS）與 M1 積熱電驛 TH（15A）接入 PLC 輸入點時必須採常閉 1b 接點（NC），讓正常待機時輸入點常時 ON；壓下急停、過載跳脫或斷線時即刻轉 OFF 停止 M1/MC2 並鳴警報。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，將 PB4 與 TH 元件皆切換為常閉（b）接點。',
      '確認階梯圖以 LDI X11 偵測急停、LDI X12 偵測過載，且兩者皆立即切斷 MC1/MC2/PL1/PL2。',
    ],
  },
  ERR_Q4_COMP_LT3: {
    section: '官方 項次 壹（四段料位動態補償 0% / 6% / 12% / 20%）',
    title: '切斷值 D1 須依儲料桶 LT1 / LT2 / LT3 即時切換四段落差補償',
    officialRule:
      '設 D0 為指撥設定值（0.1 kg 整數）：高於 LT1 補償 20%（D1 = D0 - D0×20÷100）、達 LT2 補償 12%、達 LT3 補償 6%、低於 LT3 補償 0%（D1 = D0）。不可寫死固定 10% 補償。',
    offlineChecklist: [
      '確認 DSW X14 Y10 D0 K1 持續由 M8000 驅動；秤重模組 FBs-1HLC5 位址 42307（K2306）預設為 2 Word（32-bit），建議以 ADPRW H1 H3 K2306 H2/K2 D100 搭配 DDIV D100 K10 寫入 D2（因滿量程 20000 ≤ 32767，模擬器亦相容 1 Word 的 ADPRW H1 H3 K2306 K1/H1 D100 + DIV K10 寫法）。',
      '檢查四段補償階梯：LT1(X0)→K20、/LT1·LT2→K12、/LT1·/LT2·LT3→K6、/LT3→K0，並採 32-bit DDIV 計算 D1 = D0 - (D0×D10)÷100。',
    ],
  },
  ERR_Q4_COMP_LT2: {
    section: '官方 項次 壹（LT2 中位準 12% 補償）',
    title: 'LT1 空位且 LT2 滿位時切斷值 D1 應補償 12%',
    officialRule:
      '當 LT1 (X0)=OFF、LT2 (X1)=ON 時，系統須採用 12% 落差補償（例如設定 100.0 kg → 切斷值 88.0 kg），並即時顯示於 HMI D1。',
    offlineChecklist: [
      '確認中位準分支條件為 LDI X0 AND X1，避免與高位準 LT1 同時成立造成覆寫。',
    ],
  },
  ERR_Q4_COMP_LT1: {
    section: '官方 項次 壹（LT1 高位準 20% 補償）',
    title: 'LT1 滿位時切斷值 D1 應補償 20% 且 Modbus ADPRW 讀值須正確',
    officialRule:
      '確認 PLC 已透過 M8411 設定 D8420=H1091（19200 bps, 8-N-1, RS-485）與 D8421=H1（Modbus RTU Master），並以 ADPRW H1 H3 K2306 H2/K2 D100（2 Word 32-bit，搭配 DDIV K10）讀取 FBs-1HLC5 42307 重量值存入 D2（因滿量程 20000 ≤ 32767，模擬器亦相容 1 Word K1/H1 + DIV K10 寫法）；LT1 滿位補償 20%。',
    offlineChecklist: [
      '檢查關卡 1 之 RS-485 D+/D-/SG 是否極性正確、FBs-1HLC5 是否已接入 DC 24V。',
      '確認 ADPRW 指令讀取站號 H1、功能碼 H3、位址 K2306（42307），並依資料長度選擇 H2/K2（配 DDIV）或 H1/K1（配 DIV）。',
    ],
  },
  ERR_Q4_LSG_INTERLOCK_MANUAL: {
    section: '官方 項次 貳（手動操作 LS-G 閘門限位連鎖）',
    title: '出料閘門未關妥（LS-G 未動作）時按 PB2 不可啟動下料馬達 M1',
    officialRule:
      '手動或自動啟動下料前，必須確認出料閘門已完全關閉（講義接法 /X5 = ON）；若閘門開啟或限位開關未復歸，按 PB2/PB1 必須封鎖 M1 下料以防粉料直漏。',
    offlineChecklist: [
      '確認手動下料與自動啟動條件皆串聯閘門關妥接點（講義極性為 LDI X5）。',
    ],
  },
  ERR_Q4_AUTO_RESIDUAL_15S: {
    section: '官方 項次 參（自動模式殘料 15 秒自動排清）',
    title: '計量桶有殘留料（D2 > 0）進入自動模式時須倒數 15 秒再自動開閘',
    officialRule:
      '在 COS4=2（自動）且計量值 D2 > 0 時，應立即啟動 15 秒倒數（顯示於 HMI D3，期間按 PB1 無作用），15 秒到開啟 MC2/PL2 排空至 0 kg 後立即關閘。',
    offlineChecklist: [
      '確認於復電首掃描有以首次 Modbus 讀值就緒旗標（如 M21）保護，避免 D2 尚未讀回時誤判已歸零。',
      '確認倒數計時器值有透過 SUB 轉為剩餘秒數寫入 D3。',
    ],
  },
  ERR_Q4_AUTO_COOLDOWN_10S_BLOCK: {
    section: '官方 項次 參（連續 3 次計量與 10 秒冷卻封鎖）',
    title: '單週期須完整計量 3 次（5s/3s），第 3 次後倒數 10 秒期間封鎖 PB1',
    officialRule:
      '按一次 PB1 須自動重複 3 次「下料至切斷值 → 停 5s → 開閘歸零關門」，第 1、2 次之間隔 3s，第 3 次完成後倒數 10s（顯示於 D3），10s 未滿前按 PB1 無作用。',
    offlineChecklist: [
      '檢查計數器 C0 設定值為 K3，且每次開閘排清完成觸發一次計數上升緣。',
      '確認第 3 次完成後進入 10 秒冷卻狀態（T K100），結束前不可回到可按 PB1 的待機狀態。',
    ],
  },
  ERR_Q4_EMS_FILL_BZ: {
    section: '官方 項次 肆（EMS 緊急停止 0.5s 斷續警報與 COS4=0 消音亮 PL3）',
    title: '按緊急停止 PB4 時須即刻停機且 BZ 以 0.5s 斷續響，切 COS4=0 改亮 PL3',
    officialRule:
      '壓下 PB4（1b NC 斷開）須立即切斷 MC1/MC2/PL1/PL2 並以 M8013 驅動 BZ 1Hz（0.5s ON/OFF）斷續響；將 COS4 切至 0（/X3·/X4）時 BZ 停響且改亮 PL3；PB4 復歸後 PL3 熄滅並回歸正常（自動有殘料走 15s 清料）。',
    offlineChecklist: [
      '確認急停狀態中當 COS4 ≠ 0 時由 M8013 驅動 BZ，COS4 = 0 時停 BZ 改驅動 PL3。',
    ],
  },
  ERR_Q4_TH_OVERLOAD: {
    section: '官方 項次 肆（M1 積熱電驛 TH 15A 過載保護）',
    title: 'TH 跳脫時須全停機且 BZ 連續響至 TH 復歸',
    officialRule:
      '下料馬達過載 TH（1b NC 斷開）跳脫時，立即停止 MC1/MC2/PL1/PL2 並使 BZ 恆亮連續鳴響，直到 TH 手動復歸才停響。',
    offlineChecklist: [
      '確認 LDI X12 驅動 BZ 恆響（勿誤串 M8013），且急停／過載皆切斷所有下料與出料輸出。',
    ],
  },
  ERR_Q4_OUTAGE_UNDER_5S_RESUME: {
    section: '官方 項次 伍（出料中斷電 ≤ 5 秒停電保持與 RTC 續排）',
    title: '出料中斷電 ≤ 5 秒復電須維持開閘出料（MC2/PL2）',
    officialRule:
      '出料階段須於停電保持區（M500 與 D210/D211）記錄出料旗標與 32-bit RTC 秒數（D8015×3600 + D8014×60 + D8013）；復電 M8002 計算停電秒差 ≤ 5 秒時，直接恢復開閘出料至歸零關門。',
    offlineChecklist: [
      '確認出料旗標使用 FX3U 停電保持區 M500–M1023、時間戳使用 D200–D511。',
      '確認 M8002 冷重啟當掃描尚未覆寫舊時間戳（須串 ANI M8002），且秒差運算使用 32-bit DADD/DSUB。',
    ],
  },
  ERR_Q4_OUTAGE_OVER_5S_LOCK: {
    section: '官方 項次 伍（出料中斷電 > 5 秒復電鎖定與 PB3 5 秒清料）',
    title: '出料中斷電 > 5 秒復電不可自動續排，須鎖定待按 PB3 清料＋歸零後 5 秒關門',
    officialRule:
      '復電秒差 > 5 秒時，以停電保持旗標（如 M501）鎖定禁止自動出料與 15s 殘料排空，須由操作者於 COS4=2 直接按 PB3 開閘排料至 0 kg，再維持 5 秒倒數（D3）後關閘復歸正常。',
    offlineChecklist: [
      '確認 M8002 判定 D> D240 K5 時先 SET M501 再由 LD M501 轉入復電鎖定狀態，且鎖定狀態接受 PB3 (X10) 觸發清料。',
      '確認歸零後串聯 M21（首次 Modbus 讀值就緒）再開始 5 秒關閘倒數。',
    ],
  },
};

export function lookupQ4RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = Q4_RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;

  if (failure.failCode.startsWith('ERR_Q4_COMP_')) {
    return Q4_RULE_BY_FAIL_CODE.ERR_Q4_COMP_LT3!;
  }
  if (failure.failCode.startsWith('ERR_Q4_MANUAL_')) {
    return Q4_RULE_BY_FAIL_CODE.ERR_Q4_LSG_INTERLOCK_MANUAL!;
  }
  if (failure.failCode.startsWith('ERR_Q4_AUTO_')) {
    return Q4_RULE_BY_FAIL_CODE.ERR_Q4_AUTO_COOLDOWN_10S_BLOCK!;
  }
  if (failure.failCode.startsWith('ERR_Q4_EMS_')) {
    return Q4_RULE_BY_FAIL_CODE.ERR_Q4_EMS_FILL_BZ!;
  }
  if (failure.failCode.startsWith('ERR_Q4_OUTAGE_')) {
    return Q4_RULE_BY_FAIL_CODE.ERR_Q4_OUTAGE_OVER_5S_LOCK!;
  }

  return {
    section: '108 工業配線乙級 第四題「粉料秤重控制系統」',
    title: `${failure.failedComponent} 動作與官方 55 點規格不符`,
    officialRule:
      '請對照關卡 1（混壓 COM、RS-485 D+/D-/SG、4 位 BCD 指撥 DSW 與 PB4/TH 1b）與關卡 2 階梯圖之四段料位補償、殘料 15s、3 次自動計量（5s/3s/10s）及斷電 ≤5s/>5s 停電保持邏輯。',
    offlineChecklist: [
      '先確認關卡 1 外部接線審核 10/10 通過（尤其 RS-485 極性與 FBs-1HLC5 供電）。',
      '再檢查階梯圖 DSW / ADPRW、D3 倒數計時與停電保持區 M500/D210 設定。',
    ],
  };
}
