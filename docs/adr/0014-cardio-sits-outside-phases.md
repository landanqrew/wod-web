# Cardio sits outside Phases

Athletes want steady cardio, Zone 2 in particular, alongside their lifting. A
Cycle puts the whole program in one Phase with one Training Focus (ADR-0011),
and one of those focuses is called Endurance, so it is tempting to file cardio
there.

## Decision

- **Cardio is its own Workout format, not a Training Focus.** Endurance as a
  Training Focus means lifting for 15 or more reps. A Zone 2 run is written the
  same way in every Phase.
- **Effort is a Heart Rate Zone on the Movement Prescription.** Like a
  percentage load (ADR-0010), a zone is athlete-independent, so Programming can
  write it and Personalisation can later resolve it to beats per minute.
- **One Movement, prescribed by time.** A Substitution inside Cardio only ever
  picks another cardio Movement and keeps the time and zone.
- **Cardio sets no records.** Zone 2 is meant to be easy; rewarding a faster or
  longer one works against it.
- **Pace is derived, never stored.** Time and distance are the facts; storing
  pace as well would let the three disagree.

## Consequences

The Recovery Window ignores Cardio, since it counts strength work only
(ADR-0003). Fatigue ignores easy Cardio: Zone 1 or 2 unless it was rated RPE 7
or higher, or RPE 4 and under when no zone was set. Counting it would raise
workload warnings over easy days and dilute the RPE of hard ones. Harder Cardio
counts like any other workout.

Weekly Zone 2 minutes are a rolling 7 days against a target the athlete sets
(150 by default). The zone is the one aimed for, copied onto the result, since
average heart rate can't be placed in a zone without the athlete's max.

Cardio is offered to athletes training alone. The class editor leaves it out for
now, though nothing in the model prevents it.
