import asyncio
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app import kaspiverr_models  # noqa: F401 - registers Kaspiverr tables on Base.metadata
from app.auth import router as auth_router
from app.config import settings
from app.database import Base, engine, get_db
from app.kaspa import get_kaspa_status
from app.models import Item, User  # noqa: F401
from app.routers.kaspiverr import router as kaspiverr_router
from app.services.kaspa_service import kaspa_service
from app.services.uploads import UPLOADS_ROOT

#region App Lifespan & Initialization


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        for stmt in (
            "ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500)",
            "ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS skills_analysis JSONB",
        ):
            try:
                await conn.execute(text(stmt))
            except Exception:
                pass
    kaspa_connect_task = asyncio.create_task(kaspa_service.connect())
    yield
    if not kaspa_connect_task.done():
        kaspa_connect_task.cancel()
        try:
            await kaspa_connect_task
        except asyncio.CancelledError:
            pass
    await kaspa_service.disconnect()
    await engine.dispose()


app = FastAPI(title="Kas-Piverr API", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_ROOT)), name="uploads")

app.include_router(auth_router)
app.include_router(kaspiverr_router)

#endregion

#region Health & Starter Endpoints


class ItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ItemRead(BaseModel):
    id: int
    title: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


@app.get("/api/health")
async def health_check(db: AsyncSession = Depends(get_db)):
    postgres_ok = False
    postgres_error = None
    try:
        await db.execute(text("SELECT 1"))
        postgres_ok = True
    except Exception as exc:
        postgres_error = str(exc)

    kaspa = await get_kaspa_status()
    return {
        "status": "ok" if postgres_ok else "degraded",
        "postgres": {"connected": postgres_ok, "error": postgres_error},
        "kaspa": kaspa,
    }


@app.get("/api/kaspa/info")
async def kaspa_info():
    return await get_kaspa_status()


@app.get("/api/items", response_model=list[ItemRead])
async def list_items(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Item).order_by(Item.id.desc()))
    return list(result.scalars().all())


@app.post("/api/items", response_model=ItemRead, status_code=status.HTTP_201_CREATED)
async def create_item(payload: ItemCreate, db: AsyncSession = Depends(get_db)):
    item = Item(title=payload.title.strip())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@app.delete("/api/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: int, db: AsyncSession = Depends(get_db)):
    item = await db.get(Item, item_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")
    await db.delete(item)
    await db.commit()


#endregion
