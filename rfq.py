from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Dict, List, Tuple

INCOTERM_TO_EXTRA_KEYS = {
    "DDP": [],
    "FCA": ["freight_to_destination", "insurance"],
    "EXW": [
        "inland_freight",
        "export_handling",
        "main_carriage",
        "customs_duty",
        "customs_handling",
        "insurance",
        "destination_freight",
    ],
}


@dataclass
class SupplierQuote:
    name: str
    quoted_unit_price: float
    currency: str
    incoterm: str
    moq: int
    lead_time_days: int
    quality_score: float
    on_time_score: float
    payment_discount_pct: float
    payment_days_saved: int
    includes_commissioning: bool = True
    includes_training: bool = True
    includes_extended_warranty: bool = True
    includes_spares: bool = True
    includes_packaging: bool = True
    origin_country: str = ""
    hs_code: str = ""
    fta_eligible: bool = False
    anti_dumping_duty_pct: float = 0.0
    additional_costs: Dict[str, float] = field(default_factory=dict)


@dataclass
class ComparisonInput:
    required_quantity: int
    destination: str
    exchange_rates: Dict[str, float]
    exchange_rate_source: str
    exchange_rate_date: str
    volatility_buffer_pct: float
    scope_additions_per_unit: Dict[str, float]
    weights: Dict[str, float]
    wacc_pct: float


def landed_cost_per_unit(quote: SupplierQuote) -> Tuple[float, List[str]]:
    incoterm = quote.incoterm.upper()
    warnings: List[str] = []
    base = quote.quoted_unit_price

    if incoterm not in INCOTERM_TO_EXTRA_KEYS:
        raise ValueError(f"Unsupported incoterm: {quote.incoterm}")

    for key in INCOTERM_TO_EXTRA_KEYS[incoterm]:
        base += quote.additional_costs.get(key, 0.0)

    if incoterm in {"EXW", "FCA"}:
        warnings.append(
            f"{quote.name}: {incoterm} quote normalized to destination. Direct comparison with DDP is invalid without this adjustment."
        )

    return base, warnings


def apply_moq(landed_unit_cost: float, moq: int, required_qty: int) -> Tuple[float, List[str]]:
    warnings: List[str] = []
    if required_qty <= 0:
        raise ValueError("required quantity must be > 0")
    if moq <= 0:
        raise ValueError("MOQ must be > 0")

    if required_qty < moq:
        effective = (moq * landed_unit_cost) / required_qty
        if moq > 1.5 * required_qty:
            warnings.append("MOQ is >1.5x required quantity")
        return effective, warnings
    return landed_unit_cost, warnings


def convert_currency(unit_cost: float, currency: str, rates: Dict[str, float], volatility_buffer_pct: float) -> float:
    if currency not in rates:
        raise ValueError(f"Missing exchange rate for {currency}")
    converted = unit_cost * rates[currency]
    return converted * (1 + volatility_buffer_pct / 100)


def scope_adjustment_per_unit(quote: SupplierQuote, scope_additions: Dict[str, float]) -> float:
    total = 0.0
    if not quote.includes_commissioning:
        total += scope_additions.get("commissioning", 0.0)
    if not quote.includes_training:
        total += scope_additions.get("training", 0.0)
    if not quote.includes_extended_warranty:
        total += scope_additions.get("extended_warranty", 0.0)
    if not quote.includes_spares:
        total += scope_additions.get("spares", 0.0)
    if not quote.includes_packaging:
        total += scope_additions.get("packaging", 0.0)
    return total


def early_payment_annualized_return(discount_pct: float, days_saved: int) -> float:
    if days_saved <= 0:
        return 0.0
    return (discount_pct / 100.0 / days_saved) * 365 * 100


def validate_weights(weights: Dict[str, float]) -> None:
    if abs(sum(weights.values()) - 1.0) >= 0.001:
        raise ValueError("Weights must sum to 1.0")


def normalize_scores(values: Dict[str, float], higher_is_better: bool) -> Dict[str, float]:
    min_v = min(values.values())
    max_v = max(values.values())
    if max_v == min_v:
        return {k: 5.0 for k in values}

    scores: Dict[str, float] = {}
    for name, value in values.items():
        if higher_is_better:
            scaled = (value - min_v) / (max_v - min_v)
        else:
            scaled = (max_v - value) / (max_v - min_v)
        scores[name] = 1 + 4 * scaled
    return scores


def compare_quotes(quotes: List[SupplierQuote], config: ComparisonInput) -> Dict[str, object]:
    validate_weights(config.weights)

    rows = []
    warnings: List[str] = []

    for quote in quotes:
        landed, landed_warnings = landed_cost_per_unit(quote)
        warnings.extend(landed_warnings)

        moq_cost, moq_warnings = apply_moq(landed, quote.moq, config.required_quantity)
        warnings.extend([f"{quote.name}: {w}" for w in moq_warnings])

        scope_add = scope_adjustment_per_unit(quote, config.scope_additions_per_unit)
        adjusted_cost = moq_cost + scope_add

        duty_pct = quote.additional_costs.get("duty_pct", 0.0)
        if quote.anti_dumping_duty_pct:
            duty_pct += quote.anti_dumping_duty_pct
        if quote.fta_eligible:
            duty_pct = max(duty_pct - quote.additional_costs.get("fta_reduction_pct", duty_pct), 0.0)

        adjusted_cost += adjusted_cost * duty_pct / 100
        adjusted_cost_base_ccy = convert_currency(
            adjusted_cost,
            quote.currency,
            config.exchange_rates,
            config.volatility_buffer_pct,
        )

        apr = early_payment_annualized_return(quote.payment_discount_pct, quote.payment_days_saved)
        payment_note = "Take discount" if apr > config.wacc_pct else "Do not prioritize discount"

        rows.append(
            {
                "supplier": quote.name,
                "incoterm": quote.incoterm,
                "landed_unit_cost_quote_ccy": round(landed, 2),
                "effective_unit_cost_after_moq_and_scope_quote_ccy": round(adjusted_cost, 2),
                "effective_unit_cost_base_ccy": round(adjusted_cost_base_ccy, 2),
                "lead_time_days": quote.lead_time_days,
                "quality": quote.quality_score,
                "on_time": quote.on_time_score,
                "early_payment_apr_pct": round(apr, 2),
                "payment_guidance": payment_note,
                "hs_code": quote.hs_code,
                "origin_country": quote.origin_country,
                "fta_eligible": quote.fta_eligible,
            }
        )

    costs = {r["supplier"]: r["effective_unit_cost_base_ccy"] for r in rows}
    lead_times = {r["supplier"]: r["lead_time_days"] for r in rows}
    quality = {r["supplier"]: r["quality"] for r in rows}
    on_time = {r["supplier"]: r["on_time"] for r in rows}

    price_scores = normalize_scores(costs, higher_is_better=False)
    lead_scores = normalize_scores(lead_times, higher_is_better=False)
    quality_scores = normalize_scores(quality, higher_is_better=True)
    on_time_scores = normalize_scores(on_time, higher_is_better=True)

    for row in rows:
        s = row["supplier"]
        weighted = (
            price_scores[s] * config.weights["price"]
            + lead_scores[s] * config.weights["delivery"]
            + quality_scores[s] * config.weights["quality"]
            + on_time_scores[s] * config.weights["reliability"]
        )
        row["weighted_score"] = round(weighted, 3)

    rows.sort(key=lambda r: r["weighted_score"], reverse=True)
    for i, row in enumerate(rows, start=1):
        row["rank"] = i

    return {
        "rows": rows,
        "warnings": warnings,
        "meta": {
            "exchange_rate_source": config.exchange_rate_source,
            "exchange_rate_date": config.exchange_rate_date,
            "generated_on": str(date.today()),
            "destination": config.destination,
        },
    }
