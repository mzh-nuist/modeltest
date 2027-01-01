"""Offline reference for the ModelTest v2 release candidate."""

from argparse import ArgumentParser
from functools import cache
from heapq import heappop, heappush
from itertools import product
from math import cos, hypot, isclose, radians, sin, sqrt
from pathlib import Path


WORLDS = tuple(product((0, 1), repeat=3))
ROADS = {"SH": 2, "SJ": 2, "AH": 2, "BH": 4, "HJ": 2, "BJ": 2, "CJ": 3, "AB": 2, "BC": 3, "AC": 5}
DEADLINES = {"A": 6, "B": 6, "C": 11}
TOP = ((1, 1, 0), (1, 1, 1), (0, 1, 1))
FRONT, SIDE = (3, 3, 2), (2, 3, 3)


def destination(world):
    desk, tag, bag = world
    return "B" if (bag if desk else tag) else "A"


def pickup_policy(costs, budget, only_first=None):
    @cache
    def search(worlds, remaining, questions):
        if len({destination(world) for world in worlds}) == 1:
            return len(worlds)
        best = 0
        for field in questions:
            if costs[field] > remaining:
                continue
            remaining_questions = tuple(q for q in questions if q != field)
            groups = tuple(tuple(w for w in worlds if w[field] == bit) for bit in (0, 1))
            if not all(groups):
                continue
            best = max(best, sum(search(group, remaining - costs[field], remaining_questions)
                                 for group in groups))
        return best

    if only_first is None:
        return search(WORLDS, budget, (0, 1, 2))
    return sum(search(tuple(w for w in WORLDS if w[only_first] == bit),
                      budget - costs[only_first], tuple(i for i in range(3) if i != only_first))
               for bit in (0, 1))


def boxes():
    occupied = tuple((r, c) for r, row in enumerate(TOP) for c, filled in enumerate(row) if filled)
    stacks = []
    for heights in product((1, 2, 3), repeat=len(occupied)):
        grid = [[0] * 3 for _ in TOP]
        for (row, col), height in zip(occupied, heights):
            grid[row][col] = height
        if tuple(max(line) for line in grid) != SIDE:
            continue
        if tuple(max(col) for col in zip(*grid)) != FRONT:
            continue
        stacks.append(grid)
    return occupied, stacks


def count_boxes(stack):
    return sum(map(sum, stack))


def dispatch(start, closed):
    queue = [(2, start, frozenset(), (start,))]
    visited = set()
    while queue:
        time, node, delivered, path = heappop(queue)
        if node in DEADLINES:
            delivered = delivered | {node}
        if len(delivered) == len(DEADLINES):
            return time, path
        state = (node, delivered)
        if state in visited:
            continue
        visited.add(state)
        for road, minutes in ROADS.items():
            if node not in road or road == closed:
                continue
            step = road.replace(node, "")
            arrival = time + minutes
            if any(arrival > due for job, due in DEADLINES.items() if job not in delivered):
                continue
            heappush(queue, (arrival, step, delivered, (*path, step)))
    return None


def pedal_knee(hip, axle, angle, crank, lengths):
    theta = radians(angle)
    foot = axle[0] + crank * cos(theta), axle[1] + crank * sin(theta)
    dx, dy = foot[0] - hip[0], foot[1] - hip[1]
    distance = hypot(dx, dy)
    thigh, shin = lengths
    if distance <= 1e-9:
        return (hip[0], hip[1] + thigh) if isclose(thigh, shin, rel_tol=0, abs_tol=1e-9) else None
    if distance < abs(thigh - shin) - 1e-9 or distance > thigh + shin + 1e-9:
        return None
    forward = (thigh ** 2 - shin ** 2 + distance ** 2) / (2 * distance)
    left = sqrt(max(0, thigh ** 2 - forward ** 2))
    return (hip[0] + (forward * dx - left * dy) / distance,
            hip[1] + (forward * dy + left * dx) / distance)


def verify():
    assert pickup_policy((1, 1, 1), 2) == 8
    assert [pickup_policy((1, 1, 1), 2, i) for i in range(3)] == [8, 4, 4]
    assert pickup_policy((1, 1, 2), 2) == 4
    assert pickup_policy((1, 1, 1), 1) == 0

    assert (40 + 90, 420 + 92) == (130, 512)
    organic_totals = [organic for organic in range(601) if 0 <= 420 - organic <= 400]
    assert (organic_totals[0], organic_totals[-1]) == (20, 420)
    assert 200 in organic_totals and 350 in organic_totals
    assert 2 * (420 - 122) < 600 < 2 * (420 - 118)

    occupied, stacks = boxes()
    counts = list(map(count_boxes, stacks))
    assert (len(stacks), min(counts), max(counts)) == (27, 13, 17)
    worst = {cell: max(sum(stack[cell[0]][cell[1]] == n for stack in stacks) for n in (1, 2, 3))
             for cell in occupied}
    assert min(worst.values()) == 9 and [cell for cell, n in worst.items() if n == 9] == [(1, 1)]
    filtered = [count_boxes(stack) for stack in stacks if stack[1][1] == 1]
    assert (len(filtered), min(filtered), max(filtered)) == (9, 13, 15)

    assert dispatch("H", "BJ") == (9, ("H", "A", "B", "C"))
    assert dispatch("H", "BC") == (11, ("H", "A", "B", "J", "C"))
    assert dispatch("J", "BJ") is None
    assert dispatch("J", "BC") == (11, ("J", "B", "A", "C"))

    for angle in (0, 30, 135, 180, 270, 360):
        hip, axle, crank, lengths = (0, 6), (0, 0), 1, (4, 4)
        knee = pedal_knee(hip, axle, angle, crank, lengths)
        foot = cos(radians(angle)), sin(radians(angle))
        assert isclose(hypot(knee[0] - hip[0], knee[1] - hip[1]), 4, abs_tol=1e-7)
        assert isclose(hypot(knee[0] - foot[0], knee[1] - foot[1]), 4, abs_tol=1e-7)
        assert (foot[0] - hip[0]) * (knee[1] - hip[1]) - (foot[1] - hip[1]) * (knee[0] - hip[0]) > 0
    assert pedal_knee((0, 9), (0, 0), 270, 1, (4, 4)) is None
    tangent = pedal_knee((0, 9), (0, 0), 90, 1, (4, 4))
    assert hypot(tangent[0], tangent[1] - 5) < 1e-9
    assert pedal_knee((1, 0), (0, 0), 0, 1, (4, 4)) == (1, 4)
    print("断言通过：查证策略 8/4/0，证据可反驳，货架 27 种，换场 9/11 分钟，踏板可达与不可达。")


def draw_boxes(font_path):
    from PIL import Image, ImageDraw, ImageFont

    def font(size):
        return ImageFont.truetype(font_path, size)

    image = Image.new("RGB", (1050, 475), "#F1EEE7")
    draw = ImageDraw.Draw(image)
    draw.text((44, 30), "展品仓的三张投影", font=font(45), fill="#192A27")
    draw.text((46, 95), "俯视看占位，前视和右视看最高层", font=font(25), fill="#46534C")
    step, start_y = 70, 185
    # Depth is printed left to right in the side view to avoid perspective conventions.
    panels = [
        (48, "俯视占位", TOP, ("1 深", "2 深", "3 深"), ("1 列", "2 列", "3 列")),
        (405, "从前看", [[h >= level for h in FRONT] for level in (3, 2, 1)],
         ("3 层", "2 层", "1 层"), ("1 列", "2 列", "3 列")),
        (760, "从右看", [[h >= level for h in SIDE] for level in (3, 2, 1)],
         ("3 层", "2 层", "1 层"), ("1 深", "2 深", "3 深")),
    ]
    for left, label, grid, rows, cols in panels:
        draw.text((left + 45, 144), label, font=font(28), fill="#223F39")
        for r, cells in enumerate(grid):
            draw.text((left, start_y+r*step+30), rows[r], font=font(19), fill="#313B35", anchor="lm")
            for c, filled in enumerate(cells):
                x, y = left+45+c*step, start_y+r*step
                draw.rounded_rectangle((x, y, x+61, y+61), radius=7,
                                       fill="#267666" if filled else "#FCFBF8", outline="#9AABA2", width=2)
        for c, name in enumerate(cols):
            draw.text((left+75+c*step, start_y+232), name, font=font(19), fill="#313B35", anchor="mm")
    image.save(Path(__file__).with_name("warehouse-views.png"))


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--render-font", help="Generate the supplied image with a CJK font file")
    args = parser.parse_args()
    verify()
    if args.render_font:
        draw_boxes(args.render_font)
