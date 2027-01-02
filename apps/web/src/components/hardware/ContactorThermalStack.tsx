import type { ReactNode } from 'react';

interface ContactorThermalStackProps {
  mcCode: string;
  thCode?: string;
  /** 題目對應額定電流（Q1: 15A / 9A / 9A；Q2: 9A / 9A） */
  ratedAmps?: number;
  /** 馬達簡稱（如 M1 / #1 泵 / 伺服主電） */
  motorTag: string;
  /** 電磁接觸器目前吸合狀態 */
  energized: boolean;
  /** 積熱電驛過載跳脫狀態（hideThermal=true 時忽略） */
  tripped?: boolean;
  /** Phase 5.2：隱藏下方銅腳與積熱電驛（供第 3 題獨立 MC1 直流電磁接觸器複用） */
  hideThermal?: boolean;
  /** 選配：Q2 §7.4(1) / Q5 §6.5(2) 接觸器強制吸合測試（PLC 未輸出卻吸合） */
  forceClosed?: boolean;
  /** 強制吸合條文代號（預設 '§7.4'，第 5 題傳 '§6.5'） */
  forceClauseLabel?: string;
  onToggleForceClosed?: () => void;
  onTripTh?: () => void;
  onResetTh?: () => void;
  testHighlighted?: boolean;
  testCallout?: ReactNode;
  resetHighlighted?: boolean;
  resetCallout?: ReactNode;
  forceHighlighted?: boolean;
  forceCallout?: ReactNode;
  compact?: boolean;
}

/**
 * 全站共用放大直立版「士林 S-P16 電磁接觸器 ＋ 三銅腳直掛積熱電驛 TH」（Phase 4.3.1 精修）：
 * - 上方 MC：紮實直立比例、放大中央機械吸合視窗與高亮度運轉指示燈；
 * - 連接橋：三支垂直銅腳直掛 MC 正下方；
 * - 下方 TH：精簡只保留「TRIP（紅底醒目跳脫測試鈕）」與「RST（藍底立體復歸鈕）」兩顆大按鈕，
 *   搭配該題額定標示（15A / 9A）與跳脫紅燈／正常綠燈。
 */
export function ContactorThermalStack({
  mcCode,
  thCode = '',
  ratedAmps = 9,
  motorTag,
  energized,
  tripped = false,
  hideThermal = false,
  forceClosed,
  forceClauseLabel = '§7.4',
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
  const visualEngaged = energized || forceClosed === true;

  return (
    <div
      className={[
        'hw-mcth-unit',
        compact ? 'is-compact' : '',
        hideThermal ? 'is-mc-only' : '',
        visualEngaged ? 'is-mc-energized' : '',
        !hideThermal && tripped ? 'is-th-tripped' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* === 上部：士林 S-P16 電磁接觸器本體（紮實直立比例） === */}
      <div
        className="hw-mc-chassis"
        title={`${mcCode}（${motorTag}）電磁接觸器：${visualEngaged ? '吸合 ON' : '釋放 OFF'}`}
      >
        {/* 上排 3 主極 ＋ 輔點黃銅十字螺絲 */}
        <div className="mc-screw-strip top" aria-hidden="true">
          <span className="brass-screw" />
          <span className="brass-screw" />
          <span className="brass-screw" />
          <span className="brass-screw is-aux" />
        </div>

        {/* 淺灰 S-P16 放大直立面板 */}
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
              <span className="mc-motor-sub">{motorTag}</span>
              {/* 面板整合高亮度啟動指示燈 */}
              <span
                className={`mc-pilot-led ${visualEngaged ? 'is-on' : 'is-off'}`}
                title={`${mcCode} 啟動指示燈：${visualEngaged ? '運轉吸合' : '停止熄滅'}`}
              >
                <i className="mc-pilot-dot" />
                <span>{visualEngaged ? 'ON' : 'OFF'}</span>
              </span>
            </div>

            {/* 放大版中央黑色機械銜鐵視窗（吸合明顯內凹亮青藍） */}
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

        {/* Q2 選配：本體整合式 §7.4(1) 強制吸合機械撥片 */}
        {onToggleForceClosed !== undefined && (
          <div
            className={`mc-force-bar ${forceHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}
          >
            {forceCallout}
            <button
              type="button"
              className={`mc-force-tab ${forceClosed ? 'is-forced' : ''}`}
              onClick={onToggleForceClosed}
              title={`模擬「PLC 未輸出但 ${mcCode} 異常強制吸合」（${forceClauseLabel} 輸出確認故障測試）`}
            >
              {forceClosed ? '⚡ 強制吸合中（點釋放）' : `⚡ 強制吸合 (${forceClauseLabel})`}
            </button>
          </div>
        )}
      </div>

      {!hideThermal && (
        <>
          {/* === 連接橋：三支垂直銅腳直插 MC 正下方 === */}
          <div className="hw-th-copper-legs" aria-hidden="true">
            <span className="copper-leg" />
            <span className="copper-leg" />
            <span className="copper-leg" />
          </div>

          {/* === 下部：精簡放大直掛積熱電驛 TH 本體（僅保留 TRIP 與 RST 兩顆大按鈕） === */}
          <div className="hw-th-chassis">
            <div className="th-head-strip">
              <div className="th-id-group">
                <span className="th-code-label">{thCode}</span>
                <span className="th-rating-chip">{ratedAmps}A</span>
              </div>
              <span className={`th-status-flag ${tripped ? 'is-tripped' : ''}`}>
                <i className="th-status-dot" aria-hidden="true" />
                {tripped ? 'TRIP 跳脫' : 'OK 正常'}
              </span>
            </div>

            {/* 精簡雙大鈕操作排：左紅 TRIP 測試跳脫 ＋ 右藍立體 RST 復歸 */}
            <div className="th-body-controls is-two-btn">
              <div
                className={`th-ctrl-slot ${testHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}
              >
                {testCallout}
                <button
                  type="button"
                  className={`th-trip-big-btn ${tripped ? 'is-tripped' : ''}`}
                  onClick={onTripTh}
                  title={`按下 ${thCode} TRIP 鈕模擬過載跳脫`}
                  aria-label={`${thCode} TRIP 測試跳脫`}
                >
                  <span className="th-btn-title">TRIP</span>
                  <span className="th-btn-sub">{tripped ? '已跳脫' : '過載測試'}</span>
                </button>
              </div>

              <div
                className={`th-ctrl-slot ${resetHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}
              >
                {resetCallout}
                <button
                  type="button"
                  className={`th-reset-big-btn ${tripped ? 'is-actionable' : ''}`}
                  onClick={onResetTh}
                  title={`按下 ${thCode} 藍色立體 RST 鈕復歸`}
                  aria-label={`${thCode} RESET 復歸`}
                >
                  <span className="th-btn-title">RST</span>
                  <span className="th-btn-sub">藍色復歸</span>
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
        </>
      )}
    </div>
  );
}

interface ThermalOverloadBlockProps {
  thCode?: string;
  ratedAmps?: number;
  /** Phase 8.2 選填：自訂額定標記（例如第 6 題 SMC '3HP' / INV '0.75kW'），預設顯示 `${ratedAmps}A` */
  ratingLabel?: string;
  /** Phase 8.2 選填：導覽目標 data-guide-target 前綴（預設 'TH' → TH_TEST / TH_RESET） */
  targetIdPrefix?: string;
  motorTag: string;
  tripped: boolean;
  onTripTh: () => void;
  onResetTh: () => void;
  testHighlighted?: boolean;
  testCallout?: ReactNode;
  resetHighlighted?: boolean;
  resetCallout?: ReactNode;
  compact?: boolean;
}

/**
 * 獨立置中積熱電驛 TH 本體（供第 5 題單顆共用 TH 9A 保護單一正反轉馬達 M）：
 * 沿用與 ContactorThermalStack 完全一致之士林 TH 直立雙大鈕外觀（紅 TRIP ＋ 藍 RST ＋ OK/TRIP 燈），
 * 不橫跨 MC1/MC2 亦不因三層鋁軌而壓扁。
 */
export function ThermalOverloadBlock({
  thCode = 'TH',
  ratedAmps = 9,
  ratingLabel,
  targetIdPrefix = 'TH',
  motorTag,
  tripped,
  onTripTh,
  onResetTh,
  testHighlighted = false,
  testCallout,
  resetHighlighted = false,
  resetCallout,
  compact = false,
}: ThermalOverloadBlockProps) {
  const displayRating = ratingLabel ?? `${ratedAmps}A`;
  return (
    <div
      className={`hw-mcth-unit is-th-standalone ${compact ? 'is-compact-th' : ''} ${tripped ? 'is-th-tripped' : ''}`}
      title={`${thCode} (${displayRating}) 過載保護 · ${motorTag}：${tripped ? '已過載跳脫' : '正常待機'}`}
    >
      <div className="hw-th-chassis is-standalone">
        <div className="th-head-strip">
          <div className="th-id-group">
            <span className="th-code-label">{thCode}</span>
            <span className="th-rating-chip">{displayRating}</span>
            <span className="th-shared-motor-tag">{motorTag}</span>
          </div>
          <span className={`th-status-flag ${tripped ? 'is-tripped' : ''}`}>
            <i className="th-status-dot" aria-hidden="true" />
            {tripped ? 'TRIP' : 'OK'}
          </span>
        </div>

        <div className="th-body-controls is-two-btn">
          <div
            data-guide-target={`${targetIdPrefix}_TEST`}
            className={`th-ctrl-slot ${testHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}
          >
            {testCallout}
            <button
              type="button"
              className={`th-trip-big-btn ${tripped ? 'is-tripped' : ''}`}
              onClick={onTripTh}
              title={`按下 ${thCode} TRIP 鈕模擬過載跳脫`}
              aria-label={`${thCode} TRIP 測試跳脫`}
            >
              <span className="th-btn-title">TRIP</span>
              <span className="th-btn-sub">{tripped ? '已跳脫' : '過載測試'}</span>
            </button>
          </div>

          <div
            data-guide-target={`${targetIdPrefix}_RESET`}
            className={`th-ctrl-slot ${resetHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}
          >
            {resetCallout}
            <button
              type="button"
              className={`th-reset-big-btn ${tripped ? 'is-actionable' : ''}`}
              onClick={onResetTh}
              title={`按下 ${thCode} 藍色立體 RST 鈕復歸`}
              aria-label={`${thCode} RESET 復歸`}
            >
              <span className="th-btn-title">RST</span>
              <span className="th-btn-sub">藍色復歸</span>
            </button>
          </div>
        </div>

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
