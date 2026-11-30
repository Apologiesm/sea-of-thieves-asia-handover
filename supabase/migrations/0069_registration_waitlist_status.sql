-- Waitlist is a registration state, not a separate queue table. Keeping it on
-- the existing rows preserves the capacity, audit, and deadline guards.
--
-- This migration is intentionally isolated: PostgreSQL cannot safely use a new
-- enum value in the same transaction that adds it. The feature migration runs
-- after this one.
alter type public.registration_status add value if not exists 'waitlisted' after 'registered';
