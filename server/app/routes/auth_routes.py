"""
Auth routes:
  POST /auth/signup        -> sends OTP to email
  POST /auth/verify-otp    -> verifies OTP, creates user, returns JWT
  POST /auth/signin        -> email + password -> returns JWT
  POST /auth/forgot-password -> sends a password reset code
  POST /auth/reset-password -> verifies code and updates the password
  GET  /auth/me            -> returns current user from JWT
"""

import os
import secrets
import smtplib
import hmac
import logging

from datetime import datetime, timedelta
from email.utils import formataddr
from html import escape as escape_html
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy.orm import Session

import jwt
import bcrypt

from app.config import RUNTIME_CONFIG
from app.core.database import get_db
from app.models.models import User, Milestone
from app.core.redis_client import redis_client


router = APIRouter(prefix="/auth", tags=["auth"])
security = HTTPBearer()
logger = logging.getLogger(__name__)


# ── Config ───────────────────────────────────────────────────────────────────

AUTH_CONFIG = RUNTIME_CONFIG["auth"]
JWT_SECRET = os.getenv("JWT_SECRET")
JWT_EXPIRE_DAYS = AUTH_CONFIG["jwt_expire_days"]
JWT_ALGORITHM = AUTH_CONFIG["jwt_algorithm"]
OTP_EXPIRE_SECONDS = AUTH_CONFIG["otp_expire_seconds"]
OTP_LENGTH = AUTH_CONFIG["otp_length"]
PASSWORD_RESET_OTP_PREFIX = "password_reset_otp:"
PASSWORD_RESET_ATTEMPTS_PREFIX = "password_reset_attempts:"
MAX_PASSWORD_RESET_ATTEMPTS = 5
SMTP_HOST = AUTH_CONFIG["smtp_host"]
SMTP_PORT = AUTH_CONFIG["smtp_port"]
SMTP_EMAIL = os.getenv("SMTP_EMAIL")
SMTP_PASSWORD = os.getenv("SMTP_APP_PASSWORD")


# ── Schemas ──────────────────────────────────────────────────────────────────

class SignupRequest(BaseModel):
    name: str
    email: EmailStr
    password: str


class VerifyOTPRequest(BaseModel):
    email: EmailStr
    otp: str


class SigninRequest(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=OTP_LENGTH, max_length=OTP_LENGTH)
    new_password: str = Field(min_length=6, max_length=72)

    @field_validator("new_password")
    @classmethod
    def validate_password_bytes(cls, password: str) -> str:
        if len(password.encode("utf-8")) > 72:
            raise ValueError("Password must be no more than 72 bytes.")
        return password


# ── Helpers ──────────────────────────────────────────────────────────────────

def generate_otp(length=OTP_LENGTH):
    return "".join(secrets.choice("0123456789") for _ in range(length))


def store_otp(email: str, otp: str):
    # Store OTP in Redis with expiry
    # Key: otp:email@example.com
    # Value: 123456

    redis_client.setex(
        f"otp:{email}",
        OTP_EXPIRE_SECONDS,
        otp
    )


def get_otp(email: str):
    return redis_client.get(f"otp:{email}")


def delete_otp(email: str):
    redis_client.delete(f"otp:{email}")


def _send_auth_code_email(
    to_email: str,
    otp: str,
    name: str,
    purpose: str,
) -> None:
    if not SMTP_EMAIL or not SMTP_PASSWORD:
        raise HTTPException(
            status_code=500,
            detail="Email service not configured."
        )

    is_password_reset = purpose == "password_reset"
    subject = "Your GyanSetu password reset code" if is_password_reset else "Verify your GyanSetu email"
    heading = "Reset your password" if is_password_reset else "Welcome to GyanSetu"
    instruction = (
        "Use this one-time code to reset your password."
        if is_password_reset
        else "Use this one-time code to verify your email and finish creating your account."
    )
    expiry_minutes = max(1, (OTP_EXPIRE_SECONDS + 59) // 60)
    expiry_label = f"{expiry_minutes} minute" + ("s" if expiry_minutes != 1 else "")
    safe_name = escape_html(name)
    plain_text = (
        f"Hi {name},\n\n"
        f"{instruction}\n\n"
        f"{otp}\n\n"
        f"This code expires in {expiry_label}. "
        "If you did not request this, you can safely ignore this email."
    )

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = formataddr(("GyanSetu", SMTP_EMAIL))
    msg["To"] = to_email

    html = f"""
    <!doctype html>
    <html lang="en">
      <body style="margin:0;padding:0;background:#f4f6f3;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
        <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your secure GyanSetu code is inside.</div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f3;padding:32px 12px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;">
                <tr>
                  <td style="padding:0 8px 20px;text-align:center;">
                    <span style="display:inline-block;width:42px;height:42px;line-height:42px;border-radius:13px;background:#17362d;color:#ffffff;font-size:14px;font-weight:700;">GS</span>
                    <div style="margin-top:10px;color:#17362d;font-size:18px;font-weight:700;">GyanSetu</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:32px 28px;background:#ffffff;border:1px solid #e3e9e4;border-radius:20px;">
                    <p style="margin:0 0 8px;color:#6b8276;font-size:11px;font-weight:700;letter-spacing:2px;text-align:center;text-transform:uppercase;">A space for reflection</p>
                    <h1 style="margin:0 0 18px;color:#17362d;font-size:24px;line-height:1.3;text-align:center;">{heading}</h1>
                    <p style="margin:0 0 8px;color:#334155;font-size:15px;line-height:1.6;">Hi {safe_name},</p>
                    <p style="margin:0 0 22px;color:#475569;font-size:14px;line-height:1.7;">{instruction}</p>
                    <div style="padding:20px 12px;border:1px solid #e6eee8;border-radius:14px;background:#f4f7f4;color:#17362d;font-size:32px;font-weight:700;letter-spacing:10px;text-align:center;">{otp}</div>
                    <p style="margin:18px 0 0;color:#64748b;font-size:13px;line-height:1.6;text-align:center;">This code expires in {expiry_label}.</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px 12px 0;color:#7b8790;font-size:12px;line-height:1.6;text-align:center;">
                    If you didn’t request this, you can safely ignore this email.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
    """

    msg.attach(MIMEText(plain_text, "plain", "utf-8"))
    msg.attach(MIMEText(html, "html", "utf-8"))
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        server.login(SMTP_EMAIL, SMTP_PASSWORD)
        server.sendmail(SMTP_EMAIL, to_email, msg.as_string())


def send_password_reset_email(to_email: str, otp: str, name: str):
    _send_auth_code_email(to_email, otp, name, "password_reset")


def send_otp_email(to_email: str, otp: str, name: str):
    _send_auth_code_email(to_email, otp, name, "verify_email")


def create_jwt(email: str, name: str):
    if not JWT_SECRET:
        raise HTTPException(status_code=500, detail="JWT service is not configured.")

    payload = {
        "email": email,
        "name": name,
        "initial": name[0].upper(),
        "exp": datetime.utcnow() + timedelta(days=JWT_EXPIRE_DAYS),
    }

    return jwt.encode(
        payload,
        JWT_SECRET,
        algorithm=JWT_ALGORITHM,
    )


def decode_jwt(token: str):
    if not JWT_SECRET:
        raise HTTPException(status_code=500, detail="JWT service is not configured.")

    try:

        return jwt.decode(
            token,
            JWT_SECRET,
            algorithms=[JWT_ALGORITHM],
        )

    except jwt.ExpiredSignatureError:

        raise HTTPException(
            status_code=401,
            detail="Token expired"
        )

    except jwt.InvalidTokenError:

        raise HTTPException(
            status_code=401,
            detail="Invalid token"
        )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):

    return decode_jwt(credentials.credentials)


# ── Signup ───────────────────────────────────────────────────────────────────

@router.post("/signup")
def signup(
    body: SignupRequest,
    db: Session = Depends(get_db)
):

    email = body.email.lower()

    existing = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if existing and existing.verified:

        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )

    # Hash password
    hashed = bcrypt.hashpw(
        body.password.encode(),
        bcrypt.gensalt()
    ).decode()

    if existing:

        existing.name = body.name
        existing.hashed_password = hashed

        db.commit()

    else:

        user = User(
            name=body.name,
            email=email,
            hashed_password=hashed,
            verified=False
        )

        db.add(user)
        db.commit()

    # Generate OTP
    otp = generate_otp()

    # Store OTP in Redis
    store_otp(
        email,
        otp
    )

    send_otp_email(email, otp, body.name)

    return {
        "message": "OTP sent successfully"
    }


# ── Verify OTP ───────────────────────────────────────────────────────────────

@router.post("/verify-otp")
def verify_otp(
    body: VerifyOTPRequest,
    db: Session = Depends(get_db)
):

    email = body.email.lower()

    # Get OTP from Redis
    stored_otp = get_otp(email)

    if not stored_otp:

        raise HTTPException(
            status_code=400,
            detail="OTP expired or not found. Please sign up again."
        )

    # Compare OTP
    if body.otp != stored_otp:

        raise HTTPException(
            status_code=400,
            detail="Incorrect OTP."
        )

    # Find user
    user = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if not user:

        raise HTTPException(
            status_code=400,
            detail="User not found. Please sign up first."
        )

    # ─────────────────────────────────────────────
    # Mark user as verified
    # ─────────────────────────────────────────────

    user.verified = True

    # ─────────────────────────────────────────────
    # Create Joined GyanSetu milestone
    # ─────────────────────────────────────────────

    joined = Milestone(
        user_email=email,
        label="Joined GyanSetu"
    )

    db.add(joined)

    # Commit user verification + milestone together
    db.commit()

    # ─────────────────────────────────────────────
    # Delete OTP from Redis
    # ─────────────────────────────────────────────

    delete_otp(email)

    # ─────────────────────────────────────────────
    # Generate JWT
    # ─────────────────────────────────────────────

    token = create_jwt(
        email,
        user.name
    )

    return {
        "token": token,
        "user": {
            "name": user.name,
            "email": email,
            "initial": user.name[0].upper(),
        },
    }


# ── Signin ───────────────────────────────────────────────────────────────────

@router.post("/signin")
def signin(
    body: SigninRequest,
    db: Session = Depends(get_db)
):

    email = body.email.lower()

    user = (
        db.query(User)
        .filter(
            User.email == email,
            User.verified == True
        )
        .first()
    )

    if not user:

        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    if not bcrypt.checkpw(
        body.password.encode(),
        user.hashed_password.encode()
    ):

        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    token = create_jwt(
        email,
        user.name
    )

    return {
        "token": token,
        "user": {
            "name": user.name,
            "email": email,
            "initial": user.name[0].upper(),
        },
    }


# ── Password Reset ───────────────────────────────────────────────────────────

@router.post("/forgot-password")
def forgot_password(
    body: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    email = body.email.lower()
    user = (
        db.query(User)
        .filter(User.email == email, User.verified == True)
        .first()
    )

    if user:
        otp = generate_otp()
        otp_key = f"{PASSWORD_RESET_OTP_PREFIX}{email}"
        attempts_key = f"{PASSWORD_RESET_ATTEMPTS_PREFIX}{email}"
        redis_client.setex(otp_key, OTP_EXPIRE_SECONDS, otp)
        redis_client.delete(attempts_key)
        try:
            send_password_reset_email(email, otp, user.name)
        except (HTTPException, OSError, smtplib.SMTPException) as error:
            redis_client.delete(otp_key, attempts_key)
            logger.exception("Failed to send password reset email")
            raise HTTPException(
                status_code=503,
                detail="Unable to send a reset code right now. Please try again later."
            ) from error

    return {
        "message": "If an account with that email exists, a password reset code has been sent."
    }


@router.post("/reset-password")
def reset_password(
    body: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    email = body.email.lower()
    otp_key = f"{PASSWORD_RESET_OTP_PREFIX}{email}"
    attempts_key = f"{PASSWORD_RESET_ATTEMPTS_PREFIX}{email}"
    stored_otp = redis_client.get(otp_key)
    attempts = int(redis_client.get(attempts_key) or 0)

    if (
        not stored_otp
        or attempts >= MAX_PASSWORD_RESET_ATTEMPTS
        or not hmac.compare_digest(body.otp, stored_otp)
    ):
        if stored_otp and attempts < MAX_PASSWORD_RESET_ATTEMPTS:
            attempts = redis_client.incr(attempts_key)
            if attempts == 1:
                redis_client.expire(attempts_key, OTP_EXPIRE_SECONDS)
            if attempts >= MAX_PASSWORD_RESET_ATTEMPTS:
                redis_client.delete(otp_key)
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired password reset code."
        )

    user = (
        db.query(User)
        .filter(User.email == email, User.verified == True)
        .first()
    )
    if not user:
        redis_client.delete(otp_key, attempts_key)
        raise HTTPException(
            status_code=400,
            detail="Invalid or expired password reset code."
        )

    redis_client.delete(otp_key, attempts_key)
    user.hashed_password = bcrypt.hashpw(
        body.new_password.encode(),
        bcrypt.gensalt()
    ).decode()
    db.commit()

    return {"message": "Password reset successfully. Please sign in."}


# ── Current User ─────────────────────────────────────────────────────────────

@router.get("/me")
def get_me(
    current_user=Depends(get_current_user)
):

    return current_user