import type { FailureReportItem } from '@laddernet/core-grader';

export interface Q1RagRuleEntry {
  section: string;
  title: string;
  officialRule: string;
  offlineChecklist: string[];
}

export const TAIWAN_01300_GLOSSARY = `
- 自保持（Self-Hold / Latching）：以輸出或輔助繼電器常開接點並聯於啟動按鈕，維持線圈導通。
- 互鎖（Interlock）：以對方常閉接點串聯於迴路中，防止衝突狀態同時動作。
- 常開 a 接點（NO, Normally Open）：未動作時斷開、動作時閉合（階梯圖常用 LD/AND/OR）。
- 常閉 b 接點（NC, Normally Closed）：未動作時閉合、動作時斷開（外部接 NC 時正常態輸入為 ON，程式若保護常態導通應改寫常開 LD/AND，避免與 ANI 雙重反轉）。
- 積熱電驛（TH-RY / TH1~TH3）：過載保護元件，01300 官方規定須接 NC（斷線即跳脫 Fail-Safe）。
- 安全電驛模組（XPS-AF / SR）：雙通道急停監控模組，搭配 CB1(並接 CH1) 與 CB2(串接 CH2) 驗證備援性與啟動檢查，由外掛 DC 24V POWER 供電至 A1/A2，以 13-14 進 PLC 輸入、23-24 切斷 MC1~MC3。
- 步進階梯圖（STL S0~S499 / RET）：三菱 FX 順控狀態區間，於 STL Sa 內執行 SET Sb 自動復位 Sa，支援並行雙步進（如 S0 → SET S20 + SET S80），異狀態可重複 OUT 同一線圈。
- 積算計時器（T246~T255）：T250~T255 為 100ms 斷電保持型積算計時器（急停或離開 STL 時保留累計時間，僅於 RST / ZRST 時歸零），對應 01300 第 1 題急停剩餘計時延續需求。
- 八進位定址（Octal）：三菱 FX 之 X/Y 僅含 0~7（X0~X7、X10~X17、Y0~Y7、Y10~Y17），嚴禁 X8/X9/Y8/Y9。
`.trim();

const RULE_BY_FAIL_CODE: Record<string, Q1RagRuleEntry> = {
  ERR_PL_DIRECT_PLC_DRIVE: {
    section: '官方 §4.1（硬體與接線合規）',
    title: 'PL1~PL3 運轉指示不得脫離 MC 輔助接點直驅',
    officialRule:
      'PL1、PL2、PL3 作為 M1~M3 運轉指示燈時，不得僅由 PLC 輸出點直接控制，必須於外部配線串接對應 MC1~MC3 之常開輔助接點（MC1-a / MC2-a / MC3-a），確認接觸器真實吸合才亮燈。',
    offlineChecklist: [
      '切回「關卡 1：外部接線」，確認 Y11→MC1-a→PL1、Y12→MC2-a→PL2、Y13→MC3-a→PL3 外部有真實串接接觸器常開輔點。',
      '確認 PL1~PL3 與對應 MC-a 走 AC 220V 黃線且最終回接中性線 T1/N。',
    ],
  },
  ERR_EMO_DIRECT_TO_PLC: {
    section: '官方 §4.4（安全電驛強制介入）',
    title: 'PB6(EMO) 須經安全電驛模組控制，嚴禁直連 PLC',
    officialRule:
      '緊急停止開關 PB6(EMO) 具兩組獨立 NC 接點（2b），必須透過安全電驛模組（XPS-AF）執行雙通道備援與啟動檢查，再由 SR 13-14 接入 PLC 輸入端（課本 X6）並以 SR 23-24 串接切斷 MC1~MC3 馬達迴路。',
    offlineChecklist: [
      '移除 PB6/EMO 直接連向 PLC X 端子的導線，改由安全電驛 XPS-AF 的 13-14 乾接點接入 PLC。',
      '確認安全電驛 XPS-AF 的 A1/A2 24VDC 供電來自外掛 DC 24V POWER，且極性 24V→A1 / 0V→A2 正確。',
    ],
  },
  ERR_TH_NOT_FAILSAFE_NC: {
    section: '官方 §4.2（積熱電驛斷線 Fail-Safe）',
    title: 'TH1~TH3 連接 PLC 須採常閉 b 接點（NC）',
    officialRule:
      '積熱電驛 TH1、TH2、TH3 接至 PLC 輸入端之接點必須為常閉（NC），確保平時正常態為 ON、跳脫或斷線時變為 OFF 立即觸發過載保護。',
    offlineChecklist: [
      '確認關卡 1 畫布上的 TH1~TH3 選用「常閉（b）」符號而非「常開（a）」。',
      '確認階梯圖中偵測過載觸發使用常閉（LDI/ANI/LDF），而正常無過載保護（如 M100 = X11 & X12 & X13）串聯使用常開。',
    ],
  },
  ERR_Q1_POWER_STANDBY: {
    section: '官方 壹-1（受電待機狀態）',
    title: '受電待機僅 PL4 恆亮，馬達與 BZ 全滅',
    officialRule:
      '初始條件 CB1=OFF、CB2=ON、NFB=ON、COS=1、PLC=RUN 時，僅電源指示燈 PL4 恆亮，M1~M3、PL1~PL3、PL5 與 BZ 皆須為 OFF。',
    offlineChecklist: [
      '檢查驅動 PL4（課本 Y14）的 Y 輸出在待機（非啟動閃爍、非清料交互閃爍）時是否恆為 ON。',
      '檢查 M1~M3 與 BZ 輸出是否在未按 PB2/COS=1/無過載時誤導通（常見原因：外部 NC 接線與程式 ANI 雙重反轉）。',
    ],
  },
  ERR_Q1_COS_BZ_TEST_ON: {
    section: '官方 壹-2（COS 警報測試）',
    title: 'COS 切至位置 2 時 BZ 恆響且 PL4 恆亮',
    officialRule:
      '無過載且待機下將 COS 切至位置 2（警報測試），蜂鳴器 BZ 應恆響（Steady ON），PL4 維持恆亮，所有馬達保持停止。',
    offlineChecklist: [
      '檢查 COS 切換開關位置 2（課本 X17）對應的 PLC 輸入點是否正確接入 BZ（課本 Y0）輸出迴路。',
      '確認過載鎖定旗標與 COS 形成互斥或（XOR）邏輯：過載時 COS=2 消音、無過載時 COS=2 恆響。',
    ],
  },
  ERR_Q1_COS_BZ_TEST_OFF: {
    section: '官方 壹-3（COS 切回位置 1）',
    title: 'COS 切回位置 1 時 BZ 立即停響',
    officialRule:
      '將 COS 由位置 2 切回位置 1 且無過載與急停異常時，BZ 應立即停止鳴響，僅 PL4 恆亮。',
    offlineChecklist: [
      '確認 BZ 線圈未因多餘自保持或 SET 未復位而持續導通。',
      '確認沒有誤將 COS 位置 1（NC，課本 X16）與位置 2（NO，課本 X17）極性寫反。',
    ],
  },
  ERR_Q1_START_STAGE1: {
    section: '官方 貳-1(1)（順序啟動第 1 段 0~5s）',
    title: '按 PB2 後 0~5s：M1 正轉、PL1 恆亮、PL4 1Hz 閃爍',
    officialRule:
      'COS=1 按下啟動按鈕 PB2 後 0~5 秒內，僅 M1 正轉（MC1 ON、PL1 恆亮），M2/M3 停止，PL4 以 1Hz（ON/OFF 各 0.5s，對應 M8013）閃爍。',
    offlineChecklist: [
      '確認 PB2（課本 X2）啟動迴路已正確自保持或透過 SET 進入啟動狀態（傳統 M0 / 課本步進 S21）。',
      '檢查 M1 輸出（課本 Y1）是否受安全電驛（X6）與 TH1（X11）正常串聯，且未發生外部 NC + ANI 雙重反轉。',
      '確認 PL4（課本 Y14）啟動階段串接 M8013（1Hz 方波）而非恆亮。',
    ],
  },
  ERR_Q1_START_STAGE2: {
    section: '官方 貳-1(2)（順序啟動第 2 段 5~15s）',
    title: '滿 5s 後 M2 加入正轉，計時 10s 才投入 M3',
    officialRule:
      '啟動滿 5 秒後 M2 加入正轉（M1、M2 同時運轉，PL1/PL2 恆亮，PL4 持續 1Hz 閃爍），並開始計時 10 秒準備投入 M3。',
    offlineChecklist: [
      '檢查 5 秒積算計時器設定值是否正確（OUT T250 K50 = 5.0 秒）。',
      '確認 M2 輸出（課本 Y2）已接入啟動第 2 段狀態（傳統 M0+T250 / 課本步進 S22）。',
    ],
  },
  ERR_Q1_START_STAGE2_EARLY: {
    section: '官方 貳-1(2)（啟動 10s 延遲防提早）',
    title: '未滿 15s（M2 尚未跑滿 10s）前 M3 不可提前加入',
    officialRule:
      'M2 加入後須計滿完整 10 秒（總計 15 秒）才可投入 M3，不可提早啟動 M3。',
    offlineChecklist: [
      '檢查投入 M3 的 10 秒積算計時器設定值是否為 K100（OUT T251 K100 = 10.0 秒），避免少打一個 0 寫成 K10（1 秒）。',
      '確認開始計時前（如待機 S20）已執行 ZRST T250 T254 清除上次殘留值。',
    ],
  },
  ERR_Q1_START_STAGE3: {
    section: '官方 貳-1(3)（滿 15s 全速連續運轉）',
    title: '滿 15s 後 M1~M3 全速運轉，PL1~PL4 全數恢復恆亮',
    officialRule:
      '啟動累計滿 15 秒後，M3 加入運轉（M1、M2、M3 持續全速運轉），PL1、PL2、PL3 與 PL4 全數恢復恆亮（PL4 停止閃爍）。',
    offlineChecklist: [
      '確認 M3 達 10s 後進入全速狀態（傳統 M4 / 課本步進 S23）並驅動 Y3（MC3）。',
      '確認 PL4（Y14）在全速運轉階段脫離 M8013 閃爍條件，恢復恆亮。',
    ],
  },
  ERR_Q1_STOP_STAGE1: {
    section: '官方 貳-2(1) / 參 / 肆（依序停機清料第 1 段 0~5s）',
    title: '按 PB1 後 0~5s：M1~M3 全投入、PL2/PL3 恆亮、PL1/PL4 反相 1Hz 交互閃爍',
    officialRule:
      '無論全速、啟動中途或全停狀態按下 PB1，第 1 階段（5 秒）須投入 M1、M2、M3 全部正轉，PL2/PL3 恆亮，PL1 與 PL4 以 1Hz 反相（180° 交替 ON/OFF）交互閃爍。',
    offlineChecklist: [
      '確認按 PB1（課本 X1 NC）時三個馬達皆投入（特別在啟動中途或全停按 PB1 時，須進入 S31 或同步置位 M4 驅動 M1~M3）。',
      '確認 PL1（Y11）與 PL4（Y14）使用相反極性的 M8013（例如 PL4 用 M8013、PL1 用 !M8013），不可同相閃爍。',
    ],
  },
  ERR_Q1_STOP_STAGE2: {
    section: '官方 貳-2(2)（依序停機清料第 2 段 5~15s）',
    title: '清料滿 5s 後 M1 停，M2/M3 續跑 10s，PL2/PL4 反相交互閃爍',
    officialRule:
      'PB1 清料滿 5 秒後 M1 停止，M2、M3 繼續正轉 10 秒，PL1 滅、PL3 恆亮、PL2 與 PL4 反相 1Hz 交互閃爍。',
    offlineChecklist: [
      '檢查清料第 1 段 5 秒積算計時器（T252 K50）完成後是否確實切斷 M1 並切換至 M2 清料階段（傳統 M2 / 課本步進 S32）。',
      '確認 PL2（Y12）與 PL4（Y14）於此階段採相反極性 M8013 交互閃爍。',
    ],
  },
  ERR_Q1_STOP_STAGE3: {
    section: '官方 貳-2(3)（依序停機清料第 3 段 15~20s）',
    title: '清料滿 15s 後 M2 停，M3 續跑 5s，PL3/PL4 反相交互閃爍',
    officialRule:
      'PB1 清料累計滿 15 秒（M2 跑滿 10 秒）後 M2 停止，M3 繼續正轉 5 秒，PL1/PL2 滅，PL3 與 PL4 反相 1Hz 交互閃爍。',
    offlineChecklist: [
      '檢查 M2 清料 10 秒積算計時器（T253 K100）完成後是否切斷 M2 並切換至 M3 清料階段（傳統 M3 / 課本步進 S33）。',
      '確認 PL3（Y13）與 PL4（Y14）於此階段採相反極性 M8013 交互閃爍。',
    ],
  },
  ERR_Q1_STOP_DONE: {
    section: '官方 貳-2(4)（清料完成全機停轉）',
    title: '清料滿 20s 後全機停止，僅 PL4 恢復恆亮',
    officialRule:
      'M3 最後 5 秒清料完成後，所有馬達停止，PL1~PL3 熄滅，PL4 恢復恆亮並回到待機狀態。',
    offlineChecklist: [
      '確認清料第 3 段 5 秒積算計時器（T254 K50）完成後重置全部運轉階段並執行 ZRST T250 T254（課本步進版切回 S20 並維持 S80）。',
    ],
  },
  ERR_Q1_EMO_STOP: {
    section: '官方 伍-2（急停中斷動作）',
    title: '按 PB6(EMO) 所有馬達立即停轉、PL4 恆亮、BZ 1Hz 斷續響',
    officialRule:
      '運轉中按下 PB6(EMO)，安全電驛立即切斷，所有馬達停轉，PL1~PL3 熄滅，PL4 恆亮，BZ 以 1Hz（ON/OFF 各 0.5s）斷續鳴響。',
    offlineChecklist: [
      '確認安全電驛 SR 13-14（課本 X6）斷開時立刻中斷輸出（課本步進 S80→S81 執行 ZRST Y1 Y17，傳統版 RST M10）但不清除已累計之積算計時器（T250~T254）。',
      '確認 BZ（課本 Y0）在 !X6（SR 斷開）時串接 M8013 形成 1Hz 斷續響。',
    ],
  },
  ERR_Q1_EMO_RESUME_M1M2: {
    section: '官方 伍-4(1)（急停解除後按 PB2 恢復原操作）',
    title: '解除急停並按 PB2 後須恢復中斷前之 M1/M2 運轉狀態',
    officialRule:
      '解除 PB6(EMO) 栓鎖後馬達仍保持停止，待按下 PB2 才恢復中斷前的操作階段（M1/M2 正轉、PL4 閃爍）。',
    offlineChecklist: [
      '確認急停發生時僅以並行支路 S81（或關閉運轉許可 M10）遮罩輸出，切勿將原本步進狀態 S21~S33 清除回待機！',
      '確認解除急停（X6 ON）後按 PB2（X2）能從 S81 切回 S80（或重新 SET M10）恢復原階段。',
    ],
  },
  ERR_Q1_EMO_REMAINING_TIME: {
    section: '官方 伍-4(2)（急停剩餘計時延續）',
    title: '急停恢復後須延續剩餘時間（<10s 即投入 M3）',
    officialRule:
      '急停中斷前已運轉的時間必須保留，解除急停按 PB2 恢復後僅需跑完剩餘秒數即自動投入下一台馬達（不可重頭計滿 10 秒）。',
    offlineChecklist: [
      '三菱 FX 普通計時器 T0~T199 斷電會歸零，必須使用 100ms 積算計時器 T250~T255（急停斷電時自動保持目前累計秒數）。',
      '檢查急停（!X6 / S81）或恢復啟動（PB2）階梯是否誤執行了 RST/ZRST 把 T250~T254 清空！',
    ],
  },
  ERR_Q1_FULL_TH1_M2M3: {
    section: '官方 陸-1(1)（全運轉 TH1 跳脫分級清料）',
    title: 'M1~M3 全運轉時 TH1 跳脫：M1 停，M2/M3 續跑 10s 清料',
    officialRule:
      '全運轉中 TH1 跳脫時，PL5 與 BZ 恆亮／恆響，M1 立即停止，M2 與 M3 繼續運轉 10 秒（PL3 恆亮、PL2/PL4 交互閃爍），再由 M3 獨跑 5 秒後停機。',
    offlineChecklist: [
      '確認 TH1 跳脫（!X11）時不可把 M2/M3 一併全停，須轉入 M2 清料 10s 階段（傳統 M2 / 課本步進 S32）。',
      '確認過載鎖定旗標維持 BZ 恆響且鎖定 PB1/PB2，同時允許清料流程跑完。',
    ],
  },
  ERR_Q1_M1M2_TH1_M2_ONLY: {
    section: '官方 柒-2(1)~(2)（M1/M2 運轉中 TH1 跳脫與 M3 提前投入）',
    title: 'M1/M2 運轉中 TH1 跳脫：M2 跑滿 10s 且 M3 延續剩餘時間 (<10s) 提前加入',
    officialRule:
      'M1/M2 啟動計時中途 TH1 跳脫時，M1 立即停、M2 獨立續跑 10 秒（PL2/PL4 交互閃爍）；同時 M3 合併跳脫前已計之時間滿 10 秒（<10s）提前加入正轉，待 M2 滿 10s 停轉後 M3 再跑 5s 停機。',
    offlineChecklist: [
      '確認「投入 M3 之 10s 積算計時器（T251）」與「M2 清料 10s 積算計時器（T253）」彼此獨立不共用！',
      'TH1 跳脫轉入 M2 清料（S32 / M2）時須保留 T251 已累積數值，並在 M2 清料階段持續累加 T251 至滿 10s 投入 M3（Y3）。',
    ],
  },
  ERR_Q1_DOUBLE_UNLOCK: {
    section: '官方 拾（雙重解鎖鎖定規定）',
    title: 'TH 復歸後只要仍有馬達清料中，BZ 須續響且 PB1/PB2 無效',
    officialRule:
      'TH 跳脫後即使立刻復歸（PL5 熄滅），只要仍有馬達執行過載清料，BZ 仍須維持恆響且按 PB1/PB2 皆無作用；須待「全部 TH 復歸」且「所有馬達皆停轉」才解除過載鎖定。',
    offlineChecklist: [
      '確認清除過載鎖定旗標（傳統 M20 / 步進 M102）的條件同時串聯「X11 & X12 & X13（全部 TH 復歸）」與「!Y1 & !Y2 & !Y3（全部馬達停止）」。',
    ],
  },
  ERR_Q1_SAFETY_RELAY_LOCK: {
    section: '官方 拾壹（安全電驛 CB1/CB2 備援與啟動檢查）',
    title: 'CB1/CB2 故障鎖定期間按 PB2 不得啟動，須排除故障後重按／放 EMO 復歸',
    officialRule:
      '安全電驛偵測雙通道不一致故障（CB1=ON 並接短路或 CB2=OFF 串接斷路）時立即切斷並故障鎖定，解除 EMO 後仍不復歸；須排除故障後再次按下並釋放 PB6(EMO) 才恢復安全狀態。',
    offlineChecklist: [
      '確認 PLC 啟動／運轉迴路皆串聯安全電驛輸入點（課本 X6），且馬達迴路經由安全電驛 SR 23-24 乾接點切斷。',
    ],
  },
};

const DEFAULT_FALLBACK_RULE: Q1RagRuleEntry = {
  section: '官方 01300-10802101 第一題「自動啟閉控制」總則',
  title: '三段輸送帶順序啟停、清料與過載保護規範',
  officialRule:
    '正常啟動：M1(0s) → 5s → M2 → 10s → M3（啟動期 PL4 1Hz 閃爍，全速恆亮）；按 PB1 依序清料：M1~M3(5s, PL1/PL4 交互閃) → M2/M3(10s, PL2/PL4 交互閃) → M3(5s, PL3/PL4 交互閃) → 全停；EMO 急停保留剩餘計時（T250~T254 積算計時器）、BZ 1Hz 斷續響；TH1~TH3 採 NC 斷線即跳脫並分級清料與雙重解鎖。',
  offlineChecklist: [
    '比對下方「相關外部接線摘要」的 NO/NC 接點型式與「精簡 PLC-DSL 切片」中的常開/常閉指令是否極性一致。',
    '確認失敗時間點對應的積算計時器設定值（5s = T250/T252/T254 K50，10s = T251/T253 K100）與狀態轉移條件是否齊備。',
    '檢查目標輸出線圈是否出現雙線圈後蓋前覆蓋，或受安全電驛／接觸器輔助接點切斷。',
  ],
};

/**
 * 依據 failCode 與 caseName 檢索對應之 01300 官方規則片段（靜態 RAG，純前端零延遲）。
 */
export function lookupQ1RagRule(failure: FailureReportItem): Q1RagRuleEntry {
  const exact = RULE_BY_FAIL_CODE[failure.failCode];
  if (exact !== undefined) return exact;

  const code = failure.failCode.toUpperCase();
  if (code.includes('TH2')) {
    return {
      section: '官方 陸 / 柒 / 捌（TH2 過載分級清料）',
      title: 'TH2 跳脫：M1/M2 立即停，若 M3 已運轉則續跑 5s 清料',
      officialRule:
        'TH2 跳脫時 M1 與 M2 立即停止，PL5 恆亮、BZ 恆響；若跳脫瞬間 M3 正在運轉，M3 須繼續運轉 5 秒（PL3 與 PL4 反相交互閃爍）後停轉；若 M3 尚未投入則全機立即停轉。',
      offlineChecklist: [
        '檢查 TH2 跳脫（!X12）分支是否區分「M3 運轉中（轉入 S33 5s 清料）」與「M3 未運轉（立即退回 S20 全停）」。',
        '確認過載鎖定與 COS=2（X17）消音／復歸提醒邏輯正常。',
      ],
    };
  }
  if (code.includes('TH3')) {
    return {
      section: '官方 陸 / 捌（TH3 過載全停與鎖定）',
      title: 'TH3 跳脫：所有馬達立即停止，復歸前 PB1/PB2 無效',
      officialRule:
        'TH3 跳脫時所有馬達立即停止，PL4/PL5 恆亮、BZ 恆響，在 TH3 復歸前按下 PB1 或 PB2 皆不得啟動。',
      offlineChecklist: [
        '確認 TH3 跳脫（!X13）立即清除所有運轉階段（課本步進退回 S20，傳統版清除 M0~M10）並維持過載鎖定。',
      ],
    };
  }
  if (code.includes('TH1')) {
    return RULE_BY_FAIL_CODE.ERR_Q1_FULL_TH1_M2M3!;
  }
  if (code.includes('EMO') || code.includes('SAFETY')) {
    return RULE_BY_FAIL_CODE.ERR_Q1_EMO_REMAINING_TIME!;
  }
  if (code.includes('UNLOCK') || failure.caseName.includes('拾、')) {
    return RULE_BY_FAIL_CODE.ERR_Q1_DOUBLE_UNLOCK!;
  }
  if (code.includes('STOP') || code.includes('CLEAR')) {
    return RULE_BY_FAIL_CODE.ERR_Q1_STOP_STAGE1!;
  }
  if (code.includes('COS') || code.includes('BZ')) {
    return RULE_BY_FAIL_CODE.ERR_Q1_COS_BZ_TEST_ON!;
  }

  return DEFAULT_FALLBACK_RULE;
}
