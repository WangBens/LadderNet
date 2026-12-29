import type { PhysicalActionType, Q2PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';
import type {
  FactoryWhyCard,
  OfficialRubricRow,
  TutorialPresetAction,
} from './q1ActionGuideData.js';

export type Q2GuideControlTarget =
  | 'VS'
  | 'AS'
  | 'NFB'
  | 'CB1'
  | 'CB2'
  | 'EMS'
  | 'COS2'
  | 'TH1_TEST'
  | 'TH1_RESET'
  | 'TH2_TEST'
  | 'TH2_RESET'
  | 'FORCE_MC1'
  | 'FORCE_MC2'
  | 'WATER_LOW'
  | 'WATER_MID'
  | 'WATER_HIGH'
  | 'HMI_PB1'
  | 'HMI_PB2'
  | 'HMI_COS1';

export interface Q2OfficialRubricItem {
  caseId: string;
  title: string;
  primaryChecksCount: number;
  secondaryWeight: number;
  otherDefectClause?: string;
  rows: OfficialRubricRow[];
}

export interface Q2TutorialStepSpec {
  id: string;
  title: string;
  rubricCaseId: string;
  rubricStepLabel: string;
  rubricRowIndices: number[];
  getActiveRubricRowIndex?: (
    snap: Q2PlantSnapshot,
    mem: PlcMemory | null,
  ) => number | null;
  otherDefectWarning?: string;
  targetControl: Q2GuideControlTarget | null;
  highlightHint?: string;
  actionPrompt: string;
  observePrompt: string;
  autoPauseBeforeAction: boolean;
  autoDemoActions: TutorialPresetAction[];
  fastForwardMs?: number;
  isActionTriggered?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => boolean;
  isCompleted: (snap: Q2PlantSnapshot, mem: PlcMemory | null) => boolean;
  factoryWhy: FactoryWhyCard;
}

export interface Q2TutorialUnitSpec {
  id: string;
  unitNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  rubricIds: string[];
  setupActions?: TutorialPresetAction[];
  steps: Q2TutorialStepSpec[];
}

export const Q2_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§7.1 緊急停止',
    severity: '主要缺點（0 容錯）',
    clause: '按 EMS 全部抽水機須立即停止且 EMS 燈亮紅；栓鎖解除後 EMS 燈亮綠始可恢復初始操作。',
  },
  {
    code: '§7.2 TH 未復歸閃爍',
    severity: '主要缺點（0 容錯）',
    clause: 'TH 未復歸下重啟 PLC 或解除 EMS 時，對應過載燈（PL3/PL4）須 1Hz 紅燈閃爍、BZ 停響，全復歸才恢復待機。',
  },
  {
    code: '§7.3 Fail-Safe NC',
    severity: '重大缺點（直接不合格）',
    clause: 'TH1、TH2、EMS 控制接點斷線時須等同跳脫或急停動作（強制使用常閉 b 接點）。',
  },
  {
    code: '§7.4 輸出確認鎖定',
    severity: '主要缺點（0 容錯）',
    clause: 'PLC 與 MC 狀態不同步（CB1/CB2 跳開或 MC 誤吸合）或未運轉馬達 TH 動作時，全負載 OFF、HMI 7 燈全綠、任何操作無效，僅 NFB OFF→ON 可復歸。',
  },
];

export const Q2_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<Q2OfficialRubricItem> = [
  {
    caseId: '一',
    title: '項次 一：受電初始待機狀態（全停、HMI 7 燈全綠）',
    primaryChecksCount: 2,
    secondaryWeight: 8,
    rows: [
      {
        order: '1',
        operation: 'NFB ON、水塔滿水、COS2=2（允許抽水）',
        steadyOn: 'HMI 7 燈全亮綠燈（未動作）',
        flashing: '無',
        timing: '即時',
        primaryMotors: 'MC1/MC2/BZ 全 OFF',
      },
    ],
  },
  {
    caseId: '二',
    title: '項次 二：自動交替抽水（COS1=1）與蓄水池缺水保護',
    primaryChecksCount: 10,
    secondaryWeight: 12,
    rows: [
      {
        order: '1',
        operation: 'COS1=1，水塔水位降至低水位（LS1D=ON）',
        steadyOn: 'PL1 紅、PL6 紅（缺水）',
        flashing: '無',
        timing: '即時',
        primaryMotors: '#1 抽水機啟動（AM 7.8A）',
      },
      {
        order: '2',
        operation: '蓄水池缺水（COS2=1）→ 再切回允許抽水（COS2=2）',
        steadyOn: '缺水時 PL5 紅；恢復時 PL5 綠',
        flashing: '無',
        timing: '即時',
        primaryMotors: '缺水立即停泵；恢復續抽',
      },
      {
        order: '3',
        operation: '抽至滿水（LS1U=OFF）→ 再次低水位（LS1D=ON）',
        steadyOn: '滿水 PL6 綠；第 2 次低水位 PL2 紅',
        flashing: '無',
        timing: '輪換交替',
        primaryMotors: '滿水停 #1 → 再次低水位改啟 #2',
      },
    ],
  },
  {
    caseId: '三',
    title: '項次 三：手動交替抽水（COS1=0）PB2 啟停輪換',
    primaryChecksCount: 8,
    secondaryWeight: 8,
    rows: [
      {
        order: '1',
        operation: 'COS1=0、水塔未滿水，第 1 次按放 HMI PB2',
        steadyOn: 'PL1 紅燈',
        flashing: '無',
        timing: '放開觸發',
        primaryMotors: '#1 抽水機啟動',
      },
      {
        order: '2',
        operation: '第 2 次按放 PB2 停 #1 → 第 3 次按放 PB2',
        steadyOn: '停 #1 轉綠 → 第 3 次 PL2 紅',
        flashing: '無',
        timing: '手動交替',
        primaryMotors: '停 #1 → 改啟動 #2（滿水自動停）',
      },
    ],
  },
  {
    caseId: '四',
    title: '項次 四：緊急抽水（COS1=2）雙機同步運轉',
    primaryChecksCount: 4,
    secondaryWeight: 6,
    rows: [
      {
        order: '1',
        operation: 'COS1=2、水塔低水位（LS1D=ON）→ 抽至滿水',
        steadyOn: 'PL1 + PL2 + PL6 同時紅燈',
        flashing: '無',
        timing: '滿水雙停',
        primaryMotors: '#1 與 #2 同時啟動（AM 15.6A）',
      },
    ],
  },
  {
    caseId: '五',
    title: '項次 五：單機過載自動換機 ＋ BZ 1Hz 響 10 秒自動停',
    primaryChecksCount: 4,
    secondaryWeight: 8,
    otherDefectClause: '§7.3 TH1/TH2 須為常閉（NC）斷線即跳脫接法。',
    rows: [
      {
        order: '1',
        operation: '#1 運轉中按下 TH1 跳脫（TEST）',
        steadyOn: 'PL2 紅、PL3 紅',
        flashing: 'BZ 1Hz 斷續響',
        timing: '0~10s',
        primaryMotors: '#1 立即停，#2 立即自動接手',
      },
      {
        order: '2',
        operation: '持續滿 10 秒後（T101 K100 到達）',
        steadyOn: 'PL2 紅、PL3 紅、BZ 停響',
        flashing: '無',
        timing: '10s+',
        primaryMotors: '#2 維持單機運轉',
      },
    ],
  },
  {
    caseId: '六',
    title: '項次 六：雙機過載全停 ＋ BZ 1Hz 持續響至按 PB1 消音',
    primaryChecksCount: 6,
    secondaryWeight: 8,
    rows: [
      {
        order: '1',
        operation: 'TH1 跳脫換 #2 運轉中，再按 TH2 跳脫',
        steadyOn: 'PL3 紅、PL4 紅',
        flashing: 'BZ 1Hz 持續斷續響（不於 10s 自動停）',
        timing: '持續至 PB1',
        primaryMotors: '#1 與 #2 立即全停',
      },
      {
        order: '2',
        operation: '按下 HMI PB1（警報 OFF）消音',
        steadyOn: 'PL3 紅、PL4 紅、BZ 立即停響',
        flashing: '無',
        timing: '即時',
        primaryMotors: '維持全停直至 TH1/TH2 全復歸',
      },
    ],
  },
  {
    caseId: '七',
    title: '項次 七：EMS 急停與 §7.2 TH 未復歸解除（1Hz 閃紅燈）',
    primaryChecksCount: 4,
    secondaryWeight: 8,
    otherDefectClause: '§7.2 TH 未復歸下解除 EMS 或重啟 PLC：對應過載燈 1Hz 閃紅、BZ 停響。',
    rows: [
      {
        order: '1',
        operation: 'TH1 過載運轉中按下 EMS 急停',
        steadyOn: 'EMS 燈紅、PL3 紅、BZ 停響',
        flashing: '無',
        timing: '即時',
        primaryMotors: '全部抽水機立即停機',
      },
      {
        order: '2',
        operation: '未復歸 TH1 下解除 EMS 栓鎖 → 再復歸 TH1',
        steadyOn: 'EMS 綠、BZ 停響',
        flashing: 'PL3 1Hz 紅燈閃爍（復歸 TH1 後轉綠）',
        timing: '持續至復歸',
        primaryMotors: '禁啟馬達，全 TH 復歸後恢復初始狀態',
      },
    ],
  },
  {
    caseId: '八',
    title: '項次 八：§7.4(1) PLC 輸出確認（CB1 跳開 / 強制吸合鎖定）',
    primaryChecksCount: 8,
    secondaryWeight: 10,
    otherDefectClause: '§7.4(1) 任何輸出確認異常持續 2s：全負載 OFF、全 7 燈亮綠、操作無效，僅 NFB 重開可復歸。',
    rows: [
      {
        order: '1',
        operation: '#1 運轉中跳開 CB1（PLC 有輸出但 MC1 未吸合）達 2 秒',
        steadyOn: 'HMI 7 燈全部亮綠燈',
        flashing: '無',
        timing: '2.0s 確認',
        primaryMotors: '全部負載與警報 OFF，操作無效',
      },
      {
        order: '2',
        operation: '復歸 CB1 後將 NFB 切 OFF 再切 ON 冷重啟',
        steadyOn: '恢復正常初始狀態',
        flashing: '無',
        timing: '重啟即復歸',
        primaryMotors: '恢復正常自動／手動／緊急操作',
      },
    ],
  },
  {
    caseId: '九',
    title: '項次 九：§7.4(2) 未運轉電動機 TH 動作鎖定',
    primaryChecksCount: 6,
    secondaryWeight: 6,
    otherDefectClause: '§7.4(2) 未運轉馬達 TH 動作屬異常訊號，立即全停全綠鎖定，僅 NFB 重開可復歸。',
    rows: [
      {
        order: '1',
        operation: '待機未運轉下按下 TH1 跳脫',
        steadyOn: 'HMI 7 燈全部亮綠燈（含 PL3 綠）',
        flashing: '無',
        timing: '即時鎖定',
        primaryMotors: '全負載 OFF，任何操作均無作用，需 NFB 重啟',
      },
    ],
  },
];

export const Q2_RUBRIC_BY_ID: Record<string, Q2OfficialRubricItem> = Object.fromEntries(
  Q2_OFFICIAL_RUBRIC_ITEMS.map((item) => [item.caseId, item]),
);

export const Q2_TUTORIAL_UNITS: ReadonlyArray<Q2TutorialUnitSpec> = [
  {
    id: 'q2-unit-1',
    unitNumber: 1,
    shortTitle: '送電與水塔液位',
    title: '單元 1：受電待機、電錶檢視與水塔雙球浮球',
    subtitle: '認識 HMI 7 燈綠紅配色原則與水塔雙球連桿（LS1U / LS1D）動作邏輯',
    rubricIds: ['一', '二'],
    steps: [
      {
        id: 'q2-u1-s1',
        title: '將水塔水位降至低水位，啟動自動交替 #1 抽水機',
        rubricCaseId: '二',
        rubricStepLabel: '項次 二 · 第 1 步（低水位自動啟動）',
        rubricRowIndices: [0],
        targetControl: 'WATER_LOW',
        highlightHint: '點此切換「低水位 缺水」',
        actionPrompt: '點擊水塔旁「低水位 缺水」按鈕，觀察 LS1D/LS1U、7 吋 HMI 與電流錶變化',
        observePrompt: '#1 抽水機啟動、AM 升至 7.8A，HMI 上 PL1 與 PL6（缺水）同步轉亮紅燈',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 240 }],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL' && value === 'LOW',
        isCompleted: (snap) => snap.loads.MC1 && !snap.loads.MC2,
        factoryWhy: {
          headline: '為什麼水塔要用「上、下雙球」而非單一浮球？',
          reason:
            '若只用單點浮球，水位在臨界點微幅晃動就會讓抽水機頻繁啟停（Chattering）燒毀馬達與接觸器；雙球遲滯區間（低水位啟動、滿水才停）能有效延長泵浦壽命。',
        },
      },
      {
        id: 'q2-u1-s2',
        title: '模擬水塔抽滿再降至低水位，驗證自動輪換至 #2 抽水機',
        rubricCaseId: '二',
        rubricStepLabel: '項次 二 · 第 3 步（自動交替輪換 #2）',
        rubricRowIndices: [2],
        targetControl: 'WATER_HIGH',
        highlightHint: '先點「高水位 滿水」停機',
        actionPrompt: '點擊「高水位 滿水」讓 #1 停機，或點擊自動演示觀察滿水停機後再次缺水自動輪換 #2',
        observePrompt: '滿水時 PL6 轉綠且 #1 停止；下次再遇低水位將自動改由 #2（PL2 紅）運轉',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'HIGH', advanceMs: 260 },
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 260 },
        ],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' && target === 'WATER_LEVEL' && value === 'HIGH',
        isCompleted: (snap) => !snap.loads.MC1 && (!snap.ls1uNotFull || snap.loads.MC2),
        factoryWhy: {
          headline: '為什麼兩台抽水機要設計「自動交替」？',
          reason:
            '大樓與工廠揚水系統若長期只運轉主泵、備泵閒置，會導致主泵軸承磨耗而備泵機械軸封卡死生鏽；每次抽水自動輪換可均攤運轉時數並即時驗證兩台皆正常。',
        },
      },
    ],
  },
  {
    id: 'q2-unit-2',
    unitNumber: 2,
    shortTitle: '三模式與蓄水池',
    title: '單元 2：HMI COS1 三種抽水模式與蓄水池缺水保護',
    subtitle: '實作蓄水池 COS2 缺水停機、手動 PB2 交替與緊急雙泵全力抽水',
    rubricIds: ['二', '三', '四'],
    steps: [
      {
        id: 'q2-u2-s1',
        title: '在 7 吋 HMI 上將 COS1 切至「2 緊急抽水」並模擬缺水',
        rubricCaseId: '四',
        rubricStepLabel: '項次 四（緊急抽水雙機同步）',
        rubricRowIndices: [0],
        targetControl: 'HMI_COS1',
        highlightHint: '點 HMI 旋鈕切至 2 緊急抽水',
        actionPrompt: '點擊 7 吋 HMI 畫面上的 COS1 旋鈕切至「2 緊急抽水」（本步驟會透過 M3→C0→CMP 切換）',
        observePrompt: '切換至緊急抽水後，點擊低水位（或自動演示）即可看到 #1/#2 雙機同步啟動、AM 達 15.6A',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'COS1', value: '2', advanceMs: 300 },
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 260 },
        ],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' && target === 'COS1' && value === '2',
        isCompleted: (snap, mem) =>
          Boolean(mem?.M[102]) && (snap.loads.MC1 && snap.loads.MC2 || snap.waterLevelPct >= 90),
        factoryWhy: {
          headline: '課本為什麼用 CMP K1 C0 M10 來設計三段開關？',
          reason:
            '三菱 FX 搭配人機介面時，單一觸發按鈕（M3）推動計數器 C0(0/1/2) 再以 CMP K1 C0 M10 一次解碼出 > / = / < 三互斥旗標（M10/M11/M12），節省通訊位址且天然互斥防衝突。',
        },
      },
      {
        id: 'q2-u2-s2',
        title: '將盤面蓄水池 COS2 切至「1 缺水」測試防乾燒保護',
        rubricCaseId: '二',
        rubricStepLabel: '項次 二 · 第 2 步（蓄水池缺水停泵）',
        rubricRowIndices: [1],
        targetControl: 'COS2',
        highlightHint: '點此切換 COS2 至「1 缺水」',
        actionPrompt: '將盤面上的 COS2 蓄水池開關切至「1 缺水」，觀察雙泵與 HMI PL5 狀態',
        observePrompt: '抽水機立即全部停止防空轉，HMI 上 PL5 立即轉紅燈並顯示「缺水」',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 200 },
          { action: 'SET_SWITCH', target: 'COS2', value: '1', advanceMs: 260 },
        ],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' && target === 'COS2' && value === '1',
        isCompleted: (snap) =>
          snap.controls.cos2Position === '1' && !snap.loads.MC1 && !snap.loads.MC2,
        factoryWhy: {
          headline: '為什麼蓄水池缺水優先權高於所有抽水模式？',
          reason:
            '離心式抽水機依賴水流冷卻軸封與泵室，無水空轉數十秒即會造成葉輪過熱變形與機械軸封燒毀，因此無論自動、手動或緊急模式皆強制由蓄水池液位互鎖停機。',
        },
      },
    ],
  },
  {
    id: 'q2-unit-3',
    unitNumber: 3,
    shortTitle: '單雙機過載警報',
    title: '單元 3：單機過載自動換機（10s 停響）vs 雙機過載持續響至 PB1',
    subtitle: '精準區分單機過載 10 秒自動停響與雙機過載 1Hz 持續響至 PB1 消音',
    rubricIds: ['五', '六'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'COS1', value: '1', advanceMs: 200 },
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 240 },
    ],
    steps: [
      {
        id: 'q2-u3-s1',
        title: '#1 運轉中按下 TH1 跳脫：自動換 #2 ＋ BZ 1Hz 響 10 秒自動停',
        rubricCaseId: '五',
        rubricStepLabel: '項次 五（單機過載自動換機與 10s 警報）',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (_snap, mem) => (mem?.T[101]?.done ? 1 : 0),
        otherDefectWarning: '官方 §7.3：TH1/TH2 必須接常閉 b 接點（NC），斷線即視同跳脫！',
        targetControl: 'TH1_TEST',
        highlightHint: '按 TH1 紅色 TEST 模擬過載',
        actionPrompt: '#1 正運轉中，請按右側鋁軌 TH1 的紅色「TEST」鈕（可用快轉鍵驗證 10 秒自動停響）',
        observePrompt: '#1 立即停機由 #2 接手、PL3 亮紅、BZ 1Hz 斷續響，滿 10 秒後 BZ 自動停響',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH1', advanceMs: 300 }],
        fastForwardMs: 10200,
        isActionTriggered: (action, target) => action === 'TRIP' && target === 'TH1',
        isCompleted: (snap, mem) =>
          snap.controls.th1Tripped && snap.loads.MC2 && Boolean(mem?.T[101]?.done),
        factoryWhy: {
          headline: '為什麼單機過載 BZ 10 秒會自動停，雙機過載卻不停？',
          reason:
            '單機過載時系統仍有備援機接手供水，屬次級警告，響 10 秒提醒並保留 PL3 紅燈即可避免夜間噪音擾民；雙機全跳則面臨斷水危機，須持續 1Hz 鳴響直到值班人員親按 PB1 確認。',
        },
      },
      {
        id: 'q2-u3-s2',
        title: '#2 接手運轉中再按 TH2 跳脫 → 按 HMI PB1（警報 OFF）消音',
        rubricCaseId: '六',
        rubricStepLabel: '項次 六（雙機過載 1Hz 持續警報與 PB1 消音）',
        rubricRowIndices: [0, 1],
        getActiveRubricRowIndex: (_snap, mem) => (mem?.S[103] ? 1 : 0),
        targetControl: 'TH2_TEST',
        highlightHint: '按 TH2 紅色 TEST 觸發雙機過載',
        actionPrompt: '先按 TH2「TEST」觸發雙機過載（BZ 持續 1Hz 響不停），再點 HMI 上「PB1」消音',
        observePrompt: '雙機過載全停且 PL3/PL4 紅燈、BZ 超過 10 秒仍持續 1Hz 鳴響，按 PB1 後立即停響',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'TRIP', target: 'TH2', advanceMs: 1200 },
          { action: 'PRESS', target: 'PB1', advanceMs: 160 },
          { action: 'RELEASE', target: 'PB1', advanceMs: 200 },
        ],
        isActionTriggered: (action, target) => action === 'TRIP' && target === 'TH2',
        isCompleted: (snap, mem) =>
          snap.controls.th1Tripped &&
          snap.controls.th2Tripped &&
          !snap.loads.MC1 &&
          !snap.loads.MC2 &&
          Boolean(mem?.S[103]),
        factoryWhy: {
          headline: '按 PB1 消音後為什麼不立刻重啟抽水機？',
          reason:
            'PB1 僅是「警報確認靜音（Acknowledge）」，馬達過載熱元件尚未冷卻或葉輪卡死原因未排除前，必須由現場人員檢查並手動復歸 TH1/TH2 才能恢復運轉。',
        },
      },
    ],
  },
  {
    id: 'q2-unit-4',
    unitNumber: 4,
    shortTitle: '急停與 §7.2 閃燈',
    title: '單元 4：EMS 急停與 §7.2 TH 未復歸解除（1Hz 紅燈閃爍）',
    subtitle: '體驗 TH1 未復歸下解除 EMS 時的未復歸紅閃警示與安全復歸流程',
    rubricIds: ['七'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 240 },
      { action: 'TRIP', target: 'TH1', advanceMs: 300 },
      { action: 'PRESS', target: 'EMS', advanceMs: 240 },
    ],
    steps: [
      {
        id: 'q2-u4-s1',
        title: '在 TH1 尚未復歸下解除 EMS 栓鎖，觀察 PL3 1Hz 閃紅燈',
        rubricCaseId: '七',
        rubricStepLabel: '項次 七 · 第 2 步（§7.2 TH 未復歸紅燈閃爍）',
        rubricRowIndices: [1],
        otherDefectWarning: '官方 §7.2：未復歸過載燈須以 1Hz 閃紅燈且 BZ 停響，不可啟動馬達。',
        targetControl: 'EMS',
        highlightHint: '點紅色蘑菇頭解除 EMS 栓鎖',
        actionPrompt: '目前 TH1 仍處於跳脫狀態，請點擊盤面紅色「EMS」按鈕解除急停栓鎖',
        observePrompt: 'EMS 指示燈轉綠、BZ 停響，但未復歸的 PL3 改以 1Hz 閃爍紅燈提醒檢查',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RELEASE', target: 'EMS', advanceMs: 400 }],
        isActionTriggered: (action, target) =>
          (action === 'RELEASE' || action === 'SET_SWITCH') && target === 'EMS',
        isCompleted: (snap, mem) => !snap.controls.emsLatched && Boolean(mem?.S[200]),
        factoryWhy: {
          headline: '為什麼解除急停時未復歸的 TH 要改用「閃紅燈且不響蜂鳴器」？',
          reason:
            '急停復歸或送電重開機當下操作員就在盤前，以 1Hz 閃爍明確區分「殘留未復歸故障」與「新發生的運轉中跳脫」，同時鎖定抽水機防意外暴衝。',
        },
      },
      {
        id: 'q2-u4-s2',
        title: '復歸 TH1 解除閃爍鎖定，恢復系統初始狀態',
        rubricCaseId: '七',
        rubricStepLabel: '項次 七 · 復歸恢復',
        rubricRowIndices: [1],
        targetControl: 'TH1_RESET',
        highlightHint: '按 TH1 藍色 RESET 復歸',
        actionPrompt: '點擊右側鋁軌 TH1 的藍色「RESET」鈕完成復歸',
        observePrompt: 'PL3 停止閃爍並亮回綠燈，系統安全退出 S200 回到正常運作',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RESET', target: 'TH1', advanceMs: 300 }],
        isActionTriggered: (action, target) => action === 'RESET' && target === 'TH1',
        isCompleted: (snap, mem) => !snap.controls.th1Tripped && !mem?.S[200],
        factoryWhy: {
          headline: '復歸所有異常才能退出鎖定（Fail-Safe 原則）',
          reason:
            '確認現場所有保護電驛皆人工檢查復位後，才允許恢復自動控制，這是工安標準中防止自動復歸傷人的核心規定。',
        },
      },
    ],
  },
  {
    id: 'q2-unit-5',
    unitNumber: 5,
    shortTitle: '§7.4 輸出確認鎖定',
    title: '單元 5：§7.4 輸出確認鎖定（CB1 斷線 ／ 強制吸合 → 重開 NFB）',
    subtitle: '實作第二題最高失分考點：接觸器回授不同步鎖定全停全綠，唯有 NFB 重開可復歸',
    rubricIds: ['八', '九'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW', advanceMs: 260 },
    ],
    steps: [
      {
        id: 'q2-u5-s1',
        title: '#1 運轉中跳開 CB1 測試輸出確認，持續 2 秒進入 §7.4 全綠鎖定',
        rubricCaseId: '八',
        rubricStepLabel: '項次 八 · 第 1 步（CB1 跳開 2 秒觸發 S300 鎖定）',
        rubricRowIndices: [0],
        otherDefectWarning: '官方 §7.4(1)：觸發鎖定後必須「全負載 OFF、HMI 7 燈全亮綠燈、任何操作均無作用」！',
        targetControl: 'CB1',
        highlightHint: '點 CB1 切換 OFF 切斷 MC1',
        actionPrompt: '#1 正運轉中，請將右側鋁軌「CB1」切至 OFF（模擬 PLC 有輸出但 MC1 未吸合）並觀察 2 秒',
        observePrompt: '2 秒確認超時後系統立即鎖定：MC1/MC2/BZ 全 OFF，HMI 7 顆燈全亮綠燈（含 PL6 轉綠）',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'CB1', advanceMs: 2300 }],
        fastForwardMs: 2400,
        isActionTriggered: (action, target) =>
          (action === 'TRIP' || action === 'SET_SWITCH') && target === 'CB1',
        isCompleted: (_snap, mem) => Boolean(mem?.S[300]),
        factoryWhy: {
          headline: '為什麼 PLC 輸出已經 ON 還要用 MC 常開輔點回授確認？',
          reason:
            '在無人機房中，若接觸器線圈燒毀、控制保險絲熔斷或接點熔著（PLC OFF 卻卡死 ON），PLC 本身若沒接回授根本無從得知；透過 2 秒閉迴路比對（Y vs MC-a）可即時切斷系統防止乾燒或溢水災害。',
        },
      },
      {
        id: 'q2-u5-s2',
        title: '排除 CB1 後將 NFB 切 OFF 再 ON 冷重啟復歸系統',
        rubricCaseId: '八',
        rubricStepLabel: '項次 八 · 第 2 步（§7.4(3) NFB OFF→ON 復歸）',
        rubricRowIndices: [1],
        targetControl: 'NFB',
        highlightHint: '先關再開 NFB 冷重啟',
        actionPrompt: '鎖定期間所有 HMI 操作皆無效！請先復歸 CB1，再將主斷路器 NFB 切 OFF 後重新切 ON',
        observePrompt: 'NFB 斷電時 HMI 真實黑屏斷電，重新送電後觸發 M8002 冷重啟並解除鎖定恢復正常',
        autoPauseBeforeAction: true,
        autoDemoActions: [
          { action: 'RESET', target: 'CB1', advanceMs: 120 },
          { action: 'SET_SWITCH', target: 'NFB', value: false, advanceMs: 260 },
          { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 360 },
        ],
        isActionTriggered: (action, target, value) =>
          action === 'SET_SWITCH' && target === 'NFB' && value === false,
        isCompleted: (snap, mem) => snap.controls.nfbOn && !mem?.S[300],
        factoryWhy: {
          headline: '為什麼 §7.4 故障鎖定必須強制斷電重開（NFB OFF→ON）才能復歸？',
          reason:
            '接觸器熔著或回授失效屬於嚴重硬體事故，不允許在遠端 HMI 上隨意按復歸繼續試運轉；強制到配電盤切斷主電源檢修後重新送電，才能確保設備與維修人員安全。',
        },
      },
    ],
  },
];
