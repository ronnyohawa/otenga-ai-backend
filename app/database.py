from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

_url = get_settings().database_url
engine = create_engine(
    _url,
    # Postgres returns timestamps in the session time zone; keep it UTC like the rest of the app.
    connect_args={"check_same_thread": False} if _url.startswith("sqlite") else {"options": "-c timezone=UTC"},
    # Hosted Postgres closes idle connections; check each one before use.
    pool_pre_ping=not _url.startswith("sqlite"),
)
if _url.startswith("sqlite"):
    from sqlalchemy import event

    @event.listens_for(engine, "connect")
    def _sqlite_foreign_keys(dbapi_conn, _record) -> None:
        # SQLite ignores foreign keys (and ON DELETE CASCADE) unless this is switched on per connection
        dbapi_conn.execute("PRAGMA foreign_keys=ON")


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from app import models  # noqa: F401  (register models)

    Base.metadata.create_all(bind=engine)
    _add_missing_columns()


def _add_missing_columns() -> None:
    """Add new columns to tables that already exist (create_all only creates new tables).

    Only handles columns that are nullable or have a server default, which is all this
    app adds. Move to Alembic migrations before production.
    """
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in existing:
                    continue
                if not col.nullable and col.server_default is None:
                    raise RuntimeError(f"Cannot add required column {table.name}.{col.name} automatically")
                ddl = col.type.compile(dialect=engine.dialect)
                default = ""
                if col.server_default is not None:
                    arg = col.server_default.arg
                    sql = arg if isinstance(arg, str) else str(arg.compile(dialect=engine.dialect))
                    default = f" DEFAULT {sql}"
                conn.execute(text(f'ALTER TABLE {table.name} ADD COLUMN {col.name} {ddl}{default}'))
