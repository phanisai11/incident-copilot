"""Pydantic request/response models."""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field


class IncidentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    service: str = Field(min_length=1, max_length=100)
    severity: str = Field(pattern="^SEV-[1-4]$")
    description: str = ""
    auto_run: bool = True


class IncidentPatch(BaseModel):
    status: Optional[str] = None
    verdict: Optional[str] = None


class IncidentOut(BaseModel):
    id: str
    title: str
    service: str
    severity: str
    description: str
    status: str
    verdict: Optional[str] = None
    created_by: str
    created_at: float
    updated_at: float
    latest_run_id: Optional[str] = None


class RunOut(BaseModel):
    id: str
    incident_id: str
    kind: str
    status: str
    result: Optional[dict] = None
    error: Optional[str] = None
    started_at: Optional[float] = None
    finished_at: Optional[float] = None
    created_at: float


class EventOut(BaseModel):
    seq: int
    type: str
    ts: float
    payload: dict


class KeyCreate(BaseModel):
    user_name: str = Field(min_length=1, max_length=64)
    role: str = Field(default="viewer")
    label: str = ""


class KeyCreated(BaseModel):
    user: str
    role: str
    api_key: str          # shown once — only hash is stored
    key_prefix: str


class TaskCreate(BaseModel):
    agent: str = "researcher"
    task: dict = Field(default_factory=dict)


class EvalSummary(BaseModel):
    run_id: str
    dataset: str
    pass_rate: float
    mean_score: float
    verdict: str
    created_at: float


class HealthOut(BaseModel):
    status: str = "ok"
    llm: str = ""
    runs_active: int = 0


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
