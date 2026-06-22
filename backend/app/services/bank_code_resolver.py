"""Bank code resolution utilities.

Helps determine which bank slip implementation to use based on bank details.
"""
from app.core.logging import logger
from typing import Optional


# Mapping of known bank names/patterns to slip template codes
BANK_NAME_MAPPING = {
    # BCB - Banque de la Republique du Burundi
    'BCB': 'BCB',
    'BANQUE DE LA REPUBLIQUE DU BURUNDI': 'BCB',
    'BANQUE DE LA REPUBLIQUE': 'BCB',
    
    # IBB - Investment Bank of Burundi
    'IBB': 'IBB',
    'INVESTMENT BANK': 'IBB',
    'INVESTMENT BANK OF BURUNDI': 'IBB',
    
    # CRDB - Commercial and Development Bank
    'CRDB': 'CRDB',
    'COMMERCIAL AND DEVELOPMENT BANK': 'CRDB',
    'COMMERCIAL BANK': 'CRDB',
    
    # ECOBANK
    'ECOBANK': 'ECOBANK',
    'ECO BANK': 'ECOBANK',
    
    # DTB - Dar es Salaam Bank
    'DTB': 'DTB',
    'DAR ES SALAAM': 'DTB',
    'TANZANIAN BANK': 'DTB',
    
    # BBCI - Banque Burundaise de Credit et d'Investissement
    'BBCI': 'BBCI',
    'BANQUE BURUNDAISE': 'BBCI',
    'BURUNDAISE': 'BBCI',
    
    # BANCOBU
    'BANCOBU': 'BANCOBU',
    'BANCO': 'BANCOBU',
}

SUPPORTED_BANK_CODES = {'BCB', 'IBB', 'CRDB', 'ECOBANK', 'DTB', 'BBCI', 'BANCOBU'}


def resolve_bank_code(bank_name: str, bank_key: Optional[int] = None) -> str:
    """
    Resolve a bank code from a bank name.
    
    Args:
        bank_name: Bank name or code
        bank_key: Optional bank key for debugging
        
    Returns:
        Bank code suitable for BankSlipFactory.get_slip()
        
    Strategy:
        1. Try exact match in mapping
        2. Try substring match
        3. Extract first token if it's a known code
        4. Default to BCB
    """
    if not bank_name:
        logger.warning(f"Empty bank name for bank_key={bank_key}, defaulting to BCB")
        return 'BCB'
    
    bank_name_str = str(bank_name).strip()
    bank_name_upper = bank_name_str.upper()
    
    # Strategy 1: Direct key match
    if bank_name_upper in BANK_NAME_MAPPING:
        code = BANK_NAME_MAPPING[bank_name_upper]
        logger.info(f"Bank code '{code}' matched for bank name '{bank_name_str}' (bank_key={bank_key})")
        return code
    
    # Strategy 2: Substring match
    for pattern, code in BANK_NAME_MAPPING.items():
        if pattern in bank_name_upper or bank_name_upper in pattern:
            logger.info(
                f"Bank code '{code}' matched via substring for bank name '{bank_name_str}' "
                f"(pattern='{pattern}', bank_key={bank_key})"
            )
            return code
    
    # Strategy 3: Extract first token
    tokens = bank_name_upper.split()
    if tokens:
        first_token = tokens[0]
        if first_token in SUPPORTED_BANK_CODES:
            logger.info(
                f"Bank code '{first_token}' extracted from first token of bank name '{bank_name_str}' "
                f"(bank_key={bank_key})"
            )
            return first_token
    
    # Strategy 4: Default to BCB
    logger.warning(
        f"Could not resolve bank code for bank name '{bank_name_str}' (bank_key={bank_key}), "
        f"defaulting to BCB. Supported codes: {SUPPORTED_BANK_CODES}"
    )
    return 'BCB'


def validate_bank_code(code: str) -> bool:
    """Check if a bank code is supported."""
    return code.upper() in SUPPORTED_BANK_CODES


def get_supported_codes() -> set:
    """Return set of supported bank codes."""
    return SUPPORTED_BANK_CODES.copy()
