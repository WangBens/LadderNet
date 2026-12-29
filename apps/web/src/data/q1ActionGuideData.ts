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

export interface FactoryWhyCard {
  headline: string;
  reason: string;
}

export interface TutorialPresetAction {
  action: PhysicalActionType;
  target: string;
  value?: string | boolean | number;
  /** 若設定此值，執行動作後以 20ms 固定步長快轉指定毫秒 */
  advanceMs?: number;
}

export interface TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: RubricCaseId;
  rubricStepLabel: string;
  /** 對應 Q1_RUBRIC_BY_ID[rubricCaseId].rows 中目前步驟要聚焦顯示的列索引（1～3 列） */
  rubricRowIndices: number[];
  /** 若本步驟包含多段時間子列，回傳目前即時進行中的列索引以醒目高亮 */
  getActiveRubricRowIndex?: (
    snap: Q1PlantSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  /** 本步驟特別對應之官方「二、其他部分（重大／主要缺點）」紅線提醒 */
  otherDefectWarning?: string;
  /** 需要使用者操作之盤面目標元件 */
  targetControl: GuideControlTarget | null;
  /** 顯示在發光框選元件上的精簡指向標籤 */
  highlightHint?: string;
  /** 頂部醒目操作提示 */
  actionPrompt: string;
  /** 動作觸發後要觀察的重點 */
  observePrompt: string;
  /** 進入本步驟時是否自動暫停定格等待使用者操作 */
  autoPauseBeforeAction: boolean;
  /** 點擊「自動演示」時執行之實體動作序列 */
  autoDemoActions: TutorialPresetAction[];
  /** 若本步驟包含 5s / 10s 行程等待，顯示「快轉至本段完成」之最大快轉毫秒數 */
  fastForwardMs?: number;
  /** 判斷使用者是否已觸發目標動作（立即自動解除暫停並恢復 LIVE 模擬） */
  isActionTriggered?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => boolean;
  /** 判斷本步驟的目標機台狀態是否已達成 */
  isCompleted: (snap: Q1PlantSnapshot, mem: PlcMemory | null) => boolean;
  /** 工廠實務「為什麼這樣設計？」直接呈現精煉原因 */
  factoryWhy: FactoryWhyCard;
}

export interface TutorialUnitSpec {
  id: string;
  unitNumber: number;
  /** 單行緊湊單元短名 */
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: RubricCaseId[];
  /** 切換至此單元時之初始場景重置與預熱動作 */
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
    clause: 'PL1、PL2、PL3 運轉指示燈必須外部串接對應 MC1–MC3 常開輔助接點，不得僅由 PLC 輸出直接控制。',
  },
  {
    code: '§4-2',
    severity: '主要缺點（0 容錯）',
    clause: '積熱電驛 TH1–TH3 接至 PLC 輸入端必須採常閉 b 接點（NC），確保斷線立即等同過載跳脫。',
  },
  {
    code: '§4-3',
    severity: '主要缺點（0 容錯）',
    clause: '緊急停止 PB6(EMO) 接點線路若被切斷，必須立即等同緊急停止動作（2b 雙常閉 Fail-Safe）。',
  },
  {
    code: '§4-4',
    severity: '重大缺點（直接不合格）',
    clause: 'PB6(EMO) 須透過安全電驛（XPS-AF）達成雙通道備援與啟動檢查，嚴禁直連 PLC；線路短路直接不合格。',
  },
];

/**
 * 01300-10802101 第一站第一題「自動啟閉控制」完整 11 大項官方評分表主資料
 * （主要功能 150 + §4 合規 7 = 157 項 0 容錯；次要功能總計 65 項，容許錯誤 ≤ 13 項／20%）
 */
export const Q1_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<OfficialRubricItem> = [
  {
    caseId: '壹',
    title: '受電與性能測試（NFB / VM·VS / COS 警報測試）',
    primaryChecksCount: 9,
    secondaryWeight: 3,
    otherDefectClause: '受電前確認主迴路與控制電源無短路、AC 220V 與 DC 24V 無混接（短路屬重大缺點）。',
    rows: [
      {
        order: '1',
        operation: '送電待機，VS 量測 VRS/VST/VTR = 220V',
        steadyOn: 'PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1~M3 全停',
      },
      {
        order: '2',
        operation: 'COS 切至位置 2（警報測試）',
        steadyOn: 'PL4、BZ',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1~M3 全停',
      },
      {
        order: '3',
        operation: 'COS 切回位置 1（恢復正常）',
        steadyOn: 'PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1~M3 全停',
      },
    ],
  },
  {
    caseId: '貳',
    title: '正常操作（順序啟動 5s→10s 與 PB1 依序清料）',
    primaryChecksCount: 24,
    secondaryWeight: 12,
    otherDefectClause: '§4-1：PL1–PL3 運轉指示燈必須外部串接 MC1–MC3 輔助接點，不得由 PLC 單獨直驅。',
    rows: [
      {
        order: '1(1)',
        operation: '按 PB2 啟動（0~5 秒）',
        steadyOn: 'PL1',
        flashing: 'PL4（1Hz）',
        timing: '5s (T250)',
        primaryMotors: 'M1 正轉',
      },
      {
        order: '1(2)',
        operation: '滿 5 秒後（5~15 秒）',
        steadyOn: 'PL1、PL2',
        flashing: 'PL4（1Hz）',
        timing: '10s (T251)',
        primaryMotors: 'M1、M2 正轉',
      },
      {
        order: '1(3)',
        operation: '滿 15 秒後（全速運轉）',
        steadyOn: 'PL1~PL4',
        flashing: '無（PL4 恆亮）',
        timing: '連續',
        primaryMotors: 'M1、M2、M3 全轉',
      },
      {
        order: '2(1)',
        operation: '按 PB1 清料第 1 段（0~5 秒）',
        steadyOn: 'PL2、PL3',
        flashing: 'PL1/PL4 交互閃',
        timing: '5s (T252)',
        primaryMotors: 'M1、M2、M3 正轉',
      },
      {
        order: '2(2)',
        operation: '清料第 2 段（5~15 秒）',
        steadyOn: 'PL3',
        flashing: 'PL2/PL4 交互閃',
        timing: '10s (T253)',
        primaryMotors: 'M1 停；M2、M3 轉',
      },
      {
        order: '2(3)',
        operation: '清料第 3 段（15~20 秒）',
        steadyOn: '—',
        flashing: 'PL3/PL4 交互閃',
        timing: '5s (T254)',
        primaryMotors: 'M1、M2 停；M3 轉',
      },
      {
        order: '2(4)',
        operation: '清料滿 20 秒（全機停轉）',
        steadyOn: 'PL4',
        flashing: '無',
        timing: '—',
        primaryMotors: 'M1~M3 全停',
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
        primaryMotors: 'M1~M3 全投入 → 依序停轉',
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
        operation: '全停待機下直接按 PB1',
        steadyOn: '同 貳-2(1)~(4)',
        flashing: 'PL1/PL4 → PL2/PL4 → PL3/PL4 交互閃',
        timing: '5s / 10s / 5s',
        primaryMotors: 'M1~M3 全投入 → 依序停轉',
      },
    ],
  },
  {
    caseId: '伍',
    title: '操作中途按緊急停止 PB6 與剩餘計時延續',
    primaryChecksCount: 12,
    secondaryWeight: 6,
    otherDefectClause: '§4-3 / §4-4：PB6(EMO) 須為 2b 雙常閉並經安全電驛切斷馬達，嚴禁直連 PLC。',
    rows: [
      {
        order: '1',
        operation: 'M1/M2 運轉約 4~5 秒（T251 計時中）',
        steadyOn: 'PL1、PL2',
        flashing: 'PL4（1Hz）',
        timing: '已計 ~4s',
        primaryMotors: 'M1、M2 正轉',
      },
      {
        order: '2',
        operation: '按下緊急停止 PB6(EMS)',
        steadyOn: 'PL4',
        flashing: 'BZ（1Hz 斷續）',
        timing: 'T251 保持',
        primaryMotors: 'M1~M3 立即全停',
      },
      {
        order: '3',
        operation: '旋開解除 PB6(EMS) 栓鎖',
        steadyOn: 'PL4',
        flashing: '無（BZ 停響）',
        timing: 'T251 保持',
        primaryMotors: '維持全停（不自動重啟）',
      },
      {
        order: '4(1)',
        operation: '按 PB2 恢復運轉（續跑剩餘秒數）',
        steadyOn: 'PL1、PL2',
        flashing: 'PL4（1Hz）',
        timing: '<10s 剩餘秒數',
        primaryMotors: '恢復 M1、M2 正轉',
      },
      {
        order: '4(2)',
        operation: '累計滿 10 秒後',
        steadyOn: 'PL1~PL4',
        flashing: '無（PL4 恆亮）',
        timing: '累計滿 10s',
        primaryMotors: 'M3 自動投入全速正轉',
      },
    ],
  },
  {
    caseId: '陸',
    title: '全運轉下 TH1 / TH2 / TH3 分別跳脫與復歸',
    primaryChecksCount: 24,
    secondaryWeight: 10,
    otherDefectClause: '§4-2：TH1–TH3 接至 PLC 必須為常閉 b 接點（NC），斷線立即等同跳脫。',
    rows: [
      {
        order: '1(1)~(3)',
        operation: '全運轉中 TH1 跳脫 → 10s → 5s → 停',
        steadyOn: 'PL3,PL5,BZ → PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL2/PL4 → PL3/PL4',
        timing: '10s / 5s',
        primaryMotors: 'M1 停 → M2,M3(10s) → M3(5s) → 全停',
      },
      {
        order: '4(1)~(2)',
        operation: '全投入中 TH2 跳脫 → 5s → 停',
        steadyOn: 'PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL3/PL4 交互閃',
        timing: '5s',
        primaryMotors: 'M1,M2 停 → M3(5s) → 全停',
      },
      {
        order: '7~10',
        operation: '全運轉中 TH3 跳脫（按 PB1/PB2 無效）',
        steadyOn: 'PL4、PL5、BZ',
        flashing: '無',
        timing: '立即',
        primaryMotors: 'M1、M2、M3 立即全停',
      },
    ],
  },
  {
    caseId: '柒',
    title: 'M1/M2 運轉時 TH1 / TH2 跳脫與 COS 復歸提醒',
    primaryChecksCount: 15,
    secondaryWeight: 10,
    otherDefectClause: '§4-2：COS=2 消音下復歸 TH 時 BZ 須再鳴響，提醒切回 COS=1。',
    rows: [
      {
        order: '2(1)~(4)',
        operation: 'M1/M2 運轉約 4s 時 TH1 跳脫',
        steadyOn: 'PL5,BZ → PL3,PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL2/PL4(10s) → PL3/PL4(5s)',
        timing: 'M3 提前投入；M2 跑滿 10s',
        primaryMotors: 'M1 停 → M2/M3 續清料 → 全停',
      },
      {
        order: '3~5',
        operation: 'COS=2 消音 → TH1 復歸（BZ 再響）→ COS=1',
        steadyOn: 'PL4,PL5 → PL4,BZ → PL4',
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
        operation: 'M2/M3 運轉時 TH2 跳脫 → 5s → 停',
        steadyOn: 'PL5,BZ → PL4,PL5,BZ',
        flashing: 'PL3/PL4 交互閃',
        timing: '5s',
        primaryMotors: 'M2 停 → M3(5s) → 全停',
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
        operation: '僅 M1 運轉時 TH1 跳脫 → COS=2 → 復歸 → COS=1',
        steadyOn: 'PL4,PL5,BZ → PL4,PL5 → PL4,BZ → PL4',
        flashing: '無',
        timing: '立即',
        primaryMotors: 'M1 立即停止',
      },
    ],
  },
  {
    caseId: '拾',
    title: 'TH 復歸後仍須等全機停轉才解鎖（雙重解鎖）',
    primaryChecksCount: 9,
    secondaryWeight: 3,
    otherDefectClause: '清料未結束前即使 TH 復歸（PL5 滅），BZ 須續響且 PB1/PB2 維持鎖定至全停。',
    rows: [
      {
        order: '2(1)~(3)',
        operation: 'TH1 跳脫後立即按 RESET（期間按 PB1/PB2 無效）',
        steadyOn: 'PL3,BZ → BZ → 全停後 PL4',
        flashing: 'PL2/PL4(10s) → PL3/PL4(5s)',
        timing: '10s / 5s',
        primaryMotors: 'M2,M3(10s) → M3(5s) → 全停始解鎖',
      },
    ],
  },
  {
    caseId: '拾壹',
    title: '安全電驛測試（CB1 備援切斷與 CB2 啟動檢查）',
    primaryChecksCount: 21,
    secondaryWeight: 5,
    otherDefectClause: '§4-4：安全電驛偵測單通道故障須 FAULT LATCHED，排除後重按／放 PB6 才可復歸。',
    rows: [
      {
        order: '1~6',
        operation: 'CB1=ON（CH1 黏著）→ 按 PB6 鎖定 → CB1=OFF → 旋開 PB6 復歸',
        steadyOn: 'PL4',
        flashing: '故障鎖定期間 BZ 1Hz 斷續',
        timing: '即時',
        primaryMotors: '備援立即停轉 → 鎖定防重啟 → 排除並驗證後恢復',
      },
      {
        order: '7~11',
        operation: '按 PB6 後切 CB2=OFF（CH2 斷路）→ 鎖定 → CB2=ON → 重按/放 PB6 復歸',
        steadyOn: 'PL4',
        flashing: '故障鎖定期間 BZ 1Hz 斷續',
        timing: '即時',
        primaryMotors: '啟動檢查攔截 → 排除並重按/放 PB6 後恢復',
      },
    ],
  },
];

export const Q1_RUBRIC_BY_ID: Record<RubricCaseId, OfficialRubricItem> = Object.fromEntries(
  Q1_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]),
) as Record<RubricCaseId, OfficialRubricItem>;

/**
 * 5 大互動教學單元（涵蓋 壹～拾壹 全項；右側單步聚焦＋直白工廠實務解析）
 */
export const Q1_TUTORIAL_UNITS: ReadonlyArray<TutorialUnitSpec> = [
  // =========================================================================
  // 單元一：送電與性能測試（項次 壹）
  // =========================================================================
  {
    id: 'unit-1-power-cos',
    unitNumber: 1,
    shortTitle: '1 送電測試',
    title: '送電與性能測試',
    subtitle: '三相電壓量測與 COS 警報測試',
    rubricIds: ['壹'],
    steps: [
      {
        id: 'u1-s1-vs',
        title: '切換 VS 量測三相線電壓',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 1｜受電待機與電壓量測',
        rubricRowIndices: [0],
        otherDefectWarning: '受電前須確認主迴路與控制電源無短路（短路屬重大缺點直接不合格）。',
        targetControl: 'VS',
        highlightHint: '👇 點擊 VS 量測 220V',
        actionPrompt: '請點擊「VS 電壓切換旋鈕」切至 VRS，確認電壓表 VM 顯示 220V。',
        observePrompt: 'VM 顯示 220V AC、電源燈 PL4 恆亮，所有馬達與警報維持熄滅。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'VS', value: 'VRS' }],
        isActionTriggered: (_a, target) => target === 'VS',
        isCompleted: (snap) => snap.controls.vsPosition !== 'OFF' && snap.loads.PL4,
        factoryWhy: {
          headline: '開機前為何要先量三相電壓？',
          reason:
            '三相 220V 馬達只要少一相（欠相）直接啟動，會因堵轉湧入數倍過電流而迅速燒毀。開工前先切 VS 巡檢 VRS / VST / VTR 皆為 220V，是工廠最基本的防呆程序。',
        },
      },
      {
        id: 'u1-s2-cos2',
        title: '切至 COS=2 測試蜂鳴器',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 2｜COS 警報測試（BZ 恆響）',
        rubricRowIndices: [1],
        targetControl: 'COS',
        highlightHint: '👇 點擊 COS 切至位置 2',
        actionPrompt: '請點擊左下角「COS 旋鈕」（或點數字 2）切至位置 2，測試蜂鳴器警報。',
        observePrompt: '觀察 BZ 立刻發出恆響聲波、PL4 維持恆亮，馬達不動作。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'COS' && val === '2',
        isCompleted: (snap) => snap.controls.cosPosition === '2' && snap.loads.BZ && snap.loads.PL4,
        factoryWhy: {
          headline: '為何待機就能用 COS=2 測試蜂鳴器？',
          reason:
            '警報蜂鳴器平常處於靜音狀態，若線圈燒斷或斷線平時難以察覺。開工前切至 COS=2（警報測試）即可 1 秒確認聲響警報完好，避免真正過載時無人察覺。',
        },
      },
      {
        id: 'u1-s3-cos1',
        title: '切回 COS=1 恢復正常待機',
        rubricCaseId: '壹',
        rubricStepLabel: '項次 壹 · 步驟 3｜切回正常運轉位置',
        rubricRowIndices: [2],
        targetControl: 'COS',
        highlightHint: '👇 點擊 COS 切回位置 1',
        actionPrompt: '測試完成，請將「COS 旋鈕」切回位置 1（正常位置）。',
        observePrompt: 'BZ 立即停響，盤面僅保留 PL4 恆亮待機。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS', value: '1', advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'COS' && val === '1',
        isCompleted: (snap) => snap.controls.cosPosition === '1' && !snap.loads.BZ && snap.loads.PL4,
        factoryWhy: {
          headline: '忘記切回 COS=1 會怎麼樣？',
          reason:
            '考題特別設計「未歸位提醒」：過載時切 COS=2 消音，等排除過載復歸 TH 後 BZ 會再次響起，強迫操作員切回 COS=1，避免警報永久留在靜音狀態。',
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
    shortTitle: '2 啟停清料',
    title: '正常順序啟動與依序清料',
    subtitle: 'M1(5s)→M2(10s)→M3 與 PB1 交互閃爍清料',
    rubricIds: ['貳', '參', '肆'],
    steps: [
      {
        id: 'u2-s1-pb2',
        title: '按 PB2 順序啟動（5s → 10s → 全速）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 步驟 1(1)~(3)｜順序啟動全程',
        rubricRowIndices: [0, 1, 2],
        getActiveRubricRowIndex: (snap) => {
          if (snap.loads.MC3) return 2;
          if (snap.loads.MC2) return 1;
          return 0;
        },
        otherDefectWarning: '§4-1 紅線：PL1–PL3 必須外部串接 MC1–MC3 常開輔助接點，不得由 PLC 單獨直驅。',
        targetControl: 'PB2',
        highlightHint: '👇 點擊黃色按鈕 PB2 啟動',
        actionPrompt: '請點擊黃色「PB2 啟動」按鈕，觀察 M1 → 5s → M2 → 10s → M3 依序投入（可點 4x 或快轉）。',
        observePrompt: '觀察輸送帶工件依序前進：M1 先跑 5s (T250) → M2 加入跑 10s (T251) → 滿 15s 全速且 PL4 恆亮！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 200 },
        ],
        fastForwardMs: 15200,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB2',
        isCompleted: (snap) => snap.loads.MC1 && snap.loads.MC2 && snap.loads.MC3 && snap.loads.PL4,
        factoryWhy: {
          headline: '為何分時啟動而不三台同時啟動？',
          reason:
            '感應馬達瞬間起動電流高達額定值 5～7 倍，三台同開易造成主斷路器 NFB 跳電與壓降。配合前段 5s / 10s 輸送行程依序啟動，既錯開湧入電流又避免下游空轉浪費電。',
        },
      },
      {
        id: 'u2-s2-pb1-stop',
        title: '按 PB1 停止進料並依序清料（交互閃爍）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳 · 步驟 2(1)~(4)｜PB1 依序清料',
        rubricRowIndices: [3, 4, 5, 6],
        getActiveRubricRowIndex: (snap) => {
          if (!snap.loads.MC1 && !snap.loads.MC2 && !snap.loads.MC3) return 6;
          if (!snap.loads.MC1 && !snap.loads.MC2 && snap.loads.MC3) return 5;
          if (!snap.loads.MC1 && snap.loads.MC2) return 4;
          return 3;
        },
        targetControl: 'PB1',
        highlightHint: '👇 點擊黃色按鈕 PB1 依序清料',
        actionPrompt: '全速運轉中！請點擊黃色「PB1 停止」，觀察立即停止投料並開始 5s → 10s → 5s 依序清料。',
        observePrompt: '觀察 PL1/PL4 → PL2/PL4 → PL3/PL4 依序 1Hz 反相交互閃爍，帶上工件全數清光後全機停轉！',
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
        factoryWhy: {
          headline: '按「停止」為何還要等 20 秒依序清空皮帶？',
          reason:
            '若直接斷電把重物留在輸送帶上，物料易凝固變質，下次滿載起動更會超載跳脫。因此正常停機（及評分表項次 參、肆 的殘留清除）都會先停投料再由上游往下游清空整條產線。',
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
    shortTitle: '3 急停延續',
    title: '緊急停止與剩餘計時延續',
    subtitle: 'PB6 硬體切斷、T251 保持與按 PB2 續跑',
    rubricIds: ['伍'],
    setupActions: [
      { action: 'PRESS', target: 'PB2', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB2', advanceMs: 8800 },
    ],
    steps: [
      {
        id: 'u3-s1-press-emo',
        title: '計時中途壓下 PB6 緊急停止',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 2｜操作中途按 PB6 急停',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (snap) => (snap.controls.emoLatched ? 1 : 0),
        otherDefectWarning: '§4-3 / §4-4 紅線：PB6(EMO) 須經安全電驛模組切斷馬達，嚴禁直連 PLC 輸入端。',
        targetControl: 'PB6',
        highlightHint: '👇 點擊紅色蘑菇頭 PB6 急停',
        actionPrompt: '目前 M1/M2 正轉、T251 已累計 4.0s（還剩 6s 開 M3）。請點擊紅色「PB6 緊急停止」！',
        observePrompt: '觀察安全電驛立刻切斷馬達（SAFE CUTOFF）、BZ 改為「1Hz 斷續響」，且底部 T251 牢牢保持 4.0/10s 不歸零！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'PRESS', target: 'PB6', advanceMs: 200 }],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB6',
        isCompleted: (snap) => snap.controls.emoLatched && !snap.loads.MC1 && !snap.loads.MC2,
        factoryWhy: {
          headline: '為何急停 BZ 改為 1Hz 斷續響且要用積算計時器？',
          reason:
            '工廠噪音大，用「長鳴＝過載、1Hz 斷續＝急停」可讓人員聽音辨別故障型態；並透過積算計時器 T250–T255 鎖住已走完的輸送秒數，復歸後接續剩餘時間不致重算堵料。',
        },
      },
      {
        id: 'u3-s2-release-emo',
        title: '旋開 PB6 解除栓鎖（確認不自動暴衝）',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 3｜解除 PB6 栓鎖',
        rubricRowIndices: [2],
        targetControl: 'PB6',
        highlightHint: '👇 再次點擊 PB6 旋開彈起',
        actionPrompt: '請再次點擊紅色「PB6 蘑菇頭」順時針旋開解除栓鎖。',
        observePrompt: 'SAFE READY 綠燈恢復、BZ 停響，但 M1/M2 保持靜止不暴衝，T251 依然保留 4.0/10s！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RELEASE', target: 'PB6', advanceMs: 200 }],
        isActionTriggered: (action, target) => action === 'RELEASE' && target === 'PB6',
        isCompleted: (snap) =>
          !snap.controls.emoLatched && snap.safetyRelay.safeReady && !snap.loads.MC1 && !snap.loads.BZ,
        factoryWhy: {
          headline: '旋開急停後為何嚴禁馬達自動重啟？',
          reason:
            '「防止意外重啟（Unexpected Start-up）」是 ISO 13849 最高安全鐵律！旋開急停僅代表解除鎖定，必須回到操作盤明確再按啟動鍵 PB2，以免捲傷尚在機台旁的維修人員。',
        },
      },
      {
        id: 'u3-s3-resume-pb2',
        title: '按 PB2 延續剩餘計時（<10s 投入 M3）',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍 · 步驟 4(1)~(2)｜按 PB2 續跑剩餘秒數',
        rubricRowIndices: [3, 4],
        getActiveRubricRowIndex: (snap) => (snap.loads.MC3 ? 4 : 3),
        targetControl: 'PB2',
        highlightHint: '👇 點擊 PB2 延續剩餘計時',
        actionPrompt: '請點擊黃色「PB2 啟動」，觀察 M1/M2 立刻續跑，只需剩餘約 6 秒 M3 即自動加入！',
        observePrompt: '觀察 T251 從 4.0s 繼續累進至 10.0s，M3 準時投入且 PL1–PL4 全部恢復恆亮！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 200 },
        ],
        fastForwardMs: 6600,
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB2',
        isCompleted: (snap) => snap.loads.MC1 && snap.loads.MC2 && snap.loads.MC3 && snap.loads.PL4,
        factoryWhy: {
          headline: '若誤用普通計時器 T0 會發生什麼事？',
          reason:
            '三菱普通計時器 T0–T199 斷電瞬間即歸零，按 PB2 會重頭再等整整 10 秒才開 M3，直接違反項次 伍 的 <10s 剩餘計時檢核；必須使用 100ms 積算計時器 T250–T255 才能精準延續。',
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
    shortTitle: '4 過載解鎖',
    title: '分級過載保護與雙重解鎖',
    subtitle: 'TH1 下游續清料、雙重解鎖與 TH3 全停',
    rubricIds: ['陸', '柒', '捌', '玖', '拾'],
    setupActions: [
      { action: 'PRESS', target: 'PB2', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB2', advanceMs: 15400 },
    ],
    steps: [
      {
        id: 'u4-s1-th1-trip',
        title: '觸發上游 TH1 跳脫（M1 停、下游續清料）',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸 · 步驟 1(1)｜全運轉 TH1 跳脫分級清料',
        rubricRowIndices: [0],
        otherDefectWarning: '§4-2 紅線：TH1–TH3 接至 PLC 必須為常閉 b 接點（NC），控制線斷線即等同跳脫。',
        targetControl: 'TH1_TEST',
        highlightHint: '👇 點擊 TH1 紅色 TEST 跳脫',
        actionPrompt: '三台全速運轉中！請點擊右側 DIN 鋁軌上「TH1 紅色 TEST」模擬 M1 過載跳脫。',
        observePrompt: '觀察 M1 立即停轉，下游 M2/M3 繼續運轉清料（PL2/PL4 1Hz 交互閃爍），同時 PL5 與 BZ 恆亮恆響！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH1', advanceMs: 200 }],
        isActionTriggered: (action, target) => action === 'TRIP' && target === 'TH1',
        isCompleted: (snap) =>
          snap.controls.th1Tripped &&
          !snap.loads.MC1 &&
          snap.loads.MC2 &&
          snap.loads.MC3 &&
          snap.loads.PL5 &&
          snap.loads.BZ,
        factoryWhy: {
          headline: '上游 M1 過載時為何讓下游 M2、M3 繼續清料？',
          reason:
            '產線過載遵循「故障點與上游急停、正常下游完成清料」原則：M1 停轉已不再送新料，讓未故障的 M2/M3 把殘留工件送出可大幅降低整批物料報廢與卡料風險。',
        },
      },
      {
        id: 'u4-s2-double-unlock',
        title: '清料中按 TH1 RESET 驗證「雙重解鎖」',
        rubricCaseId: '拾',
        rubricStepLabel: '項次 拾 · 步驟 2(1)~(3)｜TH 復歸仍須等全停解鎖',
        rubricRowIndices: [0],
        otherDefectWarning: '項次 拾考點：清料結束前即使 TH 復歸（PL5 滅），BZ 仍須續響且 PB1/PB2 維持鎖定。',
        targetControl: 'TH1_RESET',
        highlightHint: '👇 點擊 TH1 藍色 RESET 驗證雙重解鎖',
        actionPrompt: '趁 M2/M3 還在清料，請點擊「TH1 藍色 RESET」提前復歸，觀察何時 BZ 才真正停響！',
        observePrompt: 'PL5 雖立刻熄滅，但因 M2/M3 尚未清完，BZ 持續鳴響鎖定；直到 M2(10s)→M3(5s) 全停才解鎖停響（可點快轉）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RESET', target: 'TH1', advanceMs: 200 }],
        fastForwardMs: 15200,
        isActionTriggered: (action, target) => action === 'RESET' && target === 'TH1',
        isCompleted: (snap) =>
          !snap.controls.th1Tripped &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.MC3 &&
          !snap.loads.BZ &&
          snap.loads.PL4,
        factoryWhy: {
          headline: 'TH 已復歸為何還不能立刻按 PB2 重啟？',
          reason:
            '過載清料屬於異常排除收尾期，若半途貿然重啟進料，會造成新舊批次混料與過載點反覆燒毀。必須同時達成「TH 全復歸 ＋ 產線全清空靜止」雙重條件才允許開新批。',
        },
      },
      {
        id: 'u4-s3-th3-trip',
        title: '對比測試：觸發最下游 TH3 跳脫（全線急停）',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸 · 步驟 7~10｜TH3 跳脫全線立即停轉',
        rubricRowIndices: [2],
        targetControl: 'TH3_TEST',
        highlightHint: '👇 點擊 TH3 紅色 TEST 驗證全停',
        actionPrompt: '系統已恢復全速運轉！請點擊最右側「TH3 紅色 TEST」模擬尾端 M3 過載。',
        observePrompt: '觀察最下游 TH3 跳脫瞬間，M1、M2、M3 不做任何延遲全部立即停轉，PL4/PL5/BZ 恆亮恆響！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH3', advanceMs: 200 }],
        isActionTriggered: (action, target) => action === 'TRIP' && target === 'TH3',
        isCompleted: (snap) =>
          snap.controls.th3Tripped &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.MC3 &&
          snap.loads.PL5 &&
          snap.loads.BZ,
        factoryWhy: {
          headline: '為何 TH3（最尾端）跳脫必須全線立刻急停？',
          reason:
            '這是最經典的「逆向連鎖（Upstream Interlock）」觀念：出口端 M3 一旦卡死停轉，上游 M1/M2 若再多跑一秒就會把貨物全數推擠在尾端撞毀機台，因此必須全線立即急停！',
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
    shortTitle: '5 安全電驛',
    title: '安全電驛備援與啟動檢查',
    subtitle: 'CB1 單通道故障鎖定與同步復歸驗證',
    rubricIds: ['拾壹'],
    steps: [
      {
        id: 'u5-s1-cb1-on',
        title: '切上 CB1 模擬通道 1 接點黏著',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 1｜投入 CB1（並接 CH1）',
        rubricRowIndices: [0],
        otherDefectWarning: '§4-4 重大缺點：若把 PB6 直連 PLC 跳過 XPS-AF，將無法偵測單通道故障而直接不合格！',
        targetControl: 'CB1',
        highlightHint: '👇 點擊 CB1 切至 ON 模擬故障',
        actionPrompt: '請點擊盤內 DIN 鋁軌上的「CB1 斷路器」切至 ON，模擬急停其中一組常閉接點燒熔黏死。',
        observePrompt: 'CB1 切 ON 後機台看似正常；下一步按下 PB6 即可看到雙通道備援如何立即切斷並抓出故障！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'CB1', value: true, advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'CB1' && val === true,
        isCompleted: (snap) => snap.controls.cb1On,
        factoryWhy: {
          headline: '安全電驛為何需要 CH1＋CH2 兩組獨立接點？',
          reason:
            '若急停按鈕只有單一接點且老化黏著，緊急狀況按下急停將徹底失效釀成工安事故。ISO 13849 Cat.4 雙通道備援確保「就算一組接點黏死，另一組仍能立刻切斷馬達」。',
        },
      },
      {
        id: 'u5-s2-emo-fault-latch',
        title: '按 PB6 觸發備援切斷與 FAULT LATCHED',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 2~3｜備援停機與故障鎖定',
        rubricRowIndices: [0],
        targetControl: 'PB6',
        highlightHint: '👇 點擊 PB6 觸發備援與故障鎖定',
        actionPrompt: '請點擊紅色「PB6 緊急停止」，觀察 CH1 黏住但 CH2 斷開時安全電驛的反應！',
        observePrompt: '盤內 SR 模組立即顯示 CH1 綠 / CH2 紅 / FLT 紅燈（FAULT LATCHED），BZ 以 1Hz 斷續響且鎖定禁止再啟動！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'PRESS', target: 'PB6', advanceMs: 200 }],
        isActionTriggered: (action, target) => action === 'PRESS' && target === 'PB6',
        isCompleted: (snap) =>
          snap.controls.emoLatched && !snap.safetyRelay.safeReady && snap.safetyRelay.faultLatched,
        factoryWhy: {
          headline: '偵測到單通道故障為何必須「鎖定禁止再啟動」？',
          reason:
            '若系統不鎖定，操作員不會察覺 CH1 已經損壞而帶著殘缺迴路繼續生產；等到 CH2 某天也故障時急停就全面失效。強制鎖定可確保異常立刻被維修排除。',
        },
      },
      {
        id: 'u5-s3-cb1-off',
        title: '將 CB1 切回 OFF 排除故障並完成同步斷開',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 4｜排除 CB1 故障並驗證雙通道斷開',
        rubricRowIndices: [0],
        targetControl: 'CB1',
        highlightHint: '👇 點擊 CB1 切回 OFF 排除故障',
        actionPrompt: '請點擊「CB1 斷路器」切回 OFF 排除通道 1 黏著故障（在 PB6 壓下狀態下達成雙通道同步斷開）。',
        observePrompt: 'CH1 與 CH2 同步斷開後，SR 模組清除 FLT 紅燈故障鎖定，準備接受旋開 PB6 復歸！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'CB1', value: false, advanceMs: 200 }],
        isActionTriggered: (_a, target, val) => target === 'CB1' && val === false,
        isCompleted: (snap) => !snap.controls.cb1On && !snap.safetyRelay.faultLatched,
        factoryWhy: {
          headline: '為何故障排除後還要驗證「雙通道同步斷開→閉合」？',
          reason:
            '這就是「啟動檢查（Off Check）」：安全電驛在重新閉合主安全接點前，必須親眼確認兩條通道都能正常斷開、也能正常閉合，徹底杜絕假性復歸。',
        },
      },
      {
        id: 'u5-s4-release-emo-ok',
        title: '旋開 PB6 恢復 SAFE READY 綠燈',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹 · 步驟 5~6｜旋開 PB6 完成復歸',
        rubricRowIndices: [0],
        targetControl: 'PB6',
        highlightHint: '👇 點擊 PB6 旋開恢復 SAFE READY',
        actionPrompt: '雙通道故障已排除！請點擊紅色「PB6」旋開彈起，完成安全電驛復歸。',
        observePrompt: 'SAFE READY 綠燈恢復、BZ 停響、PL4 恆亮，恭喜完成全部 5 大單元動作導覽！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RELEASE', target: 'PB6', advanceMs: 200 }],
        isActionTriggered: (action, target) => action === 'RELEASE' && target === 'PB6',
        isCompleted: (snap) =>
          !snap.controls.emoLatched && snap.safetyRelay.safeReady && !snap.safetyRelay.faultLatched,
        factoryWhy: {
          headline: '考場外部配線的滿分安全接法是什麼？',
          reason:
            '由外掛 DC 24V POWER 供電給 XPS-AF (A1/A2)，SR 13-14 作為急停訊號進 PLC 輸入點，SR 23-24 串接硬體切斷 MC1–MC3 馬達迴路（並保留 PL4 與 BZ 供電），軟硬雙防護即拿滿分！',
        },
      },
    ],
  },
];
