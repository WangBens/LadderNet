import {
  validateHmiConfig,
  type HmiBitLampElement,
  type HmiBitSwitchElement,
  type HmiElement,
  type HmiScreenConfig,
  type HmiSelector3PosElement,
  type HmiTextElement,
  type HmiValidationResult,
} from '@laddernet/core-plc';
import { temporal } from 'zundo';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { getQuestionUi } from '../questions/registry.js';
import type { PersistedWorkspaceV1 } from './workspacePersistence.js';

export const HMI_GRID_SNAP_PX = 10;
export const HMI_CANVAS_W = 800;
export const HMI_CANVAS_H = 480;

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function snapHmiCoord(val: number, maxVal: number, minVal = 0): number {
  const snapped = Math.round(val / HMI_GRID_SNAP_PX) * HMI_GRID_SNAP_PX;
  return Math.max(minVal, Math.min(maxVal, snapped));
}

export function createBlankHmiConfig(questionId = 'q2'): HmiScreenConfig {
  return {
    version: 1,
    questionId,
    width: HMI_CANVAS_W,
    height: HMI_CANVAS_H,
    backgroundColor: '#358999',
    candidateName: '',
    stationNo: '',
    elements: [],
  };
}

export function getDefaultElementSize(el: HmiElement): { width: number; height: number } {
  switch (el.kind) {
    case 'TEXT':
      return { width: el.width ?? 120, height: el.height ?? 28 };
    case 'BIT_LAMP':
      return { width: el.width ?? 84, height: el.height ?? 84 };
    case 'BIT_SWITCH':
      return { width: el.width ?? 100, height: el.height ?? 58 };
    case 'SELECTOR_3POS':
      return { width: el.width ?? 110, height: el.height ?? 110 };
    case 'NUMERIC_DISPLAY':
      return { width: el.width ?? 130, height: el.height ?? 42 };
    case 'NUMERIC_INPUT':
      return { width: el.width ?? 130, height: el.height ?? 42 };
    case 'PAGE_SWITCH':
      return { width: el.width ?? 120, height: el.height ?? 44 };
  }
}

function createDefaultElementForKind(
  kind: HmiElement['kind'],
  existing: ReadonlyArray<HmiElement>,
  pos?: { x: number; y: number },
): HmiElement {
  const uid = `${kind.toLowerCase()}_${Date.now()}_${existing.length}`;
  const x = snapHmiCoord(pos?.x ?? 260 + (existing.length % 5) * 30, HMI_CANVAS_W - 80);
  const y = snapHmiCoord(pos?.y ?? 140 + (existing.length % 4) * 30, HMI_CANVAS_H - 60);

  if (kind === 'TEXT') {
    const count = existing.filter((e) => e.kind === 'TEXT').length + 1;
    const el: HmiTextElement = {
      id: uid,
      kind: 'TEXT',
      text: `文字標籤 ${count}`,
      x,
      y,
      width: 120,
      height: 28,
      fontSize: 15,
      color: '#0f172a',
      role: 'LABEL',
    };
    return el;
  }

  if (kind === 'BIT_LAMP') {
    const usedTargets = new Set(
      existing
        .filter((e): e is HmiBitLampElement => e.kind === 'BIT_LAMP')
        .map((e) => e.targetId),
    );
    const defaultOrder: Array<{
      targetId: string;
      device: string;
      offText: string;
      onText: string;
    }> = [
      { targetId: 'PL1', device: 'Y11', offText: 'PL1', onText: 'PL1' },
      { targetId: 'PL2', device: 'Y12', offText: 'PL2', onText: 'PL2' },
      { targetId: 'PL3', device: 'Y13', offText: 'PL3', onText: 'PL3' },
      { targetId: 'PL4', device: 'Y14', offText: 'PL4', onText: 'PL4' },
      { targetId: 'PL5', device: 'Y15', offText: '允許抽水', onText: '缺水' },
      { targetId: 'PL6', device: 'Y16', offText: '滿水', onText: '缺水' },
      { targetId: 'EMS', device: 'Y17', offText: '未動作', onText: '動作' },
    ];
    const nextSlot =
      defaultOrder.find((d) => !usedTargets.has(d.targetId)) ?? defaultOrder[0]!;
    const el: HmiBitLampElement = {
      id: uid,
      kind: 'BIT_LAMP',
      targetId: nextSlot.targetId,
      label: nextSlot.targetId,
      device: nextSlot.device,
      offColor: 'GREEN',
      onColor: 'RED',
      offText: nextSlot.offText,
      onText: nextSlot.onText,
      shape: 'CIRCLE',
      x,
      y,
      width: 84,
      height: 84,
    };
    return el;
  }

  if (kind === 'BIT_SWITCH') {
    const usedSw = new Set(
      existing
        .filter((e): e is HmiBitSwitchElement => e.kind === 'BIT_SWITCH')
        .map((e) => e.targetId),
    );
    const isPb2 = usedSw.has('PB1') && !usedSw.has('PB2');
    const el: HmiBitSwitchElement = {
      id: uid,
      kind: 'BIT_SWITCH',
      targetId: isPb2 ? 'PB2' : 'PB1',
      label: isPb2 ? 'PB2' : 'PB1',
      device: isPb2 ? 'M2' : 'M1',
      mode: 'MOMENTARY',
      offColor: 'GREEN',
      onColor: 'RED',
      shape: 'RECT',
      x,
      y,
      width: 100,
      height: 58,
    };
    return el;
  }

  const el: HmiSelector3PosElement = {
    id: uid,
    kind: 'SELECTOR_3POS',
    targetId: 'COS1',
    label: 'COS1',
    positions: ['1', '0', '2'],
    initialPosition: '1',
    binding: {
      mode: 'PULSE_COUNTER',
      pulseDevice: 'M3',
      cycleOrder: ['1', '0', '2'],
    },
    x,
    y,
    width: 110,
    height: 110,
  };
  return el;
}

interface HmiStoreState {
  hmiConfig: HmiScreenConfig;
  selectedElementId: string | null;
  hmiAuditResult: HmiValidationResult | null;
  hmiStagePassed: boolean;
  /** Phase 4.3：是否透過載入示範或「套用示範並前進」套用標準 HMI（僅於清空畫布重置） */
  usedDemoHmi: boolean;
  /** 曾通過關卡 2 HMI 5/5 合規審核（解鎖關卡 3 階梯圖） */
  stageLadderUnlocked: boolean;
  showReferenceOverlay: boolean;

  setSelectedElementId: (id: string | null) => void;
  setShowReferenceOverlay: (show: boolean) => void;
  addElement: (kind: HmiElement['kind'], pos?: { x: number; y: number }) => string;
  moveElement: (id: string, x: number, y: number) => void;
  resizeElement: (id: string, width: number, height: number) => void;
  updateElement: (id: string, updater: (el: HmiElement) => HmiElement) => void;
  removeElement: (id: string) => void;
  updateScreenMeta: (patch: {
    candidateName?: string;
    stationNo?: string;
    backgroundColor?: string;
  }) => void;
  runHmiAudit: () => HmiValidationResult;
  loadGoldenHmi: (questionId?: string) => void;
  skipHmiAndEnterLadder: (questionId?: string) => HmiValidationResult;
  clearHmi: (questionId?: string) => void;
  hydrateFromSnapshot: (
    questionId: string,
    snapshot: PersistedWorkspaceV1 | null,
  ) => void;
}

function syncHmiAuditIfActive(state: HmiStoreState): void {
  if (state.hmiStagePassed || state.hmiAuditResult !== null) {
    const res = validateHmiConfig(cloneJson(state.hmiConfig), state.hmiConfig.questionId);
    state.hmiAuditResult = res;
    state.hmiStagePassed = res.passed;
  }
}

export const useHmiStore = create<HmiStoreState>()(
  temporal(
    immer((set, get) => ({
      hmiConfig: createBlankHmiConfig('q2'),
      selectedElementId: null,
      hmiAuditResult: null,
      hmiStagePassed: false,
      usedDemoHmi: false,
      stageLadderUnlocked: false,
      showReferenceOverlay: true,

      setSelectedElementId: (id) =>
        set((state) => {
          state.selectedElementId = id;
        }),

      setShowReferenceOverlay: (show) =>
        set((state) => {
          state.showReferenceOverlay = show;
        }),

      addElement: (kind, pos) => {
        const nextEl = createDefaultElementForKind(kind, get().hmiConfig.elements, pos);
        set((state) => {
          state.hmiConfig.elements.push(nextEl);
          state.selectedElementId = nextEl.id;
          syncHmiAuditIfActive(state);
        });
        return nextEl.id;
      },

      moveElement: (id, rawX, rawY) =>
        set((state) => {
          const el = state.hmiConfig.elements.find((e) => e.id === id);
          if (!el) return;
          const size = getDefaultElementSize(el);
          el.x = snapHmiCoord(rawX, state.hmiConfig.width - size.width);
          el.y = snapHmiCoord(rawY, state.hmiConfig.height - size.height);
        }),

      resizeElement: (id, rawW, rawH) =>
        set((state) => {
          const el = state.hmiConfig.elements.find((e) => e.id === id);
          if (!el) return;
          const minW = el.kind === 'TEXT' ? 40 : 48;
          const minH = el.kind === 'TEXT' ? 20 : 40;
          const nextW = snapHmiCoord(rawW, state.hmiConfig.width - el.x, minW);
          const nextH = snapHmiCoord(rawH, state.hmiConfig.height - el.y, minH);
          el.width = nextW;
          el.height = nextH;
        }),

      updateElement: (id, updater) =>
        set((state) => {
          const idx = state.hmiConfig.elements.findIndex((e) => e.id === id);
          if (idx < 0) return;
          const current = cloneJson(state.hmiConfig.elements[idx]!);
          state.hmiConfig.elements[idx] = updater(current);
          syncHmiAuditIfActive(state);
        }),

      removeElement: (id) =>
        set((state) => {
          state.hmiConfig.elements = state.hmiConfig.elements.filter((e) => e.id !== id);
          if (state.selectedElementId === id) {
            state.selectedElementId = null;
          }
          syncHmiAuditIfActive(state);
        }),

      updateScreenMeta: (patch) =>
        set((state) => {
          if (patch.candidateName !== undefined) {
            state.hmiConfig.candidateName = patch.candidateName;
          }
          if (patch.stationNo !== undefined) {
            state.hmiConfig.stationNo = patch.stationNo;
          }
          if (patch.backgroundColor !== undefined) {
            state.hmiConfig.backgroundColor = patch.backgroundColor;
          }
          // 同步更新具 CANDIDATE_INFO 角色之文字元件（貼近考場一鍵改姓名崗位體驗）
          if (patch.candidateName !== undefined || patch.stationNo !== undefined) {
            const infoEl = state.hmiConfig.elements.find(
              (e): e is HmiTextElement => e.kind === 'TEXT' && e.role === 'CANDIDATE_INFO',
            );
            if (infoEl) {
              const nameText = state.hmiConfig.candidateName.trim() || '應檢人';
              const stationText = state.hmiConfig.stationNo.trim() || '001';
              infoEl.text = `${nameText}  崗位：${stationText}`;
            }
          }
          syncHmiAuditIfActive(state);
        }),

      runHmiAudit: () => {
        const cfg = cloneJson(get().hmiConfig);
        const res = validateHmiConfig(cfg, cfg.questionId);
        set((state) => {
          state.hmiAuditResult = res;
          state.hmiStagePassed = res.passed;
          if (res.passed) {
            state.stageLadderUnlocked = true;
          }
        });
        return res;
      },

      loadGoldenHmi: (questionId) =>
        set((state) => {
          const qId = questionId ?? state.hmiConfig.questionId;
          const qDef = getQuestionUi(qId);
          state.hmiConfig = qDef.goldenHmi
            ? cloneJson(qDef.goldenHmi)
            : createBlankHmiConfig(qId);
          state.selectedElementId = null;
          state.usedDemoHmi = true;
          state.hmiAuditResult = null;
          state.hmiStagePassed = false;
        }),

      skipHmiAndEnterLadder: (questionId) => {
        const qId = questionId ?? get().hmiConfig.questionId;
        const qDef = getQuestionUi(qId);
        const golden = qDef.goldenHmi
          ? cloneJson(qDef.goldenHmi)
          : createBlankHmiConfig(qId);
        const res = validateHmiConfig(golden, qId);
        set((state) => {
          state.hmiConfig = golden;
          state.selectedElementId = null;
          state.usedDemoHmi = true;
          state.hmiAuditResult = res;
          state.hmiStagePassed = res.passed;
          if (res.passed) {
            state.stageLadderUnlocked = true;
          }
        });
        return res;
      },

      clearHmi: (questionId) =>
        set((state) => {
          const qId = questionId ?? state.hmiConfig.questionId;
          state.hmiConfig = createBlankHmiConfig(qId);
          state.selectedElementId = null;
          state.usedDemoHmi = false;
          state.hmiAuditResult = null;
          state.hmiStagePassed = false;
        }),

      hydrateFromSnapshot: (questionId, snapshot) =>
        set((state) => {
          state.selectedElementId = null;
          if (snapshot === null || snapshot.hmiConfig === undefined) {
            state.hmiConfig = createBlankHmiConfig(questionId);
            state.usedDemoHmi = false;
            state.hmiAuditResult = null;
            state.hmiStagePassed = false;
            state.stageLadderUnlocked = false;
            return;
          }
          const restored = cloneJson(snapshot.hmiConfig);
          state.hmiConfig = restored;
          state.usedDemoHmi = Boolean(snapshot.usedDemoHmi);
          state.stageLadderUnlocked = Boolean(snapshot.stageLadderUnlocked);
          if (snapshot.hmiStagePassed) {
            const audit = validateHmiConfig(cloneJson(restored), questionId);
            state.hmiAuditResult = audit;
            state.hmiStagePassed = audit.passed;
            if (audit.passed) {
              state.stageLadderUnlocked = true;
            }
          } else {
            state.hmiAuditResult = null;
            state.hmiStagePassed = false;
          }
        }),
    })),
    {
      limit: 50,
      partialize: (state) => ({ hmiConfig: state.hmiConfig }),
    },
  ),
);
