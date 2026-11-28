import re
import uuid
from pathlib import Path

from fastapi import UploadFile

#region File Upload Helpers

UPLOADS_ROOT = Path(__file__).resolve().parents[2] / "uploads"
UPLOADS_ROOT.mkdir(parents=True, exist_ok=True)


def _sanitize_filename(filename: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename).name)
    return clean[:120] or "file"


async def save_upload(file: UploadFile, subdir: str) -> str:
    """Persist an uploaded file under ./uploads/<subdir>/ and return its public /uploads URL."""
    target_dir = UPLOADS_ROOT / subdir
    target_dir.mkdir(parents=True, exist_ok=True)

    safe_name = _sanitize_filename(file.filename or "upload")
    stored_name = f"{uuid.uuid4().hex}_{safe_name}"
    dest = target_dir / stored_name

    content = await file.read()
    dest.write_bytes(content)
    return f"/uploads/{subdir}/{stored_name}"


#endregion
