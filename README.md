# RFQ Comparison Matrix Validation App

Python app for purchasing teams to normalize and compare supplier RFQs to a common total-cost basis.

## Implements Type 5 workflow checks

- Incoterm normalization (`EXW`, `FCA`, `DDP`) to common delivery point
- MOQ impact recalculation when required quantity is below supplier MOQ
- Currency conversion with explicit source/date and volatility buffer
- Customs and duty adjustments (including FTA and anti-dumping flags)
- Scope equalization (commissioning, training, warranty, spares, packaging)
- Early payment discount annualized return vs WACC
- Weighted scoring consistency and ranking (`weights` must sum to `1.0`)

## Run CLI

```bash
python app.py --quotes sample_quotes.json --scenario sample_scenario.json
```

Optional output file:

```bash
python app.py --quotes sample_quotes.json --scenario sample_scenario.json --out comparison_output.json
```

## Interactive front-end

```bash
python -m http.server 8000
```

Then open <http://localhost:8000/web/>.

## Step-by-step usage guide

See `docs/STEP_BY_STEP_GUIDE.md`.

## Test

```bash
python -m unittest discover -s tests
```
