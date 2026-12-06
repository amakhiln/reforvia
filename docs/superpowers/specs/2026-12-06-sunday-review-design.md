# Weekly review at midnight on Sunday

Status: approved by the owner on 2026-12-06, built and merged the same day.

## Why

The owner wants the review waiting when they wake up on Sunday, with the day to plan Monday's workout. At 12 am Sunday
only Monday to Saturday has happened, so reviews cover Sunday to Saturday, which counts every workout exactly once.

## Behaviour

- A review covers the seven days Sunday to Saturday that just finished. `weekly_summaries.week_start` is now that Sunday.
  Earlier reviews keep their Monday dates.
- Written automatically at 12:10 am Sunday India time (Saturday 18:40 UTC), with a retry at 19:00 UTC.
- On any other day the button writes the last finished Sunday-to-Saturday week, as it did for the Monday week.
- The button shows whenever that week has no review, not only when there are none.
- The day strip in a review starts at Sunday for the new reviews.
- Today's dial and week strip stay Monday to Sunday. Nothing in the database changes.

## Limits

- 23 to 28 Nov is not reviewed: the first Sunday-to-Saturday week starts on 29 Nov.
- Each week gets one review; a workout logged after it is written for the week before is not in it.
