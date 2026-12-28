# Segments are logged separately and linked

A session is often more than one piece of work: heavy squats, then an EMOM. The
only support for this was a cardio finisher bolted onto solo Strength workouts,
and a Class Session could hold exactly one workout.

## Decision

- **A Segment is a whole Workout.** It has its own format, movements and score.
  There is no combined format.
- **One result per Segment, tied together.** Class results share their
  `classSessionId`; solo results share a `sessionGroupId`. A result with neither
  is a session of one, so older results need no change.
- **Class Segments are rows, not a list.** `programmed_workouts` and
  `assigned_workouts` each carry a `segment_index`, unique within their Class
  Session or Reservation. An Assigned Workout still has at most one result.
- **Counting is by session, measuring is by result.** Sessions per week,
  workload ratio and high-intensity streaks count a session once, at the RPE of
  its hardest Segment. A Load Adjustment's review counts a session as clean only
  if every Segment using the Movement was. Volume, records and One Rep Max estimates read every
  result.
- **Segments avoid each other when generated.** A generated Segment prefers
  Movements the others don't use, then ones that spare the Muscles their strength
  work mainly loads. Both give way when too few Movements would be left.

## Considered Options

**One combined result per session.** Rejected. Records, benchmark history, Zone 2
minutes and the easy-cardio exemption (ADR-0014) all read one score, one RPE and
one source workout per result, and would each need reworking.

**Separate results with no link.** Rejected. A strength-plus-metcon day would
count as two workouts and set off false training-spike warnings. Grouping by day
instead would merge two sessions done on one day.

## Consequences

Logging a Segment locks only that Segment. The athlete can still scale the
metcon after logging their squats, and a Coach's change to it still reaches them.

Sessions in one gym-day can hold different numbers of Segments, because each is
edited independently (ADR-0008). Programming a position a session doesn't have
yet adds to the end of it, so there are never gaps.

Positions shift when a Segment is removed, so edits, results and removals name
the Programmed or Assigned Workout by id. A page loaded before the removal still
writes to the Segment it was showing. Programming a whole gym-day goes by
position, because it spans sessions.

Removing a Segment is done one Class Session at a time, and is refused once an
athlete has logged it.
