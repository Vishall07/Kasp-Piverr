import io
import json
import re
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

from app.services.llm_router import run_subagent_json
from app.services.uploads import UPLOADS_ROOT

KNOWN_SKILLS = [
    "Python",
    "FastAPI",
    "TypeScript",
    "JavaScript",
    "React",
    "Node.js",
    "Rust",
    "Go",
    "Solidity",
    "Kaspa",
    "Web3",
    "PostgreSQL",
    "Docker",
    "Kubernetes",
    "Playwright",
    "QA Testing",
    "UI/UX Design",
    "Tailwind CSS",
    "GraphQL",
    "REST API",
    "CI/CD",
    "LLM / AI Agents",
]

DEFAULT_SUGGESTIONS = [
    "QA Testing",
    "Playwright",
    "TypeScript",
    "React",
    "FastAPI",
    "Kaspa",
]


def _extract_text_from_upload(resume_url: str | None) -> tuple[str, bool, str | None]:
    """
    Read readable text from an uploaded resume file under UPLOADS_ROOT.
    Returns (extracted_text, looks_junk, junk_reason).
    """
    if not resume_url:
        return "", False, None

    rel = resume_url.lstrip("/")
    if rel.startswith("uploads/"):
        rel = rel[len("uploads/") :]
    file_path = (UPLOADS_ROOT / rel).resolve()
    if not file_path.exists() or not file_path.is_file():
        return "", False, None

    raw_bytes = file_path.read_bytes()
    if len(raw_bytes) < 16:
        return "", True, "Uploaded file is nearly empty (< 16 bytes)."

    ext = Path(file_path.name).suffix.lower()
    text = ""

    if ext == ".docx":
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                if "word/document.xml" in zf.namelist():
                    xml_bytes = zf.read("word/document.xml")
                    root = ElementTree.fromstring(xml_bytes)
                    text = " ".join(t.text for t in root.iter() if t.text)
        except Exception:
            return "", True, "Corrupted or invalid DOCX file."
    elif ext in {".txt", ".md", ".csv", ".json", ".log"}:
        text = raw_bytes.decode("utf-8", errors="ignore")
    elif ext == ".pdf":
        decoded = raw_bytes.decode("latin-1", errors="ignore")
        # Extract readable ASCII words/phrases from PDF text operators or metadata
        chunks = re.findall(r"[A-Za-z0-9][A-Za-z0-9\s,.\-+#/:()]{3,}", decoded)
        filtered = [
            c.strip()
            for c in chunks
            if not any(
                tok in c
                for tok in ("endobj", "endstream", "FlateDecode", "xref", "PDF-1.", "FontDescriptor")
            )
        ]
        text = " ".join(filtered)
    else:
        # Unknown or binary/image file uploaded as resume
        if ext in {".png", ".jpg", ".jpeg", ".gif", ".exe", ".zip", ".bin"}:
            return "", True, f"Unsupported resume file type ({ext}) — appears to be a binary/non-resume file."
        text = raw_bytes.decode("utf-8", errors="ignore")

    clean = re.sub(r"\s+", " ", text).strip()
    alpha_words = re.findall(r"[A-Za-z]{2,}", clean)

    if len(clean) < 20 or len(alpha_words) < 4:
        return clean[:500], True, "Uploaded file contains too little readable text or appears to be junk/gibberish."

    # Check for repetitive gibberish (e.g., "asdfasdfasdf" or single repeated word)
    unique_words = {w.lower() for w in alpha_words}
    if len(alpha_words) >= 8 and len(unique_words) <= 2:
        return clean[:500], True, "Uploaded file contains repetitive placeholder or junk text."

    return clean[:3000], False, None


def _heuristic_skills(bio: str, resume_text: str) -> list[str]:
    combined = f"{bio}\n{resume_text}".lower()
    found: list[str] = []
    for skill in KNOWN_SKILLS:
        token = skill.lower()
        if token in combined:
            found.append(skill)
    return found


async def analyze_freelancer_skills(
    bio: str | None,
    resume_url: str | None,
) -> dict[str, Any]:
    """
    Extract highlighted skills from freelancer bio + uploaded resume file.
    Detects junk/low-signal files and provides AI skill suggestions to add.
    """
    clean_bio = (bio or "").strip()
    resume_text, heuristic_junk, heuristic_junk_reason = _extract_text_from_upload(resume_url)
    heuristic_found = _heuristic_skills(clean_bio, resume_text)

    llm_json, llm_meta = await run_subagent_json(
        tier="fast",
        system_prompt=(
            "You are an AI talent & resume analyzer for a micro-freelancing platform. "
            "Given a freelancer's bio and extracted text from their uploaded resume file, "
            "extract concrete technical/domain skills, detect whether the uploaded file is junk/gibberish/empty/irrelevant, "
            "and suggest 4-6 relevant skills they should add to strengthen their profile. "
            "Return strict JSON: "
            '{"skills": [str], "is_junk_file": bool, "junk_reason": str|null, '
            '"suggested_skills": [str], "summary": str}.'
        ),
        user_prompt=json.dumps(
            {
                "bio": clean_bio,
                "resume_url": resume_url,
                "resume_extracted_text": resume_text[:2000],
                "heuristic_junk_flag": heuristic_junk,
                "heuristic_junk_reason": heuristic_junk_reason,
            }
        ),
    )

    if llm_json and isinstance(llm_json.get("skills"), list):
        skills = [str(s).strip() for s in llm_json["skills"] if str(s).strip()][:12]
        if not skills and heuristic_found:
            skills = heuristic_found
        is_junk = bool(llm_json.get("is_junk_file", False)) or heuristic_junk
        junk_reason = (
            str(llm_json.get("junk_reason")).strip()
            if llm_json.get("junk_reason")
            else heuristic_junk_reason
        )
        suggested = [
            str(s).strip()
            for s in (llm_json.get("suggested_skills") or [])
            if str(s).strip() and str(s).strip().lower() not in {x.lower() for x in skills}
        ][:6]
        if not suggested:
            suggested = [s for s in DEFAULT_SUGGESTIONS if s.lower() not in {x.lower() for x in skills}][:5]
        summary = str(llm_json.get("summary") or "").strip() or (
            "Uploaded file flagged as low-signal/junk; consider adding verified skills."
            if is_junk
            else f"Extracted {len(skills)} skill(s) from profile bio and resume."
        )
        return {
            "skills": skills,
            "is_junk_file": is_junk,
            "junk_reason": junk_reason,
            "suggested_skills": suggested,
            "summary": summary,
            "used_llm": bool(llm_meta.get("used_llm")),
            "model": llm_meta.get("model"),
        }

    # Deterministic fallback
    suggested = [s for s in DEFAULT_SUGGESTIONS if s.lower() not in {x.lower() for x in heuristic_found}][:5]
    summary = (
        heuristic_junk_reason
        if heuristic_junk and heuristic_junk_reason
        else f"Extracted {len(heuristic_found)} skill(s) from bio and uploaded file."
    )
    return {
        "skills": heuristic_found,
        "is_junk_file": heuristic_junk,
        "junk_reason": heuristic_junk_reason,
        "suggested_skills": suggested,
        "summary": summary,
        "used_llm": False,
        "model": llm_meta.get("model"),
    }
