from __future__ import annotations

import hmac
from fastapi import Header, HTTPException, status

from app.core.config import get_settings


def verify_launch_token(
    x_octa_token: str | None = Header(default=None, alias="X-OCTA-Token"),
) -> str:
    """Validate the per-launch shared secret sent by the OCTA desktop main process."""
    settings = get_settings()
    expected = settings.launch_token
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Launch authentication token is not configured on ai-core.",
        )
    if not x_octa_token or not hmac.compare_digest(x_octa_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-OCTA-Token.",
        )
    return x_octa_token
