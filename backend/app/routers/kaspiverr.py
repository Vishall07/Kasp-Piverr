import hashlib
import json
import re
import uuid
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.kaspiverr_models import (
    Application,
    ChatMessage,
    Feedback,
    Project,
    Submission,
    Transaction,
    UserProfile,
)
from app.models import User
from app.services.ai_verifier import verify_submission_with_orchestrator
from app.services.kaspa_service import kaspa_service
from app.services.skill_analyzer import analyze_freelancer_skills
from app.services.uploads import save_upload

router = APIRouter(prefix="/api", tags=["kaspiverr"])

#region Schemas


class KaspaWalletUpdate(BaseModel):
    kaspa_address: str | None = Field(default=None, max_length=255)
    kaspa_private_key: str | None = Field(default=None, max_length=255)


class ApplyRequest(BaseModel):
    cover_letter: str = Field(min_length=1, max_length=5000)


class ApplicationUpdateRequest(BaseModel):
    status: str | None = Field(default=None, pattern="^(PENDING|ACCEPTED|REJECTED)$")
    client_comment: str | None = Field(default=None, max_length=2000)


class ChatMessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)


class VerifyTxRequest(BaseModel):
    tx_hash: str = Field(min_length=1, max_length=255)


def _compute_payout_proof_hash(
    project_id: str,
    submission_id: str | None,
    ai_outcome: str | None,
    human_approved: bool,
    from_address: str,
    to_address: str,
    amount_tkas: float,
) -> str:
    payload = json.dumps(
        {
            "project_id": project_id,
            "submission_id": submission_id,
            "ai_outcome": ai_outcome,
            "human_approved": human_approved,
            "from_address": from_address,
            "to_address": to_address,
            "amount_tkas": amount_tkas,
        },
        sort_keys=True,
    )
    return "0x" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _infer_settlement_mode(tx_id: str | None) -> str:
    if tx_id and re.fullmatch(r"[0-9a-fA-F]{64}", tx_id.strip()):
        return "TN10"
    return "SIMULATED"
class FeedbackCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)


#endregion

#region Internal Helpers


async def _get_or_create_profile(db: AsyncSession, user_id: int) -> UserProfile:
    profile = await db.get(UserProfile, user_id)
    if profile is None:
        profile = UserProfile(user_id=user_id)
        db.add(profile)
        await db.commit()
        await db.refresh(profile)
    return profile


def _serialize_profile(profile: UserProfile, user: User) -> dict[str, Any]:
    return {
        "user_id": profile.user_id,
        "email": user.email,
        "name": user.name,
        "role": profile.role,
        "bio": profile.bio,
        "resume_url": profile.resume_url,
        "avatar_url": profile.avatar_url,
        "skills_analysis": profile.skills_analysis,
        "kaspa_address": profile.kaspa_address,
        "has_private_key": bool(profile.kaspa_private_key),
        "updated_at": profile.updated_at.isoformat() if profile.updated_at else None,
    }


def _serialize_project(project: Project, extra: dict[str, Any] | None = None) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": str(project.id),
        "client_id": project.client_id,
        "name": project.name,
        "description": project.description,
        "attachment_url": project.attachment_url,
        "external_link": project.external_link,
        "payment_tkas": float(project.payment_tkas),
        "status": project.status,
        "created_at": project.created_at.isoformat() if project.created_at else None,
    }
    if extra:
        data.update(extra)
    return data


async def _get_matched_application(db: AsyncSession, project_id: uuid.UUID) -> Application | None:
    return await db.scalar(
        select(Application).where(
            and_(Application.project_id == project_id, Application.status == "ACCEPTED")
        )
    )


async def _ensure_project_participant(
    db: AsyncSession, project_id: uuid.UUID, user_id: int
) -> tuple[Project, Application | None]:
    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    matched = await _get_matched_application(db, project_id)
    is_client = project.client_id == user_id
    is_freelancer = matched is not None and matched.freelancer_id == user_id
    if not (is_client or is_freelancer):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a participant in this project",
        )
    return project, matched


async def _execute_project_payout(
    db: AsyncSession,
    project: Project,
    freelancer_id: int,
    submission: Submission | None = None,
) -> Transaction:
    client_profile = await _get_or_create_profile(db, project.client_id)
    freelancer_profile = await _get_or_create_profile(db, freelancer_id)

    if not client_profile.kaspa_address or not client_profile.kaspa_private_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Client has not connected a Testnet-10 wallet with a private key yet.",
        )
    if not freelancer_profile.kaspa_address:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Freelancer has not set a Testnet-10 payout address yet.",
        )

    try:
        tx_result = await kaspa_service.send_tkas(
            sender_private_key=client_profile.kaspa_private_key,
            sender_address=client_profile.kaspa_address,
            receiver_address=freelancer_profile.kaspa_address,
            amount_tkas=project.payment_tkas,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Kaspa Testnet-10 transaction failed: {exc}",
        )

    tx_record = Transaction(
        project_id=project.id,
        from_address=client_profile.kaspa_address,
        to_address=freelancer_profile.kaspa_address,
        amount_tkas=project.payment_tkas,
        tx_id=tx_result["tx_id"],
        explorer_url=tx_result["explorer_url"],
        status="CONFIRMED",
    )
    db.add(tx_record)

    project.status = "COMPLETED"
    if submission is not None:
        submission.human_approved = True

    proof_hash = _compute_payout_proof_hash(
        project_id=str(project.id),
        submission_id=str(submission.id) if submission else None,
        ai_outcome=submission.ai_outcome if submission else None,
        human_approved=bool(submission.human_approved) if submission else True,
        from_address=tx_record.from_address,
        to_address=tx_record.to_address,
        amount_tkas=float(project.payment_tkas),
    )
    settlement_mode = _infer_settlement_mode(tx_record.tx_id)

    payment_msg = ChatMessage(
        project_id=project.id,
        sender_id=project.client_id,
        content=(
            f"Payout of {float(project.payment_tkas):g} TKAS sent to "
            f"{freelancer_profile.kaspa_address}."
        ),
        message_type="PAYMENT",
        metadata_json={
            "tx_id": tx_record.tx_id,
            "tx_hash": tx_record.tx_id,
            "explorer_url": tx_record.explorer_url,
            "amount_tkas": float(project.payment_tkas),
            "settlement_ms": tx_result.get("settlement_ms"),
            "settlement_mode": settlement_mode,
            "submission_proof_hash": proof_hash,
            "from_address": tx_record.from_address,
            "to_address": tx_record.to_address,
            "submission_id": str(submission.id) if submission else None,
        },
    )
    db.add(payment_msg)
    await db.commit()
    await db.refresh(tx_record)
    return tx_record


#endregion

#region Role & Profile Routes


@router.get("/profile")
async def get_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)
    return _serialize_profile(profile, current_user)


@router.put("/profile")
async def update_profile(
    role: str | None = Form(default=None),
    name: str | None = Form(default=None),
    bio: str | None = Form(default=None),
    resume: UploadFile | None = File(default=None),
    avatar: UploadFile | None = File(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)

    if role is not None:
        normalized_role = role.strip().upper()
        if normalized_role not in ("CLIENT", "FREELANCER"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Role must be CLIENT or FREELANCER",
            )
        profile.role = normalized_role

    if name is not None and name.strip():
        current_user.name = name.strip()

    if bio is not None:
        profile.bio = bio.strip()

    if resume is not None and resume.filename:
        profile.resume_url = await save_upload(resume, "resumes")

    if avatar is not None and avatar.filename:
        profile.avatar_url = await save_upload(avatar, "avatars")

    if (bio is not None or (resume is not None and resume.filename)) and (
        profile.role == "FREELANCER" or profile.bio or profile.resume_url
    ):
        profile.skills_analysis = await analyze_freelancer_skills(profile.bio, profile.resume_url)

    await db.commit()
    await db.refresh(profile)
    await db.refresh(current_user)
    return _serialize_profile(profile, current_user)


@router.post("/profile/kaspa")
async def save_kaspa_wallet(
    payload: KaspaWalletUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)

    address = payload.kaspa_address.strip() if payload.kaspa_address else None
    private_key = payload.kaspa_private_key.strip() if payload.kaspa_private_key else None

    if private_key and not address:
        try:
            address = kaspa_service.derive_address(private_key)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid Testnet-10 private key: {exc}",
            )

    if address is not None:
        if not address.startswith("kaspatest:"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Address must be a Kaspa Testnet-10 address starting with 'kaspatest:'",
            )
        profile.kaspa_address = address

    if private_key is not None:
        profile.kaspa_private_key = private_key

    await db.commit()
    await db.refresh(profile)
    return _serialize_profile(profile, current_user)


@router.post("/profile/kaspa/generate")
async def generate_kaspa_wallet(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)
    try:
        wallet = kaspa_service.generate_wallet()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to generate Kaspa wallet: {exc}",
        )

    profile.kaspa_address = wallet["kaspa_address"]
    if profile.role != "FREELANCER":
        profile.kaspa_private_key = wallet["kaspa_private_key"]
    await db.commit()
    await db.refresh(profile)

    return {
        **_serialize_profile(profile, current_user),
        "generated_private_key": wallet["kaspa_private_key"],
    }


@router.post("/kaspa/verify-tx")
async def verify_kaspa_transaction(
    payload: VerifyTxRequest,
    current_user: User = Depends(get_current_user),
):
    """Query public Kaspa TN10 REST API to verify a transaction hash on-chain."""
    _ = current_user
    return await kaspa_service.verify_transaction_on_tn10(payload.tx_hash)


@router.get("/kaspa/telemetry")
async def get_kaspa_telemetry(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return live Kaspa TN10 network telemetry and recent payment settlement timings."""
    network = await kaspa_service.get_network_telemetry()

    tx_res = await db.execute(
        select(Transaction, Project.name)
        .join(Project, Transaction.project_id == Project.id)
        .order_by(Transaction.created_at.desc())
        .limit(20)
    )
    rows = tx_res.all()

    pay_msgs_res = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.message_type == "PAYMENT")
        .order_by(ChatMessage.created_at.desc())
        .limit(50)
    )
    settlement_by_tx: dict[str, int] = {}
    proof_by_tx: dict[str, str] = {}
    mode_by_tx: dict[str, str] = {}
    for msg in pay_msgs_res.scalars().all():
        meta = msg.metadata_json or {}
        tx_id = meta.get("tx_id")
        ms = meta.get("settlement_ms")
        if isinstance(tx_id, str) and isinstance(ms, (int, float)):
            settlement_by_tx[tx_id] = int(ms)
        if isinstance(tx_id, str) and isinstance(meta.get("submission_proof_hash"), str):
            proof_by_tx[tx_id] = meta["submission_proof_hash"]
        if isinstance(tx_id, str) and isinstance(meta.get("settlement_mode"), str):
            mode_by_tx[tx_id] = meta["settlement_mode"]

    transactions = [
        {
            "id": str(tx.id),
            "project_id": str(tx.project_id),
            "project_name": proj_name,
            "from_address": tx.from_address,
            "to_address": tx.to_address,
            "amount_tkas": float(tx.amount_tkas),
            "tx_id": tx.tx_id,
            "tx_hash": tx.tx_id,
            "explorer_url": tx.explorer_url,
            "status": tx.status,
            "settlement_ms": settlement_by_tx.get(tx.tx_id),
            "settlement_mode": mode_by_tx.get(tx.tx_id) or _infer_settlement_mode(tx.tx_id),
            "submission_proof_hash": proof_by_tx.get(tx.tx_id),
            "created_at": tx.created_at.isoformat() if tx.created_at else None,
        }
        for tx, proj_name in rows
    ]

    return {
        "network": network,
        "transactions": transactions,
    }


@router.get("/profile/kaspa/balance")
async def get_kaspa_balance(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)
    if not profile.kaspa_address:
        return {
            "connected": False,
            "address": None,
            "balance_tkas": 0.0,
            "utxo_count": 0,
            "error": "No Kaspa Testnet-10 address saved yet.",
        }

    try:
        balance = await kaspa_service.get_balance(profile.kaspa_address)
        return {"connected": True, **balance}
    except Exception as exc:
        return {
            "connected": False,
            "address": profile.kaspa_address,
            "balance_tkas": 0.0,
            "utxo_count": 0,
            "error": str(exc),
        }


#endregion

#region Projects & Applications Routes


@router.post("/projects", status_code=status.HTTP_201_CREATED)
async def create_project(
    name: str = Form(..., min_length=2, max_length=200),
    description: str = Form(..., min_length=5),
    payment_tkas: Decimal = Form(...),
    external_link: str | None = Form(default=None),
    attachment: UploadFile | None = File(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)
    if profile.role != "CLIENT":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only users with the CLIENT role can create projects",
        )
    if payment_tkas <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="payment_tkas must be greater than 0",
        )

    attachment_url = None
    if attachment is not None and attachment.filename:
        attachment_url = await save_upload(attachment, "projects")

    project = Project(
        client_id=current_user.id,
        name=name.strip(),
        description=description.strip(),
        attachment_url=attachment_url,
        external_link=external_link.strip() if external_link and external_link.strip() else None,
        payment_tkas=payment_tkas,
        status="OPEN",
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return _serialize_project(project, {"application_count": 0})


@router.get("/projects")
async def list_projects(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)

    if profile.role == "CLIENT":
        result = await db.execute(
            select(Project)
            .where(Project.client_id == current_user.id)
            .order_by(Project.created_at.desc())
        )
        projects = list(result.scalars().all())
        items = []
        for proj in projects:
            apps_res = await db.execute(
                select(Application).where(Application.project_id == proj.id)
            )
            apps = list(apps_res.scalars().all())
            items.append(_serialize_project(proj, {"application_count": len(apps)}))
        return items

    # FREELANCER (or default): list all OPEN projects
    result = await db.execute(
        select(Project, User)
        .join(User, Project.client_id == User.id)
        .where(Project.status == "OPEN")
        .order_by(Project.created_at.desc())
    )
    my_apps_res = await db.execute(
        select(Application).where(Application.freelancer_id == current_user.id)
    )
    my_apps_by_project = {app.project_id: app for app in my_apps_res.scalars().all()}

    items = []
    for proj, client_user in result.all():
        my_app = my_apps_by_project.get(proj.id)
        items.append(
            _serialize_project(
                proj,
                {
                    "client_name": client_user.name or client_user.email,
                    "has_applied": my_app is not None,
                    "my_application_status": my_app.status if my_app else None,
                },
            )
        )
    return items


@router.get("/projects/history")
async def project_history(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)

    if profile.role == "CLIENT":
        proj_res = await db.execute(
            select(Project)
            .where(and_(Project.client_id == current_user.id, Project.status == "COMPLETED"))
            .order_by(Project.created_at.desc())
        )
        projects = list(proj_res.scalars().all())
    else:
        proj_res = await db.execute(
            select(Project)
            .join(Application, Application.project_id == Project.id)
            .where(
                and_(
                    Application.freelancer_id == current_user.id,
                    Application.status == "ACCEPTED",
                    Project.status == "COMPLETED",
                )
            )
            .order_by(Project.created_at.desc())
        )
        projects = list(proj_res.scalars().all())

    history = []
    for proj in projects:
        matched = await _get_matched_application(db, proj.id)
        client_user = await db.get(User, proj.client_id)
        freelancer_user = await db.get(User, matched.freelancer_id) if matched else None

        tx = await db.scalar(
            select(Transaction)
            .where(Transaction.project_id == proj.id)
            .order_by(Transaction.created_at.desc())
        )

        fb_res = await db.execute(
            select(Feedback, User)
            .join(User, Feedback.from_user_id == User.id)
            .where(Feedback.project_id == proj.id)
            .order_by(Feedback.created_at.asc())
        )
        feedback_list = [
            {
                "id": str(fb.id),
                "from_user_id": fb.from_user_id,
                "from_name": u.name or u.email,
                "to_user_id": fb.to_user_id,
                "rating": fb.rating,
                "comment": fb.comment,
                "created_at": fb.created_at.isoformat() if fb.created_at else None,
            }
            for fb, u in fb_res.all()
        ]

        pay_msg = await db.scalar(
            select(ChatMessage)
            .where(
                and_(
                    ChatMessage.project_id == proj.id,
                    ChatMessage.message_type == "PAYMENT",
                )
            )
            .order_by(ChatMessage.created_at.desc())
        )
        pay_meta = (pay_msg.metadata_json or {}) if pay_msg else {}

        history.append(
            _serialize_project(
                proj,
                {
                    "client_name": (client_user.name or client_user.email) if client_user else None,
                    "freelancer_name": (
                        (freelancer_user.name or freelancer_user.email) if freelancer_user else None
                    ),
                    "tx_id": tx.tx_id if tx else None,
                    "tx_hash": tx.tx_id if tx else None,
                    "explorer_url": tx.explorer_url if tx else None,
                    "from_address": tx.from_address if tx else None,
                    "to_address": tx.to_address if tx else None,
                    "settlement_mode": (
                        pay_meta.get("settlement_mode")
                        or (_infer_settlement_mode(tx.tx_id) if tx else "SIMULATED")
                    ),
                    "submission_proof_hash": pay_meta.get("submission_proof_hash")
                    or (
                        _compute_payout_proof_hash(
                            project_id=str(proj.id),
                            submission_id=pay_meta.get("submission_id"),
                            ai_outcome=None,
                            human_approved=True,
                            from_address=tx.from_address,
                            to_address=tx.to_address,
                            amount_tkas=float(proj.payment_tkas),
                        )
                        if tx
                        else None
                    ),
                    "paid_at": tx.created_at.isoformat() if tx and tx.created_at else None,
                    "feedback": feedback_list,
                },
            )
        )
    return history


@router.post("/projects/{project_id}/apply", status_code=status.HTTP_201_CREATED)
async def apply_to_project(
    project_id: uuid.UUID,
    payload: ApplyRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_or_create_profile(db, current_user.id)
    if profile.role != "FREELANCER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only users with the FREELANCER role can apply to projects",
        )

    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if project.status != "OPEN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Project is no longer open"
        )
    if project.client_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot apply to your own project",
        )

    existing = await db.scalar(
        select(Application).where(
            and_(
                Application.project_id == project_id,
                Application.freelancer_id == current_user.id,
            )
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already applied to this project",
        )

    application = Application(
        project_id=project_id,
        freelancer_id=current_user.id,
        cover_letter=payload.cover_letter.strip(),
        status="PENDING",
    )
    db.add(application)
    await db.commit()
    await db.refresh(application)

    return {
        "id": str(application.id),
        "project_id": str(application.project_id),
        "freelancer_id": application.freelancer_id,
        "cover_letter": application.cover_letter,
        "status": application.status,
        "client_comment": application.client_comment,
        "created_at": application.created_at.isoformat() if application.created_at else None,
    }


@router.get("/projects/{project_id}/applications")
async def list_project_applications(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if project.client_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project client can view applications",
        )

    res = await db.execute(
        select(Application, User, UserProfile)
        .join(User, Application.freelancer_id == User.id)
        .outerjoin(UserProfile, UserProfile.user_id == User.id)
        .where(Application.project_id == project_id)
        .order_by(Application.created_at.desc())
    )

    items = []
    dirty_profiles = False
    for app_row, freelancer_user, freelancer_profile in res.all():
        skills_analysis = freelancer_profile.skills_analysis if freelancer_profile else None
        if freelancer_profile and skills_analysis is None and (
            freelancer_profile.bio or freelancer_profile.resume_url
        ):
            skills_analysis = await analyze_freelancer_skills(
                freelancer_profile.bio, freelancer_profile.resume_url
            )
            freelancer_profile.skills_analysis = skills_analysis
            dirty_profiles = True

        items.append(
            {
                "id": str(app_row.id),
                "project_id": str(app_row.project_id),
                "freelancer_id": app_row.freelancer_id,
                "freelancer_name": freelancer_user.name or freelancer_user.email,
                "freelancer_email": freelancer_user.email,
                "freelancer_bio": freelancer_profile.bio if freelancer_profile else None,
                "freelancer_resume_url": (
                    freelancer_profile.resume_url if freelancer_profile else None
                ),
                "freelancer_avatar_url": (
                    freelancer_profile.avatar_url if freelancer_profile else None
                ),
                "freelancer_skills_analysis": skills_analysis,
                "freelancer_kaspa_address": (
                    freelancer_profile.kaspa_address if freelancer_profile else None
                ),
                "cover_letter": app_row.cover_letter,
                "status": app_row.status,
                "client_comment": app_row.client_comment,
                "created_at": app_row.created_at.isoformat() if app_row.created_at else None,
            }
        )
    if dirty_profiles:
        await db.commit()
    return items


@router.patch("/applications/{application_id}")
async def update_application(
    application_id: uuid.UUID,
    payload: ApplicationUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    application = await db.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found")

    project = await db.get(Project, application.project_id)
    if project is None or project.client_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project client can review this application",
        )

    if payload.client_comment is not None:
        application.client_comment = payload.client_comment.strip()

    if payload.status is not None:
        if payload.status == "ACCEPTED":
            if project.status != "OPEN":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Project already has an accepted freelancer",
                )
            application.status = "ACCEPTED"
            project.status = "IN_PROGRESS"

            # Reject other pending applications for this project
            others_res = await db.execute(
                select(Application).where(
                    and_(
                        Application.project_id == project.id,
                        Application.id != application.id,
                        Application.status == "PENDING",
                    )
                )
            )
            for other in others_res.scalars().all():
                other.status = "REJECTED"

            # Initialize project chat
            welcome_text = f"Application accepted for '{project.name}' ({float(project.payment_tkas):g} TKAS). Project is now IN_PROGRESS!"
            if application.client_comment:
                welcome_text += f"\nClient note: {application.client_comment}"

            db.add(
                ChatMessage(
                    project_id=project.id,
                    sender_id=current_user.id,
                    content=welcome_text,
                    message_type="TEXT",
                )
            )
        else:
            application.status = payload.status

    await db.commit()
    await db.refresh(application)

    return {
        "id": str(application.id),
        "project_id": str(application.project_id),
        "freelancer_id": application.freelancer_id,
        "status": application.status,
        "client_comment": application.client_comment,
        "project_status": project.status,
    }


#endregion

#region Chat, Submissions & Payout Routes


@router.get("/chats")
async def list_chats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Projects where current user is Client (IN_PROGRESS or COMPLETED) or accepted Freelancer
    res = await db.execute(
        select(Project, Application)
        .join(
            Application,
            and_(Application.project_id == Project.id, Application.status == "ACCEPTED"),
        )
        .where(
            or_(
                Project.client_id == current_user.id,
                Application.freelancer_id == current_user.id,
            )
        )
        .order_by(Project.created_at.desc())
    )

    chats = []
    for proj, app_row in res.all():
        other_user_id = (
            app_row.freelancer_id if proj.client_id == current_user.id else proj.client_id
        )
        other_user = await db.get(User, other_user_id)
        last_msg = await db.scalar(
            select(ChatMessage)
            .where(ChatMessage.project_id == proj.id)
            .order_by(ChatMessage.created_at.desc())
        )
        my_fb = await db.scalar(
            select(Feedback).where(
                and_(Feedback.project_id == proj.id, Feedback.from_user_id == current_user.id)
            )
        )

        chats.append(
            {
                "project_id": str(proj.id),
                "project_name": proj.name,
                "project_description": proj.description,
                "project_status": proj.status,
                "payment_tkas": float(proj.payment_tkas),
                "my_role_in_project": "CLIENT" if proj.client_id == current_user.id else "FREELANCER",
                "counterparty_id": other_user_id,
                "counterparty_name": (
                    (other_user.name or other_user.email) if other_user else "Unknown"
                ),
                "last_message": last_msg.content if last_msg else None,
                "last_message_at": (
                    last_msg.created_at.isoformat() if last_msg and last_msg.created_at else None
                ),
                "has_left_feedback": my_fb is not None,
            }
        )
    return chats


@router.get("/chats/{project_id}/messages")
async def get_chat_messages(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _ensure_project_participant(db, project_id, current_user.id)

    res = await db.execute(
        select(ChatMessage, User)
        .outerjoin(User, ChatMessage.sender_id == User.id)
        .where(ChatMessage.project_id == project_id)
        .order_by(ChatMessage.created_at.asc())
    )

    submissions_res = await db.execute(
        select(Submission).where(Submission.project_id == project_id)
    )
    submissions_map = {str(s.id): s for s in submissions_res.scalars().all()}

    messages = []
    for msg, sender in res.all():
        meta = dict(msg.metadata_json) if isinstance(msg.metadata_json, dict) else {}
        sub_id = meta.get("submission_id")
        if sub_id and sub_id in submissions_map:
            meta["human_approved"] = submissions_map[sub_id].human_approved

        messages.append(
            {
                "id": str(msg.id),
                "project_id": str(msg.project_id),
                "sender_id": msg.sender_id,
                "sender_name": (
                    (sender.name or sender.email) if sender else "Kaspiverr AI Verifier"
                ),
                "content": msg.content,
                "message_type": msg.message_type,
                "metadata_json": meta,
                "created_at": msg.created_at.isoformat() if msg.created_at else None,
            }
        )
    return messages


@router.post("/chats/{project_id}/messages", status_code=status.HTTP_201_CREATED)
async def post_chat_message(
    project_id: uuid.UUID,
    payload: ChatMessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _ensure_project_participant(db, project_id, current_user.id)

    msg = ChatMessage(
        project_id=project_id,
        sender_id=current_user.id,
        content=payload.content.strip(),
        message_type="TEXT",
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    return {
        "id": str(msg.id),
        "project_id": str(msg.project_id),
        "sender_id": msg.sender_id,
        "sender_name": current_user.name or current_user.email,
        "content": msg.content,
        "message_type": msg.message_type,
        "metadata_json": {},
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


@router.post("/projects/{project_id}/submit", status_code=status.HTTP_201_CREATED)
async def submit_project_work(
    project_id: uuid.UUID,
    link: str | None = Form(default=None),
    comments: str | None = Form(default=None),
    test_link: str | None = Form(default=None),
    video_link: str | None = Form(default=None),
    build_filename: str | None = Form(default=None),
    selected_criteria: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, matched = await _ensure_project_participant(db, project_id, current_user.id)
    if matched is None or matched.freelancer_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the matched freelancer can submit project deliverables",
        )
    if project.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Project must be IN_PROGRESS to submit deliverables",
        )

    file_url = None
    if file is not None and file.filename:
        file_url = await save_upload(file, "submissions")

    clean_link = link.strip() if link and link.strip() else None
    clean_test_link = test_link.strip() if test_link and test_link.strip() else clean_link
    clean_video_link = video_link.strip() if video_link and video_link.strip() else None
    clean_build_filename = build_filename.strip() if build_filename and build_filename.strip() else None
    clean_comments = comments.strip() if comments and comments.strip() else None

    if not (clean_link or clean_test_link or clean_video_link or clean_comments or file_url):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide at least a link, comments, or file upload",
        )

    # 1. Run orchestrated 3-sub-agent LLM verification (with deterministic fallback)
    ai_result = await verify_submission_with_orchestrator(
        project_id=str(project.id),
        project_name=project.name,
        project_description=project.description,
        payment_tkas=float(project.payment_tkas),
        submission={
            "link": clean_link,
            "test_link": clean_test_link,
            "video_link": clean_video_link,
            "build_filename": clean_build_filename,
            "comments": clean_comments,
            "file_url": file_url,
            "selected_criteria": selected_criteria,
        },
    )

    # 2. Save submission
    submission = Submission(
        project_id=project.id,
        freelancer_id=current_user.id,
        link=clean_test_link or clean_link,
        comments=clean_comments,
        file_url=file_url,
        ai_outcome=ai_result.outcome,
        human_approved=False,
    )
    db.add(submission)
    await db.flush()

    # 3. Post SUBMISSION message in chat
    sub_msg = ChatMessage(
        project_id=project.id,
        sender_id=current_user.id,
        content=clean_comments or "Submitted project deliverable for review.",
        message_type="SUBMISSION",
        metadata_json={
            "submission_id": str(submission.id),
            "link": clean_test_link or clean_link,
            "test_link": clean_test_link,
            "video_link": clean_video_link,
            "build_filename": clean_build_filename,
            "file_url": file_url,
            "comments": clean_comments,
            "submission_proof_hash": ai_result.proof_hash,
        },
    )
    db.add(sub_msg)

    # 4. Post AI_VERDICT message in chat
    verdict_meta: dict[str, Any] = {
        "submission_id": str(submission.id),
        "ai_outcome": ai_result.outcome,
        "summary": ai_result.summary,
        "confidence": ai_result.confidence,
        "criteria_results": ai_result.criteria_results,
        "sub_agents": ai_result.sub_agents,
        "submission_proof_hash": ai_result.proof_hash,
    }
    verdict_msg = ChatMessage(
        project_id=project.id,
        sender_id=None,
        content=f"AI Verdict: {ai_result.outcome} — {ai_result.summary}",
        message_type="AI_VERDICT",
        metadata_json=verdict_meta,
    )
    db.add(verdict_msg)
    await db.commit()
    await db.refresh(submission)

    # 5. If APPROVED, execute automatic Kaspa Testnet-10 payout
    payout_info: dict[str, Any] | None = None
    payout_error: str | None = None
    if ai_result.outcome == "APPROVED":
        try:
            tx_record = await _execute_project_payout(
                db=db,
                project=project,
                freelancer_id=current_user.id,
                submission=submission,
            )
            payout_info = {
                "tx_id": tx_record.tx_id,
                "explorer_url": tx_record.explorer_url,
                "amount_tkas": float(tx_record.amount_tkas),
            }
        except HTTPException as exc:
            payout_error = str(exc.detail)
            verdict_msg.metadata_json = {
                **verdict_meta,
                "payout_error": payout_error,
                "can_manual_approve": True,
            }
            await db.commit()

    return {
        "submission_id": str(submission.id),
        "ai_outcome": submission.ai_outcome,
        "ai_summary": ai_result.summary,
        "project_status": project.status,
        "payout": payout_info,
        "payout_error": payout_error,
    }


@router.post("/submissions/{submission_id}/approve")
async def approve_submission_and_pay(
    submission_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    submission = await db.get(Submission, submission_id)
    if submission is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found")

    project = await db.get(Project, submission.project_id)
    if project is None or project.client_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project client can approve and release payment",
        )
    if project.status == "COMPLETED" or submission.human_approved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This project has already been paid and completed",
        )

    tx_record = await _execute_project_payout(
        db=db,
        project=project,
        freelancer_id=submission.freelancer_id,
        submission=submission,
    )

    return {
        "submission_id": str(submission.id),
        "project_status": project.status,
        "tx_id": tx_record.tx_id,
        "explorer_url": tx_record.explorer_url,
        "amount_tkas": float(tx_record.amount_tkas),
    }


#endregion

#region Mutual Feedback Routes


@router.post("/projects/{project_id}/feedback", status_code=status.HTTP_201_CREATED)
async def create_feedback(
    project_id: uuid.UUID,
    payload: FeedbackCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, matched = await _ensure_project_participant(db, project_id, current_user.id)
    if project.status != "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Feedback can only be submitted after the project is COMPLETED",
        )
    if matched is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No matched freelancer found for this project",
        )

    existing = await db.scalar(
        select(Feedback).where(
            and_(Feedback.project_id == project_id, Feedback.from_user_id == current_user.id)
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already submitted feedback for this project",
        )

    to_user_id = (
        matched.freelancer_id if current_user.id == project.client_id else project.client_id
    )
    fb = Feedback(
        project_id=project_id,
        from_user_id=current_user.id,
        to_user_id=to_user_id,
        rating=payload.rating,
        comment=payload.comment.strip() if payload.comment and payload.comment.strip() else None,
    )
    db.add(fb)
    await db.commit()
    await db.refresh(fb)

    return {
        "id": str(fb.id),
        "project_id": str(fb.project_id),
        "from_user_id": fb.from_user_id,
        "to_user_id": fb.to_user_id,
        "rating": fb.rating,
        "comment": fb.comment,
        "created_at": fb.created_at.isoformat() if fb.created_at else None,
    }


@router.get("/projects/{project_id}/feedback")
async def get_project_feedback(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _ensure_project_participant(db, project_id, current_user.id)

    res = await db.execute(
        select(Feedback, User)
        .join(User, Feedback.from_user_id == User.id)
        .where(Feedback.project_id == project_id)
        .order_by(Feedback.created_at.asc())
    )
    return [
        {
            "id": str(fb.id),
            "project_id": str(fb.project_id),
            "from_user_id": fb.from_user_id,
            "from_name": u.name or u.email,
            "to_user_id": fb.to_user_id,
            "rating": fb.rating,
            "comment": fb.comment,
            "created_at": fb.created_at.isoformat() if fb.created_at else None,
        }
        for fb, u in res.all()
    ]


#endregion
