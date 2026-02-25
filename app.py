from __future__ import annotations

import argparse
import json
from pathlib import Path

from rfq import ComparisonInput, SupplierQuote, compare_quotes


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def run(quotes_path: Path, scenario_path: Path) -> dict:
    quote_data = load_json(quotes_path)
    scenario = load_json(scenario_path)

    quotes = [SupplierQuote(**row) for row in quote_data]
    comparison_input = ComparisonInput(**scenario)
    return compare_quotes(quotes, comparison_input)


def main() -> None:
    parser = argparse.ArgumentParser(description="RFQ Comparison Matrix Validation")
    parser.add_argument("--quotes", type=Path, default=Path("sample_quotes.json"))
    parser.add_argument("--scenario", type=Path, default=Path("sample_scenario.json"))
    parser.add_argument("--out", type=Path, help="Optional output JSON path")
    args = parser.parse_args()

    result = run(args.quotes, args.scenario)
    out = json.dumps(result, indent=2)

    if args.out:
        args.out.write_text(out, encoding="utf-8")
        print(f"Wrote output to {args.out}")
    else:
        print(out)


if __name__ == "__main__":
    main()
