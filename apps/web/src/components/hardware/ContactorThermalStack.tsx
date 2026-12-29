import { useState, type ReactNode } from 'react';

interface ContactorThermalStackProps {
  mcCode: string;
  thCode: string;
  /** 題目對應額定電流（Q1: 15A / 9A / 9A；Q2: 9A / 9A） */
  ratedAmps: number;
  /** 馬達簡稱（如 M1 / #1 泵） */
  motorTag: string;
  /** 電磁接觸器目前吸合狀態 */
  energized: boolean;
  /** 積熱電驛過載跳脫狀態 */
  tripped: boolean;
  /** 選配：Q2 §7.4(1) 接觸器強制吸合測試（PLC 未輸出卻吸合） */
  forceClosed?: boolean;
  onToggleForceClosed?: () => void;
  onTripTh: () => void;
  onResetTh: () => void;
  testHighlighted?: boolean;
  testCallout?: ReactNode;
  resetHighlighted?: boolean;
  resetCallout?: ReactNode;
  forceHighlighted?: boolean;
  forceCallout?: ReactNode;
  compact?: boolean;
}

/**
 * 全站共用擬真「士林 S-P16 電磁接觸器 ＋ 三銅腳直掛積熱電驛 TH」一體組合（對齊圖 5、圖 6）：
 * - 上方 MC：黑殼溝槽、淺灰面板標示 1L1/3L2/5L3、2T1/4T2/6T3、13NO/21NC/22NC/14NO、
 *   中央機械吸合視窗（吸合明顯內凹切換）＋ 面板高對比啟動指示小燈。
 * - 下方 TH：以三支垂直銅腳直掛 MC 正下方，本體整合可點擊之「藍色凸起 RESET 鈕」、
 *   「白色可微調 RC.A 電流刻度盤」、「TRIP 測試撥片槽」與跳脫旗標（熱區 ≥ 22×20px）。
 */
export function ContactorThermalStack({
  mcCode,
  thCode,
  ratedAmps,
  motorTag,
  energized,
  tripped,
  forceClosed,
  onToggleForceClosed,
  onTripTh,
  onResetTh,
  testHighlighted = false,
  testCallout,
  resetHighlighted = false,
  resetCallout,
  forceHighlighted = false,
  forceCallout,
  compact = false,
}: ContactorThermalStackProps) {
  // 白色 RC.A 電流刻度轉盤可點擊微調（以題目額定為預設，提供 3 段擬真刻度互動）
  const dialStops = [
    { amps: ratedAmps, angle: 0 },
    { amps: Number((ratedAmps * 1.1).toFixed(1)), angle: 42 },
    { amps: Number((ratedAmps * 0.9).toFixed(1)), angle: -42 },
  ] as const;
  const [dialIdx, setDialIdx] = useState(0);
  const activeDial = dialStops[dialIdx] ?? dialStops[0];

  const visualEngaged = energized || forceClosed === true;

  return (
    <div
      className={[
        'hw-mcth-unit',
        compact ? 'is-compact' : '',
        visualEngaged ? 'is-mc-energized' : '',
        tripped ? 'is-th-tripped' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* === 上部：士林 S-P16 電磁接觸器本體（圖 5） === */}
      <div className="hw-mc-chassis" title={`${mcCode}（${motorTag}）電磁接觸器：${visualEngaged ? '吸合 ON' : '釋放 OFF'}`}>
        {/* 上排 3 主極 ＋ 輔點黃銅十字螺絲 */}
        <div className="mc-screw-strip top" aria-hidden="true">
          <span className="brass-screw" />
          <span className="brass-screw" />
          <span className="brass-screw" />
          <span className="brass-screw is-aux" />
        </div>

        {/* 淺灰 S-P16 面板 */}
        <div className="mc-front-faceplate">
          <div className="mc-term-row top">
            <span>1L1</span>
            <span>3L2</span>
            <span>5L3</span>
            <span className="mc-aux-lbl">13NO</span>
          </div>

          <div className="mc-face-center">
            <div className="mc-left-brand">
              <span className="mc-dev-id">{mcCode}</span>
              <span className="mc-model-badge">S-P16</span>
              {/* 面板整合高對比啟動指示小燈 */}
              <span
                className={`mc-pilot-led ${visualEngaged ? 'is-on' : 'is-off'}`}
                title={`${mcCode} 啟動指示燈：${visualEngaged ? '運轉吸合' : '停止熄滅'}`}
              >
                <i className="mc-pilot-dot" />
                <span>{visualEngaged ? 'ON' : 'OFF'}</span>
              </span>
            </div>

            {/* 中央黑色機械銜鐵視窗（吸合時明顯內凹變色） */}
            <div className={`mc-plunger-well ${visualEngaged ? 'is-pulled' : ''}`}>
              <span className="mc-plunger-block" />
              <span className="mc-plunger-tag">{visualEngaged ? '吸合' : '釋放'}</span>
            </div>

            <div className="mc-right-aux">
              <span>21NC</span>
              <span className="mc-shihlin-mark">Shihlin</span>
              <span>22NC</span>
            </div>
          </div>

          <div className="mc-term-row bottom">
            <span>2T1</span>
            <span>4T2</span>
            <span>6T3</span>
            <span className="mc-aux-lbl">14NO</span>
          </div>
        </div>

        {/* Q2 選配：本體整合式 §7.4(1) 強制吸合機械撥片（不佔額外大卡空間） */}
        {onToggleForceClosed !== undefined && (
          <div className={`mc-force-bar ${forceHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}>
            {forceCallout}
            <button
              type="button"
              className={`mc-force-tab ${forceClosed ? 'is-forced' : ''}`}
              onClick={onToggleForceClosed}
              title={`模擬「PLC 未輸出但 ${mcCode} 異常強制吸合」（§7.4(1) 輸出確認故障測試）`}
            >
              {forceClosed ? '⚡ 強制吸合中（點釋放）' : '⚡ 強制吸合 (§7.4)'}
            </button>
          </div>
        )}
      </div>

      {/* === 連接橋：三支垂直銅腳直插 MC 正下方（圖 6 頂部三銅腳） === */}
      <div className="hw-th-copper-legs" aria-hidden="true">
        <span className="copper-leg" />
        <span className="copper-leg" />
        <span className="copper-leg" />
      </div>

      {/* === 下部：直掛積熱電驛 TH 本體（圖 6：H/A 跳脫旗標 ＋ 藍 RESET ＋ 白 RC.A 轉盤 ＋ TRIP 撥片） === */}
      <div className="hw-th-chassis">
        <div className="th-head-strip">
          <span className="th-code-label">{thCode}</span>
          <span className="th-rating-chip">{activeDial.amps}A</span>
          <span className={`th-status-flag ${tripped ? 'is-tripped' : ''}`}>
            {tripped ? 'TRIP' : 'OK'}
          </span>
        </div>

        {/* 本體可互動控制排（4 大實物特徵，熱區皆 >= 22×20px） */}
        <div className="th-body-controls">
          {/* 1. 左側 H/A 跳脫機械指示窗 */}
          <div
            className={`th-ha-window ${tripped ? 'is-tripped' : ''}`}
            title={`${thCode} 機械跳脫狀態：${tripped ? '已跳脫 (TRIP)' : '正常閉合'}`}
          >
            <span className="th-ha-pin" />
            <span className="th-micro-lbl">{tripped ? '跳' : 'H/A'}</span>
          </div>

          {/* 2. 中左：藍色凸起 RESET 復歸鈕 */}
          <div className={`th-ctrl-slot ${resetHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}>
            {resetCallout}
            <button
              type="button"
              className={`th-blue-reset-btn ${tripped ? 'is-actionable' : ''}`}
              onClick={onResetTh}
              title={`按下 ${thCode} 藍色凸起 RESET 鈕復歸`}
              aria-label={`${thCode} RESET 復歸`}
            >
              <span className="th-reset-cap" />
              <span className="th-micro-lbl">RST</span>
            </button>
          </div>

          {/* 3. 中右：白色 RC.A 電流刻度轉盤 */}
          <button
            type="button"
            className="th-rca-dial-btn"
            onClick={() => setDialIdx((i) => (i + 1) % dialStops.length)}
            title={`${thCode} 白色 RC.A 電流刻度轉盤（設定：${activeDial.amps}A，點擊微調刻度）`}
            aria-label={`${thCode} RC.A 刻度 ${activeDial.amps}A`}
          >
            <span className="th-rca-face">
              <span
                className="th-rca-arrow"
                style={{ transform: `rotate(${activeDial.angle}deg)` }}
              />
            </span>
            <span className="th-micro-lbl">RC.A</span>
          </button>

          {/* 4. 右側：TRIP 測試撥片槽 */}
          <div className={`th-ctrl-slot ${testHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}>
            {testCallout}
            <button
              type="button"
              className={`th-trip-slot-btn ${tripped ? 'is-tripped' : ''}`}
              onClick={onTripTh}
              title={`撥動 ${thCode} TRIP 測試槽模擬過載跳脫`}
              aria-label={`${thCode} TRIP 測試跳脫`}
            >
              <span className="th-trip-slider" />
              <span className="th-micro-lbl">TRIP</span>
            </button>
          </div>
        </div>

        {/* 底部 95/96/97/98 黃銅十字接點螺絲 */}
        <div className="mc-screw-strip bottom" aria-hidden="true">
          <span className="brass-screw is-small" />
          <span className="brass-screw is-small" />
          <span className="brass-screw is-small" />
          <span className="brass-screw is-small" />
        </div>
      </div>
    </div>
  );
}
