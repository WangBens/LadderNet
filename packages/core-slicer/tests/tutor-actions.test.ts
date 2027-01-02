import { describe, expect, it } from 'vitest';
import {
  extractTutorActions,
  splitThinkingContent,
  type TutorActionWhitelist,
} from '../src/tutor-actions.js';

function makeWhitelist(questionId: string): TutorActionWhitelist {
  return {
    questionId,
    rungCount: 12,
    wiringNodeIds: new Set(['plc_unit', 'sr_unit', 'dev_TH1', 'TH1', 'dev_PB1']),
    wiringPinIds: new Set(['plc_x0', 'plc_x3', 'plc_ss']),
    hmiTargetIds: questionId === 'q2' ? new Set(['PL1', 'PB1', 'COS1']) : undefined,
    plantComponentIds: new Set(['PB1', 'TH1', 'CB1', 'PXS1']),
    guideUnitIds: new Set(['unit-1-power-cos', 'q2-unit-1', '壹']),
  };
}

describe('Phase M1: core-slicer tutor-actions (streaming-safe parser & whitelist filter)', () => {
  it('hides incomplete laddernet-actions block cleanly during streaming', () => {
    const wl = makeWhitelist('q1');

    const midStream =
      '請先檢查 TH1 外部接點是否誤接常開。\n\n```laddernet-actions\n[{"type":"JUMP_WIRING","label":"查看 TH1","nodeId":"dev_TH1"';
    const res1 = extractTutorActions(midStream, wl, { isStreaming: true });
    expect(res1.displayText).toBe('請先檢查 TH1 外部接點是否誤接常開。');
    expect(res1.actions).toHaveLength(0);
    expect(res1.hasPendingActionBlock).toBe(true);

    const partialTail = '建議先回到接線盤核對極性。\n```laddernet-act';
    const res2 = extractTutorActions(partialTail, wl, { isStreaming: true });
    expect(res2.displayText).toBe('建議先回到接線盤核對極性。');
    expect(res2.hasPendingActionBlock).toBe(true);
  });

  it('validates all 5 action types on Q2 and supports rung -> rungIndex alias', () => {
    const wl = makeWhitelist('q2');
    const raw = [
      '以下是建議檢查步驟：',
      '',
      '```laddernet-actions',
      JSON.stringify([
        { type: 'JUMP_WIRING', label: '檢查 TH1 接線', nodeId: 'dev_TH1', pinId: 'plc_x3' },
        { type: 'JUMP_LADDER', label: '查看 R4 階梯', rungIndex: 4 },
        { type: 'JUMP_LADDER', label: '查看 R7 階梯（別名容錯）', rung: 7 },
        { type: 'JUMP_HMI', label: '檢查 HMI PL1', targetId: 'PL1' },
        { type: 'HIGHLIGHT_PLANT', label: '測試 PB1', componentId: 'PB1', hint: '按住 PB1' },
        { type: 'OPEN_GUIDE_CARD', label: '開啟單元 1', unitId: 'q2-unit-1' },
      ]),
      '```',
    ].join('\n');

    const res = extractTutorActions(raw, wl, { isStreaming: false });
    expect(res.displayText).toBe('以下是建議檢查步驟：');
    expect(res.hasPendingActionBlock).toBe(false);
    expect(res.droppedCount).toBe(0);
    expect(res.actions).toEqual([
      { type: 'JUMP_WIRING', label: '檢查 TH1 接線', nodeId: 'dev_TH1', pinId: 'plc_x3' },
      { type: 'JUMP_LADDER', label: '查看 R4 階梯', rungIndex: 4 },
      { type: 'JUMP_LADDER', label: '查看 R7 階梯（別名容錯）', rungIndex: 7 },
      { type: 'JUMP_HMI', label: '檢查 HMI PL1', targetId: 'PL1' },
      { type: 'HIGHLIGHT_PLANT', label: '測試 PB1', componentId: 'PB1', hint: '按住 PB1' },
      { type: 'OPEN_GUIDE_CARD', label: '開啟單元 1', unitId: 'q2-unit-1' },
    ]);
  });

  it('silently drops hallucinated / out-of-range / non-Q2 JUMP_HMI actions', () => {
    const wlQ6 = makeWhitelist('q6');
    const raw = [
      '先檢查近接開關與階梯。',
      '```laddernet-actions',
      JSON.stringify([
        { type: 'JUMP_HMI', label: '非 Q2 幻覺 HMI', targetId: 'PL1' }, // 非 Q2 必剔除
        { type: 'JUMP_LADDER', label: '越界階梯', rungIndex: 99 }, // 越界必剔除
        { type: 'JUMP_LADDER', label: '負數階梯', rungIndex: -1 }, // 負數必剔除
        { type: 'JUMP_WIRING', label: '不存在元件', nodeId: 'dev_GHOST99' }, // 不存在必剔除
        { type: 'JUMP_WIRING', label: '不存在端子', nodeId: 'plc_unit', pinId: 'plc_x9' }, // 非法端子必剔除
        { type: 'HIGHLIGHT_PLANT', label: '不存在機台件', componentId: 'FAKE_VALVE' }, // 必剔除
        { type: 'OPEN_GUIDE_CARD', label: '不存在單元', unitId: 'unit-999' }, // 必剔除
        { type: 'UNKNOWN_OP', label: '未知動作', target: 'X0' }, // 必剔除
        { type: 'HIGHLIGHT_PLANT', label: '檢查 PXS1', componentId: 'PXS1' }, // 唯一合法
      ]),
      '```',
    ].join('\n');

    const res = extractTutorActions(raw, wlQ6, { isStreaming: false });
    expect(res.displayText).toBe('先檢查近接開關與階梯。');
    expect(res.droppedCount).toBe(8);
    expect(res.actions).toEqual([
      { type: 'HIGHLIGHT_PLANT', label: '檢查 PXS1', componentId: 'PXS1' },
    ]);
  });

  it('handles malformed JSON gracefully without throwing', () => {
    const wl = makeWhitelist('q1');
    const raw = '檢查 R2。\n```laddernet-actions\n[{ broken json }\n```';
    const res = extractTutorActions(raw, wl, { isStreaming: false });
    expect(res.displayText).toBe('檢查 R2。');
    expect(res.actions).toEqual([]);
    expect(res.droppedCount).toBe(1);
  });

  it('splits open and closed <think> blocks safely during streaming', () => {
    const openRes = splitThinkingContent('<think>正在核對 X3 極性與 R4...');
    expect(openRes.isThinkingOpen).toBe(true);
    expect(openRes.thinking).toBe('正在核對 X3 極性與 R4...');
    expect(openRes.answer).toBe('');

    const closedRes = splitThinkingContent(
      '<think>步驟 1：外部 TH1 接 NC。\n步驟 2：R4 用了 ANI。</think>\n\n請檢查 R4 的接點型態。',
    );
    expect(closedRes.isThinkingOpen).toBe(false);
    expect(closedRes.thinking).toContain('外部 TH1 接 NC');
    expect(closedRes.answer).toBe('請檢查 R4 的接點型態。');
  });
});
