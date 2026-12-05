-- A third account type for school managers (Owner and Admin of a school).
-- Its own migration: a new enum value cannot be used in the transaction that adds it.
alter type public.app_role add value if not exists 'school';
