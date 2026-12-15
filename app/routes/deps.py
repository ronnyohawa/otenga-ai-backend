from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Farm
from app.security import CurrentUser

DB = Annotated[Session, Depends(get_db)]


def get_owned_farm(farm_id: str, user: CurrentUser, db: DB) -> Farm:
    """The farm with this id, if it belongs to the logged-in user (404 otherwise)."""
    farm = db.get(Farm, farm_id)
    if farm is None or farm.owner_id != user.id:
        raise HTTPException(404, "Farm not found")
    return farm


OwnedFarm = Annotated[Farm, Depends(get_owned_farm)]
