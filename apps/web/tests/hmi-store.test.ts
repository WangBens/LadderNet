import { beforeEach, describe, expect, it } from 'vitest';
import { snapTo10, useHmiStore } from '../src/store/useHmiStore.js';

describe('useHmiStore (Phase 4.2)', () => {
  beforeEach(() => {
    useHmiStore.getState().hydrateFromSnapshot('q2', null);
    useHmiStore.temporal.getState().clear();
  });

  it('snaps coordinates to 10px grid', () => {
    expect(snapTo10(0)).toBe(0);
    expect(snapTo10(14)).toBe(10);
    expect(snapTo10(15)).toBe(20);
    expect(snapTo10(79)).toBe(80);
  });

  it('supports add, move, resize, remove, and zundo undo/redo', () => {
    const store = useHmiStore.getState();
    store.addElement('BIT_LAMP', { x: 103, y: 88 });

    let els = useHmiStore.getState().hmiConfig.elements;
    expect(els).toHaveLength(1);
    expect(els[0]?.x).toBe(100);
    expect(els[0]?.y).toBe(90);

    const id = els[0]!.id;
    useHmiStore.getState().moveElement(id, 214, 156);
    els = useHmiStore.getState().hmiConfig.elements;
    expect(els[0]?.x).toBe(210);
    expect(els[0]?.y).toBe(160);

    useHmiStore.getState().resizeElement(id, 94, 83);
    els = useHmiStore.getState().hmiConfig.elements;
    expect(els[0]?.kind).toBe('BIT_LAMP');
    if (els[0]?.kind === 'BIT_LAMP') {
      expect(els[0].width).toBe(90);
      expect(els[0].height).toBe(80);
    }

    // Undo resize -> restores original size
    useHmiStore.temporal.getState().undo();
    els = useHmiStore.getState().hmiConfig.elements;
    if (els[0]?.kind === 'BIT_LAMP') {
      expect(els[0].width).toBe(72);
      expect(els[0].height).toBe(72);
    }

    // Redo resize
    useHmiStore.temporal.getState().redo();
    els = useHmiStore.getState().hmiConfig.elements;
    if (els[0]?.kind === 'BIT_LAMP') {
      expect(els[0].width).toBe(90);
    }

    useHmiStore.getState().removeElement(id);
    expect(useHmiStore.getState().hmiConfig.elements).toHaveLength(0);
  });

  it('rejects BIT_SWITCH bound to physical X input during audit', () => {
    useHmiStore.getState().loadGoldenHmi('q2');
    const pb1 = useHmiStore
      .getState()
      .hmiConfig.elements.find(
        (e) => e.kind === 'BIT_SWITCH' && e.targetId === 'PB1',
      );
    expect(pb1).toBeDefined();
    useHmiStore.getState().updateElement(pb1!.id, { device: 'X1' });

    const audit = useHmiStore.getState().runHmiAudit();
    expect(audit.passed).toBe(false);
    expect(useHmiStore.getState().hmiStagePassed).toBe(false);
    const swCheck = audit.checks.find((c) => c.id === 'HMI_CHECK_SWITCHES');
    expect(swCheck?.passed).toBe(false);
  });

  it('unlocks stageLadderUnlocked when golden HMI passes 5/5 audit', () => {
    useHmiStore.getState().loadGoldenHmi('q2');
    const audit = useHmiStore.getState().runHmiAudit();
    expect(audit.passed).toBe(true);
    expect(audit.passedCount).toBe(5);
    expect(audit.totalCount).toBe(5);
    expect(useHmiStore.getState().hmiStagePassed).toBe(true);
    expect(useHmiStore.getState().stageLadderUnlocked).toBe(true);
  });
});
