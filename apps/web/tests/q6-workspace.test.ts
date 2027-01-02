import { validateWiringStage } from '@laddernet/core-grader';
import { extractIoMapping, type Netlist } from '@laddernet/core-wiring';
import {
  q6GoldenNetlistNpn,
  q6GoldenNetlistPnp,
  q6TestbenchSuite,
} from '@laddernet/questions';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  resolveConfirmModalEnterAction,
  resolveConfirmModalKeyAction,
} from '../src/components/ConfirmModal.js';
import { lookupQ6RagRule } from '../src/data/q6KnowledgeBase.js';
import { loadQuestionUi } from '../src/questions/registry.js';
import {
  createQ6BaseNodes,
  createQ6NodesForComponent,
  Q6_COMPONENT_CATALOG,
} from '../src/store/q6WiringCatalog.js';
import {
  createEmptyExamNetlist,
  useWiringStore,
} from '../src/store/useWorkspaceStore.js';
import {
  getLobbyProgressSummary,
  loadWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  type PersistedWorkspaceV1,
  type StorageLike,
} from '../src/store/workspacePersistence.js';
import { classifyWiringAuditResult } from '../src/utils/auditPresentation.js';
import { buildDeviceCommentMap } from '../src/utils/deviceComments.js';
import {
  getCandidateComponentLabel,
  translateFailCode,
} from '../src/utils/graderPresentation.js';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Phase 8.2: Q6 Registration, 4-Unit 107-Pin 1:1 Match, PNP/NPN Switch & Persistence, 3-State Audit & Comments', () => {
  beforeAll(async () => {
    await loadQuestionUi('q5');
    await loadQuestionUi('q6');
  });

  it('registers Q6 with 4 stages, no HMI, no external PSU, SMC+INV permanent units and 100% matched 107 pin IDs on PNP & NPN', async () => {
    const q6Ui = await loadQuestionUi('q6');
    expect(q6Ui.hasHmi).toBe(false);
    expect(q6Ui.builtinHmi).toBeUndefined();
    expect(q6Ui.hasExternalPsu).toBe(false);
    expect(q6Ui.hasSmcStarter).toBe(true);
    expect(q6Ui.hasInverter).toBe(true);
    expect(q6Ui.supportsPlcInputTypeSwitch).toBe(true);
    expect(q6Ui.dcComGroups).toEqual(['COM4']);
    expect(q6Ui.hasTraditionalDemo).toBe(false);
    expect(q6Ui.plcModel).toBe('FX3U_32MR');
    expect(q6Ui.stageWiringCheckCount).toBe(10);
    expect(q6Ui.functionalCaseCountLabel).toBe('7 大項');

    // 確認 4 座常駐主體 + 22 顆現場元件與 PNP/NPN 雙黃金網表全部 107 節點 1:1 對應
    const generatedIds = new Set<string>(createQ6BaseNodes().map((n) => n.id));
    for (const item of Q6_COMPONENT_CATALOG) {
      for (const n of createQ6NodesForComponent(item.id, item.goldenContactType, 'PNP')) {
        generatedIds.add(n.id);
      }
    }
    expect(Q6_COMPONENT_CATALOG.length).toBe(22);
    for (const goldenNet of [q6GoldenNetlistPnp, q6GoldenNetlistNpn]) {
      const goldenIds = new Set(goldenNet.nodes.map((n) => n.id));
      expect(generatedIds.size).toBe(goldenIds.size);
      for (const id of goldenIds) {
        expect(generatedIds.has(id), `遺漏節點 ${id}`).toBe(true);
      }
    }
  });

  it('Detail #2: classifies blank Q6 canvas (S/S UNWIRED) as calm pending, while S/S opposite to selected PNP/NPN, OL 1a or INV AC mix classify as red error', () => {
    const emptyNet = createEmptyExamNetlist('q6');
    const emptyAudit = validateWiringStage(emptyNet, 'q6', { plcInputType: 'PNP' });
    const emptySummary = classifyWiringAuditResult(
      emptyAudit,
      emptyNet,
      extractIoMapping(emptyNet),
      true,
      'PNP',
    );
    expect(emptySummary.passCount).toBe(1);
    expect(emptySummary.errorCount).toBe(0);
    expect(emptySummary.pendingCount).toBe(9);
    expect(emptySummary.overallState).toBe('pending');
    expect(
      emptySummary.checks.find((c) => c.item.id === 'CHECK_Q6_SS_POLARITY')?.severity,
    ).toBe('pending');

    // 1. 選 PNP 模式卻把 S/S 接至 +24V（NPN 漏型）→ CHECK_Q6_SS_POLARITY 必為紅燈 error
    const wrongSsNet: Netlist = JSON.parse(JSON.stringify(emptyNet)) as Netlist;
    wrongSsNet.edges.push(
      { id: 'e_l', from: 'pwr_ac_l', to: 'plc_ac_l', wireColor: 'AC_YELLOW' },
      { id: 'e_n', from: 'pwr_ac_n', to: 'plc_ac_n', wireColor: 'AC_YELLOW' },
      { id: 'e_ss_bad', from: 'pwr_24v', to: 'plc_ss', wireColor: 'DC_BLUE' },
    );
    const wrongSsAudit = validateWiringStage(wrongSsNet, 'q6', { plcInputType: 'PNP' });
    const wrongSsSummary = classifyWiringAuditResult(
      wrongSsAudit,
      wrongSsNet,
      extractIoMapping(wrongSsNet),
      true,
      'PNP',
    );
    expect(wrongSsSummary.overallState).toBe('error');
    expect(
      wrongSsSummary.checks.find((c) => c.item.id === 'CHECK_Q6_SS_POLARITY')?.severity,
    ).toBe('error');

    // 2. INV COM4 誤接 AC 220V → 必判紅燈 error
    const invAcMixNet: Netlist = JSON.parse(JSON.stringify(q6GoldenNetlistPnp)) as Netlist;
    invAcMixNet.edges.push({
      id: 'e_bad_com4_ac',
      from: 'plc_ac_l',
      to: 'plc_com4',
      wireColor: 'AC_YELLOW',
    });
    const invAcAudit = validateWiringStage(invAcMixNet, 'q6', { plcInputType: 'PNP' });
    const invAcSummary = classifyWiringAuditResult(
      invAcAudit,
      invAcMixNet,
      extractIoMapping(invAcMixNet),
      true,
      'PNP',
    );
    expect(invAcSummary.overallState).toBe('error');
    expect(
      invAcSummary.checks.find((c) => c.item.id === 'CHECK_NO_SHORT_OR_CONFLICT')?.severity,
    ).toBe('error');
  });

  it('switches PNP ↔ NPN via useWiringStore (keep wires vs load golden), toggles SMC_OL 1b↔1a, and persists q6PlcInputType independently', () => {
    const store = useWiringStore.getState();
    store.setActiveQuestion('q6');
    expect(useWiringStore.getState().q6PlcInputType).toBe('PNP');

    // 1. 切換為 NPN 並載入 NPN 示範接線 → 10/10 通過
    useWiringStore.getState().setQ6PlcInputType('NPN', { loadGolden: true });
    expect(useWiringStore.getState().q6PlcInputType).toBe('NPN');
    const npnAudit = useWiringStore.getState().runWiringAudit();
    expect(npnAudit.passed).toBe(true);
    expect(npnAudit.passedCount).toBe(10);

    // 2. 僅切換回 PNP 並保留既有 NPN 導線 → 所有 PXS1–6 翻成 PNP，立即檢出極性衝突紅錯
    useWiringStore.getState().setQ6PlcInputType('PNP', { loadGolden: false });
    const afterKeepState = useWiringStore.getState();
    expect(afterKeepState.q6PlcInputType).toBe('PNP');
    expect(
      afterKeepState.netlist.nodes
        .filter((n) => n.type === 'PROX_OUT')
        .every((n) => n.sensorPolarity === 'PNP'),
    ).toBe(true);
    expect(afterKeepState.wiringStagePassed).toBe(false);
    expect(afterKeepState.wiringAuditResult).not.toBeNull();
    const mismatchPresentation = classifyWiringAuditResult(
      afterKeepState.wiringAuditResult!,
      afterKeepState.netlist,
      extractIoMapping(afterKeepState.netlist),
      true,
      'PNP',
    );
    expect(mismatchPresentation.overallState).toBe('error');
    expect(
      mismatchPresentation.checks.find((c) => c.item.id === 'CHECK_Q6_SS_POLARITY')?.severity,
    ).toBe('error');
    expect(
      mismatchPresentation.checks.find((c) => c.item.id === 'CHECK_Q6_PXS_WIRING')?.severity,
    ).toBe('error');

    // 3. 載入 PNP 示範接線通過後，切換常駐主體 SMC_OL 為 1a NO → 立刻觸發 CHECK_Q6_OL_FAILSAFE_NC 紅錯
    useWiringStore.getState().loadGoldenWiring();
    expect(useWiringStore.getState().runWiringAudit().passed).toBe(true);
    useWiringStore.getState().toggleUnitContactType('SMC_OL');
    expect(useWiringStore.getState().wiringStagePassed).toBe(false);
    const olErrSummary = classifyWiringAuditResult(
      useWiringStore.getState().wiringAuditResult!,
      useWiringStore.getState().netlist,
      extractIoMapping(useWiringStore.getState().netlist),
      true,
      'PNP',
    );
    expect(
      olErrSummary.checks.find((c) => c.item.id === 'CHECK_Q6_OL_FAILSAFE_NC')?.severity,
    ).toBe('error');

    // 4. localStorage 獨立持久化 q6PlcInputType='NPN' 並還原驗證，不影響 q5
    const memStorage = createMemoryStorage();
    useWiringStore.getState().setQ6PlcInputType('NPN', { loadGolden: true });
    const npnState = useWiringStore.getState();
    const snap: PersistedWorkspaceV1 = {
      version: 1,
      questionId: 'q6',
      savedAt: 1700000000000,
      stage: 1,
      stageKey: 'wiring',
      stage2Unlocked: true,
      wiringStagePassed: true,
      usedDemoWiring: true,
      q6PlcInputType: 'NPN',
      placedComponents: npnState.placedComponents,
      netlist: npnState.netlist,
      grid: { cols: 12, rungs: [] },
      compiledProgram: { rungs: [] },
      stage3Unlocked: false,
      ladderStagePassed: false,
      lastGradePassed: false,
    };
    expect(saveWorkspaceSnapshot(snap, memStorage)).toBe(true);
    const loaded = loadWorkspaceSnapshot('q6', memStorage);
    expect(loaded?.q6PlcInputType).toBe('NPN');
    expect(getLobbyProgressSummary('q6', memStorage).status).toBe('WIRING_PASSED');

    useWiringStore.getState().setActiveQuestion('q5');
    expect(useWiringStore.getState().q6PlcInputType).toBe('PNP');

    useWiringStore.getState().hydrateFromSnapshot('q6', loaded);
    expect(useWiringStore.getState().q6PlcInputType).toBe('NPN');
    expect(useWiringStore.getState().wiringStagePassed).toBe(true);
  });

  it('builds Q6 Chinese device comments, translates all Q6 failCodes, and resolves Q6 RAG rules', () => {
    const comments = buildDeviceCommentMap(
      extractIoMapping(q6GoldenNetlistPnp),
      null,
      null,
      null,
      'q6',
    );
    expect(comments['X11']).toBe('S1水位');
    expect(comments['X16']).toBe('S6滿水位');
    expect(comments['X7']).toBe('SMC旁路');
    expect(comments['Y3']).toBe('PL3(SV)');
    expect(comments['Y14']).toBe('INV正轉');
    expect(comments['Y15']).toBe('INV40%');
    expect(comments['M8034']).toBe('停機禁出');
    expect(comments['S100']).toBe('異常保護');

    expect(getCandidateComponentLabel('M1_RUNNING')).toContain('M1');
    expect(getCandidateComponentLabel('SV')).toContain('PL3');

    for (const c of q6TestbenchSuite.cases) {
      for (const s of c.steps) {
        if (s.failCode !== undefined) {
          const zh = translateFailCode(s.failCode);
          expect(zh).not.toBe('檢核項目未通過');
          expect(zh.length).toBeGreaterThan(4);
        }
      }
    }

    const rag = lookupQ6RagRule({
      caseName: '§七',
      stepIndex: 0,
      timeMs: 0,
      tier: 'PRIMARY',
      failCode: 'PROX_POLARITY_MISMATCH',
      errorMsg: '極性衝突',
      failedComponent: 'PXS1',
      expected: 'PNP',
      actual: 'NPN',
    });
    expect(rag.section).toContain('§七');
  });

  it('Hardening v6 (B2): serial SMC_OL+INV_OL does not false-flag conflict, SMC_BYPASS collision is caught, and SMC_START allows DC domain', () => {
    // 1. 合法串聯 SMC_OL + INV_OL 進單一 X17，僅移除 PB5 接線讓 CHECK_Q6_REQUIRED_INPUTS 未通過
    //    → 必須被歸類為中性 pending（不可因 SMC_OL/INV_OL 共用 X17 誤判為紅色撞點 error）
    const missingPb5Net: Netlist = JSON.parse(JSON.stringify(q6GoldenNetlistPnp)) as Netlist;
    missingPb5Net.edges = missingPb5Net.edges.filter(
      (e) => e.from !== 'pb5_b' && e.to !== 'pb5_b',
    );
    const missingPb5Audit = validateWiringStage(missingPb5Net, 'q6', { plcInputType: 'PNP' });
    expect(
      missingPb5Audit.checks.find((c) => c.id === 'CHECK_Q6_REQUIRED_INPUTS')?.passed,
    ).toBe(false);
    const missingPb5Summary = classifyWiringAuditResult(
      missingPb5Audit,
      missingPb5Net,
      extractIoMapping(missingPb5Net),
      true,
      'PNP',
    );
    expect(
      missingPb5Summary.checks.find((c) => c.item.id === 'CHECK_Q6_REQUIRED_INPUTS')?.severity,
    ).toBe('pending');
    expect(missingPb5Summary.errorCount).toBe(0);

    // 2. SMC_BYPASS 誤撞 PB1 同一 X 輸入點 → CHECK_Q6_REQUIRED_INPUTS 必判紅色 error
    const bypassCollisionNet: Netlist = JSON.parse(JSON.stringify(q6GoldenNetlistPnp)) as Netlist;
    bypassCollisionNet.edges = bypassCollisionNet.edges.map((e) =>
      e.id === 'e_bypass_x7' ? { ...e, to: 'plc_x1' } : e,
    );
    const collisionAudit = validateWiringStage(bypassCollisionNet, 'q6', { plcInputType: 'PNP' });
    const collisionSummary = classifyWiringAuditResult(
      collisionAudit,
      bypassCollisionNet,
      extractIoMapping(bypassCollisionNet),
      true,
      'PNP',
    );
    expect(
      collisionSummary.checks.find((c) => c.item.id === 'CHECK_Q6_REQUIRED_INPUTS')?.severity,
    ).toBe('error');

    // 3. SMC_START (R) 改接 DC 24V 獨立 COM 群組（例如獨立 COM5 → +24V，Y16 → SMC_START → 0V，全藍線）
    //    → 依官方規格允許 AC/DC 雙電源域，CHECK_Q6_DRIVE_SIGNALS 與 CHECK_Q6_AC_LOADS 皆不應報紅錯
    const dcSmcStartNet: Netlist = JSON.parse(JSON.stringify(q6GoldenNetlistPnp)) as Netlist;
    dcSmcStartNet.nodes.push(
      { id: 'plc_com5', type: 'PLC_COM', comGroup: 'COM5' },
      { id: 'plc_y16', type: 'PLC_OUT', address: 'Y16', comGroup: 'COM5' },
    );
    dcSmcStartNet.edges = dcSmcStartNet.edges.filter(
      (e) => e.id !== 'e_y13_smc' && e.id !== 'e_mc2_smc_n',
    );
    dcSmcStartNet.edges.push(
      { id: 'e_dc_com5', from: 'pwr_24v', to: 'plc_com5', wireColor: 'DC_BLUE' },
      { id: 'e_y16_smcs', from: 'plc_y16', to: 'smc_start_a', wireColor: 'DC_BLUE' },
      { id: 'e_smcs_0v', from: 'smc_start_b', to: 'pwr_0v', wireColor: 'DC_BLUE' },
    );
    const dcSmcAudit = validateWiringStage(dcSmcStartNet, 'q6', { plcInputType: 'PNP' });
    expect(dcSmcAudit.passed).toBe(true);
    const dcSmcSummary = classifyWiringAuditResult(
      dcSmcAudit,
      dcSmcStartNet,
      extractIoMapping(dcSmcStartNet),
      true,
      'PNP',
    );
    expect(dcSmcSummary.overallState).toBe('pass');
    expect(dcSmcSummary.errorCount).toBe(0);
  });

  it('Hardening v6 (B2): switching PNP↔NPN while keeping existing wires only flags SS polarity & PXS wiring (zero cascade errors on AC power/loads/wire colors)', () => {
    useWiringStore.getState().setActiveQuestion('q6');
    useWiringStore.getState().setQ6PlcInputType('NPN', { loadGolden: true });
    expect(useWiringStore.getState().runWiringAudit().passed).toBe(true);

    // 僅切換為 PNP 並保留原有 NPN 導線
    useWiringStore.getState().setQ6PlcInputType('PNP', { loadGolden: false });
    const st = useWiringStore.getState();
    const audit = st.wiringAuditResult!;
    const summary = classifyWiringAuditResult(
      audit,
      st.netlist,
      extractIoMapping(st.netlist),
      true,
      'PNP',
    );

    // 僅 #3 (S/S 極性) 與 #4 (PXS1-6) 應紅錯，無關的短路、AC 受電、AC 負載、驅動器訊號與線色均須維持 pass
    const severityOf = (id: string) =>
      summary.checks.find((c) => c.item.id === id)?.severity;
    expect(severityOf('CHECK_NO_SHORT_OR_CONFLICT')).toBe('pass');
    expect(severityOf('CHECK_PLC_AC_POWER')).toBe('pass');
    expect(severityOf('CHECK_Q6_AC_LOADS')).toBe('pass');
    expect(severityOf('CHECK_Q6_DRIVE_SIGNALS')).toBe('pass');
    expect(severityOf('CHECK_WIRE_COLORS')).toBe('pass');
    expect(severityOf('CHECK_Q6_SS_POLARITY')).toBe('error');
    expect(severityOf('CHECK_Q6_PXS_WIRING')).toBe('error');
  });

  it('Hardening v6 (B3): ConfirmModal Enter dispatch respects activeElement focus across cancel / secondary / confirm buttons', () => {
    const cancelBtn = { id: 'cancel' };
    const secondaryBtn = { id: 'secondary' };
    const confirmBtn = { id: 'confirm' };

    expect(
      resolveConfirmModalEnterAction(secondaryBtn, {
        cancelEl: cancelBtn,
        secondaryEl: secondaryBtn,
        hasSecondary: true,
      }),
    ).toBe('secondary');

    expect(
      resolveConfirmModalEnterAction(cancelBtn, {
        cancelEl: cancelBtn,
        secondaryEl: secondaryBtn,
        hasSecondary: true,
      }),
    ).toBe('cancel');

    expect(
      resolveConfirmModalEnterAction(confirmBtn, {
        cancelEl: cancelBtn,
        secondaryEl: secondaryBtn,
        hasSecondary: true,
      }),
    ).toBe('confirm');

    expect(
      resolveConfirmModalEnterAction(null, {
        cancelEl: cancelBtn,
        secondaryEl: secondaryBtn,
        hasSecondary: true,
      }),
    ).toBe('confirm');

    // 無第三顆按鈕時，即使傳入相同物件參考也不會誤觸 secondary
    expect(
      resolveConfirmModalEnterAction(secondaryBtn, {
        cancelEl: cancelBtn,
        secondaryEl: secondaryBtn,
        hasSecondary: false,
      }),
    ).toBe('confirm');
  });

  it('Phase 8 Polish (#1 & #10): ConfirmModal key resolver handles Escape/Enter across focus states, and Q6 comments distinguish series 雙過載1b vs split SMC過載 / 變頻過載', () => {
    // 1. ConfirmModal 統一鍵盤解析（#1）
    const cancelBtn = { id: 'cancel' };
    const secondaryBtn = { id: 'secondary' };
    const confirmBtn = { id: 'confirm' };
    const refs = { cancelEl: cancelBtn, secondaryEl: secondaryBtn, hasSecondary: true };

    expect(resolveConfirmModalKeyAction('Escape', confirmBtn, refs)).toBe('cancel');
    expect(resolveConfirmModalKeyAction('Escape', secondaryBtn, refs)).toBe('cancel');
    expect(resolveConfirmModalKeyAction('Escape', cancelBtn, refs)).toBe('cancel');
    expect(resolveConfirmModalKeyAction('Enter', cancelBtn, refs)).toBe('cancel');
    expect(resolveConfirmModalKeyAction('Enter', secondaryBtn, refs)).toBe('secondary');
    expect(resolveConfirmModalKeyAction('Enter', confirmBtn, refs)).toBe('confirm');
    expect(resolveConfirmModalKeyAction('Tab', cancelBtn, refs)).toBeNull();

    // 2. Q6 軟元件註解：串聯 SMC_OL + INV_OL 同接 X17 → '雙過載1b'（#10）
    const seriesComments = buildDeviceCommentMap(
      extractIoMapping(q6GoldenNetlistPnp),
      null,
      null,
      null,
      'q6',
    );
    expect(seriesComments['X17']).toBe('雙過載1b');

    // 3. Q6 軟元件註解：拆成雙獨立輸入（SMC_OL → X17、INV_OL → X20）→ 分別顯示 'SMC過載' 與 '變頻過載'
    const splitOlNet: Netlist = JSON.parse(JSON.stringify(q6GoldenNetlistPnp)) as Netlist;
    splitOlNet.nodes.push({ id: 'plc_x20', type: 'PLC_IN', address: 'X20' });
    splitOlNet.edges = splitOlNet.edges.filter(
      (e) => e.id !== 'e_smcol_invol' && e.id !== 'e_invol_x17',
    );
    splitOlNet.edges.push(
      { id: 'e_smcol_x17_solo', from: 'smc_ol_b', to: 'plc_x17', wireColor: 'DC_BLUE' },
      { id: 'e_pxs6_invol_solo', from: 'pxs6_vp', to: 'inv_ol_a', wireColor: 'DC_BLUE' },
      { id: 'e_invol_x20_solo', from: 'inv_ol_b', to: 'plc_x20', wireColor: 'DC_BLUE' },
    );
    const splitComments = buildDeviceCommentMap(
      extractIoMapping(splitOlNet),
      null,
      null,
      null,
      'q6',
    );
    expect(splitComments['X17']).toBe('SMC過載');
    expect(splitComments['X20']).toBe('變頻過載');
  });
});
