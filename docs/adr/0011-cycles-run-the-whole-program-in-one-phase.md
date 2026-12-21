# Cycles put the whole program in one Phase at a time

Training is organised into Phases, each a run of weeks with one Training Focus
(Strength, Power, Hypertrophy or Endurance), repeating in a Cycle. Heavy loading
cannot be sustained: injury risk climbs at high percentages of One Rep Max. So
Strength Phases are short and are always followed by lighter work.

## Decision

- **One Phase for the whole program.** Every Movement in a week is programmed
  for the same Training Focus.
- **A Class owns its Cycle.** Gym programming follows the Class's Cycle, and
  each attendee's loads come from their own One Rep Max (ADR-0010). An Athlete
  training alone owns their own Cycle. An attendee's personal Cycle never
  changes a Class workout.
- **Strength is capped.** A Strength Phase lasts at most 3 weeks and is never
  directly followed by another Strength Phase.
- **Default Cycle**: 3 weeks Strength, 2 Power, 3 Hypertrophy, 2 Endurance (10
  weeks), then repeat. Power directly after Strength uses the strength just
  built. Coaches and athletes may define their own Cycle within the Strength
  limits.

## Considered Options

**A Cycle per Muscle.** Closest to how strength phases are often described, but
rejected: a back squat's prime movers (quads, glutes) could be in different
Phases on the same day, and every compound lift would need a tie-break rule.

**A Cycle per lift.** Rejected for now. It allows staggered Strength Phases
across lifts, but every lift needs its own calendar. Revisit if coaches ask for
it.

**Athlete-owned Cycles inside a Class.** Rejected: one Programmed Workout would
fan out into different Training Focuses per attendee, which breaks the shared
Class Session (ADR-0006, ADR-0008).

## Consequences

Injured Muscles are handled by Impediments, not by a separate Cycle: they skip
Strength Phase work, are capped at a percentage of their One Rep Max, and get
fewer sets.

The Recovery Window (ADR-0003) is unaffected. It still governs when a Muscle may
be loaded again; the Phase only decides how it is loaded.
