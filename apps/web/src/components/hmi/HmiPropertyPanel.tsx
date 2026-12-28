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
import { IconAlertCircle, IconTrash } from '@tabler/icons-react';
import { HMI_BG_SWATCHES } from '../../store/useHmiStore.js';

interface HmiPropertyPanelProps {
  config: HmiScreenConfig;
  selectedElement: HmiElement | null;
  onUpdateElement: (id: string, patch: Partial<HmiElement>) => void;
  onRemoveElement: (id: string) => void;
  onUpdateScreenMeta: (
    patch: Partial<Pick<HmiScreenConfig, 'candidateName' | 'stationNo' | 'backgroundColor'>>,
  ) => void;
}

const COLOR_OPTIONS: ReadonlyArray<{ value: HmiColor; label: string }> = [
  { value: 'GREEN', label: '綠色 (GREEN)' },
  { value: 'RED', label: '紅色 (RED)' },
  { value: 'AMBER', label: '黃琥珀 (AMBER)' },
  { value: 'BLUE', label: '藍色 (BLUE)' },
  { value: 'GRAY', label: '灰色 (GRAY)' },
];

function validateWritableMDevice(raw: string): string | null {
  const upper = raw.trim().toUpperCase();
  if (upper === '') return '請填寫內部輔助繼電器位址（例：M1）';
  const parsed = parseDeviceAddress(upper);
  if (parsed === null) {
    return `位址「${raw}」無效，請使用 M0–M499`;
  }
  if (parsed.family !== 'M' || parsed.isSpecial) {
    return `禁止綁定「${parsed.normalized}」！HMI 按鈕與切換開關僅限寫入內部 M0–M499，嚴禁綁定實體輸入 X 避免與外部接線衝突`;
  }
  return null;
}

function validateReadableLampDevice(raw: string): string | null {
  const upper = raw.trim().toUpperCase();
  if (upper === '') return '請填寫監控軟元件（例：Y11）';
  const parsed = parseDeviceAddress(upper);
  if (
    parsed === null ||
    (parsed.family !== 'Y' && parsed.family !== 'X' && parsed.family !== 'M')
  ) {
    return `位址「${raw}」無效，僅支援合法八進位 Y / X 或內部 M`;
  }
  return null;
}

export function HmiPropertyPanel({
  config,
  selectedElement,
  onUpdateElement,
  onRemoveElement,
  onUpdateScreenMeta,
}: HmiPropertyPanelProps) {
  if (selectedElement === null) {
    return (
      <div className="hmi-prop-pane">
        <div className="hmi-prop-head">
          <strong>畫面設定（未選取元件）</strong>
        </div>
        <div className="hmi-prop-body">
          <label className="hmi-field">
            <span>應檢人姓名（官方必填）</span>
            <input
              type="text"
              value={config.candidateName}
              placeholder="例：王小明"
              onChange={(e) => onUpdateScreenMeta({ candidateName: e.target.value })}
            />
          </label>
          <label className="hmi-field">
            <span>現場崗位編號（官方必填）</span>
            <input
              type="text"
              value={config.stationNo}
              placeholder="例：001"
              onChange={(e) => onUpdateScreenMeta({ stationNo: e.target.value })}
            />
          </label>
          <div className="hmi-field">
            <span>畫面背景底色</span>
            <div className="hmi-swatch-row">
              {HMI_BG_SWATCHES.map((sw) => (
                <button
                  key={sw.value}
                  type="button"
                  className={`hmi-bg-swatch ${config.backgroundColor === sw.value ? 'is-active' : ''}`}
                  style={{ background: sw.value }}
                  title={sw.label}
                  onClick={() => onUpdateScreenMeta({ backgroundColor: sw.value })}
                />
              ))}
            </div>
          </div>
          <p className="hmi-prop-tip">
            點擊左側畫布上任一元件即可編輯文字、位址綁定與綠／紅配色。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="hmi-prop-pane">
      <div className="hmi-prop-head">
        <strong>
          屬性編輯 ·{' '}
          {selectedElement.kind === 'TEXT'
            ? '靜態文字'
            : selectedElement.kind === 'BIT_LAMP'
              ? `指示燈 ${selectedElement.targetId}`
              : selectedElement.kind === 'BIT_SWITCH'
                ? `位元按鈕 ${selectedElement.targetId}`
                : `三段開關 ${selectedElement.targetId}`}
        </strong>
        <button
          type="button"
          className="hmi-prop-del-btn"
          onClick={() => onRemoveElement(selectedElement.id)}
          title="刪除此元件"
        >
          <IconTrash size={13} /> 刪除
        </button>
      </div>

      <div className="hmi-prop-body">
        {selectedElement.kind === 'TEXT' && (() => {
          const el = selectedElement as HmiTextElement;
          return (
            <>
              <label className="hmi-field">
                <span>文字內容</span>
                <input
                  type="text"
                  value={el.text}
                  onChange={(e) => onUpdateElement(el.id, { text: e.target.value })}
                />
              </label>
              <div className="hmi-field-row">
                <label className="hmi-field">
                  <span>字級 (px)</span>
                  <input
                    type="number"
                    min={12}
                    max={30}
                    value={el.fontSize ?? 16}
                    onChange={(e) =>
                      onUpdateElement(el.id, { fontSize: Number(e.target.value) || 16 })
                    }
                  />
                </label>
                <label className="hmi-field">
                  <span>文字顏色</span>
                  <input
                    type="color"
                    value={el.color ?? '#0f172a'}
                    onChange={(e) => onUpdateElement(el.id, { color: e.target.value })}
                  />
                </label>
              </div>
              <button
                type="button"
                className="btn-secondary hmi-quick-fill-btn"
                onClick={() =>
                  onUpdateElement(el.id, {
                    text: `${config.candidateName || '王小明'}  崗位：${config.stationNo || '001'}`,
                    color: '#1d4ed8',
                    role: 'CANDIDATE_INFO',
                  })
                }
              >
                快速填入考生姓名與崗位編號
              </button>
            </>
          );
        })()}

        {selectedElement.kind === 'BIT_LAMP' && (() => {
          const el = selectedElement as HmiBitLampElement;
          const devErr = validateReadableLampDevice(el.device);
          return (
            <>
              <div className="hmi-field-row">
                <label className="hmi-field">
                  <span>對應功能</span>
                  <select
                    value={el.targetId}
                    onChange={(e) =>
                      onUpdateElement(el.id, {
                        targetId: e.target.value,
                        label: e.target.value,
                      })
                    }
                  >
                    {['PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'EMS'].map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="hmi-field">
                  <span>外型</span>
                  <select
                    value={el.shape ?? 'CIRCLE'}
                    onChange={(e) =>
                      onUpdateElement(el.id, {
                        shape: e.target.value === 'RECT' ? 'RECT' : 'CIRCLE',
                      })
                    }
                  >
                    <option value="CIRCLE">圓形</option>
                    <option value="RECT">矩形</option>
                  </select>
                </label>
              </div>
              <label className="hmi-field">
                <span>監控軟元件（Y / X / M）</span>
                <input
                  type="text"
                  value={el.device}
                  onChange={(e) =>
                    onUpdateElement(el.id, { device: e.target.value.toUpperCase() })
                  }
                />
              </label>
              {devErr && (
                <div className="hmi-inline-error">
                  <IconAlertCircle size={13} /> {devErr}
                </div>
              )}
              <div className="hmi-field-row">
                <label className="hmi-field">
                  <span>未動作色</span>
                  <select
                    value={el.offColor}
                    onChange={(e) =>
                      onUpdateElement(el.id, { offColor: e.target.value as HmiColor })
                    }
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="hmi-field">
                  <span>動作／異常色</span>
                  <select
                    value={el.onColor}
                    onChange={(e) =>
                      onUpdateElement(el.id, { onColor: e.target.value as HmiColor })
                    }
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="hmi-field-row">
                <label className="hmi-field">
                  <span>未動作文字</span>
                  <input
                    type="text"
                    value={el.offText ?? ''}
                    onChange={(e) => onUpdateElement(el.id, { offText: e.target.value })}
                  />
                </label>
                <label className="hmi-field">
                  <span>動作文字</span>
                  <input
                    type="text"
                    value={el.onText ?? ''}
                    onChange={(e) => onUpdateElement(el.id, { onText: e.target.value })}
                  />
                </label>
              </div>
              <label className="hmi-check-row">
                <input
                  type="checkbox"
                  checked={el.invert === true}
                  onChange={(e) => onUpdateElement(el.id, { invert: e.target.checked })}
                />
                <span>反相顯示（例：直綁 NC 之 X6 急停接點）</span>
              </label>
            </>
          );
        })()}

        {selectedElement.kind === 'BIT_SWITCH' && (() => {
          const el = selectedElement as HmiBitSwitchElement;
          const devErr = validateWritableMDevice(el.device);
          return (
            <>
              <div className="hmi-field-row">
                <label className="hmi-field">
                  <span>對應功能</span>
                  <select
                    value={el.targetId}
                    onChange={(e) =>
                      onUpdateElement(el.id, {
                        targetId: e.target.value,
                        label: e.target.value,
                      })
                    }
                  >
                    <option value="PB1">PB1（警報 OFF）</option>
                    <option value="PB2">PB2（手動操作）</option>
                  </select>
                </label>
                <label className="hmi-field">
                  <span>動作模式</span>
                  <select
                    value={el.mode}
                    onChange={(e) =>
                      onUpdateElement(el.id, {
                        mode: e.target.value === 'TOGGLE' ? 'TOGGLE' : 'MOMENTARY',
                      })
                    }
                  >
                    <option value="MOMENTARY">觸發型（按住 ON）</option>
                    <option value="TOGGLE">交替型（點擊切換）</option>
                  </select>
                </label>
              </div>
              <label className="hmi-field">
                <span>寫入內部繼電器（僅限 M0–M499）</span>
                <input
                  type="text"
                  value={el.device}
                  onChange={(e) =>
                    onUpdateElement(el.id, { device: e.target.value.toUpperCase() })
                  }
                />
              </label>
              {devErr && (
                <div className="hmi-inline-error">
                  <IconAlertCircle size={13} /> {devErr}
                </div>
              )}
              <div className="hmi-field-row">
                <label className="hmi-field">
                  <span>未動作色</span>
                  <select
                    value={el.offColor}
                    onChange={(e) =>
                      onUpdateElement(el.id, { offColor: e.target.value as HmiColor })
                    }
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="hmi-field">
                  <span>動作色</span>
                  <select
                    value={el.onColor}
                    onChange={(e) =>
                      onUpdateElement(el.id, { onColor: e.target.value as HmiColor })
                    }
                  >
                    {COLOR_OPTIONS.map((c) => (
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

        {selectedElement.kind === 'SELECTOR_3POS' && (() => {
          const el = selectedElement as HmiSelector3PosElement;
          const isPulse = el.binding.mode === 'PULSE_COUNTER';
          return (
            <>
              <label className="hmi-field">
                <span>綁定模式</span>
                <select
                  value={el.binding.mode}
                  onChange={(e) => {
                    if (e.target.value === 'PULSE_COUNTER') {
                      onUpdateElement(el.id, {
                        binding: {
                          mode: 'PULSE_COUNTER',
                          pulseDevice: 'M3',
                          cycleOrder: ['1', '0', '2'],
                        },
                      });
                    } else {
                      onUpdateElement(el.id, {
                        binding: {
                          mode: 'THREE_BIT_DIRECT',
                          devices: { '1': 'M101', '0': 'M100', '2': 'M102' },
                        },
                      });
                    }
                  }}
                >
                  <option value="PULSE_COUNTER">課本單脈衝模式（C0 + CMP）</option>
                  <option value="THREE_BIT_DIRECT">三點直綁模式（3 顆 M）</option>
                </select>
              </label>
              {isPulse && el.binding.mode === 'PULSE_COUNTER' ? (
                <>
                  <label className="hmi-field">
                    <span>脈衝位址（例：M3）</span>
                    <input
                      type="text"
                      value={el.binding.pulseDevice}
                      onChange={(e) =>
                        onUpdateElement(el.id, {
                          binding: {
                            mode: 'PULSE_COUNTER',
                            pulseDevice: e.target.value.toUpperCase(),
                            cycleOrder: ['1', '0', '2'],
                          },
                        })
                      }
                    />
                  </label>
                  {validateWritableMDevice(el.binding.pulseDevice) && (
                    <div className="hmi-inline-error">
                      <IconAlertCircle size={13} />{' '}
                      {validateWritableMDevice(el.binding.pulseDevice)}
                    </div>
                  )}
                </>
              ) : el.binding.mode === 'THREE_BIT_DIRECT' ? (
                <div className="hmi-field-row three-col">
                  {(['1', '0', '2'] as const).map((posKey) => {
                    const binding = el.binding as {
                      mode: 'THREE_BIT_DIRECT';
                      devices: Record<string, string>;
                    };
                    return (
                      <label key={posKey} className="hmi-field">
                        <span>段位 {posKey}</span>
                        <input
                          type="text"
                          value={binding.devices[posKey] ?? ''}
                          onChange={(e) =>
                            onUpdateElement(el.id, {
                              binding: {
                                mode: 'THREE_BIT_DIRECT',
                                devices: {
                                  ...binding.devices,
                                  [posKey]: e.target.value.toUpperCase(),
                                },
                              },
                            })
                          }
                        />
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </>
          );
        })()}
      </div>
    </div>
  );
}
