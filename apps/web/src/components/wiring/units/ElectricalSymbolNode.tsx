import { Position, type Node, type NodeProps } from '@xyflow/react';
import { IconSwitchHorizontal, IconX } from '@tabler/icons-react';
import { useContext } from 'react';
import { getQuestionUi } from '../../../questions/registry.js';
import {
  BreakerSymbolSvg,
  BzSymbolSvg,
  Cos3PosSymbolSvg,
  CosSymbolSvg,
  EmsButtonSymbolSvg,
  FloatSwitchSymbolSvg,
  LevelSwitchSymbolSvg,
  LimitSwitchSymbolSvg,
  McAuxSymbolSvg,
  McCoilSymbolSvg,
  MpgSymbolSvg,
  PbSymbolSvg,
  PhotoContactSymbolSvg,
  PhotoSensorSymbolSvg,
  PlSymbolSvg,
  Prox3WireSymbolSvg,
  SrContactSymbolSvg,
  ThSymbolSvg,
} from '../../ElectricalSymbols.js';
import {
  BoardInteractionContext,
  TerminalHandle,
  type SrRemoteLink,
  type SymbolDeviceNodeData,
} from '../WiringContext.js';

/**
 * 全直式標準工業配線 SVG 電氣符號節點（跨題通用；Part B 將新增四端子光電、MPG 與三段 COS 雙接點）。
 */
export function ElectricalSymbolNode({
  data,
  selected,
}: NodeProps<Node<SymbolDeviceNodeData, 'elecSymbol'>>) {
  const { hoveredSrLink, setHoveredSrLink } = useContext(BoardInteractionContext);
  const spec = getQuestionUi(data.questionId).wiringCatalog.byId[data.compId];
  if (!spec) return null;
  const shortSet = new Set(data.shortNodeIds);
  const supportsAb =
    spec.kind === 'PB' ||
    spec.kind === 'TH' ||
    spec.kind === 'EMS' ||
    spec.kind === 'LIMIT_SW';

  const selectionOverlay = selected ? (
    <>
      <button
        type="button"
        className="elec-sel-del nodrag nopan"
        aria-label={`刪除 ${spec.shortLabel}`}
        title={`刪除 ${spec.shortLabel} 及相連導線（或按 Delete）`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          data.onRemoveComponent(spec.id);
        }}
      >
        <IconX size={11} />
      </button>
      {supportsAb && (
        <button
          type="button"
          className="elec-sel-ab nodrag nopan"
          aria-label={`切換 ${spec.shortLabel} 常開常閉`}
          title="原地切換常開 (a) / 常閉 (b) 接點（保留已連導線）"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            data.onToggleContactType(spec.id);
          }}
        >
          <IconSwitchHorizontal size={9} />
          <span>{(data.contactType ?? 'NO') === 'NO' ? 'a→b' : 'b→a'}</span>
        </button>
      )}
    </>
  ) : null;

  // 1. 直式按鈕 PB、積熱電驛 TH 與急停按鈕 EMS（皆支援 a/b 原地切換）
  if (supportsAb) {
    const cType = data.contactType ?? 'NO';
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-vswitch kind-${spec.kind.toLowerCase()} ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          data.onToggleContactType(spec.id);
        }}
        title={`${spec.shortLabel}（點擊選取拖移或右上角 × 刪除；右鍵可切換 a/b 接點）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 A`}
        />
        {spec.kind === 'PB' ? (
          <PbSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : spec.kind === 'EMS' ? (
          <EmsButtonSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : spec.kind === 'LIMIT_SW' ? (
          <LimitSwitchSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : (
          <ThSymbolSvg contactType={cType} label={spec.shortLabel} tripped={!data.active} />
        )}
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 B`}
        />
      </div>
    );
  }

  // 1.5 直式水塔浮球液位開關（LS1D / LS1U）、第 4 題儲料桶料位偵測器（LT1–LT3）與第 5 題對照型光電感測器接點（PH）
  if (spec.kind === 'FLOAT' || spec.kind === 'LEVEL_SW' || spec.kind === 'PHOTO_CONTACT') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-vswitch kind-float ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 A`}
        />
        {spec.kind === 'PHOTO_CONTACT' ? (
          <PhotoContactSymbolSvg label={spec.shortLabel} active={data.active} />
        ) : spec.kind === 'LEVEL_SW' ? (
          <LevelSwitchSymbolSvg label={spec.shortLabel} active={data.active} />
        ) : (
          <FloatSwitchSymbolSvg label={spec.shortLabel} active={data.active} />
        )}
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 B`}
        />
      </div>
    );
  }

  // 1.6 直式 3 線式 PNP/NPN 水位近接開關（第 6 題 PXS1–PXS6：頂部 V+ 棕 / V- 藍，底部 OUT 黑）
  if (spec.kind === 'PROX_3WIRE') {
    const [pinVp, pinVn, pinOut] = spec.pinIds;
    const polarity = data.sensorPolarity ?? data.proxStatus?.polarity ?? 'PNP';
    const hasProxErr =
      data.proxStatus?.powerState === 'REVERSED' ||
      (data.proxStatus !== undefined && !data.proxStatus.polarityMatchesSs);
    return (
      <div
        className={`elec-node kind-prox3 ${data.active ? 'is-live' : ''} ${hasProxErr ? 'is-prox-err' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（目前型式：${polarity}；V+ 接 +24V、V- 接 0V、OUT 接 PLC X）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinVp!}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '26%' }}
          isShort={shortSet.has(pinVp!)}
          title={`${spec.shortLabel} 電源正極 V+ (棕線，接 +24V)`}
        />
        <TerminalHandle
          pinId={pinVn!}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '74%' }}
          isShort={shortSet.has(pinVn!)}
          title={`${spec.shortLabel} 電源負極 V- (藍線，接 0V)`}
        />
        <Prox3WireSymbolSvg
          label={spec.shortLabel}
          polarity={polarity}
          active={data.active}
          error={hasProxErr}
        />
        <TerminalHandle
          pinId={pinOut!}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinOut!)}
          title={`${spec.shortLabel} 訊號輸出 OUT (黑線，${polarity} 型接 PLC X)`}
        />
      </div>
    );
  }

  // 2. 直式 3 腳二段切換開關（Q1 COS / Q2 COS2）
  if (spec.kind === 'COS') {
    const pinCom = spec.pinIds[0]!;
    const pin1 = spec.pinIds[1]!;
    const pin2 = spec.pinIds[2]!;
    const pinLabels: [string, string] = spec.cosPinLabels
      ? [spec.cosPinLabels[0].replace(/^1/, ''), spec.cosPinLabels[1].replace(/^2/, '')]
      : ['正常', 'BZ'];
    return (
      <div
        className={`elec-node kind-vcos ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinCom}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinCom)}
          title={`${spec.shortLabel} 共用端 (COM)`}
        />
        <CosSymbolSvg position={data.cosPosition} label={spec.shortLabel} pinLabels={pinLabels} />
        <TerminalHandle
          pinId={pin1}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '25%' }}
          isShort={shortSet.has(pin1)}
          title={`${spec.shortLabel} 位置 1 接點 (NC)`}
        />
        <TerminalHandle
          pinId={pin2}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '75%' }}
          isShort={shortSet.has(pin2)}
          title={`${spec.shortLabel} 位置 2 接點 (NO)`}
        />
      </div>
    );
  }

  // 2.2 第 3 題四端子槽型光電感測器（V+ / L / V- / OUT）
  if (spec.kind === 'PHOTO_SENSOR') {
    const [pinVpos, pinL, pinVneg, pinOut] = spec.pinIds as [string, string, string, string];
    return (
      <div
        className={`elec-node kind-photo-sensor ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinVpos}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '25%' }}
          isShort={shortSet.has(pinVpos)}
          title={`${spec.shortLabel} 電源 V+（接 PSU 24V+）`}
        />
        <TerminalHandle
          pinId={pinL}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '75%' }}
          isShort={shortSet.has(pinL)}
          title={`${spec.shortLabel} 模式選擇腳 L（懸空=Dark-ON NO；接 V+=Light-ON NC）`}
        />
        <PhotoSensorSymbolSvg
          label={spec.shortLabel}
          mode={data.sensorMode ?? 'UNPOWERED'}
          active={data.active}
        />
        <TerminalHandle
          pinId={pinVneg}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '25%' }}
          isShort={shortSet.has(pinVneg)}
          title={`${spec.shortLabel} 電源 V-（接 PSU 0V）`}
        />
        <TerminalHandle
          pinId={pinOut}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '75%' }}
          isActive={data.active}
          isShort={shortSet.has(pinOut)}
          title={`${spec.shortLabel} NPN 輸出腳 OUT（接 PLC X）`}
        />
      </div>
    );
  }

  // 2.3 第 3 題電子手搖輪 MPG（V+ / 0V / A / B）
  if (spec.kind === 'MPG') {
    const [pinVpos, pinVneg, pinA, pinB] = spec.pinIds as [string, string, string, string];
    return (
      <div
        className={`elec-node kind-mpg ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinVpos}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '25%' }}
          isShort={shortSet.has(pinVpos)}
          title="MPG 電源 V+（接 PSU 24V+）"
        />
        <TerminalHandle
          pinId={pinVneg}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '75%' }}
          isShort={shortSet.has(pinVneg)}
          title="MPG 電源 0V（接 PSU 0V）"
        />
        <MpgSymbolSvg powered={data.active} />
        <TerminalHandle
          pinId={pinA}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '21.6%' }}
          isShort={shortSet.has(pinA)}
          title="MPG A 相脈波輸出（固定接 X3 供 C253）"
        />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '78.4%' }}
          isShort={shortSet.has(pinB)}
          title="MPG B 相脈波輸出（固定接 X4 供 C253）"
        />
      </div>
    );
  }

  // 2.4 第 3 題三段切換開關（雙組獨立 NO 接點 COS1 / COS2）
  if (spec.kind === 'COS_3POS') {
    const [pin1a, pin2a, pin1b, pin2b] = spec.pinIds as [string, string, string, string];
    return (
      <div
        className={`elec-node kind-vcos3 ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pin1a}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '22.8%' }}
          isShort={shortSet.has(pin1a)}
          title={`${spec.shortLabel} 位置 1 上端點 A（接 PSU 0V）`}
        />
        <TerminalHandle
          pinId={pin2a}
          position={Position.Top}
          compactHit
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '77.2%' }}
          isShort={shortSet.has(pin2a)}
          title={`${spec.shortLabel} 位置 2 上端點 A（接 PSU 0V）`}
        />
        <Cos3PosSymbolSvg
          label={spec.shortLabel}
          position={data.cos3Position ?? '0'}
          pinLabels={spec.cos3PinLabels ?? ['1', '2']}
        />
        <TerminalHandle
          pinId={pin1b}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '22.8%' }}
          isShort={shortSet.has(pin1b)}
          title={`${spec.shortLabel} 位置 1 下端點 B（接 PLC X）`}
        />
        <TerminalHandle
          pinId={pin2b}
          position={Position.Bottom}
          compactHit
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '77.2%' }}
          isShort={shortSet.has(pin2b)}
          title={`${spec.shortLabel} 位置 2 下端點 B（接 PLC X）`}
        />
      </div>
    );
  }

  // 2.5 直式 Safety Relay XPS-AF 遠端乾接點符號
  if (spec.kind === 'SR_CONTACT' && spec.srTerminalPair !== undefined) {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    const isOutputSide = spec.zone === 'output';
    const pinCls = isOutputSide ? 'is-ac-pin' : 'is-dc-pin';
    const myLink: SrRemoteLink = isOutputSide ? 'MC_OUT' : 'EMO_IN';
    const isSrLinked = hoveredSrLink === myLink;

    return (
      <div
        className={`elec-node kind-sr-contact ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''} ${isSrLinked ? 'is-sr-linked' : ''}`}
        onMouseEnter={() => setHoveredSrLink(myLink)}
        onMouseLeave={() => setHoveredSrLink(null)}
        title={`${spec.title}（與左側 XPS-AF 底部 ${isOutputSide ? 'MC OUT' : 'EMO IN'} 箭頭雙向聯動）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className={`top is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[0]}`}
        />
        <SrContactSymbolSvg
          topNum={spec.srTerminalPair[0]}
          bottomNum={spec.srTerminalPair[1]}
          compact={isOutputSide}
          active={data.active || isSrLinked}
        />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className={`bottom is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[1]}`}
        />
      </div>
    );
  }

  // 2.8 直式 1P 輸出確認測試斷路器（CB1 / CB2）
  if (spec.kind === 'BREAKER') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-mc-aux kind-breaker ${data.active ? '' : 'is-tripped'} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（串接於 PLC Y 與 MC 線圈之間供 §7.4 輸出確認測試）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-ac-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點（接 PLC Y）`}
        />
        <BreakerSymbolSvg label={spec.shortLabel} tripped={!data.active} />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-ac-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點（接 MC 線圈）`}
        />
      </div>
    );
  }

  // 3. 直式 MC 2a2b 獨立輔助接點符號（支援常開 a 與常閉 b 斜線）
  if (spec.kind === 'MC_AUX') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    const auxType: 'NO' | 'NC' = spec.goldenContactType ?? 'NO';
    const auxIdx = spec.auxContactIndex ?? 0;
    const termPair =
      auxType === 'NC'
        ? auxIdx === 1
          ? ['41', '42']
          : ['21', '22']
        : auxIdx === 1
          ? ['33', '34']
          : ['13', '14'];
    const pinCls = spec.zone === 'input' ? 'is-dc-pin' : 'is-ac-pin';
    return (
      <div
        className={`elec-node kind-mc-aux ${auxType === 'NC' ? 'is-mc-nc' : ''} ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className={`top is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 (${termPair[0]})`}
        />
        <McAuxSymbolSvg
          label={spec.shortLabel}
          contactType={auxType}
          active={data.active}
        />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className={`bottom is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 (${termPair[1]})`}
        />
      </div>
    );
  }

  // 4. 直式 MC 線圈 / PL 指示燈 / BZ 蜂鳴器（支援 Q3 DC 24V MC1 線圈藍線端點）
  const pinA = spec.pinIds[0]!;
  const pinB = spec.pinIds[1]!;
  const isDcCoil = spec.kind === 'MC_COIL' && spec.coilVoltage === 'DC24V';
  const loadPinCls = isDcCoil ? 'is-dc-pin' : 'is-ac-pin';
  return (
    <div
      className={`elec-node kind-load ${isDcCoil ? 'is-dc-coil' : ''} ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
      title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
    >
      {selectionOverlay}

      <TerminalHandle
        pinId={pinA}
        position={Position.Top}
        className={`top is-symbol-pin ${loadPinCls}`}
        style={{ left: '50%' }}
        isShort={shortSet.has(pinA)}
        title={isDcCoil ? `${spec.shortLabel} 正極 A1(+)（接 PSU 24V+）` : `${spec.shortLabel} 上端點`}
      />
      {spec.kind === 'MC_COIL' && (
        <McCoilSymbolSvg label={spec.shortLabel} active={data.active} dc24v={isDcCoil} />
      )}
      {spec.kind === 'PL' && (
        <PlSymbolSvg
          label={spec.shortLabel}
          active={data.active}
          subNote={spec.subNote}
        />
      )}
      {spec.kind === 'BZ' && <BzSymbolSvg active={data.active} />}
      <TerminalHandle
        pinId={pinB}
        position={Position.Bottom}
        className={`bottom is-symbol-pin ${loadPinCls}`}
        style={{ left: '50%' }}
        isShort={shortSet.has(pinB)}
        title={isDcCoil ? `${spec.shortLabel} 負極 A2(-)（接 PLC Y 汲極輸出）` : `${spec.shortLabel} 下端點`}
      />
    </div>
  );
}
