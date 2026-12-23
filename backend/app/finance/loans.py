"""When a loan is paid off, projected from today's debt. Pure: no database.

Assumption: an annuity loan with one fixed payment per month, interest charged monthly on the
remaining debt and rounded to cents. Real contracts differ in detail, so this is an estimate.
"""

from dataclasses import dataclass
from datetime import date

from app.finance.reporting import add_months, month_key

MAX_MONTHS = 1200


@dataclass(frozen=True)
class Payoff:
    months: int
    month: str
    """Month of the last payment (YYYY-MM); the first payment is assumed next month."""
    interest_cents: int
    """Interest still to be paid."""


def project_payoff(
    debt_cents: int, interest_rate_bp: int, installment_cents: int, today: date
) -> Payoff | None:
    """None when the payment does not cover the interest, so the debt never ends."""
    remaining = debt_cents
    months = 0
    total_interest = 0
    while remaining > 0:
        # Basis points per year: 1/10,000 per year is 1/120,000 per month; rounded half up.
        interest = (remaining * interest_rate_bp + 60_000) // 120_000
        if installment_cents <= interest or months >= MAX_MONTHS:
            return None
        remaining += interest - installment_cents
        total_interest += interest
        months += 1
    return Payoff(months, month_key(add_months(today.replace(day=1), months)), total_interest)
