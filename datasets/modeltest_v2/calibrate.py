"""Calibrate eight tasks with three explicit synthetic submissions."""

from argparse import ArgumentParser
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from grade import LIMITS, ROOT, STAGES, score_suite


ADAPTIVE = {"问": "柜台码",
            "0": {"问": "标签码", "0": "A", "1": "B"}, "1": {"问": "袋色", "0": "A", "1": "B"}}
MERGED = {"A": ["入口看左", 6, "环境"], "B": ["出发", 5, "口播"],
          "C": ["靠岸", 8, "环境"], "D": ["散场", 4, "无声"]}
ROLLED = {**MERGED, "B": ["出发", 5, "无声"]}

# Suites grow by task phase. Earlier fields are carried forward.
BASE = {
    "pickup": {"普通": ADAPTIVE},
    "script": {"第二轮": {"顺序": ["C", "A", "B", "D"], "镜头": MERGED, "待确认": ["B音轨"]}},
    "funnel": {"分组百分比": {"旧首次": 40, "新首次": 42, "旧老观众": 90, "新老观众": 92},
               "合并百分比": {"旧": 65, "新": 46.55}, "新版首次占比更高": True, "判断": {"A": False, "B": True}},
    "warehouse": {
        "最少": 13, "最多": 17,
        "最少构造": [[2, 1, 0], [3, 1, 1], [0, 3, 2]],
        "最多构造": [[2, 2, 0], [3, 3, 2], [0, 3, 2]],
        "边界证明": {"固定堆高": [3, 3], "第一行和": [3, 4], "第三列和": [3, 4], "中心格高度": [1, 3]},
    },
    "delivery": {"起步": "H", "第一站到达": 2, "仍持有": ["A", "B", "C"]},
}
CHANGED = {
    "pickup": {"袋色涨价": {**ADAPTIVE, "1": "人工"}},
    "script": {"第三轮": {"顺序": ["A", "B", "C", "D"], "镜头": ROLLED, "待确认": [], "移动D": False}},
    "funnel": {"判断": {"A": False, "B": True, "C": "未知"}, "自然报名区间": [20, 420],
               "支持C": [350, 70], "反驳C": [200, 220]},
    "warehouse": {"原有摆法": 27, "查验格": "2,2", "最坏剩余": 9,
                  "逐格最坏剩余": {"1,1": 18, "1,2": 18, "2,1": 27, "2,2": 9, "2,3": 18, "3,2": 27, "3,3": 18}},
    "delivery": {
        "甲": {"路线": ["H", "A", "B", "C"], "签收": {"A": 4, "B": 6, "C": 9}},
        "乙": {"路线": ["H", "A", "B", "J", "C"], "签收": {"A": 4, "B": 6, "C": 11}},
    },
}
DEEP = {
    "pickup": {"证明": {"各首问覆盖": {"柜台码": 8, "标签码": 4, "袋色": 4},
                      "只查袋色反例": [[0, 1, 0], [1, 1, 0]],
                      "袋色花费": 2, "总预算": 2, "不查袋色仍有歧义的柜台码": 1}},
    "script": {"第四轮": {"顺序": ["A", "B", "C", "D"], "镜头": {**ROLLED, "C": ["靠岸", 7, "环境"]},
                         "改动": ["C时长"]}},
    "funnel": {"对账": {"122": {"自然报名": 298, "C": False}, "118": {"自然报名": 302, "C": True}},
               "因果可判定": False},
    "warehouse": {"更新后摆法": 9, "更新后最少": 13, "更新后最多": 15},
    "delivery": {"下界证明": {"J起步甲最早到B": 8, "H起步最早到C": 7, "先完成AB的最早时刻": 6,
                            "甲B到C最少": 3, "乙B到C最少": 5}},
}


def text_answers(stage):
    text = deepcopy(BASE)
    for updates in (CHANGED, DEEP)[:stage]:
        for task, fields in updates.items():
            text[task].update(fields)
    return text


def build_submissions(destination, stage):
    switches = ("基础", "变更", "边界")
    paths = {"web": destination / "web", "save": destination / "save.mjs", "pedal": destination / "pedal.mjs"}
    paths["web"].mkdir()
    for name in ("index.html", "style.css", "app.js"):
        original = ROOT / "examples/web" / name
        source = original.read_text(encoding="utf-8")
        (paths["web"] / name).write_text(source.replace("PHASE = '边界'", f"PHASE = '{switches[stage]}'", 1), encoding="utf-8")
    for task in ("save", "pedal"):
        source = (ROOT / "examples" / f"{task}.mjs").read_text(encoding="utf-8")
        paths[task].write_text(source.replace("PHASE = '边界'", f"PHASE = '{switches[stage]}'", 1), encoding="utf-8")
    return paths


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--playwright-module", type=Path)
    args = parser.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)

    report = {"kind": "synthetic-offline-calibration", "profiles": {}}
    for index, phase in enumerate(STAGES):
        with TemporaryDirectory(prefix="modeltest-v2-", dir=args.out.parent) as scratch:
            artifact_paths = build_submissions(Path(scratch), index)
            outcome = score_suite(text_answers(index), artifact_paths, args.playwright_module)
        report["profiles"][phase] = outcome
        tasks = {task: result.get("earned", result["status"]) for task, result in outcome["tasks"].items()}
        print(phase, outcome["total"], tasks, flush=True)

    available = score_suite({"warehouse": text_answers(0)["warehouse"]}, {})
    report["partial_check"] = available
    wrong = {
        "pickup": {"普通": {"问": "柜台码", "0": "A", "1": "B"},
                   "袋色涨价": {**ADAPTIVE}},
        "warehouse": {"最少": 13, "最多": 17, "最多构造": [[2, 2, 0], [3, 3, 2], [0, 4, 1]]},
        "delivery": {
            "起步": "J", "第一站到达": 2, "仍持有": ["A", "B", "C"],
            "甲": {"路线": ["H", "A", "B", "C"], "签收": {"A": 4, "B": 6, "C": 9}},
            "乙": {"路线": ["J", "B", "A", "C"], "签收": {"A": 6, "B": 4, "C": 11}},
        },
    }
    tested_wrong = score_suite(wrong, {})
    assert tested_wrong["total"] is None
    assert [tested_wrong["tasks"][name]["earned"] for name in wrong] == [0, 2, 4]
    report["incorrect_paths"] = tested_wrong

    extra_scene = deepcopy(text_answers(2)["script"])
    extra_scene["第四轮"]["镜头"]["E"] = ["插入镜头", 1, "环境"]
    appended_route = deepcopy(text_answers(2)["delivery"])
    appended_route["甲"]["路线"].append("S")
    numerical_verdict = deepcopy(text_answers(2)["funnel"])
    numerical_verdict["对账"]["122"]["C"] = 0
    malformed = score_suite({"script": extra_scene, "delivery": appended_route,
                             "funnel": numerical_verdict}, {})
    assert [malformed["tasks"][task]["earned"] for task in ("script", "delivery", "funnel")] == [11, 10, 12]
    report["additional_checks"] = malformed
    with TemporaryDirectory(prefix="modeltest-logging-", dir=args.out.parent) as scratch:
        logged = Path(scratch) / "pedal.mjs"
        fixture = (ROOT / "examples/pedal.mjs").read_text(encoding="utf8")
        logged.write_text("console.log('submitted fixture debug output');\n" + fixture, encoding="utf8")
        report["module_logging_check"] = score_suite({}, {"pedal": logged})
    assert report["module_logging_check"]["tasks"]["pedal"]["earned"] == 10
    report["example_text_input"] = text_answers(2)
    assert available["total"] is None and available["earned"] == 5 and available["measured_max"] == 12
    args.out.write_text(json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2) + "\n", encoding="utf-8")
    measured = [outcome["total"] for outcome in report["profiles"].values()]
    assert measured == [41, 74, 100], f"分档回放没有对上，请查 {args.out}"
    assert all(result["max"] == sum(LIMITS[task])
               for outcome in report["profiles"].values() for task, result in outcome["tasks"].items())


if __name__ == "__main__":
    main()
