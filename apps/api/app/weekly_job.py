"""CLI entry point for a scheduler/cron: `python -m app.weekly_job [--force]`.
Sends due weekly prompts for every enabled storyteller."""
import sys
from .db import Base, engine, SessionLocal
from . import models  # noqa: F401
from .routers import prompts
from .routers.weekly import run_weekly

if __name__ == "__main__":
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try:
        prompts.seed_prompts(db)
        for r in run_weekly(db, force="--force" in sys.argv):
            print(r)
    finally:
        db.close()
