# Alembic
Models live in `app/models.py`. For dev, tables auto-create on startup (SQLite).
For production Postgres: `alembic init alembic`, set `sqlalchemy.url` from `DATABASE_URL`
in `alembic/env.py`, import `app.db.Base` + `app.models`, then
`alembic revision --autogenerate -m init && alembic upgrade head`.
