import type { PhysicalActionType, Q1PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type { GuideControlTarget } from '../components/PlantPanel.js';

export type RubricCaseId =
  | '壹'
  | '貳'
  | '參'
  | '肆'
  | '伍'
  | '陸'
  | '柒'
  | '捌'
  | '玖'
  | '拾'
  | '拾壹';

export interface OfficialRubricRow {
  order: string;
  operation: string;
  steadyOn: string;
  flashing: string;
  timing: string;
  primaryMotors: string;
}

export interface OfficialRubricItem {
  caseId: RubricCaseId;
  title: string;
  /** 本項次涵蓋之主要功能檢核點數（全卷共 157 項，含 §4 合規 7 項；主要功能 0 容錯） */
  primaryChecksCount: number;
  /** 本項次佔官方評分表次要功能總計 65 項之權重項數（全卷容許錯誤 ≤ 13 項／20%） */
  secondaryWeight: number;
  /** 對應官方「二、其他部分（重大／主要缺點）」紅線條文 */
  otherDefectClause?: string;
  rows: OfficialRubricRow[];
}

export interface FactoryPracticeQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TutorialPresetAction {
  action: PhysicalActionType;
  target: string;
  value?: string | boolean;
  /** 若設定此值，執行動作後以 20ms 固定步長快轉指定毫秒 */
  advanceMs?: number;
}

export interface TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: RubricCaseId;
  rubricStepLabel: string;
  /** 本步驟特別對應之官方「二、其他部分（重大／主要缺點）」紅線提醒 */
  otherDefectWarning?: string;
  /** 需要使用者操作之盤面目標元件（null 表示純觀察等待階段） */
  targetControl: GuideControlTarget | null;
  /** 顯示在發光框選元件上的精簡指向標籤 */
  highlightHint?: string;
  /** 頂部醒目浮動提示：告訴新手下一步要做什麼 */
  actionPrompt: string;
  /** 使用者完成動作後（或觀察期）底部要觀察的重點 */
  observePrompt: string;
  /** 進入本步驟時是否自動暫停模擬定格等待使用者操作 */
  autoPauseBeforeAction: boolean;
  /** 點擊「自動演示這一步」時執行之實體動作序列 */
  autoDemoActions: TutorialPresetAction[];
  /** 若本步驟包含 5s / 10s 行程等待，顯示「快轉至本段完成」之建議快轉毫秒數 */
  fastForwardMs?: number;
  /** 判斷使用者是否已觸發目標動作（由 AWAIT_ACTION 轉入 OBSERVING） */
  isActionTriggered?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => boolean;
  /** 判斷本步驟的目標機台狀態是否已達成 */
  isCompleted: (snap: Q1PlantSnapshot, mem: PlcMemory | null) => boolean;
  /** 工廠實務「為什麼這樣做？」互動思考問答 */
  factoryQuiz: FactoryPracticeQuiz;
}

export interface TutorialUnitSpec {
  id: string;
  unitNumber: number;
  title: string;
  subtitle: string;
  rubricIds: RubricCaseId[];
  /** 切換至此單元時之初始場景重置與預熱動作（保證從任何狀態跳轉皆 100% 一致） */
  setupActions?: TutorialPresetAction[];
  steps: TutorialStepSpec[];
}

/**
 * 官方評分表「二、其他部分（重大／主要缺點）」總覽（對齊 docs/Q1_GROUND_TRUTH.md §4）
 */
export const Q1_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§4-1',
    severity: '主要缺點（0 容錯）',
    clause: 'PL1、PL2、PL3 作為運轉指示燈時，不得僅由 PLC 輸出接點直接控制，必須串接對應 MC1–MC3 常開輔助接點確認接觸器真實吸合。',
  },
  {
    code: '§4-2',
    severity: '主要缺點（0 容錯）',
    clause: '積熱電驛 TH1–TH3 接至 PLC 輸入端之接點必須為常閉 b 接點（NC），確保控制線斷線時立即等同過載跳脫（Fail-Safe）。',
  },
  {
    code: '§4-3',
    severity: '主要缺點（0 容錯）',
    clause: '緊急停止開關 PB6(EMO) 接點電路若被切斷，必須立即等同緊急停止動作（2b 雙常閉 Fail-Safe）。',
  },
  {
    code: '§4-4',
    severity: '重大缺點（直接不合格）',
    clause: 'PB6(EMO) 必須透過安全電驛模組（XPS-AF）執行雙通道備援與啟動檢查，嚴禁跳過安全電驛直接連入 PLC 輸入端；電源或主迴路短路亦直接判定不合格。',
  },
];

/**
 * 01300-10802101 第一站第一題「自動啟閉控制」完整 11 大項官方評分表主資料
 * （精準對齊 docs/Q1_GROUND_TRUTH.md §5 與 data/questions/q1/testbench.json：
 *   主要功能 150 + §4 合規 7 = 157 項 0 容錯；次要功能總計 65 項，容許錯誤 ≤ 13 項／20%）
 */
export const Q1_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<OfficialRubricItem> = [
  {
    caseId: '壹',
    title: '受電與性能測試（NFB / VM·VS / COS 警報測試）',
    primaryChecksCount: 9,
    secondaryWeight: 3,
    otherDefectClause: '受電前須確認主迴路與控制電源無短路、AC 220V 與 DC 24V 無混接（短路屬重大缺點直接不合格）。',
    rows: [
      {
        order: '1',
        operation: 'CB1=OFF、CB2=ON、NFB=ON、COS=1、PLC=RUN（VS 切換量測 VRS/VST/VTR=220V）',
        steadyOn: 'PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1、M2、M3 皆停止',
      },
      {
        order: '2',
        operation: 'COS 切至位置 2（警報測試）',
        steadyOn: 'PL4、BZ',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1、M2、M3 皆停止',
      },
      {
        order: '3',
        operation: 'COS 切回位置 1（正常運轉）',
        steadyOn: 'PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1、M2、M3 皆停止',
      },
    ],
  },
  {
    caseId: '貳',
    title: '正常操作（順序啟動全程 5s→10s 與 PB1 依序停機清料）',
    primaryChecksCount: 24,
    secondaryWeight: 12,
    otherDefectClause: '§4-1：PL1、PL2、PL3 運轉指示必須經對應 MC1–MC3 輔助接點介入，不得由 PLC 單獨直驅。',
    rows: [
      {
        order: '1(1)',
        operation: 'COS=1 按下啟動鍵 PB2（0~5 秒）',
        steadyOn: 'PL1',
        flashing: 'PL4（1Hz 閃爍）',
        timing: '5s（T250）',
        primaryMotors: 'M1 正轉',
      },
      {
        order: '1(2)',
        operation: '啟動滿 5 秒後（5~15 秒）',
        steadyOn: 'PL1、PL2',
        flashing: 'PL4（1Hz 閃爍）',
        timing: '10s（T251）',
        primaryMotors: 'M1、M2 正轉',
      },
      {
        order: '1(3)',
        operation: '啟動累計滿 15 秒後（全速連續運轉）',
        steadyOn: 'PL1、PL2、PL3、PL4',
        flashing: '無（PL4 恢復恆亮）',
        timing: '連續',
        primaryMotors: 'M1、M2、M3 全速正轉',
      },
      {
        order: '2(1)',
        operation: '按下停止鍵 PB1（清料第 1 段 0~5 秒）',
        steadyOn: 'PL2、PL3',
        flashing: 'PL1 / PL4（1Hz 反相交互閃）',
        timing: '5s（T252）',
        primaryMotors: 'M1、M2、M3 正轉',
      },
      {
        order: '2(2)',
        operation: '清料滿 5 秒後（第 2 段 5~15 秒）',
        steadyOn: 'PL3',
        flashing: 'PL2 / PL4（1Hz 反相交互閃）',
        timing: '10s（T253）',
        primaryMotors: 'M1 停；M2、M3 正轉',
      },
      {
        order: '2(3)',
        operation: '清料滿 15 秒後（第 3 段 15~20 秒）',
        steadyOn: '—',
        flashing: 'PL3 / PL4（1Hz 反相交互閃）',
        timing: '5s（T254）',
        primaryMotors: 'M1、M2 停；M3 正轉',
      },
      {
        order: '2(4)',
        operation: '清料滿 20 秒後（全機停轉待機）',
        steadyOn: 'PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1、M2、M3 全停',
      },
    ],
  },
  {
    caseId: '參',
    title: '啟動中途立即按 PB1 清除殘留物件',
    primaryChecksCount: 12,
    secondaryWeight: 4,
    rows: [
      {
        order: '1→2',
        operation: '按 PB2 剛啟動 M1 後立即按 PB1',
        steadyOn: '同 貳-2(1)~(4)',
        flashing: 'PL1/PL4 → PL2/PL4 → PL3/PL4 交互閃',
        timing: '5s / 10s / 5s',
        primaryMotors: 'M1~M3 全投入 → 依序 M1→M2→M3 停轉',
      },
    ],
  },
  {
    caseId: '肆',
    title: '全停待機下按 PB1 清除殘留物件',
    primaryChecksCount: 12,
    secondaryWeight: 4,
    rows: [
      {
        order: '1',
        operation: '全停待機狀態下直接按 PB1',
        steadyOn: '同 貳-2(1)~(4)',
        flashing: 'PL1/PL4 → PL2/PL4 → PL3/PL4 交互閃',
        timing: '5s / 10s / 5s',
        primaryMotors: 'M1~M3 全投入 → 依序 M1→M2→M3 停轉',
      },
    ],
  },
  {
    caseId: '伍',
    title: '操作中途按緊急停止 PB6(EMS) 與剩餘計時延續',
    primaryChecksCount: 12,
    secondaryWeight: 6,
    otherDefectClause: '§4-3 / §4-4：PB6(EMO) 須為雙常閉 2b 斷線即停並經安全電驛模組切斷馬達硬體迴路，嚴禁直連 PLC。',
    rows: [
      {
        order: '1',
        operation: '按 PB2 待 M2 加入運轉約 4~5 秒',
        steadyOn: 'PL1、PL2',
        flashing: 'PL4（1Hz 閃爍）',
        timing: '已計 ~5s',
        primaryMotors: 'M1、M2 正轉',
      },
      {
        order: '2',
        operation: '按下緊急停止 PB6(EMS)',
        steadyOn: 'PL4',
        flashing: 'BZ（1Hz 斷續響）',
        timing: 'T251 保持',
        primaryMotors: 'M1、M2、M3 立即全停',
      },
      {
        order: '3',
        operation: '旋開解除 PB6(EMS) 栓鎖',
        steadyOn: 'PL4',
        flashing: '無（BZ 停響）',
        timing: 'T251 保持',
        primaryMotors: '維持全停（不得自動暴衝）',
      },
      {
        order: '4(1)',
        operation: '再按啟動鍵 PB2（延續剩餘計時）',
        steadyOn: 'PL1、PL2',
        flashing: 'PL4（1Hz 閃爍）',
        timing: '<10s 剩餘秒數',
        primaryMotors: '恢復 M1、M2 正轉',
      },
      {
        order: '4(2)',
        operation: '延續計滿總計 10 秒後',
        steadyOn: 'PL1、PL2、PL3、PL4',
        flashing: '無',
        timing: '累計滿 10s',
        primaryMotors: 'M3 自動投入全速正轉',
      },
    ],
  },
  {
    caseId: '陸',
    title: 'M1/M2/M3 全運轉下 TH1 / TH2 / TH3 分別跳脫與復歸',
    primaryChecksCount: 24,
    secondaryWeight: 10,
    otherDefectClause: '§4-2：TH1–TH3 接至 PLC 必須採常閉 b 接點（NC），控制線斷線即等同跳脫（Fail-Safe）。',
    rows: [
      {
        order: '1(1)~(3)',
        operation: '全運轉中 TH1 跳脫 → 10s → 5s → 停 → 復歸',
        steadyOn: 'PL3,PL5,BZ → PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL2/PL4 → PL3/PL4 交互閃',
        timing: '10s / 5s',
        primaryMotors: 'M1 立即停 → M2,M3(10s) → M3(5s) → 全停',
      },
      {
        order: '4(1)~(2)',
        operation: '全投入中 TH2 跳脫 → 5s → 停 → 復歸',
        steadyOn: 'PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL3/PL4 交互閃',
        timing: '5s',
        primaryMotors: 'M1,M2 立即停 → M3(5s) → 全停',
      },
      {
        order: '7~10',
        operation: '全運轉中 TH3 跳脫（期間按 PB2/PB1 無效）→ 復歸',
        steadyOn: 'PL4、PL5、BZ',
        flashing: '無',
        timing: '立即',
        primaryMotors: 'M1、M2、M3 立即全停',
      },
    ],
  },
  {
    caseId: '柒',
    title: 'M1/M2 運轉時 TH1 / TH2 跳脫（含 M3 提前投入與 COS 復歸提醒）',
    primaryChecksCount: 15,
    secondaryWeight: 10,
    otherDefectClause: '§4-2：過載跳脫切 COS=2 消音後若於 COS=2 復歸 TH，BZ 須再鳴響提醒操作員切回 COS=1。',
    rows: [
      {
        order: '2(1)~(4)',
        operation: 'M1/M2 運轉約 4s 時 TH1 跳脫',
        steadyOn: 'PL5,BZ → PL3,PL5,BZ → PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL2/PL4(10s) → PL3/PL4(5s)',
        timing: 'M3 <10s 投入；M2 跑滿 10s；M3 再 5s',
        primaryMotors: 'M1 停 → M2 跑 10s 且 M3 提前加入 → M3 跑 5s → 全停',
      },
      {
        order: '3~5',
        operation: 'COS=2 消音 → TH1 復歸（BZ 響提醒）→ COS=1 停響',
        steadyOn: '3: PL4,PL5 · 4: PL4,BZ · 5: PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: '全停',
      },
      {
        order: '7~8',
        operation: 'M1/M2 運轉時 TH2 跳脫 → 復歸',
        steadyOn: 'PL4、PL5、BZ → PL4',
        flashing: '無',
        timing: '立即',
        primaryMotors: 'M1、M2 立即全停',
      },
    ],
  },
  {
    caseId: '捌',
    title: 'M2/M3 清料運轉時 TH2 / TH3 分別跳脫',
    primaryChecksCount: 9,
    secondaryWeight: 5,
    rows: [
      {
        order: '2(1)~(2)',
        operation: 'M2/M3 運轉時 TH2 跳脫 → 5s → 停（含 COS=2 消音提醒）',
        steadyOn: 'PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL3/PL4 交互閃',
        timing: '5s',
        primaryMotors: 'M2 立即停 → M3 跑 5s → 全停',
      },
      {
        order: '7~8',
        operation: 'M2/M3 運轉時 TH3 跳脫 → 復歸',
        steadyOn: 'PL4、PL5、BZ',
        flashing: '無',
        timing: '立即',
        primaryMotors: 'M2、M3 立即全停',
      },
    ],
  },
  {
    caseId: '玖',
    title: '單台 M1 運轉時 TH1 跳脫',
    primaryChecksCount: 3,
    secondaryWeight: 3,
    rows: [
      {
        order: '1~5',
        operation: '按 PB2 僅 M1 運轉時立即 TH1 跳脫 → COS=2 → 復歸 → COS=1',
        steadyOn: 'PL4,PL5,BZ → PL4,PL5 → PL4,BZ → PL4',
        flashing: '無',
        timing: '立即',
        primaryMotors: 'M1 立即停止',
      },
    ],
  },
  {
    caseId: '拾',
    title: 'TH 復歸後仍須等全機停轉才解鎖（雙重解鎖規定）',
    primaryChecksCount: 9,
    secondaryWeight: 3,
    otherDefectClause: '雙重解鎖缺一不可：即使 TH 已復歸（PL5 滅），清料未結束前 BZ 須續響且 PB1/PB2 全鎖定。',
    rows: [
      {
        order: '2(1)~(3)',
        operation: '按 PB1 全投入 → TH1 跳脫並立即復歸（期間按 PB2/PB1 皆無作用）',
        steadyOn: '2(1) PL3,BZ → 2(2) BZ → 2(3) PL4',
        flashing: 'PL2/PL4(10s) → PL3/PL4(5s)',
        timing: '10s / 5s',
        primaryMotors: 'M2,M3(10s) → M3(5s) → 全停後始解鎖',
      },
    ],
  },
  {
    caseId: '拾壹',
    title: '安全電驛測試（CB1 備援性切斷與 CB2 啟動檢查故障鎖定）',
    primaryChecksCount: 21,
    secondaryWeight: 5,
    otherDefectClause: '§4-4：安全電驛偵測單通道故障（CB1=ON 黏著或 CB2=OFF 斷路）須鎖定（FAULT LATCHED），故障排除後須「重按再放開 PB6(EMO)」執行啟動檢查才可復歸。',
    rows: [
      {
        order: '1~6',
        operation: 'CB1=ON（模擬 CH1 黏著）→ 運轉中按 PB6 → 旋開 PB6（按 PB2 無效）→ CB1=OFF → 再按並放開 PB6 → 按 PB2 啟動',
        steadyOn: 'PL4',
        flashing: '故障鎖定期間 BZ 1Hz 斷續響',
        timing: '即時',
        primaryMotors: '備援立即停轉 → 鎖定無法啟動 → 排除並重按/放 PB6 後恢復啟動',
      },
      {
        order: '7~11',
        operation: '按 PB6 後切 CB2=OFF（模擬 CH2 斷路）→ 旋開 PB6（按 PB2 無效）→ CB2=ON → 再按並放開 PB6 → 按 PB2 啟動',
        steadyOn: 'PL4',
        flashing: '故障鎖定期間 BZ 1Hz 斷續響',
        timing: '即時',
        primaryMotors: '啟動檢查攔截無法重啟 → 排除並重按/放 PB6 後恢復啟動',
      },
    ],
  },
];

export const Q1_RUBRIC_BY_ID: Record<RubricCaseId, OfficialRubricItem> = Object.fromEntries(
  Q1_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]),
) as Record<RubricCaseId, OfficialRubricItem>;

/**
 * 5 大互動教學單元（涵蓋第 1 題官方評分表 壹～拾壹 全部核心動作與工廠實務講解）
 */
export const Q1_TUTORIAL_UNITS: ReadonlyArray<TutorialUnitSpec> = [
  // =========================================================================
  // 單元一：送電與性能測試（項次 壹）
  // =========================================================================
  {
    id: 'unit-1-power-cos',
    unitNumber: 1,
    title: '送電與性能測試',
    subtitle: '量測三相線電壓 220V 與 COS 警報測試',
    rubricIds: ['壹'],
    steps: [
      {
        id: 'u1-s1-vs',
        title: '切換 VS 電壓選擇開關確認三相受電',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 1｜受電待機與電壓量測',
        otherDefectWarning: '受電前考官會先以三用電表測試無短路（短路為重大缺點直接不及格），送電後確認 PL4 恆亮、馬達與 BZ 全滅。',
        targetControl: 'VS',
        highlightHint: '👇 點擊 VS 切換量測 VRS 220V',
        actionPrompt: '請點擊左上方「VS 電壓切換旋鈕」或按鈕（如 VRS），觀察交流電壓表 VM 指針偏轉至 220V。',
        observePrompt: '確認 VM 顯示 220V AC、電源指示燈 PL4 恆亮，且 M1–M3、PL1–PL3、PL5 與 BZ 皆保持熄滅。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'VS', value: 'VRS' }],
        isActionTriggered: (_a, target) => target === 'VS',
        isCompleted: (snap) => snap.controls.vsPosition !== 'OFF' && snap.loads.PL4,
        factoryQuiz: {
          question: '🏭 工廠開機前為什麼要先用 VS 輪流確認 VRS / VST / VTR 三相線電壓，而不是直接按啟動？',
          options: [
            '為了提防「欠相」或電壓異常，避免三相馬達單相運轉燒毀線圈',
            '為了讓 PLC 記住目前的電壓數值才會開始掃描',
            '純粹為了讓電壓表指針活動避免生鏽',
          ],
          correctIndex: 0,
          explanation:
            '工廠三相 220V 馬達若缺少一相（欠相）直接啟動，轉子會堵轉並產生數倍過電流，短時間內就會燒毀馬達！開機前先用 VS 檢查 VRS、VST、VTR 均為正常 220V 是最基本的電氣巡檢標準。',
        },
      },
      {
        id: 'u1-s2-cos2',
        title: '將 COS 切至位置 2 測試蜂鳴器警報',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 2｜COS 警報測試（BZ 恆響）',
        targetControl: 'COS',
        highlightHint: '👇 點擊 COS 切至位置「2」',
        actionPrompt: '請點擊左下角「COS 警報測試/復歸」旋鈕（或直接點數字 2）切至位置 2，測試蜂鳴器是否恆響。',
        observePrompt: '觀察 BZ 進入「恆響」狀態且 PL4 維持恆亮，所有馬達保持停止。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'COS' && val === '2',
        isCompleted: (snap) => snap.controls.cosPosition === '2' && snap.loads.BZ && snap.loads.PL4,
        factoryQuiz: {
          question: '🏭 為什麼控制盤要特別設計「待機下切 COS=2 就能測試 BZ」的功能？',
          options: [
            '讓操作員在開工前先確認警報蜂鳴器沒壞，避免真正過載時聽不到警告',
            '用來測試馬達是否能反轉運轉',
            '切至位置 2 可以讓輸送帶加速 2 倍',
          ],
          correctIndex: 0,
          explanation:
            '蜂鳴器平常不會響，若線圈斷線或接線鬆脫平常完全察覺不到。透過開工前把 COS 切至「警報測試 (2)」，可 1 秒確認聲響警報系統正常，屬於工安預防點檢（Lamp/Buzzer Test）。',
        },
      },
      {
        id: 'u1-s3-cos1',
        title: '將 COS 切回位置 1 恢復待機',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 3｜切回正常運轉位置',
        targetControl: 'COS',
        highlightHint: '👇 點擊 COS 切回位置「1」',
        actionPrompt: '測試完成後，請將「COS 旋鈕」切回位置 1（正常運轉位置）。',
        observePrompt: 'BZ 立即停響歸零，僅保留 PL4 電源指示燈恆亮。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS', value: '1', advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'COS' && val === '1',
        isCompleted: (snap) => snap.controls.cosPosition === '1' && !snap.loads.BZ && snap.loads.PL4,
        factoryQuiz: {
          question: '🏭 若忘記將 COS 切回 1（停留在 2），本題在過載復歸時會發生什麼事？',
          options: [
            '積熱電驛復歸後 BZ 會再次鳴響，提醒操作員必須將 COS 切回正常位置 1',
            '系統會自動幫你把機械旋鈕轉回位置 1',
            '三台馬達會自動全速啟動',
          ],
          correctIndex: 0,
          explanation:
            '評分表項次 柒-4、捌-4、玖-4 明定：在 COS=2 消音狀態下復歸 TH 後，BZ 必須再次響起作為「旋鈕未歸位提醒（XOR 邏輯）」，防止操作員把警報留在靜音狀態導致下次過載無聲！',
        },
      },
    ],
  },

  // =========================================================================
  // 單元二：正常順序啟動與依序停機清料（項次 貳、參、肆）
  // =========================================================================
  {
    id: 'unit-2-normal-seq',
    unitNumber: 2,
    title: '正常順序啟動與依序清料',
    subtitle: 'M1(5s)→M2(10s)→M3 啟動與 PB1 停料交互閃爍',
    rubricIds: ['貳', '參', '肆'],
    steps: [
      {
        id: 'u2-s1-pb2',
        title: '按 PB2 順序啟動（M1→5s→M2→10s→M3）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 步驟 1(1)~(3)｜順序啟動 5s → 10s → 全速',
        otherDefectWarning: '§4-1 重大合規紅線：PL1、PL2、PL3 運轉指示燈必須外部串接對應 MC1–MC3 常開輔助接點，嚴禁僅由 PLC Y 輸出直驅！',
        targetControl: 'PB2',
        highlightHint: '👇 點擊黃色按鈕 PB2 啟動',
        actionPrompt: '請點擊黃色「PB2 啟動」按鈕，觀察 M1 立即啟動、PL1 恆亮與 PL4 1Hz 閃爍；可按「4x 加速」或「快轉」看滿 15 秒全速！',
        observePrompt: '觀察 0~5s 僅 M1（T250 計時）→ 5s 後 M2 加入（T251 計時 10s）→ 滿 15s 後 M3 加入且 PL4 恢復恆亮！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 200 },
        ],
        fastForwardMs: 15200,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB2',
        isCompleted: (snap) => snap.loads.MC1 && snap.loads.MC2 && snap.loads.MC3 && snap.loads.PL4,
        factoryQuiz: {
          question: '🏭 工廠輸送帶為什麼要「M1 先轉 5 秒 → M2 再轉 10 秒 → M3 最後啟動」，而不是三台馬達同時一起啟動？',
          options: [
            '錯開馬達起動湧入電流（避開瞬間跳電）並配合前段 5s/10s 輸送行程空載節能',
            '因為 PLC 一次只能讓一個 Y 輸出點變成 ON',
            '為了讓指示燈 PL4 有時間閃爍比較好看',
          ],
          correctIndex: 0,
          explanation:
            '三相感應馬達直入起動瞬間電流可達額定電流 5～7 倍！三台同開易造成主斷路器 NFB 跳脫與電網壓降；分時順序啟動（5s / 10s 剛好配合 M1 與 M2 輸送帶行程）既能錯開起動尖峰電流，又能等貨物送達下游時才啟動下一段皮帶節省電力。',
        },
      },
      {
        id: 'u2-s2-pb1-stop',
        title: '按 PB1 停止進料並依序清料（交互閃爍）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 步驟 2(1)~(4)｜PB1 依序清料與反相交互閃爍',
        targetControl: 'PB1',
        highlightHint: '👇 點擊黃色按鈕 PB1 依序停機清料',
        actionPrompt: '三台全速運轉中！請點擊黃色「PB1 停止」按鈕，觀察入口立即停止投料並開始 5s→10s→5s 依序清料。',
        observePrompt: '仔細觀察 PL1/PL4（5s）→ PL2/PL4（10s）→ PL3/PL4（5s）之 1Hz 反相交互閃爍，直至帶上貨物全數送出並全機停轉！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 200 },
        ],
        fastForwardMs: 20400,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB1',
        isCompleted: (snap, mem) =>
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.MC3 &&
          snap.loads.PL4 &&
          (mem?.S[20] === true || (mem?.elapsedMs ?? 0) > 20000),
        factoryQuiz: {
          question: '🏭 按下「停止鍵 PB1」為什麼不直接把三台輸送帶立刻切斷，反而要等 M1(5s) → M2(10s) → M3(5s) 依序停轉（甚至全停待機按 PB1 也要跑一次，對應評分表項次 參、肆）？',
          options: [
            '為了先停投料再把皮帶上的殘留工件全數清空，避免停機積料變質、壓壞皮帶或下次重啟堵料',
            '因為電磁接觸器 MC 斷電後會自然延遲 20 秒才放開',
            '為了讓操作員有 20 秒可以離開現場',
          ],
          correctIndex: 0,
          explanation:
            '在食品、化工、礦石或自動化產線中，若直接急停把重物留在皮帶上，不僅可能導致物料凝固／變質，下次開機更會因滿載啟動超載跳脫！因此正常停機（PB1）必定執行「停料＋依序清料」，且全停時按 PB1（項次 肆）也能一鍵清除前次異常殘留在帶上的工件。',
        },
      },
    ],
  },

  // =========================================================================
  // 單元三：緊急停止（EMO）與剩餘計時延續（項次 伍）
  // =========================================================================
  {
    id: 'unit-3-emo-retentive',
    unitNumber: 3,
    title: '緊急停止與剩餘計時延續',
    subtitle: 'PB6 硬體切斷、T251 斷電保持與按 PB2 續跑',
    rubricIds: ['伍'],
    setupActions: [
      { action: 'PRESS', target: 'PB2', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB2', advanceMs: 8800 },
    ],
    steps: [
      {
        id: 'u3-s1-press-emo',
        title: 'M1/M2 運轉計時中途壓下 PB6 緊急停止',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 2｜操作中途按 PB6(EMS) 急停',
        otherDefectWarning: '§4-3 / §4-4 紅線：PB6(EMO) 必須為 2b 雙常閉接點並經安全電驛模組硬體切斷馬達，嚴禁直連 PLC 輸入點！',
        targetControl: 'PB6',
        highlightHint: '👇 點擊紅色蘑菇頭 PB6 緊急停止',
        actionPrompt: '已為您預熱至「M1/M2 正轉、T251 已累計約 4 秒（還剩 6 秒投入 M3）」。請點擊右下角紅色蘑菇頭「PB6 緊急停止」！',
        observePrompt: '觀察安全電驛立即切斷馬達（SAFE CUTOFF）、M1/M2 全停、PL4 恆亮、BZ 呈現「1Hz 斷續響」，且下方積算計時器 T251 死死保留約 4.0/10.0s 不歸零！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'PRESS', target: 'PB6', advanceMs: 1200 }],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB6',
        isCompleted: (snap) => snap.controls.emoLatched && !snap.loads.MC1 && !snap.loads.MC2,
        factoryQuiz: {
          question: '🏭 為什麼過載警報時 BZ 要「恆響」，而緊急停止 PB6(EMO) 時 BZ 改為「1Hz 斷續響」，且 PLC 必須改用 T250–T255 積算計時器？',
          options: [
            '用不同聲響頻率讓現場人員聽音辨別「過載 vs 急停」，並用積算計時器記憶已輸送行程免得重啟超時堵料',
            '因為急停時蜂鳴器電源電壓不足所以斷斷續續',
            '純粹為了節省蜂鳴器 50% 的耗電量',
          ],
          correctIndex: 0,
          explanation:
            '工廠現場吵雜，聽覺區分「長鳴＝設備過載、1Hz 斷續＝急停／安全連鎖觸發」能縮短排障時間；而積算計時器（T250–T255）保留急停前工件已走過的行程時間，恢復後只需跑完剩餘秒數即可無縫接上 M3！',
        },
      },
      {
        id: 'u3-s2-release-emo',
        title: '順時針旋開 PB6 解除栓鎖（確認不自動暴衝）',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 3｜解除 PB6(EMS) 栓鎖',
        targetControl: 'PB6',
        highlightHint: '👇 再次點擊 PB6 旋開彈起',
        actionPrompt: '確認現場安全後，請再次點擊紅色蘑菇頭「PB6」將其順時針旋開解除栓鎖。',
        observePrompt: '觀察 SAFE READY 恢復綠燈、BZ 停響、PL4 恆亮，但 M1/M2 保持靜止（解除急停絕不可直接自動重啟馬達！），T251 依然保留原累計秒數。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RELEASE', target: 'PB6', advanceMs: 400 }],
        isActionTriggered: (action, target) => action === 'RELEASE' && target === 'PB6',
        isCompleted: (snap) =>
          !snap.controls.emoLatched && snap.safetyRelay.safeReady && !snap.loads.MC1 && !snap.loads.BZ,
        factoryQuiz: {
          question: '🏭 依據 ISO 13849 與台灣職安法規，旋開急停蘑菇頭 PB6 後為什麼馬達「絕對不能」自動恢復運轉？',
          options: [
            '防止意外重啟（Unexpected Start-up）捲傷仍在機台旁排除異常的維修人員，必須額外按 PB2 確認啟動',
            '因為旋開 PB6 時沒有通電給馬達',
            '因為 PLC 必須重新斷電開機才能動作',
          ],
          correctIndex: 0,
          explanation:
            '「解除急停不得直接重啟設備」是全球機械安全最高鐵律！現場常有兩名人員協作，旋開急停僅代表「解除安全鎖定」，必須回到操作盤明確按下「PB2 啟動」才能恢復運轉。',
        },
      },
      {
        id: 'u3-s3-resume-pb2',
        title: '按 PB2 恢復運轉並驗證 <10s 延續投入 M3',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 4(1)~(2)｜按 PB2 延續剩餘計時投入 M3',
        targetControl: 'PB2',
        highlightHint: '👇 點擊 PB2 恢復原階段並延續計時',
        actionPrompt: '請點擊黃色「PB2 啟動」按鈕，觀察 M1/M2 立刻恢復運轉，且只需再跑剩餘約 6 秒（<10s）M3 即自動加入！',
        observePrompt: '觀察 T251 從保留值繼續累進至 10.0s，M3 準時投入且 PL1–PL4 全部恢復恆亮！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 200 },
        ],
        fastForwardMs: 6600,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB2',
        isCompleted: (snap) => snap.loads.MC1 && snap.loads.MC2 && snap.loads.MC3 && snap.loads.PL4,
        factoryQuiz: {
          question: '🏭 若考生寫程式時誤用普通計時器 T0（而非積算計時器 T251），在這個步驟會發生什麼扣分錯誤？',
          options: [
            '急停斷電瞬間 T0 歸零，按 PB2 後會重頭再等整整 10 秒才開 M3，違反項次 伍-4(1) <10s 剩餘計時檢核',
            '普通計時器 T0 完全無法編譯',
            'M1 與 M2 會同時停轉',
          ],
          correctIndex: 0,
          explanation:
            '三菱 FX 通用型計時器 T0–T199 只要線圈條件斷開立即清零；必須採用 100ms 積算計時器 T250–T255（僅於 RST/ZRST 歸零），才能在急停後精準延續剩餘計時通過項次 伍！',
        },
      },
    ],
  },

  // =========================================================================
  // 單元四：分級過載保護與雙重解鎖（項次 陸、柒、捌、玖、拾）
  // =========================================================================
  {
    id: 'unit-4-overload-unlock',
    unitNumber: 4,
    title: '分級過載保護與雙重解鎖',
    subtitle: 'TH1 下游續跑清料、TH 復歸仍鎖定與 TH3 全停',
    rubricIds: ['陸', '柒', '捌', '玖', '拾'],
    setupActions: [
      { action: 'PRESS', target: 'PB2', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB2', advanceMs: 15400 },
    ],
    steps: [
      {
        id: 'u4-s1-th1-trip',
        title: '全運轉下觸發 TH1 跳脫（上游停、下游續清料）',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸 · 步驟 1(1)｜全運轉 TH1 跳脫分級清料',
        otherDefectWarning: '§4-2 紅線：TH1–TH3 接至 PLC 必須接 NC 常閉 b 接點（斷線即等同過載跳脫 Fail-Safe）！',
        targetControl: 'TH1_TEST',
        highlightHint: '👇 點擊盤內 TH1 紅色 TEST 跳脫',
        actionPrompt: '已為您預熱至 M1/M2/M3 三台全速運轉！請點擊右側 DIN 鋁軌上「TH1 的紅色 TEST 按鈕」模擬第 1 段馬達過載跳脫。',
        observePrompt: '觀察 M1 立即停止，但下游 M2/M3 繼續正轉清料（PL2/PL4 交互閃爍、PL3 恆亮），同時 PL5 過載燈與 BZ 警報恆亮恆響！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH1', advanceMs: 600 }],
        isActionTriggered: (action, target) => action === 'TRIP' && target === 'TH1',
        isCompleted: (snap) =>
          snap.controls.th1Tripped &&
          !snap.loads.MC1 &&
          snap.loads.MC2 &&
          snap.loads.MC3 &&
          snap.loads.PL5 &&
          snap.loads.BZ,
        factoryQuiz: {
          question: '🏭 M1（最上游）過載跳脫時，為什麼不把整條產線三台馬達全停，而是讓下游 M2、M3 繼續跑完 10s→5s 清料？',
          options: [
            '上游 M1 已停不再送新料，讓沒故障的下游 M2、M3 把帶上殘留工件清光可避免整線報廢與重啟卡料',
            '因為 M2 與 M3 沒有裝積熱電驛所以停不下來',
            '因為 TH1 跳脫時電壓不足以讓 MC2/MC3 釋放',
          ],
          correctIndex: 0,
          explanation:
            '連續產線遵循「故障點及上游立即停、正常下游完成清料」原則：TH1 跳脫時 M1 停（不再進料），M2/M3 繼續把殘留品送出；若在 M1/M2 運轉中 TH1 跳脫（項次 柒），M3 甚至會延續剩餘時間提前接手，將產線損失降到最低！',
        },
      },
      {
        id: 'u4-s2-double-unlock',
        title: '立即按 TH1 RESET 驗證「雙重解鎖」鎖定規定',
        rubricCaseId: '拾',
        rubricStepLabel: '項次 拾 · 步驟 2(1)~(3)｜TH 復歸後仍須等全停才解鎖',
        otherDefectWarning: '項次 拾關鍵考點：清料未結束前即使 TH1 已復歸（PL5 熄滅），BZ 仍須維持恆響且按 PB1/PB2 全數鎖定，直到 M2/M3 全停始解鎖！',
        targetControl: 'TH1_RESET',
        highlightHint: '👇 點擊 TH1 藍色 RESET 觀察雙重解鎖',
        actionPrompt: '趁 M2/M3 還在清料中，請點擊「TH1 藍色 RESET」提前復歸積熱電驛，接著可快轉觀察何時 BZ 才真正停響解鎖！',
        observePrompt: '注意看：PL5 立刻熄滅，但因為 M2/M3 仍在清料中，BZ 依舊恆響且 PB1/PB2 無效；必須等 M2(10s)→M3(5s) 全機停轉那一刻 BZ 才停響解鎖！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RESET', target: 'TH1', advanceMs: 400 }],
        fastForwardMs: 15200,
        isActionTriggered: (action, target) => action === 'RESET' && target === 'TH1',
        isCompleted: (snap) =>
          !snap.controls.th1Tripped &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.MC3 &&
          !snap.loads.BZ &&
          snap.loads.PL4,
        factoryQuiz: {
          question: '🏭 為什麼 TH1 都已經按下 RESET 復歸了，在 M2/M3 清料還沒跑完前系統仍不允許按 PB2 重新啟動 M1？',
          options: [
            '防止清料未完成就貿然投料造成新舊批次混料與過載點反覆燒毀，須達「TH 全復歸＋全機停轉」雙重安全條件',
            '因為藍色 RESET 按鈕需要 15 秒才會導通',
            '因為 PLC 在清料階段會暫停讀取輸入 X',
          ],
          correctIndex: 0,
          explanation:
            '在實際工廠裡，過載清料屬於異常排除收尾階段，必須確保產線完全清空靜止且所有過載繼電器已排除（雙重解鎖條件），才允許操作員重新按 PB2 開始新一批生產！',
        },
      },
      {
        id: 'u4-s3-th3-trip',
        title: '對比測試：全運轉觸發最下游 TH3 跳脫（全線立即急停）',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸 · 步驟 7~10｜TH3 跳脫全機立即停轉',
        targetControl: 'TH3_TEST',
        highlightHint: '👇 點擊 TH3 紅色 TEST 驗證全線停轉',
        actionPrompt: '請點擊盤內最右側「TH3 紅色 TEST 按鈕」（若馬達靜止，點「自動演示這一步」可一鍵啟動至全速後觸發 TH3）。',
        observePrompt: '觀察最下游 TH3 跳脫時，M1、M2、M3 不做任何清料延遲、全部立即停止，PL4/PL5/BZ 恆亮恆響！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 15400 },
          { action: 'TRIP', target: 'TH3', advanceMs: 400 },
        ],
        isActionTriggered: (action, target) => action === 'TRIP' && target === 'TH3',
        isCompleted: (snap) =>
          snap.controls.th3Tripped &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.MC3 &&
          snap.loads.PL5 &&
          snap.loads.BZ,
        factoryQuiz: {
          question: '🏭 同樣是過載，為什麼 TH1 跳脫可以讓下游繼續清料，而 TH3（最尾端）跳脫必須「全線三台馬達立刻全停」？',
          options: [
            '最尾端 M3 卡死停轉時若上游 M1、M2 繼續運轉，貨物會瞬間在尾端堆積擠爆機台，因此必須全線立即急停',
            '因為 TH3 的額定電流比 TH1 小',
            '因為 TH3 直接串接在 NFB 主斷路器上',
          ],
          correctIndex: 0,
          explanation:
            '這正是工業配線最經典的「逆向連鎖（Upstream Interlock）」觀念：出口塞車（M3 故障）時，所有往它送貨的上游（M1、M2）一秒都不能再轉，否則立刻堆料損毀設備甚至引發人員工安事故！',
        },
      },
    ],
  },

  // =========================================================================
  // 單元五：安全電驛備援性與啟動檢查（項次 拾壹）
  // =========================================================================
  {
    id: 'unit-5-safety-relay',
    unitNumber: 5,
    title: '安全電驛備援與啟動檢查',
    subtitle: 'CB1 單通道故障切斷、鎖定與排除後重按/放 PB6 復歸',
    rubricIds: ['拾壹'],
    steps: [
      {
        id: 'u5-s1-cb1-on',
        title: '切上 CB1 模擬急停通道 1 接點黏著故障',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 1｜投入 CB1（並接 EMO CH1）',
        otherDefectWarning: '§4-4 重大缺點：若考生投機將 PB6 直連 PLC 而跳過安全電驛 XPS-AF，本項次將完全無法偵測 CB1/CB2 單通道故障而直接不及格！',
        targetControl: 'CB1',
        highlightHint: '👇 點擊 CB1 切至 ON 模擬 CH1 黏著',
        actionPrompt: '請點擊盤內 DIN 鋁軌上「CB1 斷路器」切至 ON（並接 EMO CH1，模擬其中一組常閉接點燒熔黏死）。',
        observePrompt: 'CB1 切至 ON 後目前尚未按急停（兩通道仍皆閉合），機台看似正常；接下來我們按下急停測試安全電驛能不能抓出這顆故障！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'CB1', value: true, advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'CB1' && val === true,
        isCompleted: (snap) => snap.controls.cb1On,
        factoryQuiz: {
          question: '🏭 安全電驛 XPS-AF 為什麼要使用「兩組獨立常閉接點（2b，CH1＋CH2）」監控同一顆緊急停止按鈕 PB6？',
          options: [
            '達成 ISO 13849 Cat.4 雙通道備援：就算一組接點燒熔黏死，另一組仍能立刻切斷馬達並鎖定報錯',
            '因為單一組接點承受不了 24V 直流電',
            '為了多消耗兩顆斷路器 CB1/CB2 提升成本',
          ],
          correctIndex: 0,
          explanation:
            '在危險機台（如沖壓機、輸送線）中，若急停按鈕只有單一接點且剛好老化黏著，按下急停將完全無效釀成重災！雙通道備援確保「單一元件故障絕不喪失安全停機功能（Single Fault Tolerance）」。',
        },
      },
      {
        id: 'u5-s2-emo-fault-latch',
        title: '按下 PB6 觸發單通道備援切斷與 FAULT LATCHED 鎖定',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 2~3｜備援停機與故障鎖定',
        targetControl: 'PB6',
        highlightHint: '👇 點擊 PB6 觸發備援切斷與故障鎖定',
        actionPrompt: '請點擊紅色「PB6 緊急停止」，觀察雖然 CH1 被 CB1 旁路黏住（仍亮綠燈），但 CH2 斷開立即讓安全電驛切斷並進入紅燈 FAULT LATCHED！',
        observePrompt: '看盤內 SR 模組：CH1 綠、CH2 紅、FLT 紅燈亮起（FAULT LATCHED），BZ 以 1Hz 斷續響；此時即使旋開 PB6 按 PB2 也無法啟動！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 400 },
          { action: 'PRESS', target: 'PB6', advanceMs: 600 },
        ],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB6',
        isCompleted: (snap) =>
          snap.controls.emoLatched && !snap.safetyRelay.safeReady && snap.safetyRelay.faultLatched,
        factoryQuiz: {
          question: '🏭 安全電驛偵測到 CH1 與 CH2 狀態不一致時，為什麼要「故障鎖定（FAULT LATCHED）」不讓機台再啟動？',
          options: [
            '強制迫使維修人員查修已壞掉的通道，避免機台帶著「單腳跛行」的殘缺安全迴路繼續生產直到第二通道也壞掉',
            '因為安全電驛內部保險絲燒斷了',
            '為了等 10 秒讓馬達冷卻',
          ],
          correctIndex: 0,
          explanation:
            '這叫「故障偵測與防再啟動（Fault Detection）」！若沒鎖定，操作員根本不知道 CH1 已經黏死，繼續用僅存的 CH2 生產，等到哪天 CH2 也故障時急停就徹底失效了。',
        },
      },
      {
        id: 'u5-s3-cb1-off',
        title: '排除故障：將 CB1 切回 OFF（觀察仍保持鎖定）',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 4｜排除 CB1 故障並驗證啟動檢查',
        targetControl: 'CB1',
        highlightHint: '👇 點擊 CB1 切回 OFF 排除通道 1 故障',
        actionPrompt: '請點擊盤內「CB1 斷路器」切回 OFF 排除故障（先排除短路，再執行完整 EMO 同步斷開／閉合測試）。',
        observePrompt: '當 PB6 保持壓下且 CB1 切 OFF 後，CH1 與 CH2 同步斷開，安全電驛清除故障鎖定（準備接受旋開復歸）！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'CB1', value: false, advanceMs: 300 }],
        isActionTriggered: (_a, target, val) => target === 'CB1' && val === false,
        isCompleted: (snap) => !snap.controls.cb1On && !snap.safetyRelay.faultLatched,
        factoryQuiz: {
          question: '🏭 為什麼排除 CB1/CB2 故障後，安全電驛一定要確認「雙通道同步斷開（再按 PB6）→ 再同步閉合（旋開 PB6）」才肯復歸（Off Check / 啟動檢查）？',
          options: [
            '確保兩條通道的急停接點都確實能「正常切斷」也能「正常復歸」，而非假性接觸恢復',
            '為了讓操作員練習按急停的手感',
            '因為 CB1 斷路器必須連動 PB6 才能通電',
          ],
          correctIndex: 0,
          explanation:
            '這就是官方規格書中的「自動檢查啟動安全（Start-up / Off Check）」！安全電驛在重新閉合 K1/K2 之前，會強迫驗證一次完整的雙通道同步開→閉循環，確保兩組接點皆完好無損。',
        },
      },
      {
        id: 'u5-s4-release-emo-ok',
        title: '旋開 PB6 完成安全復歸（SAFE READY 綠燈恢復）',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 5~6｜旋開 PB6 恢復 SAFE READY',
        targetControl: 'PB6',
        highlightHint: '👇 點擊 PB6 旋開恢復 SAFE READY',
        actionPrompt: '雙通道故障已排除且完成同步斷開驗證！請點擊「PB6」旋開彈起，恢復 SAFE READY 綠燈。',
        observePrompt: '恭喜完成全部 5 大單元教學！SAFE READY 恢復綠燈、BZ 停響、PL4 恆亮，機台已可隨時按 PB2 重新啟動（CB2 串接斷路測試亦可切換至自由操作模式親自體驗）！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RELEASE', target: 'PB6', advanceMs: 400 }],
        isActionTriggered: (action, target) => action === 'RELEASE' && target === 'PB6',
        isCompleted: (snap) =>
          !snap.controls.emoLatched && snap.safetyRelay.safeReady && !snap.safetyRelay.faultLatched,
        factoryQuiz: {
          question: '🏭 在工乙考場實作評分時，以下哪一種接法能同時通過「項次 拾壹」與「§4 其它規定」？',
          options: [
            '外掛 DC 24V POWER 供電給 XPS-AF (A1/A2)，SR 13-14 進 PLC 輸入，SR 23-24 串聯切斷 MC1–MC3 迴路',
            '把 PB6 兩條線直接接到 PLC 的 X6 與 0V，安全電驛空著不接',
            '把 SR 23-24 拿去切斷 PL4 與 BZ，讓急停時燈和蜂鳴器全滅',
          ],
          correctIndex: 0,
          explanation:
            '標準合規接法是：XPS-AF 由外掛 DC 24V POWER 供電，13-14 作為 PLC 急停輸入（X6），23-24 硬體切斷 MC1–MC3 馬達迴路（保留 PL4 電源燈與 BZ 1Hz 斷續警報供電），軟硬體雙重防護才拿滿分！',
        },
      },
    ],
  },
];
