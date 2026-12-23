"""Reader for the transaction export of Orynthia v1. Pure: no database, no I/O.

Unlike a bank statement the file covers several accounts and carries a category name per row. v1
writes it without any quoting: `;` and line breaks inside a cell are replaced beforehand, a `"` is
an ordinary character, and an apostrophe is put before a text that starts with `=`, `+`, `-` or `@`.
"""

import re
from dataclasses import dataclass, field
from datetime import date

from app.importing._sniff import decode_bytes
from app.importing.parser import MAX_ROWS, ParsedRow, RowError, parse_amount_cents

HEADER = (
    "Datum",
    "Betrag",
    "Währung",
    "Typ",
    "Kategorie",
    "Verwendungszweck",
    "Gegenpartei",
    "IBAN Gegenpartei",
    "Konto",
    "Bank",
    "IBAN",
)
NOT_AN_EXPORT = "not an Orynthia v1 export"

_FORMULA_GUARD = re.compile(r"^'(?=[=+\-@])")
# The other types only repeat the sign of the amount or the category.
_BOOKING_TEXT = {"STANDING_ORDER": "Dauerauftrag", "DIRECT_DEBIT": "Lastschrift"}


@dataclass(frozen=True)
class V1Account:
    """How v1 names an account in the export. Not unique by IBAN: a reconnected bank adds a second one."""

    name: str
    bank: str
    iban: str


@dataclass(frozen=True)
class V1Row:
    account: V1Account
    category: str
    """Category name in v1, empty when the booking had none."""
    parsed: ParsedRow


@dataclass
class V1Export:
    rows: list[V1Row] = field(default_factory=list)
    errors: list[RowError] = field(default_factory=list)


def _compact(iban: str) -> str:
    return "".join(iban.split()).upper()


def _build_row(line_no: int, cells: list[str]) -> V1Row:
    values = [_FORMULA_GUARD.sub("", cell.strip()) for cell in cells]
    day, amount, currency, kind, category, purpose, name, peer_iban, account, bank, iban = values
    try:
        booking_date = date.fromisoformat(day)
    except ValueError:
        raise ValueError("invalid booking date") from None
    if len(currency) != 3 or not currency.isalpha():
        raise ValueError("invalid currency")
    return V1Row(
        account=V1Account(name=account, bank=bank, iban=_compact(iban)),
        category=category,
        parsed=ParsedRow(
            line_no=line_no,
            booking_date=booking_date,
            value_date=None,
            # v1 writes no thousands separator.
            amount_cents=parse_amount_cents(amount, ",", ""),
            currency=currency.upper(),
            counterparty_name=name or None,
            counterparty_iban=_compact(peer_iban) or None,
            purpose=purpose,
            booking_text=_BOOKING_TEXT.get(kind),
            raw=dict(zip(HEADER, values, strict=True)),
        ),
    )


def parse_v1(data: bytes) -> V1Export:
    """Parse the export. A file that is not one raises ``ValueError``; broken rows are collected."""
    try:
        text = decode_bytes(data, "utf-8")
    except ValueError:
        raise ValueError(NOT_AN_EXPORT) from None
    header, *lines = text.split("\n")
    if tuple(cell.strip() for cell in header.split(";")) != HEADER:
        raise ValueError(NOT_AN_EXPORT)
    if len(lines) > MAX_ROWS:
        raise ValueError("too many rows")
    export = V1Export()
    for line_no, line in enumerate(lines, start=2):
        if not line.strip():
            continue
        cells = line.split(";")
        if len(cells) != len(HEADER):
            export.errors.append(RowError(line_no, "malformed CSV record"))
            continue
        try:
            export.rows.append(_build_row(line_no, cells))
        except ValueError as exc:  # static messages, never cell contents
            export.errors.append(RowError(line_no, str(exc)))
    return export
