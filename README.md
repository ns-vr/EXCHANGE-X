# EXCHANGE-X
### A Market Microstructure & Quantitative Trading Research Workbench

<p align="center">
  <strong>Where markets meet mathematics.</strong><br/>
  A hands-on environment for exploring electronic order matching, liquidity, execution, market making and quantitative signals.
</p>

<p align="center">
  <a href="https://exchange-x-jet.vercel.app/"><img src="https://img.shields.io/badge/Live%20Demo-EXCHANGE--X-f97316?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo"/></a>
  <a href="https://github.com/ns-vr/EXCHANGE-X"><img src="https://img.shields.io/badge/Source-GitHub-171717?style=for-the-badge&logo=github" alt="GitHub"/></a>
  <img src="https://img.shields.io/badge/Language-TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Engine-C%2B%2B20-00599C?style=for-the-badge&logo=cplusplus&logoColor=white" alt="C++20"/>
  <img src="https://img.shields.io/badge/Status-Research%20Prototype-8b5cf6?style=for-the-badge" alt="Research Prototype"/>
</p>

---

## The idea

Every electronic exchange has a deceptively difficult job: continuously process incoming orders, decide which orders can trade, preserve priority, and keep the market state consistent.

**EXCHANGE-X** is an interactive exchange simulator and quantitative research workbench built around that problem.

It brings together a price-time-priority limit order book, a continuous double-auction matching engine, configurable market simulations, an automated market-making strategy, market microstructure analytics and execution benchmarks.

Rather than treating trading as a chart with buy and sell buttons, EXCHANGE-X lets you explore the mechanics underneath the market: how orders interact, how liquidity changes, how execution affects inventory and P&L, and how order-flow signals can be studied.

> **Project focus:** market microstructure · matching systems · quantitative research · execution analytics · performance measurement

## Why I built EXCHANGE-X

I built EXCHANGE-X to understand what happens beneath the charts and prices people usually associate with financial markets.

I was interested in the engineering question at the centre of electronic trading: **when thousands of buy and sell intentions interact, how does an exchange decide what executes, at what price, and in what order — while keeping the market state consistent?**

That question led me beyond a basic order-matching implementation. I wanted to explore how the matching process connects to liquidity, execution quality, market-making decisions and quantitative signals. I also wanted to make those mechanics observable: users should be able to change the order flow, bring their own data, run experiments and inspect the consequences rather than simply watch a pre-rendered trading dashboard.

EXCHANGE-X is my attempt to bring those connected ideas into one interactive environment and learn by building, testing and measuring them.

## The problem & the gap

Electronic markets are often introduced through isolated concepts: an order book in one example, a matching algorithm in another, and market indicators or trading strategies somewhere else. That makes it difficult to see how the pieces influence one another.

A matching engine can demonstrate price-time priority without showing how changing liquidity affects execution. A market dashboard can display prices and charts without exposing the order-level events that produced them. A strategy backtest can report P&L without making the underlying execution mechanics easy to inspect.

For someone learning market microstructure or experimenting with trading-system ideas, this creates a practical gap:

- **Disconnected concepts:** order matching, market simulation, market making and quantitative analysis are commonly explored separately.
- **Limited observability:** it can be hard to trace an incoming order through priority, fills, book changes and resulting market statistics.
- **Restricted experimentation:** fixed examples make it difficult to test different order flows, liquidity conditions and datasets in a repeatable way.
- **Unclear performance evidence:** throughput and latency claims are not meaningful without configurable workloads and transparent measurement conditions.

EXCHANGE-X is designed as an educational research prototype to explore that gap. It does not claim to replace professional exchange infrastructure or institutional trading platforms.

## The solution

EXCHANGE-X connects the core stages of a simplified electronic market in one workflow:

1. **Model the market:** create synthetic order flow or import a custom CSV dataset.
2. **Process orders:** submit orders to a price-time-priority matching engine and inspect executions, partial fills and cancellations.
3. **Observe liquidity:** follow changes to the bid and ask books, spread, depth and order-flow indicators.
4. **Experiment with strategies:** run an inventory-aware market-making strategy and examine its simulated P&L and risk.
5. **Investigate market behaviour:** calculate microstructure features and test statistical relationships using chronological train/test splits.
6. **Measure the system:** run configurable workloads and inspect throughput and latency distributions.
7. **Take the results further:** review experiment history and export supported data and reports to CSV or PDF.

The central idea is simple: **make the mechanics, their consequences and the experiments around them visible in one place.**


<p align="center">
  <a href="https://exchange-x-jet.vercel.app/"><strong>↗ Launch EXCHANGE-X</strong></a>
  &nbsp; · &nbsp;
  <a href="https://github.com/ns-vr/EXCHANGE-X"><strong>View source code</strong></a>
</p>

---

## What you can explore

| Module | What it does |
|---|---|
| **Order Book** | Inspect bid and ask liquidity, price levels, resting orders and depth. |
| **Matching Engine** | Submit market and limit orders, observe matching, partial fills, cancellations and execution events. |
| **Market Simulation** | Generate configurable order flow under different market conditions. |
| **Market Making** | Run an automated two-sided quoting strategy with inventory-aware pricing and P&L tracking. |
| **Quant Research** | Study order-book and order-flow signals using statistical models and time-ordered train/test evaluation. |
| **Performance Lab** | Benchmark matching workloads and inspect throughput and latency distributions. |
| **Dataset Manager** | Import, validate, map, combine, activate, rename and export order datasets. |
| **Reports & History** | Review saved simulation, research, benchmark and dataset-replay summaries. |

---

## System overview

```mermaid
flowchart TD
    A[CSV datasets / Synthetic order flow] --> B[Validation & Column Mapping]
    B --> C[Dataset Replay / Market Simulation]
    C --> D[Matching Engine]
    E[Manual Order Entry] --> D
    F[Market-Making Strategy] --> D
    D --> G[Limit Order Book]
    D --> H[Trade & Event History]
    G --> I[Market Microstructure Analytics]
    H --> I
    D --> J[Execution Benchmarks]
    I --> K[Quantitative Experiments]
    J --> L[Reports & Exports]
    K --> L
    I --> L
```

The application is organised around a shared engine state: order submissions, fills, book updates and simulation activity feed the corresponding views and analytics.

---

## 1 · The matching engine

At the centre of EXCHANGE-X is a continuous double-auction matching engine.

### Price-time priority

Orders are prioritised first by price and then by arrival sequence:

- A higher-priced bid has priority over a lower-priced bid.
- A lower-priced ask has priority over a higher-priced ask.
- Orders at the same price are processed FIFO (first in, first out).
- A crossing incoming order executes against the best available opposing price.
- Trades execute at the resting order's price.

### Supported order behaviour

- Market orders
- Limit orders
- Partial fills across resting liquidity
- Multiple fills from one incoming order
- Cancellation of open orders
- Duplicate order-ID and invalid-order rejection
- Execution records with order references, participant IDs, quantities, prices and latency measurements

The TypeScript engine maintains bid and ask price levels, FIFO queues at each level, an order lookup index and an execution/event history.

### Core engine flow

```text
Incoming order
     |
     v
Validate order
     |
     v
Find best opposing price
     |
     v
Does the order cross?
   /       \
 No         Yes
 |           |
Rest limit   Match FIFO resting order
order        |
             v
       Record execution
             |
       Remaining quantity?
          /       \
        Yes        No
         |          |
   Continue at     Mark filled
   next level
```

---

## 2 · Market simulation

Explore how different order-flow conditions affect the book and its executions.

Available scenario presets include:

- **Balanced Continuous Flow**
- **Institutional Buy Sweep**
- **Macro Sell-Off Flow**
- **Volatile Opening Auction**
- **Thin Book Stress Test**
- **Range-Bound Mean Reversion**
- **Custom scenarios**

Simulation parameters include participant count, initial price, volatility, liquidity depth, buy-side bias, order-arrival interval, market-order ratio, order size and duration.

You can start, pause, resume and reset a run, then inspect the resulting order book, trade activity and price/market series.

---

## 3 · Automated market making

EXCHANGE-X includes a configurable market-making strategy that quotes both sides of the book and manages inventory as executions occur.

Strategy controls include:

- Target spread
- Quote size
- Maximum inventory
- Inventory skew factor
- Re-quote threshold
- Market-maker participant identity

The strategy tracks:

- Realised P&L
- Unrealised P&L
- Total P&L
- Inventory and average entry price
- Cash balance
- Quotes placed and cancelled
- Fill count and fill rate
- Spread captured
- Adverse selection
- Maximum drawdown
- Equity curve

The strategy's P&L is driven by fills and mark-to-market calculations in the simulator; it is not a live brokerage account or a real-money trading system.

---

## 4 · Quantitative research lab

The research module reconstructs market observations from timestamp-ordered order data and studies short-horizon market behaviour.

### Market microstructure measures

- Best bid, best ask and mid-price
- Absolute and basis-point bid-ask spread
- Volume-weighted average price (VWAP)
- Order-book imbalance (OBI)
- Order-flow imbalance (OFI)
- Displayed market depth
- Effective spread
- Price impact / Kyle-style lambda estimate
- Realised volatility

### Experiment models

The current implementation includes four lightweight statistical model options:

| Model | Research angle |
|---|---|
| **AR(1) Mid-Price** | Autoregressive baseline for mid-price movement. |
| **OBI Linear** | Linear relationship between order-book imbalance and future returns. |
| **OFI Logistic** | Logistic model for directional movement using order-flow imbalance. |
| **Dual-Signal OLS** | Joint linear analysis using book and flow signals. |

Experiments expose a configurable chronological train/test split and prediction horizon.

Reported evaluation fields include:

- MAE and RMSE
- R-squared
- Directional accuracy
- Baseline directional accuracy
- Precision, recall and F1-score
- Model coefficients and estimated standard errors

**Research caveat:** These are experimental analyses over the selected dataset. Results depend on data quality, sample size, split and assumptions; they should not be interpreted as evidence of a profitable strategy or reliable live-market prediction.

---

## 5 · Performance lab

The Performance Lab runs a generated order workload against a fresh engine instance and reports measurements from the current runtime.

Available benchmark controls include:

- Order count: **500 to 50,000**
- Target resting-book depth
- Limit-order ratio
- Benchmark label and dataset label

Measurements include:

- Orders per second
- Total benchmark duration
- Mean and median order latency
- p95 and p99 latency
- Minimum and maximum latency
- Trades executed
- Memory readings where the runtime exposes them
- Latency histogram
- Throughput curve across workload batches

Benchmarks run in the browser environment and are affected by the user's device, browser, system load and runtime conditions. Treat them as local experimental measurements, not exchange-grade production latency claims. For meaningful comparisons, keep the environment and workload parameters consistent and repeat runs.

---

## 6 · Bring your own data

The Dataset Manager supports importing custom order-flow data from CSV.

### Import workflow

1. Upload or drag and drop a CSV file.
2. Preview the parsed data.
3. Map source columns to the expected order fields.
4. Review validation errors and warnings.
5. Import the validated dataset.
6. Activate it to replay its orders through the matching engine.

Supported order fields:

| Field | Description |
|---|---|
| `orderId` | Unique order identifier |
| `timestamp` | Order event timestamp |
| `orderType` | `LIMIT` or `MARKET` |
| `side` | `BUY` or `SELL` |
| `price` | Limit price; not required for market execution |
| `quantity` | Positive order quantity |
| `participantId` | Participant or desk identifier |
| `status` | Input status field |

You can also:

- Add multiple datasets.
- Rename or delete datasets.
- Combine selected datasets into a timestamp-ordered dataset.
- Download a sample CSV.
- Export a dataset to CSV.
- Restore the built-in sample datasets.
- Activate a dataset for replay and analysis.

The replay endpoint currently caps a single replay at **5,000 rows**. Check the validation feedback in the application before relying on larger uploads.

---

## 7 · Reports and exports

Export experiment outputs for further analysis or documentation.

**CSV exports** are available for dataset records and key analytical outputs, including market-making curves, simulation series and benchmark data.

**PDF reports** are generated for supported research and simulation workflows and can include:

- Report title and dataset context
- Generation timestamp
- Experiment configuration
- Key metrics
- Findings
- Supporting tables

Exported values are taken from the selected dataset or the relevant run's calculated state. CSV and PDF export coverage varies by module.

---

## Architecture & technology

### Frontend

- **React 19** — component-based interface
- **TypeScript** — typed application and domain models
- **Vite** — development and production build tooling
- **Tailwind CSS 4** — styling
- **Three.js** — 3D landing-page visualisation
- **Recharts** — market and research charts
- **Lucide React** — interface iconography

### Engine, analytics & data

- **TypeScript matching engine** — order validation, price-time matching, book state and trade records
- **C++20 reference engine** — standalone implementation of the price-time-priority order-book concept
- **Papa Parse** — CSV parsing
- **jsPDF + jsPDF-AutoTable** — PDF report generation
- **Custom quantitative analytics** — OLS, logistic regression and market microstructure calculations

### Important runtime distinction

The deployed Vercel application is a **browser-local research prototype**. Its application API is handled by the local runtime in `src/localServer.ts`; the TypeScript engine and simulation state run within that visitor's browser session. It does not connect users to a shared exchange server, and state is not a persistent multi-user market.

The C++20 implementation in `cpp/matching_engine.cpp` is a separate reference implementation that can be compiled and run independently. It is **not currently wired into the hosted web application's execution path**.

---

## Run locally

### Requirements

- Node.js **22.x**
- npm
- A modern browser

### Setup

```bash
git clone https://github.com/ns-vr/EXCHANGE-X.git
cd EXCHANGE-X
npm install
npm run dev
```

Open the local URL printed by Vite.

### Available scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Create the production build. |
| `npm run preview` | Preview the production build locally. |
| `npm run lint` | Run the TypeScript compiler checks (`tsc --noEmit`). |

### Compile the standalone C++20 reference engine

From the `cpp` directory:

```bash
g++ -O3 -std=c++20 -Wall -Wextra matching_engine.cpp -o exchangex_engine
./exchangex_engine
```

This builds and runs the standalone reference program; it does not replace the TypeScript engine used by the web application.

---

## Repository map

```text
EXCHANGE-X/
├── cpp/
│   ├── matching_engine.cpp       # Standalone C++20 reference engine
│   └── README.md                 # C++ build and integration notes
├── src/
│   ├── components/
│   │   ├── LandingPage.tsx       # 3D-inspired landing experience
│   │   ├── LoginPage.tsx         # Demo sign-in interface
│   │   └── dashboard/            # Trading, research and data modules
│   ├── engine/
│   │   ├── matchingEngine.ts     # TypeScript limit order book
│   │   ├── benchmarkRunner.ts    # Local workload benchmarks
│   │   ├── quantAnalytics.ts     # Quantitative experiments
│   │   └── sampleDatasets.ts     # Reproducible sample order data
│   ├── utils/
│   │   ├── csvParser.ts          # CSV parsing and validation
│   │   └── exporters.ts          # CSV and PDF exports
│   ├── shared/
│   │   └── types.ts              # Shared domain types
│   └── localServer.ts            # Browser-local application API/runtime
├── package.json
└── README.md
```

---

## Scope, assumptions & limitations

EXCHANGE-X is an educational and research-oriented prototype for experimenting with exchange mechanics and quantitative ideas.

- It does not connect to a real exchange, broker, market-data vendor or payment system.
- Market activity is generated by built-in scenarios or supplied through user-imported CSV data.
- The hosted application runs locally within each browser session; refreshing the page resets in-memory engine state.
- Login is a demo interface, not production authentication or account security.
- The C++ reference engine is standalone and is not integrated with the hosted application's runtime.
- Browser benchmark results are machine- and environment-dependent.
- Statistical model outputs are exploratory and do not establish predictive edge or investment performance.
- No real-money orders are placed and no investment advice is provided.

Do not upload confidential, personally identifiable or otherwise sensitive financial data.

---

## Why this project?

EXCHANGE-X explores the intersection of systems engineering and quantitative finance:

- **Systems:** How should an order book represent price levels, preserve FIFO priority and process cancellations?
- **Market microstructure:** How do spread, depth and order flow describe the state of a market?
- **Trading:** How does a two-sided quoting strategy behave as inventory and market conditions change?
- **Research:** Do simple book and flow signals contain information about subsequent price movement in a given dataset?
- **Performance:** How do workload size and book depth affect measured throughput and latency in a local runtime?

The goal is not to claim a production exchange. It is to make the mechanics observable, the experiments repeatable and the assumptions explicit.

---

## Author

**Nehal Sharma**

Built as an exploration of quantitative finance, market microstructure, matching systems and applied software engineering.

<p align="center">
  <a href="https://exchange-x-jet.vercel.app/">Live application</a>
  &nbsp; · &nbsp;
  <a href="https://github.com/ns-vr/EXCHANGE-X">GitHub repository</a>
</p>
