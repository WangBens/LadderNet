import type { ReactNode } from 'react';

export type BuzzerVisualMode = 'SILENT' | 'STEADY' | 'INTERMITTENT';

interface PanelBuzzerProps {
  sounding: boolean;
  mode: BuzzerVisualMode;
  nameplate?: string;
  code?: string;
  tooltip?: string;
}

/**
 * 全站共用擬真百葉孔工業警報蜂鳴器 BZ（第 1、2 題外觀 100% 統一）。
 */
export function PanelBuzzer({
  sounding,
  mode,
  nameplate = '過載警報',
  code = 'BZ',
  tooltip = '過載／異常警報蜂鳴器 BZ',
}: PanelBuzzerProps) {
  return (
    <div className="door-slot hw-shared-bz" title={tooltip}>
      <span className="hw-nameplate-top">{nameplate}</span>
      <div
        className={`hw-shield ${sounding ? 'is-bz-active' : ''}`}
        data-bz-mode={mode}
      >
        <span className="hw-shield-code">{code}</span>
        <div
          className={[
            'hw-buzzer-grille',
            sounding ? 'is-sounding' : '',
            mode === 'INTERMITTENT' ? 'is-pulse' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className="bz-wave wave-1" aria-hidden="true" />
          <span className="bz-wave wave-2" aria-hidden="true" />
          <span className="bz-louver-ring" aria-hidden="true" />
          <span className="bz-cross-h" aria-hidden="true" />
          <span className="bz-cross-v" aria-hidden="true" />
        </div>
      </div>
      <span className={`bz-mode-chip mode-${mode.toLowerCase()}`}>
        {mode === 'INTERMITTENT' ? '1Hz 斷續' : mode === 'STEADY' ? '恆響' : '靜音'}
      </span>
    </div>
  );
}

interface EmergencyStopButtonProps {
  code: string;
  nameplate?: string;
  subLabelNormal?: string;
  subLabelLatched?: string;
  latched: boolean;
  onToggle: () => void;
  highlighted?: boolean;
  callout?: ReactNode;
  title?: string;
  guideTarget?: string;
  className?: string;
}

/**
 * 全站共用擬真「黃底紅凸面蘑菇頭」自鎖緊急停止開關（第 1 題 PB6、第 2 題 EMS、第 6 題 PB6 外觀 100% 統一）。
 */
export function EmergencyStopButton({
  code,
  nameplate = '緊急停止',
  subLabelNormal = '正常復歸',
  subLabelLatched = '已栓鎖·點旋開',
  latched,
  onToggle,
  highlighted = false,
  callout,
  title,
  guideTarget,
  className,
}: EmergencyStopButtonProps) {
  return (
    <div
      data-guide-target={guideTarget}
      className={[
        'door-slot',
        'hw-shared-emo',
        className ?? '',
        highlighted ? 'hw-guide-target-ring' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {callout}
      <span className="hw-nameplate-top">{nameplate}</span>
      <div className={`hw-shield is-control-shield ${latched ? 'is-emo-latched-frame' : ''}`}>
        <span className="hw-shield-code">{code}</span>
        <button
          type="button"
          className={`hw-emo-base ${latched ? 'is-latched' : ''}`}
          onClick={onToggle}
          title={title ?? `${code} 自鎖式緊急停止：點擊壓下栓鎖，再點擊順時針旋開復歸`}
          aria-label={`${code} 緊急停止開關`}
          aria-pressed={latched}
        >
          <span className="hw-emo-mushroom">
            <svg viewBox="0 0 36 36" className="emo-arrows-svg" aria-hidden="true">
              <path
                d="M 10 18 A 8 8 0 0 1 25 14"
                fill="none"
                stroke="rgba(255,255,255,0.88)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <polygon points="26.5,11 26.8,16.5 22,14.8" fill="rgba(255,255,255,0.9)" />
              <path
                d="M 26 19 A 8 8 0 0 1 11 22"
                fill="none"
                stroke="rgba(255,255,255,0.88)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <polygon points="9.5,25 9.2,19.5 14,21.2" fill="rgba(255,255,255,0.9)" />
            </svg>
          </span>
        </button>
      </div>
      <span className={`hw-sub-state ${latched ? 'is-danger-text' : ''}`}>
        {latched ? subLabelLatched : subLabelNormal}
      </span>
    </div>
  );
}
