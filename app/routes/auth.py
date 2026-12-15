from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_serializer, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import CurrentUser, create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])
DB = Annotated[Session, Depends(get_db)]


def _phone(v: str | None) -> str | None:
    from app.services.sms import normalize_phone

    if v is None or not v.strip():
        return None
    return normalize_phone(v)


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    phone_number: str | None = Field(default=None, description="For SMS, e.g. +254712345678 or 0712345678")

    @field_validator("phone_number")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        return _phone(v)

    @field_validator("password")
    @classmethod
    def strong_enough(cls, v: str) -> str:
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one letter and one number")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: EmailStr
    full_name: str
    phone_number: str | None = None
    sms_enabled: bool = True
    sms_alerts_enabled: bool = True
    created_at: datetime

    @field_serializer("created_at")
    def _utc(self, v: datetime) -> str:
        # SQLite drops timezone info; all stored times are UTC.
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)
        return v.isoformat().replace("+00:00", "Z")


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


def _auth_response(user: User) -> AuthResponse:
    token, expires_in = create_access_token(user.id)
    return AuthResponse(access_token=token, expires_in=expires_in, user=UserOut.model_validate(user))


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: DB) -> AuthResponse:
    """Create an account and return an access token."""
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")

    user = User(email=email, full_name=body.full_name.strip(), password_hash=hash_password(body.password),
                phone_number=body.phone_number, sms_enabled=True)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # two sign-ups with the same email at once
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    return _auth_response(user)


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, db: DB) -> AuthResponse:
    """Log in with email and password and return an access token."""
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not verify_password(body.password, user.password_hash if user else None) or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    return _auth_response(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    """Return the logged-in user."""
    return user


class UpdateMeRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    phone_number: str | None = Field(default=None, description="Send null or \"\" to remove it")
    sms_enabled: bool | None = Field(default=None, description="Receive analysis results by SMS")
    sms_alerts_enabled: bool | None = Field(default=None, description="Receive daily weather/disease alerts by SMS")

    @field_validator("phone_number")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        return _phone(v)


@router.patch("/me", response_model=UserOut)
def update_me(body: UpdateMeRequest, user: CurrentUser, db: DB) -> User:
    """Update the logged-in user's name, phone number or SMS preference."""
    changes = body.model_dump(exclude_unset=True)
    if "full_name" in changes and changes["full_name"] is None:
        raise HTTPException(422, "full_name cannot be null")
    for flag in ("sms_enabled", "sms_alerts_enabled"):
        if flag in changes and changes[flag] is None:
            changes.pop(flag)
    for key, value in changes.items():
        setattr(user, key, value.strip() if key == "full_name" else value)
    db.commit()
    return user
