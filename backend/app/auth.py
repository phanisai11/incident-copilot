"""API-key auth with roles: admin / operator / viewer.

Keys are `icp_<24 hex>`; only the sha256 hash is stored. Bootstrap:
BOOTSTRAP_ADMIN_KEY env, else a key is generated on first boot and
printed to the log (never stored in plaintext).
"""
from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from typing import Optional

from fastapi import Depends, HTTPException, Request

from . import db as dbmod
from .config import Settings

ROLES = ("admin", "operator", "viewer")
ROLE_RANK = {"viewer": 0, "operator": 1, "admin": 2}


@dataclass
class Principal:
    user_id: int
    name: str
    role: str
    key_id: int


def hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def new_key() -> str:
    return "icp_" + secrets.token_hex(12)


def bootstrap(settings: Settings) -> Optional[str]:
    """Ensure an admin user+key exist. Returns plaintext key only when
    freshly generated (caller logs it once)."""
    with dbmod.db(settings.database_path) as con:
        row = con.execute(
            "SELECT id FROM users WHERE name='admin'").fetchone()
        if row:
            return None
        con.execute(
            "INSERT INTO users(name, role, created_at) VALUES(?,?,?)",
            ("admin", "admin", dbmod.now()))
        uid = con.execute("SELECT last_insert_rowid()").fetchone()[0]
        if settings.bootstrap_admin_key:
            raw = settings.bootstrap_admin_key
        else:
            raw = new_key()
            print(f"[copilot] generated admin API key: {raw}  "
                  f"(set BOOTSTRAP_ADMIN_KEY to pin it)")
        con.execute(
            "INSERT INTO api_keys(user_id,key_hash,key_prefix,label,"
            "created_at) VALUES(?,?,?,?,?)",
            (uid, hash_key(raw), raw[:10], "bootstrap", dbmod.now()))
        return raw


def _principal(con, raw_key: str) -> Optional[Principal]:
    row = con.execute(
        """SELECT k.id AS key_id, k.user_id, u.name, u.role
           FROM api_keys k JOIN users u ON u.id = k.user_id
           WHERE k.key_hash=? AND k.revoked=0""",
        (hash_key(raw_key),)).fetchone()
    if not row:
        return None
    return Principal(user_id=row["user_id"], name=row["name"],
                     role=row["role"], key_id=row["key_id"])


def require_role(*roles: str):
    """FastAPI dependency factory: Bearer key with sufficient role."""
    min_rank = min(ROLE_RANK[r] for r in roles)

    def dep(request: Request,
            settings: Settings = Depends(get_settings)) -> Principal:
        auth = request.headers.get("authorization", "")
        if not auth.lower().startswith("bearer "):
            raise HTTPException(401, "missing bearer token")
        raw = auth[7:].strip()
        with dbmod.db(settings.database_path) as con:
            p = _principal(con, raw)
        if p is None:
            raise HTTPException(401, "invalid or revoked API key")
        if ROLE_RANK[p.role] < min_rank:
            raise HTTPException(403, f"requires role: {'/'.join(roles)}")
        return p

    return dep


# late binding to avoid circular import at module load
def get_settings(request: Request) -> Settings:
    return request.app.state.settings
