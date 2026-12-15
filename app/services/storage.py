"""Local disk storage for farm uploads and analysis images. Swap for S3/GCS later."""

import shutil
import uuid
from pathlib import Path

from app.config import get_settings


def root() -> Path:
    return Path(get_settings().storage_dir).resolve()


def save(farm_id: str, data: bytes, ext: str, folder: str = "files") -> str:
    """Store bytes and return the path relative to the storage root."""
    rel = Path("farms") / farm_id / folder / f"{uuid.uuid4().hex}{ext}"
    full = root() / rel
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_bytes(data)
    return rel.as_posix()


def path(rel: str) -> Path:
    full = (root() / rel).resolve()
    if root() not in full.parents:  # never serve anything outside the storage folder
        raise ValueError("invalid storage path")
    return full


def read(rel: str) -> bytes:
    return path(rel).read_bytes()


def delete(rel: str) -> None:
    try:
        path(rel).unlink(missing_ok=True)
    except ValueError:
        pass


def delete_farm_files(farm_id: str) -> None:
    shutil.rmtree(root() / "farms" / farm_id, ignore_errors=True)
