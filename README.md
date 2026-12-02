# ProfixBook AI

**A till and bookkeeping app where Claude works as the shop's finance team, and turns six months of sales into a Financial Passport a lender can trust.**

Small shops across Nigeria run on a till, a notebook, a bank app and WhatsApp. They make money, but they can't prove it. A loan officer sees a stack of self-reported numbers and says no. So the shop can't stock up for Christmas, can't buy the freezer, can't grow.

ProfixBook AI fixes the proof problem. Every sale goes through the till. The app matches the till against the bank statement, so it knows which sales are *confirmed*. Claude then does the work a finance manager would do: it explains what the numbers mean, finds the money that went missing, chases debtors, tests decisions, and writes a lender-ready summary. Every figure comes from code; Claude never does the arithmetic.

---

## What it does

**For one shop or a chain.** Several businesses on one device, each with its own branches, team and records. Each person signs in with a 4-digit PIN and sees only what their role allows:

| Role | Can do |
|---|---|
| Owner | Everything, including team and settings |
| Manager | Runs the shop day to day: till, stock, expenses, bank, reports. Cannot change the team or settings |
| Accountant | Books, bank check, reports, invoices, Passport. Cannot sell |
| Cashier | Till and customers at their own branch. Cannot see profit |

Every action is written to an activity log.

| Area | What happens | Where Claude comes in |
|---|---|---|
| **Set-up** | A three-step wizard: business details, opening cash and branches, owner PIN. Then straight to adding products | |
| **Dashboard** | Sales today and this month, profit, cash, a 30-day chart, best sellers, branch comparison, latest sales, alerts | Weekly brief with three actions, each point **citing the fact it relies on** |
| **Till** | Categories, search by name or code, discounts (cashiers capped at 5%), cash change, credit limits, quick-add customer, receipt to print or send on WhatsApp. Transfer sales ask the cashier to confirm the money is in the bank app (fake alerts are common) | |
| **Sales** | Every sale, filterable by date, payment method and receipt number, with receipts and CSV export | |
| **Invoices** | Line items from stock or free text, VAT, due dates, print or save as PDF, send on WhatsApp, part payments, overdue tracking. Issuing an invoice records the debt automatically | |
| **Products and stock** | Stock value at cost and at price, days of stock left, reorder suggestions, restock (records the purchase), a reorder list to copy for a supplier, archive | |
| **Customers** | Who owes what and how old the debt is, credit limits, purchase history, payments | Drafts a WhatsApp reminder in English or Pidgin, gentle, firm or final. The owner sends it |
| **Expenses** | By type, till or bank, supplier, CSV export | **Reads a photo** of a notebook page or receipt into rows the owner ticks before saving |
| **Bank check** | Upload a CSV statement from any bank or mobile-money app (column names and date formats are detected). Matches transfers same day, POS next day less fees, cash deposits against takings, bank debits against expenses | Labels each problem (fake alert, cash not banked, paid twice, personal spending, bank fee) and says what to do, without accusing anyone |
| **Reports** | Profit and loss, sales by product and day, branches, staff, VAT, cash flow. Any date range, CSV export, print | |
| **Plan ahead** | 13-week cash forecast and what-ifs: a loan, a hire, a freezer, a price rise | Answers "can I afford this?" by running the forecast as a tool |
| **Financial Passport** | Evidence score (0-100, band A-E), what drives it, comfortable repayment and the loan it supports. Unlocks after three months of sales and a bank statement | Writes the lender summary: strengths, watch points, questions to ask, how to improve |
| **Lender view** | A shareable link, signed on the server. Any edit shows as "Changed after it was issued" | |
| **Ask Claude** | Chat in English or Pidgin, also from the search bar (Ctrl K) | An **agent with 12 finance tools** over the business's own data. Shows every tool it used |
| **Team, Activity, Settings** | Add staff with roles and branches, pause or remove access, activity log, business details, branches, bank details for invoices, VAT, backup download, delete business | |

Also: a command palette (Ctrl K) for pages, actions, products and customers; alerts for low stock, bank problems, overdue invoices and late payers; and a branch switcher for owners and managers.

## Why it's built this way: the trust layer

Finance is the place where an AI that makes up a number does real damage. So:

1. **Code computes, Claude explains.** Profit, forecasts, matching, the score and loan capacity are all deterministic TypeScript in `src/engine/`, covered by tests. Claude reads results; it never sums anything.
2. **Every claim is cited.** Write-ups cite fact keys (`[verified]`, `[top_debtor]`). The server drops any citation that doesn't exist before the response leaves.
3. **The till is checked against the bank.** "98.7% of sales confirmed by bank" is evidence, not a claim. This is what makes the Passport worth something to a lender, and it's hard to copy without owning the till.
4. **Tamper-evident sharing.** The Passport is canonical JSON, fingerprinted with SHA-256 and signed with HMAC-SHA256 on the server. Change one figure and the lender view says so.
5. **Humans send things.** Claude drafts reminders; the owner presses send. Nothing leaves without them.
6. **It never claims to approve credit.** The Passport describes evidence. The lender decides.

## How Claude is used

- **Model:** `claude-opus-5-5` for every route, with adaptive thinking and per-route effort (`low` for reminders, `medium` for the agent and the brief, `high` for the lender write-up and photo reading).
- **Agent (`api/ask.ts`):** a tool-use loop over 12 tools defined in `src/engine/tools.ts` (`get_overview`, `get_profit_and_loss`, `get_monthly_summary`, `get_top_products`, `get_expenses`, `get_sales`, `get_debtors`, `get_bank_check`, `run_forecast`, `get_passport`). Parallel tool calls are run together and returned in one message. Inputs are validated with Zod; bad input goes back as an error result, not a crash. Capped at 8 steps.
- **Structured outputs** (`output_config.format` with JSON schema) for the brief, bank review, reminders, Passport write-up and photo reading, so the UI never parses free text.
- **Vision** for notebook pages and receipts.
- **Prompt caching** on every system prompt.
- **Server-side refusal fallbacks** (`fallbacks: "default"`) so a declined request is retried on a fallback model inside the same call.
- **Safe failure:** if the assistant can't be reached, each screen falls back to a basic summary built by the engine and labels it "Basic summary. The assistant is offline". The app is fully usable without Claude; Claude makes it smart.

## The sample business

`src/engine/seed.ts` builds six months (3 Jun to 30 Nov 2026) of a fictional provisions store, Adaeze Provisions in Ogba, Ikeja: about 4,850 sales across 14 products and two branches, a team of five, expenses, six credit customers and a bank statement. It is deterministic, so the browser and the server rebuild the same data and only the owner's own changes travel over the network.

Real-world problems are planted so the demo has something to find:

- two transfer sales that never reached the bank (fake alerts, 7 and 19 Nov)
- a fortnight in October where cash takings weren't fully banked
- a supplier paid twice on 18 Sep
- personal transfers and a DSTV payment from the business account
- unrecorded bank charges
- one customer who stopped paying in September, one who pays slowly

The tests check that the engine finds every one of them.

## Run it

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY and a long random PASSPORT_SECRET
npm run dev                  # app and API routes together on one port
npm test                     # 66 tests: engine + every Claude route with a fake client
npm run build
```

Without an API key the whole app still works, with basic summaries in place of Claude's write-ups.

**Deploy:** push to GitHub and import into Vercel. Set `ANTHROPIC_API_KEY` and `PASSPORT_SECRET` in the project's environment variables. `api/*.ts` become serverless functions; `vercel.json` handles routing.

## Project layout

```
src/engine/      finance engine: books, bank matching, CSV statements, stock, invoices, reports, debtors, forecast, passport, agent tools, sample data
api/             Claude routes: ask (agent), brief, review, collect, passport, read (vision), sign
src/lib/         store (businesses, roles, activity), router
src/components/  modal, drawer, confirm, menus, command palette, charts, receipt
src/pages/       Welcome, Sign in, Dashboard, Till, Sales, Invoices, Products, Customers, Expenses, Bank check, Reports, Plan, Passport, Ask, Team, Activity, Settings, Lender
src/ai/          client, offline fallbacks, response types
tests/           engine.test.ts, api.test.ts
docs/            demo script and submission text
```

## Honest limits

- **Records live on the device.** Businesses, teams and PINs are kept in the browser. For real multi-device use the same store moves behind a server with proper sign-in (Supabase, as in ProfixBook). PINs here are for convenience, not security.
- **No live bank link yet.** CSV statement upload works for any bank; an open-banking connection is next.
- **Lender is simulated.** The lender view is real, but no lender has reviewed the scoring weights. They are a starting point to tune with a microfinance partner.
- **Fingerprint without a secret.** When `PASSPORT_SECRET` isn't set, the link carries only a fingerprint. That catches accidental edits, not a determined forger, and the lender view says "Fingerprint matches" rather than "Signed".
- **Not tested against the live API in this build.** The routes are tested with a fake Claude client (request shape, tool loop, citations, errors). Run the suggested questions with a real key before recording the demo.
- **Pidgin.** Reminder wording should be checked by a native speaker.
- **Not regulated advice.** The assistant gives bookkeeping and cash-planning help. It declines investment questions.

Built on the ideas behind [ProfixBook](https://profixbook.com), a live till and bookkeeping app for Nigerian shops. This is a separate project, written for the hackathon.
