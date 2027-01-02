import {
  analyzeWireColors,
  createWiringSolver,
  type IoMappingReport,
  type Netlist,
  type WiringSolveResult,
} from '@laddernet/core-wiring';
import { runComplianceChecks } from '../compliance.js';
import {
  collectOutputAddresses,
  type QuestionWiringPowerSpec,
  type WiringStageCheckItem,
  type WiringStageValidationResult,
} from './shared.js';

export const Q6_WIRING_NORMAL_INPUTS: Record<string, boolean> = {
  NFB: true,
  COS_1: false,
  COS_2: false,
  PB1: false,
  PB2: false,
  PB3: false,
  PB4: false,
  PB5: false,
  PB6: false,
  EMS: false,
  SMC_OL: false,
  INV_OL: false,
  SMC_BYPASS: false,
  PXS1: false,
  PXS2: false,
  PXS3: false,
  PXS4: false,
  PXS5: false,
  PXS6: false,
  MC1: false,
  MC2: false,
};

export const Q6_WIRING_ACTUATED_INPUTS: Record<string, boolean> = {
  ...Q6_WIRING_NORMAL_INPUTS,
  COS_1: true,
  COS_2: true,
  PB1: true,
  PB2: true,
  PB3: true,
  PB4: true,
  PB5: true,
  PB6: true,
  EMS: true,
  SMC_OL: true,
  INV_OL: true,
  SMC_BYPASS: true,
  PXS1: true,
  PXS2: true,
  PXS3: true,
  PXS4: true,
  PXS5: true,
  PXS6: true,
};

const Q6_PXS_IDS = ['PXS1', 'PXS2', 'PXS3', 'PXS4', 'PXS5', 'PXS6'] as const;
const Q6_REQUIRED_SWITCH_IDS = [
  'COS_1',
  'COS_2',
  'PB1',
  'PB2',
  'PB3',
  'PB4',
  'PB5',
] as const;
const Q6_AC_LOAD_IDS = [
  'BZ',
  'PL1',
  'PL2',
  'PL3',
  'PL4',
  'PL5',
  'PL6',
  'MC1',
  'MC2',
] as const;

function resolveExpectedInputType(
  netlist: Netlist,
  powerSpec: QuestionWiringPowerSpec,
): 'PNP' | 'NPN' {
  if (powerSpec.plcInputType === 'PNP' || powerSpec.plcInputType === 'NPN') {
    return powerSpec.plcInputType;
  }
  const proxNode = netlist.nodes.find(
    (n) =>
      (n.type === 'PROX_OUT' || n.type === 'PROX_VPOS' || n.type === 'PROX_VNEG') &&
      n.sensorPolarity !== undefined,
  );
  return proxNode?.sensorPolarity ?? 'PNP';
}

/**
 * 01300 第六題「污水池排放控制」（01300-10802106）第 1 關外部接線 10 大項審核器：
 * - 支援傳入 plcInputType: 'PNP' | 'NPN'（預設依場地網表近接極性判定，PNP 須 S/S→0V、NPN 須 S/S→+24V）
 * - SMC_OL 與 INV_OL 同時相容「雙 1b 串聯進單一 X（如 X17）」與「各接獨立 1b 進兩個 X」
 * - SMC_BYPASS（如 X7）為標準選配：有接不可撞點、未接改用計時器亦可過審
 * - INV_COM / INV_FWD / INV_SPS 須走獨立無電壓乾接點低壓群組（如 COM4/Y14/Y15），嚴禁混接 AC 220V
 */
export function validateQ6WiringStage(
  netlist: Netlist,
  ioMapping: IoMappingReport,
  powerSpec: QuestionWiringPowerSpec,
): WiringStageValidationResult {
  const checks: WiringStageCheckItem[] = [];
  const expectedType = resolveExpectedInputType(netlist, powerSpec);
  const { allOutAddrs, allYTrue } = collectOutputAddresses(netlist);
  const normalInputs = Q6_WIRING_NORMAL_INPUTS;
  const actuatedInputs = Q6_WIRING_ACTUATED_INPUTS;

  // === 1. 無交直流短路、混接、極性衝突或非法八進位位址 ===
  // 單一建圖快取 solver 貫穿全部 10 項檢核，避免重複重建 Graphology 圖形
  // 注意：PROX_POWER_REVERSED、PROX_POLARITY_MISMATCH 以及因近接感測器極性反轉連帶觸發於近接輸入腳位之
  // POLARITY_MISMATCH 由 #3 CHECK_Q6_SS_POLARITY 與 #4 CHECK_Q6_PXS_WIRING 專責攔截，
  // 不列為全盤 criticalCodes，避免「僅切換極性並保留現有導線」時連帶將無關的 AC 受電／AC 負載／線色連鎖判錯
  const solver = createWiringSolver(netlist);
  const idleSolve = solver.solve(normalInputs, {});
  const activeSolve = solver.solve(actuatedInputs, allYTrue);
  const proxMismatchXNodeIds = new Set<string>();
  const mismatchedProxAddrs = new Set<string>(
    Object.values(idleSolve.proxChannel?.sensors ?? {})
      .filter((s) => !s.polarityMatchesSs && s.outInputAddress !== null)
      .map((s) => s.outInputAddress!),
  );
  if (mismatchedProxAddrs.size > 0) {
    for (const node of netlist.nodes) {
      if (node.type === 'PLC_IN' && node.address !== undefined && mismatchedProxAddrs.has(node.address)) {
        proxMismatchXNodeIds.add(node.id);
      }
    }
  }
  const criticalCodes = new Set([
    'SHORT_CIRCUIT',
    'AC_SHORT_CIRCUIT',
    'AC_DC_MIXED',
    'DC_SOURCE_CONFLICT',
    'POLARITY_MISMATCH',
    'INVALID_ADDRESS',
  ]);
  const criticalDiags = [...idleSolve.diagnostics, ...activeSolve.diagnostics].filter((d) => {
    if (!criticalCodes.has(d.code)) return false;
    // 排除因近接感測器極性與 S/S 相反而在 PXS 輸入腳位衍生之 POLARITY_MISMATCH（由 #3/#4 專責回報）
    if (
      d.code === 'POLARITY_MISMATCH' &&
      proxMismatchXNodeIds.size > 0 &&
      d.involvedNodeIds?.some((id) => proxMismatchXNodeIds.has(id)) === true
    ) {
      return false;
    }
    return true;
  });
  const hasShortOrConflict =
    idleSolve.shortCircuit || activeSolve.shortCircuit || criticalDiags.length > 0;

  checks.push({
    id: 'CHECK_NO_SHORT_OR_CONFLICT',
    title: '無交直流短路、混接、極性衝突或位址錯誤',
    passed: !hasShortOrConflict,
    detail: !hasShortOrConflict
      ? '交直流迴路隔離正確、無電源短路與位址衝突'
      : criticalDiags.map((d) => d.message).join('；'),
  });

  // === 2. PLC AC 220V 受電（本題使用 FX3U-32MR 內建 DC 24V，免外掛 PSU） ===
  const hasPlcAcTerminals =
    netlist.nodes.some((n) => n.type === 'PLC_AC_L') &&
    netlist.nodes.some((n) => n.type === 'PLC_AC_N');
  const plcAcOk = !hasPlcAcTerminals || ioMapping.plcAcPowered;
  const powerOk = !hasShortOrConflict && plcAcOk;

  checks.push({
    id: 'CHECK_PLC_AC_POWER',
    title: 'PLC 交流受電（AC 220V L / N）',
    passed: powerOk,
    detail: powerOk
      ? 'PLC 左側 L / N 端子已正確接入 AC 220V 控制電源（可直接使用內建 DC 24V/0V）'
      : hasShortOrConflict
        ? '請先排除短路或交直流混接'
        : 'PLC 左側 L / N 尚未接入控制電源 AC 220V（請使用交流黃線）',
  });

  // === 3. §七 PLC S/S 輸入共用端極性須符合所選近接開關型式（PNP→0V 源型 / NPN→+24V 漏型） ===
  const expectedPolarity = expectedType === 'PNP' ? 'SOURCE' : 'SINK';
  const ssPolarityOk = powerOk && ioMapping.polarity === expectedPolarity;
  checks.push({
    id: 'CHECK_Q6_SS_POLARITY',
    title: `§七 PLC S/S 輸入共用端極性（${expectedType} 型須採 ${
      expectedType === 'PNP' ? 'S/S → 0V 源型' : 'S/S → +24V 漏型'
    }）`,
    passed: ssPolarityOk,
    detail: ssPolarityOk
      ? `已偵測 ${ioMapping.polarityLabel}，完全符合場地 ${expectedType} 型近接開關規定`
      : !powerOk
        ? '請先完成 PLC AC 220V 受電並排除短路'
        : `場地設定為 ${expectedType} 型近接開關，依 §七 規定 PLC S/S 須接 ${
            expectedType === 'PNP' ? '0V（源型 Source）' : '+24V（漏型 Sink）'
          }，目前為：${ioMapping.polarityLabel}`,
  });

  // === 4. 6 顆 3 線式水位近接開關 PXS1–PXS6（極性、V+/V- 供電與獨立 X 輸入） ===
  const pxsErrors: string[] = [];
  const xToInputs = new Map<string, string[]>();
  const recordXOwner = (xAddr: string, owner: string): void => {
    const list = xToInputs.get(xAddr) ?? [];
    if (!list.includes(owner)) list.push(owner);
    xToInputs.set(xAddr, list);
  };

  if (ssPolarityOk) {
    const proxMap = idleSolve.proxChannel?.sensors ?? {};
    const pxsUsedX = new Map<string, string[]>();
    for (const pxsId of Q6_PXS_IDS) {
      const st = proxMap[pxsId];
      if (st === undefined) {
        pxsErrors.push(`${pxsId} 尚未配置 3 線式近接開關端子`);
        continue;
      }
      if (st.polarity !== expectedType) {
        pxsErrors.push(`${pxsId} 型式為 ${st.polarity}，與場地設定（${expectedType}）不符`);
        continue;
      }
      if (st.powerState === 'REVERSED') {
        pxsErrors.push(`${pxsId} DC 24V 電源反接（V+ 須接 +24V、V- 須接 0V）`);
        continue;
      }
      if (st.powerState !== 'OK') {
        pxsErrors.push(`${pxsId} 尚未接入 DC 24V 電源（V+ 與 V-）`);
        continue;
      }
      if (!st.polarityMatchesSs) {
        pxsErrors.push(`${pxsId} 極性與 PLC S/S 不匹配`);
        continue;
      }
      const offRes = solver.solve({ ...normalInputs, [pxsId]: false }, {});
      const onRes = solver.solve({ ...normalInputs, [pxsId]: true }, {});
      const changed: string[] = [];
      for (const xKey of new Set([
        ...Object.keys(offRes.plcInputs),
        ...Object.keys(onRes.plcInputs),
      ])) {
        if (Boolean(offRes.plcInputs[xKey]) !== Boolean(onRes.plcInputs[xKey])) {
          changed.push(xKey);
        }
      }
      if (changed.length !== 1) {
        pxsErrors.push(
          changed.length === 0
            ? `${pxsId} 的 OUT 訊號線尚未有效導通至 PLC 輸入點 X`
            : `${pxsId} 同時連動多個輸入點（${changed.join('/')}）`,
        );
      } else {
        const xAddr = changed[0]!;
        const list = pxsUsedX.get(xAddr) ?? [];
        list.push(pxsId);
        pxsUsedX.set(xAddr, list);
        recordXOwner(xAddr, pxsId);
      }
    }
    for (const [xAddr, ids] of pxsUsedX.entries()) {
      if (ids.length > 1) {
        pxsErrors.push(`${ids.join(' / ')} 共用同一輸入點 ${xAddr}`);
      }
    }
  } else {
    pxsErrors.push('請先完成 PLC 受電與正確的 S/S 極性接線');
  }

  const pxsPassed = ssPolarityOk && pxsErrors.length === 0;
  checks.push({
    id: 'CHECK_Q6_PXS_WIRING',
    title: `3 線式水位近接開關 PXS1–PXS6（${expectedType} 供電與獨立 6 點 X）`,
    passed: pxsPassed,
    detail: pxsPassed
      ? `PXS1–PXS6（${expectedType}）電源極性正確且各自獨立接入不同 PLC 輸入點`
      : pxsErrors.join('；'),
  });

  // === 5. 現場控制輸入（COS_1 / COS_2 / PB1–PB5 獨立接入，SMC_BYPASS 選配不撞點） ===
  const missingInputs: string[] = [];
  const sharedInputConflicts: string[] = [];
  let smcBypassAddr: string | null = null;

  if (ssPolarityOk) {
    const probeInput = (compId: string): string[] => {
      const offRes = solver.solve({ ...normalInputs, [compId]: false }, {});
      const onRes = solver.solve({ ...normalInputs, [compId]: true }, {});
      const changed: string[] = [];
      for (const xKey of new Set([
        ...Object.keys(offRes.plcInputs),
        ...Object.keys(onRes.plcInputs),
      ])) {
        if (Boolean(offRes.plcInputs[xKey]) !== Boolean(onRes.plcInputs[xKey])) {
          changed.push(xKey);
        }
      }
      return changed.sort();
    };

    for (const swId of Q6_REQUIRED_SWITCH_IDS) {
      const changed = probeInput(swId);
      if (changed.length === 0) {
        missingInputs.push(swId);
      } else {
        for (const xAddr of changed) recordXOwner(xAddr, swId);
      }
    }

    // PB6 (EMS) 獨立佔點登記
    for (const xAddr of probeInput('PB6')) {
      recordXOwner(xAddr, 'PB6');
    }

    // SMC_OL / INV_OL 合法允許「串聯共用同一 X」或「各自獨立 X」，對其他輸入視為 OL 群組佔點
    const olXSet = new Set<string>([...probeInput('SMC_OL'), ...probeInput('INV_OL')]);
    for (const xAddr of olXSet) {
      recordXOwner(xAddr, 'OL(SMC/INV)');
    }

    // SMC_BYPASS（標準選配）：有接則須獨立不撞點，未接亦容許過審（改用 PLC 3s 計時器）
    const bypassChanged = probeInput('SMC_BYPASS');
    if (bypassChanged.length === 1) {
      smcBypassAddr = bypassChanged[0]!;
      recordXOwner(smcBypassAddr, 'SMC_BYPASS');
    } else if (bypassChanged.length > 1) {
      sharedInputConflicts.push(`SMC_BYPASS 同時連動 ${bypassChanged.join('/')}`);
    }

    for (const [xAddr, owners] of xToInputs.entries()) {
      if (owners.length > 1) {
        sharedInputConflicts.push(`${owners.join(' / ')} 共用 ${xAddr}`);
      }
    }
  }

  const requiredInputsPassed =
    ssPolarityOk && missingInputs.length === 0 && sharedInputConflicts.length === 0;
  checks.push({
    id: 'CHECK_Q6_REQUIRED_INPUTS',
    title: '現場控制輸入獨立接入（COS / PB1–PB5，SMC_BYPASS 選配）',
    passed: requiredInputsPassed,
    detail: requiredInputsPassed
      ? smcBypassAddr !== null
        ? `COS(1/2) 與 PB1–PB5 均獨立接入，緩啟動旁路 SMC_BYPASS 已接入 ${smcBypassAddr}`
        : 'COS(1/2) 與 PB1–PB5 均獨立接入（未接 SMC_BYPASS，可於程式使用 3 秒計時器代替）'
      : !ssPolarityOk
        ? '請先完成 PLC 受電與 S/S 極性接線'
        : [
            missingInputs.length > 0
              ? `以下輸入元件尚未接入 PLC：${missingInputs.join('、')}`
              : '',
            sharedInputConflicts.length > 0
              ? `偵測到輸入點撞點衝突：${sharedInputConflicts.join('；')}`
              : '',
          ]
            .filter(Boolean)
            .join('；'),
  });

  // === 6. §六.3 緊急停止開關 PB6 (EMS) 1b NC 斷線等同急停 ===
  const emsComp = runComplianceChecks(netlist, {
    clauseLabel: '§六 其它規定',
    failSafeNcComponents: ['PB6'],
  });
  const emsPassed = ssPolarityOk && emsComp.failures.length === 0;
  checks.push({
    id: 'CHECK_Q6_EMS_FAILSAFE_NC',
    title: '§六.3 緊急停止 PB6 (EMS) 1b NC 斷線保護',
    passed: emsPassed,
    detail: emsPassed
      ? 'PB6 (EMS) 採常閉 b 接點（NC），壓下或斷線均等同緊急停止'
      : !ssPolarityOk
        ? '請先完成 PLC 受電與 S/S 極性接線'
        : emsComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 7. §六.2 緩啟動器／變頻器過載（SMC_OL / INV_OL）1b NC 斷線保護（支援串聯單 X 或獨立雙 X） ===
  const olComp = runComplianceChecks(netlist, {
    clauseLabel: '§六 其它規定',
    failSafeNcComponents: ['SMC_OL', 'INV_OL'],
  });
  const olPassed = ssPolarityOk && olComp.failures.length === 0;
  checks.push({
    id: 'CHECK_Q6_OL_FAILSAFE_NC',
    title: '§六.2 緩啟動器／變頻器過載接點（SMC_OL / INV_OL）1b NC 斷線保護',
    passed: olPassed,
    detail: olPassed
      ? 'SMC_OL 與 INV_OL 均採常閉 b 接點（NC）斷線即跳脫（支援雙 1b 串聯單一 X 或各接獨立 X）'
      : !ssPolarityOk
        ? '請先完成 PLC 受電與 S/S 極性接線'
        : olComp.failures.map((f) => f.errorMsg).join('；'),
  });

  // === 8. 交流 220V 輸出負載獨立驅動（BZ / PL1–PL6 含 PL3 代測 SV / MC1 / MC2） ===
  const acLoadErrors: string[] = [];
  const usedYOwners = new Map<string, string[]>();
  const recordYOwner = (yAddr: string, owner: string): void => {
    const list = usedYOwners.get(yAddr) ?? [];
    if (!list.includes(owner)) list.push(owner);
    usedYOwners.set(yAddr, list);
  };
  const acComGroups = new Set<string>();
  const yResCache = new Map<string, WiringSolveResult>();

  if (powerOk) {
    for (const yAddr of allOutAddrs) {
      yResCache.set(yAddr, solver.solve(normalInputs, { [yAddr]: true }));
    }

    for (const loadId of Q6_AC_LOAD_IDS) {
      if (idleSolve.plantLoads[loadId] === true) {
        acLoadErrors.push(`${loadId} 在 PLC 全輸出 OFF 時常時通電（疑為直連電源）`);
        continue;
      }
      const drivers: string[] = [];
      for (const yAddr of allOutAddrs) {
        if (yResCache.get(yAddr)!.plantLoads[loadId] === true) {
          drivers.push(yAddr);
        }
      }
      if (drivers.length === 0) {
        acLoadErrors.push(`${loadId} 尚未構成有效 AC 220V PLC 輸出迴路`);
      } else {
        for (const yAddr of drivers) {
          recordYOwner(yAddr, loadId);
          const mapped = ioMapping.outputs.find((o) => o.address === yAddr);
          if (mapped !== undefined) {
            if (mapped.powerDomain !== 'AC') {
              acLoadErrors.push(`${loadId}（${yAddr}）屬 AC 220V 負載，所屬 ${mapped.comGroup} 須接交流電源`);
            } else {
              acComGroups.add(mapped.comGroup);
            }
          }
        }
      }
    }

    for (const [yAddr, owners] of usedYOwners.entries()) {
      if (owners.length > 1) {
        acLoadErrors.push(`${owners.join(' / ')} 共用同一輸出點 ${yAddr}`);
      }
    }
  } else {
    acLoadErrors.push('請先完成 PLC AC 220V 電源接線');
  }

  const acLoadsPassed = powerOk && acLoadErrors.length === 0;
  checks.push({
    id: 'CHECK_Q6_AC_LOADS',
    title: 'AC 220V 負載獨立輸出（BZ / PL1–PL6 含 PL3 代 SV / MC1 / MC2）',
    passed: acLoadsPassed,
    detail: acLoadsPassed
      ? '全部 9 項 AC 220V 負載（含 §六.1 PL3 代測 SV）均各自獨立受控'
      : acLoadErrors.join('；'),
  });

  // === 9. 驅動器控制訊號（SMC_START 輔助電驛 R ＋ INV_COM/FWD/SPS 獨立無電壓乾接點） ===
  // 直接複用 #8 之 idleSolve 與 yResCache，零重複求解
  const driveErrors: string[] = [];
  if (powerOk) {
    const probeDriveLoad = (loadId: 'SMC_START' | 'INV_FWD' | 'INV_SPS'): string[] => {
      if (idleSolve.plantLoads[loadId] === true) {
        driveErrors.push(`${loadId} 在 PLC 全輸出 OFF 時已導通（請由 PLC 獨立 Y 點控制）`);
        return [];
      }
      const drivers: string[] = [];
      for (const yAddr of allOutAddrs) {
        const res = yResCache.get(yAddr);
        if (res?.plantLoads[loadId] === true) {
          drivers.push(yAddr);
        }
      }
      if (drivers.length === 0) {
        driveErrors.push(
          loadId === 'SMC_START'
            ? '緩啟動器啟動電驛 SMC_START (R) 尚未接妥 PLC 輸出迴路'
            : `變頻器 ${loadId} 尚未構成乾接點控制迴路（請將獨立輸出共用端如 COM4 接至 INV COM，並由獨立 Y 接至 ${loadId}）`,
        );
      } else {
        for (const yAddr of drivers) {
          recordYOwner(yAddr, loadId);
        }
      }
      return drivers;
    };

    const smcDrivers = probeDriveLoad('SMC_START');
    const fwdDrivers = probeDriveLoad('INV_FWD');
    const spsDrivers = probeDriveLoad('INV_SPS');

    // 確認變頻器乾接點 COM 群組與 AC 負載群組完全隔離
    for (const yAddr of [...fwdDrivers, ...spsDrivers]) {
      const mapped = ioMapping.outputs.find((o) => o.address === yAddr);
      if (mapped !== undefined && acComGroups.has(mapped.comGroup)) {
        driveErrors.push(
          `變頻器邏輯端 ${yAddr} 不可與 AC 220V 負載共用 ${mapped.comGroup}（須使用獨立 COM 接至 INV COM）`,
        );
      }
    }

    // 檢查 SMC_START / INV_FWD / INV_SPS 彼此及與 AC 負載無 Y 點撞點
    for (const [yAddr, owners] of usedYOwners.entries()) {
      const involvesDrive = owners.some(
        (o) => o === 'SMC_START' || o === 'INV_FWD' || o === 'INV_SPS',
      );
      if (involvesDrive && owners.length > 1) {
        driveErrors.push(`${owners.join(' / ')} 共用同一輸出點 ${yAddr}`);
      }
    }

    // 若 SMC_START 接了非 AC 也非 DC（異常域）亦回報
    for (const yAddr of smcDrivers) {
      const mapped = ioMapping.outputs.find((o) => o.address === yAddr);
      if (mapped !== undefined && mapped.powerDomain === 'NONE') {
        driveErrors.push(`SMC_START (${yAddr}) 所屬 ${mapped.comGroup} 尚未接通線圈電源（AC 220V 或 DC 24V）`);
      }
    }
  } else {
    driveErrors.push('請先完成 PLC AC 220V 電源接線');
  }

  const drivePassed = powerOk && driveErrors.length === 0;
  checks.push({
    id: 'CHECK_Q6_DRIVE_SIGNALS',
    title: '緩啟動器（SMC_START）與變頻器乾接點（INV_COM / FWD / SPS）',
    passed: drivePassed,
    detail: drivePassed
      ? '緩啟動器 R 與變頻器 FWD / SPS（獨立無電壓乾接點）皆已正確接妥且隔離無誤'
      : driveErrors.join('；'),
  });

  // === 10. 交直流導線選色規範（AC 黃線 / DC 藍線，含 PXS 與 INV 低壓邏輯端） ===
  const colorDiags = analyzeWireColors(netlist, { requireExplicitColor: true });
  const colorPassed =
    netlist.edges.length > 0 && !hasShortOrConflict && colorDiags.length === 0;
  checks.push({
    id: 'CHECK_WIRE_COLORS',
    title: '交直流導線選色規範（AC 220V 黃線 / DC 24V 與變頻器邏輯藍線）',
    passed: colorPassed,
    detail: colorPassed
      ? '全部交流與直流（含 3 線近接開關與變頻器邏輯）導線選色皆符合規定'
      : netlist.edges.length === 0
        ? '尚未拉設任何導線（請使用藍線接 DC 24V／變頻器邏輯、黃線接 AC 220V）'
        : colorDiags
            .slice(0, 3)
            .map((d) => d.message)
            .join('；'),
  });

  const passedCount = checks.filter((c) => c.passed).length;

  return {
    questionId: 'q6',
    passed: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
    ioMapping,
  };
}
