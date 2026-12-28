import type {
  HmiBitLampElement,
  HmiBitSwitchElement,
  HmiRuntimeSnapshot,
  HmiScreenConfig,
  HmiSelector3PosElement,
  PlcMemory,
} from '@laddernet/core-plc';
import type { IoMappingReport } from '@laddernet/core-wiring';

interface IoReferenceTableProps {
  ioMapping: IoMappingReport;
  plcInputs: Record<string, boolean>;
  plcMemory: PlcMemory | null;
  hmiConfig?: HmiScreenConfig | null;
  hmiSnapshot?: HmiRuntimeSnapshot | null;
}

export function IoReferenceTable({
  ioMapping,
  plcInputs,
  plcMemory,
  hmiConfig = null,
  hmiSnapshot = null,
}: IoReferenceTableProps) {
  const wiredInputs = ioMapping.inputs.filter((i) => i.wired);
  const wiredOutputs = ioMapping.outputs.filter((o) => o.wired);

  const hmiSwitches = hmiConfig
    ? hmiConfig.elements.filter(
        (e): e is HmiBitSwitchElement => e.kind === 'BIT_SWITCH',
      )
    : [];
  const hmiSelectors = hmiConfig
    ? hmiConfig.elements.filter(
        (e): e is HmiSelector3PosElement => e.kind === 'SELECTOR_3POS',
      )
    : [];
  const hmiLamps = hmiConfig
    ? hmiConfig.elements.filter(
        (e): e is HmiBitLampElement => e.kind === 'BIT_LAMP',
      )
    : [];

  const readDeviceBit = (rawDevice: string): boolean => {
    if (!plcMemory) return false;
    const addr = rawDevice.trim().toUpperCase();
    if (addr.startsWith('X')) return Boolean(plcMemory.X[addr] ?? plcInputs[addr]);
    if (addr.startsWith('Y')) return Boolean(plcMemory.Y[addr]);
    if (addr.startsWith('M')) {
      const idx = Number(addr.slice(1));
      return Number.isFinite(idx) ? Boolean(plcMemory.M[idx]) : false;
    }
    return false;
  };

  return (
    <div className="io-reference-pane">
      {/* 極性與 COM 共用端摘要 */}
      <div className="io-meta-strip">
        <span className={`io-polarity-tag ${ioMapping.polarity.toLowerCase()}`}>
          {ioMapping.polarity === 'SINK'
            ? 'Sink 漏型 (S/S→24V)'
            : ioMapping.polarity === 'SOURCE'
              ? 'Source 源型 (S/S→0V)'
              : '未接 S/S'}
        </span>
        <div className="io-com-tags">
          {ioMapping.comGroups
            .filter((g) => g.powerSource !== 'NONE')
            .map((g) => (
              <span
                key={g.comGroup}
                className={`io-com-chip ${g.powerDomain === 'AC' ? 'is-ac' : ''}`}
                title={g.label}
              >
                {g.comGroup}:{' '}
                {g.seriesContacts.length > 0
                  ? `經${g.seriesContacts[0]!.componentId}`
                  : g.powerSource === 'POWER_AC_L'
                    ? 'AC L'
                    : g.powerSource === 'POWER_AC_N'
                      ? 'AC N'
                      : g.powerSource === 'PSU_DC_POS'
                        ? 'PSU 24V+'
                        : g.powerSource === 'PSU_DC_GND'
                          ? 'PSU 0V'
                          : g.powerSource === 'POWER_POS'
                            ? '24V+'
                            : '0V'}
              </span>
            ))}
        </div>
      </div>

      {/* X 輸入對照表（緊湊免捲動） */}
      <div className="io-section">
        <div className="io-section-title">
          <span>X 輸入對照（已接 {wiredInputs.length} 點）</span>
          <span>即時狀態</span>
        </div>
        {wiredInputs.length === 0 ? (
          <div className="io-empty-note">尚未接任何外部輸入開關</div>
        ) : (
          <table className="io-map-table">
            <tbody>
              {wiredInputs.map((item) => {
                const isOn = Boolean(plcInputs[item.address]);
                return (
                  <tr key={item.address} className={isOn ? 'is-on' : ''}>
                    <td className="col-addr">{item.address}</td>
                    <td className="col-chain">{item.chainLabel}</td>
                    <td className="col-state">
                      <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                        {isOn ? 'ON' : 'OFF'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Y 輸出對照表（緊湊免捲動） */}
      <div className="io-section">
        <div className="io-section-title">
          <span>Y 輸出與串接鏈（已接 {wiredOutputs.length} 點）</span>
          <span>即時狀態</span>
        </div>
        {wiredOutputs.length === 0 ? (
          <div className="io-empty-note">尚未接任何外部輸出負載</div>
        ) : (
          <table className="io-map-table">
            <tbody>
              {wiredOutputs.map((item) => {
                const isOn = Boolean(plcMemory?.Y[item.address]);
                return (
                  <tr key={item.address} className={isOn ? 'is-on' : ''}>
                    <td className="col-addr">
                      <span>{item.address}</span>
                      <small className="col-com-sub">{item.comGroup}</small>
                    </td>
                    <td className="col-chain">
                      <span>{item.chainLabel}</span>
                      {(item.comContacts.some((c) => c.componentId === 'SR') ||
                        item.seriesContacts.some((c) => c.componentId === 'SR')) && (
                        <span className="col-sr-tag">SR切斷</span>
                      )}
                    </td>
                    <td className="col-state">
                      <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                        {isOn ? 'ON' : 'OFF'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* HMI 人機元件對照表（第 2 題雙對照表） */}
      {hmiConfig && (hmiSwitches.length > 0 || hmiSelectors.length > 0 || hmiLamps.length > 0) && (
        <div className="io-section io-hmi-section">
          <div className="io-section-title is-hmi">
            <span>HMI 內部軟元件綁定</span>
            <span>{hmiSnapshot ? (hmiSnapshot.powered ? '受電中' : '斷電') : '組態'}</span>
          </div>
          <table className="io-map-table">
            <tbody>
              {hmiSwitches.map((sw) => {
                const isOn =
                  hmiSnapshot?.switches[sw.targetId] ?? readDeviceBit(sw.device);
                return (
                  <tr key={sw.id} className={isOn ? 'is-on' : ''}>
                    <td className="col-addr">{sw.device}</td>
                    <td className="col-chain">
                      {sw.targetId} · {sw.label || '按鈕'}
                      <small className="col-com-sub">
                        {sw.mode === 'TOGGLE' ? '交替' : '觸發'}
                      </small>
                    </td>
                    <td className="col-state">
                      <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                        {isOn ? 'ON' : 'OFF'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {hmiSelectors.map((sel) => {
                const curPos = hmiSnapshot?.selectors[sel.targetId] ?? sel.initialPosition;
                if (sel.binding.mode === 'PULSE_COUNTER') {
                  const isOn = readDeviceBit(sel.binding.pulseDevice);
                  return (
                    <tr key={sel.id} className={isOn ? 'is-on' : ''}>
                      <td className="col-addr">{sel.binding.pulseDevice}</td>
                      <td className="col-chain">
                        {sel.targetId} 脈衝（目前 {curPos}）
                        <small className="col-com-sub">C0+CMP</small>
                      </td>
                      <td className="col-state">
                        <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                          {isOn ? 'ON' : curPos}
                        </span>
                      </td>
                    </tr>
                  );
                }
                return sel.positions.map((pos) => {
                  const dev =
                    sel.binding.mode === 'THREE_BIT_DIRECT'
                      ? (sel.binding.devices[pos] ?? '')
                      : '';
                  const isOn = dev ? readDeviceBit(dev) : false;
                  const posTxt = pos === '1' ? '自動' : pos === '0' ? '手動' : '緊急';
                  return (
                    <tr key={`${sel.id}-${pos}`} className={isOn ? 'is-on' : ''}>
                      <td className="col-addr">{dev}</td>
                      <td className="col-chain">
                        {sel.targetId}-{pos}（{posTxt}）
                      </td>
                      <td className="col-state">
                        <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                          {isOn ? 'ON' : 'OFF'}
                        </span>
                      </td>
                    </tr>
                  );
                });
              })}
              {hmiLamps.map((lamp) => {
                const lampState = hmiSnapshot?.lamps[lamp.targetId];
                const isOn = lampState
                  ? lampState.powered && lampState.active
                  : lamp.invert
                    ? !readDeviceBit(lamp.device)
                    : readDeviceBit(lamp.device);
                return (
                  <tr key={lamp.id} className={isOn ? 'is-on' : ''}>
                    <td className="col-addr">
                      {lamp.device}
                      {lamp.invert && <small className="col-com-sub">反</small>}
                    </td>
                    <td className="col-chain">
                      {lamp.targetId} · {isOn ? (lamp.onText || lamp.label) : (lamp.offText || lamp.label)}
                    </td>
                    <td className="col-state">
                      <span className={`io-led-pill ${isOn ? 'is-hmi-red' : 'off'}`}>
                        {isOn ? '紅' : '綠'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
