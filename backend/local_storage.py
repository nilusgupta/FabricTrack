"""Self-hosted (EC2 + Nginx) upload sink.

This app is operated by the owner on their own AWS EC2 instance where
`/opt/fabrictrack/uploads/` is a persistent EBS volume served directly by
Nginx. When `LOCAL_UPLOADS_DIR` is unset — e.g. on an ephemeral platform
pod — nothing here is used and the caller falls back to Emergent Object
Storage.
"""
import os
import logging

logger = logging.getLogger(__name__)


def uploads_dir() -> str | None:
    """Persistent host volume configured by the self-hosted deployment."""
    return os.environ.get("LOCAL_UPLOADS_DIR")


def write_bytes(directory: str, filename: str, data: bytes) -> int:
    """Persist bytes onto the configured host volume. Returns bytes written."""
    from pathlib import Path
    Path(directory).mkdir(parents=True, exist_ok=True)
    return Path(directory, filename).write_bytes(data)


def read_bytes(directory: str, relative_path: str) -> bytes | None:
    full = os.path.join(directory, relative_path)
    if not os.path.isfile(full):
        return None
    with open(full, "rb") as fh:
        return fh.read()
