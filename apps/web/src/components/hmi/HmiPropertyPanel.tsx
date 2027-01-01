import {
  parseDeviceAddress,
  type HmiBitLampElement,
  type HmiBitSwitchElement,
  type HmiColor,
  type HmiElement,
  type HmiScreenConfig,
  type HmiSelector3PosElement,
  type HmiTextElement,
} from '@laddernet/core-plc';
import { IconAlertTriangle, IconTrash } from '@tabler/icons-react';
import { getDefaultElementSize } from '../../store/useHmiStore.js';

interface HmiPropertyPanelProps {
  config: HmiScreenConfig;
  selectedElement: HmiElement | null;
  onUpdateMeta: (patch: {
    candidateName?: string;
    stationNo?: string;
    backgroundColor?: string;
  }) => void;
  onUpdateElement: (id: string, updater: (el: HmiElement) => HmiElement) => void;
  onMoveElement: (id: string, x: number, y: number) => void;
  onResizeElement: (id: string, width: number, height: number) => void;
  onRemoveElement: (id: string) => void;
}

const BG_SWATCHES: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: '#358999', label: '課本青藍' },
  { hex: '#2b6f7e', label: '深湖水藍' },
  { hex: '#1e3a5f', label: '工業深藍' },
  { hex: '#334155', label: '標準霧灰' },
];

const TEXT_SWATCHES: ReadonlyArray<string> = [
  '#0f172a',
  '#1d4ed8',
  '#f8fafc',
  '#fef08a',
  '#b91c1c',
];

const LAMP_TARGET_OPTIONS = ['PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'EMS'] as const;
const SWITCH_TARGET_OPTIONS = ['PB1', 'PB2'] as const;
const HMI_COLOR_OPTIONS: ReadonlyArray<{ value: HmiColor; label: string }> = [
  { value: 'GREEN', label: '綠色 (GREEN)' },
  { value: 'RED', label: '紅色 (RED)' },
  { value: 'AMBER', label: '琥珀 (AMBER)' },
  { value: 'BLUE', label: '藍色 (BLUE)' },
  { value: 'GRAY', label: '灰色 (GRAY)' },
];

function validateLampDeviceInput(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === '') return '請填寫監控軟元件（如 Y11、Y15、X6）';
  const parsed = parseDeviceAddress(trimmed);
  if (parsed === null) {
    return `無效位址「${raw}」：X/Y 須為八進位（不含 8/9），M 為十進位 M0–M1023`;
  }
  if (parsed.family !== 'Y' && parsed.family !== 'X' && parsed.family !== 'M') {
    return `指示燈僅支援監控 Y / X / M 軟元件，不支援 ${parsed.family}`;
  }
  return null;
}

function validateWritableMInput(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === '') return '請填寫內部繼電器 M0–M1023（如 M1、M2、M3）';
  const parsed = parseDeviceAddress(trimmed);
  if (parsed === null) {
    return `位址格式錯誤「${raw}」：請輸入 M0–M1023`;
  }
  if (parsed.family === 'X') {
    return `嚴禁寫入實體輸入 ${parsed.normalized}！HMI 按鈕／開關僅能寫入內部輔助繼電器 M0–M1023（如 M1、M2）`;
  }
  if (parsed.family !== 'M' || parsed.isSpecial) {
    return `不允許寫入 ${parsed.normalized}：HMI 控制開關僅限一般輔助繼電器 M0–M1023`;
  }
  return null;
}

export function HmiPropertyPanel({
  config,
  selectedElement,
  onUpdateMeta,
  onUpdateElement,
  onMoveElement,
  onResizeElement,
  onRemoveElement,
}: HmiPropertyPanelProps) {
  return (
    <div className="hmi-prop-panel">
      {/* 畫面共用基本資訊（應檢人姓名／崗位編號／背景色） */}
      <section className="hmi-prop-section">
        <div className="hmi-prop-section-title">畫面與應檢人設定（檢定必填）</div>
        <div className="hmi-prop-grid-2">
          <label className="hmi-field">
            <span>應檢人姓名</span>
            <input
              type="text"
              value={config.candidateName}
              placeholder="例：王小明"
              onChange={(e) => onUpdateMeta({ candidateName: e.target.value })}
            />
          </label>
          <label className="hmi-field">
            <span>崗位編號</span>
            <input
              type="text"
              value={config.stationNo}
              placeholder="例：001"
              onChange={(e) => onUpdateMeta({ stationNo: e.target.value })}
            />
          </label>
        </div>
        <div className="hmi-swatch-row">
          <span className="hmi-swatch-lbl">底色</span>
          {BG_SWATCHES.map((sw) => (
            <button
              key={sw.hex}
              type="button"
              className={`hmi-swatch-btn ${(config.backgroundColor ?? '#358999') === sw.hex ? 'is-active' : ''}`}
              style={{ backgroundColor: sw.hex }}
              title={sw.label}
              onClick={() => onUpdateMeta({ backgroundColor: sw.hex })}
            />
          ))}
        </div>
      </section>

      {/* 選取元件屬性編輯區 */}
      {selectedElement === null ? (
        <div className="hmi-prop-empty">
          點選中央 7 吋畫布上的任一元件即可編輯軟元件位址、顏色與文字；或從左側元件庫新增元件。
        </div>
      ) : (
        <section className="hmi-prop-section">
          <div className="hmi-prop-section-head">
            <strong>
              {selectedElement.kind === 'TEXT'
                ? '靜態文字屬性'
                : selectedElement.kind === 'BIT_LAMP'
                  ? `位元指示燈 · ${selectedElement.targetId}`
                  : selectedElement.kind === 'BIT_SWITCH'
                    ? `位元按鈕 · ${selectedElement.targetId}`
                    : `三段切換開關 · ${selectedElement.targetId}`}
            </strong>
            <button
              type="button"
              className="hmi-prop-del-btn"
              onClick={() => onRemoveElement(selectedElement.id)}
              title="刪除此元件 (Delete)"
            >
              <IconTrash size={13} /> 刪除
            </button>
          </div>

          {/* 座標與尺寸（10px 對齊） */}
          {(() => {
            const size = getDefaultElementSize(selectedElement);
            return (
              <div className="hmi-prop-grid-4">
                <label className="hmi-field">
                  <span>X</span>
                  <input
                    type="number"
                    step={10}
                    value={selectedElement.x}
                    onChange={(e) =>
                      onMoveElement(
                        selectedElement.id,
                        Number(e.target.value) || 0,
                        selectedElement.y,
                      )
                    }
                  />
                </label>
                <label className="hmi-field">
                  <span>Y</span>
                  <input
                    type="number"
                    step={10}
                    value={selectedElement.y}
                    onChange={(e) =>
                      onMoveElement(
                        selectedElement.id,
                        selectedElement.x,
                        Number(e.target.value) || 0,
                      )
                    }
                  />
                </label>
                <label className="hmi-field">
                  <span>寬 W</span>
                  <input
                    type="number"
                    step={10}
                    value={size.width}
                    onChange={(e) =>
                      onResizeElement(
                        selectedElement.id,
                        Number(e.target.value) || size.width,
                        size.height,
                      )
                    }
                  />
                </label>
                <label className="hmi-field">
                  <span>高 H</span>
                  <input
                    type="number"
                    step={10}
                    value={size.height}
                    onChange={(e) =>
                      onResizeElement(
                        selectedElement.id,
                        size.width,
                        Number(e.target.value) || size.height,
                      )
                    }
                  />
                </label>
              </div>
            );
          })()}

          {/* 1. TEXT */}
          {selectedElement.kind === 'TEXT' && (
            <>
              <label className="hmi-field">
                <span>顯示文字</span>
                <input
                  type="text"
                  value={selectedElement.text}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, (el) => ({
                      ...(el as HmiTextElement),
                      text: e.target.value,
                    }))
                  }
                />
              </label>
              <div className="hmi-prop-grid-2">
                <label className="hmi-field">
                  <span>字級 (px)</span>
                  <input
                    type="number"
                    min={11}
                    max={30}
                    value={selectedElement.fontSize ?? 16}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, (el) => ({
                        ...(el as HmiTextElement),
                        fontSize: Math.max(11, Math.min(30, Number(e.target.value) || 16)),
                      }))
                    }
                  />
                </label>
                <label className="hmi-field">
                  <span>文字角色</span>
                  <select
                    value={selectedElement.role ?? 'LABEL'}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, (el) => ({
                        ...(el as HmiTextElement),
                        role: e.target.value as 'TITLE' | 'CANDIDATE_INFO' | 'LABEL',
                      }))
                    }
                  >
                    <option value="LABEL">一般標籤</option>
                    <option value="TITLE">題目標題</option>
                    <option value="CANDIDATE_INFO">應檢人與崗位</option>
                  </select>
                </label>
              </div>
              <div className="hmi-swatch-row">
                <span className="hmi-swatch-lbl">字色</span>
                {TEXT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`hmi-swatch-btn ${(selectedElement.color ?? '#0f172a') === hex ? 'is-active' : ''}`}
                    style={{ backgroundColor: hex }}
                    onClick={() =>
                      onUpdateElement(selectedElement.id, (el) => ({
                        ...(el as HmiTextElement),
                        color: hex,
                      }))
                    }
                  />
                ))}
              </div>
            </>
          )}

          {/* 2. BIT_LAMP */}
          {selectedElement.kind === 'BIT_LAMP' && (() => {
            const devErr = validateLampDeviceInput(selectedElement.device);
            const colorWarn =
              selectedElement.offColor !== 'GREEN' || selectedElement.onColor !== 'RED';
            return (
              <>
                <div className="hmi-prop-grid-2">
                  <label className="hmi-field">
                    <span>評分識別代號</span>
                    <select
                      value={selectedElement.targetId}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitLampElement),
                          targetId: e.target.value,
                          label: e.target.value,
                        }))
                      }
                    >
                      {LAMP_TARGET_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="hmi-field">
                    <span>外型</span>
                    <select
                      value={selectedElement.shape ?? 'CIRCLE'}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitLampElement),
                          shape: e.target.value as 'CIRCLE' | 'RECT',
                        }))
                      }
                    >
                      <option value="CIRCLE">圓形指示燈</option>
                      <option value="RECT">矩形指示燈</option>
                    </select>
                  </label>
                </div>

                <label className="hmi-field">
                  <span>監控軟元件（Y / X / M，例：Y11、Y15、X6）</span>
                  <input
                    type="text"
                    className={devErr ? 'is-invalid' : ''}
                    value={selectedElement.device}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, (el) => ({
                        ...(el as HmiBitLampElement),
                        device: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                </label>
                {devErr && (
                  <div className="hmi-field-err" role="alert">
                    <IconAlertTriangle size={13} /> {devErr}
                  </div>
                )}

                <label className="hmi-check-field">
                  <input
                    type="checkbox"
                    checked={selectedElement.invert === true}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, (el) => ({
                        ...(el as HmiBitLampElement),
                        invert: e.target.checked,
                      }))
                    }
                  />
                  <span>反相動作（OFF 時視為動作，如直接綁定常閉 X6 急停）</span>
                </label>

                <div className="hmi-prop-grid-2">
                  <label className="hmi-field">
                    <span>未動作顏色</span>
                    <select
                      value={selectedElement.offColor}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitLampElement),
                          offColor: e.target.value as HmiColor,
                        }))
                      }
                    >
                      {HMI_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="hmi-field">
                    <span>動作／異常顏色</span>
                    <select
                      value={selectedElement.onColor}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitLampElement),
                          onColor: e.target.value as HmiColor,
                        }))
                      }
                    >
                      {HMI_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {colorWarn && (
                  <div className="hmi-field-warn">
                    檢定要求：未動作須亮綠燈 (GREEN)，動作或異常須亮紅燈 (RED)。
                  </div>
                )}

                <div className="hmi-prop-grid-2">
                  <label className="hmi-field">
                    <span>未動作文字</span>
                    <input
                      type="text"
                      value={selectedElement.offText ?? ''}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitLampElement),
                          offText: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="hmi-field">
                    <span>動作／異常文字</span>
                    <input
                      type="text"
                      value={selectedElement.onText ?? ''}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitLampElement),
                          onText: e.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
              </>
            );
          })()}

          {/* 3. BIT_SWITCH */}
          {selectedElement.kind === 'BIT_SWITCH' && (() => {
            const devErr = validateWritableMInput(selectedElement.device);
            return (
              <>
                <div className="hmi-prop-grid-2">
                  <label className="hmi-field">
                    <span>按鈕代號</span>
                    <select
                      value={selectedElement.targetId}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitSwitchElement),
                          targetId: e.target.value,
                          label: e.target.value,
                        }))
                      }
                    >
                      {SWITCH_TARGET_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="hmi-field">
                    <span>按鍵型式</span>
                    <select
                      value={selectedElement.mode}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitSwitchElement),
                          mode: e.target.value as 'MOMENTARY' | 'TOGGLE',
                        }))
                      }
                    >
                      <option value="MOMENTARY">觸發型（Momentary）</option>
                      <option value="TOGGLE">交替型（Toggle）</option>
                    </select>
                  </label>
                </div>

                <label className="hmi-field">
                  <span>寫入軟元件（限內部 M0–M1023，嚴禁 X）</span>
                  <input
                    type="text"
                    className={devErr ? 'is-invalid' : ''}
                    value={selectedElement.device}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, (el) => ({
                        ...(el as HmiBitSwitchElement),
                        device: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                </label>
                {devErr && (
                  <div className="hmi-field-err" role="alert">
                    <IconAlertTriangle size={13} /> {devErr}
                  </div>
                )}

                <div className="hmi-prop-grid-2">
                  <label className="hmi-field">
                    <span>未動作顏色</span>
                    <select
                      value={selectedElement.offColor}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitSwitchElement),
                          offColor: e.target.value as HmiColor,
                        }))
                      }
                    >
                      {HMI_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="hmi-field">
                    <span>按下動作顏色</span>
                    <select
                      value={selectedElement.onColor}
                      onChange={(e) =>
                        onUpdateElement(selectedElement.id, (el) => ({
                          ...(el as HmiBitSwitchElement),
                          onColor: e.target.value as HmiColor,
                        }))
                      }
                    >
                      {HMI_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            );
          })()}

          {/* 4. SELECTOR_3POS (COS1) */}
          {selectedElement.kind === 'SELECTOR_3POS' && (() => {
            const binding = selectedElement.binding;
            const pulseErr =
              binding.mode === 'PULSE_COUNTER'
                ? validateWritableMInput(binding.pulseDevice)
                : null;
            const directErrors =
              binding.mode === 'THREE_BIT_DIRECT'
                ? (['1', '0', '2'] as const)
                    .map((p) => validateWritableMInput(binding.devices[p] ?? ''))
                    .filter((x): x is string => x !== null)
                : [];

            return (
              <>
                <label className="hmi-field">
                  <span>COS1 軟元件連動模式</span>
                  <select
                    value={binding.mode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'PULSE_COUNTER' | 'THREE_BIT_DIRECT';
                      onUpdateElement(selectedElement.id, (el) => {
                        const prev = el as HmiSelector3PosElement;
                        return {
                          ...prev,
                          binding:
                            nextMode === 'PULSE_COUNTER'
                              ? {
                                  mode: 'PULSE_COUNTER',
                                  pulseDevice: 'M3',
                                  cycleOrder: ['1', '0', '2'],
                                }
                              : {
                                  mode: 'THREE_BIT_DIRECT',
                                  devices: { '1': 'M101', '0': 'M100', '2': 'M102' },
                                },
                        };
                      });
                    }}
                  >
                    <option value="PULSE_COUNTER">
                      課本單脈衝模式（M3 → C0 + CMP K1 C0 M10）
                    </option>
                    <option value="THREE_BIT_DIRECT">
                      3-Bit 直綁模式（分別寫入 3 顆 M）
                    </option>
                  </select>
                </label>

                {binding.mode === 'PULSE_COUNTER' ? (
                  <>
                    <label className="hmi-field">
                      <span>切換脈衝寫入位址（例：M3）</span>
                      <input
                        type="text"
                        className={pulseErr ? 'is-invalid' : ''}
                        value={binding.pulseDevice}
                        onChange={(e) =>
                          onUpdateElement(selectedElement.id, (el) => {
                            const prev = el as HmiSelector3PosElement;
                            return {
                              ...prev,
                              binding: {
                                mode: 'PULSE_COUNTER',
                                pulseDevice: e.target.value.toUpperCase(),
                                cycleOrder: ['1', '0', '2'],
                              },
                            };
                          })
                        }
                      />
                    </label>
                    {pulseErr && (
                      <div className="hmi-field-err" role="alert">
                        <IconAlertTriangle size={13} /> {pulseErr}
                      </div>
                    )}
                    <div className="hmi-field-note">
                      每次切換自動對 PLC 輸出脈波（1 自動 → 0 手動 → 2 緊急循環），搭配階梯圖 <code>OUT C0 K3</code> 與 <code>CMP K1 C0 M10</code> 判別三模式。
                    </div>
                  </>
                ) : (
                  <>
                    <div className="hmi-prop-grid-3">
                      {(['1', '0', '2'] as const).map((posKey) => (
                        <label key={posKey} className="hmi-field">
                          <span>
                            {posKey === '1'
                              ? '1 自動'
                              : posKey === '0'
                                ? '0 手動'
                                : '2 緊急'}
                          </span>
                          <input
                            type="text"
                            value={binding.devices[posKey] ?? ''}
                            onChange={(e) =>
                              onUpdateElement(selectedElement.id, (el) => {
                                const prev = el as HmiSelector3PosElement;
                                const prevDevs =
                                  prev.binding.mode === 'THREE_BIT_DIRECT'
                                    ? prev.binding.devices
                                    : { '1': 'M101', '0': 'M100', '2': 'M102' };
                                return {
                                  ...prev,
                                  binding: {
                                    mode: 'THREE_BIT_DIRECT',
                                    devices: {
                                      ...prevDevs,
                                      [posKey]: e.target.value.toUpperCase(),
                                    },
                                  },
                                };
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    {directErrors[0] && (
                      <div className="hmi-field-err" role="alert">
                        <IconAlertTriangle size={13} /> {directErrors[0]}
                      </div>
                    )}
                  </>
                )}
              </>
            );
          })()}
        </section>
      )}
    </div>
  );
}
