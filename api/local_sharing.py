"""Local sharing only. Run from the repository root with python -m api.local_sharing."""
import os
import sqlite3
import threading
from pathlib import Path
from .exchange import clean_local_store


def main():
    import uvicorn

    if os.getenv("VERCEL"):
        raise SystemExit("This development launcher requires a persistent local disk.")
    # Never inherit cloud database or model access for a local sharing session.
    for name in ("BRIEFREADY_SHARE_REDIS_URL", "BRIEFREADY_SHARE_REDIS_TOKEN",
                 "GEMINI_API_KEY", "GEMINI_API_KEYS"):
        os.environ.pop(name, None)
    directory = Path(os.getenv("LOCALAPPDATA") or Path.home() / ".local" / "share") / "BriefReady"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.environ.update(
        BRIEFREADY_SHARE_STORE=str(directory.resolve() / "client-links.sqlite3"),
        BRIEFREADY_AI_ENABLED="0",
        BRIEFREADY_ALLOWED_ORIGINS="http://127.0.0.1:5173,http://localhost:5173",
    )
    store = os.environ["BRIEFREADY_SHARE_STORE"]
    clean_local_store(store)
    stop = threading.Event()

    def housekeeping():
        while not stop.wait(300):
            try:
                clean_local_store(store)
            except sqlite3.Error:
                print("Local cleanup unavailable. Will retry in five minutes.")

    worker = threading.Thread(target=housekeeping, daemon=True)
    worker.start()
    try:
        uvicorn.run("api.server:app", host="127.0.0.1", port=8019, access_log=False)
    finally:
        stop.set()
        worker.join(timeout=4)


if __name__ == "__main__":
    main()
