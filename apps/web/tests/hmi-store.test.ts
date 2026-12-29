import type { HmiTextElement } from '@laddernet/core-plc';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadQuestionUi } from '../src/questions/registry.js';
import {
  snapHmiCoord,
  useHmiStore,
} from '../src/store/useHmiStore.js';

describe('Phase 4.2: useHmiStore (7" HMI Visual Designer Store)', () => {
  beforeAll(async () => {
    await loadQuestionUi('q2');
  });

  beforeEach(() => {
    useHmiStore.getState().clearHmi('q2');
    useHmiStore.temporal.getState().clear();
  });

  it('snaps coordinates to 10px grid and supports single-step undo/redo', () => {
    expect(snapHmiCoord(143, 800)).toBe(140);
    expect(snapHmiCoord(147, 800)).toBe(150);
    expect(snapHmiCoord(-25, 800)).toBe(0);
    expect(snapHmiCoord(920, 700)).toBe(700);

    const id = useHmiStore.getState().addElement('BIT_LAMP', { x: 103, y: 86 });
    const created = useHmiStore
      .getState()
      .hmiConfig.elements.find((e) => e.id === id);
    expect(created).toBeDefined();
    expect(created!.x).toBe(100);
    expect(created!.y).toBe(90);

    // 單次移動寫入為單一 Undo 步（對應 Safeguard #3 拖放於 pointerUp 才 commit）
    useHmiStore.getState().moveElement(id, 214, 178);
    const moved = useHmiStore
      .getState()
      .hmiConfig.elements.find((e) => e.id === id)!;
    expect(moved.x).toBe(210);
    expect(moved.y).toBe(180);

    useHmiStore.temporal.getState().undo();
    const afterUndo = useHmiStore
      .getState()
      .hmiConfig.elements.find((e) => e.id === id)!;
    expect(afterUndo.x).toBe(100);
    expect(afterUndo.y).toBe(90);

    useHmiStore.temporal.getState().redo();
    const afterRedo = useHmiStore
      .getState()
      .hmiConfig.elements.find((e) => e.id === id)!;
    expect(afterRedo.x).toBe(210);
    expect(afterRedo.y).toBe(180);
  });

  it('loads Q2 golden HMI passing 5/5 audit and updates CANDIDATE_INFO text reactively', () => {
    useHmiStore.getState().loadGoldenHmi('q2');
    const audit = useHmiStore.getState().runHmiAudit();
    expect(audit.passed).toBe(true);
    expect(audit.passedCount).toBe(5);
    expect(useHmiStore.getState().hmiStagePassed).toBe(true);
    expect(useHmiStore.getState().stageLadderUnlocked).toBe(true);

    useHmiStore.getState().updateScreenMeta({
      candidateName: '陳大華',
      stationNo: '018',
    });
    const infoText = useHmiStore
      .getState()
      .hmiConfig.elements.find(
        (e): e is HmiTextElement => e.kind === 'TEXT' && e.role === 'CANDIDATE_INFO',
      );
    expect(infoText?.text).toBe('陳大華  崗位：018');
  });

  it('fails audit when HMI button is mistakenly bound to physical X input', () => {
    useHmiStore.getState().loadGoldenHmi('q2');
    const pb1 = useHmiStore
      .getState()
      .hmiConfig.elements.find((e) => e.kind === 'BIT_SWITCH' && e.targetId === 'PB1');
    expect(pb1).toBeDefined();

    useHmiStore.getState().updateElement(pb1!.id, (el) =>
      el.kind === 'BIT_SWITCH' ? { ...el, device: 'X1' } : el,
    );
    const audit = useHmiStore.getState().runHmiAudit();
    expect(audit.passed).toBe(false);
    const swCheck = audit.checks.find((c) => c.id === 'HMI_CHECK_SWITCHES');
    expect(swCheck?.passed).toBe(false);
    expect(swCheck?.detail).toContain('X1');
  });

  it('Phase 4.3 Safeguard #4: tracks usedDemoHmi and resets it ONLY on clearHmi()', () => {
    expect(useHmiStore.getState().usedDemoHmi).toBe(false);

    // 載入示範 HMI 後標記 usedDemoHmi = true
    useHmiStore.getState().loadGoldenHmi('q2');
    expect(useHmiStore.getState().usedDemoHmi).toBe(true);

    // 微調元件位置或新增／移除元件不可洗掉 usedDemoHmi
    const first = useHmiStore.getState().hmiConfig.elements[0]!;
    useHmiStore.getState().moveElement(first.id, first.x + 10, first.y + 10);
    useHmiStore.getState().addElement('TEXT', { x: 20, y: 20 });
    expect(useHmiStore.getState().usedDemoHmi).toBe(true);

    // 唯有清空畫布 clearHmi() 才會重置回 false
    useHmiStore.getState().clearHmi('q2');
    expect(useHmiStore.getState().usedDemoHmi).toBe(false);

    // 套用示範並前進同樣標記為 true
    useHmiStore.getState().skipHmiAndEnterLadder('q2');
    expect(useHmiStore.getState().usedDemoHmi).toBe(true);
  });
});
