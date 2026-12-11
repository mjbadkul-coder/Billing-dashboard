-- Add a partner to the Billing Book team (full access, same as the first admin).
insert into public.team_members (email, role)
values ('itsuncut0@gmail.com', 'admin')
on conflict (email) do update set role = excluded.role;
