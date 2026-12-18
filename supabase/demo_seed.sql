-- Optional TaskFlow demo. Run manually in the Supabase SQL Editor after schema.sql.
-- Paste your own existing Authentication > Users UID between the empty quotes below.
-- Dates use Jakarta local days. Change the time zone here if your demo device differs.
-- A [Demo N] title prefix reserves slot N within its category. Keep it for safe reruns.
begin;
set local time zone 'Asia/Jakarta';

do $seed$
declare
  target_uuid text := '';
  owner_id uuid;
  started timestamptz := now();
  category record;
  topic text;
  slot_offset integer := 0;
  added integer := 0;
  inserted integer;
begin
  target_uuid := btrim(target_uuid);
  if coalesce(target_uuid, '') = '' then
    raise exception 'Set target_uuid to your existing Authentication user UID before running this demo.';
  end if;
  if target_uuid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Invalid target_uuid. Paste the full UUID from Authentication > Users.';
  end if;
  owner_id := target_uuid::uuid;
  if auth.uid() is not null and auth.uid() <> owner_id then
    raise exception 'The target does not match the signed-in user.';
  end if;
  -- Serialize simultaneous runs for this account, including default category creation.
  perform pg_advisory_xact_lock(hashtextextended('taskflow-demo/' || owner_id::text, 0));
  perform 1 from auth.users where id = owner_id for key share;
  if not found then
    raise exception 'No existing Auth user has that UUID. Check the project and UID.';
  end if;

  if not exists (select 1 from public.categories where user_id = owner_id) then
    insert into public.categories (user_id, name, icon, color) values
      (owner_id, 'Work', 'briefcase', '#FFC20E'),
      (owner_id, 'Personal', 'heart', '#FF9F43'),
      (owner_id, 'Study', 'book', '#54A0FF'),
      (owner_id, 'Shopping', 'bag', '#2FA36B');
  end if;

  for category in
    select id, name from public.categories where user_id = owner_id order by created_at, id
  loop
    topic := case
      when lower(btrim(category.name)) in ('work', 'kerja', 'pekerjaan') then 'work'
      when lower(btrim(category.name)) in ('personal', 'pribadi') then 'personal'
      when lower(btrim(category.name)) in ('study', 'belajar', 'kuliah', 'school') then 'study'
      when lower(btrim(category.name)) in ('shopping', 'belanja') then 'shopping'
      else 'custom'
    end;

    -- Two tasks per priority and status. Rotate priorities across categories.
    with templates(kind, slot, headline, notes) as (values
      ('work', 1, 'File the client meeting notes', 'Save the agreed scope and the list of open questions in the shared folder.'),
      ('work', 2, 'Send the revised cost estimate', 'Check the supplier quote and send the revised total to the project lead.'),
      ('work', 3, 'Review the onboarding checklist', 'Walk through the new starter guide and flag any missing access steps.'),
      ('work', 4, 'Prepare the sprint review', 'Add screenshots of the latest changes and list the two decisions needed today.'),
      ('work', 5, 'Schedule a design handoff', 'Find a time that works for design and engineering and attach the latest wireframes.'),
      ('work', 6, 'Draft the monthly progress report', 'Summarize completed milestones, remaining risks and next month’s budget.'),

      ('personal', 1, 'Back up family photos', 'Copy the weekend photos to the shared album and check that the originals open.'),
      ('personal', 2, 'Return the library books', 'Check the renewal dates and take the borrowed novels to the returns desk.'),
      ('personal', 3, 'Organize the desk drawer', 'Sort charging cables and put the spare adapters in a labeled box.'),
      ('personal', 4, 'Confirm dinner plans', 'Check the family chat for dietary requests and confirm the table size.'),
      ('personal', 5, 'Plan meals for the week', 'Choose three dinners that use the vegetables already in the fridge.'),
      ('personal', 6, 'Finish the travel photo album', 'Choose the best photos from each day and write short captions.'),

      ('study', 1, 'Submit the database lab report', 'Attach the query results and verify the submission receipt in the course portal.'),
      ('study', 2, 'Finish the mobile programming worksheet', 'Complete the navigation exercise and explain how the app restores a session.'),
      ('study', 3, 'Summarize the networking lecture', 'Turn the lecture notes into five revision questions for the study group.'),
      ('study', 4, 'Rehearse the final project demo', 'Time the walkthrough of login, task creation and the calendar on a phone.'),
      ('study', 5, 'Meet the project supervisor', 'Bring the latest test results and ask for feedback on the presentation.'),
      ('study', 6, 'Prepare for the algorithms exam', 'Solve two graph traversal problems and compare their time complexity.'),

      ('shopping', 1, 'Collect the stationery order', 'Check the notebooks and pens against the receipt before leaving the store.'),
      ('shopping', 2, 'Restock pantry essentials', 'Check how much rice and cooking oil is left and buy the missing items.'),
      ('shopping', 3, 'Compare laptop sleeve prices', 'Check the internal dimensions and compare prices including shipping.'),
      ('shopping', 4, 'Confirm the grocery delivery', 'Review substitutions and select a delivery window before checkout closes.'),
      ('shopping', 5, 'Pick up fresh produce', 'Buy fruit and vegetables at the morning market for the weekly meal plan.'),
      ('shopping', 6, 'Choose a birthday gift', 'Compare the shortlisted gifts and check delivery dates before ordering.'),

      ('custom', 1, 'Organize %s notes', 'Collect the latest %s notes in one folder and archive duplicate copies.'),
      ('custom', 2, 'Follow up on %s plans', 'Review the last %s discussion and send a reminder about the outstanding decision.'),
      ('custom', 3, 'Set a weekly %s goal', 'Write down one measurable %s goal and decide how to track it.'),
      ('custom', 4, 'Prepare for the %s session', 'Gather the materials for %s and confirm the start time with everyone involved.'),
      ('custom', 5, 'Set aside time for %s', 'Check tomorrow’s calendar and reserve an uninterrupted hour for %s.'),
      ('custom', 6, 'Review %s progress', 'Compare this month’s %s results with the original plan and choose the next milestone.')
    )
    insert into public.tasks (user_id, category_id, title, description, priority, status, due_date)
    select owner_id, category.id, format('[Demo %s] ', slot) || format(headline, category.name),
      format(notes, category.name),
      (array['low','high','medium','high','low','medium'])[(slot - 1 + slot_offset) % 6 + 1],
      (array['done','todo','done','in_progress','todo','in_progress'])[slot],
      case slot
        when 1 then started - interval '3 days'
        when 2 then started - interval '1 day'
        when 3 then date_trunc('day', started) + make_interval(hours => 9 + slot_offset)
        when 4 then started + make_interval(mins => 45 + slot_offset * 25)
        when 5 then date_trunc('day', started) + interval '1 day' + make_interval(hours => 10 + slot_offset)
        when 6 then date_trunc('day', started) + make_interval(days => 2 + floor(random() * 12)::int,
                                                            hours => 13 + slot_offset)
      end
    from templates
    where kind = topic and not exists (
      select 1 from public.tasks t
      where t.user_id = owner_id and t.category_id = category.id
        and starts_with(t.title, format('[Demo %s] ', slot))
    );
    get diagnostics inserted = row_count;
    added := added + inserted;
    slot_offset := (slot_offset + 1) % 6;
  end loop;
  raise notice 'TaskFlow demo added % task(s). Existing rows were left unchanged.', added;
end;
$seed$;
commit;
