# Submission text

Copy and adjust to the hackathon's form. Check the word limits on their page.

## Name
ProfixBook AI

## One line
A till where Claude is the shop's finance team, and turns six months of sales into a Financial Passport a lender can trust.

## Short description (about 150 words)
Small shops make money but can't prove it, so they can't get credit. ProfixBook AI is a till and bookkeeping app that matches every sale against the shop's bank statement, so it knows which sales are confirmed. Claude then works as the shop's finance manager. It writes a weekly brief where every claim cites its source. It explains problems the bank check finds, like fake transfer alerts, unbanked cash and a supplier paid twice. It answers "can I afford this loan?" by running forecasts as tools, reads photos of handwritten notebooks, and drafts WhatsApp reminders in English or Pidgin. All of it becomes a Financial Passport: an evidence score and a lender summary, shared as a signed, tamper-evident link. The rule throughout: code computes, Claude explains, so the numbers can't be made up.

## How we used Claude
- An agent (tool-use loop) with 10 finance tools over the shop's own data, with parallel tool calls and a visible trace of what it checked.
- Structured outputs (JSON schema) for the brief, bank review, reminders, lender write-up and photo reading.
- Vision to read handwritten notebook pages and receipts, including Pidgin and shorthand.
- Citations we verify on the server: any fact key that doesn't exist is dropped.
- Claude Opus 5.5 with adaptive thinking and per-task effort, prompt caching, and server-side refusal fallbacks.

## What makes it different
Most AI finance demos let the model do the maths. We don't: a tested engine computes every figure, and Claude explains them. The till is checked against the bank, so the Passport is evidence, not a claim. That is hard to copy without owning the till.

## Challenges
- Getting Claude to explain problems like missing cash without accusing staff. We solved it with explicit labels and guidance on tone.
- Making the app useful even when the assistant is unreachable. Every screen has a labelled fallback built by the engine.

## What's next
Bank statement upload and an open-banking link, a pilot with a microfinance lender to tune the scoring weights, and bringing the AI layer into the live ProfixBook app.

## Links
- Demo: (add deployed URL)
- Code: (add GitHub URL)
- Video: (add link)
