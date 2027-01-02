import type { FailureReportItem } from '@laddernet/core-grader';
import type { ConditionNode, LadderRung } from '@laddernet/core-plc';
import type {
  CrossLayerHint,
  SliceInputWiringSummary,
  SliceOutputWiringSummary,
} from './types.js';

interface ContactUsage {
  rungIndex: number;
  operand: string;
  kind: 'NO' | 'NC' | 'PULSE_UP' | 'PULSE_DOWN';
}

function collectParallelContactOperands(
  node: ConditionNode | null | undefined,
  out: Set<string>,
  insideParallel = false,
): void {
  if (node === null || node === undefined) return;
  switch (node.type) {
    case 'CONTACT_NO':
    case 'CONTACT_NC':
    case 'CONTACT_PULSE_UP':
    case 'CONTACT_PULSE_DOWN':
      if (insideParallel) {
        out.add(node.operand.trim().toUpperCase());
      }
      return;
    case 'PARALLEL':
      for (const child of node.children) {
        collectParallelContactOperands(child, out, true);
      }
      return;
    case 'SERIES':
      for (const child of node.children) {
        collectParallelContactOperands(child, out, insideParallel);
      }
      return;
    default:
      return;
  }
}

function collectRetentiveDevicesFromRungs(
  slicedRungs: ReadonlyArray<{ rung: LadderRung; stlContext?: string }>,
): string[] {
  const found = new Set<string>();
  const checkOperand = (raw: string | undefined): void => {
    if (raw === undefined) return;
    const upper = raw.trim().toUpperCase();
    const mMatch = /^M(\d+)$/.exec(upper);
    if (mMatch !== null) {
      const idx = Number.parseInt(mMatch[1]!, 10);
      if (idx >= 500 && idx <= 1023) found.add(`M${idx}`);
      return;
    }
    const cMatch = /^C(\d+)$/.exec(upper);
    if (cMatch !== null) {
      const idx = Number.parseInt(cMatch[1]!, 10);
      if (idx >= 100 && idx <= 199) found.add(`C${idx}`);
    }
  };
  const walkCond = (node: ConditionNode | null | undefined): void => {
    if (node === null || node === undefined) return;
    switch (node.type) {
      case 'CONTACT_NO':
      case 'CONTACT_NC':
      case 'CONTACT_PULSE_UP':
      case 'CONTACT_PULSE_DOWN':
        checkOperand(node.operand);
        return;
      case 'CONTACT_CMP':
        checkOperand(node.s1);
        checkOperand(node.s2);
        return;
      case 'SERIES':
      case 'PARALLEL':
        for (const child of node.children) walkCond(child);
        return;
      default:
        return;
    }
  };

  for (const { rung } of slicedRungs) {
    walkCond(rung.condition);
    for (const branch of rung.outputs) {
      walkCond(branch.condition);
      const out = branch.output;
      switch (out.type) {
        case 'COIL_OUT':
        case 'COIL_SET':
        case 'COIL_RST':
        case 'COIL_PLS':
        case 'COIL_PLF':
        case 'COIL_ALTP':
        case 'COIL_CNT':
          checkOperand(out.operand);
          break;
        case 'COIL_CMP':
          checkOperand(out.s1);
          checkOperand(out.s2);
          checkOperand(out.dest);
          break;
        case 'COIL_ZRST': {
          const sM = /^M(\d+)$/.exec(out.start.trim().toUpperCase());
          const eM = /^M(\d+)$/.exec(out.end.trim().toUpperCase());
          if (sM && eM) {
            const lo = Math.max(500, Number.parseInt(sM[1]!, 10));
            const hi = Math.min(1023, Number.parseInt(eM[1]!, 10));
            if (lo <= hi) found.add(`M${lo}`);
          }
          const sC = /^C(\d+)$/.exec(out.start.trim().toUpperCase());
          const eC = /^C(\d+)$/.exec(out.end.trim().toUpperCase());
          if (sC && eC) {
            const lo = Math.max(100, Number.parseInt(sC[1]!, 10));
            const hi = Math.min(199, Number.parseInt(eC[1]!, 10));
            if (lo <= hi) found.add(`C${lo}`);
          }
          break;
        }
        default:
          break;
      }
    }
  }
  return Array.from(found);
}

function collectConditionContactUsages(
  node: ConditionNode | null | undefined,
  rungIndex: number,
  out: ContactUsage[],
): void {
  if (node === null || node === undefined) return;
  switch (node.type) {
    case 'CONTACT_NO':
      out.push({ rungIndex, operand: node.operand.trim().toUpperCase(), kind: 'NO' });
      return;
    case 'CONTACT_NC':
      out.push({ rungIndex, operand: node.operand.trim().toUpperCase(), kind: 'NC' });
      return;
    case 'CONTACT_PULSE_UP':
      out.push({ rungIndex, operand: node.operand.trim().toUpperCase(), kind: 'PULSE_UP' });
      return;
    case 'CONTACT_PULSE_DOWN':
      out.push({ rungIndex, operand: node.operand.trim().toUpperCase(), kind: 'PULSE_DOWN' });
      return;
    case 'CONTACT_CMP':
      return;
    case 'INV':
      return;
    case 'SERIES':
    case 'PARALLEL':
      for (const child of node.children) {
        collectConditionContactUsages(child, rungIndex, out);
      }
      return;
  }
}

export interface HintDetectionInput {
  failure: FailureReportItem;
  slicedRungs: ReadonlyArray<{ rung: LadderRung; stlContext?: string }>;
  relevantInputs: ReadonlyArray<SliceInputWiringSummary>;
  relevantOutputs: ReadonlyArray<SliceOutputWiringSummary>;
  targetOutputs: ReadonlyArray<string>;
  /** 若失敗目標屬 HMI 虛擬燈號／數值／警報軟元件，設為 true 以免誤報 MISSING_OUTPUT_WIRING */
  isVirtualHmiTarget?: boolean;
}

/**
 * 確定性跨層靜態規則檢測器：
 * 在不依賴任何外部 LLM 的情況下，提供高可信度跨層除錯線索（同時強化 AI Prompt 與離線降級體驗）。
 */
export function detectCrossLayerHints(input: HintDetectionInput): CrossLayerHint[] {
  const hints: CrossLayerHint[] = [];
  const { failure, slicedRungs, relevantInputs, relevantOutputs, targetOutputs } = input;

  // 1. 硬體安全合規失敗直接定位（涵蓋 Q1 §4 / Q2 §7 / Q3 §9 / Q4 §2 / Q5 §6）
  if (failure.failCode === 'ERR_MC_INTERLOCK_MISSING') {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '外部配線缺少正反轉接觸器常閉硬體互鎖（§6.2）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。請回到「關卡 1：外部接線」，確認 MC1 線圈迴路串接 MC2 常閉輔助接點（MC2b），且 MC2 線圈迴路串接 MC1 常閉輔助接點（MC1b），防止正反轉同時激磁造成主迴路短路。`,
      relatedDevices: ['MC1', 'MC2'],
    });
  } else if (
    failure.failCode === 'ERR_SERVO_OPC_MISSING' ||
    failure.failCode === 'ERR_SERVO_SG_MISSING'
  ) {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '伺服驅動器 SDE-010A2 CN1 電源／參考地接線缺失（§9）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。請回到「關卡 1：外部接線」，確認 CN1-7 (OPC) 已接入外掛 DC 24V+（脈波迴路電源），且 CN1-24 (SG) 已接妥外掛 DC 0V（SON 與 RDY 參考地）。`,
      relatedDevices: ['SERVO', 'OPC', 'SG'],
    });
  } else if (failure.failCode === 'ERR_LIMIT_NOT_LIGHT_ON_NC') {
    const limitRelated = Array.from(new Set([failure.failedComponent, 'LSL', 'LSR']));
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '極限光電感測器未採 Light-ON NC 斷線保護接法（§9）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。請回到「關卡 1：外部接線」，確認左右極限槽型光電（LSL / LSR）之模式接腳 L 已短接至 V+（Light-ON 常閉 NC），確保斷線或遮光時即時觸發極限保護。`,
      relatedDevices: limitRelated,
    });
  } else if (failure.failCode === 'ERR_DOG_NOT_DARK_ON_NO') {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '原點光電感測器 DOG 誤接為 Light-ON 模式（§9）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。請回到「關卡 1：外部接線」，將原點近點感測器 DOG 之模式接腳 L 保持懸空（Dark-ON 常開 NO），使擋片遮光時才導通回傳原點訊號。`,
      relatedDevices: ['DOG'],
    });
  } else if (failure.failCode === 'MPG_X5_CONFLICT') {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '高速計數器 C253 保留端子 X5 遭外部開關佔用衝突（§9）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。手搖輪（MPG）固定使用 X3（A 相）與 X4（B 相）驅動兩相高速計數器 C253，依 FX3U 規範 X5 必須保持空置；請回到「關卡 1：外部接線」將 X5 上的外部開關改接至其他閒置輸入點。`,
      relatedDevices: ['MPG', 'X3', 'X4', 'X5', 'C253'],
    });
  } else if (failure.failCode === 'PROX_POLARITY_MISMATCH') {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '3 線式近接開關（PNP / NPN）與 PLC S/S 極性不符（§七）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。依第 6 題 §七 規定：PNP 型近接開關輸出正極（+24V），PLC 輸入共用端 S/S 須接 0V（源型 Source）；NPN 型輸出負極（0V），S/S 須接 +24V（漏型 Sink）。請回到「關卡 1：外部接線」修正 S/S 與開關公共端極性。`,
      relatedDevices: [failure.failedComponent, 'S/S'],
    });
  } else if (
    failure.failCode === 'PROX_POWER_MISSING' ||
    failure.failCode === 'PROX_POWER_REVERSED'
  ) {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '3 線式近接開關 DC 24V 電源缺失或極性反接（§七）',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。請回到「關卡 1：外部接線」，確認 PXS1–PXS6 的 V+（棕線）接 PLC 內部 +24V、V-（藍線）接 0V，不可漏接或反接。`,
      relatedDevices: [failure.failedComponent],
    });
  } else if (
    failure.failCode === 'ERR_PL_DIRECT_PLC_DRIVE' ||
    failure.failCode === 'ERR_EMO_DIRECT_TO_PLC' ||
    failure.failCode === 'ERR_TH_NOT_FAILSAFE_NC'
  ) {
    hints.push({
      code: 'COMPLIANCE_WIRING_FAULT',
      severity: 'HIGH',
      title: '外部配線違反官方硬體安全規定',
      detail: `${failure.errorMsg}（目標元件：${failure.failedComponent}）。此項屬於外部接線盤硬體配置問題，需回到「關卡 1：外部接線」調整實體接點或串接保護。`,
      relatedDevices: [failure.failedComponent],
    });
  }

  // 2. 目標實體負載無對應有效 PLC 輸出接線（排除已由 HMI 組態解析之虛擬燈號／元素）
  if (
    input.isVirtualHmiTarget !== true &&
    targetOutputs.length === 0 &&
    /^(MC|PL|BZ|SV)/i.test(failure.failedComponent)
  ) {
    hints.push({
      code: 'MISSING_OUTPUT_WIRING',
      severity: 'HIGH',
      title: `實體負載 ${failure.failedComponent} 尚未形成有效 PLC 輸出迴路`,
      detail: `在外部接線網表中找不到驅動 ${failure.failedComponent} 的有效 PLC 輸出 Y 迴路，請確認對應 Y 端子、COM 供電端與中性線 N 是否接妥。`,
      relatedDevices: [failure.failedComponent],
    });
  }

  // 3. 檢查切片內所有 X 接點使用方式，偵測「外部接 NC 又寫常閉（LDI/ANI/ORI）」雙重反轉風險
  const usages: ContactUsage[] = [];
  for (const { rung } of slicedRungs) {
    collectConditionContactUsages(rung.condition, rung.rungIndex, usages);
    for (const branch of rung.outputs) {
      collectConditionContactUsages(branch.condition, rung.rungIndex, usages);
    }
  }

  const inputByAddr = new Map<string, SliceInputWiringSummary>();
  for (const inp of relevantInputs) {
    inputByAddr.set(inp.address, inp);
  }

  // 3a. 外部接單一 NC 接點，但在切片階梯中以常閉接點 (LDI/ANI/ORI) 讀取
  // 僅於「該階梯驅動正常運轉輸出（OUT Y 馬達／指示燈）或串聯於啟動自保持條件中」時觸發，
  // 避免對合法急停／停止／異常觸發階梯（如 LDI X6 → SET S100、LDI X17 → OUT M354、LDI X1 → SET S31）誤報
  const outputByAddr = new Map<string, SliceOutputWiringSummary>();
  for (const out of relevantOutputs) {
    outputByAddr.set(out.address, out);
  }
  const flaggedNcAddrs = new Set<string>();
  for (const u of usages) {
    if (u.kind !== 'NC') continue;
    const inp = inputByAddr.get(u.operand);
    if (inp === undefined) continue;
    const isExternalNc =
      inp.contacts.length === 1 && inp.contacts[0]?.contactType === 'NC';
    if (!isExternalNc || flaggedNcAddrs.has(u.operand)) continue;

    const compId = inp.contacts[0]!.componentId;
    const rungEntry = slicedRungs.find((r) => r.rung.rungIndex === u.rungIndex);
    if (rungEntry === undefined) continue;

    // 判斷該階梯是否直接驅動正常運轉實體輸出 OUT Y（排除單純蜂鳴器／警報燈異常觸發，如 LDI X_ol -> OUT Y0 BZ）
    const drivesNormalRunOutputY = rungEntry.rung.outputs.some((b) => {
      if (b.output.type !== 'COIL_OUT') return false;
      const addr = b.output.operand.trim().toUpperCase();
      if (!addr.startsWith('Y')) return false;
      const mappedOut = outputByAddr.get(addr);
      if (mappedOut !== undefined && mappedOut.loadIds.length > 0) {
        const isPureAlarmLoad = mappedOut.loadIds.every((lid) => /^BZ$/i.test(lid));
        if (isPureAlarmLoad) return false;
      }
      return true;
    });

    // 判斷該階梯是否屬起保停自保持條件（PARALLEL 並聯分支含本階梯任一 COIL_OUT 目標，且非單純急停/異常觸發）
    const parallelOps = new Set<string>();
    collectParallelContactOperands(rungEntry.rung.condition, parallelOps);
    const drivesSelfHoldLatch = rungEntry.rung.outputs.some(
      (b) =>
        b.output.type === 'COIL_OUT' &&
        parallelOps.has(b.output.operand.trim().toUpperCase()),
    );

    if (drivesNormalRunOutputY || drivesSelfHoldLatch) {
      flaggedNcAddrs.add(u.operand);
      hints.push({
        code: 'NC_CONTACT_DOUBLE_INVERSION',
        severity: 'HIGH',
        title: `跨層雙重反轉警告：${u.operand} 外部接常閉（NC）且階梯 R${u.rungIndex} 使用常閉接點`,
        detail: `外部接線顯示 ${u.operand} 連接「${inp.chainLabel}」（平時未動作即為 ON），但第 R${u.rungIndex} 階梯在驅動正常運轉輸出／自保持條件時使用常閉接點（LDI/ANI/ORI ${u.operand}），會造成平時導通條件反轉為 FALSE。請確認是否應改為常開接點（LD/AND ${u.operand}）或調整外部接點型式。`,
        relatedDevices: [u.operand, compId],
      });
    }
  }

  // 3b. 外部積熱電驛 TH / TH1~TH3 若誤接為 NO 接點（卻在程式中被當成常態導通 NC 使用）
  for (const inp of relevantInputs) {
    const first = inp.contacts[0];
    if (
      first !== undefined &&
      /^TH[1-3]?$/i.test(first.componentId) &&
      first.contactType === 'NO'
    ) {
      hints.push({
        code: 'NO_CONTACT_EXPECTED_NC',
        severity: 'HIGH',
        title: `積熱電驛 ${first.componentId} 外部誤接常開（NO）`,
        detail: `${inp.address} 目前連接「${inp.chainLabel}」，依 01300 官方斷線即跳脫（Fail-Safe）規定，積熱電驛 ${first.componentId} 須接常閉 b 接點（NC），否則正常運轉與過載邏輯皆會顛倒。`,
        relatedDevices: [inp.address, first.componentId],
      });
    }
  }

  // 4. 偵測切片內的雙線圈後蓋前覆蓋（相同 Y 或 M 在兩個以上非互斥 STL 區間使用 OUT）
  const outWriters = new Map<string, Array<{ rungIndex: number; stlContext?: string }>>();
  for (const { rung, stlContext } of slicedRungs) {
    for (const branch of rung.outputs) {
      if (branch.output.type === 'COIL_OUT') {
        const target = branch.output.operand.trim().toUpperCase();
        if (target.startsWith('Y') || target.startsWith('M')) {
          const list = outWriters.get(target) ?? [];
          list.push(
            stlContext !== undefined
              ? { rungIndex: rung.rungIndex, stlContext }
              : { rungIndex: rung.rungIndex },
          );
          outWriters.set(target, list);
        }
      }
    }
  }

  for (const [dev, writers] of outWriters.entries()) {
    if (writers.length < 2) continue;
    // 不同 STL 區間允許合法重複 OUT；只有同為主母線（undefined）或同一 STL 區間出現多次 OUT，或主母線與 STL 混寫，才屬雙線圈覆蓋
    const mainBusWriters = writers.filter((w) => w.stlContext === undefined);
    const sameStlDuplicates = new Map<string, number[]>();
    for (const w of writers) {
      if (w.stlContext !== undefined) {
        const arr = sameStlDuplicates.get(w.stlContext) ?? [];
        arr.push(w.rungIndex);
        sameStlDuplicates.set(w.stlContext, arr);
      }
    }

    const hasSameStlDup = Array.from(sameStlDuplicates.values()).some((arr) => arr.length >= 2);
    // 允許三菱 FX 課本經典「主母線在 STL 之前設預設輸出（如 Step 8/14），再由互斥 STL 區間覆寫」寫法；
    // 僅在「主母線出現 2 次以上 OUT」或「主母線 OUT 置於 STL 之後強制覆蓋前段步進輸出」時才判定雙線圈覆蓋！
    const minStlRung = writers
      .filter((w) => w.stlContext !== undefined)
      .reduce((acc, w) => Math.min(acc, w.rungIndex), Number.POSITIVE_INFINITY);
    const hasMainAfterStl =
      sameStlDuplicates.size >= 1 &&
      mainBusWriters.some((w) => w.rungIndex > minStlRung);
    const hasMainConflict = mainBusWriters.length >= 2 || hasMainAfterStl;

    if (hasMainConflict || hasSameStlDup) {
      const rungLabels = writers.map((w) => `R${w.rungIndex}`).join('、');
      hints.push({
        code: 'DOUBLE_COIL_OVERRIDE',
        severity: 'HIGH',
        title: `偵測到雙線圈覆蓋（後蓋前）：OUT ${dev}`,
        detail: `切片中共有 ${writers.length} 處階梯（${rungLabels}）對 ${dev} 執行普通輸出 OUT，依 PLC 掃描「後蓋前」規則，前者運算結果會被後者無條件覆寫，請合併條件於單一 OUT 或改以 SET/RST（或互斥 STL 步進區間）控制。`,
        relatedDevices: [dev],
      });
    }
  }

  // 5. 外部 COM 安全保護與輔點串接資訊（提醒檢查實體層連動）
  for (const out of relevantOutputs) {
    if (out.comContacts.length > 0) {
      const cText = out.comContacts.map((c) => `${c.componentId}(${c.contactType})`).join(' + ');
      hints.push({
        code: 'COM_SAFETY_INTERLOCK',
        severity: 'INFO',
        title: `${out.address}（${out.comGroup}）受外部硬體接點 ${cText} 串聯切斷`,
        detail: `即使 PLC 內部 ${out.address}=ON，若外部 ${cText} 未閉合（例如安全電驛 SR 處於急停或 CB1/CB2 故障鎖定），實體負載 ${out.loadIds.join('/')} 仍無法得電。`,
        relatedDevices: [out.address, ...out.loadIds, ...out.comContacts.map((c) => c.componentId)],
      });
    }
    if (out.seriesContacts.length > 0) {
      const sText = out.seriesContacts.map((c) => `${c.componentId}(${c.contactType})`).join(' + ');
      hints.push({
        code: 'AUX_CONTACT_INTERLOCK',
        severity: 'INFO',
        title: `實體負載 ${out.loadIds.join('/')} 外部串接輔助接點 ${sText}`,
        detail: `外部接線顯示 ${out.address} → ${out.chainLabel}，故欲點亮 ${out.loadIds.join('/')}，須同時確保對應接觸器線圈吸合（使 ${sText} 閉合）且 ${out.address} 導通。`,
        relatedDevices: [out.address, ...out.loadIds, ...out.seriesContacts.map((c) => c.componentId)],
      });
    }
  }

  // 6. FX3U 停電保持區（M500–M1023 / C100–C199）防踩坑提示
  const retentiveDevices = collectRetentiveDevicesFromRungs(slicedRungs);
  const failureContextText = `${failure.failCode} ${failure.caseName} ${failure.errorMsg}`;
  const isPowerOrLatchContext =
    /POWER|OUTAGE|RESTART|NFB|COLD|RETENT|LOCK|LATCH|INIT|OUTPUT_CONFIRM|停電|斷電|復電|重啟|開機|初始|鎖定|未復歸|歸零/i.test(
      failureContextText,
    );
  if (retentiveDevices.length > 0 && isPowerOrLatchContext) {
    hints.push({
      code: 'LATCHED_DEVICE_RETENTION_HINT',
      severity: 'MEDIUM',
      title: `偵測到使用 FX3U 停電保持區軟元件（${retentiveDevices.slice(0, 4).join('、')}）`,
      detail: `切片階梯使用了三菱 FX3U 停電保持區（M500–M1023 或 C100–C199），於 NFB 斷電重啟後仍會保留原值而不會自動歸零。若該位元／計數器用作一般狀態旗標或故障鎖定，請改用一般區（M0–M499 / C0–C99），或於開機脈波 M8002 明確執行 RST / ZRST 重置。`,
      relatedDevices: retentiveDevices,
    });
  }

  return hints;
}
