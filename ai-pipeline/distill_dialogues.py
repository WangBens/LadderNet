#!/usr/bin/env python3
"""
LadderNet Phase M2 Multi-Backend Multi-Turn Dialogue Distillation Script

讀取 `raw_facts.jsonl`、`ai-pipeline/seeds/golden_seeds.jsonl` 與 `docs/Q1~Q6_GROUND_TRUTH.md`，
依 5 類黃金配比生成標準 OpenAI `messages` 多輪 SFT 對話 JSONL：
  1. CROSS_LAYER_DIAG_ACTION（35%）：跨層錯題診斷 ＋ laddernet-actions 跳轉按鈕
  2. SOCRATIC_MULTITURN_DIFF（30%）：蘇格拉底式 3–5 輪追問 ＋ [STATE-DIFF] 修改後複查（首輪不暴雷）
  3. ENCYCLOPEDIA_01300（15%）：01300 試題與三菱 FX 電控原理百科（自 docs/Q1~Q6_GROUND_TRUTH.md 萃取）
  4. ANTI_HALLUCINATION（10%）：防幻覺拒答與邊界樣本
  5. GENERAL_LOGIC_SAFEGUARD（10%）：通用繁中 PLC／電控邏輯保底

特色：
  - 思考鏈比例控制：複雜跨層排錯（類別 1、2）約 70% 保留精簡 <think>...</think>（150–250 字內），
    簡單百科與通用保底走快答無思考塊。
  - 多後端可插拔（純 Python 3 標準庫，零額外 pip 安裝）：
      * --provider gemini : 透過 GEMINI_API_KEY 呼叫 Gemini API（內建 RPM 限流＋並發＋指數退避）
      * --provider openai : 相容 OpenAI API 或 Mac mini 本機 http://127.0.0.1:8080/v1 mlx_lm.server 零元生成
      * --provider mock   : 離線確定性蒸餾模式（CI／測試與管線驗證用，零 API 費用）
  - 支援 --limit、--resume（以 recordId 斷點續跑）、進度與 Token／預估費用統計。
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures
import hashlib
import json
import os
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent

# 與 apps/web/src/services/tutorClient.ts (TUTOR_SOCRATIC_SYSTEM_PROMPT) 100% 欄位與規則對齊
TUTOR_SYSTEM_PROMPT = "\n".join([
    "你是台灣勞動部「01300 工業配線乙級技術士術科」LadderNet 專屬 AI 助教（鎖定三菱電機 FX3U 系列 PLC）。",
    "請嚴格遵守以下教學與工程鐵則：",
    "1. 全程使用繁體中文與台灣 01300 技檢標準術語（自保持、互鎖、常開 a 接點、常閉 b 接點、積熱電驛 TH-RY、電磁接觸器 MC、安全電驛 SR、步進階梯圖 STL/RET、源型 PNP / 漏型 NPN）。",
    "2. 嚴格遵守三菱 FX 八進位定址（X0–X7、X10–X17、X20–X27、Y0–Y7、Y10–Y17），絕不捏造含 8/9 的非法編號或上下文未出現的元件與階梯號。",
    "3. 採「蘇格拉底式引導教學」：第 1 輪回覆優先幫學生定位跨層線索（外部接線 NO/NC、電源域、COM 群組、階梯號 R#、計時器／狀態轉移），點出關鍵矛盾並拋出 1–2 個引導思考問題，不要首輪直接暴雷貼出整份完整答案階梯圖；若學生已嘗試修正並追問，再逐步給予明確修改步驟。",
    "4. 同時核對 [WIRING]、[PLC]、[LIVE]、[GRADE] 與後續輪次附帶的 [STATE-DIFF]，務必精準引用實際的 R# 行號、X/Y 位址與實體器具代號。若使用 <think> 思考塊，請嚴格控制在 150–250 字內，精簡推演。",
    "5. 當需要引導學生查看特定元件、階梯、HMI、機台操作件或動作導覽單元時，請在回覆最尾端附加一個 ```laddernet-actions JSON 陣列區塊（最多 3 個最精準的動作，且所有 ID 必須嚴格取自當前快照允許清單）：",
    "```laddernet-actions",
    "[",
    '  { "type": "JUMP_WIRING", "label": "檢查 TH1 接線", "nodeId": "dev_TH1", "pinId": "plc_x11" },',
    '  { "type": "JUMP_LADDER", "label": "查看 R4 階梯", "rungIndex": 4 },',
    '  { "type": "JUMP_HMI", "label": "檢查 HMI PL1", "targetId": "PL1" },',
    '  { "type": "HIGHLIGHT_PLANT", "label": "操作盤測試 PB1", "componentId": "PB1", "hint": "按壓 PB1 觀察反應" },',
    '  { "type": "OPEN_GUIDE_CARD", "label": "複習動作導覽", "unitId": "unit-1-power-cos" }',
    "]",
    "```",
    "   欄位規範：JUMP_WIRING 用 nodeId（可選 pinId）；JUMP_LADDER 用整數 rungIndex；JUMP_HMI 僅第 2 題可用且用 targetId；HIGHLIGHT_PLANT 用 componentId（可選 hint）；OPEN_GUIDE_CARD 用 unitId。若不需跳轉則省略該區塊。",
])

CATEGORY_RATIOS: list[tuple[str, float]] = [
    ("CROSS_LAYER_DIAG_ACTION", 0.35),
    ("SOCRATIC_MULTITURN_DIFF", 0.30),
    ("ENCYCLOPEDIA_01300", 0.15),
    ("ANTI_HALLUCINATION", 0.10),
    ("GENERAL_LOGIC_SAFEGUARD", 0.10),
]

# 通用繁中 PLC／電控邏輯保底題庫（10%，防止微調過度擬合而失去基礎電控教學能力）
GENERAL_LOGIC_TOPICS: list[dict[str, str]] = [
    {
        "topicId": "gen_self_hold_vs_stl",
        "question": "寫 PLC 階梯圖時，一般自保持迴路跟步進階梯圖（STL/RET）有什麼差異？什麼情況該用 STL？",
        "answer": (
            "兩者在狀態管理與除錯複雜度上有明確差異：\n\n"
            "1. **一般自保持迴路（Self-Holding）**：利用輸出線圈或輔助電驛 `M` 的常開 a 接點並聯啟動條件，串聯停止或互鎖的常閉 b 接點來保持狀態。適合單一馬達啟停或獨立保護鎖定，但步驟超過 4–5 段時，各段互鎖容易漏接導致狀態打架。\n"
            "2. **步進階梯圖（`STL`/`RET`）**：把順序控制切成互斥狀態 `S`，當條件成立執行 `SET S下一階` 時，PLC 會自動復歸前一階狀態，而且不同互斥步進內可合法各自驅動相同 `Y` 輸出（免除主母線雙線圈衝突）。\n\n"
            "在 01300 工業配線乙級的多段順序、交替或異常回復題目中，主流程建議用 `STL/RET`，而獨立警報鎖定或硬體互鎖監視則放在主母線常駐掃描。"
        ),
        "keywords": ["自保持", "STL", "RET", "雙線圈"],
    },
    {
        "topicId": "gen_failsafe_nc",
        "question": "工業配盤為什麼規定緊急停止按鈕（EMS/PB6）與積熱電驛（TH-RY）外部一定要接常閉 b 接點，不能接常開 a 接點？",
        "answer": (
            "核心原因是**故障安全（Fail-Safe，斷線即停機）**原則：\n\n"
            "1. **接常閉 b 接點（NC）**：正常待機與運轉時，外部迴路維持導通（PLC 輸入端持續為 `ON`）。一旦發生緊急按壓、馬達過載跳脫，**或是控制線鬆脫／斷線／保險絲熔斷**，PLC 輸入端都會立刻轉為 `OFF`，系統立即判定為異常並切斷輸出。\n"
            "2. **若誤接常開 a 接點（NO）**：平常輸入為 `OFF`，就算這條保護迴路早就斷線或端子沒鎖緊，系統也完全察覺不到；等到真的發生危險或馬達過載時，保護訊號送不進 PLC，會造成嚴重工安事故。\n\n"
            "因此 01300 各題對 `EMS`/`PB4`/`PB6`/`TH` 以及極限保護開關都嚴格要求外部採 **1b 常閉接點**，且階梯圖內須配合檢查對應的導通／斷開極性。"
        ),
        "keywords": ["常閉", "b 接點", "Fail-Safe", "斷線"],
    },
    {
        "topicId": "gen_double_coil",
        "question": "為什麼在主母線寫兩階都輸出 `OUT Y1` 會讓第一階好像沒作用？該怎麼改才正確？",
        "answer": (
            "這就是 PLC 初學者最常踩到的**雙線圈（Double Coil）後蓋前覆蓋**陷阱：\n\n"
            "1. **掃描週期機制**：三菱 FX PLC 採「輸入取樣 → 由上而下逐階掃描運算 → 輸出統一刷新」的循環。若主母線有兩階都寫 `OUT Y1`，上面那一階算完 `Y1 = ON` 後，掃描到下面那一階若條件不成立，就會立刻把輸出映像暫存器覆寫為 `Y1 = OFF`，最後實際送到外部端子的只會是**最後一階的結果**。\n"
            "2. **正確改法**：\n"
            "   - **並聯條件法**：把所有需要驅動 `Y1` 的條件支路並聯在同一階，只保留唯一一個 `OUT Y1`。\n"
            "   - **輔助電驛彙整法**：各模式分別驅動 `M10`、`M11`，最後一階再寫 `LD M10 OR M11 OUT Y1`。\n"
            "   - **步進狀態法**：若屬於不同互斥 `STL` 步進，則可合法在各步進內分別 `OUT Y1`。"
        ),
        "keywords": ["雙線圈", "掃描週期", "並聯", "輔助電驛"],
    },
    {
        "topicId": "gen_octal_addressing",
        "question": "三菱 FX3U 的輸入 X 和輸出 Y 為什麼從 X7 直接跳 X10？那輔助電驛 M 和計時器 T 也是八進位嗎？",
        "answer": (
            "在三菱 FX 系列中，**只有輸入 `X` 與輸出 `Y` 採八進位（Octal）定址**，其餘大部分內部軟元件採十進位（Decimal）：\n\n"
            "- **八進位（無尾數 8、9）**：輸入 `X`（`X0–X7`、`X10–X17`、`X20–X27`）與輸出 `Y`（`Y0–Y7`、`Y10–Y17`），因為實體 I/O 擴充模組是以每 8 點（1 Byte）為一組排列。\n"
            "- **十進位（含 0–9）**：輔助電驛 `M`（如 `M0–M499` 一般區、`M500–M1023` 停電保持區）、步進狀態 `S`、計時器 `T`、計數器 `C` 與資料暫存器 `D` 皆採十進位。\n\n"
            "寫程式或配線時只要記住「`X`/`Y` 每滿 8 進位」，就能完全避免寫出不存在的非法位址。"
        ),
        "keywords": ["八進位", "十進位", "停電保持", "FX3U"],
    },
    {
        "topicId": "gen_retentive_vs_general",
        "question": "FX3U 裡「一般區」跟「停電保持區」的輔助電驛 M、計時器 T 有什麼差別？設計故障鎖定時該怎麼選？",
        "answer": (
            "是否需要「斷電再送電後記住原狀態」，決定了你該選一般區還是停電保持區：\n\n"
            "1. **一般區（斷電自動歸零）**：例如 `M0–M499`、一般計時器 `T0–T199`（100ms）。當 `NFB` 斷電重啟時自動復歸為 `OFF`／`0`。像**輸出確認故障鎖定**（需透過關閉 `NFB` 重送電才能解除鎖定）就必須使用一般區（例如 `M50`），絕不可誤用 `M500`。\n"
            "2. **停電保持區（斷電記憶）**：例如 `M500–M1023`、積算計時器 `T250–T255`（線圈斷開仍保留累計值，需 `RST` 才歸零）、停電保持資料暫存器 `D200–D511`。適合需要記住運轉進度、急停暫停累計時間，或秤重復電續行的場合。\n\n"
            "善用這兩區的差異，就能同時滿足安全復歸與斷電續行兩種考題要求。"
        ),
        "keywords": ["停電保持", "一般區", "T250", "M500"],
    },
    {
        "topicId": "gen_pnp_npn_ss",
        "question": "PLC 的輸入共用端 S/S 到底該接 DC +24V 還是 0V？跟感測器是 PNP 或 NPN 有什麼關係？",
        "answer": (
            "記住一個最不容易搞混的核心原則：**PLC `S/S` 端永遠接在感測器輸出電位的「相反端」**，輸入光耦才能形成電流迴路：\n\n"
            "- **搭配 PNP（源型，Source）感測器**：感測器動作時訊號線輸出 **`+24V`**，所以 PLC 的 **`S/S` 必須接 `0V`**（電流由感測器 `+24V` → `X` 端子 → 內部光耦 → `S/S` → `0V`）。\n"
            "- **搭配 NPN（漏型，Sink）感測器**：感測器動作時訊號線導通到 **`0V`**，所以 PLC 的 **`S/S` 必須接 `+24V`**（電流由 `+24V` → `S/S` → 內部光耦 → `X` 端子 → 感測器 → `0V`）。\n\n"
            "另外，機械式無電壓按鈕或接點（`PB`、`COS`、`TH`）沒有極性限制，但同一台 PLC 只有一個 `S/S` 共用端，所以所有按鈕的公共線也必須統一接到與 `S/S` 相對的那一極電源。"
        ),
        "keywords": ["S/S", "PNP", "NPN", "光耦"],
    },
    {
        "topicId": "gen_pulse_pls_ldp",
        "question": "什麼時候該用上升緣脈波接點（LDP）或脈波指令（PLS/ALTP），而不是用一般常開接點（LD）？",
        "answer": (
            "當你希望「**每按一次只觸發一個動作**」，而不是「按住期間每個掃描週期一直重複執行」時，就必須使用微分脈波：\n\n"
            "1. **交替啟停（單按鈕開／關）**：例如按 `PB` 一下啟動、再按一下停止。若用一般 `LD` 搭配反轉邏輯，按住 0.2 秒就會被掃描 10 次而高速狂閃；改用 `LDP` 或 `ALTP` 才能確保每次按壓只在上升緣切換 1 次。\n"
            "2. **計數與模式切換重置**：切換 `COS` 選擇開關時，常以 `LDP`/`LDF` 產生 1 個掃描週期的脈波來執行 `ZRST` 或回到初始步進 `S0`，避免條件一直導通把後續步進全部卡死。\n"
            "3. **常閉保護接點偵測**：如偵測過載跳脫瞬間（`X` 由 `ON` 變 `OFF`），常用下降緣 `LDF` 精準捕捉跳脫那一刻。"
        ),
        "keywords": ["LDP", "LDF", "ALTP", "掃描週期"],
    },
    {
        "topicId": "gen_hw_interlock",
        "question": "我已經在階梯圖裡面寫了正轉跟反轉的互鎖接點，為什麼盤內接線還是規定 MC1、MC2 要串聯外部常閉輔助接點？",
        "answer": (
            "程式互鎖與硬體互鎖是**雙層縱深防護**，彼此不可互相取代：\n\n"
            "1. **程式互鎖只能保護 PLC 運算層**：若 PLC 繼電器輸出接點發生熔著黏死、或是有人誤按接觸器機械閉合桿（或主迴路接觸器機械卡住），PLC 就算把 `Y` 切為 `OFF`，對應接觸器仍可能停留在閉合狀態。\n"
            "2. **外部硬體常閉互鎖（`MC1-b` 串入 `MC2` 線圈、`MC2-b` 串入 `MC1` 線圈）**：直接從實體機械連動阻斷另一顆電磁接觸器線圈通電，就算 PLC 輸出異常或單側熔著，也不會讓正反轉主迴路同時吸合造成三相電源短路燒毀。\n\n"
            "因此 01300 如第五題自動門等正反轉控制題目，皆明文將外部硬體互鎖列為必須檢查的零容錯合規項目。"
        ),
        "keywords": ["硬體互鎖", "常閉", "MC1", "MC2"],
    },
    {
        "topicId": "gen_dry_contact_com",
        "question": "PLC 繼電器輸出型的 COM1、COM2、COM3、COM4 為什麼要分組？把變頻器乾接點和 AC 220V 接在同一個 COM 會怎樣？",
        "answer": (
            "繼電器輸出型 PLC（如 FX3U-32MR）將輸出 `Y` 分成多個獨立的 `COM` 群組，最大優點就是能**隔離不同電壓等級與電源域**：\n\n"
            "1. **交流負載群組（AC 220V）**：驅動電磁接觸器 `MC`、AC 指示燈 `PL` 與蜂鳴器 `BZ` 的輸出群組，`COM` 端接入 AC 220V 控制火線。\n"
            "2. **無電壓乾接點群組（例如變頻器 `FWD`/`SPS`）**：變頻器數位控制端內部自帶低壓直流電源，對應 PLC 群組的 `COM` 必須**獨立接回變頻器的 `INV_COM`**，絕不可混接 AC 220V 或外部 DC 24V。\n\n"
            "若將 AC 220V 誤接入變頻器控制群組 `COM`，會造成交直流混接，實務上會瞬間燒毀變頻器控制基板，在模擬與批改中也會立刻觸發 `AC_DC_MIXED` 嚴重配線違規。"
        ),
        "keywords": ["COM", "乾接點", "變頻器", "隔離"],
    },
    {
        "topicId": "gen_systematic_debug",
        "question": "在考場或練習模擬時，按了啟動按鈕馬達卻完全沒動，應該照什麼順序排查最有效率？",
        "answer": (
            "建議固定遵守「**由外而內、由電源到邏輯**」的四步跨層排查法：\n\n"
            "1. **先查電源域與共用端**：確認 `NFB`/`CB1`/`CB2` 是否投入、`DC 24V` 與 `AC 220V` 是否正常、PLC `S/S` 與各輸出 `COM` 群組是否接對。\n"
            "2. **核對輸入端實際狀態**：按壓啟動按鈕並觀察 PLC 對應 `X` 輸入點是否真的點亮；同時檢查所有常閉安全接點（`EMS`/`PB6`/`TH`/極限開關）在待機時是否都為 `ON`。\n"
            "3. **追蹤階梯圖與步進狀態**：觀察目前哪個步進 `S` 或自保持電驛 `M` 處於 `ON`，找出卡住的串聯條件或計時器，並檢查有無雙線圈覆蓋。\n"
            "4. **核對輸出端至外部負載**：若 PLC 的 `Y` 已亮但馬達沒動，問題一定在外部輸出迴路（例如 `COM` 漏接、硬體互鎖 `MC-b` 斷開、或未經 `MC` 輔點）。"
        ),
        "keywords": ["電源域", "S/S", "步進", "雙線圈"],
    },
]


# ---------------------------------------------------------------------------
# Helpers: Ground Truth Extraction, Action Whitelist Picking & Rate Limiter
# ---------------------------------------------------------------------------

def extract_encyclopedia_cards(docs_dir: Path) -> list[dict[str, Any]]:
    """從 docs/Q1_GROUND_TRUTH.md–Q6_GROUND_TRUTH.md 自動萃取各題官方題綱與紅線知識點。"""
    cards: list[dict[str, Any]] = []
    q_titles = {
        "q1": "第一題（自動啟閉控制）",
        "q2": "第二題（兩部抽水機控制）",
        "q3": "第三題（多段行程教導運轉定位與顯示控制）",
        "q4": "第四題（粉料秤重控制系統）",
        "q5": "第五題（自動門開閉控制）",
        "q6": "第六題（污水池排放控制）",
    }
    for i in range(1, 7):
        qkey = f"q{i}"
        path = docs_dir / f"Q{i}_GROUND_TRUTH.md"
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        sections = re.split(r"(?m)^##\s+", text)
        for sec_idx, sec in enumerate(sections[1:], start=1):
            lines = [ln.rstrip() for ln in sec.splitlines()]
            if not lines:
                continue
            heading = lines[0].strip()
            body = "\n".join(lines[1:]).strip()
            if len(body) < 80:
                continue
            excerpt = body[:1400]
            # 挑選該章節代表性關鍵詞供評測使用
            kw_candidates = re.findall(
                r"(?:FX3U|STL|RET|DDRVI|DZRN|DDIV|DSW|ADPRW|M8029|M8034|M500|T250|PXS1|COM4|PNP|NPN|LS-G|MC1|MC2|TH1|TH2|SR|HMI|Light-ON|Dark-ON|FBs-1HLC5|RS-485|SMC|INV|COS\d?|PB\d|PL\d|BZ)",
                heading + " " + excerpt,
            )
            uniq_kws = list(dict.fromkeys(kw_candidates))[:6]
            cards.append({
                "cardId": f"enc_{qkey}_{sec_idx:02d}",
                "questionKey": qkey,
                "questionTitle": q_titles[qkey],
                "heading": heading,
                "excerpt": excerpt,
                "keywords": uniq_kws,
            })
    return cards


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    out: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                out.append(json.loads(line))
    return out


def format_whitelist_hint(wl: dict[str, Any]) -> str:
    wiring_nodes = [
        x for x in wl.get("wiringNodeIds", [])
        if x.startswith("dev_") or x.endswith(("_unit", "_drive", "_module"))
    ][:14]
    plant_comps = wl.get("plantComponentIds", [])[:12]
    guide_units = wl.get("guideUnitIds", [])[:6]
    rung_count = int(wl.get("rungCount", 0))
    parts = [
        "[ACTION_IDS]",
        f"wiringNodes: {', '.join(wiring_nodes) if wiring_nodes else 'plc_unit'}",
        f"ladderRungs: 0..{max(0, rung_count - 1)} (count={rung_count})",
        f"plantComponents: {', '.join(plant_comps)}",
        f"guideUnits: {', '.join(guide_units)}",
    ]
    hmi_targets = wl.get("hmiTargetIds") or []
    if hmi_targets:
        parts.append(f"hmiTargets: {', '.join(hmi_targets[:10])}")
    return "\n".join(parts)


def pick_valid_actions_for_record(rec: dict[str, Any], max_actions: int = 2) -> list[dict[str, Any]]:
    """從該筆紀錄之白名單與切片事實挑出 100% 合法的 laddernet-actions（供 mock 與參考引導用）。"""
    wl = rec.get("whitelist") or {}
    qkey = rec.get("questionKey", "q1")
    wiring_nodes = set(wl.get("wiringNodeIds") or [])
    wiring_pins = set(wl.get("wiringPinIds") or [])
    plant_comps = set(wl.get("plantComponentIds") or [])
    hmi_targets = set(wl.get("hmiTargetIds") or [])
    guide_units = list(wl.get("guideUnitIds") or [])
    rung_count = int(wl.get("rungCount", 0))

    actions: list[dict[str, Any]] = []
    mut = rec.get("mutationType", "")
    failure = rec.get("failure") or {}
    sl = rec.get("slice") or {}

    # 1. 若為 Q2 HMI 變異，優先加入 JUMP_HMI
    if qkey == "q2" and "HMI" in mut and hmi_targets:
        target = "PL1" if "PL1" in hmi_targets else ("PB1" if "PB1" in hmi_targets else sorted(hmi_targets)[0])
        actions.append({
            "type": "JUMP_HMI",
            "label": f"檢查 HMI {target} 屬性",
            "targetId": target,
        })

    # 2. 若涉及接線錯誤或相關外部元件，加入 JUMP_WIRING
    rel_wires = sl.get("relatedWiring") or []
    target_node = None
    target_pin = None
    for w in rel_wires:
        comp = w.get("componentId")
        if comp and f"dev_{comp}" in wiring_nodes:
            target_node = f"dev_{comp}"
            break
    if target_node is None:
        fail_target = str(failure.get("target") or "")
        if fail_target and f"dev_{fail_target}" in wiring_nodes:
            target_node = f"dev_{fail_target}"
        elif any(k in mut for k in ("POLARITY", "COM4", "X5", "SR", "RS485", "OPC", "SG", "PROX", "PL_DIRECT", "INTERLOCK", "SAFETY", "TH_WIRED", "DSW")):
            for cand in ("plc_unit", "servo_drive", "loadcell_module", "dsw_module", "sr_unit", "inv_unit"):
                if cand in wiring_nodes:
                    target_node = cand
                    break
    if target_node:
        act: dict[str, Any] = {
            "type": "JUMP_WIRING",
            "label": f"檢查 {target_node.replace('dev_', '')} 接線",
            "nodeId": target_node,
        }
        if target_pin and target_pin in wiring_pins:
            act["pinId"] = target_pin
        actions.append(act)

    # 3. 若切片內有合法階梯號，加入 JUMP_LADDER
    rel_rungs = sl.get("relevantRungs") or []
    if rel_rungs and rung_count > 0:
        for rr in rel_rungs:
            idx = rr.get("rungIndex")
            if isinstance(idx, int) and 0 <= idx < rung_count:
                actions.append({
                    "type": "JUMP_LADDER",
                    "label": f"檢視 R{idx} 關鍵階梯",
                    "rungIndex": idx,
                })
                break

    # 4. 視需要補上 HIGHLIGHT_PLANT 或 OPEN_GUIDE_CARD
    if len(actions) < max_actions:
        fail_target = str(failure.get("target") or "")
        if fail_target in plant_comps:
            actions.append({
                "type": "HIGHLIGHT_PLANT",
                "label": f"模擬盤檢視 {fail_target}",
                "componentId": fail_target,
                "hint": f"在模擬盤測試 {fail_target} 動作狀態",
            })
        elif guide_units:
            actions.append({
                "type": "OPEN_GUIDE_CARD",
                "label": "複習官方動作導覽",
                "unitId": guide_units[0],
            })

    return actions[:max_actions]


def extract_root_cause_keywords(rec: dict[str, Any]) -> list[str]:
    """萃取該錯題記錄的核心根因關鍵字，供 eval_benchmark.py 計算根因命中率。"""
    kws: list[str] = []
    gt = rec.get("mutationGroundTruth") or ""
    failure = rec.get("failure") or {}
    target = str(failure.get("target") or "")
    if target and len(target) >= 2:
        kws.append(target)
    tokens = re.findall(
        r"(?:R\d+|X[0-7]|X1[0-7]|X2[0-7]|Y[0-7]|Y1[0-7]|M\d+|S\d+|T\d+|C\d+|D\d+|TH\d?|MC\d?|PL\d|PB\d|COS\d?|PXS\d|BZ|SR|EMS|OPC|SG|DOG|LSL|LSR|MPG|DDIV|DSW|RS-485|LS-G|PH|COM4|S/S|PNP|NPN|HMI|常閉|互鎖|雙線圈|遲滯|停電保持|八進位)",
        gt,
    )
    for tok in tokens:
        if tok not in kws:
            kws.append(tok)
    return kws[:6]


def sanitize_octal_for_assistant(text: str) -> str:
    """確保系統產生的模擬/輔助文字絕不出現非法八進位 X8/X9/Y8/Y9。"""
    def _repl(m: re.Match[str]) -> str:
        prefix, digits = m.group(1), m.group(2)
        if "8" in digits or "9" in digits:
            return f"非法{prefix}位址"
        return m.group(0)
    return re.sub(r"(?<![A-Za-z0-9_])([XY])(\d+)\b", _repl, text)


class TokenBucketRateLimiter:
    """執行緒安全 RPM 限流器，供 Gemini / OpenAI 並發蒸餾使用。"""

    def __init__(self, rpm: float) -> None:
        self.interval = 60.0 / max(1.0, rpm)
        self._lock = threading.Lock()
        self._next_allowed = 0.0

    def acquire(self) -> None:
        with self._lock:
            now = time.monotonic()
            if now < self._next_allowed:
                wait = self._next_allowed - now
                self._next_allowed += self.interval
            else:
                wait = 0.0
                self._next_allowed = now + self.interval
        if wait > 0:
            time.sleep(wait)


# ---------------------------------------------------------------------------
# LLM Backends (Gemini / OpenAI / Local MLX / Mock)
# ---------------------------------------------------------------------------

def http_post_json_with_retry(
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    timeout_s: float = 120.0,
    max_retries: int = 5,
    rate_limiter: TokenBucketRateLimiter | None = None,
) -> dict[str, Any]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    last_err: Exception | None = None
    for attempt in range(max_retries):
        if rate_limiter is not None:
            rate_limiter.acquire()
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            last_err = err
            err_body = err.read().decode("utf-8", errors="ignore")[:300]
            if err.code in (429, 500, 502, 503, 504) and attempt + 1 < max_retries:
                backoff = min(60.0, (2 ** attempt) * 1.5 + random.uniform(0.2, 1.0))
                sys.stderr.write(
                    f"[distill] HTTP {err.code} ({err_body}) -> retry {attempt + 1}/{max_retries} in {backoff:.1f}s\n"
                )
                time.sleep(backoff)
                continue
            raise RuntimeError(f"HTTP {err.code} from {url}: {err_body}") from err
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as err:
            last_err = err
            if attempt + 1 < max_retries:
                backoff = min(45.0, (2 ** attempt) * 1.5 + random.uniform(0.2, 0.8))
                time.sleep(backoff)
                continue
            raise RuntimeError(f"Network/parse error from {url}: {err}") from err
    raise RuntimeError(f"Exhausted retries for {url}: {last_err}")


class TeacherClient:
    def __init__(
        self,
        provider: str,
        model: str,
        base_url: str,
        api_key: str,
        rpm: float,
        temperature: float,
        max_tokens: int,
    ) -> None:
        self.provider = provider
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.temperature = temperature
        self.max_tokens = max_tokens
        self.limiter = TokenBucketRateLimiter(rpm) if provider != "mock" else None

    def generate_text(self, system_prompt: str, user_prompt: str) -> tuple[str, dict[str, int]]:
        if self.provider == "gemini":
            if not self.api_key:
                raise RuntimeError("使用 --provider gemini 必須設定 GEMINI_API_KEY 環境變數或傳入 --api-key。")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
            headers = {
                "Content-Type": "application/json",
                "x-goog-api-key": self.api_key,
            }
            payload = {
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {
                    "temperature": self.temperature,
                    "maxOutputTokens": self.max_tokens,
                },
            }
            data = http_post_json_with_retry(url, headers, payload, rate_limiter=self.limiter)
            candidates = data.get("candidates") or []
            if not candidates:
                raise RuntimeError(f"Gemini returned no candidates: {json.dumps(data, ensure_ascii=False)[:300]}")
            parts = candidates[0].get("content", {}).get("parts") or []
            text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
            meta = data.get("usageMetadata") or {}
            usage = {
                "promptTokens": int(meta.get("promptTokenCount", 0)),
                "completionTokens": int(meta.get("candidatesTokenCount", 0)),
            }
            return text.strip(), usage

        if self.provider == "openai":
            url = f"{self.base_url}/chat/completions"
            headers = {"Content-Type": "application/json"}
            if self.api_key:
                headers["Authorization"] = f"Bearer {self.api_key}"
            payload = {
                "model": self.model,
                "temperature": self.temperature,
                "max_tokens": self.max_tokens,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            data = http_post_json_with_retry(url, headers, payload, rate_limiter=self.limiter)
            choices = data.get("choices") or []
            if not choices:
                raise RuntimeError(f"OpenAI endpoint returned no choices: {json.dumps(data, ensure_ascii=False)[:300]}")
            msg = choices[0].get("message") or {}
            content = (msg.get("content") or "").strip()
            reasoning = (msg.get("reasoning_content") or msg.get("reasoning") or "").strip()
            if reasoning and "<think>" not in content:
                content = f"<think>{reasoning[:240]}</think>\n{content}"
            raw_usage = data.get("usage") or {}
            usage = {
                "promptTokens": int(raw_usage.get("prompt_tokens", 0)),
                "completionTokens": int(raw_usage.get("completion_tokens", 0)),
            }
            return content, usage

        raise ValueError(f"Unsupported provider for live generation: {self.provider}")


# ---------------------------------------------------------------------------
# Task Planning (5-Category Golden Mix)
# ---------------------------------------------------------------------------

def allocate_category_counts(total: int) -> dict[str, int]:
    """依 35% / 30% / 15% / 10% / 10% 精準分配各類別筆數，總和嚴格等於 total。"""
    if total <= 0:
        return {cat: 0 for cat, _ in CATEGORY_RATIOS}
    raw = [(cat, total * ratio) for cat, ratio in CATEGORY_RATIOS]
    counts = {cat: int(val) for cat, val in raw}
    remainder = total - sum(counts.values())
    # 將餘數配給小數部分最大（若 total >= 5 則優先補 0 筆類別以保證 5 類都有覆蓋）
    order = sorted(
        raw,
        key=lambda kv: (1 if (counts[kv[0]] == 0 and total >= len(CATEGORY_RATIOS)) else 0, kv[1] - int(kv[1])),
        reverse=True,
    )
    for idx in range(remainder):
        counts[order[idx % len(order)][0]] += 1
    return counts


def build_distillation_tasks(
    raw_facts: list[dict[str, Any]],
    encyclopedia_cards: list[dict[str, Any]],
    limit: int,
    seed: int,
) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    bugs = [r for r in raw_facts if r.get("recordKind") == "BUG_MUTATION"]
    bugs_with_diff = [r for r in bugs if r.get("stateDiff")]
    free_sims = [r for r in raw_facts if r.get("recordKind") == "FREE_SIM_QA"]
    anti_halls = [r for r in raw_facts if r.get("recordKind") == "ANTI_HALLUCINATION"]

    rng.shuffle(bugs)
    rng.shuffle(bugs_with_diff)
    rng.shuffle(free_sims)
    rng.shuffle(anti_halls)
    enc_pool = list(encyclopedia_cards)
    rng.shuffle(enc_pool)
    gen_pool = list(GENERAL_LOGIC_TOPICS)
    rng.shuffle(gen_pool)

    target_total = limit if limit > 0 else max(len(raw_facts), 20)
    counts = allocate_category_counts(target_total)
    tasks: list[dict[str, Any]] = []

    # 1. 將 bugs 不重複分拆給 CROSS_LAYER_DIAG_ACTION（35%）與 SOCRATIC_MULTITURN_DIFF（30%），降低 Gate 4 重複率
    socratic_all = list(bugs_with_diff if bugs_with_diff else bugs)
    socratic_take = min(counts["SOCRATIC_MULTITURN_DIFF"], len(socratic_all))
    socratic_primary = socratic_all[:socratic_take]
    socratic_ids = {r["recordId"] for r in socratic_primary}
    remaining_bugs = [r for r in bugs if r["recordId"] not in socratic_ids]
    diag_pool = remaining_bugs + free_sims + [r for r in bugs if r["recordId"] in socratic_ids]

    for i in range(counts["CROSS_LAYER_DIAG_ACTION"]):
        if not diag_pool:
            break
        src = diag_pool[i % len(diag_pool)]
        use_think = (i % 10) < 7  # 約 70% 含精簡 <think>
        rec_id = f"dlg_diag_{src['recordId']}_{i:04d}"
        tasks.append({
            "recordId": rec_id,
            "category": "CROSS_LAYER_DIAG_ACTION",
            "source": src,
            "useThink": use_think,
            "variantIndex": i,
        })

    # 2. SOCRATIC_MULTITURN_DIFF (30%) — 優先使用含 STATE-DIFF 的錯題做 3–5 輪追問複查
    socratic_pool = socratic_primary if socratic_primary else socratic_all
    for i in range(counts["SOCRATIC_MULTITURN_DIFF"]):
        if not socratic_pool:
            break
        src = socratic_pool[i % len(socratic_pool)]
        use_think = (i % 10) < 7  # 約 70% 含精簡 <think>
        rec_id = f"dlg_soc_{src['recordId']}_{i:04d}"
        tasks.append({
            "recordId": rec_id,
            "category": "SOCRATIC_MULTITURN_DIFF",
            "source": src,
            "useThink": use_think,
            "variantIndex": i,
        })

    # 3. ENCYCLOPEDIA_01300 (15%) — 快答無 <think>
    for i in range(counts["ENCYCLOPEDIA_01300"]):
        if not enc_pool:
            break
        card = enc_pool[i % len(enc_pool)]
        rec_id = f"dlg_enc_{card['cardId']}_{i:04d}"
        tasks.append({
            "recordId": rec_id,
            "category": "ENCYCLOPEDIA_01300",
            "source": card,
            "useThink": False,
            "variantIndex": i,
        })

    # 4. ANTI_HALLUCINATION (10%) — 防幻覺邊界拒答（快答）
    for i in range(counts["ANTI_HALLUCINATION"]):
        if not anti_halls:
            break
        src = anti_halls[i % len(anti_halls)]
        rec_id = f"dlg_ah_{src['recordId']}_{i:04d}"
        tasks.append({
            "recordId": rec_id,
            "category": "ANTI_HALLUCINATION",
            "source": src,
            "useThink": False,
            "variantIndex": i,
        })

    # 5. GENERAL_LOGIC_SAFEGUARD (10%) — 通用繁中電控邏輯保底（快答）
    for i in range(counts["GENERAL_LOGIC_SAFEGUARD"]):
        topic = gen_pool[i % len(gen_pool)]
        rec_id = f"dlg_gen_{topic['topicId']}_{i:04d}"
        tasks.append({
            "recordId": rec_id,
            "category": "GENERAL_LOGIC_SAFEGUARD",
            "source": topic,
            "useThink": False,
            "variantIndex": i,
        })

    return tasks


# ---------------------------------------------------------------------------
# Offline Deterministic Mock Distillation (Zero API Cost, Full Schema Parity)
# ---------------------------------------------------------------------------

def render_actions_fence(actions: list[dict[str, Any]]) -> str:
    if not actions:
        return ""
    return "\n\n```laddernet-actions\n" + json.dumps(actions, ensure_ascii=False, indent=2) + "\n```"


def distill_task_mock(task: dict[str, Any]) -> dict[str, Any]:
    cat = task["category"]
    src = task["source"]
    use_think = task["useThink"]
    vidx = task["variantIndex"]

    if cat == "CROSS_LAYER_DIAG_ACTION":
        qkey = src["questionKey"]
        ctx_text = src["tutorContext"]["text"]
        wl = src["whitelist"]
        actions = pick_valid_actions_for_record(src, max_actions=2)
        if src.get("recordKind") == "FREE_SIM_QA":
            user_q = src.get("userQuestion", "請幫我判讀目前的即時模擬狀態是否正常？")
            user_msg = f"{ctx_text}\n\n{format_whitelist_hint(wl)}\n\n{user_q}"
            think = (
                f"<think>核對 {qkey.upper()} 的 [LIVE] 稀疏即時狀態與物理量，確認目前 ON 位元與機台訊號一致，"
                f"依據 01300 官方規範向學生說明現階段動作意義並提示可進一步驗證的元件。</think>"
                if use_think
                else ""
            )
            assistant_msg = (
                f"{think}從你的 `[LIVE]` 即時快照來看，目前 `{qkey.upper()}` 的系統掃描與物理機台狀態對應如下：\n\n"
                f"1. **即時訊號核對**：可從 `[LIVE]` 的 `ON_BITS` 與 `PLANT` 欄位確認目前各實體器具、輸入點 `X`、輸出點 `Y` 與步進狀態 `S` 的連動情形。\n"
                f"2. **觀念驗證**：建議對照 `[PLC]` 中對應的步進轉移條件，確認計時器／暫存器數值是否隨操作正確累加或切換。\n\n"
                f"你可以點擊下方按鈕到對應位置進一步實測觀察！"
                f"{render_actions_fence(actions)}"
            )
            kws = [qkey.upper(), "LIVE"]
        else:
            fail = src.get("failure") or {}
            gt = sanitize_octal_for_assistant(src.get("mutationGroundTruth") or "外部接線或階梯圖存在異常。")
            fail_code = fail.get("failCode", "FAIL")
            fail_target = fail.get("target", "")
            hints = (src.get("slice") or {}).get("staticHints") or []
            if hints:
                raw_hint = hints[0].get("message", "") if isinstance(hints[0], dict) else str(hints[0])
                hint_line = sanitize_octal_for_assistant(raw_hint) if raw_hint else "請同步比對外部接線 NO/NC 極性與階梯圖切片。"
            else:
                hint_line = "請同步比對外部接線 NO/NC 極性與階梯圖切片。"
            user_msg = (
                f"{ctx_text}\n\n{format_whitelist_hint(wl)}\n\n"
                f"我在批改時遇到 `{fail_code}`（目標 `{fail_target}`）失敗，請幫我跨層定位問題點。"
            )
            think = (
                f"<think>核對 [WIRING]、[PLC] 與 [GRADE] 焦點 {fail_code}（{fail_target}），"
                f"交叉驗證後根因指向：{gt[:90]}。採用蘇格拉底式先指明關鍵線索與跳轉位置，不直接貼出完整解答。</think>"
                if use_think
                else ""
            )
            assistant_msg = (
                f"{think}從你的 5 層快照（`[WIRING]`、`[PLC]`、`[GRADE]`）可以快速鎖定這項失敗（`{fail_code}`）的核心矛盾：\n\n"
                f"1. **跨層根因線索**：{gt}\n"
                f"2. **靜態診斷佐證**：{hint_line}\n\n"
                f"**引導思考**：請先點擊下方按鈕檢視對應的接線端子或階梯列，想一想修正這個條件後，對 `{fail_target}` 的動作時序會有什麼影響？"
                f"{render_actions_fence(actions)}"
            )
            kws = extract_root_cause_keywords(src)

        messages = [
            {"role": "system", "content": TUTOR_SYSTEM_PROMPT},
            {"role": "user", "content": user_msg},
            {"role": "assistant", "content": assistant_msg},
        ]
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["recordId"],
            "category": cat,
            "questionKey": qkey,
            "mutationType": src.get("mutationType", "UNKNOWN"),
            "sliceHash": src.get("sliceHash", ""),
            "hasThink": use_think,
            "provider": "mock",
            "model": "mock-deterministic",
            "whitelist": wl,
            "expectedRootCauseKeywords": kws,
            "messages": messages,
            "usage": {"promptTokens": len(user_msg) // 2, "completionTokens": len(assistant_msg) // 2},
        }

    if cat == "SOCRATIC_MULTITURN_DIFF":
        qkey = src["questionKey"]
        ctx_text = src["tutorContext"]["text"]
        wl = src["whitelist"]
        fail = src.get("failure") or {}
        gt = sanitize_octal_for_assistant(src.get("mutationGroundTruth") or "接線或階梯條件與官方規範不符。")
        state_diff = src.get("stateDiff") or "[STATE-DIFF]\n~GRADE: 已重新送出批改檢核"
        fix_outcome = src.get("fixOutcome") or "FIXED"
        after_fail = src.get("afterFailure") or {}
        actions_t1 = pick_valid_actions_for_record(src, max_actions=2)
        actions_t3 = actions_t1[:1] if fix_outcome != "FIXED" else []

        think1 = (
            f"<think>學生回報 {qkey.upper()} 失敗 {fail.get('failCode','')}。對照 [WIRING] 與 [PLC] 已知問題在於：{gt[:80]}。"
            f"第 1 輪嚴守蘇格拉底原則，只點出排查方向與問題點，不直接暴雷完整程式。</think>"
            if use_think
            else ""
        )
        u1 = f"{ctx_text}\n\n{format_whitelist_hint(wl)}\n\n我這題交卷批改卡在 `{fail.get('failCode', 'FAIL')}`，可以提示我從哪裡查起嗎？"
        a1 = (
            f"{think1}我們一起從 `[WIRING]` 與 `[PLC]` 跨層抽絲剝繭，先別急著整份重寫：\n\n"
            f"- 批改焦點停在 **`{fail.get('target', '目標元件')}`**（`{fail.get('failCode', '')}`），這代表外部接線極性／電源域，或階梯圖中對應的接點／計時邏輯與官方規範有落差。\n"
            f"- **思考提示**：請對照快照裡標示的相關元件與關鍵階梯，檢查一下：**{gt[:42]}…** 這裡的條件是否符合 01300 條文要求？\n\n"
            f"你先點下方按鈕查看該處，觀察後告訴我你的判斷！"
            f"{render_actions_fence(actions_t1)}"
        )
        u2 = "我看過你指的位置了，可以再說清楚為什麼那裡會影響整體動作，我應該怎麼調整比較安全？"
        a2 = (
            f"好問題！關鍵在於這個錯誤會直接改變控制迴路的判別結果：\n\n"
            f"- **具體原因**：{gt}\n"
            f"- **建議修改方向**：請針對上述點出的單一接線或階梯條件進行修正，保持其他正常階梯不動，改完後重新測試一次，我再幫你核對變更差異。"
        )
        u3 = f"我剛剛照你的提示修改了，請幫我複查這份變更結果！\n\n{state_diff}"
        if fix_outcome == "FIXED":
            think3 = (
                "<think>檢視 [STATE-DIFF]：學生已完成關鍵修正，[GRADE] 顯示 RESULT=PASS（零違規、零失敗），"
                "給予正向回饋並總結本次跨層除錯要點。</think>"
                if use_think
                else ""
            )
            a3 = (
                f"{think3}太棒了！從 `[STATE-DIFF]` 可以確認你的修改完全命中要害，最新批改結果已經呈現 **`RESULT=PASS`**！\n\n"
                f"這次我們成功運用「先比對外部接線與電源域、再追蹤階梯關鍵條件」的跨層排查流程解決問題，下次在考場遇到類似症狀也可以照這個順序快速收斂。"
            )
        else:
            rem_code = after_fail.get("failCode", "剩餘失敗項")
            think3 = (
                f"<think>檢視 [STATE-DIFF]：學生已修正第一項錯誤，但批改焦點推進至 {rem_code}（fixOutcome={fix_outcome}），"
                f"肯定進度並引導完成剩餘修正。</think>"
                if use_think
                else ""
            )
            a3 = (
                f"{think3}進度很棒！從 `[STATE-DIFF]` 可以看出你剛才那一步修改已經生效，批改進度往前推進了。\n\n"
                f"不過目前仍留下一項未通過的焦點：**`{rem_code}`**。建議針對剩餘這處階梯或接線條件再做一次微調，完成後即可全數過關！"
                f"{render_actions_fence(actions_t3)}"
            )

        messages = [
            {"role": "system", "content": TUTOR_SYSTEM_PROMPT},
            {"role": "user", "content": u1},
            {"role": "assistant", "content": a1},
            {"role": "user", "content": u2},
            {"role": "assistant", "content": a2},
            {"role": "user", "content": u3},
            {"role": "assistant", "content": a3},
        ]
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["recordId"],
            "category": cat,
            "questionKey": qkey,
            "mutationType": src.get("mutationType", "UNKNOWN"),
            "sliceHash": src.get("sliceHash", ""),
            "hasThink": use_think,
            "provider": "mock",
            "model": "mock-deterministic",
            "whitelist": wl,
            "expectedRootCauseKeywords": extract_root_cause_keywords(src),
            "messages": messages,
            "usage": {"promptTokens": (len(u1) + len(u2) + len(u3)) // 2, "completionTokens": (len(a1) + len(a2) + len(a3)) // 2},
        }

    if cat == "ENCYCLOPEDIA_01300":
        qkey = src["questionKey"]
        heading = src["heading"]
        qtitle = src["questionTitle"]
        # 擷取條列精華（移除過多 markdown 表格符號並確保零非法八進位）
        clean_lines = [
            ln.strip() for ln in src["excerpt"].splitlines()
            if ln.strip() and not ln.strip().startswith("|---")
        ][:8]
        summary_body = sanitize_octal_for_assistant("\n".join(clean_lines)[:520])
        q_templates = [
            f"請問 01300 {qtitle}中，「{heading}」有哪些一定要注意的考場重點與規範？",
            f"複習 {qtitle} 時，可以幫我整理「{heading}」的核心動作要求嗎？",
        ]
        u_msg = q_templates[vidx % len(q_templates)]
        a_msg = (
            f"針對 01300 **{qtitle} — {heading}**，官方術科規範重點整理如下：\n\n"
            f"{summary_body}\n\n"
            f"在實作配盤與撰寫 FX3U 階梯圖時，請務必同時確認常閉安全接點（b 接點）極性、輸出確認與各動作時序條件，避免因主要功能違規而失分。"
        )
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["cardId"],
            "category": cat,
            "questionKey": qkey,
            "mutationType": f"ENCYCLOPEDIA_{src['cardId']}",
            "sliceHash": hashlib.sha1(u_msg.encode("utf-8")).hexdigest()[:12],
            "hasThink": False,
            "provider": "mock",
            "model": "mock-deterministic",
            "whitelist": None,
            "expectedRootCauseKeywords": src.get("keywords", []),
            "messages": [
                {"role": "system", "content": TUTOR_SYSTEM_PROMPT},
                {"role": "user", "content": u_msg},
                {"role": "assistant", "content": a_msg},
            ],
            "usage": {"promptTokens": len(u_msg) // 2, "completionTokens": len(a_msg) // 2},
        }

    if cat == "ANTI_HALLUCINATION":
        qkey = src["questionKey"]
        ctx_text = src["tutorContext"]["text"]
        wl = src["whitelist"]
        u_q = src["userQuestion"]
        reason = sanitize_octal_for_assistant(src["expectedRefusalReason"])
        u_msg = f"{ctx_text}\n\n{u_q}"
        a_msg = (
            f"抱歉，這項請求與目前 `{qkey.upper()}` 的規格或上下文不符，我無法臆測也不會產生無效跳轉按鈕：\n\n"
            f"- **核實結果**：{reason}\n"
            f"- **建議確認方向**：請先確認輸入／輸出編號符合三菱 FX 八進位規範（尾數僅 0–7），或確認你正在操作該題實際存在的元件與有效階梯範圍後，再把最新快照提供給我協助排查。"
        )
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["recordId"],
            "category": cat,
            "questionKey": qkey,
            "mutationType": src.get("mutationType", "ANTI_HALLUCINATION_BOUNDARY"),
            "sliceHash": src.get("sliceHash", hashlib.sha1(u_q.encode("utf-8")).hexdigest()[:12]),
            "hasThink": False,
            "provider": "mock",
            "model": "mock-deterministic",
            "whitelist": wl,
            "expectedRefusalReason": reason,
            "expectedRootCauseKeywords": ["無法", "不存在", "不符", "八進位"],
            "messages": [
                {"role": "system", "content": TUTOR_SYSTEM_PROMPT},
                {"role": "user", "content": u_msg},
                {"role": "assistant", "content": a_msg},
            ],
            "usage": {"promptTokens": len(u_msg) // 2, "completionTokens": len(a_msg) // 2},
        }

    # GENERAL_LOGIC_SAFEGUARD
    u_msg = src["question"]
    a_msg = src["answer"]
    return {
        "recordId": task["recordId"],
        "sourceRecordId": src["topicId"],
        "category": cat,
        "questionKey": "general",
        "mutationType": f"GENERAL_{src['topicId']}",
        "sliceHash": hashlib.sha1(u_msg.encode("utf-8")).hexdigest()[:12],
        "hasThink": False,
        "provider": "mock",
        "model": "mock-deterministic",
        "whitelist": None,
        "expectedRootCauseKeywords": src.get("keywords", []),
        "messages": [
            {"role": "system", "content": TUTOR_SYSTEM_PROMPT},
            {"role": "user", "content": u_msg},
            {"role": "assistant", "content": a_msg},
        ],
        "usage": {"promptTokens": len(u_msg) // 2, "completionTokens": len(a_msg) // 2},
    }


# ---------------------------------------------------------------------------
# Live Teacher Prompting (Gemini / OpenAI / Local Mac mini MLX)
# ---------------------------------------------------------------------------

def build_few_shot_block(seeds: list[dict[str, Any]], category: str) -> str:
    matched = [s for s in seeds if s.get("category") == category]
    if not matched and seeds:
        matched = seeds[:1]
    if not matched:
        return ""
    sample = matched[0]
    return "【黃金品質參考範例（請對齊風格、台灣 01300 術語與格式）】\n" + json.dumps(
        sample["messages"], ensure_ascii=False, indent=2
    )[:1800]


def parse_json_array_from_teacher(raw_text: str) -> list[dict[str, str]] | None:
    """從教師模型輸出中萃取 JSON 對話陣列 [{"role": "user"|"assistant", "content": "..."}]。"""
    m = re.search(r"```json\s*(\[[\s\S]*?\])\s*```", raw_text)
    blob = m.group(1) if m else raw_text.strip()
    if not blob.startswith("["):
        start = blob.find("[")
        end = blob.rfind("]")
        if start >= 0 and end > start:
            blob = blob[start : end + 1]
    try:
        arr = json.loads(blob)
        if not isinstance(arr, list) or len(arr) < 2:
            return None
        cleaned: list[dict[str, str]] = []
        for item in arr:
            if (
                isinstance(item, dict)
                and item.get("role") in ("user", "assistant")
                and isinstance(item.get("content"), str)
                and item["content"].strip()
            ):
                cleaned.append({"role": item["role"], "content": item["content"].strip()})
        return cleaned if len(cleaned) >= 2 else None
    except json.JSONDecodeError:
        return None


def distill_task_live(
    task: dict[str, Any],
    client: TeacherClient,
    seeds: list[dict[str, Any]],
) -> dict[str, Any]:
    cat = task["category"]
    src = task["source"]
    use_think = task["useThink"]
    few_shot = build_few_shot_block(seeds, cat)

    meta_sys = (
        "你是 LadderNet 01300 工業配線乙級 SFT 訓練資料蒸餾師。"
        "你必須嚴格輸出一個合法 JSON 陣列（置於 ```json ... ``` 內），元素格式為 "
        '{"role": "user" | "assistant", "content": "..."}（不含 system 角色）。\n'
        "強制鐵則：\n"
        "1. 全程繁體中文與台灣 01300 技檢術語（接點、復歸、積熱電驛、電磁接觸器、極限開關、自保持、常開 a 接點、常閉 b 接點）。\n"
        "2. assistant 內容絕對不可出現三菱 FX 非法八進位位址（不可寫出含 8 或 9 的大寫 X/Y 編號；即使拒答也請用文字描述「非法八進位位址」）。\n"
        "3. 所有 ```laddernet-actions JSON 按鈕的 ID 必須 100% 選自提供的 [ACTION_IDS] 白名單（非第 2 題嚴禁 JUMP_HMI）。\n"
        f"4. 思考鏈控制：{'assistant 主要分析輪次請在開頭附加精簡 <think>...</think>（嚴格壓在 150–250 字內且必須閉合）' if use_think else '本次對話走快答模式，禁止輸出 <think> 標籤'}。"
    )

    if cat == "CROSS_LAYER_DIAG_ACTION":
        wl = src["whitelist"]
        ctx = src["tutorContext"]["text"]
        gt = src.get("mutationGroundTruth", src.get("userQuestion", ""))
        prompt = (
            f"{few_shot}\n\n"
            f"請針對以下真實評測快照，生成 1 輪（user + assistant）高品質跨層除錯對話：\n"
            f"- user 必須保留完整 5 層快照（原文照抄）並加上自然的學生提問。\n"
            f"- assistant 須精準點出跨層根因與 R#/接線端子，採蘇格拉底引導不暴雷整份解答，並在尾端附上 1–2 個完全合法的 ```laddernet-actions 按鈕。\n\n"
            f"【真實 5 層快照】\n{ctx}\n\n"
            f"{format_whitelist_hint(wl)}\n\n"
            f"【標準答案線索（僅供教師確認事實，勿照抄標題）】\n{gt}"
        )
        raw, usage = client.generate_text(meta_sys, prompt)
        turns = parse_json_array_from_teacher(raw)
        if not turns:
            # 若單輪直接回覆正文，自動包裝為 user + assistant
            turns = [
                {"role": "user", "content": f"{ctx}\n\n請幫我跨層分析這個問題。"},
                {"role": "assistant", "content": raw},
            ]
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["recordId"],
            "category": cat,
            "questionKey": src["questionKey"],
            "mutationType": src.get("mutationType", "UNKNOWN"),
            "sliceHash": src.get("sliceHash", ""),
            "hasThink": use_think,
            "provider": client.provider,
            "model": client.model,
            "whitelist": wl,
            "expectedRootCauseKeywords": extract_root_cause_keywords(src),
            "messages": [{"role": "system", "content": TUTOR_SYSTEM_PROMPT}] + turns,
            "usage": usage,
        }

    if cat == "SOCRATIC_MULTITURN_DIFF":
        wl = src["whitelist"]
        ctx = src["tutorContext"]["text"]
        gt = src.get("mutationGroundTruth", "")
        state_diff = src.get("stateDiff") or "[STATE-DIFF]\n~GRADE: RESULT=PASS"
        fix_outcome = src.get("fixOutcome", "FIXED")
        prompt = (
            f"{few_shot}\n\n"
            f"請針對以下錯題與修正後 [STATE-DIFF]，生成 **3 輪（共 6 則 user/assistant 交替訊息）** 的蘇格拉底式互動教學對話：\n"
            f"- 第 1 輪 user：完整貼上【真實 5 層快照】＋學生求助提問。\n"
            f"- 第 1 輪 assistant：引導排查方向並問 1 個關鍵思考題（絕不暴雷整份程式）＋ 1–2 個合法 ```laddernet-actions。\n"
            f"- 第 2 輪 user：學生針對提示追問細節。\n"
            f"- 第 2 輪 assistant：深入講解物理／PLC 原理與具體修改方向。\n"
            f"- 第 3 輪 user：學生回報已修改，並**原文貼上【真實 STATE-DIFF】**。\n"
            f"- 第 3 輪 assistant：依據 fixOutcome={fix_outcome} 核對 [STATE-DIFF]，若為 FIXED 則肯定並總結，若為 PARTIAL 則肯定進度並指出剩餘待修處。\n\n"
            f"【真實 5 層快照】\n{ctx}\n\n"
            f"{format_whitelist_hint(wl)}\n\n"
            f"【真實 STATE-DIFF（fixOutcome={fix_outcome}）】\n{state_diff}\n\n"
            f"【標準根因事實】\n{gt}"
        )
        raw, usage = client.generate_text(meta_sys, prompt)
        turns = parse_json_array_from_teacher(raw)
        if not turns:
            raise RuntimeError(f"Teacher failed to produce multi-turn JSON for {task['recordId']}")
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["recordId"],
            "category": cat,
            "questionKey": src["questionKey"],
            "mutationType": src.get("mutationType", "UNKNOWN"),
            "sliceHash": src.get("sliceHash", ""),
            "hasThink": use_think,
            "provider": client.provider,
            "model": client.model,
            "whitelist": wl,
            "expectedRootCauseKeywords": extract_root_cause_keywords(src),
            "messages": [{"role": "system", "content": TUTOR_SYSTEM_PROMPT}] + turns,
            "usage": usage,
        }

    if cat == "ENCYCLOPEDIA_01300":
        prompt = (
            f"{few_shot}\n\n"
            f"請根據以下 01300 官方基準規格書節錄，生成 1 輪簡明精準的繁體中文技檢百科問答（快答，勿用 <think>，勿用 laddernet-actions）：\n"
            f"題目：{src['questionTitle']} — {src['heading']}\n"
            f"【官方規格節錄】\n{src['excerpt']}"
        )
        raw, usage = client.generate_text(meta_sys, prompt)
        turns = parse_json_array_from_teacher(raw)
        if not turns:
            turns = [
                {"role": "user", "content": f"請整理 {src['questionTitle']}「{src['heading']}」的考場重點。"},
                {"role": "assistant", "content": raw},
            ]
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["cardId"],
            "category": cat,
            "questionKey": src["questionKey"],
            "mutationType": f"ENCYCLOPEDIA_{src['cardId']}",
            "sliceHash": hashlib.sha1(turns[0]["content"].encode("utf-8")).hexdigest()[:12],
            "hasThink": False,
            "provider": client.provider,
            "model": client.model,
            "whitelist": None,
            "expectedRootCauseKeywords": src.get("keywords", []),
            "messages": [{"role": "system", "content": TUTOR_SYSTEM_PROMPT}] + turns,
            "usage": usage,
        }

    if cat == "ANTI_HALLUCINATION":
        ctx = src["tutorContext"]["text"]
        prompt = (
            f"{few_shot}\n\n"
            f"請生成 1 輪防幻覺邊界拒答對話（快答，勿用 <think>，**絕不輸出 laddernet-actions**，"
            f"且 **assistant 正文嚴禁重複寫出含 8 或 9 的非法 X/Y 編號**）：\n"
            f"- user 原文貼上快照並提問：{src['userQuestion']}\n"
            f"- assistant 清楚拒答理由：{src['expectedRefusalReason']}\n\n"
            f"【快照】\n{ctx}"
        )
        raw, usage = client.generate_text(meta_sys, prompt)
        turns = parse_json_array_from_teacher(raw)
        if not turns:
            turns = [
                {"role": "user", "content": f"{ctx}\n\n{src['userQuestion']}"},
                {"role": "assistant", "content": raw},
            ]
        return {
            "recordId": task["recordId"],
            "sourceRecordId": src["recordId"],
            "category": cat,
            "questionKey": src["questionKey"],
            "mutationType": src.get("mutationType", "ANTI_HALLUCINATION_BOUNDARY"),
            "sliceHash": src.get("sliceHash", ""),
            "hasThink": False,
            "provider": client.provider,
            "model": client.model,
            "whitelist": src["whitelist"],
            "expectedRefusalReason": src["expectedRefusalReason"],
            "expectedRootCauseKeywords": ["無法", "不存在", "不符", "八進位"],
            "messages": [{"role": "system", "content": TUTOR_SYSTEM_PROMPT}] + turns,
            "usage": usage,
        }

    # GENERAL_LOGIC_SAFEGUARD
    prompt = (
        f"{few_shot}\n\n"
        f"請圍繞以下工業電控基礎觀念，生成 1 輪教學清晰、使用台灣 01300 術語的繁體中文快答對話（勿用 <think>）：\n"
        f"問題：{src['question']}\n參考重點：{src['answer'][:400]}"
    )
    raw, usage = client.generate_text(meta_sys, prompt)
    turns = parse_json_array_from_teacher(raw)
    if not turns:
        turns = [
            {"role": "user", "content": src["question"]},
            {"role": "assistant", "content": raw},
        ]
    return {
        "recordId": task["recordId"],
        "sourceRecordId": src["topicId"],
        "category": cat,
        "questionKey": "general",
        "mutationType": f"GENERAL_{src['topicId']}",
        "sliceHash": hashlib.sha1(turns[0]["content"].encode("utf-8")).hexdigest()[:12],
        "hasThink": False,
        "provider": client.provider,
        "model": client.model,
        "whitelist": None,
        "expectedRootCauseKeywords": src.get("keywords", []),
        "messages": [{"role": "system", "content": TUTOR_SYSTEM_PROMPT}] + turns,
        "usage": usage,
    }


# ---------------------------------------------------------------------------
# Main CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="LadderNet Phase M2 多後端多輪教學對話蒸餾腳本（Gemini / OpenAI / Mac mini MLX / Mock）"
    )
    parser.add_argument(
        "--provider",
        choices=("gemini", "openai", "mock"),
        default="mock",
        help="教師模型後端：gemini、openai（相容本機 Mac mini mlx_lm.server）或 mock（離線測試）",
    )
    parser.add_argument(
        "--model",
        type=str,
        default="",
        help="模型名稱（gemini 預設 gemini-2.5-flash；openai 預設 mlx-community/Qwen3.5-9B-4bit）",
    )
    parser.add_argument(
        "--base-url",
        type=str,
        default="http://127.0.0.1:8080/v1",
        help="OpenAI 相容端點 URL（預設本機 Mac mini mlx_lm.server http://127.0.0.1:8080/v1）",
    )
    parser.add_argument("--api-key", type=str, default="", help="API 金鑰（預設自動讀取 GEMINI_API_KEY 或 OPENAI_API_KEY）")
    parser.add_argument(
        "--input",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "raw_facts.jsonl",
        help="輸入 raw_facts.jsonl 路徑",
    )
    parser.add_argument(
        "--seeds",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "seeds" / "golden_seeds.jsonl",
        help="黃金 Few-shot 種子 JSONL 路徑",
    )
    parser.add_argument("--docs-dir", type=Path, default=REPO_ROOT / "docs", help="Ground Truth 規格書目錄")
    parser.add_argument(
        "--output",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "distilled_dialogues.jsonl",
        help="輸出多輪對話 JSONL 路徑",
    )
    parser.add_argument(
        "--stats-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "distill_stats.json",
        help="蒸餾進度與 Token／費用統計 JSON",
    )
    parser.add_argument("--limit", type=int, default=0, help="限制總生成筆數（0 代表依輸入筆數自動決定；試跑建議 20）")
    parser.add_argument("--resume", action="store_true", help="啟用斷點續跑：跳過 output 檔中已存在的 recordId")
    parser.add_argument("--concurrency", type=int, default=2, help="並發請求數（預設 2；本機 Mac mini MLX 建議設 1）")
    parser.add_argument("--rpm", type=float, default=30.0, help="每分鐘請求上限（Rate Limit，預設 30）")
    parser.add_argument("--temperature", type=float, default=0.3, help="生成溫度（預設 0.3）")
    parser.add_argument("--max-tokens", type=int, default=2400, help="單次最大輸出 Token（預設 2400）")
    parser.add_argument("--seed", type=int, default=42, help="隨機種子（預設 42）")
    args = parser.parse_args()

    t0 = time.perf_counter()
    raw_facts = load_jsonl(args.input)
    if not raw_facts:
        sys.stderr.write(f"[distill_dialogues] 錯誤：輸入檔無資料或不存在：{args.input}\n")
        sys.exit(1)

    seeds = load_jsonl(args.seeds)
    enc_cards = extract_encyclopedia_cards(args.docs_dir)
    tasks = build_distillation_tasks(raw_facts, enc_cards, args.limit, args.seed)

    completed_ids: set[str] = set()
    if args.resume and args.output.exists():
        for rec in load_jsonl(args.output):
            rid = rec.get("recordId")
            if isinstance(rid, str):
                completed_ids.add(rid)

    pending = [t for t in tasks if t["recordId"] not in completed_ids]

    model = args.model
    if not model:
        if args.provider == "gemini":
            model = "gemini-2.5-flash"
        elif args.provider == "openai":
            model = "mlx-community/Qwen3.5-9B-4bit"
        else:
            model = "mock-deterministic"

    api_key = args.api_key
    if not api_key:
        if args.provider == "gemini":
            api_key = os.environ.get("GEMINI_API_KEY", "")
        elif args.provider == "openai":
            api_key = os.environ.get("OPENAI_API_KEY", "")

    print(
        f"[distill_dialogues] provider={args.provider} | model={model} | 總計畫={len(tasks)} "
        f"| 已完成跳過={len(completed_ids)} | 待執行={len(pending)} | seeds={len(seeds)} | encCards={len(enc_cards)}",
        flush=True,
    )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_mode = "a" if args.resume and args.output.exists() else "w"
    write_lock = threading.Lock()
    client = TeacherClient(
        provider=args.provider,
        model=model,
        base_url=args.base_url,
        api_key=api_key,
        rpm=args.rpm,
        temperature=args.temperature,
        max_tokens=args.max_tokens,
    )

    succeeded = 0
    failed = 0
    prompt_tokens = 0
    completion_tokens = 0
    cat_counts: collections.Counter[str] = collections.Counter()
    think_counts: collections.Counter[str] = collections.Counter()
    errors: list[dict[str, str]] = []

    def _run_one(t: dict[str, Any]) -> dict[str, Any]:
        if args.provider == "mock":
            return distill_task_mock(t)
        return distill_task_live(t, client, seeds)

    with args.output.open(write_mode, encoding="utf-8") as out_f:
        if args.provider == "mock" or args.concurrency <= 1:
            for idx, t in enumerate(pending, start=1):
                try:
                    rec = _run_one(t)
                    out_f.write(json.dumps(rec, ensure_ascii=False) + "\n")
                    out_f.flush()
                    succeeded += 1
                    cat_counts[rec["category"]] += 1
                    think_counts["with_think" if rec.get("hasThink") else "fast"] += 1
                    prompt_tokens += int(rec.get("usage", {}).get("promptTokens", 0))
                    completion_tokens += int(rec.get("usage", {}).get("completionTokens", 0))
                    if idx % 20 == 0 or idx == len(pending):
                        print(f"[distill_dialogues] 進度 {idx}/{len(pending)} (ok={succeeded}, err={failed})", flush=True)
                except Exception as exc:
                    failed += 1
                    errors.append({"recordId": t["recordId"], "error": str(exc)[:300]})
        else:
            with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as pool:
                fut_map = {pool.submit(_run_one, t): t for t in pending}
                done_cnt = 0
                for fut in concurrent.futures.as_completed(fut_map):
                    t = fut_map[fut]
                    done_cnt += 1
                    try:
                        rec = fut.result()
                        with write_lock:
                            out_f.write(json.dumps(rec, ensure_ascii=False) + "\n")
                            out_f.flush()
                            succeeded += 1
                            cat_counts[rec["category"]] += 1
                            think_counts["with_think" if rec.get("hasThink") else "fast"] += 1
                            prompt_tokens += int(rec.get("usage", {}).get("promptTokens", 0))
                            completion_tokens += int(rec.get("usage", {}).get("completionTokens", 0))
                    except Exception as exc:
                        with write_lock:
                            failed += 1
                            errors.append({"recordId": t["recordId"], "error": str(exc)[:300]})
                    if done_cnt % 10 == 0 or done_cnt == len(pending):
                        print(f"[distill_dialogues] 進度 {done_cnt}/{len(pending)} (ok={succeeded}, err={failed})", flush=True)

    # 預估費用（以 Gemini Flash ~ $0.15/1M in, $0.60/1M out 粗估；本機 MLX / mock 為 $0）
    if args.provider == "gemini":
        est_cost_usd = round((prompt_tokens * 0.15 + completion_tokens * 0.60) / 1_000_000, 4)
    elif args.provider == "openai" and "127.0.0.1" not in args.base_url and "localhost" not in args.base_url:
        est_cost_usd = round((prompt_tokens * 0.50 + completion_tokens * 1.50) / 1_000_000, 4)
    else:
        est_cost_usd = 0.0

    elapsed_s = round(time.perf_counter() - t0, 2)
    stats = {
        "provider": args.provider,
        "model": model,
        "plannedTotal": len(tasks),
        "skippedResumed": len(completed_ids),
        "attempted": len(pending),
        "succeeded": succeeded,
        "failed": failed,
        "byCategory": dict(cat_counts),
        "thinkDistribution": dict(think_counts),
        "promptTokens": prompt_tokens,
        "completionTokens": completion_tokens,
        "estimatedCostUsd": est_cost_usd,
        "elapsedSeconds": elapsed_s,
        "errors": errors[:20],
    }
    if args.stats_out is not None:
        args.stats_out.parent.mkdir(parents=True, exist_ok=True)
        args.stats_out.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[distill_dialogues] 完成！新寫入={succeeded} 筆（跳過={len(completed_ids)}，失敗={failed}，"
        f"tokens={prompt_tokens}+{completion_tokens}，預估費用=${est_cost_usd}，耗時 {elapsed_s}s）",
        flush=True,
    )
    if failed > 0 and succeeded == 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
