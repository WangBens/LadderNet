import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconCpu,
  IconDeviceFloppy,
  IconLock,
  IconShieldCheck,
  IconSparkles,
} from '@tabler/icons-react';
import { useMemo } from 'react';
import {
  getLobbyProgressSummary,
  type LobbyProgressSummary,
} from '../store/workspacePersistence.js';

interface LobbyQuestionSpec {
  id: string;
  stationLabel: string;
  title: string;
  summary: string;
  tags: ReadonlyArray<string>;
  availability: 'OPEN' | 'ENGINE_READY' | 'PLANNED';
  statusNote?: string;
}

const STATION_1_QUESTIONS: ReadonlyArray<LobbyQuestionSpec> = [
  {
    id: 'q1',
    stationLabel: '01300 乙級第一站 · 第一題',
    title: '自動啟閉控制',
    summary:
      '三段輸送帶順序啟動／依序清料、XPS-AF 雙通道安全電驛、積算計時器 T250–T254 與官方 11 大項黑箱評分。',
    tags: ['XPS-AF 安全電驛', '三段輸送帶', '積算計時 T250', '11 大項批改'],
    availability: 'OPEN',
  },
  {
    id: 'q2',
    stationLabel: '01300 乙級第一站 · 第二題',
    title: '兩部抽水機控制（含 HMI）',
    summary:
      '7 吋人機介面繪圖與操作、COS1 三模式（CMP 比較指令）、水塔雙球液位控制、單／雙過載警報與 §7.4 輸出確認鎖定。',
    tags: ['7 吋 HMI 設計器', 'CMP 比較指令', '水塔雙球液位', '§7.4 輸出確認'],
    availability: 'OPEN',
  },
  {
    id: 'q3',
    stationLabel: '01300 乙級第一站 · 第三題',
    title: '多段行程教導運轉定位與顯示控制',
    summary:
      '三菱 FX3U-32MT 搭配士林 SDE-010A2 伺服驅動器、DDRVA / DZRN 定位控制、C253 手搖輪寸動、教導記憶（A/B/C/D）與官方 9 大項（次要 107 項）黑箱批改。',
    tags: ['FX3U-32MT 定位', 'DDRVA / DZRN', 'C253 手搖輪', '9 大項 · 次要 107 項'],
    availability: 'OPEN',
  },
  {
    id: 'q4',
    stationLabel: '01300 乙級第一站 · 第四題',
    title: '粉料秤重控制系統',
    summary:
      'FX3U-32MR 搭配永宏 FBs-1HLC5 秤重模組（CH2 RS-485 ADPRW）、4 位 BCD 指撥 DSW、四段料位補償、出料斷電 ≤5s/>5s 保持與官方 5 大項（次要 55 項）黑箱批改。',
    tags: ['DSW 指撥開關', 'ADPRW Modbus', '停電保持 RTC', '5 大項 · 次要 55 項'],
    availability: 'OPEN',
  },
  {
    id: 'q5',
    stationLabel: '01300 乙級第一站 · 第五題',
    title: '自動門開閉控制',
    summary:
      'FX3U-32MR 搭配正反轉外部常閉互鎖、PL1/PL2 經 MC 輔助接點、10 秒預告關門、紅外線活體防夾、§6.4/§6.5 過載與輸出確認鎖定及官方 12 大項（次要 101 項）黑箱批改。',
    tags: ['正反轉外部互鎖', 'PL 經 MC 接點', '活體防夾 / TH 過載', '12 大項 · 次要 101 項'],
    availability: 'OPEN',
  },
  {
    id: 'q6',
    stationLabel: '01300 乙級第一站 · 第六題',
    title: '污水池排放控制',
    summary:
      'FX3U-32MR 搭配 3 線式 PNP/NPN 水位近接開關（PXS1–PXS6）、緩啟動器 SMC（3s 旁路）與變頻器 INV（40%/100%）、M8034 停機與官方 7 大項（次要 69 項）黑箱批改。',
    tags: ['PNP / NPN 近接', 'SMC 緩啟動 / INV', 'M8034 / 並進分歧', '7 大項 · 次要 69 項'],
    availability: 'ENGINE_READY',
    statusNote: '核心引擎就緒（Phase 8.2 開放）',
  },
];

interface QuestionLobbyProps {
  refreshKey: number;
  loadingQuestionId?: string | null;
  onSelectQuestion: (questionId: string) => void;
}

export function QuestionLobby({
  refreshKey,
  loadingQuestionId = null,
  onSelectQuestion,
}: QuestionLobbyProps) {
  const progressByQuestion = useMemo(() => {
    const map = new Map<string, LobbyProgressSummary>();
    for (const q of STATION_1_QUESTIONS) {
      if (q.availability === 'OPEN') {
        map.set(q.id, getLobbyProgressSummary(q.id));
      }
    }
    return map;
  }, [refreshKey]);

  return (
    <div className="lobby-shell">
      <header className="lobby-header">
        <div className="lobby-brand">
          <div className="lobby-brand-logo">
            <IconCpu size={24} />
          </div>
          <div>
            <h1>LadderNet</h1>
            <p className="lobby-subtitle">
              台灣工業配線乙級（01300）PLC 模擬、外部接線驗證與黑箱自動批改平台
            </p>
          </div>
        </div>

        <div className="lobby-badges" aria-label="平台特性">
          <span className="lobby-meta-pill">
            <IconDeviceFloppy size={14} /> 分題本地自動存檔
          </span>
          <span className="lobby-meta-pill">
            <IconShieldCheck size={14} /> 確定性無頭黑箱評分
          </span>
          <span className="lobby-meta-pill">
            <IconSparkles size={14} /> GX Works2 鍵盤直打 ＋ STL 步進
          </span>
        </div>
      </header>

      <main className="lobby-main">
        <div className="lobby-section-head">
          <div>
            <h2>01300 工業配線乙級 · 第一站低壓檢定題庫</h2>
            <p>
              選擇題目進入「動作導覽 → 外部接線 →（含 7 吋 HMI 設計）→ 階梯圖 → 機台模擬與自動批改」，每題進度獨立保存於本機瀏覽器。
            </p>
          </div>
        </div>

        <section className="lobby-grid" aria-label="第一站 6 道題目列表">
          {STATION_1_QUESTIONS.map((q) => {
            const isOpen = q.availability === 'OPEN';
            const isEngineReady = q.availability === 'ENGINE_READY';
            const progress = progressByQuestion.get(q.id);

            return (
              <article
                key={q.id}
                className={[
                  'lobby-card',
                  isOpen ? 'is-open' : 'is-locked',
                  isEngineReady ? 'is-engine-ready' : '',
                  progress?.status === 'GRADE_PASSED' ? 'is-grade-passed' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="lobby-card-top">
                  <span className="lobby-station-code">{q.stationLabel}</span>

                  {isOpen && progress !== undefined ? (
                    <span
                      className={`lobby-progress-pill is-${progress.status.toLowerCase()}`}
                    >
                      {progress.status === 'GRADE_PASSED' ? (
                        <IconCheck size={12} />
                      ) : (
                        <IconClock size={12} />
                      )}
                      {progress.label}
                    </span>
                  ) : isEngineReady ? (
                    <span className="lobby-progress-pill is-engine-ready">
                      <IconLock size={12} /> 核心引擎已就緒
                    </span>
                  ) : (
                    <span className="lobby-progress-pill is-planned">
                      <IconLock size={12} /> 規劃中
                    </span>
                  )}
                </div>

                <h3 className="lobby-card-title">{q.title}</h3>
                <p className="lobby-card-desc">{q.summary}</p>

                <div className="lobby-tag-row">
                  {q.tags.map((tag) => (
                    <span key={tag} className="lobby-tag">
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="lobby-card-footer">
                  {isOpen ? (
                    <>
                      <span className="lobby-progress-detail">
                        {progress?.detail ?? '尚未開始'}
                      </span>
                      <button
                        type="button"
                        className="lobby-enter-btn"
                        disabled={loadingQuestionId !== null}
                        onClick={() => onSelectQuestion(q.id)}
                      >
                        {loadingQuestionId === q.id
                          ? '載入題目中…'
                          : progress?.hasSavedData
                            ? '繼續練習'
                            : '進入練習'}
                        <IconArrowRight size={15} />
                      </button>
                    </>
                  ) : (
                    <div className="lobby-locked-note">
                      <IconLock size={14} />
                      <span>{q.statusNote}</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
