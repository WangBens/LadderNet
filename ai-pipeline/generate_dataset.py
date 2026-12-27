#!/usr/bin/env python3
"""
LadderNet Phase 3 Synthetic Bug Dataset Generator (01300-10802101 Q1)

以第 1 題「傳統型」與「步進 STL」雙黃金程式及多組自由接線變體作為種子，
系統性注入 12 大類常見考生錯誤，透過 Node.js Headless CLI（`ai-pipeline/cli/evaluate.mjs --batch`）
執行真實 11 大項批改與反向靜態程式切片，產出 500+ 筆已驗證且可直接銜接教師模型蒸餾與 Phase 4 LoRA 微調的 JSONL 語料。

純 Python 3 標準庫實作（無須額外 pip 安裝套件）。
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures
import copy
import json
import random
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
CLI_PATH = REPO_ROOT / "ai-pipeline" / "cli" / "evaluate.mjs"
Q1_DIR = REPO_ROOT / "data" / "questions" / "q1"

SYSTEM_PROMPT = (
    "你是台灣勞動部「01300 工業配線乙級技術士術科」專屬 PLC 跨層除錯助教（鎖定三菱電機 FX 系列）。\n"
    "請嚴格遵守以下教學鐵則：\n"
    "1. 一律使用繁體中文與台灣工乙技檢標準術語（自保持、互鎖、常開 a 接點、常閉 b 接點、積熱電驛 TH-RY、電磁接觸器 MC、安全電驛模組 SR、步進階梯圖 STL/RET）。\n"
    "2. 嚴格遵守三菱 FX 八進位定址（X0–X7、X10–X17、Y0–Y7、Y10–Y17），絕對禁止捏造 X8/X9/Y8/Y9 或未出現在切片中的位址。\n"
    "3. 必須同時比對「外部接線摘要（NO/NC 與串接關係）」與「精簡 PLC-DSL 切片（附階梯號 R#）」，明確指出跨層錯誤根因。\n"
    "4. 請以精簡結構化三段回覆：【一、問題根因定位】、【二、為何觸發此失敗日誌】、【三、具體修改步驟】。"
)

RAG_RULES: dict[str, str] = {
    "ERR_PL_DIRECT_PLC_DRIVE": "官方 §4.1：PL1~PL3 運轉指示不得脫離 MC1~MC3 輔助常開接點由 PLC 直驅。",
    "ERR_EMO_DIRECT_TO_PLC": "官方 §4.4：PB6(EMO) 須經安全電驛模組 SR 雙通道監控，嚴禁直連 PLC 輸入點。",
    "ERR_TH_NOT_FAILSAFE_NC": "官方 §4.2：TH1~TH3 接至 PLC 須採常閉 b 接點（NC），確保斷線即跳脫 Fail-Safe。",
    "ERR_Q1_POWER_STANDBY": "官方 壹-1：受電待機僅 PL4 恆亮，M1~M3、PL1~PL3、PL5、BZ 皆 OFF。",
    "ERR_Q1_COS_BZ_TEST_ON": "官方 壹-2：COS 切至位置 2 時 BZ 恆響且 PL4 恆亮。",
    "ERR_Q1_COS_BZ_TEST_OFF": "官方 壹-3：COS 切回位置 1 時 BZ 立即停響，僅 PL4 恆亮。",
    "ERR_Q1_START_STAGE1": "官方 貳-1(1)：按 PB2 後 0~5s 僅 M1 正轉、PL1 恆亮、PL4 以 1Hz 閃爍。",
    "ERR_Q1_START_STAGE2": "官方 貳-1(2)：滿 5s 後 M1/M2 正轉、PL1/PL2 恆亮、PL4 持續 1Hz 閃爍並計時 10s。",
    "ERR_Q1_START_STAGE2_EARLY": "官方 貳-1(2)：未滿 15s（M2 尚未滿 10s）前 M3 不可提前加入。",
    "ERR_Q1_START_STAGE3": "官方 貳-1(3)：滿 15s 後 M1~M3 全速運轉，PL1~PL4 全數恆亮。",
    "ERR_Q1_STOP_STAGE1": "官方 貳-2(1)/參/肆：按 PB1 後 0~5s 全投入 M1~M3，PL2/PL3 恆亮，PL1/PL4 反相 1Hz 交互閃爍。",
    "ERR_Q1_STOP_STAGE2": "官方 貳-2(2)：清料滿 5s 後 M1 停，M2/M3 跑 10s，PL3 恆亮，PL2/PL4 反相 1Hz 交互閃爍。",
    "ERR_Q1_STOP_STAGE3": "官方 貳-2(3)：清料滿 15s 後 M2 停，M3 跑 5s，PL3/PL4 反相 1Hz 交互閃爍。",
    "ERR_Q1_STOP_DONE": "官方 貳-2(4)：清料滿 20s 後全機停止，僅 PL4 恆亮。",
    "ERR_Q1_EMO_STOP": "官方 伍-2：急停中斷所有馬達停轉、PL4 恆亮、BZ 1Hz 斷續響。",
    "ERR_Q1_EMO_RESUME_M1M2": "官方 伍-4(1)：解除急停後按 PB2 須恢復中斷前之 M1/M2 運轉狀態。",
    "ERR_Q1_EMO_REMAINING_TIME": "官方 伍-4(2)：急停恢復後須延續剩餘計時（<10s 即投入 M3），不可清零重計。",
    "ERR_Q1_FULL_TH1_M2M3": "官方 陸-1(1)：全運轉 TH1 跳脫時 M1 停，M2/M3 續跑 10s 清料、PL2/PL4 交互閃爍。",
    "ERR_Q1_M1M2_TH1_M2_ONLY": "官方 柒-2：M1/M2 運轉中 TH1 跳脫，M2 跑滿獨立 10s，M3 合併前段時間 (<10s) 提前加入。",
    "ERR_Q1_DOUBLE_UNLOCK": "官方 拾：TH 復歸後只要仍有馬達清料中，BZ 須續響且 PB1/PB2 無效，待全機停轉才解鎖。",
    "ERR_Q1_SAFETY_RELAY_LOCK": "官方 拾壹：安全電驛 CB1/CB2 故障鎖定期間按 PB2 不得啟動，須排故後重按／放 EMO 復歸。",
}


def lookup_rag_rule(fail_code: str) -> str:
    if fail_code in RAG_RULES:
        return RAG_RULES[fail_code]
    upper = fail_code.upper()
    if "TH2" in upper:
        return "官方 陸/柒/捌：TH2 跳脫時 M1/M2 立即停，若 M3 已運轉則續跑 5s 清料（PL3/PL4 交互閃爍）。"
    if "TH3" in upper:
        return "官方 陸/捌：TH3 跳脫時全機立即停轉、PL4/PL5/BZ 亮，復歸前 PB1/PB2 無效。"
    if "TH1" in upper:
        return RAG_RULES["ERR_Q1_FULL_TH1_M2M3"]
    if "EMO" in upper or "SAFETY" in upper:
        return RAG_RULES["ERR_Q1_EMO_REMAINING_TIME"]
    if "STOP" in upper or "CLEAR" in upper:
        return RAG_RULES["ERR_Q1_STOP_STAGE1"]
    return "官方 01300-10802101 第一題：三段輸送帶順序啟停、PB1 清料交互閃爍、EMO 剩餘計時延續與 TH1~3 分級過載保護。"


def build_prompt_messages(
    failure: dict[str, Any],
    debug_slice: dict[str, Any],
    rag_excerpt: str,
) -> list[dict[str, str]]:
    hints = debug_slice.get("staticHints") or []
    hints_text = (
        "\n".join(f"- [{h['severity']}] {h['title']}：{h['detail']}" for h in hints)
        if hints
        else "（無額外靜態紅燈警示）"
    )
    target_outputs = ", ".join(debug_slice.get("targetOutputs") or []) or "無"
    user_content = (
        f"## 1. 題目與官方檢核規範\n"
        f"- 試題編號：{debug_slice['questionId']}\n"
        f"- 官方動作要求：{rag_excerpt}\n\n"
        f"## 2. 黑箱自動批改失敗日誌（FailureReport）\n"
        f"- 測試項目：{failure['caseName']}（Step #{failure['stepIndex']}，t = {failure['timeMs'] / 1000:.2f}s）\n"
        f"- 評分層級：{'主要功能（0 容錯）' if failure['tier'] == 'PRIMARY' else '次要功能'}\n"
        f"- 失敗代碼：{failure['failCode']}\n"
        f"- 異常實體元件：{failure['failedComponent']}（反查目標輸出：{target_outputs}）\n"
        f"- 錯誤說明：{failure['errorMsg']}\n"
        f"- 預期狀態：{failure['expected']}\n"
        f"- 實際狀態：{failure['actual']}\n\n"
        f"## 3. 跨層外部接線摘要\n"
        f"{debug_slice['wiringSummaryText']}\n\n"
        f"## 4. 反向靜態程式切片（已由 {debug_slice['totalRungCount']} 條精簡為 {len(debug_slice['rungs'])} 條，指紋 {debug_slice['sliceHash']}）\n"
        f"```text\n{debug_slice['dslSliceText']}\n```\n\n"
        f"## 5. 確定性跨層靜態線索\n"
        f"{hints_text}\n\n"
        f"請依據以上真實資料，為考生精準診斷跨層錯誤並提供引導式修正步驟。"
    )
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_content},
    ]


# ---------------------------------------------------------------------------
# AST & Netlist Manipulation Helpers
# ---------------------------------------------------------------------------

def walk_condition_nodes(node: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not node:
        return []
    out = [node]
    if node.get("type") in ("SERIES", "PARALLEL"):
        for ch in node.get("children", []):
            out.extend(walk_condition_nodes(ch))
    return out


def remap_condition_operands(node: dict[str, Any] | None, addr_map: dict[str, str]) -> None:
    if not node:
        return
    if "operand" in node and node["operand"] in addr_map:
        node["operand"] = addr_map[node["operand"]]
    for ch in node.get("children", []):
        remap_condition_operands(ch, addr_map)


def remap_ladder_addresses(ladder: dict[str, Any], addr_map: dict[str, str]) -> dict[str, Any]:
    cloned = copy.deepcopy(ladder)
    for rung in cloned["rungs"]:
        remap_condition_operands(rung.get("condition"), addr_map)
        for br in rung.get("outputs", []):
            remap_condition_operands(br.get("condition"), addr_map)
            out = br.get("output", {})
            if "operand" in out and out["operand"] in addr_map:
                out["operand"] = addr_map[out["operand"]]
            if "start" in out and out["start"] in addr_map:
                out["start"] = addr_map[out["start"]]
            if "end" in out and out["end"] in addr_map:
                out["end"] = addr_map[out["end"]]
    return cloned


def remap_netlist_addresses(netlist: dict[str, Any], addr_map: dict[str, str]) -> dict[str, Any]:
    """重新映射 PLC_IN / PLC_OUT 位址並同步更新邊端點（保持合法 COM 群組與外部接線不變）。"""
    cloned = copy.deepcopy(netlist)
    for node in cloned["nodes"]:
        if node.get("type") in ("PLC_IN", "PLC_OUT"):
            cur = node.get("address")
            if cur in addr_map:
                node["address"] = addr_map[cur]
    # 避免產生重複 PLC_IN / PLC_OUT 位址節點：先建地址表並確保交換無衝突
    # 因為 addr_map 僅做同銀行置換（例如 X0->X10 且原本 X10 未接線），將原本未接線的目標空端子改回原位址
    inv_map = {v: k for k, v in addr_map.items()}
    used_node_ids = set()
    for e in cloned["edges"]:
        used_node_ids.add(e["from"])
        used_node_ids.add(e["to"])

    seen_addrs: dict[tuple[str, str], dict[str, Any]] = {}
    for node in cloned["nodes"]:
        t = node.get("type")
        if t not in ("PLC_IN", "PLC_OUT"):
            continue
        addr = node.get("address", "")
        key = (t, addr)
        if key in seen_addrs:
            prev = seen_addrs[key]
            # 若其中一個節點沒接線且其舊位址在 inv_map 中，對調其地址避免撞號
            if node["id"] not in used_node_ids and addr in inv_map:
                node["address"] = inv_map[addr]
            elif prev["id"] not in used_node_ids and addr in inv_map:
                prev["address"] = inv_map[addr]
                seen_addrs[key] = node
        else:
            seen_addrs[key] = node
    return cloned


def build_free_wiring_variants(
    base_netlist: dict[str, Any],
    base_ladder: dict[str, Any],
) -> list[tuple[str, dict[str, Any], dict[str, Any], dict[str, str]]]:
    """
    建立 6 組 100% 合法的自由接線變體（不同八進位 X/Y 編號與 PB1/PB2 同步 NC 接法），
    確保合成錯題資料集真正體現 01300 自由接線精神、不死記固定 X0/Y0。
    回傳：(variant_name, netlist, ladder, addr_map_from_default)
    """
    variants: list[tuple[str, dict[str, Any], dict[str, Any], dict[str, str]]] = []
    identity = {
        "X1": "X1", "X2": "X2", "X6": "X6", "X11": "X11", "X12": "X12", "X13": "X13",
        "X16": "X16", "X17": "X17",
        "Y0": "Y0", "Y1": "Y1", "Y2": "Y2", "Y3": "Y3",
        "Y11": "Y11", "Y12": "Y12", "Y13": "Y13", "Y14": "Y14", "Y15": "Y15",
    }
    variants.append(("default", copy.deepcopy(base_netlist), copy.deepcopy(base_ladder), identity))

    remap_specs: list[tuple[str, dict[str, str]]] = [
        (
            "remap_low_x",
            {
                "X1": "X0", "X2": "X3", "X6": "X4",
                "X11": "X5", "X12": "X7", "X13": "X10",
                "X16": "X14", "X17": "X15",
            },
        ),
        (
            "remap_mixed_octal",
            {
                "X1": "X3", "X2": "X4", "X6": "X5",
                "X11": "X7", "X12": "X10", "X13": "X14",
                "X16": "X20", "X17": "X21",
                "Y2": "Y3", "Y3": "Y2",
                "Y11": "Y10", "Y12": "Y11", "Y13": "Y12",
                "Y14": "Y16", "Y15": "Y17",
            },
        ),
        (
            "remap_x20_bank",
            {
                "X1": "X20", "X2": "X21", "X6": "X22",
                "X11": "X1", "X12": "X2", "X13": "X3",
                "X16": "X4", "X17": "X5",
                "Y11": "Y13", "Y13": "Y11",
                "Y14": "Y15", "Y15": "Y14",
            },
        ),
        (
            "remap_c4_c5_swap",
            {
                "X1": "X2", "X2": "X1", "X11": "X13", "X13": "X11",
                "Y11": "Y12", "Y12": "Y13", "Y13": "Y11",
                "Y14": "Y17", "Y15": "Y16",
            },
        ),
    ]

    for vname, raw_map in remap_specs:
        full_map = dict(identity)
        full_map.update(raw_map)
        nl = remap_netlist_addresses(base_netlist, raw_map)
        ld = remap_ladder_addresses(base_ladder, raw_map)
        variants.append((vname, nl, ld, full_map))

    # 第 6 組變體：外部 PB1 改接 NO（a 接點）且階梯圖同步反轉 X1 接點極性（合法自由接線）
    nl_pb1_no = copy.deepcopy(base_netlist)
    for node in nl_pb1_no["nodes"]:
        if node.get("componentId") == "PB1" and node.get("type") == "CONTACT_PIN":
            node["contactType"] = "NO"
    ld_pb1_no = copy.deepcopy(base_ladder)
    for rung in ld_pb1_no["rungs"]:
        for cn in walk_condition_nodes(rung.get("condition")):
            if cn.get("operand") == "X1":
                if cn.get("type") == "CONTACT_NC":
                    cn["type"] = "CONTACT_NO"
                elif cn.get("type") == "CONTACT_NO":
                    cn["type"] = "CONTACT_NC"
        for br in rung.get("outputs", []):
            for cn in walk_condition_nodes(br.get("condition")):
                if cn.get("operand") == "X1":
                    if cn.get("type") == "CONTACT_NC":
                        cn["type"] = "CONTACT_NO"
                    elif cn.get("type") == "CONTACT_NO":
                        cn["type"] = "CONTACT_NC"
    variants.append(("pb1_no_synced", nl_pb1_no, ld_pb1_no, identity))

    return variants


# ---------------------------------------------------------------------------
# 12 Systematic Candidate Bug Mutation Families
# ---------------------------------------------------------------------------

def make_candidate_mutations(
    seed_type: str,
    variant_name: str,
    base_netlist: dict[str, Any],
    base_ladder: dict[str, Any],
    addr_map: dict[str, str],
) -> list[dict[str, Any]]:
    """針對單一 (seed_type, variant_name) 種子產生 12 大類系統性錯誤變異候選清單。"""
    candidates: list[dict[str, Any]] = []

    def add(mtype: str, gt: str, nl: dict[str, Any], ld: dict[str, Any]) -> None:
        candidates.append(
            {
                "seedType": seed_type,
                "wiringVariant": variant_name,
                "mutationType": mtype,
                "mutationGroundTruth": gt,
                "netlist": nl,
                "ladder": ld,
            }
        )

    # 1. CROSS_LAYER_NC_DOUBLE_INVERSION（跨層外部接點與階梯圖極性錯配）
    for comp in ("PB2", "PB1", "TH1", "TH2", "TH3", "COS"):
        nl = copy.deepcopy(base_netlist)
        flipped = False
        for node in nl["nodes"]:
            if node.get("componentId") == comp and node.get("type") == "CONTACT_PIN":
                if node.get("contactType") == "NO":
                    node["contactType"] = "NC"
                    flipped = True
                elif node.get("contactType") == "NC":
                    node["contactType"] = "NO"
                    flipped = True
        if flipped:
            add(
                "CROSS_LAYER_NC_DOUBLE_INVERSION",
                f"外部接線盤將 {comp} 的常開/常閉接點型式顛倒（NO↔NC），但 PLC 階梯圖未同步修改對應接點極性，導致跨層邏輯反轉。",
                nl,
                copy.deepcopy(base_ladder),
            )

    # 2. FLIP_CONTACT_POLARITY（單一關鍵接點 NO↔NC 反轉）
    rungs = base_ladder["rungs"]
    for r_idx, rung in enumerate(rungs):
        cond_nodes = walk_condition_nodes(rung.get("condition"))
        for br in rung.get("outputs", []):
            cond_nodes.extend(walk_condition_nodes(br.get("condition")))
        contact_positions = [
            i for i, cn in enumerate(cond_nodes)
            if cn.get("type") in ("CONTACT_NO", "CONTACT_NC")
            and cn.get("operand") not in ("M8000", "M8002")
        ]
        # 每個階梯挑選最具代表性的前 2 個接點進行極性翻轉
        for pos in contact_positions[:2]:
            ld = copy.deepcopy(base_ladder)
            target_rung = ld["rungs"][r_idx]
            all_cn = walk_condition_nodes(target_rung.get("condition"))
            for br in target_rung.get("outputs", []):
                all_cn.extend(walk_condition_nodes(br.get("condition")))
            target = all_cn[pos]
            old_t = target["type"]
            new_t = "CONTACT_NC" if old_t == "CONTACT_NO" else "CONTACT_NO"
            target["type"] = new_t
            op = target.get("operand", "?")
            add(
                "FLIP_CONTACT_POLARITY",
                f"第 R{target_rung['rungIndex']} 階梯的接點 {op} 誤由 {'常開(a)' if old_t == 'CONTACT_NO' else '常閉(b)'} 寫成 {'常閉(b)' if new_t == 'CONTACT_NC' else '常開(a)'}。",
                copy.deepcopy(base_netlist),
                ld,
            )

    # 3. WRONG_TIMER_COUNTER_PRESET（計時／計數設定值偏差：少零、減半、加倍）
    for r_idx, rung in enumerate(rungs):
        for b_idx, br in enumerate(rung.get("outputs", [])):
            out = br.get("output", {})
            if out.get("type") in ("COIL_CNT", "COIL_TMR"):
                orig_k = out["preset"]
                op = out["operand"]
                for new_k, label in [
                    (max(5, orig_k // 10), f"少打一個 0（K{orig_k} → K{max(5, orig_k // 10)}）"),
                    (max(10, orig_k // 2), f"時間減半（K{orig_k} → K{max(10, orig_k // 2)}）"),
                    (orig_k + 40, f"時間過長（K{orig_k} → K{orig_k + 40}）"),
                ]:
                    if new_k == orig_k:
                        continue
                    ld = copy.deepcopy(base_ladder)
                    ld["rungs"][r_idx]["outputs"][b_idx]["output"]["preset"] = new_k
                    add(
                        "WRONG_TIMER_COUNTER_PRESET",
                        f"第 R{rung['rungIndex']} 階梯計數／計時器 {op} 設定值錯誤：{label}。",
                        copy.deepcopy(base_netlist),
                        ld,
                    )

    # 4. REMOVE_LATCH_OR_SELF_HOLD（移除關鍵 SET / 運轉許可 M10 / 過載鎖定 M20 / 並行步進狀態）
    for r_idx, rung in enumerate(rungs):
        outs = rung.get("outputs", [])
        if len(outs) >= 2:
            for b_idx, br in enumerate(outs):
                out = br.get("output", {})
                if out.get("type") == "COIL_SET" and out.get("operand") in (
                    "M0", "M1", "M2", "M3", "M4", "M10", "M101", "M102",
                    "S20", "S21", "S22", "S23", "S31", "S32", "S33", "S80", "S81"
                ):
                    ld = copy.deepcopy(base_ladder)
                    removed_op = ld["rungs"][r_idx]["outputs"].pop(b_idx)["output"]["operand"]
                    add(
                        "REMOVE_LATCH_OR_SELF_HOLD",
                        f"第 R{rung['rungIndex']} 階梯遺漏關鍵置位／自保持輸出 SET {removed_op}。",
                        copy.deepcopy(base_netlist),
                        ld,
                    )

    # 5. EMO_WIPE_ACCUM_TIMERS（急停時誤把 T250~T254 積算計時器清零，破壞項次 伍 剩餘計時延續）
    x6_addr = addr_map["X6"]
    for r_idx, rung in enumerate(rungs):
        cond = rung.get("condition")
        is_trad_emo = (
            cond
            and cond.get("type") == "CONTACT_NC"
            and cond.get("operand") == x6_addr
            and any(b["output"].get("type") == "COIL_RST" for b in rung.get("outputs", []))
        )
        is_stl_emo_s81 = seed_type == "stl" and rung.get("stlState") == "S81"
        if is_trad_emo or is_stl_emo_s81:
            ld = copy.deepcopy(base_ladder)
            ld["rungs"][r_idx]["outputs"].append(
                {"output": {"type": "COIL_ZRST", "start": "T250", "end": "T254"}}
            )
            add(
                "EMO_WIPE_ACCUM_TIMERS",
                f"第 R{rung['rungIndex']} 階梯急停斷開（!{x6_addr}）時誤執行 ZRST T250 T254，清除積算計時器導致解除急停後無法延續剩餘計時。",
                copy.deepcopy(base_netlist),
                ld,
            )
            if is_stl_emo_s81:
                ld2 = copy.deepcopy(base_ladder)
                ld2["rungs"][r_idx]["outputs"].append(
                    {"output": {"type": "COIL_ZRST", "start": "S21", "end": "S33"}}
                )
                add(
                    "EMO_WIPE_ACCUM_TIMERS",
                    f"第 R{rung['rungIndex']} 階梯急停遮罩 S81 誤執行 ZRST S21 S33 清除原步進狀態，導致解除急停按 PB2 後無法恢復中斷前階段。",
                    copy.deepcopy(base_netlist),
                    ld2,
                )

    # 6. BREAK_TH1_M2_CLEARING（破壞 TH1 跳脫後 M2 清料 10s 與 M3 延續投入）
    x11_addr = addr_map["X11"]
    for r_idx, rung in enumerate(rungs):
        cond_nodes = walk_condition_nodes(rung.get("condition"))
        reads_x11_trip = any(
            cn.get("operand") == x11_addr and cn.get("type") in ("CONTACT_NC", "CONTACT_PULSE_DOWN")
            for cn in cond_nodes
        )
        sets_m2_or_s32 = any(
            b["output"].get("type") == "COIL_SET"
            and b["output"].get("operand") in ("M2", "S32")
            for b in rung.get("outputs", [])
        )
        if reads_x11_trip and sets_m2_or_s32:
            ld = copy.deepcopy(base_ladder)
            if seed_type == "traditional":
                ld["rungs"][r_idx]["outputs"] = [
                    {"output": {"type": "COIL_ZRST", "start": "M0", "end": "M10"}},
                    {"output": {"type": "COIL_ZRST", "start": "T250", "end": "T254"}},
                ]
            else:
                ld["rungs"][r_idx]["outputs"] = [
                    {"output": {"type": "COIL_SET", "operand": "S20"}},
                ]
            add(
                "BREAK_TH1_M2_CLEARING",
                f"第 R{rung['rungIndex']} 階梯 TH1（{x11_addr}）跳脫時誤改為立即全停，未執行 M2/M3 後續清料流程。",
                copy.deepcopy(base_netlist),
                ld,
            )

    # 7. BREAK_TH2_M3_CLEARING（破壞 TH2 跳脫後 M3 5s 清料）
    x12_addr = addr_map["X12"]
    for r_idx, rung in enumerate(rungs):
        cond_nodes = walk_condition_nodes(rung.get("condition"))
        reads_x12_trip = any(
            cn.get("operand") == x12_addr and cn.get("type") in ("CONTACT_NC", "CONTACT_PULSE_DOWN")
            for cn in cond_nodes
        )
        sets_m3_or_s33 = any(
            b["output"].get("type") == "COIL_SET"
            and b["output"].get("operand") in ("M3", "S33")
            for b in rung.get("outputs", [])
        )
        if reads_x12_trip and sets_m3_or_s33:
            ld = copy.deepcopy(base_ladder)
            if seed_type == "traditional":
                ld["rungs"][r_idx]["outputs"] = [
                    {"output": {"type": "COIL_ZRST", "start": "M0", "end": "M10"}},
                    {"output": {"type": "COIL_ZRST", "start": "T250", "end": "T254"}},
                ]
            else:
                ld["rungs"][r_idx]["outputs"] = [
                    {"output": {"type": "COIL_SET", "operand": "S20"}},
                ]
            add(
                "BREAK_TH2_M3_CLEARING",
                f"第 R{rung['rungIndex']} 階梯 TH2（{x12_addr}）跳脫時誤改為全機立即停止，遺漏 M3 最後 5 秒清料。",
                copy.deepcopy(base_netlist),
                ld,
            )

    # 8. BREAK_ANTIPHASE_FLASH（破壞 PL1~PL3 與 PL4 之 1Hz 反相交互閃爍）
    for r_idx, rung in enumerate(rungs):
        cond_nodes = walk_condition_nodes(rung.get("condition"))
        for br in rung.get("outputs", []):
            cond_nodes.extend(walk_condition_nodes(br.get("condition")))
        m8013_indices = [
            i for i, cn in enumerate(cond_nodes) if cn.get("operand") == "M8013"
        ]
        for pos in m8013_indices:
            ld = copy.deepcopy(base_ladder)
            tr = ld["rungs"][r_idx]
            all_cn = walk_condition_nodes(tr.get("condition"))
            for br in tr.get("outputs", []):
                all_cn.extend(walk_condition_nodes(br.get("condition")))
            target = all_cn[pos]
            old_t = target["type"]
            target["type"] = "CONTACT_NO" if old_t == "CONTACT_NC" else "CONTACT_NC"
            add(
                "BREAK_ANTIPHASE_FLASH",
                f"第 R{tr['rungIndex']} 階梯將 1Hz 閃爍時鐘 M8013 反相（{old_t}→{target['type']}），導致 PL1~PL3 與 PL4 同相閃爍而非反相交互閃爍。",
                copy.deepcopy(base_netlist),
                ld,
            )

    # 9. DOUBLE_COIL_OVERRIDE（於主母線尾端追加衝突 OUT 線圈造成後蓋前覆蓋）
    for logical_y, load_name in [
        ("Y1", "MC1"),
        ("Y2", "MC2"),
        ("Y3", "MC3"),
        ("Y14", "PL4"),
        ("Y0", "BZ"),
    ]:
        actual_y = addr_map[logical_y]
        ld = copy.deepcopy(base_ladder)
        next_idx = max(r["rungIndex"] for r in ld["rungs"]) + 1
        ld["rungs"].append(
            {
                "rungIndex": next_idx,
                "comment": f"不當重複輸出 OUT {actual_y}（造成雙線圈後蓋前覆蓋）",
                "condition": {"type": "CONTACT_NO", "operand": "M99"},
                "outputs": [{"output": {"type": "COIL_OUT", "operand": actual_y}}],
            }
        )
        add(
            "DOUBLE_COIL_OVERRIDE",
            f"於程式尾端 R{next_idx} 重複撰寫 OUT {actual_y}（驅動 {load_name}），因 PLC 雙線圈後蓋前特性導致前段控制迴路被無條件覆寫為 OFF。",
            copy.deepcopy(base_netlist),
            ld,
        )

    # 10. STL_WRONG_TRANSITION（專攻課本並行雙步進 STL 種子：跳階、漏復位或錯誤轉移目標）
    if seed_type == "stl":
        wrong_targets = {
            "S21": "S22",
            "S22": "S23",
            "S23": "S31",
            "S31": "S32",
            "S32": "S33",
            "S33": "S20",
            "S80": "S20",
            "S81": "S20",
        }
        for r_idx, rung in enumerate(rungs):
            for b_idx, br in enumerate(rung.get("outputs", [])):
                out = br.get("output", {})
                if out.get("type") == "COIL_SET" and out.get("operand") in wrong_targets:
                    old_s = out["operand"]
                    new_s = wrong_targets[old_s]
                    ld = copy.deepcopy(base_ladder)
                    ld["rungs"][r_idx]["outputs"][b_idx]["output"]["operand"] = new_s
                    add(
                        "STL_WRONG_TRANSITION",
                        f"步進階梯 R{rung['rungIndex']} 狀態轉移目標錯誤：原本應 SET {old_s}，誤寫成 SET {new_s} 造成跳階或流程錯亂。",
                        copy.deepcopy(base_netlist),
                        ld,
                    )

    # 11. COMPLIANCE_WIRING_VIOLATION（違反 §4.1 PL 脫離 MC 直驅 / §4.4 EMO 直連 PLC）
    for lamp_id, mc_id, y_edge, mc_edge, y_node, pl_node in [
        ("PL1", "MC1", "e_y11_mc1a", "e_mc1a_pl1", "plc_y11", "pl1_a"),
        ("PL2", "MC2", "e_y12_mc2a", "e_mc2a_pl2", "plc_y12", "pl2_a"),
        ("PL3", "MC3", "e_y13_mc3a", "e_mc3a_pl3", "plc_y13", "pl3_a"),
    ]:
        nl = copy.deepcopy(base_netlist)
        before_len = len(nl["edges"])
        nl["edges"] = [e for e in nl["edges"] if e["id"] not in (y_edge, mc_edge)]
        if len(nl["edges"]) < before_len:
            nl["edges"].append(
                {"id": f"e_bad_direct_{lamp_id.lower()}", "from": y_node, "to": pl_node, "wireColor": "AC_YELLOW"}
            )
            add(
                "COMPLIANCE_WIRING_VIOLATION",
                f"外部配線將 PLC 輸出直接連接至 {lamp_id}，跳過 {mc_id} 常開輔助接點，違反官方 §4.1 規定。",
                nl,
                copy.deepcopy(base_ladder),
            )

    # §4.4 EMO 直連 PLC_IN
    nl_emo = copy.deepcopy(base_netlist)
    nl_emo["nodes"].extend(
        [
            {"id": "pb6_direct_a", "type": "CONTACT_PIN", "componentId": "PB6", "contactType": "NC", "contactIndex": 0, "pin": "A"},
            {"id": "pb6_direct_b", "type": "CONTACT_PIN", "componentId": "PB6", "contactType": "NC", "contactIndex": 0, "pin": "B"},
        ]
    )
    nl_emo["edges"] = [e for e in nl_emo["edges"] if e["id"] != "e_x6_sr"]
    nl_emo["edges"].extend(
        [
            {"id": "e_bad_emo_1", "from": "pwr_24v", "to": "pb6_direct_a", "wireColor": "DC_BLUE"},
            {"id": "e_bad_emo_2", "from": "pb6_direct_b", "to": "plc_x6", "wireColor": "DC_BLUE"},
        ]
    )
    add(
        "COMPLIANCE_WIRING_VIOLATION",
        "外部配線將緊急停止開關 PB6(EMO) 直接接入 PLC 輸入端子而跳過安全電驛模組 XPS-AF，違反官方 §4.4 規定。",
        nl_emo,
        copy.deepcopy(base_ladder),
    )

    # 12. BREAK_DOUBLE_UNLOCK & COMPOUND_TWO_BUGS（雙重解鎖缺漏＋複合雙重錯誤）
    compound_pairs: list[tuple[str, str, Any]] = []
    for r_idx, rung in enumerate(rungs):
        if any(
            b["output"].get("type") == "COIL_RST" and b["output"].get("operand") in ("M20", "M102")
            for b in rung.get("outputs", [])
        ):
            ld_unlock = copy.deepcopy(base_ladder)
            cond = ld_unlock["rungs"][r_idx].get("condition")
            if cond and cond.get("type") == "SERIES":
                cond["children"] = [
                    ch for ch in cond["children"]
                    if not (ch.get("operand", "").startswith("Y"))
                ]
                add(
                    "BREAK_DOUBLE_UNLOCK",
                    f"第 R{rung['rungIndex']} 階梯清除過載鎖定時未串聯所有馬達停止條件（!Y1/!Y2/!Y3），導致 TH 一復歸即提早消音並解鎖 PB1/PB2（違反項次 拾）。",
                    copy.deepcopy(base_netlist),
                    ld_unlock,
                )
                compound_pairs.append(("unlock_plus_preset", "遺漏雙重解鎖條件且積算計時設定偏移", ld_unlock))

    for tag, desc, ld_base in compound_pairs:
        ld_c = copy.deepcopy(ld_base)
        for rung in ld_c["rungs"]:
            for br in rung.get("outputs", []):
                out = br.get("output", {})
                if out.get("type") == "COIL_TMR" and out.get("preset") == 100:
                    out["preset"] = 60
                    add(
                        "COMPOUND_TWO_BUGS",
                        f"雙重複合錯誤（{tag}）：{desc}，且積算計時器 {out['operand']} 誤設為 K60（6s）而非 K100（10s）。",
                        copy.deepcopy(base_netlist),
                        ld_c,
                    )
                    break

    # 再補跨層（PB1 NC↔NO 錯配 + 反相閃爍錯亂）雙重複合錯誤
    nl_pb1 = copy.deepcopy(base_netlist)
    for node in nl_pb1["nodes"]:
        if node.get("componentId") == "PB1" and node.get("type") == "CONTACT_PIN":
            node["contactType"] = "NC" if node.get("contactType") == "NO" else "NO"
    ld_flash = copy.deepcopy(base_ladder)
    for rung in ld_flash["rungs"]:
        for cn in walk_condition_nodes(rung.get("condition")):
            if cn.get("operand") == "M8013" and cn.get("type") == "CONTACT_NC":
                cn["type"] = "CONTACT_NO"
                add(
                    "COMPOUND_TWO_BUGS",
                    f"雙重複合錯誤：外部 PB1 接點極性與階梯圖不符，同時第 R{rung['rungIndex']} 階梯 M8013 反相閃爍接點寫反。",
                    nl_pb1,
                    ld_flash,
                )
                break

    return candidates


def run_node_batch_worker(
    batch_items: list[tuple[str, dict[str, Any]]],
    max_stl_hops: int,
) -> list[dict[str, Any]]:
    """啟動單一長駐 Node.js `--batch` 子程序處理一批變異，最大化 V8 JIT 吞吐。"""
    proc = subprocess.Popen(
        ["node", str(CLI_PATH), "--batch", "--max-stl-hops", str(max_stl_hops)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        cwd=str(REPO_ROOT),
    )
    assert proc.stdin is not None and proc.stdout is not None and proc.stderr is not None

    ndjson_in = "\n".join(
        json.dumps(
            {
                "mutationId": mid,
                "questionId": "01300-10802101",
                "netlist": item["netlist"],
                "ladder": item["ladder"],
            },
            ensure_ascii=False,
        )
        for mid, item in batch_items
    ) + "\n"

    stdout_text, stderr_text = proc.communicate(ndjson_in)
    if proc.returncode != 0:
        raise RuntimeError(
            f"Node batch CLI exited with {proc.returncode}: {stderr_text[:500]}"
        )

    results: list[dict[str, Any]] = []
    for line in stdout_text.splitlines():
        line = line.strip()
        if not line:
            continue
        results.append(json.loads(line))
    return results


def main() -> None:
    parser = argparse.ArgumentParser(
        description="LadderNet Phase 3 合成錯題資料集產生器（01300 第 1 題傳統＋步進 STL 雙種子）"
    )
    parser.add_argument("--target", type=int, default=550, help="目標產出之已驗證錯題筆數（預設 550）")
    parser.add_argument("--seed", type=int, default=42, help="隨機抽樣種子（預設 42，確保可重現）")
    parser.add_argument("--workers", type=int, default=4, help="並行 Node.js 批改子程序數（預設 4）")
    parser.add_argument("--max-stl-hops", type=int, default=2, help="core-slicer STL 最大展開跳數（預設 2）")
    parser.add_argument(
        "--output",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "q1_mutations.jsonl",
        help="完整合成錯題 JSONL 輸出路徑（已加入 .gitignore）",
    )
    parser.add_argument(
        "--sample-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "samples" / "sample_mutations.jsonl",
        help="精選入庫範例 JSONL 路徑",
    )
    parser.add_argument("--sample-count", type=int, default=15, help="精選範例筆數（預設 15）")
    parser.add_argument(
        "--stats-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "q1_mutations_stats.json",
        help="統計摘要 JSON 路徑",
    )
    args = parser.parse_args()

    t0 = time.perf_counter()
    rng = random.Random(args.seed)

    base_netlist = json.loads((Q1_DIR / "golden-netlist.json").read_text(encoding="utf-8"))
    base_trad = json.loads((Q1_DIR / "golden-ladder.json").read_text(encoding="utf-8"))
    base_stl = json.loads((Q1_DIR / "golden-ladder-stl.json").read_text(encoding="utf-8"))

    # 1. 建立傳統型與步進 STL 雙種子 × 6 組自由接線變體，展開全部系統性錯誤候選
    all_candidates: list[dict[str, Any]] = []
    for seed_type, base_ladder in [("traditional", base_trad), ("stl", base_stl)]:
        variants = build_free_wiring_variants(base_netlist, base_ladder)
        for vname, nl, ld, amap in variants:
            all_candidates.extend(make_candidate_mutations(seed_type, vname, nl, ld, amap))

    # 以固定 --seed 可重現洗牌，並優先確保各種錯誤家族與雙種子均勻抽樣
    by_bucket: dict[tuple[str, str], list[dict[str, Any]]] = collections.defaultdict(list)
    for c in all_candidates:
        by_bucket[(c["seedType"], c["mutationType"])].append(c)
    for bucket_items in by_bucket.values():
        rng.shuffle(bucket_items)

    # 輪詢式交錯排程（round-robin），確保所有錯誤類別與傳統／STL 均衡進入批改佇列
    interleaved: list[dict[str, Any]] = []
    bucket_keys = sorted(by_bucket.keys())
    rng.shuffle(bucket_keys)
    max_bucket_len = max(len(v) for v in by_bucket.values())
    for i in range(max_bucket_len):
        for bk in bucket_keys:
            if i < len(by_bucket[bk]):
                interleaved.append(by_bucket[bk][i])

    # 預留約 1.45 倍候選量抵銷少數未觸發失敗或指紋重複之變異
    eval_limit = min(len(interleaved), int(args.target * 1.45) + 40)
    selected = interleaved[:eval_limit]
    print(
        f"[ai-pipeline] 總候選變異數：{len(all_candidates)} | 本次排程實跑：{len(selected)} "
        f"| 目標驗證筆數：{args.target} | seed={args.seed} | workers={args.workers}",
        flush=True,
    )

    # 2. 切分批次並以多程序 Node.js `--batch` 並行執行真實 11 大項批改與切片
    indexed_items = [(f"m_{i:05d}", item) for i, item in enumerate(selected)]
    item_by_id = dict(indexed_items)

    workers = max(1, min(args.workers, len(indexed_items)))
    chunks: list[list[tuple[str, dict[str, Any]]]] = [[] for _ in range(workers)]
    for idx, pair in enumerate(indexed_items):
        chunks[idx % workers].append(pair)

    eval_results: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [
            pool.submit(run_node_batch_worker, chunk, args.max_stl_hops)
            for chunk in chunks
            if chunk
        ]
        for fut in concurrent.futures.as_completed(futures):
            eval_results.extend(fut.result())

    # 依原始排程順序還原以確保 100% 可重現
    eval_by_id = {r["mutationId"]: r for r in eval_results}

    verified_records: list[dict[str, Any]] = []
    seen_dedup_keys: set[tuple[str, str, str]] = set()
    passed_count = 0
    error_count = 0
    dup_count = 0

    for mid, _ in indexed_items:
        res = eval_by_id.get(mid)
        if res is None or not res.get("ok"):
            error_count += 1
            continue
        if res.get("passed") is True or res.get("failure") is None or res.get("slice") is None:
            passed_count += 1
            continue

        meta = item_by_id[mid]
        failure = res["failure"]
        debug_slice = res["slice"]
        dedup_key = (meta["seedType"], failure["failCode"], debug_slice["sliceHash"])
        if dedup_key in seen_dedup_keys:
            dup_count += 1
            continue
        seen_dedup_keys.add(dedup_key)

        rag_excerpt = lookup_rag_rule(failure["failCode"])
        prompt_messages = build_prompt_messages(failure, debug_slice, rag_excerpt)

        sample_num = len(verified_records) + 1
        verified_records.append(
            {
                "sampleId": f"q1_{sample_num:04d}",
                "questionId": res["questionId"],
                "seedType": meta["seedType"],
                "wiringVariant": meta["wiringVariant"],
                "mutationType": meta["mutationType"],
                "mutationGroundTruth": meta["mutationGroundTruth"],
                "gradeSummary": res["gradeSummary"],
                "failure": failure,
                "slice": debug_slice,
                "ragRuleExcerpt": rag_excerpt,
                "promptMessages": prompt_messages,
            }
        )
        if len(verified_records) >= args.target:
            break

    # 3. 寫出完整 JSONL、精選入庫範例 JSONL 與統計摘要
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as f:
        for rec in verified_records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    # 精選多樣性範例（盡量覆蓋每個 mutationType 與 traditional/stl 雙種子）
    curated: list[dict[str, Any]] = []
    used_ids: set[str] = set()
    for target_seed in ("traditional", "stl"):
        seen_types: set[str] = set()
        for rec in verified_records:
            if len(curated) >= args.sample_count:
                break
            if rec["seedType"] == target_seed and rec["mutationType"] not in seen_types:
                seen_types.add(rec["mutationType"])
                curated.append(rec)
                used_ids.add(rec["sampleId"])
    for rec in verified_records:
        if len(curated) >= args.sample_count:
            break
        if rec["sampleId"] not in used_ids:
            curated.append(rec)
            used_ids.add(rec["sampleId"])

    args.sample_out.parent.mkdir(parents=True, exist_ok=True)
    with args.sample_out.open("w", encoding="utf-8") as f:
        for rec in curated:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    seed_dist = collections.Counter(r["seedType"] for r in verified_records)
    mutation_dist = collections.Counter(r["mutationType"] for r in verified_records)
    variant_dist = collections.Counter(r["wiringVariant"] for r in verified_records)
    fail_code_dist = collections.Counter(r["failure"]["failCode"] for r in verified_records)
    avg_slice_ratio = (
        sum(len(r["slice"]["rungs"]) / max(1, r["slice"]["totalRungCount"]) for r in verified_records)
        / max(1, len(verified_records))
    )
    elapsed_s = round(time.perf_counter() - t0, 2)

    stats = {
        "questionId": "01300-10802101",
        "seed": args.seed,
        "target": args.target,
        "evaluated": len(selected),
        "verifiedSamples": len(verified_records),
        "filteredStillPassed": passed_count,
        "filteredDuplicate": dup_count,
        "cliErrors": error_count,
        "avgSliceRungRatio": round(avg_slice_ratio, 3),
        "elapsedSeconds": elapsed_s,
        "bySeedType": dict(seed_dist.most_common()),
        "byMutationType": dict(mutation_dist.most_common()),
        "byWiringVariant": dict(variant_dist.most_common()),
        "topFailCodes": dict(fail_code_dist.most_common(12)),
    }
    args.stats_out.parent.mkdir(parents=True, exist_ok=True)
    args.stats_out.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[ai-pipeline] 完成！產出 {len(verified_records)} 筆已驗證錯題（耗時 {elapsed_s}s，"
        f"平均切片保留比 {avg_slice_ratio * 100:.1f}%，略過仍通過 {passed_count} / 去重 {dup_count} / 錯誤 {error_count}）",
        flush=True,
    )
    print(f"[ai-pipeline] 種子分佈：{dict(seed_dist)}", flush=True)
    print(f"[ai-pipeline] 變異家族分佈：{dict(mutation_dist.most_common())}", flush=True)
    print(f"[ai-pipeline] 完整語料：{args.output}", flush=True)
    print(f"[ai-pipeline] 精選樣本：{args.sample_out}（{len(curated)} 筆）", flush=True)

    if len(verified_records) < min(500, args.target):
        sys.stderr.write(
            f"[ai-pipeline] 警告：已驗證樣本數 {len(verified_records)} 低於預期門檻！\n"
        )
        sys.exit(2)


if __name__ == "__main__":
    main()
