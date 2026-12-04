"""Safe Excel financial model updater with formula protection and Excel relay recalculation."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx
import openpyxl

from core.observability import get_logger

log = get_logger(__name__)

EXCEL_ERROR_TOKENS = frozenset({"#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!"})
WIND_FORMULA_PREFIXES = ("=WSD(", "=WSS(", "=EDB(", "=WSET(", "=WSI(", "=WST(")


@dataclass(frozen=True)
class AssumptionUpdate:
    sheet: str
    cell: str
    value: Any
    reason: str = ""


@dataclass(frozen=True)
class CellChangeRecord:
    sheet: str
    cell: str
    old_value: Any
    new_value: Any
    reason: str = ""


@dataclass(frozen=True)
class WorkbookAuditReport:
    passed: bool
    formula_errors: list[dict[str, str]] = field(default_factory=list)
    wind_formulas: list[dict[str, str]] = field(default_factory=list)
    needs_excel_relay: bool = False
    balance_checks: list[dict[str, Any]] = field(default_factory=list)


def repair_gbk_filename(raw_name: str) -> str:
    """Repair CP437-decoded GBK filenames commonly produced by Windows ZIP archives."""
    try:
        repaired = raw_name.encode("cp437").decode("gbk")
        if repaired and repaired != raw_name:
            return repaired
    except (UnicodeEncodeError, UnicodeDecodeError):
        pass
    return raw_name


def apply_assumption_updates(
    workbook_path: Path,
    updates: list[AssumptionUpdate],
    output_path: Path,
    *,
    allow_formula_overwrite: bool = False,
) -> list[CellChangeRecord]:
    """Update assumption cells in an Excel workbook while protecting formula cells."""
    if not workbook_path.is_file():
        raise FileNotFoundError(f"workbook_missing:{workbook_path}")
    wb = openpyxl.load_workbook(workbook_path, data_only=False)
    changes: list[CellChangeRecord] = []
    for item in updates:
        if item.sheet not in wb.sheetnames:
            raise KeyError(f"workbook_sheet_not_found:{item.sheet}")
        ws = wb[item.sheet]
        cell = ws[item.cell]
        old_val = cell.value
        if (
            not allow_formula_overwrite
            and isinstance(old_val, str)
            and old_val.lstrip().startswith("=")
        ):
            raise ValueError(f"formula_cell_protected:{item.sheet}!{item.cell}")
        cell.value = item.value
        changes.append(
            CellChangeRecord(
                sheet=item.sheet,
                cell=item.cell,
                old_value=old_val,
                new_value=item.value,
                reason=item.reason,
            )
        )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(output_path)
    log.info(
        "model_updater_assumptions_applied",
        source=workbook_path.name,
        output=output_path.name,
        changes=len(changes),
    )
    return changes


def audit_workbook_formulas(
    workbook_path: Path,
    *,
    balance_pairs: list[tuple[str, str, str, float]] | None = None,
) -> WorkbookAuditReport:
    """Scan workbook for Excel error tokens, Wind plugin formulas, and optional balance checks.

    balance_pairs: list of (sheet, lhs_cell, rhs_cell, tolerance).
    """
    if not workbook_path.is_file():
        raise FileNotFoundError(f"workbook_missing:{workbook_path}")
    wb_formulas = openpyxl.load_workbook(workbook_path, data_only=False)
    wb_values = openpyxl.load_workbook(workbook_path, data_only=True)

    formula_errors: list[dict[str, str]] = []
    wind_formulas: list[dict[str, str]] = []

    for sheet_name in wb_formulas.sheetnames:
        ws_f = wb_formulas[sheet_name]
        ws_v = wb_values[sheet_name]
        for row in ws_f.iter_rows():
            for cell in row:
                val = cell.value
                if isinstance(val, str):
                    upper = val.strip().upper()
                    if any(upper.startswith(prefix) for prefix in WIND_FORMULA_PREFIXES):
                        wind_formulas.append(
                            {"sheet": sheet_name, "cell": cell.coordinate, "formula": val}
                        )
                    if upper in EXCEL_ERROR_TOKENS:
                        formula_errors.append(
                            {"sheet": sheet_name, "cell": cell.coordinate, "error": upper}
                        )
                cached = ws_v[cell.coordinate].value
                if isinstance(cached, str) and cached.strip().upper() in EXCEL_ERROR_TOKENS:
                    entry = {
                        "sheet": sheet_name,
                        "cell": cell.coordinate,
                        "error": cached.strip().upper(),
                    }
                    if entry not in formula_errors:
                        formula_errors.append(entry)

    balance_checks: list[dict[str, Any]] = []
    balance_failed = False
    for sheet_name, lhs_ref, rhs_ref, tol in balance_pairs or []:
        ws_v = wb_values[sheet_name]
        lhs = ws_v[lhs_ref].value
        rhs = ws_v[rhs_ref].value
        if isinstance(lhs, (int, float)) and isinstance(rhs, (int, float)):
            diff = abs(float(lhs) - float(rhs))
            ok = diff <= tol
        else:
            diff = None
            ok = False
        if not ok:
            balance_failed = True
        balance_checks.append(
            {
                "sheet": sheet_name,
                "lhs": lhs_ref,
                "rhs": rhs_ref,
                "lhs_value": lhs,
                "rhs_value": rhs,
                "diff": diff,
                "tolerance": tol,
                "passed": ok,
            }
        )

    passed = not formula_errors and not balance_failed
    needs_relay = bool(wind_formulas)
    log.info(
        "model_updater_workbook_audited",
        workbook=workbook_path.name,
        passed=passed,
        errors=len(formula_errors),
        wind_formulas=len(wind_formulas),
    )
    return WorkbookAuditReport(
        passed=passed,
        formula_errors=formula_errors,
        wind_formulas=wind_formulas,
        needs_excel_relay=needs_relay,
        balance_checks=balance_checks,
    )


class ExcelRelayClient:
    """Delegate workbook recalculation (including Wind Excel formulas) to RWB Excel relay."""

    def __init__(
        self,
        relay_url: str,
        *,
        token: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        timeout: int = 30,
    ):
        parsed = urlsplit(relay_url)
        is_loopback = parsed.hostname in {"127.0.0.1", "localhost", "::1"}
        if parsed.scheme != "https" and not (parsed.scheme == "http" and is_loopback):
            raise ValueError("excel_relay_url_must_be_https_or_loopback")
        self.relay_url = relay_url.rstrip("/")
        self._token = token
        self._transport = transport
        self._timeout = timeout

    async def recalculate_workbook(
        self,
        workbook_path: Path,
        output_path: Path,
        *,
        refresh_wind: bool = True,
    ) -> dict[str, Any]:
        """Upload workbook bytes to Excel relay, save recalculated bytes, and return audit receipt."""
        if not workbook_path.is_file():
            raise FileNotFoundError(f"workbook_missing:{workbook_path}")
        raw_bytes = workbook_path.read_bytes()
        input_sha256 = hashlib.sha256(raw_bytes).hexdigest()
        headers = {"X-Workbook-SHA256": input_sha256}
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"

        async with httpx.AsyncClient(
            transport=self._transport,
            timeout=self._timeout,
            trust_env=False,
            follow_redirects=False,
            headers=headers,
        ) as client:
            response = await client.post(
                f"{self.relay_url}/recalculate",
                files={"workbook": (workbook_path.name, raw_bytes)},
                data={"refresh_wind": "true" if refresh_wind else "false"},
            )
            if response.is_redirect or response.status_code != 200:
                raise RuntimeError(f"excel_relay_failed:http_{response.status_code}")
            recalculated_bytes = response.content

        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(recalculated_bytes)
        output_sha256 = hashlib.sha256(recalculated_bytes).hexdigest()
        audit = audit_workbook_formulas(output_path)
        log.info(
            "model_updater_excel_relay_completed",
            input_sha256=input_sha256[:12],
            output_sha256=output_sha256[:12],
            audit_passed=audit.passed,
        )
        return {
            "status": "completed" if audit.passed else "audit_failed",
            "input_sha256": input_sha256,
            "output_sha256": output_sha256,
            "output_path": str(output_path),
            "formula_errors": audit.formula_errors,
            "wind_formula_count": len(audit.wind_formulas),
        }
