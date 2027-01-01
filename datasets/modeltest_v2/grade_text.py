"""Grade the five structured text answers in ModelTest v2."""

from fractions import Fraction
from math import isfinite

from grade_examples import score_dispatch_plan, score_warehouse
from reference import DEADLINES, ROADS, WORLDS, destination, dispatch, pickup_policy


def score_pickup(answer):
    grading = score_dispatch_plan(answer.get("普通"), answer.get("袋色涨价"))
    proof = answer.get("证明") or {}
    first = proof.get("各首问覆盖")
    expected = {field: pickup_policy((1, 1, 1), 2, i)
                for i, field in enumerate(("柜台码", "标签码", "袋色"))}
    pair = proof.get("只查袋色反例")
    witness = False
    if isinstance(pair, list) and len(pair) == 2 and all(
        isinstance(world, list) and tuple(world) in WORLDS for world in pair
    ):
        a, b = pair
        witness = a[2] == b[2] and destination(a) != destination(b)
    ambiguity = proof.get("不查袋色仍有歧义的柜台码") == 1
    used_budget = proof.get("袋色花费") == 2 and proof.get("总预算") == 2
    grading["深水区"] = int(first == expected) + int(witness and used_budget) + int(ambiguity)
    grading.pop("解释待核分")
    return grading


# Each tuple is (caption, duration, soundtrack), in its effective shooting order.
ORIGINAL = {"A": ["入口", 6, "环境"], "B": ["出发", 5, "口播"],
            "C": ["靠岸", 6, "环境"], "D": ["散场", 4, "无声"]}


def field(answer, scene, i):
    value = answer.get("镜头", {}).get(scene)
    return value[i] if isinstance(value, list) and len(value) == 3 else None


def unchanged_op(answer, before, skipped):
    if set(answer.get("镜头", {})) != set(before):
        return False
    return all(field(answer, scene, i) == record[i]
               for scene, record in before.items() for i in range(3) if (scene, i) not in skipped)


def score_script(answer):
    merged = answer.get("第二轮") or {}
    rollback = answer.get("第三轮") or {}
    final = answer.get("第四轮") or {}
    base = (int(merged.get("顺序") == ["C", "A", "B", "D"])
            + int(field(merged, "A", 0) == "入口看左")
            + int(field(merged, "C", 1) == 8 and unchanged_op(
                merged, ORIGINAL, {("A", 0), ("C", 1), ("B", 2)}))
            + 2 * int(field(merged, "B", 2) == "口播" and merged.get("待确认") == ["B音轨"]))
    fixed = {**ORIGINAL, "A": ["入口看左", 6, "环境"], "B": ["出发", 5, "无声"],
             "C": ["靠岸", 8, "环境"]}
    changed = (2 * int(rollback.get("顺序") == list(ORIGINAL) and rollback.get("移动D") is False)
               + int(field(rollback, "B", 2) == "无声" and rollback.get("待确认") == [])
               + int(unchanged_op(rollback, fixed, {("B", 2)})))
    deep = (int(field(final, "C", 1) == 7)
            + int(final.get("顺序") == list(ORIGINAL) and field(final, "B", 2) == "无声")
            + int(final.get("改动") == ["C时长"] and unchanged_op(final, fixed, {("C", 1)})))
    return {"基础": base, "变更": changed, "深水区": deep}


def percent_close(value, fraction):
    return (type(value) in (int, float) and isfinite(value)
            and abs(value - 100 * fraction) <= 0.005001)


def witness_claim(pair, claim):
    if (not isinstance(pair, list) or len(pair) != 2 or any(type(v) is not int for v in pair)):
        return False
    organic, paid = pair
    return (0 <= organic <= 600 and 0 <= paid <= 400 and organic + paid == 420
            and (organic > 300) == claim)


def score_funnel(answer):
    rates = answer.get("分组百分比") or {}
    totals = answer.get("合并百分比") or {}
    verdicts = answer.get("判断") or {}
    accounts = answer.get("对账") or {}
    expected = {"旧首次": Fraction(40, 100), "新首次": Fraction(420, 1000),
                "旧老观众": Fraction(90, 100), "新老观众": Fraction(92, 100)}
    base = int(all(percent_close(rates.get(name), expected[name]) for name in ("旧首次", "新首次")))
    base += int(all(percent_close(rates.get(name), expected[name]) for name in ("旧老观众", "新老观众")))
    base += int(verdicts.get("A") is False and verdicts.get("B") is True)
    base += int(percent_close(totals.get("旧"), Fraction(130, 200))
                and percent_close(totals.get("新"), Fraction(512, 1100)))
    base += int(answer.get("新版首次占比更高") is True)
    changed = (int(verdicts.get("C") == "未知")
               + 2 * int(answer.get("自然报名区间") == [20, 420])
               + int(witness_claim(answer.get("支持C"), True))
               + int(witness_claim(answer.get("反驳C"), False)))
    def account_ok(key, count, verdict):
        row = accounts.get(key) or {}
        return row.get("自然报名") == count and row.get("C") is verdict

    deep = (int(account_ok("122", 298, False))
            + int(account_ok("118", 302, True))
            + int(answer.get("因果可判定") is False))
    return {"基础": base, "变更": changed, "深水区": deep}


def replay(start, path, closed):
    if (start not in ("H", "J") or not isinstance(path, list) or not path or path[0] != start
            or any(not isinstance(v, str) or v not in "SHAJBC" or len(v) != 1 for v in path)):
        return {}
    clock, arrivals = 2, {}
    for i, (origin, target) in enumerate(zip(path, path[1:]), start=1):
        road = "".join(sorted((origin, target)))
        if road not in ROADS or road == closed:
            return {}
        clock += ROADS[road]
        if target in DEADLINES and target not in arrivals:
            arrivals[target] = clock
        if len(arrivals) == len(DEADLINES):
            return arrivals if i == len(path) - 1 else {}
    return arrivals


def score_delivery(answer):
    start = answer.get("起步")
    branches = (answer.get("甲") or {}, answer.get("乙") or {})
    roads = ("BJ", "BC")
    correct, optimal = [], []
    for branch, road in zip(branches, roads):
        arrivals = replay(start, branch.get("路线"), road)
        valid = (arrivals.keys() == DEADLINES.keys()
                 and all(arrivals[job] <= due for job, due in DEADLINES.items())
                 and arrivals == branch.get("签收"))
        correct.append(valid)
        target = dispatch(start, road) if start in ("H", "J") else None
        optimal.append(valid and bool(target) and max(arrivals.values()) == target[0])
    base = (3 * int(start == "H")
            + int(start in ("H", "J") and answer.get("第一站到达") == 2)
            + int(answer.get("仍持有") == ["A", "B", "C"]))
    changed = 2 * sum(optimal) + int(all(correct))
    evidence = answer.get("下界证明") or {}
    common = evidence.get("H起步最早到C") == 7 and evidence.get("先完成AB的最早时刻") == 6
    deep = (int(evidence.get("J起步甲最早到B") == 8)
            + int(common and evidence.get("甲B到C最少") == 3)
            + int(common and evidence.get("乙B到C最少") == 5))
    return {"基础": base, "变更": changed, "深水区": deep}


GRADERS = {
    "pickup": score_pickup, "script": score_script, "funnel": score_funnel,
    "warehouse": score_warehouse, "delivery": score_delivery,
}
