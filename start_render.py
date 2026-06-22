from __future__ import annotations

import os
import signal
import subprocess
import sys
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent
PORT = os.getenv("PORT", "8000").strip() or "8000"

# Важливо для Render: monitor_map.py і ukraine_alarm_api.py мають відправляти
# події не на зовнішній URL, а всередину цього ж контейнера.
os.environ["BACKEND_URL"] = os.getenv("BACKEND_URL") or f"http://127.0.0.1:{PORT}/api/event"

PROCESSES: list[tuple[str, subprocess.Popen]] = []


def truthy(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on", "y", "так"}


def env_present(*names: str) -> bool:
    return all(bool(os.getenv(name, "").strip()) for name in names)


def start_process(name: str, cmd: list[str]) -> subprocess.Popen:
    print(f"[START] {name}: {' '.join(cmd)}", flush=True)
    proc = subprocess.Popen(cmd, cwd=str(ROOT), env=os.environ.copy())
    PROCESSES.append((name, proc))
    return proc


def terminate_all() -> None:
    print("[STOP] Завершення процесів...", flush=True)
    for name, proc in PROCESSES:
        if proc.poll() is None:
            print(f"[STOP] {name}", flush=True)
            try:
                proc.terminate()
            except Exception as exc:
                print(f"[WARN] Не вдалося terminate {name}: {exc}", flush=True)

    deadline = time.time() + 12
    for name, proc in PROCESSES:
        while proc.poll() is None and time.time() < deadline:
            time.sleep(0.2)
        if proc.poll() is None:
            print(f"[KILL] {name}", flush=True)
            try:
                proc.kill()
            except Exception as exc:
                print(f"[WARN] Не вдалося kill {name}: {exc}", flush=True)


def handle_signal(signum, frame) -> None:  # noqa: ANN001
    print(f"[SIGNAL] {signum}", flush=True)
    terminate_all()
    raise SystemExit(0)


def maybe_start_workers() -> None:
    disable_tg = truthy(os.getenv("DISABLE_TELEGRAM_MONITOR"), default=False)
    disable_alarm = truthy(os.getenv("DISABLE_UKRAINE_ALARM_API"), default=False)

    if disable_tg:
        print("[SKIP] Telegram monitor вимкнено DISABLE_TELEGRAM_MONITOR=1", flush=True)
    elif env_present("API_ID", "API_HASH", "STRING_SESSION"):
        start_process("telegram-monitor", [sys.executable, "monitor_map.py"])
    else:
        print(
            "[SKIP] Telegram monitor не запущено: потрібні API_ID, API_HASH, STRING_SESSION.",
            flush=True,
        )

    if disable_alarm:
        print("[SKIP] Ukraine Alarm API вимкнено DISABLE_UKRAINE_ALARM_API=1", flush=True)
    elif env_present("UKRAINE_ALARM_API_TOKEN"):
        start_process("ukraine-alarm-api", [sys.executable, "ukraine_alarm_api.py"])
    else:
        print(
            "[SKIP] Ukraine Alarm API не запущено: потрібен UKRAINE_ALARM_API_TOKEN.",
            flush=True,
        )


def main() -> int:
    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    print("=" * 72, flush=True)
    print("telegram_alert_map — Render/FastAPI launcher", flush=True)
    print(f"PORT: {PORT}", flush=True)
    print(f"BACKEND_URL: {os.environ['BACKEND_URL']}", flush=True)
    print("=" * 72, flush=True)

    server = start_process(
        "fastapi-server",
        [sys.executable, "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", PORT],
    )

    # Даємо FastAPI кілька секунд підняти /api/event, потім стартуємо воркери.
    time.sleep(float(os.getenv("WORKER_START_DELAY_SECONDS", "4")))
    maybe_start_workers()

    try:
        while True:
            code = server.poll()
            if code is not None:
                print(f"[EXIT] fastapi-server завершився з кодом {code}", flush=True)
                terminate_all()
                return int(code or 0)

            for name, proc in list(PROCESSES):
                if name == "fastapi-server":
                    continue
                worker_code = proc.poll()
                if worker_code is not None:
                    print(f"[WARN] {name} завершився з кодом {worker_code}", flush=True)
                    PROCESSES.remove((name, proc))

                    # За замовчуванням не валимо сайт, якщо впав monitor.
                    # Якщо потрібно рестартити воркери — постав RESTART_WORKERS=1.
                    if truthy(os.getenv("RESTART_WORKERS"), default=False):
                        time.sleep(5)
                        if name == "telegram-monitor" and env_present("API_ID", "API_HASH", "STRING_SESSION"):
                            start_process("telegram-monitor", [sys.executable, "monitor_map.py"])
                        elif name == "ukraine-alarm-api" and env_present("UKRAINE_ALARM_API_TOKEN"):
                            start_process("ukraine-alarm-api", [sys.executable, "ukraine_alarm_api.py"])

            time.sleep(5)
    finally:
        terminate_all()


if __name__ == "__main__":
    raise SystemExit(main())
