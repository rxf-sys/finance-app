"""Taking over the bookings of Orynthia v1: suggest a mapping, then import per account.

The rows run through the same pipeline as a bank CSV (deduplication, rules, transfers, contracts).
"""

import uuid
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import MemberContext
from app.finance.access import visible_account_clause
from app.finance.importer import insert_rows, plan_rows, post_process
from app.finance.normalize import normalize_text
from app.importing import ParseResult
from app.importing.orynthia import V1Account, V1Export, V1Row, parse_v1
from app.models import Account, Category, ImportRun, Transaction

PROFILE_NAME = "Orynthia v1"

# System categories of v1 whose counterpart in the default tree has another name. "Bildung" and
# "Geschenke & Spenden" have no single counterpart and stay open.
CATEGORY_ALIASES = {
    "gehalt & einkommen": "gehalt",
    "miete & wohnen": "wohnen",
    "transport & auto": "mobilität",
    "shopping & kleidung": "shopping",
    "gesundheit & fitness": "gesundheit",
    "abonnements": "abos & medien",
    "telekommunikation": "internet & telefon",
    "freizeit & unterhaltung": "freizeit",
    "sparen & investieren": "sparen",
}


@dataclass(frozen=True)
class AccountSuggestion:
    source: V1Account
    rows: int
    sum_cents: int
    first_date: date
    last_date: date
    suggested_account_id: uuid.UUID | None


@dataclass(frozen=True)
class CategorySuggestion:
    name: str
    rows: int
    suggested_category_id: uuid.UUID | None


def read_export(data: bytes) -> V1Export:
    try:
        return parse_v1(data)
    except ValueError as exc:  # the parser's messages are static
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


def _rows_by_account(export: V1Export) -> dict[V1Account, list[V1Row]]:
    grouped: dict[V1Account, list[V1Row]] = {}
    for row in export.rows:
        grouped.setdefault(row.account, []).append(row)
    return grouped


def suggest_accounts(db: Session, member: MemberContext, export: V1Export) -> list[AccountSuggestion]:
    """One entry per old account; the target is matched by IBAN, else by an unambiguous name."""
    accounts = db.scalars(
        select(Account).where(visible_account_clause(member), Account.is_archived.is_(False))
    ).all()
    by_iban = {a.iban: a.id for a in accounts if a.iban}
    by_name = _unique({a.id: a.name for a in accounts})
    out: list[AccountSuggestion] = []
    for source, rows in _rows_by_account(export).items():
        dates = [row.parsed.booking_date for row in rows]
        out.append(
            AccountSuggestion(
                source=source,
                rows=len(rows),
                sum_cents=sum(row.parsed.amount_cents for row in rows),
                first_date=min(dates),
                last_date=max(dates),
                suggested_account_id=by_iban.get(source.iban) or by_name.get(normalize_text(source.name)),
            )
        )
    return sorted(out, key=lambda s: (-s.rows, s.source.name))


def suggest_categories(db: Session, member: MemberContext, export: V1Export) -> list[CategorySuggestion]:
    counts = Counter(row.category for row in export.rows if row.category)
    names = db.execute(select(Category.id, Category.name).where(Category.household_id == member.household.id))
    by_name = _unique({cid: name for cid, name in names})
    out: list[CategorySuggestion] = []
    for name, rows in counts.items():
        key = normalize_text(name)
        suggested = by_name.get(key) or by_name.get(CATEGORY_ALIASES.get(key, ""))
        out.append(CategorySuggestion(name=name, rows=rows, suggested_category_id=suggested))
    return sorted(out, key=lambda s: (-s.rows, s.name))


def _unique(names: Mapping[uuid.UUID, str]) -> dict[str, uuid.UUID]:
    """Normalized name -> id, leaving out names that occur more than once."""
    counts = Counter(normalize_text(name) for name in names.values())
    return {key: id_ for id_, name in names.items() if counts[key := normalize_text(name)] == 1}


def import_export(
    db: Session,
    member: MemberContext,
    export: V1Export,
    targets: Mapping[V1Account, Account],
    categories: Mapping[str, uuid.UUID],
    filename: str | None,
) -> list[ImportRun]:
    """Import the rows of every mapped old account; rows of the other accounts are left out.

    A mapped category counts as set by hand, so rules never replace what was sorted in v1.
    Two old accounts may share a target: the second one only adds what the first did not bring.
    """
    grouped = _rows_by_account(export)
    if any(source not in grouped for source in targets):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Account does not occur in the file")
    runs: list[ImportRun] = []
    transactions: list[Transaction] = []
    for source, account in targets.items():
        rows = grouped[source]
        category_by_line = {
            row.parsed.line_no: categories[row.category] for row in rows if row.category in categories
        }
        plan = plan_rows(db, account, ParseResult(rows=[row.parsed for row in rows]))
        run, created = insert_rows(
            db, member, account, plan, PROFILE_NAME, filename, category_by_line=category_by_line
        )
        runs.append(run)
        transactions += created
    # Once at the end: the two sides of a transfer usually sit in different accounts of the file.
    post_process(db, member, transactions, [account.id for account in targets.values()])
    return runs
