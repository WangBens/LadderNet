import type { PlcMemory } from '@laddernet/core-plc';
import type { IoMappingReport } from '@laddernet/core-wiring';

interface IoReferenceTableProps {
  ioMapping: IoMappingReport;
  plcInputs: Record<string, boolean>;
  plcMemory: PlcMemory | null;
}

export function IoReferenceTable({
  ioMapping,
  plcInputs,
  plcMemory,
}: IoReferenceTableProps) {
  const wiredInputs = ioMapping.inputs.filter((i) => i.wired);
  const wiredOutputs = ioMapping.outputs.filter((o) => o.wired);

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
    </div>
  );
}
