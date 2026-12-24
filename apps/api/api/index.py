# Vercel serverless entrypoint: exposes the FastAPI app as an ASGI handler.
# Note: serverless = ephemeral disk; use Postgres (Neon) + S3 storage in that mode.
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.main import app  # noqa: F401
