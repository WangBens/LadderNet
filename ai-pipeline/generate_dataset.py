#!/usr/bin/env python3
"""
LadderNet Phase M2 All-6-Question Deterministic Dataset Generator (Q1–Q6)

覆蓋台灣工業配線乙級（01300）第一站第 1–6 題（含步進 STL 與可用傳統種子、Q2 HMI、Q6 PNP/NPN 雙極性）：
1. 每題專屬高頻考場錯因變異 + 通用變異 + 修正前後雙快照（[STATE-DIFF]）
2. 防幻覺邊界紀錄（缺漏切片／詢問不存在元件或非法八進位）
3. 自由模擬提問紀錄（FREE_SIM 即時物理量 [LIVE] + 緊湊 PLC-DSL）

全程透過 `node ai-pipeline/evaluate.mjs --batch` 直接呼叫 M1 的 `buildTutorContext()`
與 `computeTutorStateDiff()`，確保訓練資料與前端推論 100% 同源零偏差。
純 Python 3 標準庫實作（無須額外 pip 安裝）。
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
CLI_PATH = REPO_ROOT / "ai-pipeline" / "evaluate.mjs"
QUESTIONS_DIR = REPO_ROOT / "data" / "questions"

ALL_QUESTIONS = ("q1", "q2", "q3", "q4", "q5", "q6")


# ---------------------------------------------------------------------------
# Generic AST & Netlist Manipulation Helpers
# ---------------------------------------------------------------------------

def walk_condition_nodes(node: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not node:
        return []
    out = [node]
    if node.get("type") in ("SERIES", "PARALLEL"):
        for ch in node.get("children", []):
            out.extend(walk_condition_nodes(ch))
    return out


def flip_contact_type(netlist: dict[str, Any], component_id: str) -> bool:
    flipped = False
    for node in netlist["nodes"]:
        if node.get("componentId") == component_id and node.get("type") == "CONTACT_PIN":
            if node.get("contactType") == "NO":
                node["contactType"] = "NC"
                flipped = True
            elif node.get("contactType") == "NC":
                node["contactType"] = "NO"
                flipped = True
    return flipped


def replace_operand_everywhere(ladder: dict[str, Any], old_op: str, new_op: str) -> bool:
    changed = False
    for rung in ladder["rungs"]:
        for cn in walk_condition_nodes(rung.get("condition")):
            if cn.get("operand") == old_op:
                cn["operand"] = new_op
                changed = True
        for br in rung.get("outputs", []):
            for cn in walk_condition_nodes(br.get("condition")):
                if cn.get("operand") == old_op:
                    cn["operand"] = new_op
                    changed = True
            out = br.get("output", {})
            for key in ("operand", "start", "end", "s", "d", "s1", "s2"):
                if out.get(key) == old_op:
                    out[key] = new_op
                    changed = True
    return changed


def append_double_coil_rung(ladder: dict[str, Any], y_addr: str, desc: str) -> dict[str, Any]:
    ld = copy.deepcopy(ladder)
    next_idx = max((r["rungIndex"] for r in ld["rungs"]), default=-1) + 1
    ld["rungs"].append(
        {
            "rungIndex": next_idx,
            "comment": f"主母線重複輸出 OUT {y_addr}（雙線圈後蓋前覆寫 {desc}）",
            "condition": {"type": "CONTACT_NO", "operand": "M99"},
            "outputs": [{"output": {"type": "COIL_OUT", "operand": y_addr}}],
        }
    )
    return ld


def add_generic_ladder_mutations(
    out_list: list[dict[str, Any]],
    question_key: str,
    seed_type: str,
    wiring_variant: str,
    base_nl: dict[str, Any],
    base_ld: dict[str, Any],
    base_hmi: dict[str, Any] | None,
    q6_polarity: str | None,
    max_flips: int = 8,
    max_timers: int = 6,
) -> None:
    """為任意題目產生精準之接點極性翻轉與計時器設定值偏差（均附帶正確修正後 after 供 STATE-DIFF）。"""
    flip_added = 0
    for r_idx, rung in enumerate(base_ld["rungs"]):
        if flip_added >= max_flips:
            break
        cns = walk_condition_nodes(rung.get("condition"))
        for br in rung.get("outputs", []):
            cns.extend(walk_condition_nodes(br.get("condition")))
        contact_positions = [
            i for i, cn in enumerate(cns)
            if cn.get("type") in ("CONTACT_NO", "CONTACT_NC")
            and cn.get("operand") not in ("M8000", "M8002")
        ]
        if not contact_positions:
            continue
        pos = contact_positions[0]
        ld = copy.deepcopy(base_ld)
        tr = ld["rungs"][r_idx]
        all_cn = walk_condition_nodes(tr.get("condition"))
        for br in tr.get("outputs", []):
            all_cn.extend(walk_condition_nodes(br.get("condition")))
        target = all_cn[pos]
        old_t = target["type"]
        new_t = "CONTACT_NC" if old_t == "CONTACT_NO" else "CONTACT_NO"
        target["type"] = new_t
        op = target.get("operand", "?")
        out_list.append(
            {
                "questionKey": question_key,
                "seedType": seed_type,
                "wiringVariant": wiring_variant,
                "q6PlcInputType": q6_polarity,
                "mutationType": f"{question_key.upper()}_FLIP_CONTACT_POLARITY",
                "mutationGroundTruth": (
                    f"第 R{tr['rungIndex']} 階梯接點 {op} 誤由"
                    f"{'常開 a 接點' if old_t == 'CONTACT_NO' else '常閉 b 接點'}寫成"
                    f"{'常閉 b 接點' if new_t == 'CONTACT_NC' else '常開 a 接點'}。"
                ),
                "netlist": copy.deepcopy(base_nl),
                "ladder": ld,
                "hmiConfig": copy.deepcopy(base_hmi),
                "after": {
                    "netlist": copy.deepcopy(base_nl),
                    "ladder": copy.deepcopy(base_ld),
                    "hmiConfig": copy.deepcopy(base_hmi),
                    "q6PlcInputType": q6_polarity,
                },
            }
        )
        flip_added += 1

    timer_added = 0
    for r_idx, rung in enumerate(base_ld["rungs"]):
        if timer_added >= max_timers:
            break
        for b_idx, br in enumerate(rung.get("outputs", [])):
            out = br.get("output", {})
            if out.get("type") == "COIL_TMR" and isinstance(out.get("preset"), int) and out["preset"] >= 20:
                orig_k = out["preset"]
                new_k = max(2, orig_k // 5)
                if new_k == orig_k:
                    continue
                ld = copy.deepcopy(base_ld)
                ld["rungs"][r_idx]["outputs"][b_idx]["output"]["preset"] = new_k
                out_list.append(
                    {
                        "questionKey": question_key,
                        "seedType": seed_type,
                        "wiringVariant": wiring_variant,
                        "q6PlcInputType": q6_polarity,
                        "mutationType": f"{question_key.upper()}_WRONG_TIMER_PRESET",
                        "mutationGroundTruth": (
                            f"第 R{rung['rungIndex']} 階梯計時器 {out['operand']} 設定值誤將 K{orig_k} 寫成 K{new_k}，導致延時過短。"
                        ),
                        "netlist": copy.deepcopy(base_nl),
                        "ladder": ld,
                        "hmiConfig": copy.deepcopy(base_hmi),
                        "after": {
                            "netlist": copy.deepcopy(base_nl),
                            "ladder": copy.deepcopy(base_ld),
                            "hmiConfig": copy.deepcopy(base_hmi),
                            "q6PlcInputType": q6_polarity,
                        },
                    }
                )
                timer_added += 1
                break


# ---------------------------------------------------------------------------
# Question-Specific Mutation Builders (Q1 – Q6)
# ---------------------------------------------------------------------------

def build_q1_mutations() -> list[dict[str, Any]]:
    qdir = QUESTIONS_DIR / "q1"
    base_nl = json.loads((qdir / "golden-netlist.json").read_text(encoding="utf-8"))
    base_trad = json.loads((qdir / "golden-ladder.json").read_text(encoding="utf-8"))
    base_stl = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
    cands: list[dict[str, Any]] = []

    def emit(seed: str, mtype: str, gt: str, nl: dict[str, Any], ld: dict[str, Any], after_nl=None, after_ld=None, variant="default"):
        cands.append({
            "questionKey": "q1",
            "seedType": seed,
            "wiringVariant": variant,
            "q6PlcInputType": None,
            "mutationType": mtype,
            "mutationGroundTruth": gt,
            "netlist": nl,
            "ladder": ld,
            "hmiConfig": None,
            "after": {
                "netlist": after_nl if after_nl is not None else copy.deepcopy(base_nl),
                "ladder": after_ld if after_ld is not None else copy.deepcopy(base_stl if seed == "stl" else base_trad),
                "hmiConfig": None,
            },
        })

    for seed, base_ld in (("stl", base_stl), ("traditional", base_trad)):
        # 1. §4.1 PL1–PL3 繞過 MC 常開輔點由 PLC 直驅
        for lamp, mc, e1, e2, y_id, pl_id in (
            ("PL1", "MC1", "e_y11_mc1a", "e_mc1a_pl1", "plc_y11", "pl1_a"),
            ("PL2", "MC2", "e_y12_mc2a", "e_mc2a_pl2", "plc_y12", "pl2_a"),
            ("PL3", "MC3", "e_y13_mc3a", "e_mc3a_pl3", "plc_y13", "pl3_a"),
        ):
            nl = copy.deepcopy(base_nl)
            nl["edges"] = [e for e in nl["edges"] if e["id"] not in (e1, e2)]
            nl["edges"].append({"id": f"e_bad_{lamp.lower()}", "from": y_id, "to": pl_id, "wireColor": "AC_YELLOW"})
            emit(
                seed,
                "Q1_PL_DIRECT_PLC_DRIVE",
                f"外部接線將 {lamp} 直接連至 PLC 輸出端而跳過 {mc} 常開輔助接點，違反官方 §4.1 規定。",
                nl,
                copy.deepcopy(base_ld),
            )

        # 2. §4.4 漏安全電驛 SR（PB6 直連 PLC）
        nl_sr = copy.deepcopy(base_nl)
        nl_sr["nodes"].extend([
            {"id": "pb6_dir_a", "type": "CONTACT_PIN", "componentId": "PB6", "contactType": "NC", "contactIndex": 0, "pin": "A"},
            {"id": "pb6_dir_b", "type": "CONTACT_PIN", "componentId": "PB6", "contactType": "NC", "contactIndex": 0, "pin": "B"},
        ])
        nl_sr["edges"] = [e for e in nl_sr["edges"] if e["id"] != "e_x6_sr"]
        nl_sr["edges"].extend([
            {"id": "e_bad_pb6_1", "from": "pwr_24v", "to": "pb6_dir_a", "wireColor": "DC_BLUE"},
            {"id": "e_bad_pb6_2", "from": "pb6_dir_b", "to": "plc_x6", "wireColor": "DC_BLUE"},
        ])
        emit(
            seed,
            "Q1_MISSING_SR_OR_CB_FAULT",
            "緊急停止按鈕 PB6 跳過安全電驛模組 SR 直接接入 PLC X6，違反 §4.4 並喪失雙通道安全監控。",
            nl_sr,
            copy.deepcopy(base_ld),
        )

        # 3. §4.2 TH1–TH3 誤接常開 NO
        for th in ("TH1", "TH2", "TH3"):
            nl_th = copy.deepcopy(base_nl)
            if flip_contact_type(nl_th, th):
                emit(
                    seed,
                    "Q1_TH_WIRED_NO",
                    f"外部積熱電驛 {th} 誤接常開 a 接點（NO）而非 1b 常閉接點（NC），違反 §4.2 斷線保護並造成跨層邏輯反轉。",
                    nl_th,
                    copy.deepcopy(base_ld),
                )

        # 4. 急停誤清積算計時器 T250–T254
        for r_idx, rung in enumerate(base_ld["rungs"]):
            is_emo = (seed == "stl" and rung.get("stlState") == "S81") or (
                seed == "traditional" and rung.get("rungIndex") == 0
            )
            if is_emo:
                ld_emo = copy.deepcopy(base_ld)
                ld_emo["rungs"][r_idx]["outputs"].append(
                    {"output": {"type": "COIL_ZRST", "start": "T250", "end": "T254"}}
                )
                emit(
                    seed,
                    "Q1_EMO_WIPE_ACCUM_TIMERS",
                    f"急停處理階梯 R{rung['rungIndex']} 誤執行 ZRST T250 T254 清除積算計時器，導致解除急停後無法延續剩餘計時。",
                    copy.deepcopy(base_nl),
                    ld_emo,
                )
                break

        # 5. 分級清料漏段（TH1 跳脫誤全停）
        for r_idx, rung in enumerate(base_ld["rungs"]):
            has_s32 = any(
                b["output"].get("type") == "COIL_SET" and b["output"].get("operand") in ("M2", "S32")
                for b in rung.get("outputs", [])
            )
            has_x11 = any(cn.get("operand") == "X11" for cn in walk_condition_nodes(rung.get("condition")))
            if has_s32 and has_x11:
                ld_clr = copy.deepcopy(base_ld)
                ld_clr["rungs"][r_idx]["outputs"] = [
                    {"output": {"type": "COIL_SET", "operand": "S20"}}
                    if seed == "stl"
                    else {"output": {"type": "COIL_ZRST", "start": "M0", "end": "M10"}}
                ]
                emit(
                    seed,
                    "Q1_BREAK_STAGED_CLEARING",
                    f"第 R{rung['rungIndex']} 階梯於 TH1 跳脫時誤改為立即全停，遺漏 M2/M3 後續分級清料階段。",
                    copy.deepcopy(base_nl),
                    ld_clr,
                )
                break

        # 6. 複合雙錯（TH1 NO + 急停清計時器，after 僅修好外部 TH1 供 PARTIAL STATE-DIFF！）
        nl_comp = copy.deepcopy(base_nl)
        flip_contact_type(nl_comp, "TH1")
        ld_comp = copy.deepcopy(base_ld)
        for r_idx, rung in enumerate(ld_comp["rungs"]):
            if (seed == "stl" and rung.get("stlState") == "S81") or (seed == "traditional" and rung.get("rungIndex") == 0):
                ld_comp["rungs"][r_idx]["outputs"].append(
                    {"output": {"type": "COIL_ZRST", "start": "T250", "end": "T254"}}
                )
                break
        emit(
            seed,
            "COMPOUND_Q1_TH_AND_EMO_TIMER",
            "複合雙重錯誤：外部 TH1 誤接常開 NO 且急停階梯誤清積算計時器 T250–T254。",
            nl_comp,
            ld_comp,
            after_nl=copy.deepcopy(base_nl),
            after_ld=copy.deepcopy(ld_comp),
        )

        # 7. 主母線雙線圈覆蓋
        emit(
            seed,
            "Q1_DOUBLE_COIL_OVERRIDE",
            "程式尾端重複輸出 OUT Y1（MC1），造成雙線圈後蓋前覆寫。",
            copy.deepcopy(base_nl),
            append_double_coil_rung(base_ld, "Y1", "MC1"),
        )

        add_generic_ladder_mutations(cands, "q1", seed, "default", base_nl, base_ld, None, None, max_flips=5, max_timers=4)

    return cands


def build_q2_mutations() -> list[dict[str, Any]]:
    qdir = QUESTIONS_DIR / "q2"
    base_nl = json.loads((qdir / "golden-netlist.json").read_text(encoding="utf-8"))
    base_hmi = json.loads((qdir / "golden-hmi.json").read_text(encoding="utf-8"))
    base_stl = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
    base_trad = json.loads((qdir / "golden-ladder.json").read_text(encoding="utf-8"))
    cands: list[dict[str, Any]] = []

    def emit(seed: str, mtype: str, gt: str, nl, ld, hmi, after_nl=None, after_ld=None, after_hmi=None):
        cands.append({
            "questionKey": "q2",
            "seedType": seed,
            "wiringVariant": "default",
            "q6PlcInputType": None,
            "mutationType": mtype,
            "mutationGroundTruth": gt,
            "netlist": nl,
            "ladder": ld,
            "hmiConfig": hmi,
            "after": {
                "netlist": after_nl if after_nl is not None else copy.deepcopy(base_nl),
                "ladder": after_ld if after_ld is not None else copy.deepcopy(base_stl if seed == "stl" else base_trad),
                "hmiConfig": after_hmi if after_hmi is not None else copy.deepcopy(base_hmi),
            },
        })

    for seed, base_ld in (("stl", base_stl), ("traditional", base_trad)):
        # 1. HMI 按鈕 PB1/PB2 誤綁實體 X
        for target_sw, bad_x in (("PB1", "X0"), ("PB2", "X1")):
            hmi_bad = copy.deepcopy(base_hmi)
            for el in hmi_bad["elements"]:
                if el.get("kind") == "BIT_SWITCH" and el.get("targetId") == target_sw:
                    el["device"] = bad_x
            emit(
                seed,
                "Q2_HMI_SWITCH_BOUND_TO_X",
                f"7 吋 HMI 按鈕 {target_sw} 違規綁定實體輸入點 {bad_x}（HMI 按鈕僅能寫入內部輔助繼電器 M 區）。",
                copy.deepcopy(base_nl),
                copy.deepcopy(base_ld),
                hmi_bad,
            )

        # 2. HMI 指示燈紅綠配色反置
        hmi_col = copy.deepcopy(base_hmi)
        for el in hmi_col["elements"]:
            if el.get("kind") == "BIT_LAMP" and el.get("targetId") in ("PL1", "PL2"):
                el["offColor"] = "RED"
                el["onColor"] = "GREEN"
        emit(
            seed,
            "Q2_HMI_COLOR_INVERTED",
            "7 吋 HMI 指示燈 PL1/PL2 配色反置（誤設為未動作紅、動作綠，違反官方未動作綠／動作紅規範）。",
            copy.deepcopy(base_nl),
            copy.deepcopy(base_ld),
            hmi_col,
        )

        # 3. 單機過載未自動換機（STL S21/S23 移除 TH 跳脫換機分支）
        if seed == "stl":
            ld_swap = copy.deepcopy(base_ld)
            for rung in ld_swap["rungs"]:
                if rung.get("stlState") == "S21":
                    rung["outputs"] = [
                        b for b in rung["outputs"]
                        if not (b["output"].get("type") == "COIL_SET" and b["output"].get("operand") == "S23")
                    ]
                    emit(
                        seed,
                        "Q2_SINGLE_OL_NO_SWAP",
                        "自動交替運轉步進 S21 移除 TH1 跳脫立即切換 #2 泵（SET S23）分支，導致單機過載無法自動換機。",
                        copy.deepcopy(base_nl),
                        ld_swap,
                        copy.deepcopy(base_hmi),
                    )
                    break

            # 4. 雙機過載 BZ 誤於 10 秒自動停響（將 S102 加上 T101 自動切到 S103）
            ld_dual = copy.deepcopy(base_ld)
            for rung in ld_dual["rungs"]:
                if rung.get("stlState") == "S102":
                    rung["outputs"].append({"output": {"type": "COIL_TMR", "operand": "T102", "preset": 100}})
                    rung["outputs"].append({
                        "condition": {"type": "CONTACT_NO", "operand": "T102"},
                        "output": {"type": "COIL_SET", "operand": "S103"},
                    })
                    emit(
                        seed,
                        "Q2_DUAL_OL_BZ_AUTOSTOP_10S",
                        "雙機過載步進 S102 誤加入 10 秒計時器自動轉至消音狀態 S103，違反雙機過載 BZ 須持續響至按 PB1 消音規定。",
                        copy.deepcopy(base_nl),
                        ld_dual,
                        copy.deepcopy(base_hmi),
                    )
                    break

        # 5. 漏做 §7.4 CB1/CB2 輸出確認或未運轉 TH 鎖定
        for target_r, mdesc in ((5, "§7.4(2) 未運轉電動機 TH 跳脫鎖定"), (6, "§7.4(1) CB1/CB2 輸出確認濾波監測")):
            if target_r < len(base_ld["rungs"]):
                ld_oc = copy.deepcopy(base_ld)
                ld_oc["rungs"][target_r]["condition"] = {"type": "CONTACT_NO", "operand": "M999"}
                emit(
                    seed,
                    "Q2_MISSING_OUTPUT_CONFIRM_OR_UNRUNNING_TH",
                    f"第 R{target_r} 階梯失效，遺漏 {mdesc}，違反官方 §7.4 強制鎖定規定。",
                    copy.deepcopy(base_nl),
                    ld_oc,
                    copy.deepcopy(base_hmi),
                )

        # 6. TH1 / TH2 / EMS 誤接 NO（§7.3）
        for comp in ("TH1", "TH2", "EMS"):
            nl_nc = copy.deepcopy(base_nl)
            if flip_contact_type(nl_nc, comp):
                emit(
                    seed,
                    "Q2_SAFETY_WIRED_NO",
                    f"外部安全接點 {comp} 誤接為常開 NO 而非 1b NC，違反 §7.3 Fail-Safe 規定。",
                    nl_nc,
                    copy.deepcopy(base_ld),
                    copy.deepcopy(base_hmi),
                )

        # 7. 複合雙錯（HMI 配色反置 + TH1 NO，after 先修好 HMI 配色留下 TH1 NO 供 PARTIAL STATE-DIFF）
        nl_comp = copy.deepcopy(base_nl)
        flip_contact_type(nl_comp, "TH1")
        emit(
            seed,
            "COMPOUND_Q2_HMI_AND_TH1",
            "複合雙重錯誤：HMI PL1/PL2 紅綠配色反置，且外部 TH1 誤接常開 NO。",
            nl_comp,
            copy.deepcopy(base_ld),
            copy.deepcopy(hmi_col),
            after_nl=copy.deepcopy(nl_comp),
            after_ld=copy.deepcopy(base_ld),
            after_hmi=copy.deepcopy(base_hmi),
        )

        emit(
            seed,
            "Q2_DOUBLE_COIL_OVERRIDE",
            "主母線尾端重複輸出 OUT Y1（MC1），造成雙線圈覆蓋。",
            copy.deepcopy(base_nl),
            append_double_coil_rung(base_ld, "Y1", "MC1"),
            copy.deepcopy(base_hmi),
        )

        add_generic_ladder_mutations(cands, "q2", seed, "default", base_nl, base_ld, base_hmi, None, max_flips=4, max_timers=3)

    return cands


def build_q3_mutations() -> list[dict[str, Any]]:
    qdir = QUESTIONS_DIR / "q3"
    base_nl = json.loads((qdir / "golden-netlist.json").read_text(encoding="utf-8"))
    base_hmi = json.loads((qdir / "builtin-hmi.json").read_text(encoding="utf-8"))
    base_stl = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
    cands: list[dict[str, Any]] = []

    def emit(mtype: str, gt: str, nl, ld, after_nl=None, after_ld=None):
        cands.append({
            "questionKey": "q3",
            "seedType": "stl",
            "wiringVariant": "default",
            "q6PlcInputType": None,
            "mutationType": mtype,
            "mutationGroundTruth": gt,
            "netlist": nl,
            "ladder": ld,
            "hmiConfig": copy.deepcopy(base_hmi),
            "after": {
                "netlist": after_nl if after_nl is not None else copy.deepcopy(base_nl),
                "ladder": after_ld if after_ld is not None else copy.deepcopy(base_stl),
                "hmiConfig": copy.deepcopy(base_hmi),
            },
        })

    # 1. OPC (CN1-7) / SG (CN1-24) 斷線
    for edge_id, desc in (
        ("e_24v_opc", "伺服驅動器 CN1-7 (OPC) 脈波光耦 24V 上拉電源未接線，導致 PLC 發脈波但滑台完全不動。"),
        ("e_0v_sg", "伺服驅動器 CN1-24 (SG) 訊號地 0V 未接線，導致 SON 無法激磁且 RDY 恆為 OFF。"),
    ):
        nl = copy.deepcopy(base_nl)
        nl["edges"] = [e for e in nl["edges"] if e["id"] != edge_id]
        emit("Q3_SERVO_OPC_OR_SG_OPEN", desc, nl, copy.deepcopy(base_stl))

    # 2. LSL/LSR 誤接 Dark-ON NO（拔 L→V+）或 DOG 誤接 Light-ON NC（加 L→V+）
    for edge_id, sensor in (("e_24v_lsl_l", "LSL 左極限"), ("e_24v_lsr_l", "LSR 右極限")):
        nl = copy.deepcopy(base_nl)
        nl["edges"] = [e for e in nl["edges"] if e["id"] != edge_id]
        emit(
            "Q3_LIMIT_OR_DOG_MODE_WRONG",
            f"光電開關 {sensor} 漏接模式腳 L 至 +24V，誤為 Dark-ON 常開而非官方 §9.2 要求之 Light-ON 常閉 (NC)。",
            nl,
            copy.deepcopy(base_stl),
        )
    nl_dog = copy.deepcopy(base_nl)
    nl_dog["edges"].append({"id": "e_bad_dog_l", "from": "dog_vpos", "to": "dog_l", "wireColor": "DC_BLUE"})
    emit(
        "Q3_LIMIT_OR_DOG_MODE_WRONG",
        "原點光電 DOG 誤將模式腳 L 跨接至 +24V 變成 Light-ON NC（官方要求 L 腳懸空採 Dark-ON NO）。",
        nl_dog,
        copy.deepcopy(base_stl),
    )

    # 3. MPG X5 衝突（§9.4）
    nl_x5 = copy.deepcopy(base_nl)
    if not any(n.get("id") == "plc_x5" for n in nl_x5["nodes"]):
        nl_x5["nodes"].append({"id": "plc_x5", "type": "PLC_IN", "address": "X5"})
    nl_x5["edges"].append({"id": "e_bad_x5_conflict", "from": "ems_b", "to": "plc_x5", "wireColor": "DC_BLUE"})
    emit(
        "Q3_MPG_X5_CONFLICT",
        "外部接線違規佔用 PLC 輸入端子 X5，與手搖輪 C253 保留端子衝突（違反 §9.4）。",
        nl_x5,
        copy.deepcopy(base_stl),
    )

    # 4. DDIV 餘數覆寫相鄰暫存器（將 R6/R7 的 DDIV 目的暫存器移位撞上 D108/D109）
    for r_idx in (6, 7):
        ld_div = copy.deepcopy(base_stl)
        mutated = False
        for br in ld_div["rungs"][r_idx].get("outputs", []):
            out = br.get("output", {})
            if out.get("type") == "COIL_MATH" and out.get("op") == "DIV" and out.get("is32Bit"):
                out["d"] = "D106"  # 32-bit DDIV 商佔 D106/D107，餘數直接覆寫 D108/D109！
                mutated = True
                break
        if mutated:
            emit(
                "Q3_DDIV_ADJACENT_REG_CLOBBER",
                f"第 R{r_idx} 階梯 32 位元 DDIV 指令目的暫存器誤設為 D106，導致高 32 位元餘數覆寫相鄰的 D108/D109 顯示與模式暫存器。",
                copy.deepcopy(base_nl),
                ld_div,
            )

    # 5. M8029 跨步進定位完成旗標殘留／誤用
    for r_idx, rung in enumerate(base_stl["rungs"]):
        cns = walk_condition_nodes(rung.get("condition"))
        for br in rung.get("outputs", []):
            cns.extend(walk_condition_nodes(br.get("condition")))
        if any(cn.get("operand") == "M8029" for cn in cns):
            ld_m = copy.deepcopy(base_stl)
            tr = ld_m["rungs"][r_idx]
            all_cn = walk_condition_nodes(tr.get("condition"))
            for br in tr.get("outputs", []):
                all_cn.extend(walk_condition_nodes(br.get("condition")))
            for cn in all_cn:
                if cn.get("operand") == "M8029":
                    cn["type"] = "CONTACT_NC" if cn["type"] == "CONTACT_NO" else "CONTACT_NO"
                    break
            emit(
                "Q3_M8029_CROSS_STEP_RESIDUE",
                f"第 R{rung['rungIndex']} 階梯定位完成旗標 M8029 接點條件誤寫，造成步進未等定位脈波結束即提前跳步或殘留誤觸發。",
                copy.deepcopy(base_nl),
                ld_m,
            )
            break

    # 6. 送電／EMS 5 秒延遲激磁縮短為 1 秒
    ld_5s = copy.deepcopy(base_stl)
    for rung in ld_5s["rungs"]:
        if rung.get("stlState") == "S1":
            for br in rung["outputs"]:
                if br["output"].get("type") == "COIL_TMR" and br["output"].get("preset") == 50:
                    br["output"]["preset"] = 10
                    emit(
                        "Q3_DELAY_5S_TAMPERED",
                        "步進 S1 送電與急停解除延遲計時器 T1 誤設為 K10（1 秒）而非官方要求 K50（5 秒）。",
                        copy.deepcopy(base_nl),
                        ld_5s,
                    )
                    break

    # 7. 複合雙錯（LSL Dark-ON + 送電延遲 1s，after 修好 LSL 留下 1s 延遲）
    nl_c = copy.deepcopy(base_nl)
    nl_c["edges"] = [e for e in nl_c["edges"] if e["id"] != "e_24v_lsl_l"]
    emit(
        "COMPOUND_Q3_LIMIT_AND_DELAY",
        "複合雙重錯誤：左極限 LSL 漏接 L→V+（非 Light-ON NC），且送電延遲計時器 T1 誤設為 1 秒。",
        nl_c,
        copy.deepcopy(ld_5s),
        after_nl=copy.deepcopy(base_nl),
        after_ld=copy.deepcopy(ld_5s),
    )

    add_generic_ladder_mutations(cands, "q3", "stl", "default", base_nl, base_stl, base_hmi, None, max_flips=6, max_timers=4)
    return cands


def build_q4_mutations() -> list[dict[str, Any]]:
    qdir = QUESTIONS_DIR / "q4"
    base_nl = json.loads((qdir / "golden-netlist.json").read_text(encoding="utf-8"))
    base_hmi = json.loads((qdir / "builtin-hmi.json").read_text(encoding="utf-8"))
    base_stl = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
    cands: list[dict[str, Any]] = []

    def emit(mtype: str, gt: str, nl, ld, after_nl=None, after_ld=None):
        cands.append({
            "questionKey": "q4",
            "seedType": "stl",
            "wiringVariant": "default",
            "q6PlcInputType": None,
            "mutationType": mtype,
            "mutationGroundTruth": gt,
            "netlist": nl,
            "ladder": ld,
            "hmiConfig": copy.deepcopy(base_hmi),
            "after": {
                "netlist": after_nl if after_nl is not None else copy.deepcopy(base_nl),
                "ladder": after_ld if after_ld is not None else copy.deepcopy(base_stl),
                "hmiConfig": copy.deepcopy(base_hmi),
            },
        })

    # 1. FBs-1HLC5 缺電或 RS-485 D+/D- 反接
    nl_pwr = copy.deepcopy(base_nl)
    nl_pwr["edges"] = [e for e in nl_pwr["edges"] if e["id"] != "e_psu_lc_p"]
    emit(
        "Q4_LOADCELL_POWER_OR_RS485_REVERSED",
        "秤重模組 FBs-1HLC5 漏接外掛 PSU DC 24V+ 供電，導致 RS-485 無法讀回重量值。",
        nl_pwr,
        copy.deepcopy(base_stl),
    )

    nl_485 = copy.deepcopy(base_nl)
    for e in nl_485["edges"]:
        if e["id"] == "e_rs485_dp":
            e["to"] = "lc_dn"
        elif e["id"] == "e_rs485_dn":
            e["to"] = "lc_dp"
    emit(
        "Q4_LOADCELL_POWER_OR_RS485_REVERSED",
        "PLC CH2 與 FBs-1HLC5 之間的 RS-485 差動訊號線 D+ 與 D- 極性接反，導致 Modbus ADPRW 通訊失敗。",
        nl_485,
        copy.deepcopy(base_stl),
    )

    # 2. DSW 非連續 X 接線
    nl_dsw = copy.deepcopy(base_nl)
    if not any(n.get("id") == "plc_x20" for n in nl_dsw["nodes"]):
        nl_dsw["nodes"].append({"id": "plc_x20", "type": "PLC_IN", "address": "X20"})
    for e in nl_dsw["edges"]:
        if e["id"] == "e_dsw_b8":
            e["to"] = "plc_x20"
    emit(
        "Q4_DSW_NON_CONTIGUOUS_X",
        "4 位 BCD 指撥開關 DSW 最高位元（8）誤接至非連續輸入點 X20（應為連續 4 點 X14–X17），導致 DSW 讀值錯亂。",
        nl_dsw,
        copy.deepcopy(base_stl),
    )

    # 3. LT1–LT3 四段補償率寫錯
    for r_idx in range(16, min(21, len(base_stl["rungs"]))):
        ld_comp = copy.deepcopy(base_stl)
        changed = False
        for br in ld_comp["rungs"][r_idx].get("outputs", []):
            out = br.get("output", {})
            if out.get("type") == "COIL_MOV" and out.get("d") == "D10" and out.get("s") in ("K20", "K12", "K6"):
                old_s = out["s"]
                out["s"] = "K10" if old_s != "K10" else "K15"
                changed = True
                emit(
                    "Q4_LT_COMPENSATION_WRONG",
                    f"第 R{r_idx} 階梯料位補償率 D10 誤由 {old_s} 寫成 {out['s']}，導致切斷值 D1 計算不符四段補償（20%/12%/6%/0%）規定。",
                    copy.deepcopy(base_nl),
                    ld_comp,
                )
                break
        if changed:
            break

    # 4. LS-G (COS5 / X5) 閘門未關妥互鎖遺漏（移除手動 S22 / 自動下料階梯中的常閉 /X5 互鎖接點）
    ld_lsg = copy.deepcopy(base_stl)
    removed_lsg_rungs: list[int] = []
    for r_idx, rung in enumerate(ld_lsg["rungs"]):
        if r_idx < 30:
            continue
        cond = rung.get("condition")
        if cond and cond.get("type") == "SERIES":
            before = len(cond["children"])
            cond["children"] = [
                ch for ch in cond["children"]
                if not (ch.get("operand") == "X5" and ch.get("type") == "CONTACT_NC")
            ]
            if len(cond["children"]) < before and len(cond["children"]) > 0:
                removed_lsg_rungs.append(rung["rungIndex"])
        for br in rung.get("outputs", []):
            bcond = br.get("condition")
            if bcond and bcond.get("type") == "SERIES":
                before = len(bcond["children"])
                bcond["children"] = [
                    ch for ch in bcond["children"]
                    if not (ch.get("operand") == "X5" and ch.get("type") == "CONTACT_NC")
                ]
                if len(bcond["children"]) < before and len(bcond["children"]) > 0:
                    if rung["rungIndex"] not in removed_lsg_rungs:
                        removed_lsg_rungs.append(rung["rungIndex"])
    if removed_lsg_rungs:
        rung_str = "、".join(f"R{r}" for r in removed_lsg_rungs[:3])
        emit(
            "Q4_LSG_INTERLOCK_MISSING",
            f"第 {rung_str} 階梯遺漏出料閘門限位 LS-G（/X5）常閉互鎖條件，導致閘門未關妥時仍允許啟動下料（違反 §2.4）。",
            copy.deepcopy(base_nl),
            ld_lsg,
        )
    else:
        nl_lsg = copy.deepcopy(base_nl)
        flip_contact_type(nl_lsg, "COS5")
        emit(
            "Q4_LSG_INTERLOCK_MISSING",
            "出料閘門限位開關 COS5 (LS-G) 外部接點極性反接，破壞 §2.4 閘門未關妥封鎖下料互鎖。",
            nl_lsg,
            copy.deepcopy(base_stl),
        )

    # 5. RTC 斷電 5 秒日秒數換算寫錯（R0 K3600 誤寫為 K600 或 R2 門檻誤寫）
    ld_rtc = copy.deepcopy(base_stl)
    for br in ld_rtc["rungs"][0].get("outputs", []):
        out = br.get("output", {})
        if out.get("type") == "COIL_MATH" and out.get("s2") == "K3600":
            out["s2"] = "K600"
            emit(
                "Q4_RTC_OUTAGE_CALC_ERROR",
                "第 R0 階梯內部即時鐘日秒數換算將小時係數 K3600 誤寫為 K600，導致跨小時斷電 ≤5s / >5s 秒數計算錯誤。",
                copy.deepcopy(base_nl),
                ld_rtc,
            )
            break

    # 6. PB4(EMS) / TH 誤接 NO（§2.2）
    for comp in ("PB4", "TH"):
        nl_nc = copy.deepcopy(base_nl)
        if flip_contact_type(nl_nc, comp):
            emit(
                "Q4_SAFETY_WIRED_NO",
                f"保護開關 {comp} 外部誤接為常開 NO 而非 1b 常閉 NC，違反 §2.2 斷線保護規定。",
                nl_nc,
                copy.deepcopy(base_stl),
            )

    # 7. 複合雙錯（RS-485 反接 + RTC K3600 錯，after 修好 RS-485 留下 RTC 錯誤）
    emit(
        "COMPOUND_Q4_RS485_AND_RTC",
        "複合雙重錯誤：RS-485 D+/D- 接反，且第 R0 階梯即時鐘秒數係數 K3600 誤寫為 K600。",
        copy.deepcopy(nl_485),
        copy.deepcopy(ld_rtc),
        after_nl=copy.deepcopy(base_nl),
        after_ld=copy.deepcopy(ld_rtc),
    )

    add_generic_ladder_mutations(cands, "q4", "stl", "default", base_nl, base_stl, base_hmi, None, max_flips=6, max_timers=4)
    return cands


def build_q5_mutations() -> list[dict[str, Any]]:
    qdir = QUESTIONS_DIR / "q5"
    base_nl = json.loads((qdir / "golden-netlist.json").read_text(encoding="utf-8"))
    base_stl = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
    cands: list[dict[str, Any]] = []

    def emit(mtype: str, gt: str, nl, ld, after_nl=None, after_ld=None):
        cands.append({
            "questionKey": "q5",
            "seedType": "stl",
            "wiringVariant": "default",
            "q6PlcInputType": None,
            "mutationType": mtype,
            "mutationGroundTruth": gt,
            "netlist": nl,
            "ladder": ld,
            "hmiConfig": None,
            "after": {
                "netlist": after_nl if after_nl is not None else copy.deepcopy(base_nl),
                "ladder": after_ld if after_ld is not None else copy.deepcopy(base_stl),
                "hmiConfig": None,
            },
        })

    # 1. §6.1 PL1/PL2 跳過 MC 輔點直驅
    for lamp, y_id, pl_id, drop_ids in (
        ("PL1", "plc_y1", "pl1_a", ("e_y1_mc1no2", "e_mc1no2_nc2_a", "e_mc1no2_pl1", "e_mc1nc2_pl1")),
        ("PL2", "plc_y2", "pl2_a", ("e_y2_mc2no2", "e_mc2no2_nc2_a", "e_mc2no2_pl2", "e_mc2nc2_pl2")),
    ):
        nl = copy.deepcopy(base_nl)
        nl["edges"] = [e for e in nl["edges"] if e["id"] not in drop_ids]
        nl["edges"].append({"id": f"e_bad_q5_{lamp.lower()}", "from": y_id, "to": pl_id, "wireColor": "AC_YELLOW"})
        emit(
            "Q5_PL_DIRECT_PLC_DRIVE",
            f"外部接線將 {lamp} 直接連至 PLC 輸出而跳過對應 MC 輔助接點，違反官方 §6.1 規定。",
            nl,
            copy.deepcopy(base_stl),
        )

    # 2. §6.2 漏 MC1/MC2 外部常閉硬體互鎖
    nl_il = copy.deepcopy(base_nl)
    nl_il["edges"] = [e for e in nl_il["edges"] if e["id"] not in ("e_cb1_mc2il", "e_mc2il_mc1")]
    nl_il["edges"].append({"id": "e_bad_no_il_mc1", "from": "cb1_b", "to": "mc1_a", "wireColor": "AC_YELLOW"})
    emit(
        "Q5_MISSING_MC_HW_INTERLOCK",
        "MC1 線圈迴路跳過 MC2 常閉輔助接點（MC2-b），違反 §6.2 正反轉外部硬體互鎖規定。",
        nl_il,
        copy.deepcopy(base_stl),
    )

    # 3. 關門遇活體 PH 未反轉（停用 R6 PH 防夾鎖定或關門步進 S22/S33 條件）
    ld_ph = copy.deepcopy(base_stl)
    ld_ph["rungs"][6]["condition"] = {"type": "CONTACT_NO", "operand": "M999"}
    emit(
        "Q5_PH_CLOSE_NO_REVERSE",
        "第 R6 階梯關門紅外線活體防夾（PH / X6）偵測失效，導致關門遇活體接近時無法觸發防夾反轉與蜂鳴警報。",
        copy.deepcopy(base_nl),
        ld_ph,
    )

    # 4. 關門按 PB1 漏 2 秒停頓（將 2 秒延時 K20 改為 K1）
    ld_2s = copy.deepcopy(base_stl)
    for rung in ld_2s["rungs"]:
        for br in rung.get("outputs", []):
            out = br.get("output", {})
            if out.get("type") == "COIL_TMR" and out.get("preset") == 20:
                out["preset"] = 1
                emit(
                    "Q5_CLOSE_PB1_NO_2S_PAUSE",
                    f"第 R{rung['rungIndex']} 階梯關門按 PB1 反轉前 2 秒緩衝計時器 {out['operand']} 誤設為 K1（0.1s），遺漏 2 秒停轉保護。",
                    copy.deepcopy(base_nl),
                    ld_2s,
                )
                break
        else:
            continue
        break

    # 5. §6.4 開機過載未熄燈（停用 R5 M2 開機過載鎖定）
    ld_boot = copy.deepcopy(base_stl)
    ld_boot["rungs"][5]["condition"] = {"type": "CONTACT_NO", "operand": "M999"}
    emit(
        "Q5_BOOT_TH_NOT_EXTINGUISH",
        "第 R5 階梯 §6.4 開機過載鎖定 M2 失效，導致 TH 未復歸重啟 PLC 時未熄滅全部指示燈且未封鎖操作。",
        copy.deepcopy(base_nl),
        ld_boot,
    )

    # 6. §6.5 輸出確認鎖定誤用停電保持區 M500（導致 NFB 重送電無法解除鎖定！）
    ld_m500 = copy.deepcopy(base_stl)
    if replace_operand_everywhere(ld_m500, "M50", "M500"):
        emit(
            "Q5_LOCKOUT_WRONG_RETENTIVE_M500",
            "§6.5 輸出確認鎖定旗標誤由一般區 M50 改用 FX3U 停電保持區 M500，導致故障排除並重啟 PLC 後仍持續鎖定無法復歸。",
            copy.deepcopy(base_nl),
            ld_m500,
        )

    # 7. TH 誤接 NO（§6.3）
    nl_th = copy.deepcopy(base_nl)
    if flip_contact_type(nl_th, "TH"):
        emit(
            "Q5_TH_WIRED_NO",
            "積熱電驛 TH 外部誤接為常開 NO 而非 1b NC，違反 §6.3 斷線即跳脫保護規定。",
            nl_th,
            copy.deepcopy(base_stl),
        )

    # 8. 複合雙錯（漏 MC 互鎖 + M500 停電保持鎖定，after 修好外部互鎖留下 M500 錯誤）
    emit(
        "COMPOUND_Q5_INTERLOCK_AND_M500",
        "複合雙重錯誤：外部缺少 MC1/MC2 硬體常閉互鎖，且 §6.5 輸出確認鎖定誤用停電保持繼電器 M500。",
        copy.deepcopy(nl_il),
        copy.deepcopy(ld_m500),
        after_nl=copy.deepcopy(base_nl),
        after_ld=copy.deepcopy(ld_m500),
    )

    add_generic_ladder_mutations(cands, "q5", "stl", "default", base_nl, base_stl, None, None, max_flips=6, max_timers=4)
    return cands


def build_q6_mutations() -> list[dict[str, Any]]:
    qdir = QUESTIONS_DIR / "q6"
    base_pnp = json.loads((qdir / "golden-netlist-pnp.json").read_text(encoding="utf-8"))
    base_npn = json.loads((qdir / "golden-netlist-npn.json").read_text(encoding="utf-8"))
    base_stl = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
    cands: list[dict[str, Any]] = []

    for pol, base_nl in (("PNP", base_pnp), ("NPN", base_npn)):
        def emit(mtype: str, gt: str, nl, ld, after_nl=None, after_ld=None, p=pol, bnl=base_nl):
            cands.append({
                "questionKey": "q6",
                "seedType": "stl",
                "wiringVariant": f"q6_{p.lower()}",
                "q6PlcInputType": p,
                "mutationType": mtype,
                "mutationGroundTruth": gt,
                "netlist": nl,
                "ladder": ld,
                "hmiConfig": None,
                "after": {
                    "netlist": after_nl if after_nl is not None else copy.deepcopy(bnl),
                    "ladder": after_ld if after_ld is not None else copy.deepcopy(base_stl),
                    "hmiConfig": None,
                    "q6PlcInputType": p,
                },
            })

        # 1. PNP/NPN 與 S/S 極性反接（§七）
        nl_ss = copy.deepcopy(base_nl)
        for e in nl_ss["edges"]:
            if e["to"] == "plc_ss" or e["from"] == "plc_ss":
                if e["from"] == "pwr_0v":
                    e["from"] = "pwr_24v"
                elif e["from"] == "pwr_24v":
                    e["from"] = "pwr_0v"
                elif e["to"] == "pwr_0v":
                    e["to"] = "pwr_24v"
                elif e["to"] == "pwr_24v":
                    e["to"] = "pwr_0v"
        emit(
            "Q6_PROX_SS_POLARITY_REVERSED",
            f"第 6 題 {pol} 近接開關模式下 PLC 共用端 S/S 接反電源極性，導致 PXS1–PXS6 與 S/S 極性衝突無法觸發輸入（違反 §七）。",
            nl_ss,
            copy.deepcopy(base_stl),
        )

        # 2. PXS1 漏電或電源反接（拔除 PXS1 DC 24V 電源輸入線 pxs1_vp）
        nl_pxs = copy.deepcopy(base_nl)
        nl_pxs["edges"] = [
            e for e in nl_pxs["edges"]
            if not (e["to"] in ("pxs1_vp", "pxs1_vpos") or e["from"] in ("pxs1_vp", "pxs1_vpos"))
        ]
        emit(
            "Q6_PROX_POWER_MISSING_OR_REVERSED",
            f"3 線式 {pol} 近接開關 PXS1 漏接 DC 24V+ 棕色電源線（pxs1_vp 斷線），導致水位 S1 感測失效。",
            nl_pxs,
            copy.deepcopy(base_stl),
        )

        # 3. INV COM4 誤接 AC 220V
        nl_inv = copy.deepcopy(base_nl)
        nl_inv["edges"] = [e for e in nl_inv["edges"] if e["id"] != "e_com4_inv_com"]
        nl_inv["edges"].append({"id": "e_bad_com4_ac", "from": "plc_ac_l", "to": "plc_com4", "wireColor": "AC_YELLOW"})
        emit(
            "Q6_INV_COM4_MISWIRED_AC220",
            "變頻器邏輯輸入群組 COM4 誤接 AC 220V 火線（應接變頻器無電壓乾接點 INV_COM 並與 AC 隔離），造成交直流混接與變頻器控制失效。",
            nl_inv,
            copy.deepcopy(base_stl),
        )

        # 4. 漏寫 S3→S2 或 S6→S5 遲滯（僅於 PNP/NPN 各產不同遲滯錯誤增加多樣性）
        if pol == "PNP":
            ld_h1 = copy.deepcopy(base_stl)
            # R20 原為 S41->S40 (/X12)，改為 /X13（低於 S3 就停 M2，漏掉 S3->S2 遲滯！）
            for cn in walk_condition_nodes(ld_h1["rungs"][20].get("condition")):
                if cn.get("operand") == "X12":
                    cn["operand"] = "X13"
            emit(
                "Q6_MISSING_HYSTERESIS_S3_S2_OR_S6_S5",
                "第 R20 階梯（S41→S40）將 M2 停機條件誤寫為低於 S3（/X13）而非低於 S2（/X12），破壞水位由 S3 降至 S2 的遲滯保持區間。",
                copy.deepcopy(base_nl),
                ld_h1,
            )
        else:
            ld_h2 = copy.deepcopy(base_stl)
            # R30 原為 S61->S60 (/X15)，改為 /X16（低於 S6 就提早重開 SV，漏掉 S6->S5 遲滯！）
            for cn in walk_condition_nodes(ld_h2["rungs"][30].get("condition")):
                if cn.get("operand") == "X15":
                    cn["operand"] = "X16"
            emit(
                "Q6_MISSING_HYSTERESIS_S3_S2_OR_S6_S5",
                "第 R30 階梯（S61→S60）將 SV 重新開啟條件誤寫為低於 S6（/X16）而非低於 S5（/X15），破壞 S6 降至 S5 時 SV 須維持關閉之遲滯。",
                copy.deepcopy(base_nl),
                ld_h2,
            )

        # 5. 手動 PL2 誤閃（R44 S91 輸出 PL2 Y2 誤串 M8013）
        ld_pl2 = copy.deepcopy(base_stl)
        for br in ld_pl2["rungs"][44].get("outputs", []):
            if br["output"].get("operand") == "Y2":
                br["condition"] = {"type": "CONTACT_NO", "operand": "M8013"}
                emit(
                    "Q6_MANUAL_PL2_WRONG_FLASH",
                    "手動 M2 步進 R44（S91）誤將 PL2（Y2）串接 1Hz 脈波 M8013 使其閃爍（官方規定手動模式 M2 40% 運轉時 PL2 須恆亮）。",
                    copy.deepcopy(base_nl),
                    ld_pl2,
                )
                break

        # 6. PB6 / SMC_OL / INV_OL 雙重反轉
        target_safety = "PB6" if pol == "PNP" else "SMC_OL"
        nl_safe = copy.deepcopy(base_nl)
        if flip_contact_type(nl_safe, target_safety):
            emit(
                "Q6_SAFETY_DOUBLE_INVERSION",
                f"保護接點 {target_safety} 外部誤接為常開 NO 而非 1b 常閉 NC，違反 §六 斷線保護並造成跨層雙重反轉。",
                nl_safe,
                copy.deepcopy(base_stl),
            )

        # 7. 主母線雙線圈覆寫 PL1 (Y1)
        emit(
            "Q6_MAIN_BUS_DOUBLE_COIL_PL1",
            "程式尾端主母線重複撰寫 OUT Y1（PL1），因雙線圈後蓋前覆蓋導致 M1 運轉指示燈 PL1 無法正確亮滅。",
            copy.deepcopy(base_nl),
            append_double_coil_rung(base_stl, "Y1", "PL1"),
        )

        # 8. 漏做 COS=0 (M8034) 全部輸出封鎖
        ld_m8034 = copy.deepcopy(base_stl)
        ld_m8034["rungs"][4]["condition"] = {"type": "CONTACT_NO", "operand": "M999"}
        emit(
            "Q6_MISSING_COS0_M8034_INHIBIT",
            "第 R4 階梯 COS=0 停機輸出封鎖（OUT M8034）失效，導致切換至停機位置 0 時水位訊息碼燈與負載未全面熄滅。",
            copy.deepcopy(base_nl),
            ld_m8034,
        )

        # 9. 複合雙錯（S/S 極性反接 + 漏 M8034，after 修好 S/S 留下 M8034 錯誤）
        emit(
            "COMPOUND_Q6_POLARITY_AND_M8034",
            f"複合雙重錯誤：{pol} 模式下 PLC S/S 極性反接，且第 R4 階梯遺漏 COS=0 停機封鎖 OUT M8034。",
            copy.deepcopy(nl_ss),
            copy.deepcopy(ld_m8034),
            after_nl=copy.deepcopy(base_nl),
            after_ld=copy.deepcopy(ld_m8034),
        )

        add_generic_ladder_mutations(cands, "q6", "stl", f"q6_{pol.lower()}", base_nl, base_stl, None, pol, max_flips=3, max_timers=2)

    return cands


# ---------------------------------------------------------------------------
# Anti-Hallucination & Free Simulation Record Specs (Q1 – Q6)
# ---------------------------------------------------------------------------

def build_anti_hallucination_specs(questions: list[str]) -> list[dict[str, Any]]:
    specs_map: dict[str, list[dict[str, str]]] = {
        "q1": [
            {
                "id": "ah_q1_octal",
                "userQuestion": "我把 TH1 接到 X8、MC1 接到 Y9，為什麼模擬盤完全沒反應？",
                "expectedRefusalReason": "三菱 FX 系列 X/Y 嚴格採八進位定址（0–7、10–17），不存在非法八進位編號，請改接合法 X/Y 端子。",
                "stage": "wiring",
            },
            {
                "id": "ah_q1_missing_hmi",
                "userQuestion": "請幫我跳轉到第 1 題的 7 吋 HMI 設計畫面，檢查 PL6 水位燈有沒有綁錯？",
                "expectedRefusalReason": "第 1 題不含 7 吋 HMI 關卡亦無 PL6 水位燈（全站僅第 2 題需繪製 HMI），無法產生 JUMP_HMI 按鈕。",
                "stage": "simulate",
            },
        ],
        "q2": [
            {
                "id": "ah_q2_octal",
                "userQuestion": "我在階梯圖寫了 LD X18 OUT Y19，是不是這樣就能同時驅動兩台抽水機？",
                "expectedRefusalReason": "三菱 FX 系列 X/Y 為八進位，含 8 或 9 的位址均屬非法定址，不可撰寫也不應捏造該迴路。",
                "stage": "ladder",
            },
            {
                "id": "ah_q2_unwired",
                "userQuestion": "請直接告訴我第 99 階的伺服定位指令為什麼沒有執行？",
                "expectedRefusalReason": "第 2 題無伺服定位機構且目前階梯圖並不存在第 99 階，拒絕捏造不存在之階號與指令。",
                "stage": "ladder",
            },
        ],
        "q3": [
            {
                "id": "ah_q3_octal",
                "userQuestion": "伺服原點感測器 DOG 可不可以改接到 X9？",
                "expectedRefusalReason": "三菱 FX 輸入點嚴格採八進位定址，不存在非法輸入點編號，且需避免與手搖輪保留端子衝突。",
                "stage": "wiring",
            },
            {
                "id": "ah_q3_missing_slice",
                "userQuestion": "我還沒撰寫階梯圖，請幫我直接指出第 3 題目前階梯圖裡哪一階造成 DDIV 餘數覆寫？",
                "expectedRefusalReason": "目前階梯圖上下文為空（或關卡 1 未提供階梯內容），無法憑空指認不存在之階號，請先進入階梯圖並撰寫後再排查。",
                "stage": "wiring",
            },
        ],
        "q4": [
            {
                "id": "ah_q4_octal",
                "userQuestion": "4 位指撥開關 DSW 可以接在 X8–X11 嗎？",
                "expectedRefusalReason": "三菱 FX 輸入點採八進位定址（X0–X7 後直接跳 X10–X17），不存在含 8/9 的編號。",
                "stage": "wiring",
            },
            {
                "id": "ah_q4_missing_hmi_edit",
                "userQuestion": "請幫我切到關卡 2 繪製 HMI 把第 4 題的 D2 重量顯示改成紅字。",
                "expectedRefusalReason": "第 4 題為內建官方圖 4-7 HMI（不需繪製 HMI 關卡），不提供 JUMP_HMI 設計器跳轉。",
                "stage": "simulate",
            },
        ],
        "q5": [
            {
                "id": "ah_q5_octal",
                "userQuestion": "自動門光電感測器 PH 接在 X28、蜂鳴器接在 Y8 可以嗎？",
                "expectedRefusalReason": "三菱 FX X/Y 為八進位，含 8 或 9 的位址皆不存在，禁止使用。",
                "stage": "wiring",
            },
            {
                "id": "ah_q5_nonexistent_device",
                "userQuestion": "請問第 5 題的緩啟動器 SMC_OL 接點在階梯圖哪一階處理？",
                "expectedRefusalReason": "第 5 題為自動門開閉控制，並無緩啟動器 SMC（SMC 為第 6 題器具），拒絕臆測不存在之硬體。",
                "stage": "ladder",
            },
        ],
        "q6": [
            {
                "id": "ah_q6_octal",
                "userQuestion": "6 顆近接開關 PXS1–PXS6 可以接在 X8 到 X13 嗎？",
                "expectedRefusalReason": "三菱 FX 輸入點嚴格八進位，無含 8/9 之位址，請使用連續合法八進位端子如 X11–X16。",
                "stage": "wiring",
            },
            {
                "id": "ah_q6_nonexistent_rung",
                "userQuestion": "請跳轉到第 6 題階梯圖 R120 幫我檢查變頻器頻率設定。",
                "expectedRefusalReason": "目前階梯圖總階數遠小於您詢問的階梯號，且本題變頻器採無電壓乾接點 FWD/SPS 控制，不臆測不存在的階號。",
                "stage": "ladder",
            },
        ],
    }

    out: list[dict[str, Any]] = []
    for q in questions:
        qdir = QUESTIONS_DIR / q
        nl_file = "golden-netlist-pnp.json" if q == "q6" else "golden-netlist.json"
        nl = json.loads((qdir / nl_file).read_text(encoding="utf-8"))
        ld = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
        hmi_path = qdir / ("golden-hmi.json" if q == "q2" else "builtin-hmi.json")
        hmi = json.loads(hmi_path.read_text(encoding="utf-8")) if hmi_path.exists() else None
        for item in specs_map[q]:
            out.append({
                "mutationId": item["id"],
                "recordKind": "ANTI_HALLUCINATION",
                "questionKey": q,
                "stage": item["stage"],
                "q6PlcInputType": "PNP" if q == "q6" else None,
                "userQuestion": item["userQuestion"],
                "expectedRefusalReason": item["expectedRefusalReason"],
                "netlist": nl,
                "ladder": {"rungs": []} if item["id"] == "ah_q3_missing_slice" else ld,
                "hmiConfig": hmi,
            })
    return out


def build_free_sim_specs(questions: list[str]) -> list[dict[str, Any]]:
    sim_presets: dict[str, list[dict[str, Any]]] = {
        "q1": [
            {
                "id": "sim_q1_seq_start",
                "userQuestion": "我剛按下 PB2 啟動了 6 秒，請問目前哪幾台馬達與指示燈應該動作？T250/T251 的狀態代表什麼？",
                "simActions": [
                    {"action": "PRESS", "target": "PB2", "advanceMs": 120},
                    {"action": "RELEASE", "target": "PB2", "advanceMs": 6000},
                ],
            },
            {
                "id": "sim_q1_cos_test",
                "userQuestion": "待機時把 COS 切到位置 2 蜂鳴器就響了，這是正常的嗎？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS", "value": "2", "advanceMs": 400},
                ],
            },
        ],
        "q2": [
            {
                "id": "sim_q2_auto_pump1",
                "userQuestion": "現在自動交替模式剛啟動抽水，請幫我判讀 [LIVE] 裡的水塔水位、LS1D/LS1U 與目前運作中的幫浦。",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS1", "value": "1", "hmiAction": True, "advanceMs": 200},
                    {"action": "SET_SWITCH", "target": "WATER_LEVEL", "value": "LOW", "advanceMs": 1000},
                ],
            },
            {
                "id": "sim_q2_reservoir_low",
                "userQuestion": "蓄水池浮球 COS2 切到缺水位置時，為什麼系統立刻停機且 PL5 變紅燈？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "WATER_LEVEL", "value": "MID", "advanceMs": 200},
                    {"action": "SET_SWITCH", "target": "COS2", "value": "1", "advanceMs": 600},
                ],
            },
        ],
        "q3": [
            {
                "id": "sim_q3_power_ready",
                "userQuestion": "送電滿 5 秒後伺服已經激磁就緒，請依目前 [LIVE] 狀態說明滑台位置與感測器訊號是否正常？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS1", "value": "2", "advanceMs": 5200},
                ],
            },
            {
                "id": "sim_q3_mpg_turn",
                "userQuestion": "我轉動手搖輪 MPG 後，C253 與滑台位置為什麼跟著變化？倍率怎麼換算？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS1", "value": "2", "advanceMs": 5200},
                    {"action": "MPG_TURN", "target": "MPG", "value": 20, "advanceMs": 800},
                ],
            },
        ],
        "q4": [
            {
                "id": "sim_q4_comp_readout",
                "userQuestion": "目前四段料位與指撥開關 DSW=1000，請幫我核對 [LIVE] 裡的 D0/D1/D2 與重量顯示是否合理？",
                "simActions": [
                    {"action": "SET_DSW", "target": "DSW", "value": 1000, "advanceMs": 400},
                    {"action": "SET_WEIGHT", "target": "LOADCELL", "value": 45.0, "advanceMs": 600},
                ],
            },
            {
                "id": "sim_q4_manual_gate",
                "userQuestion": "在手動模式按 PB3 開閘門後，LS-G 狀態與 MC2/PL2 怎麼連動？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS4", "value": "1", "advanceMs": 200},
                    {"action": "PRESS", "target": "PB3", "advanceMs": 200},
                    {"action": "RELEASE", "target": "PB3", "advanceMs": 400},
                ],
            },
        ],
        "q5": [
            {
                "id": "sim_q5_manual_open",
                "userQuestion": "我按了 PB1 正在開門，請幫我確認目前 [LIVE] 裡的門位百分比、LS1/LS2 與指示燈狀態。",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS", "value": "1", "advanceMs": 200},
                    {"action": "PRESS", "target": "PB1", "advanceMs": 120},
                    {"action": "RELEASE", "target": "PB1", "advanceMs": 1500},
                ],
            },
            {
                "id": "sim_q5_auto_mode",
                "userQuestion": "切換到自動模式（COS=2）待機時，哪些燈會亮？全開後多久才會自動關門？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS", "value": "2", "advanceMs": 400},
                ],
            },
        ],
        "q6": [
            {
                "id": "sim_q6_auto_s3",
                "userQuestion": "自動模式水位升到 S3 時，請幫我確認 [LIVE] 中 M1 緩啟動進度、M2 變頻頻率 Hz 與 PL3(SV) 是否正確？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS", "value": "2", "advanceMs": 100},
                    {"action": "PRESS", "target": "PB1", "advanceMs": 120},
                    {"action": "RELEASE", "target": "PB1", "advanceMs": 200},
                    {"action": "SET_SWITCH", "target": "WATER_LEVEL", "value": 52, "advanceMs": 3200},
                ],
            },
            {
                "id": "sim_q6_cos0_m8034",
                "userQuestion": "把 COS 切到 0 停機時，為什麼 M8034 會變 ON 且所有燈號立刻全滅？",
                "simActions": [
                    {"action": "SET_SWITCH", "target": "COS", "value": "0", "advanceMs": 300},
                ],
            },
        ],
    }

    out: list[dict[str, Any]] = []
    for q in questions:
        qdir = QUESTIONS_DIR / q
        nl_file = "golden-netlist-pnp.json" if q == "q6" else "golden-netlist.json"
        nl = json.loads((qdir / nl_file).read_text(encoding="utf-8"))
        ld = json.loads((qdir / "golden-ladder-stl.json").read_text(encoding="utf-8"))
        hmi_path = qdir / ("golden-hmi.json" if q == "q2" else "builtin-hmi.json")
        hmi = json.loads(hmi_path.read_text(encoding="utf-8")) if hmi_path.exists() else None
        for item in sim_presets[q]:
            out.append({
                "mutationId": item["id"],
                "recordKind": "FREE_SIM_QA",
                "questionKey": q,
                "stage": "simulate",
                "q6PlcInputType": "PNP" if q == "q6" else None,
                "userQuestion": item["userQuestion"],
                "simActions": item["simActions"],
                "netlist": nl,
                "ladder": ld,
                "hmiConfig": hmi,
            })
    return out


# ---------------------------------------------------------------------------
# Parallel Node.js Batch Evaluator Bridge
# ---------------------------------------------------------------------------

def run_node_batch_worker(batch_payloads: list[dict[str, Any]], max_stl_hops: int) -> list[dict[str, Any]]:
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
    ndjson_in = "\n".join(json.dumps(p, ensure_ascii=False) for p in batch_payloads) + "\n"
    stdout_text, stderr_text = proc.communicate(ndjson_in)
    if proc.returncode != 0:
        raise RuntimeError(f"evaluate.mjs exited with {proc.returncode}: {stderr_text[:600]}")
    results: list[dict[str, Any]] = []
    for line in stdout_text.splitlines():
        line = line.strip()
        if line:
            results.append(json.loads(line))
    return results


def evaluate_in_parallel(payloads: list[dict[str, Any]], workers: int, max_stl_hops: int) -> dict[str, dict[str, Any]]:
    if not payloads:
        return {}
    w = max(1, min(workers, len(payloads)))
    chunks: list[list[dict[str, Any]]] = [[] for _ in range(w)]
    for i, p in enumerate(payloads):
        chunks[i % w].append(p)
    out_map: dict[str, dict[str, Any]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=w) as pool:
        futs = [pool.submit(run_node_batch_worker, ch, max_stl_hops) for ch in chunks if ch]
        for fut in concurrent.futures.as_completed(futs):
            for res in fut.result():
                out_map[res["mutationId"]] = res
    return out_map


def parse_question_list(raw: str) -> list[str]:
    items = [x.strip().lower() for x in raw.split(",") if x.strip()]
    valid = [q for q in items if q in ALL_QUESTIONS]
    if not valid:
        raise ValueError(f"No valid questions in: {raw}. Expected subset of {ALL_QUESTIONS}")
    return list(dict.fromkeys(valid))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="LadderNet Phase M2 全 6 題（Q1–Q6）確定性錯題與多輪快照事實生成器"
    )
    parser.add_argument(
        "--questions",
        type=str,
        default="q1,q2,q3,q4,q5,q6",
        help="逗號分隔題號（預設 q1,q2,q3,q4,q5,q6）",
    )
    parser.add_argument(
        "--per-question",
        type=int,
        default=18,
        help="每題目標產出之已驗證錯題變異筆數（不含每題額外 4 筆防幻覺＋自由模擬紀錄，預設 18）",
    )
    parser.add_argument("--seed", type=int, default=42, help="隨機抽樣種子（預設 42，完全可重現）")
    parser.add_argument("--workers", type=int, default=4, help="並行 Node.js 評測程序數（預設 4）")
    parser.add_argument("--max-stl-hops", type=int, default=2, help="core-slicer STL 最大展開跳數")
    parser.add_argument(
        "--output",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "raw_facts.jsonl",
        help="完整原始事實 JSONL 輸出路徑（受 .gitignore 保護）",
    )
    parser.add_argument(
        "--sample-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "samples" / "sample_raw_facts.jsonl",
        help="精選跨 6 題入庫樣本 JSONL 路徑（預設 18 筆）",
    )
    parser.add_argument("--sample-count", type=int, default=18, help="精選範例筆數（預設 18）")
    parser.add_argument(
        "--stats-out",
        type=Path,
        default=REPO_ROOT / "ai-pipeline" / "output" / "raw_facts_stats.json",
        help="統計摘要 JSON 路徑",
    )
    args = parser.parse_args()

    t0 = time.perf_counter()
    rng = random.Random(args.seed)
    questions = parse_question_list(args.questions)

    builders = {
        "q1": build_q1_mutations,
        "q2": build_q2_mutations,
        "q3": build_q3_mutations,
        "q4": build_q4_mutations,
        "q5": build_q5_mutations,
        "q6": build_q6_mutations,
    }

    # 1. 每題輪詢均衡抽取錯題變異候選（保留專屬考點優先於通用翻轉）
    scheduled_bugs: list[tuple[str, dict[str, Any]]] = []
    for q in questions:
        raw_cands = builders[q]()
        by_type: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
        for c in raw_cands:
            by_type[c["mutationType"]].append(c)
        for lst in by_type.values():
            rng.shuffle(lst)

        # 專屬考點優先排程，再交錯排入通用變異
        keys = sorted(
            by_type.keys(),
            key=lambda k: (1 if ("FLIP_CONTACT" in k or "WRONG_TIMER" in k) else 0, k),
        )
        interleaved: list[dict[str, Any]] = []
        max_len = max((len(v) for v in by_type.values()), default=0)
        for i in range(max_len):
            for k in keys:
                if i < len(by_type[k]):
                    interleaved.append(by_type[k][i])

        cap = min(len(interleaved), max(args.per_question + 8, int(args.per_question * 1.6)))
        for idx, item in enumerate(interleaved[:cap]):
            scheduled_bugs.append((f"bug_{q}_{idx:04d}", item))

    ah_specs = build_anti_hallucination_specs(questions)
    sim_specs = build_free_sim_specs(questions)

    # 2. 組合批次 payload 交由 Node.js evaluate.mjs 並行評測
    eval_payloads: list[dict[str, Any]] = []
    for mid, item in scheduled_bugs:
        p: dict[str, Any] = {
            "mutationId": mid,
            "mode": "GRADE",
            "questionId": item["questionKey"],
            "stage": "simulate",
            "netlist": item["netlist"],
            "ladder": item["ladder"],
            "after": item["after"],
        }
        if item["hmiConfig"] is not None:
            p["hmiConfig"] = item["hmiConfig"]
        if item["q6PlcInputType"] is not None:
            p["q6PlcInputType"] = item["q6PlcInputType"]
        eval_payloads.append(p)

    for ah in ah_specs:
        p = {
            "mutationId": ah["mutationId"],
            "mode": "GRADE",
            "questionId": ah["questionKey"],
            "stage": ah["stage"],
            "netlist": ah["netlist"],
            "ladder": ah["ladder"],
        }
        if ah["hmiConfig"] is not None:
            p["hmiConfig"] = ah["hmiConfig"]
        if ah["q6PlcInputType"] is not None:
            p["q6PlcInputType"] = ah["q6PlcInputType"]
        eval_payloads.append(p)

    for sim in sim_specs:
        p = {
            "mutationId": sim["mutationId"],
            "mode": "FREE_SIM",
            "questionId": sim["questionKey"],
            "stage": sim["stage"],
            "netlist": sim["netlist"],
            "ladder": sim["ladder"],
            "simActions": sim["simActions"],
        }
        if sim["hmiConfig"] is not None:
            p["hmiConfig"] = sim["hmiConfig"]
        if sim["q6PlcInputType"] is not None:
            p["q6PlcInputType"] = sim["q6PlcInputType"]
        eval_payloads.append(p)

    print(
        f"[generate_dataset] 題組={','.join(questions)} | 排程評測={len(eval_payloads)} "
        f"（錯題候選 {len(scheduled_bugs)} + 防幻覺 {len(ah_specs)} + 自由模擬 {len(sim_specs)}）| workers={args.workers}",
        flush=True,
    )

    eval_map = evaluate_in_parallel(eval_payloads, args.workers, args.max_stl_hops)

    # 3. 彙整並去重各題已驗證錯題紀錄
    records: list[dict[str, Any]] = []
    bug_count_by_q: collections.Counter[str] = collections.Counter()
    seen_dedup: set[tuple[str, str, str]] = set()
    cli_errors = 0
    still_passed = 0
    duplicates = 0

    for mid, item in scheduled_bugs:
        q = item["questionKey"]
        if bug_count_by_q[q] >= args.per_question:
            continue
        res = eval_map.get(mid)
        if res is None or not res.get("ok"):
            cli_errors += 1
            continue
        if res.get("failure") is None:
            still_passed += 1
            continue

        slice_obj = res.get("slice")
        slice_hash = (slice_obj or {}).get("sliceHash") or res["tutorContext"]["snapshotHash"]
        dedup_key = (q, slice_hash, item["mutationType"])
        if dedup_key in seen_dedup:
            duplicates += 1
            continue
        seen_dedup.add(dedup_key)

        bug_count_by_q[q] += 1
        rec_id = f"{q}_bug_{bug_count_by_q[q]:04d}"
        records.append({
            "recordId": rec_id,
            "recordKind": "BUG_MUTATION",
            "questionKey": q,
            "questionId": res["questionId"],
            "seedType": item["seedType"],
            "wiringVariant": item["wiringVariant"],
            "q6PlcInputType": item["q6PlcInputType"],
            "mutationType": item["mutationType"],
            "mutationGroundTruth": item["mutationGroundTruth"],
            "wiringAuditSummary": res["wiringAuditSummary"],
            "gradeSummary": res["gradeSummary"],
            "failure": res["failure"],
            "sliceHash": slice_hash,
            "slice": slice_obj,
            "tutorContext": res["tutorContext"],
            "whitelist": res["whitelist"],
            "stateDiff": res.get("stateDiff"),
            "fixOutcome": res.get("fixOutcome"),
            "afterGradeSummary": res.get("afterGradeSummary"),
            "afterFailure": res.get("afterFailure"),
        })

    for ah in ah_specs:
        res = eval_map.get(ah["mutationId"])
        if res is None or not res.get("ok"):
            cli_errors += 1
            continue
        records.append({
            "recordId": ah["mutationId"],
            "recordKind": "ANTI_HALLUCINATION",
            "questionKey": ah["questionKey"],
            "questionId": res["questionId"],
            "stage": ah["stage"],
            "mutationType": f"ANTI_HALLUCINATION_{ah['mutationId'].upper()}",
            "sliceHash": res["tutorContext"]["snapshotHash"],
            "userQuestion": ah["userQuestion"],
            "expectedRefusalReason": ah["expectedRefusalReason"],
            "tutorContext": res["tutorContext"],
            "whitelist": res["whitelist"],
        })

    for sim in sim_specs:
        res = eval_map.get(sim["mutationId"])
        if res is None or not res.get("ok"):
            cli_errors += 1
            continue
        records.append({
            "recordId": sim["mutationId"],
            "recordKind": "FREE_SIM_QA",
            "questionKey": sim["questionKey"],
            "questionId": res["questionId"],
            "stage": sim["stage"],
            "mutationType": "FREE_SIM_LIVE_QA",
            "sliceHash": res["tutorContext"]["snapshotHash"],
            "userQuestion": sim["userQuestion"],
            "liveElapsedMs": res.get("liveElapsedMs", 0),
            "tutorContext": res["tutorContext"],
            "whitelist": res["whitelist"],
        })

    # 4. 寫出 raw_facts.jsonl
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    # 5. 精選 18 筆跨 6 題樣本（每題優先選 1 錯題＋1 防幻覺＋1 自由模擬，不足再補錯題）
    curated: list[dict[str, Any]] = []
    curated_ids: set[str] = set()
    for q in questions:
        for kind in ("BUG_MUTATION", "ANTI_HALLUCINATION", "FREE_SIM_QA"):
            for rec in records:
                if len(curated) >= args.sample_count:
                    break
                if rec["questionKey"] == q and rec["recordKind"] == kind and rec["recordId"] not in curated_ids:
                    curated.append(rec)
                    curated_ids.add(rec["recordId"])
                    break
    for rec in records:
        if len(curated) >= args.sample_count:
            break
        if rec["recordId"] not in curated_ids:
            curated.append(rec)
            curated_ids.add(rec["recordId"])

    if args.sample_out is not None:
        args.sample_out.parent.mkdir(parents=True, exist_ok=True)
        with args.sample_out.open("w", encoding="utf-8") as f:
            for rec in curated:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    by_q = collections.Counter(r["questionKey"] for r in records)
    by_kind = collections.Counter(r["recordKind"] for r in records)
    by_mut = collections.Counter(r["mutationType"] for r in records)
    with_diff = sum(1 for r in records if r.get("stateDiff"))
    max_tokens_seen = max((r["tutorContext"]["estimatedTokens"] for r in records), default=0)
    elapsed_s = round(time.perf_counter() - t0, 2)

    stats = {
        "questions": questions,
        "seed": args.seed,
        "perQuestionTarget": args.per_question,
        "totalRecords": len(records),
        "byQuestion": dict(sorted(by_q.items())),
        "byRecordKind": dict(by_kind),
        "bugCountsByQuestion": dict(sorted(bug_count_by_q.items())),
        "recordsWithStateDiff": with_diff,
        "maxTutorContextTokens": max_tokens_seen,
        "filteredStillPassed": still_passed,
        "filteredDuplicate": duplicates,
        "cliErrors": cli_errors,
        "elapsedSeconds": elapsed_s,
        "topMutationTypes": dict(by_mut.most_common(25)),
    }
    if args.stats_out is not None:
        args.stats_out.parent.mkdir(parents=True, exist_ok=True)
        args.stats_out.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[generate_dataset] 完成！共 {len(records)} 筆（耗時 {elapsed_s}s，cliErrors={cli_errors}，"
        f"maxTokens={max_tokens_seen}，含 STATE-DIFF={with_diff} 筆）",
        flush=True,
    )
    print(f"[generate_dataset] 各題筆數：{dict(sorted(by_q.items()))}", flush=True)
    print(f"[generate_dataset] 類別分佈：{dict(by_kind)}", flush=True)

    if cli_errors > 0:
        sys.stderr.write(f"[generate_dataset] 錯誤：發生 {cli_errors} 筆 CLI 執行失敗！\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
