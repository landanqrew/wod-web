# One Rep Max estimates come from the athlete, and only the athlete moves them

ADR-0010 resolves Strength percentages against a One Rep Max. Most athletes have
never tested one, so a One Rep Max that only exists after a tested single would
leave nearly everyone on the Rx fallback, which is one weight for everybody and
far too light for heavy sets. We estimate it instead, and decide here how an
estimate is made and how it changes.

## Decision

- **Three sources, best first.** The athlete's own record for the exact
  Movement; else one of four key lifts (back squat, deadlift, bench press,
  strict press) times a per-Movement ratio; else strength standards from
  self-reported experience and bodyweight. With none of these, the Rx Pair
  stays the fallback (ADR-0010).
- **The latest record wins, and only results rewrite records.** A record is `reported`
  (typed in as weight × reps, converted with Epley), `logged` (Epley from a set
  of 10 reps or fewer), or `feedback`. Records older than a year are ignored.
  "Latest wins" rather than ADR-0010's "best recent" so that feedback can lower
  an estimate.
- **Records from a result follow that result.** `logged` and `feedback` records
  carry the result they came from and are dated when it was performed. Logging,
  editing or deleting a result replays the affected Movements in date order, so a
  better lift logged late counts and a corrected typo leaves nothing behind.
  `reported` records are never rewritten.
- **Logged sets only raise an estimate.** A logged set rarely is a max effort,
  and the log form prefills the prescribed load, so an untouched 75% set would
  otherwise ratchet loads down session after session.
- **Feedback moves it.** "Too light" adds 5% and "too heavy" takes off 8%,
  recorded against the exact Movement so it takes precedence from then on.
  Down moves are bigger than up moves on purpose.
- **Questions are optional.** Onboarding and the Adjustments page ask for
  experience, bodyweight and any key lifts as weight × reps; every field can be
  skipped.

## Considered Options

**Ask every athlete for a full set of maxes.** Rejected: most don't know them,
and a long form at sign-up loses people. Four optional lifts plus two taps
covers the library through ratios.

**Keep every record forever.** This was the original decision (records were
append-only). Dropped once results became editable: a mistyped 1,350 lb squat kept
setting loads after the result was fixed or deleted, and hid every real estimate
after it.

**Let lower logged sets lower the estimate.** Rejected for the prefill reason
above. "Too heavy" is the deliberate way down.

## Consequences

ADR-0007 rejected loads that rise on their own. Estimates here do rise, but only
from what the athlete did or said: a set they logged heavier than prescribed, or
a "too light" tap. Nothing increases on a timer, and nothing increases without a
result behind it.

`feedback` records from before results kept their feedback have no result to
follow, so they stay as they are. Replaying an older result uses today's bodyweight
and experience; an estimate that already beat the athlete's standards is not judged
against them again, and feedback given on top of them keeps its value.

Date order cuts both ways. Backfilling a light old set of a lift with no record of
its own can lower its loads: at that date nothing beat it, and a lift's own record
outranks a later key lift's ratio. Logging the two in order gives the same answer.

Ratios and standards are rough population averages. They only have to beat a
single Rx weight for everyone, and the first logged session or feedback tap
replaces them for that Movement.
