-- Proposed clients, proposals and meetings tabs.
alter table public.records drop constraint if exists records_col_check;
alter table public.records add constraint records_col_check
  check (col in ('clients', 'assignments', 'invoices', 'compliance', 'settings', 'tasks',
                 'prospects', 'proposals', 'meetings'));
