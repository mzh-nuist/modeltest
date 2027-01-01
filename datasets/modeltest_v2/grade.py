"""Run ModelTest v2 on supplied answers without model or network calls."""

from argparse import ArgumentParser
import json
import os
from pathlib import Path
import subprocess

from grade_text import GRADERS


ROOT = Path(__file__).resolve().parent
STAGES = ("基础", "变更", "深水区")
LIMITS = {
    "pickup": (5, 4, 3),
    "web": (6, 4, 4),
    "save": (6, 4, 4),
    "script": (5, 4, 3),
    "funnel": (5, 5, 3),
    "pedal": (4, 3, 3),
    "warehouse": (5, 4, 3),
    "delivery": (5, 5, 3),
}


def invoke_artifact(task, artifact, playwright_module):
    if task == "web":
        runner = ROOT / "grade_web.mjs"
        env = os.environ.copy()
        if playwright_module:
            env["QA_PLAYWRIGHT_MODULE"] = str(playwright_module.resolve())
        args = ["node", str(runner), str(artifact.resolve())]
    else:
        runner = ROOT / "grade_modules.mjs"
        # Artifact evaluation sees executable paths and OS locations only.
        base = {"path", "systemroot", "windir", "temp", "tmp", "comspec", "pathext"}
        env = {name: value for name, value in os.environ.items() if name.lower() in base}
        env["NODE_NO_WARNINGS"] = "1"
        # The trusted grader launches a restricted child; it never imports the submission itself.
        args = ["node", str(runner), task, str(artifact.resolve())]
    try:
        run = subprocess.run(args, env=env, cwd=ROOT, capture_output=True, timeout=75, encoding="utf-8")
    except subprocess.TimeoutExpired:
        return {"status": "incomplete", "reason": "本地评分过程超时"}
    if run.returncode:
        return {"status": "unavailable", "reason": (run.stderr.strip() or "评分器无法运行")[:350]}
    try:
        measured = json.loads(run.stdout)
        if not isinstance(measured, dict):
            raise ValueError("评分器输出格式错误")
        return measured
    except ValueError:
        return {"status": "invalid", "reason": "评分过程未返回唯一有效结果"}


def grade_task(task, text, artifacts, playwright_module):
    maximum = sum(LIMITS[task])
    if task in GRADERS:
        if task not in text:
            return {"status": "not_run", "max": maximum}
        payload = text[task]
        if not isinstance(payload, dict):
            return {"status": "invalid", "max": maximum, "reason": "答卷必须是 JSON 对象"}
        try:
            result = GRADERS[task](payload)
        except (AttributeError, TypeError, ValueError, OverflowError):
            return {"status": "invalid", "max": maximum, "reason": "答卷字段类型无效"}
    else:
        if task not in artifacts:
            return {"status": "not_run", "max": maximum}
        result = invoke_artifact(task, artifacts[task], playwright_module)
    if "status" in result:
        return {**result, "max": maximum}
    points = [result.get(label) for label in STAGES]
    if any(type(p) is not int or not 0 <= p <= cap for p, cap in zip(points, LIMITS[task])):
        return {"status": "invalid", "max": maximum, "reason": "分档数值超出协议"}
    return {**result, "status": "scored", "earned": sum(points), "max": maximum}


def score_suite(text, artifacts, playwright_module=None):
    results = {task: grade_task(task, text, artifacts, playwright_module) for task in LIMITS}
    scored = [result for result in results.values() if result["status"] == "scored"]
    stage_totals = {stage: sum(result[stage] for result in scored) for stage in STAGES}
    totals = sum(stage_totals.values())
    return {"tasks": results, "stages": stage_totals,
            "scored_count": len(scored), "earned": totals,
            "measured_max": sum(result["max"] for result in scored),
            "total": totals if len(scored) == len(LIMITS) else None}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--text", type=Path, help="五道文本题的结构化答卷")
    parser.add_argument("--web", type=Path, help="字幕作品目录")
    parser.add_argument("--save", type=Path, help="存档模块路径")
    parser.add_argument("--pedal", type=Path, help="踏板模块路径")
    parser.add_argument("--playwright-module", type=Path, help="本机 playwright 的 JS 入口")
    args = parser.parse_args()
    text = json.loads(args.text.read_text(encoding="utf-8-sig")) if args.text else {}
    if not isinstance(text, dict):
        parser.error("文本答卷必须是 JSON 对象")
    artifacts = {key: getattr(args, key) for key in ("web", "save", "pedal") if getattr(args, key)}
    output = score_suite(text, artifacts, args.playwright_module)
    print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
