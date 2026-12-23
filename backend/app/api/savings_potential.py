"""Hints where money could be saved, based on the caller's visible contracts and bookings."""

from fastapi import APIRouter

from app.api import planning_schemas as schemas
from app.deps import CurrentMember, DbDep
from app.finance.contracts import today_berlin
from app.finance.savings_potential import savings_potential

router = APIRouter(prefix="/savings-potential", tags=["savings-potential"])


@router.get("")
def get_savings_potential(member: CurrentMember, db: DbDep) -> schemas.SavingsPotentialOut:
    result = savings_potential(db, member, today_berlin())
    return schemas.SavingsPotentialOut.model_validate(result, from_attributes=True)
