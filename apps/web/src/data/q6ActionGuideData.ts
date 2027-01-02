import type { PhysicalActionType, Q6PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type {
  FactoryWhyCard,
  OfficialRubricRow,
  TutorialPresetAction,
} from './q1ActionGuideData.js';

export type Q6GuideControlTarget =
  | 'NFB'
  | 'COS'
  | 'PB1'
  | 'PB2'
  | 'PB3'
  | 'PB4'
  | 'PB5'
  | 'PB6'
  | 'WATER_LEVEL'
  | 'SMC_OL_TEST'
  | 'SMC_OL_RESET'
  | 'INV_OL_TEST'
  | 'INV_OL_RESET';

export interface Q6OfficialRubricItem {
  caseId: string;
  title: string;
  primaryChecksCount: number;
  secondaryWeight: number;
  otherDefectClause?: string;
  rows: OfficialRubricRow[];
}

export interface Q6TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: string;
  rubricStepLabel: string;
  rubricRowIndices: number[];
  getActiveRubricRowIndex?: (
    snap: Q6PlantSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  otherDefectWarning?: string;
  targetControl: Q6GuideControlTarget | null;
  highlightHint?: string;
  actionPrompt: string;
  observePrompt: string;
  autoPauseBeforeAction: boolean;
  autoDemoActions: TutorialPresetAction[];
  fastForwardMs?: number;
  isActionTriggered?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => boolean;
  isCompleted: (snap: Q6PlantSnapshot, mem: PlcMemory | null) => boolean;
  factoryWhy: FactoryWhyCard;
}

export interface Q6TutorialUnitSpec {
  id: string;
  unitNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: string[];
  setupActions?: TutorialPresetAction[];
  steps: Q6TutorialStepSpec[];
}

export const Q6_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§六.1 以 PL3 指示燈代替進水電磁閥 SV',
    severity: '主要缺點（0 容錯）',
    clause:
      '實測盤面未配實體電磁閥 SV，一律以指示燈 PL3 代測 SV 啟閉狀態；PL3 異常即視同主要功能 SV 錯誤（0 容錯）。',
  },
  {
    code: '§六.2 SMC / INV 過載接點 1b NC 斷線保護',
    severity: '重大缺點（直接不合格）',
    clause:
      '緩啟動器 SMC 與變頻器 INV 之過載電驛接點接入 PLC 須採常閉 1b (Tc–Tb) Fail-Safe 接法，斷線或跳脫均須立刻全停、BZ 恆響並閃爍 PL4–PL6。',
  },
  {
    code: '§六.3 緊急停止 PB6 (EMS) 1b NC 斷線保護',
    severity: '重大缺點（直接不合格）',
    clause:
      '保持型緊急停止開關 PB6 接入 PLC 須採常閉 1b 接法，壓下或斷線即等同急停動作（全停、切斷 SV、PL4–PL6 同步 1Hz 閃爍、BZ 不響）。',
  },
  {
    code: '§七 3 線近接開關 PNP / NPN 極性匹配',
    severity: '重大缺點（直接不合格）',
    clause:
      'PNP 型近接開關須配 PLC 源型（S/S 接 0V、外部開關共用 +24V）；NPN 型須配 PLC 漏型（S/S 接 +24V、外部開關共用 0V），且變頻器 COM/FWD/SPS 須獨立無壓隔離（嚴禁接 AC 220V）。',
  },
];

/**
 * 108 第六題官方評審表 壹～柒（次要功能權重合計：0+25+9+13+9+2+11 = 69，容許 ≤ 14）
 */
export const Q6_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<Q6OfficialRubricItem> = [
  {
    caseId: '壹',
    title: '項次 壹：受電部分、指定 I/O 與 §七 PNP/NPN 極性',
    primaryChecksCount: 4,
    secondaryWeight: 0,
    otherDefectClause: '§七 近接極性與變頻器無壓乾接點隔離',
    rows: [
      {
        order: '壹-1',
        operation: 'NFB ON、核對 PLC S/S 極性（PNP→0V / NPN→+24V）與 PXS1–6 供電',
        steadyOn: 'PLC 受電燈亮',
        flashing: '無',
        timing: '靜態檢核',
        primaryMotors: '6 顆近接極性匹配、COM4↔INV 隔離',
      },
    ],
  },
  {
    caseId: '貳',
    title: '項次 貳：自動操作（COS=2，12 步上下遲滯、升降交錯、PB5 消音與 EMS 復歸）',
    primaryChecksCount: 25,
    secondaryWeight: 25,
    otherDefectClause: '§六.1 PL3 代測 SV',
    rows: [
      {
        order: '貳-1~2',
        operation: 'COS=2，水位 0→S1 按 PB1',
        steadyOn: 'PL3(SV)、S1 亮 PL6(碼1)',
        flashing: '無',
        timing: '即時',
        primaryMotors: 'MC1 / MC2 ON、SV 開啟',
      },
      {
        order: '貳-3',
        operation: '水位升至 S2',
        steadyOn: '滿 3s 後 PL1 恆亮、PL5(碼2)',
        flashing: '前 3s PL1 1Hz 閃',
        timing: 'SMC 3.0s 緩啟動',
        primaryMotors: 'M1 緩啟動 → 全速正轉',
      },
      {
        order: '貳-4~6',
        operation: 'S3 加入 M2 40% → 降 S2 → 回 S3',
        steadyOn: 'PL1、PL3、水位碼 3/2',
        flashing: 'PL2 1Hz 閃爍',
        timing: '遲滯維持',
        primaryMotors: 'M1 全速 ＋ M2 40% (24Hz，降 S2 不停)',
      },
      {
        order: '貳-7',
        operation: '水位升至 S4',
        steadyOn: 'PL1、PL2、PL3、PL4(碼4)',
        flashing: '無',
        timing: '即時升速',
        primaryMotors: 'M1 全速 ＋ M2 100% (60Hz)',
      },
      {
        order: '貳-8~11',
        operation: 'S5 高水位警報 → PB5 消音 → 降 S4 再升 S5',
        steadyOn: 'PL1、PL2、PL3、碼 5(PL4/6)',
        flashing: 'BZ 1Hz 斷續響（PB5 停、再升復響）',
        timing: '1Hz 0.5s/0.5s',
        primaryMotors: 'M1 全速 ＋ M2 100% ＋ SV 開啟',
      },
      {
        order: '貳-12~14',
        operation: '升至 S6 → 降回 S5 → 降回 S4',
        steadyOn: 'S6 碼 6(PL4/5)、S4 復亮 PL3',
        flashing: 'S6/S5 續響 BZ；S4 停 BZ',
        timing: 'S6 關 SV、S4 重開',
        primaryMotors: 'S6 關 SV (PL3 熄)，低於 S5 才重開',
      },
      {
        order: '貳-15~20',
        operation: '降 S3 切回 40% → 壓 PB6 急停 → 解除按 PB5 → S3 按 PB1',
        steadyOn: '復歸按 PB1 後 PL3/碼3 亮',
        flashing: 'EMS 期間 PL4–6 1Hz 閃（BZ 不響）',
        timing: 'S3 重啟 M1 3s',
        primaryMotors: 'EMS 全停；S3 重啟同步 M1(3s)+M2(40%)+SV',
      },
      {
        order: '貳-21~23',
        operation: '水位續降 S2 → S1 → 0',
        steadyOn: 'PL3 恆亮；S1 剩 PL1/PL6',
        flashing: 'S2 維持 PL2 閃',
        timing: '不對稱遲滯',
        primaryMotors: '低於 S2 (S1) 停 M2；低於 S1 (0) 停 M1',
      },
    ],
  },
  {
    caseId: '參',
    title: '項次 參：手動操作 — 進水電磁閥 SV (PL3) 交替控制與 S5 封鎖',
    primaryChecksCount: 9,
    secondaryWeight: 9,
    rows: [
      {
        order: '參-1~4',
        operation: 'COS=1，水位 S5 按 PB1 再按 PB2',
        steadyOn: '水位碼 5 (PL4/PL6)',
        flashing: '無',
        timing: '水位保護',
        primaryMotors: 'MC1/MC2 ON；S5 以上封鎖 PB2 (SV OFF)',
      },
      {
        order: '參-5~9',
        operation: '水位調至 S1 交替按 PB2 開／關 SV，再升至 S5',
        steadyOn: 'PB2 交替 PL3 亮／滅',
        flashing: '無',
        timing: 'ALTP 交替',
        primaryMotors: 'S1 (<S5) 允許 PB2 啟閉 SV；升 S5 自動關 SV',
      },
    ],
  },
  {
    caseId: '肆',
    title: '項次 肆：手動操作 — M1 泵浦（3s 緩啟動、S2 門檻與 EMS）',
    primaryChecksCount: 13,
    secondaryWeight: 13,
    rows: [
      {
        order: '肆-1~4',
        operation: 'COS=1，水位 S3 按 PB1 再按 PB3',
        steadyOn: '滿 3s PL1 恆亮',
        flashing: '前 3s PL1 1Hz 閃',
        timing: 'SMC 3.0s',
        primaryMotors: 'M1 3s 緩啟動 → 全速，再按 PB3 停止',
      },
      {
        order: '肆-5~13',
        operation: '運轉中壓 PB6 急停復歸 → S3 重啟 M1 → 水位降至 S1',
        steadyOn: 'S1 僅亮碼 1 (PL6)',
        flashing: 'EMS 時 PL4–6 1Hz 閃',
        timing: '離界歸零',
        primaryMotors: '低於 S2 (S1) 立即停止 M1 並封鎖 PB3',
      },
    ],
  },
  {
    caseId: '伍',
    title: '項次 伍：手動操作 — M2 變頻泵（固定 40% 恆亮、S3 門檻與 EMS）',
    primaryChecksCount: 9,
    secondaryWeight: 9,
    rows: [
      {
        order: '伍-1~4',
        operation: 'COS=1，水位 S5 按 PB1 再按 PB4',
        steadyOn: 'PL2 恆亮不閃、碼 5',
        flashing: '無',
        timing: 'ALTP 交替',
        primaryMotors: 'M2 固定 40% (24Hz) 運轉，再按 PB4 停止',
      },
      {
        order: '伍-5~9',
        operation: 'EMS 復歸重啟 → 水位降至 S2',
        steadyOn: 'S2 亮碼 2 (PL5)',
        flashing: 'EMS 時 PL4–6 1Hz 閃',
        timing: '離界歸零',
        primaryMotors: '低於 S3 (S2) 立即停止 M2 並熄滅 PL2',
      },
    ],
  },
  {
    caseId: '陸',
    title: '項次 陸：停機操作（COS=0，M8034 禁止全部輸出）',
    primaryChecksCount: 2,
    secondaryWeight: 2,
    rows: [
      {
        order: '陸-1~2',
        operation: '水位 S3 運轉中將 COS 切至 0，並試按 PB1',
        steadyOn: '全部指示燈（含訊息碼）全熄',
        flashing: '無（BZ 靜音）',
        timing: 'M8034 遮罩',
        primaryMotors: 'MC1/MC2/M1/M2/SV 全 OFF，按 PB1 無作用',
      },
    ],
  },
  {
    caseId: '柒',
    title: '項次 柒：動作中 SMC 緩啟動器與 INV 變頻器雙過載保護與復歸',
    primaryChecksCount: 11,
    secondaryWeight: 11,
    otherDefectClause: '§六.2 過載 1b NC 斷線保護',
    rows: [
      {
        order: '柒-1~5',
        operation: '自動 S5 運轉中觸發 SMC 過載 → 復歸 SMC → 按 PB5',
        steadyOn: '跳脫時 BZ 恆響；復歸時 BZ 停',
        flashing: '未按 PB5 前 PL4–6 1Hz 閃',
        timing: '即時保護',
        primaryMotors: '全停切 SV；按 PB5 恢復初始待機',
      },
      {
        order: '柒-6~11',
        operation: '帶 S5 按 PB1 同步重啟 → 觸發 INV 過載 → 復歸 → 按 PB5',
        steadyOn: 'S5 重啟 PL2/PL3 亮；INV 跳脫 BZ 恆響',
        flashing: 'S5 重啟 PL1/BZ 閃；過載 PL4–6 閃',
        timing: 'M1 3s 重啟',
        primaryMotors: 'S5 同步啟動 M1+M2(100%)+SV；INV 過載動作一致',
      },
    ],
  },
];

export const Q6_RUBRIC_BY_ID: Readonly<Record<string, Q6OfficialRubricItem>> =
  Object.fromEntries(Q6_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]));

export const Q6_TUTORIAL_UNITS: ReadonlyArray<Q6TutorialUnitSpec> = [
  {
    id: 'q6-u1-auto-rise',
    unitNumber: 1,
    shortTitle: '自動 6 階上升與 3s 緩啟動',
    title: '單元 1：自動啟動、水位碼與 SMC 3 秒緩啟動',
    subtitle: '體驗 COS=2 自動投入、S2 緩啟動 3 秒旁路、S3/S4 變頻兩段速與 S6 關閥',
    rubricIds: ['壹', '貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '0', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 80 },
    ],
    steps: [
      {
        id: 'q6-u1-s1',
        title: '按下 PB1 開始自動運轉（投入 MC1/MC2 與 SV）',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-1',
        rubricRowIndices: [0],
        targetControl: 'PB1',
        highlightHint: '點按綠色 PB1',
        actionPrompt: 'COS 已切於「2 自動」，請按下綠色 PB1 開始運轉。',
        observePrompt: 'MC1 / MC2 吸合投入電源，進水電磁閥 SV (PL3) 開啟亮燈！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 100 },
        ],
        isCompleted: (s) => s.loads.MC1 && s.loads.MC2 && s.loads.PL3,
        factoryWhy: {
          headline: '為什麼按 PB1 就先投入 MC1/MC2，而不是等水位到了才吸合？',
          reason:
            '緩啟動器 SMC 與變頻器 INV 內部具直流電容預充電與控制電源初始化時間，實務上先由 MC1/MC2 投入主電源待命（S20 並進分支維持 Y11/Y12 ON），再由無壓控制端 R / FWD 精準啟停馬達，避免頻繁斷送主電傷及變頻器。',
        },
      },
      {
        id: 'q6-u1-s2',
        title: '將水位調至 S2，觀察 M1 3 秒緩啟動（PL1 閃 → 恆亮）',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-3',
        rubricRowIndices: [1],
        targetControl: 'WATER_LEVEL',
        highlightHint: '拖曳拉桿或點 S2',
        actionPrompt: '請將右側直式水位拉桿上拉或點擊刻度「S2」（水位升至 37%）。',
        observePrompt: 'M1 進入 3 秒緩啟動（PL1 1Hz 閃爍），滿 3 秒旁路 X7 ON 後 PL1 轉恆亮、PL5 亮碼 2！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '2', advanceMs: 100 },
        ],
        fastForwardMs: 3400,
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s) => s.waterLevelCode >= 2 && s.m1State === 'RUNNING' && s.loads.PL1,
        factoryWhy: {
          headline: '為什麼 3HP 抽水機 M1 要配緩啟動器（SMC）3 秒？',
          reason:
            '3HP 大型污水泵直接啟動會產生 5–7 倍湧浪電流並引起管路水錘效應；透過 SMC 3 秒斜坡升壓軟啟動（期間 PL1 閃爍），待轉速達額定後切換內部旁路接點（BYPASS X7）轉全速恆亮。',
        },
      },
      {
        id: 'q6-u1-s3',
        title: '水位升至 S3 → S4，觀察 M2 由 40% (24Hz) 切 100% (60Hz)',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-4~7',
        rubricRowIndices: [2, 3],
        getActiveRubricRowIndex: (s) => (s.waterLevelCode >= 4 ? 3 : 2),
        targetControl: 'WATER_LEVEL',
        highlightHint: '拖曳拉桿或點 S4',
        actionPrompt: '請拖曳右側水位拉桿或點擊刻度「S4」（可先經 S3 觀察 24Hz PL2 閃，再升至 S4 60Hz）。',
        observePrompt: '變頻器 INV 頻率升至 60.0 Hz（僅 FWD、SPS 熄），PL2 轉恆亮，PL4 亮碼 4！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '4', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s) => s.waterLevelCode >= 4 && s.m2SpeedMode === 'HIGH_100' && s.loads.PL2,
        factoryWhy: {
          headline: '為什麼變頻器 INV 採「FWD+SPS = 40%、僅 FWD = 100%」？',
          reason:
            '工業變頻器多段速端子 SPS 閉合時切至第一段預設低速（40% 24Hz），SPS 放開時回歸主頻率（100% 60Hz）；接線時 PLC COM4 須與變頻器無壓邏輯 COM 獨立隔離，嚴禁接 AC 220V。',
        },
      },
      {
        id: 'q6-u1-s4',
        title: '水位升至 S6（滿水位），自動關閉進水閥 SV (PL3 熄)',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-12',
        rubricRowIndices: [5],
        targetControl: 'WATER_LEVEL',
        highlightHint: '拖曳拉桿或點 S6',
        actionPrompt: '請將右側水位拉桿拉至頂端或點擊刻度「S6」模擬滿水位。',
        observePrompt: 'SV (PL3) 立即關閉防溢流，訊息碼亮 PL4+PL5 (碼 6)，BZ 持續 1Hz 斷續警報！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '6', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s) => s.waterLevelCode === 6 && !s.loads.PL3 && s.loads.PL4 && s.loads.PL5,
        factoryWhy: {
          headline: '滿水位關 SV 後，為什麼降到 S5 還不能馬上重開 SV？',
          reason:
            '避免液面在 S6 附近波動造成進水電磁閥高頻開關燒毀線圈，規範要求須降回低於 S5（即 S4）才重新開閥；依 §六.1 規定 PL3 代表 SV，屬 0 容錯主要功能。',
        },
      },
    ],
  },
  {
    id: 'q6-u2-hysteresis',
    unitNumber: 2,
    shortTitle: '上下不對稱遲滯控制',
    title: '單元 2：上下遲滯（S3⇄S2 維持 M2、S1 停 M2、0 停 M1）',
    subtitle: '驗證「升至某階啟動、須降到更低一階才停止」的防頻繁啟停遲滯設計',
    rubricIds: ['貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '4', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 80 },
      { action: 'PRESS', target: 'PB1', advanceMs: 180 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 3200 },
    ],
    steps: [
      {
        id: 'q6-u2-s1',
        title: '水位由 S4 降至 S2：M2 退回 40% 但不可提前停止',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-5 / 貳-21',
        rubricRowIndices: [2, 7],
        targetControl: 'WATER_LEVEL',
        highlightHint: '下拉拉桿或點 S2',
        actionPrompt: '目前水位在 S4（M1+M2 100% 運轉中），請將右側水位拉桿下拉或點擊刻度「S2」。',
        observePrompt: 'M2 由 100% 退回 40% 低速（PL2 閃爍）並持續抽水，不會在 S2 誤停！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '2', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s) =>
          s.waterLevelCode === 2 && s.m1State === 'RUNNING' && s.m2SpeedMode === 'LOW_40',
        factoryWhy: {
          headline: '為什麼 M2 在 S3 啟動，卻要降到低於 S2（S1）才停？',
          reason:
            '若在同一個點（S3）又開又關，水面微幅晃動會讓變頻器每秒反覆起停；S41 停止條件使用 LDI X12（低於 S2）建立寬遲滯帶，寫成 LDI X13 會在項次 貳-5 立即被抓出不合格。',
        },
      },
      {
        id: 'q6-u2-s2',
        title: '續降至 S1 停 M2，再降至 0 停 M1',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-22~23',
        rubricRowIndices: [7],
        targetControl: 'WATER_LEVEL',
        highlightHint: '下拉至 S1 再至 0',
        actionPrompt: '請透過右側水位拉桿先降至「S1」確認 M2 停止而 M1 續轉，再降至「0」確認 M1 也停止。',
        observePrompt: '降至 0（低於 S1）後 M1 / M2 雙雙停止，僅維持 SV (PL3) 開啟等水再漲！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '1', advanceMs: 120 },
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '0', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s) =>
          s.waterLevelCode === 0 &&
          s.m1State === 'STOP' &&
          s.m2SpeedMode === 'STOP' &&
          s.loads.PL3,
        factoryWhy: {
          headline: 'M1 與 M2 都停了，為什麼 MC1 / MC2 與 SV 仍保持 ON？',
          reason:
            '自動運轉並未結束，系統只是完成一次抽乾循環；並進分歧讓 S20(MC)、S30(M1)、S40(M2)、S60(SV) 各自獨立待命，水位再度漲回 S2 時 M1 就會自動再次緩啟動排水。',
        },
      },
    ],
  },
  {
    id: 'q6-u3-s5-alarm',
    unitNumber: 3,
    shortTitle: 'S5 高水位警報與消音再觸發',
    title: '單元 3：S5 高水位 1Hz 警報、PB5 消音與 S4→S5 再觸發',
    subtitle: '掌握 S50→S51→S52 三狀態警報記憶，避免消音後忘記重置',
    rubricIds: ['貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '5', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 80 },
      { action: 'PRESS', target: 'PB1', advanceMs: 180 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 3200 },
    ],
    steps: [
      {
        id: 'q6-u3-s1',
        title: '水位 S5 警報響起中，按下 PB5 提前停響 BZ',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-9',
        rubricRowIndices: [4],
        targetControl: 'PB5',
        highlightHint: '點按藍色 PB5 消音',
        actionPrompt: '目前水位在 S5 且 BZ 1Hz 斷續響，請按藍色「PB5」提前消音。',
        observePrompt: 'BZ 立即停響，且 M1 / M2 (100%) / SV 持續正常運轉不受影響！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB5', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB5', advanceMs: 100 },
        ],
        isCompleted: (s, mem) =>
          s.waterLevelCode === 5 && !s.loads.BZ && Boolean(mem?.S[52]),
        factoryWhy: {
          headline: '為什麼高水位消音後要等降回 S4 才允許再次響起？',
          reason:
            '操作員已確認高水位並按 PB5 消音（轉入 S52），若未離開 S5 又馬上響會造成干擾；一旦液位降回 S4（S52→S50）表示本次高水位已解除，下次再漲回 S5 就必須重新發出警告。',
        },
      },
      {
        id: 'q6-u3-s2',
        title: '先降至 S4 重置警報，再升回 S5 驗證 BZ 復響',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-10~11',
        rubricRowIndices: [4],
        targetControl: 'WATER_LEVEL',
        highlightHint: '先拉至 S4 再拉回 S5',
        actionPrompt: '請透過右側水位拉桿先降至「S4」解除高水位記憶，再拉回「S5」。',
        observePrompt: '回到 S5 時 S51 再次啟動，BZ 重新 1Hz 斷續警報！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '4', advanceMs: 120 },
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '5', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s, mem) => s.waterLevelCode === 5 && Boolean(mem?.S[51]),
        factoryWhy: {
          headline: 'S50 / S51 / S52 三狀態步進圖的優勢',
          reason:
            '相比傳統自保持 M 接點容易漏清，三狀態單向循環（S50 等升 S5 → S51 響警報 → S52 已消音 → 等降 S4 回 S50）邏輯一眼看清零漏洞，完整覆蓋項次 貳-8～貳-11。',
        },
      },
    ],
  },
  {
    id: 'q6-u4-ems',
    unitNumber: 4,
    shortTitle: 'PB6 緊急停止與帶水位復歸',
    title: '單元 4：PB6 (EMS) 急停閃爍與帶水位 S3 立即續行',
    subtitle: '驗證 S100 ZRST S0 S99 全停、PL4–PL6 1Hz 閃爍（BZ 不響）與復歸後依現水位啟動',
    rubricIds: ['貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '3', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 80 },
      { action: 'PRESS', target: 'PB1', advanceMs: 180 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 3200 },
    ],
    steps: [
      {
        id: 'q6-u4-s1',
        title: '壓下紅色蘑菇頭 PB6 (EMS) 緊急停止',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-17',
        rubricRowIndices: [6],
        otherDefectWarning: '§六.3 PB6 須為 1b 常閉接點，斷線等同急停',
        targetControl: 'PB6',
        highlightHint: '點擊紅色 PB6 急停',
        actionPrompt: 'S3 自動運轉中，請點擊右下角紅色蘑菇頭「PB6 (EMS)」。',
        observePrompt: 'M1 / M2 / MC1 / MC2 / SV 瞬間全斷、PL4–PL6 同步 1Hz 閃爍，且 BZ 保持靜音！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'PB6', value: 'LATCHED', advanceMs: 120 },
        ],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' &&
          target === 'PB6' &&
          (value === true || value === 'LATCHED'),
        isCompleted: (s, mem) =>
          s.controls.pb6EmsLatched &&
          !s.loads.MC1 &&
          !s.loads.PL3 &&
          !s.loads.BZ &&
          Boolean(mem?.S[100]),
        factoryWhy: {
          headline: '為什麼急停時 BZ 不響，只有過載才響 BZ？',
          reason:
            '緊急停止是現場人員主動按下，操作員已知狀況，故僅以三燈同步閃爍視覺警示；而馬達過載是設備突發異常，故 S100 中 BZ 僅串聯 LDI X17（過載）恆響喚起遠處注意。',
        },
      },
      {
        id: 'q6-u4-s2',
        title: '旋轉復歸紅色 PB6 (EMS) 解除機械栓鎖',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-18',
        rubricRowIndices: [6],
        targetControl: 'PB6',
        highlightHint: '再點一次 PB6 解除栓鎖',
        actionPrompt: '請再點一次右下角紅色蘑菇頭「PB6 (EMS)」，順時針旋起解除急停機械栓鎖。',
        observePrompt: 'PB6 已旋起復歸，但系統仍維持 S100 安全閃爍待機（不會自動重啟），須待下一步按 PB5 確認！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'PB6', value: 'NORMAL', advanceMs: 120 },
        ],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' &&
          target === 'PB6' &&
          (value === false || value === 'NORMAL'),
        isCompleted: (s) => !s.controls.pb6EmsLatched,
        factoryWhy: {
          headline: '為什麼旋開 PB6 急停鈕後，機台仍保持停機且 PL4–PL6 繼續閃爍？',
          reason:
            '依機械安全標準，單純解除急停開關不可自動恢復馬達運轉，避免現場人員剛解除按鈕時設備突然啟動造成夾傷，故 S100 須鎖定等待人員回到門板確認復歸。',
        },
      },
      {
        id: 'q6-u4-s3',
        title: '按下藍色 PB5 故障復歸，返回待機狀態',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-19',
        rubricRowIndices: [6],
        targetControl: 'PB5',
        highlightHint: '點按藍色 PB5 復歸',
        actionPrompt: 'PB6 已解除栓鎖，請按下藍色「PB5（故障復歸）」退出 S100 異常狀態。',
        observePrompt: 'S100 解除返回待機，PL4–PL6 停止閃爍並恢復顯示目前水位 S3 訊息碼（PL5+PL6）！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB5', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB5', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'PRESS' && target === 'PB5',
        isCompleted: (s, mem) => !s.controls.pb6EmsLatched && !mem?.S[100],
        factoryWhy: {
          headline: '為什麼急停復歸須採「解鎖 PB6 → 按 PB5 確認」雙步驟？',
          reason:
            'S100 要求 X6(PB6 正常) AND X5(PB5 按下) 同時成立才轉回 S0，確保急停開關確實已解除且操作員已主動確認異常紀錄後，才允許重新啟動。',
        },
      },
      {
        id: 'q6-u4-s4',
        title: '按下綠色 PB1，依目前水位 S3 立即同步續行',
        rubricCaseId: '貳',
        rubricStepLabel: '貳-20',
        rubricRowIndices: [6],
        targetControl: 'PB1',
        highlightHint: '點按綠色 PB1 重啟',
        actionPrompt: '系統已復歸待機，請按下綠色「PB1」依目前水位 S3 重新啟動自動運轉。',
        observePrompt: '因為目前水位仍在 S3，按 PB1 立刻同步進入 M1 緩啟動 (3s) ＋ M2 40% ＋ SV 開啟！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'PRESS' && target === 'PB1',
        isCompleted: (s) =>
          !s.controls.pb6EmsLatched &&
          s.loads.MC1 &&
          s.loads.PL3 &&
          s.m2SpeedMode === 'LOW_40',
        factoryWhy: {
          headline: '為什麼急停復歸後按 PB1 能直接銜接 S3 狀態，不必從水位 0 重來？',
          reason:
            '並進分歧讓 S20(MC)、S30(M1 等 S2)、S40(M2 等 S3)、S60(SV) 各自即時偵測目前水位感測器，所以一按 PB1 就能立即自動判斷水位並同步投入對應泵浦。',
        },
      },
    ],
  },
  {
    id: 'q6-u5-manual',
    unitNumber: 5,
    shortTitle: '手動 SV / M1 / M2 水位保護',
    title: '單元 5：手動操作（COS=1）交替啟停與安全水位封鎖',
    subtitle: '驗證手動模式 SV(<S5)、M1(≥S2) 與 M2(≥S3 固定 40% 恆亮) 三道水位保護',
    rubricIds: ['參', '肆', '伍'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '3', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '1', advanceMs: 80 },
    ],
    steps: [
      {
        id: 'q6-u5-s1',
        title: '手動投入 MC1/MC2（按 PB1）並按 PB2 開啟 SV',
        rubricCaseId: '參',
        rubricStepLabel: '參-5',
        rubricRowIndices: [1],
        targetControl: 'PB1',
        highlightHint: '先按 PB1 再按 PB2',
        actionPrompt: 'COS 已切「1 手動」、水位在 S3 (<S5)，請先按「PB1」投入 MC，再按「PB2」開啟 SV。',
        observePrompt: 'MC1 / MC2 吸合且 SV (PL3) 亮起；再按一次 PB2 可交替關閉（ALTP M2）！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 120 },
          { action: 'PRESS', target: 'PB2', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 120 },
        ],
        isCompleted: (s) => s.loads.MC1 && s.loads.MC2 && s.loads.PL3,
        factoryWhy: {
          headline: '為什麼手動模式連開關閥都要有水位限制（<S5 / ≥S2 / ≥S3）？',
          reason:
            '防止現場維修人員手動測試時誤把污水池抽乾造成泵浦空轉燒軸封（M1 限 ≥S2、M2 限 ≥S3），或滿池仍強行開閥造成污水溢流（SV 限 <S5）。',
        },
      },
      {
        id: 'q6-u5-s2',
        title: '按 PB4 啟動手動 M2（固定 40% 低速，PL2 恆亮不閃）',
        rubricCaseId: '伍',
        rubricStepLabel: '伍-2',
        rubricRowIndices: [0],
        targetControl: 'PB4',
        highlightHint: '點按手動 PB4',
        actionPrompt: '水位在 S3（≥S3），請點按「PB4」啟動手動 M2 變頻低速。',
        observePrompt: 'M2 以 40% (24Hz) 運轉，注意手動模式 PL2 是「恆亮不閃」（與自動 40% 閃爍不同）！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB4', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB4', advanceMs: 120 },
        ],
        isCompleted: (s) => s.m2SpeedMode === 'LOW_40' && s.loads.PL2,
        factoryWhy: {
          headline: '為什麼手動 M2 固定限制在 40% 且 PL2 恆亮？',
          reason:
            '手動試車以低速 40%（24Hz）運轉最安全、易於檢查轉向與異音，且因手動不涉及 40%/100% 雙速切換，S91 直接 OUT Y2 恆亮即清晰表示 M2 運轉中。',
        },
      },
      {
        id: 'q6-u5-s3',
        title: '水位降至 S2（低於 S3），驗證 M2 立即停機防空轉',
        rubricCaseId: '伍',
        rubricStepLabel: '伍-9',
        rubricRowIndices: [1],
        targetControl: 'WATER_LEVEL',
        highlightHint: '下拉拉桿或點 S2',
        actionPrompt: '請透過右側水位拉桿降至「S2」（低於 M2 手動下限 S3）。',
        observePrompt: 'S91 立即退回 S90 清除 M4，M2 瞬間停機、PL2 熄滅，此時按 PB4 亦被封鎖！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '2', advanceMs: 120 },
        ],
        isActionTriggered: (action, target) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL',
        isCompleted: (s) =>
          s.waterLevelCode === 2 && s.m2SpeedMode === 'STOP' && !s.loads.PL2,
        factoryWhy: {
          headline: '離界歸零（RST M4）的重要性',
          reason:
            '若水位低於 S3 只是暫時切斷 Y14 而沒清除交替旗標 M4，待下次水位回升至 S3 時泵浦會無預警自啟；S71/S80/S90 進入時立即 RST M2/M3/M4 徹底杜絕回水自啟！',
        },
      },
    ],
  },
  {
    id: 'q6-u6-stop-m8034',
    unitNumber: 6,
    shortTitle: 'COS=0 停機與 M8034 禁輸出',
    title: '單元 6：停機操作（COS=0 觸發 M8034 全燈全負載 OFF）',
    subtitle: '認識三菱 FX 特殊繼電器 M8034：一鍵強制切斷所有實體輸出（含水位訊息碼）',
    rubricIds: ['陸'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '3', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 80 },
      { action: 'PRESS', target: 'PB1', advanceMs: 180 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 120 },
    ],
    steps: [
      {
        id: 'q6-u6-s1',
        title: '將三段開關 COS 切回「0 停機」',
        rubricCaseId: '陸',
        rubricStepLabel: '陸-1~2',
        rubricRowIndices: [0],
        targetControl: 'COS',
        highlightHint: '點擊 COS 切回 0',
        actionPrompt: '水位目前在 S3 運轉中，請點擊操作門板左下「COS」上的「0」切回停機。',
        observePrompt: 'M8034 動作，所有馬達、指示燈（連帶 S3 訊息碼 PL5/PL6）與警報 100% 熄滅！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'COS', value: '0', advanceMs: 120 },
        ],
        isCompleted: (s, mem) =>
          s.controls.cosPosition === '0' &&
          !s.loads.MC1 &&
          !s.loads.PL5 &&
          !s.loads.PL6 &&
          Boolean(mem?.M[8034]),
        factoryWhy: {
          headline: '為什麼用 M8034 比在每一條階梯加串 COS 接點更優雅？',
          reason:
            '三菱 FX3U 的 M8034（All Output Disable）於輸出刷新階段統一遮罩全部實體 Y 端子，只須一行「LDI X0 ANDI X10 → OUT M8034」即可確保含主母線水位碼在內的所有輸出 100% 全 OFF。',
        },
      },
    ],
  },
  {
    id: 'q6-u7-dual-overload',
    unitNumber: 7,
    shortTitle: 'SMC / INV 雙過載保護與復歸',
    title: '單元 7：緩啟動器 SMC 與變頻器 INV 獨立雙過載保護',
    subtitle: '對照急停差異：過載時 BZ 恆響＋PL4–6 1Hz 閃，過載復歸 BZ 停響，按 PB5 復原',
    rubricIds: ['柒'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL_MODE', value: 'JIG', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: '5', advanceMs: 40 },
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 80 },
      { action: 'PRESS', target: 'PB1', advanceMs: 180 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 3200 },
    ],
    steps: [
      {
        id: 'q6-u7-s1',
        title: '按下盤內右側「SMC OL」紅色 TRIP 鈕模擬緩啟動器過載',
        rubricCaseId: '柒',
        rubricStepLabel: '柒-3',
        rubricRowIndices: [0],
        otherDefectWarning: '§六.2 SMC_OL / INV_OL 皆須採 1b NC 接點',
        targetControl: 'SMC_OL_TEST',
        highlightHint: '點擊 SMC OL TRIP',
        actionPrompt: '請點擊右側盤內鋁軌左下方的「SMC OL → TRIP」按鈕。',
        observePrompt: '全機立即停轉切斷 SV，BZ 轉為「恆響」（與 S5 斷續響不同），PL4–PL6 1Hz 閃爍！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'SMC_OL', advanceMs: 120 }],
        isActionTriggered: (action, target) =>
          action === 'TRIP' && target === 'SMC_OL',
        isCompleted: (s) =>
          s.controls.smcOverload && !s.loads.MC1 && !s.loads.PL3 && s.loads.BZ,
        factoryWhy: {
          headline: '為什麼 SMC_OL 與 INV_OL 可以串聯進單一 X17？',
          reason:
            '兩者皆採常閉 1b (Tc–Tb) 接點串聯：平常閉合讓 X17=ON；只要任一台過載跳脫或任一段線路斷線，X17 立刻 OFF 觸發全機保護，兼顧 Fail-Safe 與節省點數（本平台亦容許雙獨立 X 接法）。',
        },
      },
      {
        id: 'q6-u7-s2',
        title: '按下「SMC OL → RST」復歸過載，觀察 BZ 立即停響',
        rubricCaseId: '柒',
        rubricStepLabel: '柒-4',
        rubricRowIndices: [0],
        targetControl: 'SMC_OL_RESET',
        highlightHint: '點擊 SMC OL RST',
        actionPrompt: '請點擊「SMC OL → RST」藍色復歸鈕。',
        observePrompt: 'BZ 立即停響，但在尚未按 PB5 確認前，PL4–PL6 持續 1Hz 閃爍提醒！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RESET', target: 'SMC_OL', advanceMs: 120 }],
        isActionTriggered: (action, target) =>
          action === 'RESET' && target === 'SMC_OL',
        isCompleted: (s, mem) =>
          !s.controls.smcOverload && !s.loads.BZ && Boolean(mem?.S[100]),
        factoryWhy: {
          headline: '過載復歸後為何仍需按 PB5 才能解除 PL4–PL6 閃爍？',
          reason:
            '區分「硬體保護器已冷卻復歸（消音 BZ）」與「操作員已回到門板確認異常紀錄（按 PB5 解除 S100）」，避免無人值守下異常紀錄瞬間消失。',
        },
      },
      {
        id: 'q6-u7-s3',
        title: '按 PB5 復歸待機（完成全部 7 大項實務體驗）',
        rubricCaseId: '柒',
        rubricStepLabel: '柒-5',
        rubricRowIndices: [0],
        targetControl: 'PB5',
        highlightHint: '點按藍色 PB5 復歸',
        actionPrompt: '請點按門板藍色「PB5」復歸待機狀態。',
        observePrompt: 'S100 解除回到待機，PL4 + PL6 穩定顯示水位碼 5！也可再點右下「INV OL」自由測試變頻器過載。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB5', advanceMs: 180 },
          { action: 'RELEASE', target: 'PB5', advanceMs: 120 },
        ],
        isCompleted: (s, mem) =>
          !s.controls.smcOverload &&
          !mem?.S[100] &&
          s.loads.PL4 &&
          !s.loads.PL5 &&
          s.loads.PL6,
        factoryWhy: {
          headline: '第一站 1～6 題全制霸重點整理',
          reason:
            '第 6 題集結了 3 線 PNP/NPN 近接極性、緩啟動器 3 秒旁路、變頻器無壓乾接點多段速、並進分歧 SFC 與 M8034 全輸出禁止五大工控實務核心！',
        },
      },
    ],
  },
];
