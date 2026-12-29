import type {
  CaseGradeResult,
  FailureReportItem,
  GradeReport,
} from '@laddernet/core-grader';

export interface PriorityFixSuggestion {
  componentId: string;
  displayName: string;
  primaryHits: number;
  secondaryHits: number;
  totalHits: number;
  affectedCases: number;
  firstCaseId: string;
  firstFailure: FailureReportItem;
}

export interface CandidateGradeSummary {
  passed: boolean;
  /** 不含 §4 硬體合規之官方功能測項總數（第 1 題為 11 大項） */
  functionalCaseCount: number;
  /** 主要功能有錯誤的功能測項數 */
  failedPrimaryCaseCount: number;
  /** 全部完全通過的功能測項數 */
  passedFunctionalCaseCount: number;
  /** §4 硬體與接線合規是否通過 */
  compliancePassed: boolean;
  complianceCaseId: string | null;
  /** 主要功能人話結論 */
  primaryHeadline: string;
  /** 次要功能人話結論 */
  secondaryHeadline: string;
  secondaryWithinLimit: boolean;
  secondaryOverBy: number;
  /** 影響最多評分點的前 2 項優先修復建議 */
  priorityFixes: PriorityFixSuggestion[];
  /** 一句話「離合格還差」行動建議 */
  prioritySummaryLine: string | null;
}

const COMPONENT_LABELS: Record<string, string> = {
  MC1: 'MC1（#1 馬達電磁接觸器）',
  MC2: 'MC2（#2 馬達電磁接觸器）',
  MC3: 'MC3（M3 第三段馬達）',
  PL1: 'PL1（#1 運轉指示燈）',
  PL2: 'PL2（#2 運轉指示燈）',
  PL3: 'PL3（M3 運轉／#1 過載指示燈）',
  PL4: 'PL4（電源／#2 過載指示燈）',
  PL5: 'PL5（過載／蓄水池指示燈）',
  PL6: 'PL6（水塔水位指示燈）',
  BZ: 'BZ（過載警報蜂鳴器）',
  PB6: 'PB6（緊急停止／安全電驛）',
  EMS: 'EMS（緊急停止開關／指示燈）',
  COS1: 'COS1（HMI 三段模式切換）',
  COS2: 'COS2（蓄水池浮球開關）',
  LS1D: 'LS1D（水塔下水位浮球）',
  LS1U: 'LS1U（水塔上水位浮球）',
  CB1: 'CB1（MC1 串接斷路器）',
  CB2: 'CB2（MC2 串接斷路器）',
  TH1: 'TH1（#1 積熱電驛）',
  TH2: 'TH2（#2 積熱電驛）',
  TH3: 'TH3（M3 積熱電驛）',
  SR: 'SR（安全電驛模組）',
  HMI: 'HMI（7 吋人機介面組態）',
};

export function isComplianceCase(c: CaseGradeResult): boolean {
  return (
    c.caseId === '合規' ||
    c.caseId === 'HMI' ||
    c.caseId === 'COMPLIANCE' ||
    c.caseId === 'CASE_COMPLIANCE' ||
    c.caseName.includes('合規')
  );
}

export function getCandidateComponentLabel(componentId: string): string {
  return COMPONENT_LABELS[componentId] ?? componentId;
}

/**
 * 將底層 GradeReport 轉譯為考生友善的術科評定摘要：
 * - 先給結論（合格 / 不合格），以評分規則人話說明主要功能（11 大項 0 容錯）與次要功能（門檻 ≤ 13 項）
 * - 自動統計影響最多評分點（PRIMARY 優先加權）的前 2 個優先修復元件，供一鍵展開與銜接 AI 跨層除錯
 */
export function summarizeGradeForCandidate(
  report: GradeReport,
): CandidateGradeSummary {
  const complianceCases = report.caseResults.filter(isComplianceCase);
  const complianceCase = complianceCases.find((c) => !c.passed) ?? complianceCases[0] ?? null;
  const functionalCases = report.caseResults.filter((c) => !isComplianceCase(c));

  const functionalCaseCount = functionalCases.length;
  const failedPrimaryCaseCount = functionalCases.filter(
    (c) => c.primaryFailed > 0,
  ).length;
  const passedFunctionalCaseCount = functionalCases.filter((c) => c.passed).length;
  const compliancePassed = complianceCases.every((c) => c.passed);

  const secondaryOverBy = Math.max(
    0,
    report.secondaryFailed - report.secondaryMaxAllowed,
  );
  const secondaryWithinLimit = secondaryOverBy === 0;

  let primaryHeadline: string;
  if (report.primaryFailed === 0 && compliancePassed) {
    primaryHeadline = `主要功能：全部通過（${functionalCaseCount} 大項全達成，0 錯誤）`;
  } else if (!compliancePassed && failedPrimaryCaseCount === 0) {
    primaryHeadline = '主要功能：§4 硬體／接線合規未通過（0 容錯）';
  } else if (!compliancePassed) {
    primaryHeadline = `主要功能：未通過（${functionalCaseCount} 大項中 ${failedPrimaryCaseCount} 項未達成，另含 §4 合規違規，0 容錯）`;
  } else {
    primaryHeadline = `主要功能：未通過（${functionalCaseCount} 大項中 ${failedPrimaryCaseCount} 項未達成，0 容錯）`;
  }

  const secondaryHeadline = secondaryWithinLimit
    ? report.secondaryFailed === 0
      ? `次要功能錯誤：0 項（門檻 ≤ ${report.secondaryMaxAllowed} 項，全數通過）`
      : `次要功能錯誤：${report.secondaryFailed} 項（門檻 ≤ ${report.secondaryMaxAllowed} 項，尚在容許內）`
    : `次要功能錯誤：${report.secondaryFailed} 項（門檻 ≤ ${report.secondaryMaxAllowed} 項，超標 ${secondaryOverBy} 項）`;

  // 統計影響最多評分點的元件（PRIMARY 優先，其次總失敗次數）
  const aggMap = new Map<
    string,
    {
      componentId: string;
      primaryHits: number;
      secondaryHits: number;
      caseIds: Set<string>;
      firstCaseId: string;
      firstFailure: FailureReportItem;
    }
  >();

  for (const c of report.caseResults) {
    for (const f of c.failures) {
      const compId = f.failedComponent || 'SYSTEM';
      const existing = aggMap.get(compId);
      if (existing === undefined) {
        aggMap.set(compId, {
          componentId: compId,
          primaryHits: f.tier === 'PRIMARY' ? 1 : 0,
          secondaryHits: f.tier === 'SECONDARY' ? 1 : 0,
          caseIds: new Set([c.caseId]),
          firstCaseId: c.caseId,
          firstFailure: f,
        });
      } else {
        if (f.tier === 'PRIMARY') existing.primaryHits += 1;
        else existing.secondaryHits += 1;
        existing.caseIds.add(c.caseId);
        // 若首筆原本為 SECONDARY 而後續遇到 PRIMARY，優先指向 PRIMARY 失敗
        if (existing.firstFailure.tier !== 'PRIMARY' && f.tier === 'PRIMARY') {
          existing.firstCaseId = c.caseId;
          existing.firstFailure = f;
        }
      }
    }
  }

  const sorted = Array.from(aggMap.values()).sort((a, b) => {
    const aHasPrimary = a.primaryHits > 0 ? 1 : 0;
    const bHasPrimary = b.primaryHits > 0 ? 1 : 0;
    if (aHasPrimary !== bHasPrimary) return bHasPrimary - aHasPrimary;
    const aScore = a.primaryHits * 3 + a.secondaryHits;
    const bScore = b.primaryHits * 3 + b.secondaryHits;
    if (aScore !== bScore) return bScore - aScore;
    return b.caseIds.size - a.caseIds.size;
  });

  const priorityFixes: PriorityFixSuggestion[] = sorted.slice(0, 2).map((entry) => ({
    componentId: entry.componentId,
    displayName: getCandidateComponentLabel(entry.componentId),
    primaryHits: entry.primaryHits,
    secondaryHits: entry.secondaryHits,
    totalHits: entry.primaryHits + entry.secondaryHits,
    affectedCases: entry.caseIds.size,
    firstCaseId: entry.firstCaseId,
    firstFailure: entry.firstFailure,
  }));

  let prioritySummaryLine: string | null = null;
  if (!report.passed && priorityFixes.length === 1) {
    prioritySummaryLine = `建議先修好 ${priorityFixes[0]!.displayName}（影響 ${priorityFixes[0]!.affectedCases} 個測項、共 ${priorityFixes[0]!.totalHits} 處評分點）。`;
  } else if (!report.passed && priorityFixes.length >= 2) {
    prioritySummaryLine = `建議先修好 ${priorityFixes[0]!.displayName} 與 ${priorityFixes[1]!.displayName}，這兩項影響最多評分點。`;
  }

  return {
    passed: report.passed,
    functionalCaseCount,
    failedPrimaryCaseCount,
    passedFunctionalCaseCount,
    compliancePassed,
    complianceCaseId: complianceCase?.caseId ?? null,
    primaryHeadline,
    secondaryHeadline,
    secondaryWithinLimit,
    secondaryOverBy,
    priorityFixes,
    prioritySummaryLine,
  };
}
