import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def save_and_render(report, path):
    path = path.resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    subprocess.run(
        [str(ROOT / "node_modules/.bin/oxfmt"), str(path)], cwd=ROOT, check=True
    )
    subprocess.run(
        ["uv", "run", str(Path(__file__).with_name("plot.py")), str(path)], check=True
    )
