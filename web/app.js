const sampleQuotes = [
  {
    name: "Supplier A",
    quoted_unit_price: 1000,
    currency: "USD",
    incoterm: "EXW",
    moq: 120,
    lead_time_days: 45,
    quality_score: 4.2,
    on_time_score: 4.1,
    payment_discount_pct: 2.0,
    payment_days_saved: 20,
    includes_commissioning: false,
    includes_training: false,
    includes_extended_warranty: true,
    includes_spares: false,
    includes_packaging: true,
    origin_country: "CN",
    hs_code: "8479.89",
    fta_eligible: false,
    anti_dumping_duty_pct: 5.0,
    additional_costs: {
      inland_freight: 20,
      export_handling: 10,
      main_carriage: 60,
      customs_duty: 30,
      customs_handling: 8,
      insurance: 6,
      destination_freight: 10,
      duty_pct: 4.5,
    },
  },
  {
    name: "Supplier B",
    quoted_unit_price: 1130,
    currency: "EUR",
    incoterm: "FCA",
    moq: 80,
    lead_time_days: 38,
    quality_score: 4.6,
    on_time_score: 4.5,
    payment_discount_pct: 1.0,
    payment_days_saved: 10,
    origin_country: "DE",
    hs_code: "8479.89",
    fta_eligible: true,
    anti_dumping_duty_pct: 0.0,
    additional_costs: {
      freight_to_destination: 40,
      insurance: 5,
      duty_pct: 2.0,
      fta_reduction_pct: 2.0,
    },
  },
  {
    name: "Supplier C",
    quoted_unit_price: 1250,
    currency: "USD",
    incoterm: "DDP",
    moq: 100,
    lead_time_days: 50,
    quality_score: 4.8,
    on_time_score: 4.7,
    payment_discount_pct: 1.5,
    payment_days_saved: 30,
    origin_country: "US",
    hs_code: "8479.89",
    fta_eligible: false,
    anti_dumping_duty_pct: 0.0,
    additional_costs: {},
  },
];

const sampleScenario = {
  required_quantity: 100,
  destination: "Plant A",
  exchange_rates: { USD: 1.0, EUR: 1.1 },
  exchange_rate_source: "ECB",
  exchange_rate_date: "2026-01-01",
  volatility_buffer_pct: 2.0,
  scope_additions_per_unit: {
    commissioning: 30,
    training: 20,
    extended_warranty: 15,
    spares: 18,
    packaging: 10,
  },
  weights: { price: 0.4, delivery: 0.2, quality: 0.25, reliability: 0.15 },
  wacc_pct: 12.0,
};

const INCOTERM_KEYS = {
  DDP: [],
  FCA: ["freight_to_destination", "insurance"],
  EXW: [
    "inland_freight",
    "export_handling",
    "main_carriage",
    "customs_duty",
    "customs_handling",
    "insurance",
    "destination_freight",
  ],
};

function landedCostPerUnit(quote) {
  const incoterm = quote.incoterm.toUpperCase();
  if (!INCOTERM_KEYS[incoterm]) throw new Error(`Unsupported incoterm: ${quote.incoterm}`);

  let base = quote.quoted_unit_price;
  for (const key of INCOTERM_KEYS[incoterm]) {
    base += (quote.additional_costs?.[key] ?? 0);
  }

  const warnings = [];
  if (["EXW", "FCA"].includes(incoterm)) {
    warnings.push(`${quote.name}: ${incoterm} normalized; do not compare directly to DDP without this adjustment.`);
  }
  return [base, warnings];
}

function applyMoq(unitCost, moq, requiredQty) {
  if (requiredQty <= 0) throw new Error("required quantity must be > 0");
  if (moq <= 0) throw new Error("MOQ must be > 0");

  const warnings = [];
  if (requiredQty < moq) {
    const effective = (moq * unitCost) / requiredQty;
    if (moq > 1.5 * requiredQty) warnings.push("MOQ is >1.5x required quantity");
    return [effective, warnings];
  }
  return [unitCost, warnings];
}

function convertCurrency(amount, currency, rates, volBufferPct) {
  if (!(currency in rates)) throw new Error(`Missing exchange rate for ${currency}`);
  return amount * rates[currency] * (1 + volBufferPct / 100);
}

function scopeAdjustment(quote, additions) {
  let total = 0;
  if (quote.includes_commissioning === false) total += additions.commissioning ?? 0;
  if (quote.includes_training === false) total += additions.training ?? 0;
  if (quote.includes_extended_warranty === false) total += additions.extended_warranty ?? 0;
  if (quote.includes_spares === false) total += additions.spares ?? 0;
  if (quote.includes_packaging === false) total += additions.packaging ?? 0;
  return total;
}

function annualizedReturn(discountPct, daysSaved) {
  if (daysSaved <= 0) return 0;
  return ((discountPct / 100) / daysSaved) * 365 * 100;
}

function normalizeScores(values, higherIsBetter) {
  const entries = Object.entries(values);
  const only = entries.map(([, v]) => v);
  const min = Math.min(...only);
  const max = Math.max(...only);

  const out = {};
  if (max === min) {
    for (const [name] of entries) out[name] = 5;
    return out;
  }

  for (const [name, value] of entries) {
    const scaled = higherIsBetter ? (value - min) / (max - min) : (max - value) / (max - min);
    out[name] = 1 + 4 * scaled;
  }
  return out;
}

function compareQuotes(quotes, config) {
  const weightTotal = Object.values(config.weights).reduce((a, b) => a + b, 0);
  if (Math.abs(weightTotal - 1.0) >= 0.001) throw new Error("Weights must sum to 1.0");

  const rows = [];
  const warnings = [];

  for (const quote of quotes) {
    const [landed, landedWarn] = landedCostPerUnit(quote);
    warnings.push(...landedWarn);

    const [moqAdjusted, moqWarn] = applyMoq(landed, quote.moq, config.required_quantity);
    warnings.push(...moqWarn.map(w => `${quote.name}: ${w}`));

    let adjusted = moqAdjusted + scopeAdjustment(quote, config.scope_additions_per_unit);

    let dutyPct = quote.additional_costs?.duty_pct ?? 0;
    if (quote.anti_dumping_duty_pct) dutyPct += quote.anti_dumping_duty_pct;
    if (quote.fta_eligible) dutyPct = Math.max(dutyPct - (quote.additional_costs?.fta_reduction_pct ?? dutyPct), 0);

    adjusted += adjusted * dutyPct / 100;
    const baseCost = convertCurrency(adjusted, quote.currency, config.exchange_rates, config.volatility_buffer_pct);
    const apr = annualizedReturn(quote.payment_discount_pct, quote.payment_days_saved);

    rows.push({
      supplier: quote.name,
      incoterm: quote.incoterm,
      landed_unit_cost_quote_ccy: Number(landed.toFixed(2)),
      effective_unit_cost_after_moq_and_scope_quote_ccy: Number(adjusted.toFixed(2)),
      effective_unit_cost_base_ccy: Number(baseCost.toFixed(2)),
      lead_time_days: quote.lead_time_days,
      quality: quote.quality_score,
      on_time: quote.on_time_score,
      early_payment_apr_pct: Number(apr.toFixed(2)),
      payment_guidance: apr > config.wacc_pct ? "Take discount" : "Do not prioritize discount",
    });
  }

  const costs = Object.fromEntries(rows.map(r => [r.supplier, r.effective_unit_cost_base_ccy]));
  const lead = Object.fromEntries(rows.map(r => [r.supplier, r.lead_time_days]));
  const qual = Object.fromEntries(rows.map(r => [r.supplier, r.quality]));
  const rel = Object.fromEntries(rows.map(r => [r.supplier, r.on_time]));

  const priceScores = normalizeScores(costs, false);
  const leadScores = normalizeScores(lead, false);
  const qualityScores = normalizeScores(qual, true);
  const reliabilityScores = normalizeScores(rel, true);

  for (const row of rows) {
    const s = row.supplier;
    row.weighted_score = Number((
      priceScores[s] * config.weights.price +
      leadScores[s] * config.weights.delivery +
      qualityScores[s] * config.weights.quality +
      reliabilityScores[s] * config.weights.reliability
    ).toFixed(3));
  }

  rows.sort((a, b) => b.weighted_score - a.weighted_score);
  rows.forEach((r, i) => r.rank = i + 1);

  return {
    rows,
    warnings,
    meta: {
      destination: config.destination,
      exchange_rate_source: config.exchange_rate_source,
      exchange_rate_date: config.exchange_rate_date,
      generated_on: new Date().toISOString().split("T")[0],
    }
  };
}

function renderTable(rows) {
  if (!rows.length) return "<p>No rows.</p>";
  const headers = ["rank", "supplier", "incoterm", "landed_unit_cost_quote_ccy", "effective_unit_cost_after_moq_and_scope_quote_ccy", "effective_unit_cost_base_ccy", "lead_time_days", "quality", "on_time", "early_payment_apr_pct", "payment_guidance", "weighted_score"];
  const th = headers.map(h => `<th>${h}</th>`).join("");
  const body = rows.map(r => `<tr>${headers.map(h => `<td>${r[h]}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
}

function setError(msg) {
  const box = document.getElementById("errorBox");
  if (!msg) {
    box.classList.add("hidden");
    box.textContent = "";
    return;
  }
  box.classList.remove("hidden");
  box.textContent = msg;
}

function loadSample() {
  document.getElementById("quotesJson").value = JSON.stringify(sampleQuotes, null, 2);
  document.getElementById("scenarioJson").value = JSON.stringify(sampleScenario, null, 2);
}

function runValidation() {
  setError("");
  try {
    const quotes = JSON.parse(document.getElementById("quotesJson").value);
    const scenario = JSON.parse(document.getElementById("scenarioJson").value);
    const result = compareQuotes(quotes, scenario);

    document.getElementById("meta").textContent = `Destination: ${result.meta.destination} | FX source/date: ${result.meta.exchange_rate_source} / ${result.meta.exchange_rate_date} | Generated: ${result.meta.generated_on}`;
    document.getElementById("resultsTableWrap").innerHTML = renderTable(result.rows);

    const warningsEl = document.getElementById("warnings");
    warningsEl.innerHTML = "";
    if (result.warnings.length === 0) {
      warningsEl.innerHTML = "<li>None</li>";
    } else {
      result.warnings.forEach(w => {
        const li = document.createElement("li");
        li.textContent = w;
        warningsEl.appendChild(li);
      });
    }
  } catch (err) {
    setError(err.message || String(err));
  }
}

document.getElementById("loadSampleBtn").addEventListener("click", loadSample);
document.getElementById("runBtn").addEventListener("click", runValidation);
loadSample();
