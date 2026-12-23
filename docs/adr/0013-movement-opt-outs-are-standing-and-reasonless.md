# Movement Opt-Outs are standing, reasonless, and applied in Personalisation

Athletes need a way to say "never give me this movement": they dislike it, a
permanent condition rules it out, they lack an odd piece of kit, or they have
never learned it. None of the existing objects fit. An **Impediment** is
temporary by definition (ADR-0007) and is located on Muscles or Joints, so it
removes whole families of movements, not one. A **Load Adjustment** changes load,
never what is performed.

A **Movement Opt-Out** is one row per athlete and Movement in `movement_opt_outs`.
It has no reason, no note and no end date: present means opted out, absent means
opted in. The athlete flips it from the Movements list or a Movement's page.

Where it applies:

- **`checkMovement`** treats an opted-out Movement as not allowed, with the single
  reason "Opted out". Every caller that passes the athlete's opt-outs therefore
  gets the same answer: solo generation's candidate pool, Personalisation's
  substitution search (the chain and the shared-Muscle fallback), and the swap
  pickers on generated and class workouts.
- **Personalisation** substitutes it, exactly as it would for an Impediment. A
  Coach's Programmed Workout is never changed; the athlete's Assigned Workout is.
  Toggling an opt-out reconciles the athlete's upcoming Assigned Workouts, as
  adding or removing an Impediment does.
- **Programming** ignores it. A Gym programmes for a Class, not a person
  (ADR-0006).
- **Overrides** ignore it. Hand-picking a movement is an explicit choice for that
  one workout; the pickers simply don't offer opted-out movements.

## Consequences

The Roster shows "Opted out" and nothing more. Athletes substitute without asking
permission, and the reason is theirs.

Reasons were considered and dropped for now. Every reason would behave the same
way, and a reason that changes nothing is a form field. A "missing equipment"
reason in particular would be better served by editing the athlete's equipment,
which removes every movement that needs the item. If a reason ever needs to
behave differently (say, technique opt-outs that a Coach may still teach in
class), it can be added as a column without changing how existing rows apply.

An athlete who opts out of enough Movements can leave Personalisation with no
safe substitute. That fails closed with `UnableToPersonaliseWorkoutError`, the
same as an over-constrained Impediment.
