import { DateTime } from 'luxon';

import { Slot } from '../api/models';

/**
 * The slots a staff member can still book into: those whose start is ahead of `now`.
 *
 * The availability answer covers the whole of today from its first slot, so a slot that has
 * already gone is still in it. Offering it does not just waste a tap: picking it fails with
 * "this slot's time has passed" (D-08). The phone-in booking form and the reschedule picker
 * both hide them the same way, and this is the one place that decides it.
 */
export function futureSlots(slots: Slot[], now: DateTime): Slot[] {
  const nowMs = now.toMillis();
  return slots.filter((slot) => Date.parse(slot.startsAt) > nowMs);
}
