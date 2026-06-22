from decimal import Decimal, ROUND_DOWN
from num2words import num2words
from sqlalchemy import text
from app.core.config import settings

# Allow tests to monkeypatch `UserSessionLocal` at module level. Importing the
# real DB session triggers application settings validation at module import
# time which makes isolated testing harder. We import the real session lazily
# inside the function when not overridden by tests.
UserSessionLocal = None


def amount_to_words(amount: Decimal, currency_code: str) -> str:
    """
    Convert a Decimal `amount` into words using currency info from
    `{USER_DB_NAME}.currency_master` identified by `currency_code`.

    Rules enforced:
    - Currency lookup validates `delete_flag = 0` and `active_status = 1`.
    - Major unit name is taken from `currency_name` (no hardcoded names).
    - Minor unit name is the generic fallback "SUBUNITS".
    - Minor units are inferred from the Decimal scale (precision).
    - Output is UPPERCASE and ends with "ONLY".

    Signature matches the required API: amount_to_words(amount, currency_code)
    and is currency-agnostic (works for new currencies added to DB).
    """
    if not isinstance(amount, Decimal):
        amount = Decimal(str(amount))

    if not currency_code:
        raise ValueError("currency_code is required")

    # Fetch currency details (authoritative source)
    # Lazily import or use the patched UserSessionLocal
    global UserSessionLocal
    if UserSessionLocal is None:
        try:
            from app.db.user_db_session import UserSessionLocal as _USL
            UserSessionLocal = _USL
        except Exception as e:
            raise RuntimeError(f"Failed to import UserSessionLocal: {str(e)}")

    user_db = None
    try:
        user_db = UserSessionLocal()
        row = user_db.execute(
            text(
                f"SELECT currency_key, currency_name, currency_code"
                f" FROM {settings.USER_DB_NAME}.currency_master"
                f" WHERE currency_code = :code AND delete_flag = 0 AND active_status = 1"
            ),
            {"code": str(currency_code).strip()}
        ).fetchone()

        if not row:
            raise ValueError(f"Currency code '{currency_code}' not found in currency_master or is inactive")

        currency_name = row[1]

        # Determine decimal precision (minor unit inference)
        scale = max(0, -amount.as_tuple().exponent)
        multiplier = Decimal(10) ** scale if scale > 0 else Decimal(1)

        # Major part (integer) and minor part
        major_part = int(amount.quantize(Decimal(1), rounding=ROUND_DOWN))
        minor_part = int(((amount - Decimal(major_part)) * multiplier).quantize(Decimal(1))) if scale > 0 else 0

        # Convert numbers to words using num2words (default English)
        major_words = num2words(major_part, lang="en") if major_part != 0 else "zero"
        major_words = major_words.replace("-", " ")

        if minor_part and scale > 0:
            minor_words = num2words(minor_part, lang="en").replace("-", " ")
            result = f"{major_words} {currency_name} AND {minor_words} SUBUNITS ONLY"
        else:
            result = f"{major_words} {currency_name} ONLY"

        return result.upper()
    finally:
        if user_db:
            try:
                user_db.close()
            except Exception:
                pass
