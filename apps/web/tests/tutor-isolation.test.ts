import { runTestbench } from '@laddernet/core-grader';
import { q6GoldenNetlistPnp, q6TestbenchSuite } from '@laddernet/questions';
import { describe, expect, it, vi } from 'vitest';
import {
  streamTutorChat,
  TUTOR_SOCRATIC_SYSTEM_PROMPT,
  TutorClientError,
} from '../src/services/tutorClient.js';
import { resolveTutorConfig } from '../src/services/tutorConfig.js';
import {
  getCandidateComponentLabel,
  summarizeGradeForCandidate,
} from '../src/utils/graderPresentation.js';

describe('Phase M1: GitHub Pages vs self-hosted AI environment isolation', () => {
  it('disables tutor completely and sends 0 remote requests when VITE_TUTOR_API_URL is unset or blank', async () => {
    const cfgUnset = resolveTutorConfig({});
    expect(cfgUnset).toEqual({ enabled: false, apiUrl: '', model: '' });

    const cfgBlank = resolveTutorConfig({ VITE_TUTOR_API_URL: '   ' });
    expect(cfgBlank.enabled).toBe(false);
    expect(cfgBlank.apiUrl).toBe('');

    const mockFetch = vi.fn();
    await expect(
      streamTutorChat({
        config: cfgUnset,
        messages: [{ role: 'user', content: '測試離線隔離' }],
        fetchImpl: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(TutorClientError);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('streams OpenAI-compatible SSE chunks without API key when VITE_TUTOR_API_URL is configured', async () => {
    const cfg = resolveTutorConfig({
      VITE_TUTOR_API_URL: '/api/tutor/chat',
      VITE_TUTOR_MODEL: 'mlx-community/Qwen3.5-9B-4bit',
    });
    expect(cfg.enabled).toBe(true);
    expect(cfg.apiUrl).toBe('/api/tutor/chat');
    expect(cfg.model).toBe('mlx-community/Qwen3.5-9B-4bit');

    const encoder = new TextEncoder();
    const ssePayloads = [
      'data: {"choices":[{"delta":{"reasoning_content":"核對 TH1 接線"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"請先確認 "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"TH1 是否為 1b NC。"}}]}\n\n',
      'data: [DONE]\n\n',
    ];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of ssePayloads) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      },
    });

    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      // 嚴格驗證無須 API Key（不帶 Authorization header）且使用 stream: true
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      const body = JSON.parse(String(init?.body)) as { stream: boolean; model: string };
      expect(body.stream).toBe(true);
      expect(body.model).toBe('mlx-community/Qwen3.5-9B-4bit');
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    const contentDeltas: string[] = [];
    const reasoningDeltas: string[] = [];
    const res = await streamTutorChat({
      config: cfg,
      messages: [
        { role: 'system', content: TUTOR_SOCRATIC_SYSTEM_PROMPT },
        { role: 'user', content: '請問哪裡錯？' },
      ],
      onContentDelta: (d) => contentDeltas.push(d),
      onReasoningDelta: (d) => reasoningDeltas.push(d),
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.aborted).toBe(false);
    expect(res.reasoning).toBe('核對 TH1 接線');
    expect(res.content).toBe('請先確認 TH1 是否為 1b NC。');
    expect(contentDeltas.join('')).toBe('請先確認 TH1 是否為 1b NC。');
    expect(reasoningDeltas.join('')).toBe('核對 TH1 接線');
  });

  it('keeps canonical laddernet-actions schema aligned in Socratic System Prompt', () => {
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('```laddernet-actions');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"JUMP_WIRING"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"nodeId"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"pinId"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"JUMP_LADDER"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"rungIndex"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"JUMP_HMI"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"targetId"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"HIGHLIGHT_PLANT"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"componentId"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"OPEN_GUIDE_CARD"');
    expect(TUTOR_SOCRATIC_SYSTEM_PROMPT).toContain('"unitId"');
  });
});

describe('Phase M1: Q6 PL3 component label override in graderPresentation', () => {
  it('renders Q6 PL3 as SV sewage inlet valve test lamp while preserving Q1/default PL3', () => {
    expect(getCandidateComponentLabel('PL3', 'q6')).toBe('PL3（SV 污水進水閥代測燈）');
    expect(getCandidateComponentLabel('PL3', '01300-10802106')).toBe(
      'PL3（SV 污水進水閥代測燈）',
    );
    expect(getCandidateComponentLabel('PL3', 'q1')).toBe('PL3（M3 運轉／#1 過載指示燈）');
    expect(getCandidateComponentLabel('PL3')).toBe('PL3（M3 運轉／#1 過載指示燈）');
  });

  it('uses Q6 PL3 label automatically inside summarizeGradeForCandidate', () => {
    const emptyQ6Report = runTestbench(q6GoldenNetlistPnp, { rungs: [] }, q6TestbenchSuite);
    const summary = summarizeGradeForCandidate(emptyQ6Report, 'q6');
    const pl3Fix = summary.priorityFixes.find((f) => f.componentId === 'PL3');
    if (pl3Fix !== undefined) {
      expect(pl3Fix.displayName).toBe('PL3（SV 污水進水閥代測燈）');
    } else {
      // 若前 2 優先元件為 MC1/MC2，驗證直接帶入 PL3 失敗報告也能正確顯示 Q6 標籤
      const syntheticReport = {
        ...emptyQ6Report,
        caseResults: [
          {
            caseId: '貳',
            caseName: '自動操作',
            passed: false,
            primaryTotal: 1,
            primaryFailed: 1,
            secondaryTotal: 0,
            secondaryFailed: 0,
            failures: [
              {
                caseName: '自動操作',
                stepIndex: 1,
                timeMs: 1000,
                tier: 'PRIMARY' as const,
                failCode: 'ERR_Q6_AUTO_START_PB1',
                failedComponent: 'PL3',
                expected: 'ON',
                actual: 'OFF',
                errorMsg: 'SV (PL3) 未開啟',
              },
            ],
          },
        ],
      };
      const syntheticSummary = summarizeGradeForCandidate(syntheticReport);
      expect(syntheticSummary.priorityFixes[0]?.displayName).toBe(
        'PL3（SV 污水進水閥代測燈）',
      );
    }
  });
});
