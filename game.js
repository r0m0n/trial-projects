const TOTAL_PERIODS = 30;
const HIGHSCORE_KEY = "supply-chain-highscores";

const config = {
  baseDemand: 90,
  demandVolatility: 35,
  productionCost: 14,
  transportCostSlow: 4,
  transportCostFast: 9,
  storageCost: 2,
  shortagePenalty: 22,
  expansionCost: 30,
};

const state = {
  period: 1,
  inventory: 160,
  backlog: 0,
  productionCapacity: 120,
  supplierPipeline: 0,
  leadTime: 2,
  serviceDelivered: 0,
  demandTotal: 0,
  totalCost: 0,
  latestDemand: 0,
  latestEvent: "Kein Ereignis",
  latestTransportMode: "slow",
  gameOver: false,
};

const elements = {
  metrics: document.getElementById("metrics"),
  status: document.getElementById("status"),
  form: document.getElementById("decisionForm"),
  log: document.getElementById("log"),
  highscore: document.getElementById("highscore"),
  nextTurnBtn: document.getElementById("nextTurnBtn"),
  restartBtn: document.getElementById("restartBtn"),
  canvas: document.getElementById("supplyCanvas"),
};

const formatNumber = (value) => new Intl.NumberFormat("de-DE").format(Math.round(value));

function randomDemand() {
  return Math.max(20, Math.round(config.baseDemand + (Math.random() - 0.5) * 2 * config.demandVolatility));
}

function randomEvent() {
  const roll = Math.random();
  if (roll < 0.12) {
    return { name: "Nachfrageanstieg", demandBoost: 55, delay: 0, productionHit: 0, strike: false };
  }
  if (roll < 0.2) {
    return { name: "Lieferverzögerung", demandBoost: 0, delay: 1, productionHit: 0, strike: false };
  }
  if (roll < 0.27) {
    return { name: "Produktionsausfall", demandBoost: 0, delay: 0, productionHit: 0.35, strike: false };
  }
  if (roll < 0.33) {
    return { name: "Transportstreik", demandBoost: 0, delay: 2, productionHit: 0, strike: true };
  }
  return { name: "Kein Ereignis", demandBoost: 0, delay: 0, productionHit: 0, strike: false };
}

function serviceLevel() {
  if (!state.demandTotal) return 100;
  return (state.serviceDelivered / state.demandTotal) * 100;
}

function score() {
  return serviceLevel() * 1000 - state.totalCost;
}

function pushLog(message, className = "") {
  const li = document.createElement("li");
  li.textContent = message;
  if (className) li.classList.add(className);
  elements.log.prepend(li);
}

function drawSupplyChain() {
  const ctx = elements.canvas.getContext("2d");
  const width = elements.canvas.width;
  const height = elements.canvas.height;

  ctx.clearRect(0, 0, width, height);

  const nodes = [
    { x: 90, y: 120, label: "Lieferant", value: state.supplierPipeline },
    { x: 280, y: 120, label: "Produktion", value: state.productionCapacity },
    { x: 470, y: 120, label: "Lager", value: state.inventory },
    { x: 620, y: 120, label: "Markt", value: state.latestDemand },
  ];

  ctx.strokeStyle = "#61dafb";
  ctx.lineWidth = 3;
  for (let i = 0; i < nodes.length - 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(nodes[i].x + 45, nodes[i].y);
    ctx.lineTo(nodes[i + 1].x - 45, nodes[i + 1].y);
    ctx.stroke();
  }

  nodes.forEach((node, index) => {
    ctx.fillStyle = index === 3 ? "#1e7f4f" : "#1f2d48";
    ctx.strokeStyle = "#8ddcff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(node.x - 45, node.y - 34, 90, 68, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#edf0f5";
    ctx.font = "13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(node.label, node.x, node.y - 6);
    ctx.font = "bold 15px sans-serif";
    ctx.fillText(formatNumber(node.value), node.x, node.y + 16);
  });
}

function saveHighscore() {
  const entry = {
    date: new Date().toLocaleString("de-DE"),
    score: Math.round(score()),
    service: serviceLevel().toFixed(1),
    cost: Math.round(state.totalCost),
  };
  const existing = JSON.parse(localStorage.getItem(HIGHSCORE_KEY) || "[]");
  const merged = [...existing, entry].sort((a, b) => b.score - a.score).slice(0, 5);
  localStorage.setItem(HIGHSCORE_KEY, JSON.stringify(merged));
}

function renderHighscore() {
  const items = JSON.parse(localStorage.getItem(HIGHSCORE_KEY) || "[]");
  elements.highscore.innerHTML = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.textContent = "Noch kein Highscore";
    elements.highscore.append(li);
    return;
  }
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = `${item.date}: Score ${formatNumber(item.score)} (Service ${item.service}%, Kosten ${formatNumber(item.cost)})`;
    elements.highscore.append(li);
  });
}

function render() {
  const metricList = [
    ["Periode", `${state.period}/${TOTAL_PERIODS}`],
    ["Lagerbestand", formatNumber(state.inventory)],
    ["Nachfrage", formatNumber(state.latestDemand)],
    ["Lieferzeit", `${state.leadTime} Wochen`],
    ["Backlog", formatNumber(state.backlog)],
    ["Produktionskapazität", formatNumber(state.productionCapacity)],
    ["Gesamtkosten", `${formatNumber(state.totalCost)} €`],
    ["Servicelevel", `${serviceLevel().toFixed(1)} %`],
    ["Score", formatNumber(score())],
    ["Event", state.latestEvent],
  ];

  elements.metrics.innerHTML = metricList
    .map(([name, value]) => `<article class="metric"><span>${name}</span><strong>${value}</strong></article>`)
    .join("");

  if (state.gameOver) {
    elements.status.innerHTML = `Spiel beendet. Finaler Score: <strong>${formatNumber(score())}</strong>.`;
    elements.nextTurnBtn.disabled = true;
  } else {
    elements.status.textContent = `Periode ${state.period}: Triff deine Entscheidungen für Produktion, Lager und Transport.`;
    elements.nextTurnBtn.disabled = false;
  }

  drawSupplyChain();
  renderHighscore();
}

function applyTurn(decision) {
  const event = randomEvent();
  state.latestEvent = event.name;

  state.productionCapacity += decision.capacityExpansion;

  const effectiveCapacity = Math.max(0, Math.round(state.productionCapacity * (1 - event.productionHit)));
  const produced = Math.min(decision.productionQty, effectiveCapacity);

  const orderArrivesNow = state.supplierPipeline;
  const transportDelay = decision.transportMode === "fast" ? 1 : 2;
  const strikeDelay = event.delay;
  state.leadTime = transportDelay + strikeDelay;

  state.supplierPipeline = Math.round(decision.supplierOrder * (event.strike ? 0.5 : 1));

  let inventory = state.inventory + produced + orderArrivesNow;
  inventory = Math.min(inventory, decision.warehouseCapacity);

  const demand = randomDemand() + event.demandBoost + state.backlog;
  state.latestDemand = demand;
  state.demandTotal += demand;

  const fulfilled = Math.min(inventory, demand);
  state.serviceDelivered += fulfilled;
  state.backlog = Math.max(0, demand - fulfilled);
  state.inventory = Math.max(0, inventory - fulfilled);

  const productionCost = produced * config.productionCost;
  const transportCostPerUnit = decision.transportMode === "fast" ? config.transportCostFast : config.transportCostSlow;
  const transportCost = decision.supplierOrder * transportCostPerUnit;
  const storageCost = Math.max(state.inventory, decision.safetyStock) * config.storageCost;
  const shortageCost = state.backlog * config.shortagePenalty;
  const expansionCost = decision.capacityExpansion * config.expansionCost;

  const roundCost = productionCost + transportCost + storageCost + shortageCost + expansionCost;
  state.totalCost += roundCost;

  const backlogClass = state.backlog > 0 ? "danger" : "";
  pushLog(
    `P${state.period}: Event=${event.name}, Nachfrage=${demand}, erfüllt=${fulfilled}, Backlog=${state.backlog}, Rundekosten=${formatNumber(roundCost)} €`,
    backlogClass,
  );

  state.period += 1;
  if (state.period > TOTAL_PERIODS) {
    state.gameOver = true;
    saveHighscore();
  }
}

function resetState() {
  Object.assign(state, {
    period: 1,
    inventory: 160,
    backlog: 0,
    productionCapacity: 120,
    supplierPipeline: 0,
    leadTime: 2,
    serviceDelivered: 0,
    demandTotal: 0,
    totalCost: 0,
    latestDemand: 0,
    latestEvent: "Kein Ereignis",
    latestTransportMode: "slow",
    gameOver: false,
  });
  elements.log.innerHTML = "";
  pushLog("Neues Spiel gestartet.");
  render();
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.gameOver) return;

  const decision = {
    productionQty: Number(document.getElementById("productionQty").value),
    capacityExpansion: Number(document.getElementById("capacityExpansion").value),
    supplierOrder: Number(document.getElementById("supplierOrder").value),
    safetyStock: Number(document.getElementById("safetyStock").value),
    warehouseCapacity: Number(document.getElementById("warehouseCapacity").value),
    transportMode: document.getElementById("transportMode").value,
  };

  applyTurn(decision);
  render();
});

elements.restartBtn.addEventListener("click", resetState);

resetState();
