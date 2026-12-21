# Percentage loads resolve from One Rep Max during Personalisation

Coaches want to write strength work the way it is normally written: "4×8 @ 75%,
2 RIR". A percentage means nothing without an athlete, so it cannot be turned
into pounds during Programming (ADR-0006). We add a One Rep Max per Athlete per
Movement, and let a Movement Prescription carry a percentage of it alongside a
target RIR. Personalisation resolves the percentage into pounds.

## Decision

- **One Rep Max** comes from either source: a tested single, or an estimate
  (Epley) from any logged set of 10 reps or fewer. Estimates from longer sets
  are too unreliable to load from. The current value is the best recent one, so
  an old max ages out instead of loading an athlete who has detrained.
- **Programming** may write a load as a percentage instead of an Rx Pair. It
  stays athlete-independent: everyone in the Class Session sees "@ 75%".
- **Personalisation** resolves the percentage against the athlete's current One
  Rep Max and rounds it to a loadable increment. With no One Rep Max on record,
  it falls back to the Movement's Rx Pair, so a new athlete is never left
  without a weight.
- **`isolation` Movements never take a percentage.** One rep maxes on curls and
  raises are meaningless and unsafe to test. They are prescribed as a rep range
  plus RIR.
- **Failure is restricted.** A "last set to failure" instruction applies only to
  `isolation` Movements and lifts without the `axial_load` or `high_skill` tags.
  Those lifts stop at technical failure (form breaks), never true failure.

## Considered Options

**Resolve percentages during Programming against a Class average.** Rejected: it
is ADR-0005's problem again, only worse. A class average 1RM fits nobody, and a
percentage is the one load format that can be exact for every athlete.

**Store working weights instead of a One Rep Max.** Rejected: each rep range
would need its own record, and none of them could check that "8 reps @ 60%, 2 RIR"
is self-contradictory (60% allows roughly 20 reps).

## Consequences

ADR-0004 still holds. A Load Adjustment is a ratio of what the Coach programmed,
and a percentage is what the Coach programmed, so the ratio applies to the
resolved weight. A 70% thruster athlete on a "@ 75%" day lifts 70% of their 75%.

`Impediment.maxLoadPercent` is documented as a percentage of 1RM but has been
applied to the programmed load, because no 1RM existed. Once an athlete has a One
Rep Max for the Movement, the cap becomes an absolute ceiling of that percentage
of their One Rep Max. Without one, today's behaviour is kept. Injured Muscles are
also given fewer sets and are left out of Strength Phase work (ADR-0011).

Rx Pairs remain the unit for every load that is not a percentage, and the
fallback for every load that is.
