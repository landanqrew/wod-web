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
- **Records are append-only and the latest one wins.** A record is `reported`
  (typed in as weight × reps, converted with Epley), `logged` (Epley from a set
  of 10 reps or fewer), or `feedback`. Records older than a year are ignored.
  "Latest wins" rather than ADR-0010's "best recent" so that feedback can lower
  an estimate.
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

**Let lower logged sets lower the estimate.** Rejected for the prefill reason
above. "Too heavy" is the deliberate way down.

## Consequences

ADR-0007 rejected loads that rise on their own. Estimates here do rise, but only
from what the athlete did or said: a set they logged heavier than prescribed, or
a "too light" tap. Nothing increases on a timer, and nothing increases without a
result behind it.

Ratios and standards are rough population averages. They only have to beat a
single Rx weight for everyone, and the first logged session or feedback tap
replaces them for that Movement.
