# Step-by-Step Guide: RFQ Comparison Matrix Validation

## 1) Start with your data
1. Collect supplier quotes with at least: price, currency, Incoterm, MOQ, lead time, quality/reliability ratings, payment discount terms.
2. Add hidden costs by Incoterm in each quote (`additional_costs`), plus duty and anti-dumping percentages where relevant.
3. Set quote scope flags (`includes_commissioning`, `includes_training`, etc.).

## 2) Define the scenario
1. Set `required_quantity` and `destination`.
2. Document FX conversion inputs: `exchange_rates`, `exchange_rate_source`, and `exchange_rate_date`.
3. Set `volatility_buffer_pct` to account for currency risk.
4. Define `scope_additions_per_unit` for any scope that may be missing from some suppliers.
5. Set scoring `weights` and ensure they sum to exactly 1.0.
6. Provide `wacc_pct` for early-payment discount decisioning.

## 3) Run from the CLI
```bash
python app.py --quotes sample_quotes.json --scenario sample_scenario.json
```
Optional output file:
```bash
python app.py --quotes sample_quotes.json --scenario sample_scenario.json --out comparison_output.json
```

## 4) Use the interactive front-end
1. Start a static server from repo root:
   ```bash
   python -m http.server 8000
   ```
2. Open <http://localhost:8000/web/>.
3. Click **Load sample data** (preloaded by default).
4. Edit quotes and scenario JSON as needed.
5. Click **Run validation**.
6. Review ranked suppliers, weighted scores, and warnings.

## 5) Interpret the output
1. Check **rank** and **weighted_score** for overall recommendation.
2. Confirm **effective_unit_cost_base_ccy** is used for fair price comparison.
3. Review warnings for Incoterm normalization and MOQ risk flags.
4. Check early-payment guidance (`Take discount` vs `Do not prioritize discount`) based on APR vs WACC.

## 6) Validate common error traps
- Never compare EXW/FCA with DDP without normalization.
- Ensure duties are represented correctly (FTA, anti-dumping, origin-sensitive risks).
- Confirm missing scope is monetized before scoring.
- Verify scoring direction is consistent (5 = best).
- Confirm weights sum to 1.0.
