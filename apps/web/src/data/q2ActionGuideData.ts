import type { Q2PlantSnapshot } from '@laddernet/core-plant';
import type {
  GenericOfficialRubricItem,
  GenericTutorialUnitSpec,
} from '../questions/types.js';

export const Q2_OTHER_DEFECT_RULES: ReadonlyArray<{
  code: string;
  severity: '重大缺點（直接不合格）' | '主要缺點（0 容錯）';
  clause: string;
}> = [
  {
    code: '§7.1',
    severity: '主要缺點（0 容錯）',
    clause: '按 EMS 立即停泵消音，EMS 指示燈亮紅「動作」；解除後轉綠「未動作」始可恢復操作。',
  },
  {
    code: '§7.2',
    severity: '主要缺點（0 容錯）',
    clause: 'TH 未復歸下解除 EMS 或重啟 PLC 時，對應過載燈須以 1Hz 閃紅燈且 BZ 停響，全復歸才恢復。',
  },
  {
    code: '§7.3',
    severity: '主要缺點（0 容錯）',
    clause: 'TH1、TH2 與 EMS 控制接點斷線時必須等同跳脫／急停動作（強制採用 NC b 接點）。',
  },
  {
    code: '§7.4',
    severity: '重大缺點（直接不合格）',
    clause: '輸出確認異常（Y 與 MC 輔點不同步逾 2 秒）或未運轉 TH 跳脫時，須全負載 OFF、全 7 燈亮綠燈並鎖定至 NFB OFF→ON。',
  },
];

export const Q2_OFFICIAL_RUBRIC_ITEMS: ReadonlyArray<GenericOfficialRubricItem> = [
  {
    caseId: '一',
    title: '項次 一：受電初始待機狀態',
    primaryChecksCount: 2,
    secondaryWeight: 8,
    rows: [
      { order: '1', operation: 'NFB ON、水塔滿水、COS2=2', steadyOn: 'HMI 7 燈全綠', flashing: '無', timing: '即時', primaryMotors: 'MC1/MC2 OFF' },
    ],
  },
  {
    caseId: '二',
    title: '項次 二：自動交替抽水（COS1=1）與蓄水池缺水保護',
    primaryChecksCount: 10,
    secondaryWeight: 12,
    rows: [
      { order: '1', operation: '水塔降至低水位 (LS1D=ON)', steadyOn: 'PL1 紅、PL6 紅', flashing: '無', timing: '即時', primaryMotors: 'M1 ON' },
      { order: '2', operation: 'COS2 切至 1（蓄水池缺水）', steadyOn: 'PL5 紅「缺水」', flashing: '無', timing: '即時', primaryMotors: '全停' },
      { order: '3', operation: '水塔滿水後下次低水位', steadyOn: 'PL2 紅、PL6 紅', flashing: '無', timing: '輪換', primaryMotors: 'M2 ON' },
    ],
  },
  {
    caseId: '三',
    title: '項次 三：手動交替抽水（COS1=0）',
    primaryChecksCount: 8,
    secondaryWeight: 8,
    rows: [
      { order: '1', operation: 'COS1=0、未滿水按放 PB2', steadyOn: 'PL1 紅', flashing: '無', timing: '單次觸發', primaryMotors: 'M1 ON' },
      { order: '2', operation: '再按放 PB2 停止，第 3 次輪換 #2', steadyOn: 'PL2 紅', flashing: '無', timing: '交替', primaryMotors: 'M2 ON' },
    ],
  },
  {
    caseId: '四',
    title: '項次 四：緊急抽水（COS1=2）',
    primaryChecksCount: 4,
    secondaryWeight: 6,
    rows: [
      { order: '1', operation: 'COS1=2 且低水位 (LS1D=ON)', steadyOn: 'PL1、PL2、PL6 紅', flashing: '無', timing: '即時', primaryMotors: 'M1+M2 同開' },
    ],
  },
  {
    caseId: '五',
    title: '項次 五：單機過載換機與 10 秒警報',
    primaryChecksCount: 4,
    secondaryWeight: 8,
    rows: [
      { order: '1', operation: 'M1 運轉中 TH1 跳脫', steadyOn: 'PL2、PL3 紅', flashing: 'BZ 1Hz', timing: '響 10 秒', primaryMotors: 'M1 停→M2 開' },
      { order: '2', operation: '10 秒後', steadyOn: 'PL2、PL3 紅', flashing: 'BZ 自動停響', timing: '10s 滿', primaryMotors: 'M2 續跑' },
    ],
  },
  {
    caseId: '六',
    title: '項次 六：雙機過載全停與持續 1Hz 警報',
    primaryChecksCount: 6,
    secondaryWeight: 8,
    rows: [
      { order: '1', operation: 'TH1 + TH2 均跳脫', steadyOn: 'PL3、PL4 紅', flashing: 'BZ 1Hz 持續', timing: '不自動停', primaryMotors: '全停' },
      { order: '2', operation: '按 HMI PB1（警報 OFF）', steadyOn: 'PL3、PL4 紅', flashing: 'BZ 停響', timing: '即時', primaryMotors: '全停鎖定' },
    ],
  },
  {
    caseId: '七',
    title: '項次 七：EMS 急停與 §7.2 未復歸閃紅燈',
    primaryChecksCount: 4,
    secondaryWeight: 8,
    otherDefectClause: '§7.1 / §7.2：TH 未復歸下解除 EMS 或重啟 PLC 時，過載燈 1Hz 閃紅燈且 BZ 停響。',
    rows: [
      { order: '1', operation: 'TH1 跳脫後按 EMS', steadyOn: 'EMS 紅、PL3 紅', flashing: 'BZ 停', timing: '即時', primaryMotors: '全停' },
      { order: '2', operation: '解除 EMS（TH1 仍未復歸）', steadyOn: 'EMS 綠', flashing: 'PL3 1Hz 紅閃', timing: '至 TH 復歸', primaryMotors: '禁止啟動' },
    ],
  },
  {
    caseId: '八',
    title: '項次 八：§7.4(1) 輸出確認異常鎖定',
    primaryChecksCount: 6,
    secondaryWeight: 10,
    otherDefectClause: '§7.4(1)：PLC 輸出與 MC 輔點不同步逾 2 秒，全負載 OFF、HMI 7 燈全綠且鎖定至 NFB OFF→ON。',
    rows: [
      { order: '1', operation: 'Y1 ON 時跳開 CB1 逾 2 秒', steadyOn: 'HMI 7 燈全綠', flashing: '無', timing: '2.0s', primaryMotors: '全停鎖定' },
      { order: '2', operation: '排除後 NFB OFF→ON 冷重啟', steadyOn: '恢復待機全綠', flashing: '無', timing: '即時', primaryMotors: '恢復正常' },
    ],
  },
  {
    caseId: '九',
    title: '項次 九：§7.4(2) 未運轉電動機 TH 動作鎖定',
    primaryChecksCount: 4,
    secondaryWeight: 6,
    otherDefectClause: '§7.4(2)：未運轉時 TH 動作立即鎖定全綠燈（含 PL3/PL4 綠燈），任何操作均無作用。',
    rows: [
      { order: '1', operation: '待機中直接跳脫 TH1', steadyOn: 'HMI 7 燈全綠', flashing: '無', timing: '即時', primaryMotors: '全停鎖定' },
    ],
  },
];

export const Q2_RUBRIC_BY_ID: Readonly<Record<string, GenericOfficialRubricItem>> =
  Object.fromEntries(Q2_OFFICIAL_RUBRIC_ITEMS.map((i) => [i.caseId, i]));

export const Q2_TUTORIAL_UNITS: ReadonlyArray<GenericTutorialUnitSpec<Q2PlantSnapshot>> = [
  {
    id: 'q2-u1',
    unitNumber: 1,
    shortTitle: '送電與水位',
    title: '單元一：受電待機、電錶與雙球浮球液位',
    subtitle: '確認 HMI 7 燈全綠與低水位觸發自動啟動 #1',
    rubricIds: ['一', '二'],
    steps: [
      {
        id: 'q2-u1-s1',
        title: '切換水塔至低水位（缺水）',
        rubricCaseId: '二',
        rubricStepLabel: '項次 二-1',
        rubricRowIndices: [0],
        targetControl: 'WATER_LOW',
        highlightHint: '點「低水位 缺水」',
        actionPrompt: '點擊水塔旁的「低水位 缺水」按鈕，觸發 LS1D 與 LS1U。',
        observePrompt: '觀察 #1 抽水機啟動、水流動畫開始、AM 電流表升至 7.8A，且 7 吋 HMI 的 PL1/PL6 轉紅燈。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW' }],
        isActionTriggered: (_a, target, value) =>
          target === 'WATER_LEVEL' && value === 'LOW',
        isCompleted: (snap) => snap.pumps.M1.running && snap.ls1dLow,
        factoryWhy: {
          headline: '為何水塔要用「雙球連桿浮球（LS1U + LS1D）」？',
          reason:
            '避免單一浮球在臨界水位頻繁震盪造成馬達每秒反覆啟停燒毀：降至下球（LS1D）才抽水，一直抽滿到上球（LS1U）才停機，形成穩定的遲滯控制區間。',
        },
      },
      {
        id: 'q2-u1-s2',
        title: '模擬蓄水池缺水保護（COS2=1）',
        rubricCaseId: '二',
        rubricStepLabel: '項次 二-2',
        rubricRowIndices: [1],
        targetControl: 'COS2',
        highlightHint: '切至「1 缺水」',
        actionPrompt: '將盤面右下角的 COS2（蓄水池浮球）切至「1 缺水」。',
        observePrompt: '觀察 #1 立即停泵保護（AM 歸 0.0A），且 7 吋 HMI 的 PL5 立即亮紅燈「缺水」。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS2', value: '1' }],
        isActionTriggered: (_a, target) => target === 'COS2',
        isCompleted: (snap) => snap.controls.cos2Position === '1' && !snap.pumps.M1.running,
        factoryWhy: {
          headline: '為何蓄水池缺水要最高優先停泵？',
          reason:
            '抽水機若在無水源狀態下空轉，軸封與葉輪會在數分鐘內過熱損壞，因此 COS2=1 必須強制切斷所有抽水模式並點亮 PL5 紅燈警示。',
        },
      },
    ],
  },
  {
    id: 'q2-u2',
    unitNumber: 2,
    shortTitle: '三模式交替',
    title: '單元二：COS1 三模式（自動 / 手動 / 緊急雙泵）',
    subtitle: '體驗 7 吋 HMI 切換 COS1（CMP K1 C0 M10）控制三種抽水策略',
    rubricIds: ['三', '四'],
    setupActions: [{ action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW' }],
    steps: [
      {
        id: 'q2-u2-s1',
        title: '在 HMI 將 COS1 切至「2 緊急抽水」',
        rubricCaseId: '四',
        rubricStepLabel: '項次 四-1',
        rubricRowIndices: [0],
        targetControl: 'HMI_COS1',
        highlightHint: '點 HMI 旋鈕切至 2',
        actionPrompt: '直接在盤面 7 吋 HMI 觸控螢幕點擊 COS1，切換到「2 緊急抽水」。',
        observePrompt: '觀察 #1 與 #2 兩部抽水機同步啟動、PL1/PL2 皆亮紅燈、AM 電流表倍增至 15.6A！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'SET_SWITCH', target: 'COS1', value: '2' }],
        isActionTriggered: (_a, target, value) => target === 'COS1' && value === '2',
        isCompleted: (snap) => snap.pumps.M1.running && snap.pumps.M2.running,
        factoryWhy: {
          headline: '為何課本 COS1 要透過「脈衝 + C0 + CMP K1 C0 M10」？',
          reason:
            '節省 HMI 寫入點數並示範三菱比較指令 FNC 10：單一按鈕脈波驅動 C0（0→1→2 循環），再用 CMP 同時輸出 M10(>)、M11(=)、M12(<) 互斥狀態，保證三模式絕不衝突。',
        },
      },
    ],
  },
  {
    id: 'q2-u3',
    unitNumber: 3,
    shortTitle: '過載與警報',
    title: '單元三：單機過載 10s 自動停 vs 雙機持續鳴響至 PB1',
    subtitle: '區分單機換機與雙機過載警報的官方關鍵差異',
    rubricIds: ['五', '六'],
    setupActions: [{ action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW' }],
    steps: [
      {
        id: 'q2-u3-s1',
        title: '跳脫 #1 積熱電驛 TH1（單機過載）',
        rubricCaseId: '五',
        rubricStepLabel: '項次 五-1',
        rubricRowIndices: [0, 1],
        targetControl: 'TH1_TEST',
        highlightHint: '按 TH1 TEST',
        actionPrompt: '點擊右側 DIN 鋁軌 TH1 的紅色「TEST」按鈕模擬 #1 過載。',
        observePrompt: '觀察 #1 立刻停機並自動切換 #2 接手，PL3 紅燈、BZ 以 1Hz 斷續響（10 秒後自動停響）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH1' }],
        isActionTriggered: (_a, target) => target === 'TH1',
        isCompleted: (snap) => snap.controls.th1Tripped && snap.pumps.M2.running,
        factoryWhy: {
          headline: '為何單機過載要「立刻換機」？',
          reason:
            '大樓供水不可因單台泵浦故障而中斷，雙泵一用一備設計確保 #1 跳脫時 #2 立即補位，BZ 響 10 秒提醒巡檢後自動靜音避免長期噪音擾民。',
        },
      },
      {
        id: 'q2-u3-s2',
        title: '再跳脫 TH2（雙機過載持續 1Hz 響）',
        rubricCaseId: '六',
        rubricStepLabel: '項次 六-1',
        rubricRowIndices: [0],
        targetControl: 'TH2_TEST',
        highlightHint: '按 TH2 TEST',
        actionPrompt: '再點擊 TH2 紅色「TEST」按鈕觸發雙機同時過載。',
        observePrompt: '觀察兩台泵浦全停、PL3/PL4 皆紅燈，且 BZ 改為「持續 1Hz 斷續響」（不於 10 秒自動停響）。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'TH2' }],
        isActionTriggered: (_a, target) => target === 'TH2',
        isCompleted: (snap) => snap.controls.th1Tripped && snap.controls.th2Tripped,
        factoryWhy: {
          headline: '為何雙機過載「不自動停響」？',
          reason:
            '兩台備援全數失效代表整棟建築即將斷水，屬最高等級故障，必須持續以 1Hz 斷續聲響強制要求現場人員親手按 PB1（警報 OFF）確認知悉。',
        },
      },
      {
        id: 'q2-u3-s3',
        title: '按 HMI PB1（警報 OFF）消音',
        rubricCaseId: '六',
        rubricStepLabel: '項次 六-2',
        rubricRowIndices: [1],
        targetControl: 'HMI_PB1',
        highlightHint: '點 HMI「PB1」',
        actionPrompt: '在 7 吋 HMI 觸控螢幕上按下「PB1（警報 OFF）」按鈕。',
        observePrompt: '觀察 BZ 立刻停響，但雙泵仍維持停機、PL3/PL4 紅燈持續警示至雙 TH 復歸。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'PRESS', target: 'PB1', advanceMs: 120 }],
        isActionTriggered: (_a, target) => target === 'PB1',
        isCompleted: (snap) => !snap.loads.BZ,
        factoryWhy: {
          headline: '為何消音後不可自動復抽？',
          reason:
            '按 PB1 僅代表人員「已聽到警報並靜音」，硬體過載尚未排除；必須親至盤內排除故障並按下 TH1/TH2 藍色 RESET 復歸後才能恢復供水。',
        },
      },
    ],
  },
  {
    id: 'q2-u4',
    unitNumber: 4,
    shortTitle: '急停與§7.2',
    title: '單元四：EMS 急停與 TH 未復歸閃紅燈',
    subtitle: '驗證 §7.1–§7.2 在故障未排除時解除急停的防誤動作設計',
    rubricIds: ['七'],
    setupActions: [
      { action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW' },
      { action: 'TRIP', target: 'TH1', advanceMs: 260 },
      { action: 'PRESS', target: 'EMS', advanceMs: 200 },
    ],
    steps: [
      {
        id: 'q2-u4-s1',
        title: '在 TH1 未復歸時解除 EMS',
        rubricCaseId: '七',
        rubricStepLabel: '項次 七-2',
        rubricRowIndices: [1],
        otherDefectWarning: '§7.2：未復歸過載燈必須 1Hz 閃紅燈且 BZ 停響，禁止抽水機啟動。',
        targetControl: 'EMS',
        highlightHint: '點擊解除 EMS',
        actionPrompt: '此時 TH1 仍處於跳脫狀態，點擊盤面紅色蘑菇頭「EMS」解除栓鎖。',
        observePrompt: '觀察 EMS 燈轉綠、BZ 保持安靜，而 HMI 的 PL3 以 1Hz 紅燈閃爍警示「尚有未復歸的 TH」。',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'RELEASE', target: 'EMS' }],
        isActionTriggered: (_a, target) => target === 'EMS' || target === 'EMO',
        isCompleted: (snap) => !snap.controls.emsLatched && snap.controls.th1Tripped,
        factoryWhy: {
          headline: '為何解除急停時若 TH 未復歸要「閃紅燈且不響 BZ」？',
          reason:
            '讓維修員清楚辨識「不是系統當機，而是積熱電驛還未按 RESET」，避免盲目重送啟動或被持續蜂鳴器干擾維修判斷。',
        },
      },
    ],
  },
  {
    id: 'q2-u5',
    unitNumber: 5,
    shortTitle: '§7.4 輸出確認',
    title: '單元五：§7.4 輸出確認異常鎖定與冷重啟復歸',
    subtitle: '實測 CB1 斷開模擬接觸器未吸合，驗證全綠燈鎖定與 NFB 重開',
    rubricIds: ['八', '九'],
    setupActions: [{ action: 'SET_SWITCH', target: 'WATER_LEVEL', value: 'LOW' }],
    steps: [
      {
        id: 'q2-u5-s1',
        title: '跳開 CB1 測試輸出確認（2 秒鎖定）',
        rubricCaseId: '八',
        rubricStepLabel: '項次 八-1',
        rubricRowIndices: [0],
        otherDefectWarning: '§7.4(1)：PLC 有輸出但 MC 未吸合逾 2 秒，必須所有負載 OFF、HMI 7 燈全綠且鎖定。',
        targetControl: 'CB1',
        highlightHint: '點擊跳開 CB1',
        actionPrompt: '點擊右側 DIN 鋁軌上的「CB1」模擬控制線路斷線（Y1 ON 但 MC1 未吸合）。',
        observePrompt: '等待 2 秒確認時間（T99 K20），所有負載立即 OFF 且 HMI 全部 7 顆指示燈亮綠燈鎖定！',
        autoPauseBeforeAction: true,
        autoDemoActions: [{ action: 'TRIP', target: 'CB1' }],
        fastForwardMs: 2400,
        isActionTriggered: (_a, target) => target === 'CB1',
        isCompleted: (snap) => !snap.controls.cb1On && !snap.pumps.M1.running && !snap.pumps.M2.running,
        factoryWhy: {
          headline: '為何 PLC 要多接 MC1-a / MC2-a 回授做「輸出確認」？',
          reason:
            '真實工廠可能發生接觸器線圈燒毀（有輸出沒吸合）或接點熔著黏死（沒輸出卻持續運轉），比對 Y 與 MC-a 超過 2 秒即觸發最高級全鎖定保護，防止火災或乾燒。',
        },
      },
      {
        id: 'q2-u5-s2',
        title: '復歸 CB1 並將 NFB 切斷重開（冷重啟）',
        rubricCaseId: '八',
        rubricStepLabel: '項次 八-2',
        rubricRowIndices: [1],
        targetControl: 'NFB',
        highlightHint: '切換 NFB OFF→ON',
        actionPrompt: '先點回 CB1 閉合，再將主電源「NFB」切至 OFF 後重新送電 ON。',
        observePrompt: 'PLC 重新觸發 M8002 冷重啟，解除 S300 故障鎖定並恢復正常自動抽水！',
        autoPauseBeforeAction: false,
        autoDemoActions: [
          { action: 'RESET', target: 'CB1' },
          { action: 'SET_SWITCH', target: 'NFB', value: false, advanceMs: 120 },
          { action: 'SET_SWITCH', target: 'NFB', value: true, advanceMs: 200 },
        ],
        isActionTriggered: (_a, target, value) => target === 'NFB' && value === true,
        isCompleted: (snap) => snap.controls.nfbOn && snap.controls.cb1On,
        factoryWhy: {
          headline: '為何 §7.4 強制要求「重開電源（NFB OFF→ON）」才能解除鎖定？',
          reason:
            '輸出確認故障代表硬體接點或配線異常，不允許操作員在觸控面板隨手按一顆鍵就恢復運轉，必須斷電檢修後重新送電確認安全。',
        },
      },
    ],
  },
];
