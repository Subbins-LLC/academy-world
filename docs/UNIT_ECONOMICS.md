# Are we profitable at $20 / ₩25,000 per student per month?

**Yes, comfortably, on these assumptions.** Modelled gross margin per typical student is **72–90% in the US ($20)
and 68–88% in Korea (₩25,000)** across voice prices of $60–220 per million characters. A student who uses the whole
fair-use allowance still leaves **72% (US) / 67% (KR)**. Fixed costs are covered by **3 to 24 paying students**.

**Still unconfirmed** (so these are modelled margins, not measured ones):
- the ElevenLabs plan and per-character rate for `eleven_v4` (the usage meter assumes $80 per million; see "The one
  real risk");
- Korean VAT treatment: if ₩25,000 is quoted including 10% VAT, Korean margins are 67–86%;
- card / payment fees (~3% assumed; no payment provider is live yet);
- the exchange rate (₩1,450 per $ assumed).

Calculated Thu Dec 17, 2026 from usage measured in the app.

## What one student costs us in a month

Measured in today's 26-check sweep (the app's own usage meter, real AI calls): each teacher turn uses about
**1,124 input tokens, 105 output tokens and 121 characters of voice**.

A typical month (the same assumption the pricing page uses): 12 lessons × 7 teacher turns (6 questions + a greeting)
and about 20 daily missions × 5 turns = **184 teacher turns, about 22,000 characters of voice**.

| Cost per student per month | Amount | How |
|---|---|---|
| AI teacher text (Fireworks, hedged with OpenScale) | $0.06 | 184 turns × $0.00031. Hedging means both providers read every prompt; still tiny |
| Lesson notes, weekly reports (EN + KO), front desk | $0.01 | a few hundred tokens each |
| **AI voice (ElevenLabs)** | **$1.33–4.89** | 22,000 characters × $60–220 per million (see below) |
| Firestore, Cloud Functions, hosting (3D models) | ~$0.10 | generous estimate |
| Card / payment fees | ~3% of the price | $0.60 (US) / ₩750 (KR) |

Voice is about 95% of the cost. Everything else is pennies.

## Margin per student

₩25,000 is taken as $17.24 (₩1,450 per $).

| Voice price per 1M characters | AI cost | Total cost | Margin, US $20 | Margin, KR ₩25,000 |
|---|---|---|---|---|
| $60 (a "Flash"-class voice model) | $1.40 | $2.10 | $17.90 (90%) | $15.23 (88%) |
| **$80 (what the usage meter assumes today)** | **$1.84** | **$2.54** | **$17.46 (87%)** | **$14.78 (86%)** |
| $165 (`eleven_v4` on a mid-tier plan) | $3.73 | $4.43 | $15.57 (78%) | $12.89 (75%) |
| $220 (`eleven_v4` on an entry plan) | $4.96 | $5.66 | $14.34 (72%) | $11.67 (68%) |

**Worst case, a very heavy student:** the server stops AI lessons at the fair-use allowance ($5 of AI per student
per month, pooled per academy) until the next month or until the owner raises it. Averaged over the academy, a
student can't cost more than about $5.70: **72% margin (US), 67% (KR)**.

**Pilot ceiling (added Dec 17):** while the pilot is free, no academy can spend more than **$150 of AI a month**,
whatever the owner types or however many students they add (`PILOT_CEILING_USD` in `functions/src/capRule.ts`). The monthly allowance is the smaller of the enrollment-based figure ($5 per student, $25 minimum) and this ceiling.
That's about 70 typical students at $80/M. For a bigger pilot, Subbins sets `limits.maxMonthlyUsd` on the academy
in the Firebase console; the security rules stop owners from changing it. So the most an abusive sign-up can cost is
$150 a month, and sign-ups are limited to 5 per hour per IP address.

If the Korean price is quoted including 10% VAT, net revenue is ₩22,727 ($15.67): margins are still 67–86%.

## Fixed monthly costs and break-even

| Fixed cost | Per month |
|---|---|
| 3 always-warm functions for judging week (switch in `functions/src/warm.ts`, ends Dec 24) | ~$33 |
| Domain, misc. | ~$10 |
| A voice plan's monthly minimum, if the plan has one | $0–330 |
| **Total** | **$43–373** |

At $15.57 contribution per student (the $165 voice case), **break-even is 3–24 paying students**.
The free pilot costs about **$1.94 per student per month** (at $80/M), so a 40-student, one-month pilot costs ~$78.
The shared public demo has a daily AI/voice budget (`DEMO_DAILY_CAP_USD`): $2 a day by default, raised to $6 for the judging window; past it, lessons continue in text with the free device voice. The shared demo is rebuilt fresh every night at 2 a.m. US Pacific time.

## The one real risk: the voice price

The meter assumes **$80 per million characters**, but the teacher speaks with **`eleven_v4`**, ElevenLabs' full
model. On ElevenLabs' standard plans that model may cost more than $80/M, and only its Flash models are clearly
that cheap. I could not confirm our actual plan and rate from here. It matters in two places:

1. **Margin:** still 68–78% at $165–220/M, so this doesn't threaten profitability.
2. **The fair-use allowance and the pricing page's "2.4×" line:** both were set from the $80/M estimate. At
   $165–220/M a typical student uses $3.70–5.00 of AI, close to the $5 allowance, so heavy users would hear the
   browser voice part of the month, and "about 2.4× what a typical student uses" would overstate the headroom.

**What Chris should check:** the ElevenLabs plan and its per-character rate for `eleven_v4`. Then either
- set `PRICE_TTS_PER_M_CHARS` to the real rate (the meter, the owner's cost estimate and the allowance follow), and
  raise `CAP_PER_STUDENT_USD` if needed (margin stays above 70% even at $7), or
- switch production voices to a Flash model, if it sounds good enough. That's a model change, so it's Chris's call.

## Verdict

At $20 / ₩25,000 we keep roughly **$14–18 of every $20** (72–90%) and **₩17,000–₩22,000 of every ₩25,000**
(68–88%) after AI, hosting and card fees, on the assumptions above. There's even room for a volume price for large academies (e.g. $15 above 100 students keeps a 71% gross
margin at voice prices up to $165/M). Profitability doesn't depend on the voice price; the fair-use allowance and one pricing-page sentence do.
