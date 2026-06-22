"""Factory for bank slip classes.

Provides a mapping of bank code -> slip class. New banks can be added by
creating a new module and registering the class here (or via register()).
"""
from typing import Dict, Type

from .base import BankSlipBase
from .bcb_slip import BCBSlip
from .ibb_slip import IBBSlip
from .crdb_slip import CRDBSlip
from .ecobank_slip import ECOBankSlip
from .dtb_slip import DTBSlip

from .bbci_slip import BBCISlip
from .bancobu_slip import BancobuSlip


class BankSlipFactory:
    """Selects an appropriate BankSlipBase subclass for a given bank code.

    Usage:
        slip = BankSlipFactory.get_slip('BCB')
        pdf_bytes = slip.generate_pdf(data)
    """

    _registry: Dict[str, Type[BankSlipBase]] = {
        "BCB": BCBSlip,
        "IBB": IBBSlip,
        "CRDB": CRDBSlip,
        "ECOBANK": ECOBankSlip,
        "DTB": DTBSlip,
        "BBCI": BBCISlip,
        "BANCOBU": BancobuSlip,
    }

    @classmethod
    def register(cls, code: str, slip_cls: Type[BankSlipBase]) -> None:
        """Register a new bank slip class for `code`.

        This allows extending the system without modifying factory internals.
        """
        cls._registry[code.upper()] = slip_cls

    @classmethod
    def get_slip(cls, code: str) -> BankSlipBase:
        """Return an instance of the slip class for `code`.

        Raises ValueError if code is unknown.
        """
        if not code:
            raise ValueError("Bank code must be provided")
        slip_cls = cls._registry.get(code.upper())
        if slip_cls is None:
            raise ValueError(f"Unsupported bank code: {code}. Supported: {list(cls._registry.keys())}")
        return slip_cls()


__all__ = ["BankSlipFactory"]
