import {
  validateHmiConfig,
  type HmiElement,
  type HmiScreenConfig,
  type HmiValidationResult,
} from '@laddernet/core-plc';
import { temporal } from 'zundo';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { getQuestionUi } from '../questions/registry.js';
import type { PersistedWorkspaceV1 } from './workspacePersistence.js';

export const HMI_CANVAS_WIDTH = 800;
export const HMI_CANVAS_HEIGHT = 480;
export const HMI_GRID_SIZE = 10;

export const HMI_BG_SWATCHES: ReadonlyArray<{ label: string; value: string }> = [
  { label: '官方藍綠', value: '#358999' },
  { label: '深海工業藍', value: '#1e3a5f' },
  { label: '控制台石板灰', value: '#334155' },
  { label: '經典松石青', value: '#0f766e' },
];

export type HmiAddElementKind = HmiElement['kind'];

function cloneJson<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function snapTo10(value: number): number {
  return Math.round(value / HMI_GRID_SIZE) * HMI_GRID_SIZE;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createBlankHmiConfig(questionId = 'q2'): HmiScreenConfig {
  return {
    version: 1,
    questionId,
    width: HMI_CANVAS_WIDTH,
    height: HMI_CANVAS_HEIGHT,
    backgroundColor: '#358999',
    candidateName: '',
    stationNo: '',
    elements: [],
  };
}

function buildDefaultElement(
  kind: HmiAddElementKind,
  existing: ReadonlyArray<HmiElement>,
  pos?: { x: number; y: number },
): HmiElement {
  const count = existing.length + 1;
  const uid = `${kind.toLowerCase()}_${Date.now().toString(36)}_${count}`;
  const x = snapTo10(clamp(pos?.x ?? 120 + (count % 5) * 40, 10, HMI_CANVAS_WIDTH - 120));
  const y = snapTo10(clamp(pos?.y ?? 100 + (count % 4) * 30, 10, HMI_CANVAS_HEIGHT - 80));

  switch (kind) {
    case 'TEXT':
      return {
        id: uid,
        kind: 'TEXT',
        text: '標籤文字',
        x,
        y,
        fontSize: 16,
        color: '#0f172a',
        role: 'LABEL',
      };
    case 'BIT_LAMP': {
      const usedTargets = new Set(
        existing
          .filter((e) => e.kind === 'BIT_LAMP')
          .map((e) => e.targetId),
      );
      const preferredOrder = ['PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'EMS'];
      const nextTarget =
        preferredOrder.find((t) => !usedTargets.has(t)) ?? `PL${count}`;
      const deviceByTarget: Record<string, string> = {
        PL1: 'Y11',
        PL2: 'Y12',
        PL3: 'Y13',
        PL4: 'Y14',
        PL5: 'Y15',
        PL6: 'Y16',
        EMS: 'Y17',
      };
      return {
        id: uid,
        kind: 'BIT_LAMP',
        targetId: nextTarget,
        label: nextTarget,
        device: deviceByTarget[nextTarget] ?? 'Y11',
        offColor: 'GREEN',
        onColor: 'RED',
        offText: nextTarget,
        onText: nextTarget,
        shape: 'CIRCLE',
        width: 72,
        height: 72,
        x,
        y,
      };
    }
    case 'BIT_SWITCH': {
      const usedTargets = new Set(
        existing
          .filter((e) => e.kind === 'BIT_SWITCH')
          .map((e) => e.targetId),
      );
      const nextTarget = !usedTargets.has('PB1')
        ? 'PB1'
        : !usedTargets.has('PB2')
          ? 'PB2'
          : `PB${count}`;
      return {
        id: uid,
        kind: 'BIT_SWITCH',
        targetId: nextTarget,
        label: nextTarget,
        device: nextTarget === 'PB1' ? 'M1' : nextTarget === 'PB2' ? 'M2' : `M${10 + count}`,
        mode: 'MOMENTARY',
        offColor: 'GREEN',
        onColor: 'RED',
        shape: 'RECT',
        width: 88,
        height: 48,
        x,
        y,
      };
    }
    case 'SELECTOR_3POS':
      return {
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
        width: 112,
        height: 112,
        x,
        y,
      };
  }
}

interface HmiStoreState {
  hmiConfig: HmiScreenConfig;
  selectedElementId: string | null;
  hmiAuditResult: HmiValidationResult | null;
  hmiStagePassed: boolean;
  /** 是否曾通過 HMI 5/5 審核（解鎖第 2 題關卡 3 撰寫階梯圖） */
  stageLadderUnlocked: boolean;
  showReferenceOverlay: boolean;

  addElement: (kind: HmiAddElementKind, pos?: { x: number; y: number }) => string;
  moveElement: (id: string, x: number, y: number) => void;
  resizeElement: (id: string, width: number, height: number) => void;
  updateElement: (id: string, patch: Partial<HmiElement>) => void;
  removeElement: (id: string) => void;
  selectElement: (id: string | null) => void;
  updateScreenMeta: (
    patch: Partial<Pick<HmiScreenConfig, 'candidateName' | 'stationNo' | 'backgroundColor'>>,
  ) => void;
  setShowReferenceOverlay: (show: boolean) => void;
  runHmiAudit: (questionId?: string) => HmiValidationResult;
  loadGoldenHmi: (questionId?: string) => void;
  skipHmiAndEnterLadder: (questionId?: string) => HmiValidationResult;
  clearHmi: (questionId?: string) => void;
  hydrateFromSnapshot: (
    questionId: string,
    snapshot: PersistedWorkspaceV1 | null,
  ) => void;
}

function syncAuditIfNeeded(state: HmiStoreState): void {
  if (state.hmiAuditResult !== null || state.hmiStagePassed) {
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
      stageLadderUnlocked: false,
      showReferenceOverlay: true,

      addElement: (kind, pos) => {
        const el = buildDefaultElement(kind, get().hmiConfig.elements, pos);
        set((state) => {
          state.hmiConfig.elements.push(el);
          state.selectedElementId = el.id;
          syncAuditIfNeeded(state);
        });
        return el.id;
      },

      moveElement: (id, x, y) =>
        set((state) => {
          const target = state.hmiConfig.elements.find((e) => e.id === id);
          if (!target) return;
          const nextX = snapTo10(clamp(x, 0, HMI_CANVAS_WIDTH - 24));
          const nextY = snapTo10(clamp(y, 0, HMI_CANVAS_HEIGHT - 20));
          if (target.x === nextX && target.y === nextY) return;
          target.x = nextX;
          target.y = nextY;
        }),

      resizeElement: (id, width, height) =>
        set((state) => {
          const target = state.hmiConfig.elements.find((e) => e.id === id);
          if (!target) return;
          const minW = target.kind === 'TEXT' ? 40 : 48;
          const minH = target.kind === 'TEXT' ? 20 : 36;
          target.width = snapTo10(clamp(width, minW, HMI_CANVAS_WIDTH - target.x));
          target.height = snapTo10(clamp(height, minH, HMI_CANVAS_HEIGHT - target.y));
        }),

      updateElement: (id, patch) =>
        set((state) => {
          const idx = state.hmiConfig.elements.findIndex((e) => e.id === id);
          if (idx < 0) return;
          const cur = state.hmiConfig.elements[idx]!;
          state.hmiConfig.elements[idx] = { ...cur, ...patch } as HmiElement;
          syncAuditIfNeeded(state);
        }),

      removeElement: (id) =>
        set((state) => {
          state.hmiConfig.elements = state.hmiConfig.elements.filter((e) => e.id !== id);
          if (state.selectedElementId === id) {
            state.selectedElementId = null;
          }
          syncAuditIfNeeded(state);
        }),

      selectElement: (id) =>
        set((state) => {
          state.selectedElementId = id;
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
          syncAuditIfNeeded(state);
        }),

      setShowReferenceOverlay: (show) =>
        set((state) => {
          state.showReferenceOverlay = show;
        }),

      runHmiAudit: (questionId) => {
        const qId = questionId ?? get().hmiConfig.questionId;
        const result = validateHmiConfig(cloneJson(get().hmiConfig), qId);
        set((state) => {
          state.hmiAuditResult = result;
          state.hmiStagePassed = result.passed;
          if (result.passed) {
            state.stageLadderUnlocked = true;
          }
        });
        return result;
      },

      loadGoldenHmi: (questionId) =>
        set((state) => {
          const qId = questionId ?? state.hmiConfig.questionId;
          const def = getQuestionUi(qId);
          state.hmiConfig = def.goldenHmi
            ? cloneJson(def.goldenHmi)
            : createBlankHmiConfig(qId);
          state.selectedElementId = null;
          state.hmiAuditResult = null;
          state.hmiStagePassed = false;
        }),

      skipHmiAndEnterLadder: (questionId) => {
        const qId = questionId ?? get().hmiConfig.questionId;
        const def = getQuestionUi(qId);
        const golden = def.goldenHmi
          ? cloneJson(def.goldenHmi)
          : createBlankHmiConfig(qId);
        const audit = validateHmiConfig(cloneJson(golden), qId);
        set((state) => {
          state.hmiConfig = golden;
          state.selectedElementId = null;
          state.hmiAuditResult = audit;
          state.hmiStagePassed = audit.passed;
          if (audit.passed) {
            state.stageLadderUnlocked = true;
          }
        });
        return audit;
      },

      clearHmi: (questionId) =>
        set((state) => {
          const qId = questionId ?? state.hmiConfig.questionId;
          state.hmiConfig = createBlankHmiConfig(qId);
          state.selectedElementId = null;
          state.hmiAuditResult = null;
          state.hmiStagePassed = false;
        }),

      hydrateFromSnapshot: (questionId, snapshot) =>
        set((state) => {
          const def = getQuestionUi(questionId);
          if (!def.hasHmi) {
            state.hmiConfig = createBlankHmiConfig(questionId);
            state.selectedElementId = null;
            state.hmiAuditResult = null;
            state.hmiStagePassed = false;
            state.stageLadderUnlocked = true;
            return;
          }
          if (snapshot === null || snapshot.hmiConfig === undefined) {
            state.hmiConfig = createBlankHmiConfig(questionId);
            state.selectedElementId = null;
            state.hmiAuditResult = null;
            state.hmiStagePassed = false;
            state.stageLadderUnlocked = false;
            return;
          }
          const restored = cloneJson(snapshot.hmiConfig);
          state.hmiConfig = restored;
          state.selectedElementId = null;
          if (snapshot.hmiStagePassed) {
            const audit = validateHmiConfig(cloneJson(restored), questionId);
            state.hmiAuditResult = audit;
            state.hmiStagePassed = audit.passed;
            state.stageLadderUnlocked =
              Boolean(snapshot.stageLadderUnlocked) || audit.passed;
          } else {
            state.hmiAuditResult = null;
            state.hmiStagePassed = false;
            state.stageLadderUnlocked = Boolean(snapshot.stageLadderUnlocked);
          }
        }),
    })),
    {
      limit: 50,
      partialize: (state) => ({ hmiConfig: state.hmiConfig }),
    },
  ),
);
