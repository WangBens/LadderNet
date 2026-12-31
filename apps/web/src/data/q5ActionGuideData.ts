import type { PhysicalActionType, Q5PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type {
  FactoryWhyCard,
  OfficialRubricRow,
  TutorialPresetAction,
} from './q1ActionGuideData.js';

export type Q5GuideControlTarget =
  | 'NFB'
  | 'COS'
  | 'PB1'
  | 'PB2'
  | 'PB3'
  | 'PH'
  | 'CB1'
  | 'CB2'
  | 'FORCE_MC1'
  | 'FORCE_MC2'
  | 'TH_TEST'
  | 'TH_RESET'
  | 'VS'
  | 'AS';

export interface Q5OfficialRubricItem {
  caseId: string;
  title: string;
  primaryChecksCount: number;
  secondaryWeight: number;
  otherDefectClause?: string;
  rows: OfficialRubricRow[];
}

export interface Q5TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: string;
  rubricStepLabel: string;
  rubricRowIndices: number[];
  getActiveRubricRowIndex?: (
    snap: Q5PlantSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  otherDefectWarning?: string;
  targetControl: Q5GuideControlTarget | null;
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
  isCompleted: (snap: Q5PlantSnapshot, mem: PlcMemory | null) => boolean;
  factoryWhy: FactoryWhyCard;
}

export interface Q5TutorialUnitSpec {
  id: string;
  unitNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: string[];
  setupActions?: TutorialPresetAction[];
  steps: Q5TutorialStepSpec[];
}

export const Q5_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§6.1 PL1 / PL2 運轉指示經 MC 接點',
    severity: '重大缺點（直接不合格）',
    clause:
      'PL1（正轉閃／全開）與 PL2（反轉閃／全閉）不可由 PLC 輸出直接驅動，必須經對應 MC1 / MC2 實體輔助接點控制（容許 MCa//MCb 並聯單輸出或 MCa＋MCb 雙輸出）。',
  },
  {
    code: '§6.2 MC1 / MC2 外部常閉硬體互鎖',
    severity: '重大缺點（直接不合格）',
    clause:
      '正轉開門接觸器 MC1 與反轉關門接觸器 MC2 之線圈必須於外部各自串接對向常閉接點（MC2b / MC1b），防止相間短路燒毀。',
  },
  {
    code: '§6.3 TH 1b (NC) 斷線即跳脫保護',
    severity: '重大缺點（直接不合格）',
    clause:
      '積熱電驛 TH (9A) 接入 PLC 輸入點須採常閉 1b 接點，線路斷開或過載跳脫時等同觸發過載保護。',
  },
  {
    code: '§6.4 TH 未復歸下重啟鎖定',
    severity: '主要缺點（0 容錯）',
    clause:
      'TH 未復歸時重新送電（NFB OFF → ON），必須所有指示燈全熄、BZ 以 1Hz 斷續響、按 PB1/PB2 均無作用，直到 TH 復歸方恢復正常。',
  },
  {
    code: '§6.5 PLC 輸出確認判斷與鎖定',
    severity: '主要缺點（0 容錯）',
    clause:
      '無論「PLC 有輸出但 MC 未吸合（CB1/CB2 OFF）」或「PLC 無輸出但 MC 吸合（押下閉合桿）」，均須鎖定全部負載、指示燈與警報 OFF，直到故障排除並重啟 PLC。',
  },
];

/**
 * 108 第五題官方評審表 壹～拾貳（次要功能權重合計：0+5+12+3+5+11+11+21+16+5+9+3 = 101，容許 ≤ 21）
 */
export const Q5_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<Q5OfficialRubricItem> = [
  {
    caseId: '壹',
    title: '項次 壹：受電部分、電壓電流切換與待機確認',
    primaryChecksCount: 1,
    secondaryWeight: 0,
    otherDefectClause: '受電初期 MC1 / MC2 必須維持停止（OFF）',
    rows: [
      {
        order: '1',
        operation: '投入 NFB 送電（COS=1、門全閉 LS2 ON）',
        steadyOn: 'VM 顯示 220V、PL2 亮',
        flashing: '—',
        timing: '即時',
        primaryMotors: '全停（MC1/MC2 OFF）',
      },
    ],
  },
  {
    caseId: '貳',
    title: '項次 貳：手動開門、手動關門動作（COS=1）',
    primaryChecksCount: 5,
    secondaryWeight: 5,
    rows: [
      {
        order: '1',
        operation: 'COS=1、門全閉待機（LS2 ON）',
        steadyOn: 'PL2',
        flashing: '—',
        timing: '待機',
        primaryMotors: '全停',
      },
      {
        order: '2',
        operation: '按 PB1 開門（離開 LS2）',
        steadyOn: '—',
        flashing: 'PL1 (1Hz)',
        timing: '正轉開門中',
        primaryMotors: 'MC1 ON（M 正轉）',
      },
      {
        order: '3',
        operation: '抵門全開極限（LS1 ON）',
        steadyOn: 'PL1',
        flashing: '—',
        timing: '停轉全開',
        primaryMotors: '全停',
      },
      {
        order: '4',
        operation: '按 PB2 關門（離開 LS1）',
        steadyOn: '—',
        flashing: 'PL2 (1Hz)',
        timing: '反轉關門中',
        primaryMotors: 'MC2 ON（M 反轉）',
      },
      {
        order: '5',
        operation: '抵門全閉極限（LS2 ON）',
        steadyOn: 'PL2',
        flashing: '—',
        timing: '停轉全閉',
        primaryMotors: '全停',
      },
    ],
  },
  {
    caseId: '參',
    title: '項次 參：手動中途停電復電 ＋ 關門按 PB1 停 2 秒反轉',
    primaryChecksCount: 12,
    secondaryWeight: 12,
    rows: [
      {
        order: '1–3',
        operation: '開門中途 NFB OFF → ON 復電（LS1/LS2 皆 OFF）',
        steadyOn: '全滅待機',
        flashing: '—',
        timing: '保留門位',
        primaryMotors: '全停',
      },
      {
        order: '4–9',
        operation: '中途復電後按 PB1 可開至全開、按 PB2 可關至全閉',
        steadyOn: '抵端亮 PL1 / PL2',
        flashing: '運轉中對應燈閃',
        timing: '依開度續行',
        primaryMotors: 'MC1 / MC2 正常切換',
      },
      {
        order: '10',
        operation: '關門進行中按 PB1',
        steadyOn: '先全滅停轉 2 秒',
        flashing: '滿 2 秒後 PL1 閃',
        timing: '2.0 秒延時保護',
        primaryMotors: '停 2s → MC1 ON',
      },
      {
        order: '11',
        operation: '反轉開抵全開（LS1 ON）',
        steadyOn: 'PL1',
        flashing: '—',
        timing: '全開停轉',
        primaryMotors: '全停',
      },
    ],
  },
  {
    caseId: '肆',
    title: '項次 肆：手動關門中途切 COS → 2（自動）',
    primaryChecksCount: 3,
    secondaryWeight: 3,
    rows: [
      {
        order: '1–2',
        operation: '手動關門途中切 COS=2（自動關門）',
        steadyOn: 'PL3 立即亮',
        flashing: 'PL2 續閃',
        timing: '不停機平順銜接',
        primaryMotors: 'MC2 續反轉',
      },
      {
        order: '3',
        operation: '抵全閉極限（LS2 ON）',
        steadyOn: 'PL2、PL3',
        flashing: '—',
        timing: '全閉待機',
        primaryMotors: '全停',
      },
    ],
  },
  {
    caseId: '伍',
    title: '項次 伍：手動開門、自動關門（10 秒預告）',
    primaryChecksCount: 5,
    secondaryWeight: 5,
    rows: [
      {
        order: '1',
        operation: 'COS=2 按 PB1 正轉開門',
        steadyOn: 'PL3',
        flashing: 'PL1 (1Hz)',
        timing: '開門中',
        primaryMotors: 'MC1 ON',
      },
      {
        order: '2(1)',
        operation: '抵全開（LS1 ON）進入 10 秒預告關門',
        steadyOn: 'PL1',
        flashing: 'PL3 (1Hz × 10s)',
        timing: '10.0 秒預告',
        primaryMotors: '全停',
      },
      {
        order: '2(2)–4',
        operation: '10 秒屆滿自動反轉關門至全閉（LS2 ON）',
        steadyOn: 'PL3 恆亮；抵全閉亮 PL2/PL3',
        flashing: '關門中 PL2 閃',
        timing: '自動完閉',
        primaryMotors: 'MC2 ON → 全停',
      },
    ],
  },
  {
    caseId: '陸',
    title: '項次 陸：自動模式中途停電復電',
    primaryChecksCount: 11,
    secondaryWeight: 11,
    rows: [
      {
        order: '1–3',
        operation: '自動開門中途 NFB OFF → ON 復電',
        steadyOn: 'PL3 亮（其餘滅）',
        flashing: '—',
        timing: '保留門位待機',
        primaryMotors: '全停',
      },
      {
        order: '4–6',
        operation: '復電按 PB1 續開至全開 → 10 秒預告自動關門',
        steadyOn: 'PL1/PL3 依階段切換',
        flashing: '開門 PL1 / 預告 PL3 / 關門 PL2',
        timing: '自動續行',
        primaryMotors: 'MC1 → 停10s → MC2',
      },
      {
        order: '7–10',
        operation: '自動關門中途復電按 PB2 續關至全閉（LS2 ON）',
        steadyOn: '抵全閉亮 PL2、PL3',
        flashing: '關門中 PL2 閃',
        timing: '完閉',
        primaryMotors: 'MC2 ON → 全停',
      },
    ],
  },
  {
    caseId: '柒',
    title: '項次 柒：<10s 按 PB2 立刻關、關門按 PB1 2s、切換 COS',
    primaryChecksCount: 11,
    secondaryWeight: 11,
    rows: [
      {
        order: '1–2',
        operation: '10s 預告未滿前按 PB2',
        steadyOn: 'PL3 轉恆亮',
        flashing: 'PL2 閃',
        timing: '提前立即關門',
        primaryMotors: 'MC2 ON',
      },
      {
        order: '3',
        operation: '自動關門中按 PB1',
        steadyOn: 'PL3 亮（先停 2s）',
        flashing: '滿 2s 後 PL1 閃',
        timing: '2.0 秒延時保護',
        primaryMotors: '停 2s → MC1 ON',
      },
      {
        order: '4–5',
        operation: '開門途中切 COS=1（手動）至全開',
        steadyOn: 'PL3 立即熄；抵全開亮 PL1',
        flashing: '開門中 PL1 閃',
        timing: '全開不自動關',
        primaryMotors: 'MC1 續開 → 停',
      },
      {
        order: '6–8',
        operation: '門全開狀態切 COS=2（自動）',
        steadyOn: 'PL1 亮',
        flashing: 'PL3 立刻 10s 預告閃',
        timing: '10s 後自動關門',
        primaryMotors: '停 10s → MC2 ON',
      },
    ],
  },
  {
    caseId: '捌',
    title: '項次 捌：自動模式活體防夾（PH）與過載處理（TH）',
    primaryChecksCount: 21,
    secondaryWeight: 21,
    rows: [
      {
        order: '2–3',
        operation: '開門中活體接近／離開（PH）',
        steadyOn: '無作用（BZ 不響）',
        flashing: 'PL1 續閃',
        timing: '續開門',
        primaryMotors: 'MC1 ON',
      },
      {
        order: '4–8',
        operation: '開門中 TH 跳脫 → 全開鎖定（按 PB2 無用）→ PB3 消音 → TH 復歸',
        steadyOn: 'PB3 前 BZ 恆響；全開鎖 PL1/PL3',
        flashing: '按 PB3 後 PL4 閃；TH 復歸進 10s 預告',
        timing: '復歸後啟動 10s',
        primaryMotors: '開至全開停轉',
      },
      {
        order: '10–12',
        operation: '關門中 TH 跳脫立即反轉開門 → 中途復歸 TH（未按 PB3）',
        steadyOn: 'BZ 續響至全開（捌 11 紅字）',
        flashing: 'PL1 閃',
        timing: '抵 LS1 方停響',
        primaryMotors: 'MC1 立即反轉開門',
      },
      {
        order: '14–16',
        operation: '關門中活體接近（PH）立即反轉開門 → 中途活體離開',
        steadyOn: 'BZ 續響至全開（捌 15 紅字）',
        flashing: 'PL1 閃',
        timing: '抵 LS1 方停響進 10s',
        primaryMotors: 'MC1 立即反轉開門',
      },
    ],
  },
  {
    caseId: '玖',
    title: '項次 玖：手動模式活體防夾（PH）與過載／PB3 消音（玖 11）',
    primaryChecksCount: 16,
    secondaryWeight: 16,
    rows: [
      {
        order: '9–11',
        operation: '關門中 TH 跳脫立即開門 → 中途先按 PB3 再復歸 TH',
        steadyOn: 'PB3 消音 BZ；復歸 TH 立即熄 PL4（玖 11）',
        flashing: 'PL1 續閃至全開',
        timing: '不復響 BZ',
        primaryMotors: 'MC1 續開至全開',
      },
      {
        order: '14–16',
        operation: '手動關門中活體接近 → 抵全開但活體尚未離開 → 活體離開',
        steadyOn: '全開仍亮 PL1 且 BZ 續響（玖 15）；離開方停響',
        flashing: '開門中 PL1 閃',
        timing: '雙條件解除警報',
        primaryMotors: 'MC1 立即反轉開門',
      },
    ],
  },
  {
    caseId: '拾',
    title: '項次 拾：停轉 TH 跳脫 → 未復歸重啟鎖定（§6.4）',
    primaryChecksCount: 5,
    secondaryWeight: 5,
    otherDefectClause: '§6.4 開機過載必須全燈熄、BZ 1Hz 斷續響、封鎖 PB1/PB2',
    rows: [
      {
        order: '1',
        operation: '電動機未運轉下 TH 跳脫',
        steadyOn: 'PL1 仍亮、BZ 不響（無作用）',
        flashing: '—',
        timing: '靜態無視',
        primaryMotors: '全停',
      },
      {
        order: '2–4',
        operation: 'TH 未復歸下 NFB OFF → ON 重啟，按 PB1 / PB2',
        steadyOn: '指示燈全部熄滅',
        flashing: 'BZ 1Hz 斷續響',
        timing: '操作封鎖',
        primaryMotors: '全停',
      },
      {
        order: '5',
        operation: '復歸 TH 積熱電驛',
        steadyOn: 'BZ 停響，恢復 PL1 亮',
        flashing: '—',
        timing: '恢復待機',
        primaryMotors: '全停',
      },
    ],
  },
  {
    caseId: '拾壹',
    title: '項次 拾壹：輸出確認之一（CB1 / CB2 跳開未同步）',
    primaryChecksCount: 9,
    secondaryWeight: 9,
    otherDefectClause: '§6.5(1) PLC 有輸出但 MC 未動作 → 全鎖 OFF 至排除並重啟',
    rows: [
      {
        order: '2–4',
        operation: '關門中切斷 CB2（或開門中切斷 CB1）模擬接觸器未吸合',
        steadyOn: '所有負載、指示燈與警報全部 OFF（按 PB1/PB2 無用）',
        flashing: '—',
        timing: '0.3s 確認鎖定',
        primaryMotors: '全停鎖定',
      },
      {
        order: '5 / 9',
        operation: '復歸 CB2 / CB1 並重新送電（NFB OFF → ON）',
        steadyOn: '解除鎖定恢復待機',
        flashing: '—',
        timing: '冷重啟復歸',
        primaryMotors: '恢復正常',
      },
    ],
  },
  {
    caseId: '拾貳',
    title: '項次 拾貳：輸出確認之二（PLC 無輸出卻強制吸合 MC）',
    primaryChecksCount: 3,
    secondaryWeight: 3,
    otherDefectClause: '§6.5(2) 押下未動作 MC 閉合桿 → 全鎖 OFF 至排除並重啟',
    rows: [
      {
        order: '1–2',
        operation: '待機狀態押下 MC1 強制吸合桿（模擬接點熔黏／誤動作）',
        steadyOn: '全部指示燈與負載鎖定 OFF（按 PB1/PB2 無用）',
        flashing: '—',
        timing: '0.3s 確認鎖定',
        primaryMotors: '全停鎖定',
      },
      {
        order: '3',
        operation: '釋放閉合桿並重新送電（NFB OFF → ON）',
        steadyOn: '解除鎖定恢復待機',
        flashing: '—',
        timing: '冷重啟復歸',
        primaryMotors: '恢復正常',
      },
    ],
  },
];

export const Q5_RUBRIC_BY_ID: Readonly<Record<string, Q5OfficialRubricItem>> =
  Object.fromEntries(Q5_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]));

export const Q5_TUTORIAL_UNITS: ReadonlyArray<Q5TutorialUnitSpec> = [
  // === 單元 1：手動開門／手動關門（壹、貳） ===
  {
    id: 'q5-u1-manual',
    unitNumber: 1,
    shortTitle: '1 手動開閉',
    title: '手動開門與手動關門（COS=1）',
    subtitle: '熟悉 PB1/PB2 控制與 PL1/PL2 閃爍／恆亮語意',
    rubricIds: ['壹', '貳'],
    steps: [
      {
        id: 'q5-u1-s1-open',
        title: '按 PB1 正轉開門至全開（LS1）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳-1～3：手動正轉開門',
        rubricRowIndices: [0, 1, 2],
        getActiveRubricRowIndex: (snap) =>
          snap.ls1Active ? 2 : snap.loads.MC1 ? 1 : 0,
        targetControl: 'PB1',
        highlightHint: '按 PB1 開門',
        actionPrompt: '目前門全閉（LS2 ON，PL2 亮）。請點擊門板綠色「PB1 開門」按鈕。',
        observePrompt: '觀察 MC1 吸合、門片左移開門且 PL1 以 1Hz 閃爍，抵左端 LS1 後自動停轉並轉為 PL1 恆亮。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 40 },
        ],
        fastForwardMs: 4800,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB1',
        isCompleted: (snap) => snap.ls1Active && !snap.loads.MC1 && snap.loads.PL1,
        factoryWhy: {
          headline: '為什麼運轉閃爍、定位恆亮且必經 MC 接點（§6.1）？',
          reason:
            '門片移動中透過 MC1a 輔助接點讓 PL1 閃爍警示人員注意夾傷；完全定位停止後轉經 MC1b 恆亮，讓中控人員一眼確認馬達已實際斷電而非僅 PLC 軟體停訊。（§6.1 考點：不可由 PLC 輸出直接點亮 PL1/PL2。）',
        },
      },
      {
        id: 'q5-u1-s2-close',
        title: '按 PB2 反轉關門至全閉（LS2）',
        rubricCaseId: '貳',
        rubricStepLabel: '項次 貳-4～5：手動反轉關門',
        rubricRowIndices: [3, 4],
        getActiveRubricRowIndex: (snap) => (snap.ls2Active ? 4 : 3),
        targetControl: 'PB2',
        highlightHint: '按 PB2 關門',
        actionPrompt: '門已全開（PL1 恆亮）。請點擊紅色「PB2 關門」按鈕。',
        observePrompt: '觀察 MC2 吸合反轉關門、PL2 1Hz 閃爍、離開 LS1 後 PL1 熄滅，抵右端 LS2 後停轉亮 PL2。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 40 },
        ],
        fastForwardMs: 4800,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB2',
        isCompleted: (snap) => snap.ls2Active && !snap.loads.MC2 && snap.loads.PL2,
        factoryWhy: {
          headline: '為什麼 MC1 與 MC2 必須做外部常閉硬體互鎖（§6.2）？',
          reason:
            '三相電動機正反轉是將兩相電源對調，若軟體錯誤或接點黏連導致 MC1 與 MC2 同時吸合會造成三相電源直接相間短路爆炸，因此必須於外部線圈串接對方 b 接點。（§6.2 考點：除軟體外，外部必須實接 MC2b-1 與 MC1b-1。）',
        },
      },
    ],
  },

  // === 單元 2：中途停電復電 ＋ 2 秒反轉 ＋ 關門切自動（參、肆） ===
  {
    id: 'q5-u2-midpower',
    unitNumber: 2,
    shortTitle: '2 停電反轉',
    title: '中途停電復電、2s 反轉延時與中途切自動',
    subtitle: '驗證 NFB 斷電保留門位、關門按 PB1 停 2 秒與 COS 動態切換',
    rubricIds: ['參', '肆'],
    setupActions: [
      { action: 'PRESS', target: 'PB1', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB1', advanceMs: 1600 },
    ],
    steps: [
      {
        id: 'q5-u2-s1-mid-outage',
        title: '門中途切斷 NFB 停電再復電',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參-2～3：門中途停電保留門位',
        rubricRowIndices: [0],
        targetControl: 'NFB',
        highlightHint: '切 NFB 斷電再送電',
        actionPrompt: '自動門正開啟至中途（約 45%）。請先點擊右側 NFB 切斷電源（OFF），再點一次重新送電（ON）。',
        observePrompt: '確認斷電期間門片精確停留在原開度不歸零；重新送電後因 LS1/LS2 皆未觸發，手動待機全燈熄滅。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'NFB', value: false, advanceMs: 300 },
          { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 300 },
        ],
        isActionTriggered: (a, t) => a === 'SET_SWITCH' && t === 'NFB',
        isCompleted: (snap) =>
          snap.controls.nfbOn &&
          !snap.ls1Active &&
          !snap.ls2Active &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.PL1 &&
          !snap.loads.PL2,
        factoryWhy: {
          headline: '為什麼停電復電後門不可自動衝動？',
          reason:
            '停電復歸若沒有人為確認就自動啟動馬達，極易夾傷在門口檢查或通行的人員；因此強制回到待機，待人員按 PB1 或 PB2 再恢復行程。（項次參／陸考點：中途 LS1/LS2 皆 OFF 時須允許按 PB1 或 PB2 直接啟動。）',
        },
      },
      {
        id: 'q5-u2-s2-2s-reverse',
        title: '關門進行中按 PB1 → 停 2 秒反轉開門',
        rubricCaseId: '參',
        rubricStepLabel: '項次 參-10～11：關門按 PB1 延時 2s 反轉',
        rubricRowIndices: [2, 3],
        getActiveRubricRowIndex: (snap) => (snap.ls1Active ? 3 : 2),
        targetControl: 'PB1',
        highlightHint: '先按 PB2 關門中再按 PB1',
        actionPrompt: '請按「PB2 關門」讓門開始右移，關門中途按下「PB1 開門」（或按自動演示）。',
        observePrompt: '觀察關門立即停止並靜止 2.0 秒（監看 T23 計時），滿 2 秒後自動轉由 MC1 正轉開門至全開。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 800 },
          { action: 'PRESS', target: 'PB1', advanceMs: 160 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 40 },
        ],
        fastForwardMs: 6500,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB1',
        isCompleted: (snap) => snap.ls1Active && !snap.loads.MC1 && snap.loads.PL1,
        factoryWhy: {
          headline: '為什麼手動按 PB1 反轉必須停頓 2 秒，而 PH 防夾卻要立即反轉？',
          reason:
            '一般操作中馬達帶動重門高速反轉，2 秒煞車停頓可大幅降低齒輪減速箱與大啟動電流衝擊；唯有人身安全（PH 活體防夾）優先於機械磨耗，必須零延時立刻反轉。（參-10／柒-3 考點：1.5 秒內須維持全停，不可省去 T23/T34。）',
        },
      },
      {
        id: 'q5-u2-s3-cos-mid',
        title: '關門中途將 COS 切至 2（自動）',
        rubricCaseId: '肆',
        rubricStepLabel: '項次 肆-1～3：關門中途無縫切換自動模式',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (snap) => (snap.ls2Active ? 1 : 0),
        targetControl: 'COS',
        highlightHint: '關門中切 COS=2',
        actionPrompt: '請按 PB2 開始關門，中途點擊「COS」切換至位置 2（自動關門）（或按自動演示）。',
        observePrompt: '觀察 PL3 立即亮起、馬達不停頓持續反轉關門，抵全閉 LS2 後亮 PL2 與 PL3。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 1000 },
          { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 40 },
        ],
        fastForwardMs: 4200,
        isActionTriggered: (a, t, v) => a === 'SET_SWITCH' && t === 'COS' && v === '2',
        isCompleted: (snap) =>
          snap.controls.cosPosition === '2' &&
          snap.ls2Active &&
          snap.loads.PL2 &&
          snap.loads.PL3,
        factoryWhy: {
          headline: '為什麼運轉中切換手動／自動模式不可讓門急停？',
          reason:
            '現場警衛切換時段模式時，行進中的自動門若突然急停會造成機構頓挫或卡在半途；透過步進狀態無縫轉移（S22 → S33）即可讓模式與門機平順接軌。（肆-2 考點：切 COS=2 當下 PL3 立刻亮且 MC2 不得中斷。）',
        },
      },
    ],
  },

  // === 單元 3：自動關門 10 秒預告與中途停電（伍、陸） ===
  {
    id: 'q5-u3-auto10s',
    unitNumber: 3,
    shortTitle: '3 自動10s',
    title: '自動關門 10 秒預告與自動中途停電復電',
    subtitle: '掌握 PL3 1Hz 預告閃爍 10 次與自動模式復電續行',
    rubricIds: ['伍', '陸'],
    setupActions: [{ action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 200 }],
    steps: [
      {
        id: 'q5-u3-s1-auto-cycle',
        title: '自動模式按 PB1 開門 → 10 秒預告 → 自動關門',
        rubricCaseId: '伍',
        rubricStepLabel: '項次 伍-1～4：全開 10 秒預告與自動關門',
        rubricRowIndices: [0, 1, 2],
        getActiveRubricRowIndex: (snap) =>
          snap.loads.MC1 ? 0 : snap.ls1Active && !snap.loads.MC2 ? 1 : 2,
        targetControl: 'PB1',
        highlightHint: '按 PB1 啟動自動循環',
        actionPrompt: '已切換至 COS=2（自動關門，PL3 恆亮）。請按「PB1 開門」按鈕。',
        observePrompt: '門全開後停轉 10 秒且 PL3 以 1Hz 閃爍預告（監看 T30），滿 10 秒後自動啟動 MC2 關門至全閉（可按快轉完成）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 40 },
        ],
        fastForwardMs: 20000,
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB1',
        isCompleted: (snap, mem) =>
          snap.ls2Active &&
          !snap.loads.MC2 &&
          snap.loads.PL2 &&
          snap.loads.PL3 &&
          (mem?.elapsedMs ?? 0) > 12000,
        factoryWhy: {
          headline: '為什麼自動關門前要設 10 秒 PL3 閃爍預告？',
          reason:
            '大樓貨梯或工廠通道門在自動關門前提供明確的視覺閃爍倒數，讓搬運人員與推車有充裕時間通過或提前避讓。（伍-2(2) 考點：10 秒滿剛啟動 MC2 且未離 LS1 前，PL1 仍亮、PL3 轉恆亮、PL2 開始閃爍。）',
        },
      },
      {
        id: 'q5-u3-s2-auto-outage',
        title: '自動開門中途停電復電驗證',
        rubricCaseId: '陸',
        rubricStepLabel: '項次 陸-1～3：自動中途停電保留門位與 PL3 亮',
        rubricRowIndices: [0, 1],
        targetControl: 'NFB',
        highlightHint: '開門中途切 NFB 再送電',
        actionPrompt: '點擊「自動演示」模擬自動開門中途 NFB 斷電再復電，或手動按 PB1 後在中途切換 NFB。',
        observePrompt: '確認自動模式中途復電後門位完整保留、僅 PL3 恆亮待機，按 PB1 可繼續完成開門與 10s 自動關門。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 1400 },
          { action: 'SET_SWITCH', target: 'NFB', value: false, advanceMs: 240 },
          { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 240 },
        ],
        isActionTriggered: (a, t) => a === 'SET_SWITCH' && t === 'NFB',
        isCompleted: (snap) =>
          snap.controls.nfbOn &&
          snap.controls.cosPosition === '2' &&
          !snap.ls1Active &&
          !snap.ls2Active &&
          snap.loads.PL3 &&
          !snap.loads.MC1 &&
          !snap.loads.MC2,
        factoryWhy: {
          headline: '為什麼自動模式復電時 PL3 要立即亮起？',
          reason:
            '讓維護人員在送電當下立刻辨識目前選在「自動模式」，避免誤以為是手動待機而被 10 秒自動關門嚇到。（陸-3 考點：中途復電瞬間不可自動啟動，但 PL3 必須恆亮。）',
        },
      },
    ],
  },

  // === 單元 4：預告提早關門與動態切模式（柒） ===
  {
    id: 'q5-u4-early-switch',
    unitNumber: 4,
    shortTitle: '4 提前切檔',
    title: '預告 <10s 按 PB2 提前關門與開門切手動',
    subtitle: '掌握項次 柒 四大複合轉換情境',
    rubricIds: ['柒'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 100 },
      { action: 'SET_SWITCH', target: 'DOOR_POS', value: 100, advanceMs: 400 },
    ],
    steps: [
      {
        id: 'q5-u4-s1-early-pb2',
        title: '10 秒預告期間按 PB2 立刻反轉關門',
        rubricCaseId: '柒',
        rubricStepLabel: '項次 柒-2：預告 <10s 按 PB2 提前關門',
        rubricRowIndices: [0],
        targetControl: 'PB2',
        highlightHint: '按 PB2 立即關門',
        actionPrompt: '門全開正處於 10 秒預告閃爍（PL3 閃）。請在 10 秒屆滿前按紅色「PB2 關門」。',
        observePrompt: '觀察不等 10 秒即刻啟動 MC2 反轉關門，PL3 轉為恆亮、PL2 開始 1Hz 閃爍。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 100 },
        ],
        isActionTriggered: (a, t) => a === 'PRESS' && t === 'PB2',
        isCompleted: (snap) => snap.loads.MC2 && snap.loads.PL3,
        factoryWhy: {
          headline: '為什麼自動模式仍要允許按 PB2 立即關門？',
          reason:
            '如同電梯關門鍵，人員完全進出後可主動縮短待機時間、減少空調外洩與提升通行效率。（柒-2(2) 考點：按 PB2 提前關門後，原本的 T30 預告計時器須隨步進離開自動歸零。）',
        },
      },
      {
        id: 'q5-u4-s2-open-to-manual',
        title: '自動開門中途切 COS=1 → 全開再切 COS=2',
        rubricCaseId: '柒',
        rubricStepLabel: '項次 柒-4～6：開門切手動停於全開，再切自動即進 10s 預告',
        rubricRowIndices: [2, 3],
        getActiveRubricRowIndex: (snap) =>
          snap.controls.cosPosition === '2' && snap.ls1Active ? 3 : 2,
        targetControl: 'COS',
        highlightHint: '切 COS=1 觀察全開不關',
        actionPrompt: '點「自動演示」執行「關門中按 PB1 2s 反轉 → 開門途中切 COS=1 停於全開 → 全開再切 COS=2 啟動 10s 預告」。',
        observePrompt: '觀察開門途中切 COS=1 後 PL3 熄滅並停於全開；一但於全開切回 COS=2，立即進入 10 秒預告關門。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB1', advanceMs: 160 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 2600 },
          { action: 'SET_SWITCH', target: 'COS', value: '1', advanceMs: 3600 },
          { action: 'SET_SWITCH', target: 'COS', value: '2', advanceMs: 400 },
        ],
        isActionTriggered: (a, t) => a === 'SET_SWITCH' && t === 'COS',
        isCompleted: (snap, mem) =>
          snap.controls.cosPosition === '2' &&
          snap.ls1Active &&
          !snap.loads.MC1 &&
          (mem?.T[30]?.accMs ?? 0) > 0,
        factoryWhy: {
          headline: '為什麼門全開狀態直接切至自動模式就必須起計 10 秒？',
          reason:
            '避免切換為自動模式後門永久卡在全開忘記關閉，使「自動模式全開必會倒數關門」成為不變量。（柒-6(1) 考點：手動全開切 COS=2 必須立即啟動 10 秒預告，不可等下次按 PB1。）',
        },
      },
    ],
  },

  // === 單元 5：活體防夾（PH）與運轉過載／PB3 消音（捌、玖） ===
  {
    id: 'q5-u5-ph-th',
    unitNumber: 5,
    shortTitle: '5 防夾過載',
    title: '紅外線活體防夾（PH）與運轉過載保護（TH / PB3）',
    subtitle: '掌握門洞點擊防夾記憶、捌 11 與 玖 11 官方紅字細則',
    rubricIds: ['捌', '玖'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS', value: '1', advanceMs: 80 },
      { action: 'SET_SWITCH', target: 'DOOR_POS', value: 100, advanceMs: 200 },
      { action: 'PRESS', target: 'PB2', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB2', advanceMs: 1200 },
    ],
    steps: [
      {
        id: 'q5-u5-s1-ph-pinch',
        title: '關門中觸發 PH 活體防夾（零延時立即開門）',
        rubricCaseId: '玖',
        rubricStepLabel: '項次 捌-14～16 / 玖-14～16：關門遇活體立即反轉開門與 BZ 記憶',
        rubricRowIndices: [1],
        targetControl: 'PH',
        highlightHint: '點 PH 或直接點門洞',
        actionPrompt: '門正在關門中！請點擊門板「紅外線感測 PH」鈕（或直接點擊上方自動門洞）模擬人員進入。',
        observePrompt: '觀察馬達零延時立即反轉開門且 BZ 恆響！即使門抵全開而活體未離，BZ 仍續響；活體離開且門全開後 BZ 才停響。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'PH', value: true, advanceMs: 600 },
          { action: 'SET_SWITCH', target: 'PH', value: false, advanceMs: 40 },
        ],
        fastForwardMs: 3600,
        isActionTriggered: (a, t, v) => a === 'SET_SWITCH' && t === 'PH' && v === true,
        isCompleted: (snap) =>
          snap.ls1Active &&
          !snap.controls.personPresent &&
          !snap.loads.BZ &&
          snap.loads.PL1,
        factoryWhy: {
          headline: '為什麼活體中途離開了，BZ 仍須響到門全開才停（捌 15）？',
          reason:
            '持續鳴響讓周圍人員清楚知道防夾安全迴路已被觸發且門正緊急退回全開安全位置，直到完全退開且光束暢通才解除警報。（2019 紅字考點：必須同時滿足「門抵 LS1 全開」且「活體已離 PH OFF」才可停響 BZ。）',
        },
      },
      {
        id: 'q5-u5-s2-th-pb3',
        title: '關門中 TH 跳脫 → 先按 PB3 消音再復歸 TH（玖 11）',
        rubricCaseId: '玖',
        rubricStepLabel: '項次 玖-9～11：過載立即開門、PB3 消音閃 PL4、中途復歸熄 PL4',
        rubricRowIndices: [0],
        targetControl: 'TH_TEST',
        highlightHint: '按 TH TRIP 模擬過載',
        actionPrompt: '點「自動演示」模擬「關門中 TH 跳脫立即開門 → 中途按 PB3 消音並讓 PL4 閃爍 → 復歸 TH 立即熄 PL4 且 BZ 不復響」。',
        observePrompt: '對照 玖 11 紅字：先按 PB3 消音再於開門中途復歸 TH，PL4 立即熄滅且 BZ 不復響，門續開至全開停轉。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'PRESS', target: 'PB2', advanceMs: 200 },
          { action: 'RELEASE', target: 'PB2', advanceMs: 1400 },
          { action: 'TRIP', target: 'TH', advanceMs: 400 },
          { action: 'PRESS', target: 'PB3', advanceMs: 160 },
          { action: 'RELEASE', target: 'PB3', advanceMs: 400 },
          { action: 'RESET', target: 'TH', advanceMs: 40 },
        ],
        fastForwardMs: 3600,
        isActionTriggered: (a, t) => a === 'TRIP' && t === 'TH',
        isCompleted: (snap) =>
          snap.ls1Active &&
          !snap.controls.thTripped &&
          !snap.loads.BZ &&
          !snap.loads.PL4 &&
          snap.loads.PL1,
        factoryWhy: {
          headline: '為什麼關門中過載反而要立即反轉開門至全開？',
          reason:
            '關門阻力劇增觸發過載往往代表門縫夾到異物或受困人員，因此故障安全策略是立刻退回全開位置釋放障礙並鎖定禁止再關門。（考點：區分 捌-11 未按 PB3 復歸 TH 續響 BZ 至全開，與 玖-11 先按 PB3 再復歸 TH 即刻熄 PL4 且 BZ 不復響。）',
        },
      },
    ],
  },

  // === 單元 6：§6.4 停轉 TH 跳脫與開機過載鎖定（拾） ===
  {
    id: 'q5-u6-boot-th',
    unitNumber: 6,
    shortTitle: '6 開機過載',
    title: '停轉 TH 跳脫與未復歸重啟鎖定（§6.4）',
    subtitle: '驗證開機過載全燈熄、BZ 1Hz 斷續響與復歸恢復',
    rubricIds: ['拾'],
    setupActions: [{ action: 'SET_SWITCH', target: 'DOOR_POS', value: 100, advanceMs: 200 }],
    steps: [
      {
        id: 'q5-u6-s1-stop-th',
        title: '馬達停轉時按 TH TRIP（驗證無作用）',
        rubricCaseId: '拾',
        rubricStepLabel: '項次 拾-1：停轉時 TH 跳脫不誤報',
        rubricRowIndices: [0],
        targetControl: 'TH_TEST',
        highlightHint: '停轉下按 TH TRIP',
        actionPrompt: '門全開馬達停轉中。請點擊右側下層獨立積熱電驛 TH 的紅色「TRIP」鈕。',
        observePrompt: '確認停轉下因外力跳脫 TH 時，PL1 仍維持亮起且 BZ 不鳴響（排除誤觸發）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH', advanceMs: 240 }],
        isActionTriggered: (a, t) => a === 'TRIP' && t === 'TH',
        isCompleted: (snap) => snap.controls.thTripped && snap.loads.PL1 && !snap.loads.BZ,
        factoryWhy: {
          headline: '為什麼一般階梯要串接 /S0 /S20 /S30 來區分停轉與運轉過載？',
          reason:
            '評審表明確規定停轉下誤觸 TH 不得響警報，但重送電自我檢查（§6.4）必須抓出未復歸的異常保護元件，因此透過步進狀態接點（/S0 /S20 /S30）明確分流停轉與運轉過載。',
        },
      },
      {
        id: 'q5-u6-s2-reboot-lock',
        title: 'TH 未復歸下切 NFB OFF → ON 重啟 PLC（§6.4）',
        rubricCaseId: '拾',
        rubricStepLabel: '項次 拾-2～4：§6.4 開機過載全燈熄＋BZ 1Hz 斷續',
        rubricRowIndices: [1],
        targetControl: 'NFB',
        highlightHint: 'NFB 斷電再送電',
        actionPrompt: '保持 TH 處於跳脫狀態，點擊右側 NFB 切斷（OFF）再重新送電（ON）。',
        observePrompt: '觀察重啟後門位保持 100%，但 PL1–PL4 所有指示燈全熄、BZ 轉為 1Hz 斷續響，按 PB1/PB2 均被封鎖！',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'NFB', value: false, advanceMs: 240 },
          { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 360 },
        ],
        isActionTriggered: (a, t) => a === 'SET_SWITCH' && t === 'NFB',
        isCompleted: (snap, mem) =>
          snap.controls.nfbOn &&
          snap.controls.thTripped &&
          !snap.loads.PL1 &&
          !snap.loads.PL2 &&
          !snap.loads.PL3 &&
          !snap.loads.PL4 &&
          Boolean(mem?.M[2]),
        factoryWhy: {
          headline: '為什麼 §6.4 要求開機過載時「全燈熄滅＋BZ 斷續響」？',
          reason:
            '以高辨識度的 1Hz 斷續聲搭配全燈熄滅，與運轉過載（BZ 恆響＋門燈亮）清楚區隔，提醒操作者在設備啟動前就必須先修復馬達保護迴路。（§6.4 考點：S0 轉移至 S20/S30 必串 /M2 避免誤亮 PL1/PL3。）',
        },
      },
      {
        id: 'q5-u6-s3-th-reset',
        title: '按下 TH 藍色 RST 鈕復歸恢復待機',
        rubricCaseId: '拾',
        rubricStepLabel: '項次 拾-5：TH 復歸解除開機過載鎖定',
        rubricRowIndices: [2],
        targetControl: 'TH_RESET',
        highlightHint: '按 TH 藍色 RST',
        actionPrompt: '請點擊右側積熱電驛 TH 的藍色「RST」復歸鈕。',
        observePrompt: '觀察 BZ 立即停止斷續響，系統自動進入全開待機點亮 PL1。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RESET', target: 'TH', advanceMs: 240 }],
        isActionTriggered: (a, t) => a === 'RESET' && t === 'TH',
        isCompleted: (snap) => !snap.controls.thTripped && !snap.loads.BZ && snap.loads.PL1,
        factoryWhy: {
          headline: '開機過載解除為什麼不需要再重啟 NFB？',
          reason:
            '開機過載 M2 屬於即時保護偵測（LD M8002 自保並串 /TH），一旦 TH 復歸確認線路與馬達正常，系統即可安全恢復待機，無須像 §6.5 (M50) 那樣重新斷電。',
        },
      },
    ],
  },

  // === 單元 7：§6.5 PLC 輸出確認雙情境（拾壹、拾貳） ===
  {
    id: 'q5-u7-output-confirm',
    unitNumber: 7,
    shortTitle: '7 輸出確認',
    title: 'PLC 輸出確認判斷與鎖定（§6.5 雙情境）',
    subtitle: '實測 CB2 斷開未同步與 MC1 強制吸合異常鎖定',
    rubricIds: ['拾壹', '拾貳'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'DOOR_POS', value: 100, advanceMs: 200 },
      { action: 'PRESS', target: 'PB2', advanceMs: 200 },
      { action: 'RELEASE', target: 'PB2', advanceMs: 600 },
    ],
    steps: [
      {
        id: 'q5-u7-s1-cb2-open',
        title: '關門中切斷 CB2（有輸出但 MC2 未吸合）',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹-3～4：CB2 斷開觸發全部 OFF 鎖定',
        rubricRowIndices: [0],
        targetControl: 'CB2',
        highlightHint: '切斷 CB2 模擬斷線',
        actionPrompt: 'MC2 正吸合關門中。請點擊右側上軌「CB2」切斷 MC2 線圈迴路。',
        observePrompt: '觀察 T50 經過 0.3 秒防彈跳確認 Y12≠X10 後，M50 立即鎖定使所有負載、指示燈與警報全部 OFF！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'CB2', advanceMs: 600 }],
        isActionTriggered: (a, t) =>
          (a === 'TRIP' || a === 'SET_SWITCH') && t === 'CB2',
        isCompleted: (snap, mem) =>
          !snap.controls.cb2On &&
          Boolean(mem?.M[50]) &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          !snap.loads.PL1 &&
          !snap.loads.PL2 &&
          !snap.loads.BZ,
        factoryWhy: {
          headline: '為什麼要用 0.3 秒計時器（T50 K3）再鎖定輸出確認？',
          reason:
            '實體電磁接觸器機械吸合／釋放需要約 20–50ms，加入 0.3s 確認視窗既可濾除正常切換瞬態，又能於接觸器燒毀或線路斷線時迅速鎖機保護。（§6.5 考點：關卡 1 必須將 MC1a-1 / MC2a-1 接回獨立 X 點。）',
        },
      },
      {
        id: 'q5-u7-s2-cb2-recover',
        title: '復歸 CB2 並重啟 NFB 解除鎖定',
        rubricCaseId: '拾壹',
        rubricStepLabel: '項次 拾壹-5：排除故障並 NFB 重啟復歸',
        rubricRowIndices: [1],
        targetControl: 'NFB',
        highlightHint: '合回 CB2 後重啟 NFB',
        actionPrompt: '請先點「CB2」合回 ON，再將「NFB」切 OFF → ON 重新送電（或按自動演示）。',
        observePrompt: '確認冷重啟清除 M50 後恢復正常待機，可重新操作開／關門。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'RESET', target: 'CB2', advanceMs: 100 },
          { action: 'SET_SWITCH', target: 'NFB', value: false, advanceMs: 200 },
          { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 240 },
        ],
        isActionTriggered: (a, t) => a === 'SET_SWITCH' && t === 'NFB',
        isCompleted: (snap, mem) =>
          snap.controls.cb2On && snap.controls.nfbOn && !Boolean(mem?.M[50]),
        factoryWhy: {
          headline: '為什麼 §6.5 故障不能用 PB3 解除而必須重啟 PLC？',
          reason:
            '輸出確認失效屬於控制迴路硬體異常（接觸器卡死或斷線），必須迫使維修人員斷電檢修並重新送電，防止帶病運轉；鎖定期間一般階梯（BZ、PL4、M0–M3）亦須全部串聯 /M50 封鎖。',
        },
      },
      {
        id: 'q5-u7-s3-force-mc1',
        title: '待機時押下 MC1 強制吸合桿（無輸出卻吸合）',
        rubricCaseId: '拾貳',
        rubricStepLabel: '項次 拾貳-1～3：接點熔黏強制吸合觸發全鎖 OFF',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (snap, mem) => (Boolean(mem?.M[50]) ? 0 : 1),
        targetControl: 'FORCE_MC1',
        highlightHint: '點 MC1 強制吸合',
        actionPrompt: '目前 PLC 無輸出。請點擊右側中軌 MC1 下方「⚡ 強制吸合 (§6.5)」撥片模擬接觸器接點熔黏。',
        observePrompt: '觀察 0.3 秒後再次觸發 M50 輸出確認鎖定，全部燈號與負載強制關閉（故障排除後 NFB 重啟即可復歸）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'FORCE_MC1', value: true, advanceMs: 520 },
          { action: 'SET_SWITCH', target: 'FORCE_MC1', value: false, advanceMs: 120 },
        ],
        isActionTriggered: (a, t) => t === 'FORCE_MC1',
        isCompleted: (snap, mem) =>
          Boolean(mem?.M[50]) &&
          !snap.loads.PL1 &&
          !snap.loads.PL2 &&
          !snap.loads.PL3 &&
          !snap.loads.BZ,
        factoryWhy: {
          headline: '為什麼要同時偵測「有輸出未吸」與「無輸出卻吸」？',
          reason:
            '前者抓出線圈斷線或 CB 跳脫，後者抓出主接點熔黏或外力卡死；利用 XOR 邏輯 (Y11≠X7 OR Y12≠X10) 搭配 T50 K3 與 M50 自保鎖定即可一網打盡雙向異常，即使僅短壓 0.5 秒鬆開亦維持鎖定至重啟。',
        },
      },
    ],
  },
];
