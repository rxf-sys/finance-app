"""Taking over the transaction export of Orynthia v1."""

import base64
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.finance.default_categories import seed_default_categories
from app.importing.orynthia import V1Account, parse_v1
from app.models import Account, AccountVisibility, AuditLog, Category, CategorySource, Transaction
from tests.helpers import IBAN_A, IBAN_B, IBAN_EXTERNAL, World, make_account, make_tx

URL = "/api/imports/orynthia"
HEADER = "Datum;Betrag;Währung;Typ;Kategorie;Verwendungszweck;Gegenpartei;IBAN Gegenpartei;Konto;Bank;IBAN"


def _line(
    day: str = "2026-01-02",
    amount: str = "-3,50",
    *,
    cur: str = "EUR",
    kind: str = "EXPENSE",
    category: str = "Lebensmittel",
    purpose: str = "Einkauf",
    name: str = "Markt Muster",
    peer: str = "",
    account: str = "Giro alt",
    iban: str = IBAN_A,
) -> str:
    return f"{day};{amount};{cur};{kind};{category};{purpose};{name};{peer};{account};Musterbank;{iban}"


def _csv(*lines: str) -> bytes:
    # v1 writes a BOM, "\n" between rows and no final newline.
    return ("\ufeff" + "\n".join([HEADER, *lines])).encode()


def _body(data: bytes, **extra: Any) -> dict[str, Any]:
    return {
        "content_base64": base64.b64encode(data).decode(),
        "filename": "transaktionen_2026-12-01.csv",
        **extra,
    }


def _source(account: str = "Giro alt", iban: str = IBAN_A) -> dict[str, str]:
    return {"name": account, "bank": "Musterbank", "iban": iban}


def _analyze(client: TestClient, data: bytes) -> dict[str, Any]:
    response = client.post(f"{URL}/analyze", json=_body(data))
    assert response.status_code == 200, response.text
    out: dict[str, Any] = response.json()
    return out


def _txs(db: Session, account: Account) -> list[Transaction]:
    db.expire_all()
    return list(
        db.scalars(
            select(Transaction)
            .where(Transaction.account_id == account.id)
            .order_by(Transaction.booking_date, Transaction.amount_cents)
        )
    )


@pytest.fixture
def default_categories(world: World, db: Session) -> None:
    assert world.owner_user.membership is not None
    seed_default_categories(db, world.owner_user.membership.household_id)
    db.commit()


def _category(db: Session, world: World, name: str) -> Category:
    assert world.owner_user.membership is not None
    return db.scalars(
        select(Category).where(
            Category.household_id == world.owner_user.membership.household_id, Category.name == name
        )
    ).one()


# ------------------------------------------------------------------ parser


def test_parse_reads_every_field() -> None:
    export = parse_v1(
        _csv(_line("2026-01-02", "-1234,56", kind="DIRECT_DEBIT", purpose="Strom Januar", peer=IBAN_EXTERNAL))
    )
    assert export.errors == []
    [row] = export.rows
    assert row.account == V1Account("Giro alt", "Musterbank", IBAN_A)
    assert row.category == "Lebensmittel"
    assert row.parsed.booking_date == date(2026, 1, 2)
    assert row.parsed.amount_cents == -123456
    assert row.parsed.counterparty_name == "Markt Muster"
    assert row.parsed.counterparty_iban == IBAN_EXTERNAL
    assert row.parsed.purpose == "Strom Januar"
    assert row.parsed.booking_text == "Lastschrift"


def test_parse_keeps_quotes_and_undoes_the_formula_guard() -> None:
    # v1 does not quote cells, and puts an apostrophe before = + - @ so that Excel runs no formula.
    export = parse_v1(
        _csv(
            _line(purpose='"Sonderaktion" Januar', name='Firma "Muster'),
            _line(purpose="'+49 30 1234", name="'@shop"),
            _line(purpose="'s Lädchen"),
        )
    )
    assert export.errors == []
    assert [r.parsed.purpose for r in export.rows] == [
        '"Sonderaktion" Januar',
        "+49 30 1234",
        "'s Lädchen",
    ]
    assert [r.parsed.counterparty_name for r in export.rows] == ['Firma "Muster', "@shop", "Markt Muster"]


def test_parse_reports_broken_rows_without_their_content() -> None:
    export = parse_v1(
        _csv(_line(), _line(day="02.01.2026"), _line(amount="geheim"), _line(cur="EURO"), "a;b", _line())
    )
    assert len(export.rows) == 2
    assert [(e.line_no, e.message) for e in export.errors] == [
        (3, "invalid booking date"),
        (4, "invalid amount"),
        (5, "invalid currency"),
        (6, "malformed CSV record"),
    ]


@pytest.mark.parametrize("data", [b"", b"Buchungstag;Betrag\n01.01.2026;1,00", b"\xff\xfe\x00"])
def test_parse_rejects_other_files(data: bytes) -> None:
    with pytest.raises(ValueError, match="not an Orynthia v1 export"):
        parse_v1(data)


# ------------------------------------------------------------------ analyze


def test_analyze_groups_accounts_and_suggests_targets(world: World, db: Session) -> None:
    giro = make_account(db, world.owner_user, "Mein Giro", iban=IBAN_A)
    cash = make_account(db, world.owner_user, "Bargeld")
    out = _analyze(
        world.owner,
        _csv(
            _line("2026-01-05"),
            _line("2026-01-02", "10,00"),
            _line(account="bargeld", iban=""),
            _line(account="Unbekannt", iban=IBAN_B, category=""),
            "kaputt",
        ),
    )
    assert out["rows_total"] == 5
    assert out["errors_total"] == 1
    by_name = {a["source"]["name"]: a for a in out["accounts"]}
    assert by_name["Giro alt"] == {
        "source": _source(),
        "rows": 2,
        "sum_cents": 650,
        "first_date": "2026-01-02",
        "last_date": "2026-01-05",
        "suggested_account_id": str(giro.id),
    }
    assert by_name["bargeld"]["suggested_account_id"] == str(cash.id)
    assert by_name["Unbekannt"]["suggested_account_id"] is None


@pytest.mark.usefixtures("default_categories")
def test_analyze_suggests_categories(world: World, db: Session) -> None:
    out = _analyze(
        world.owner,
        _csv(
            _line(category="Lebensmittel"),
            _line(category="Lebensmittel"),
            _line(category="Telekommunikation"),
            _line(category="Eigene Kategorie"),
            _line(category=""),
        ),
    )
    assert out["categories"] == [
        {
            "name": "Lebensmittel",
            "rows": 2,
            "suggested_category_id": str(_category(db, world, "Lebensmittel").id),
        },
        {"name": "Eigene Kategorie", "rows": 1, "suggested_category_id": None},
        {
            "name": "Telekommunikation",
            "rows": 1,
            "suggested_category_id": str(_category(db, world, "Internet & Telefon").id),
        },
    ]


def test_analyze_does_not_suggest_a_hidden_account(world: World, db: Session) -> None:
    make_account(db, world.owner_user, "Giro alt", AccountVisibility.PRIVATE, iban=IBAN_A)
    out = _analyze(world.member, _csv(_line()))
    assert out["accounts"][0]["suggested_account_id"] is None


def test_analyze_rejects_other_files(world: World) -> None:
    response = world.owner.post(f"{URL}/analyze", json=_body(b"Buchungstag;Betrag\n01.01.2026;1,00"))
    assert response.status_code == 422


# ------------------------------------------------------------------ import


@pytest.mark.usefixtures("default_categories")
def test_import_splits_the_file_and_keeps_categories(world: World, db: Session) -> None:
    giro = make_account(db, world.owner_user, "Giro", iban=IBAN_A)
    savings = make_account(db, world.owner_user, "Tagesgeld", iban=IBAN_B)
    groceries = _category(db, world, "Lebensmittel")
    data = _csv(
        _line(),
        _line("2026-01-03", "-50,00", category="", name="Ich", peer=IBAN_B, kind="TRANSFER"),
        _line("2026-01-04", "50,00", category="", name="Ich", account="Tagesgeld alt", iban=IBAN_B),
        _line("2026-01-05", "-7,00", account="Nicht gewollt", iban=""),
    )
    response = world.owner.post(
        URL,
        json=_body(
            data,
            accounts=[
                {"source": _source(), "account_id": str(giro.id)},
                {"source": _source("Tagesgeld alt", IBAN_B), "account_id": str(savings.id)},
            ],
            categories=[{"name": "Lebensmittel", "category_id": str(groceries.id)}],
        ),
    )
    assert response.status_code == 201, response.text
    runs = response.json()
    assert [(r["account_id"], r["rows_total"], r["rows_new"]) for r in runs] == [
        (str(giro.id), 2, 2),
        (str(savings.id), 1, 1),
    ]
    assert {r["profile_name"] for r in runs} == {"Orynthia v1"}

    first, outgoing = _txs(db, giro)
    [incoming] = _txs(db, savings)
    assert (first.category_id, first.category_source) == (groceries.id, CategorySource.MANUAL)
    assert outgoing.category_id is None
    # Both sides arrive in one file, so the pair must be found although neither existed before.
    assert outgoing.transfer_peer_id == incoming.id
    assert len(list(db.scalars(select(AuditLog).where(AuditLog.action == "import_completed")))) == 2


def test_import_again_adds_nothing(world: World, db: Session) -> None:
    giro = make_account(db, world.owner_user, iban=IBAN_A)
    body = _body(
        _csv(_line(), _line()),
        accounts=[{"source": _source(), "account_id": str(giro.id)}],
        categories=[],
    )
    assert world.owner.post(URL, json=body).json()[0]["rows_new"] == 2
    again = world.owner.post(URL, json=body).json()[0]
    assert (again["rows_new"], again["rows_duplicate"]) == (0, 2)
    assert len(_txs(db, giro)) == 2


def test_two_old_accounts_may_go_into_one(world: World, db: Session) -> None:
    # v1 created a second account when a bank was connected again; the overlap must not double.
    giro = make_account(db, world.owner_user, iban=IBAN_A)
    data = _csv(_line(), _line(account="Giro neu"), _line("2026-01-09", account="Giro neu"))
    response = world.owner.post(
        URL,
        json=_body(
            data,
            accounts=[
                {"source": _source(), "account_id": str(giro.id)},
                {"source": _source("Giro neu"), "account_id": str(giro.id)},
            ],
            categories=[],
        ),
    )
    assert [(r["rows_new"], r["rows_duplicate"]) for r in response.json()] == [(1, 0), (1, 1)]
    assert len(_txs(db, giro)) == 2


def test_rules_fill_rows_without_a_mapped_category(world: World, db: Session) -> None:
    giro = make_account(db, world.owner_user, iban=IBAN_A)
    category = world.owner.post("/api/categories", json={"name": "Genuss", "kind": "expense"}).json()
    world.owner.post(
        "/api/rules",
        json={"category_id": category["id"], "conditions": {"counterparty_contains": "markt"}},
    )
    world.owner.post(
        URL,
        json=_body(
            _csv(_line()),
            accounts=[{"source": _source(), "account_id": str(giro.id)}],
            categories=[],
        ),
    )
    [tx] = _txs(db, giro)
    assert (str(tx.category_id), tx.category_source) == (category["id"], CategorySource.RULE)


def test_rows_in_another_currency_are_skipped(world: World, db: Session) -> None:
    giro = make_account(db, world.owner_user, iban=IBAN_A)
    response = world.owner.post(
        URL,
        json=_body(
            _csv(_line(), _line(cur="USD")),
            accounts=[{"source": _source(), "account_id": str(giro.id)}],
            categories=[],
        ),
    )
    [run] = response.json()
    assert (run["rows_total"], run["rows_new"], run["rows_skipped"]) == (2, 1, 1)


def test_import_checks_its_mapping(world: World, db: Session) -> None:
    giro = make_account(db, world.owner_user, iban=IBAN_A)
    good = {"source": _source(), "account_id": str(giro.id)}

    def post(accounts: list[Any], categories: list[Any]) -> int:
        body = _body(_csv(_line()), accounts=accounts, categories=categories)
        status: int = world.owner.post(URL, json=body).status_code
        return status

    assert post([], []) == 422
    assert post([good, good], []) == 422  # the same old account twice
    assert post([{**good, "source": _source("Gibt es nicht")}], []) == 422
    unknown = {"name": "Lebensmittel", "category_id": str(giro.id)}
    assert post([good], [unknown]) == 404
    assert _txs(db, giro) == []


def test_import_is_isolated(world: World, db: Session) -> None:
    private = make_account(db, world.owner_user, "Privat", AccountVisibility.PRIVATE, iban=IBAN_A)
    make_tx(db, private, -100)
    body = _body(
        _csv(_line()), accounts=[{"source": _source(), "account_id": str(private.id)}], categories=[]
    )
    assert world.member.post(URL, json=body).status_code == 404
    assert world.stranger.post(URL, json=body).status_code == 404
    assert len(_txs(db, private)) == 1


@pytest.mark.usefixtures("default_categories")
def test_foreign_category_is_rejected(world: World, db: Session) -> None:
    own = make_account(db, world.stranger_user, iban=IBAN_A)
    body = _body(
        _csv(_line()),
        accounts=[{"source": _source(), "account_id": str(own.id)}],
        categories=[{"name": "Lebensmittel", "category_id": str(_category(db, world, "Lebensmittel").id)}],
    )
    assert world.stranger.post(URL, json=body).status_code == 404
    assert _txs(db, own) == []
