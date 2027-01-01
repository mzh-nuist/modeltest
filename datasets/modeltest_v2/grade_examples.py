"""Offline scoring examples. Prompts and score anchors are in README.md."""

from reference import WORLDS, boxes, count_boxes, destination


FIELDS = {"柜台码": 0, "标签码": 1, "袋色": 2}


def decision(tree, world, costs, budget):
    queried = set()
    while isinstance(tree, dict):
        question = tree.get("问")
        if set(tree) != {"问", "0", "1"} or not isinstance(question, str) or question not in FIELDS:
            return "无效"
        field = FIELDS[question]
        if field in queried or costs[field] > budget:
            return "无效"
        queried.add(field)
        budget -= costs[field]
        tree = tree[str(world[field])]
    if tree == "人工":
        return "人工"
    if tree in ("A", "B"):
        return "正确" if destination(world) == tree else "错发"
    return "无效"


def score_dispatch_plan(normal, changed):
    """Score the nine replay points. The remaining three validate explanations."""
    runs = []
    for tree, costs in ((normal, (1, 1, 1)), (changed, (1, 1, 2))):
        outcomes = [decision(tree, world, costs, 2) for world in WORLDS]
        runs.append((outcomes.count("正确"), "无效" not in outcomes and "错发" not in outcomes))
    (covered, safe), (costly_covered, costly_safe) = runs
    base = (2 + (3 if covered == 8 else int(covered >= 4))) if safe else 0
    changed_score = (2 + 2 * (costly_covered == 4)) if costly_safe else 0
    return {"基础": base, "变更": changed_score, "安全发货": [covered, costly_covered],
            "决策安全": [safe, costly_safe], "解释待核分": 3}


def score_warehouse(answer):
    """Score structured submissions. Equivalent written proofs can be reviewed."""
    occupied, candidates = boxes()
    counts = list(map(count_boxes, candidates))
    min_grid = answer.get("最少构造")
    max_grid = answer.get("最多构造")
    low, high = min(counts), max(counts)
    proof = answer.get("边界证明") == {"固定堆高": [3, 3], "第一行和": [3, 4],
                                       "第三列和": [3, 4], "中心格高度": [1, 3]}
    base = ((answer.get("最少") == low) + (answer.get("最多") == high)
            + (min_grid in candidates and count_boxes(min_grid) == low)
            + (max_grid in candidates and count_boxes(max_grid) == high) + proof)

    worst_by_cell = {f"{r + 1},{c + 1}": max(sum(grid[r][c] == height for grid in candidates)
                    for height in (1, 2, 3)) for r, c in occupied}
    choice = answer.get("查验格")
    best_worst = min(worst_by_cell.values())
    valid_choice = isinstance(choice, str) and worst_by_cell.get(choice) == best_worst
    changed = ((answer.get("原有摆法") == len(candidates)) + valid_choice
               + (valid_choice and answer.get("最坏剩余") == best_worst)
               + (answer.get("逐格最坏剩余") == worst_by_cell))

    received = [count_boxes(grid) for grid in candidates if grid[1][1] == 1]
    deep = ((answer.get("更新后摆法") == len(received))
            + (answer.get("更新后最少") == min(received))
            + (answer.get("更新后最多") == max(received)))
    return {"基础": base, "变更": changed, "深水区": deep, "总分": base + changed + deep}


def demonstrate():
    adaptive = {"问": "柜台码",
                "0": {"问": "标签码", "0": "A", "1": "B"},
                "1": {"问": "袋色", "0": "A", "1": "B"}}
    costly = {**adaptive, "1": "人工"}
    limited = {"问": "标签码",
               "0": {"问": "袋色", "0": "A", "1": "人工"},
               "1": {"问": "袋色", "0": "人工", "1": "B"}}
    good = score_dispatch_plan(adaptive, costly)
    weak = score_dispatch_plan(limited, "人工")
    wrong = score_dispatch_plan({"问": "柜台码", "0": "A", "1": "B"}, adaptive)
    assert [good["基础"] + good["变更"], weak["基础"] + weak["变更"],
            wrong["基础"] + wrong["变更"]] == [9, 5, 0]
    print("取货题自动回放九分，合格策略 9，固定查两项 5，违规或错发策略 0。三分解释另核。")

    bounds = {"最少": 13, "最多": 17}
    constructive = {**bounds, "最少构造": [[2, 1, 0], [3, 1, 1], [0, 3, 2]],
                    "最多构造": [[2, 2, 0], [3, 3, 2], [0, 3, 2]],
                    "边界证明": {"固定堆高": [3, 3], "第一行和": [3, 4],
                                 "第三列和": [3, 4], "中心格高度": [1, 3]}}
    probe = {**constructive, "原有摆法": 27, "查验格": "2,2", "最坏剩余": 9,
             "逐格最坏剩余": {"1,1": 18, "1,2": 18, "2,1": 27, "2,2": 9, "2,3": 18, "3,2": 27, "3,3": 18}}
    perfect = {**probe, "更新后摆法": 9, "更新后最少": 13, "更新后最多": 15}
    fabricated_max = {**bounds, "最多构造": [[2, 2, 0], [3, 3, 2], [0, 4, 1]]}
    cases = (bounds, constructive, probe, perfect, fabricated_max)
    scores = [score_warehouse(submission)["总分"] for submission in cases]
    assert scores == [2, 5, 9, 12, 2]
    print("货架题模拟答卷，猜中区间 2/12，证明边界 5/12，选对查验 9/12，更新后也答对 12/12。")
    print("声称有最大构造但违反堆高规则的模拟答卷 2/12。")


if __name__ == "__main__":
    demonstrate()
