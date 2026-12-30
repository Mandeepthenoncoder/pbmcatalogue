-- Pearl catalogue.
-- Three levels: a design (what it looks like) has types (pearl, colour, shape,
-- size: each with its own QR code), and stock arrives as entries inside vendor bags.
create extension if not exists "vector" with schema extensions cascade;
create schema private;

-- ---------- people ----------
create table public.staff (
  user_id    text primary key references auth."user"(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 80),
  login      text not null unique,
  role       text not null check (role in ('cataloger', 'approver', 'admin')),
  language   text not null default 'en' check (language in ('en', 'hi', 'te')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Role of the signed-in user, or null for anyone who is not active staff.
create function private.my_role() returns text
  language sql stable security definer set search_path = ''
  as $$ select role from public.staff where user_id = (select auth.uid()) and active $$;

create function private.need(variadic roles text[]) returns void
  language plpgsql stable security definer set search_path = ''
  as $$ begin
    if coalesce(private.my_role() = any (roles), false) is not true then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end $$;

grant usage on schema private to authenticated;
grant execute on function private.my_role() to authenticated;

alter table public.staff enable row level security;
create policy staff_read on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.my_role()) is not null);
grant select on public.staff to authenticated;

create function public.set_my_language(p_language text) returns void
  language sql security definer set search_path = ''
  as $$ update public.staff set language = p_language where user_id = (select auth.uid()) $$;
grant execute on function public.set_my_language(text) to authenticated;

-- ---------- lists the admin owns ----------
create table public.vendors (
  id         bigint generated always as identity primary key,
  code       text not null check (code ~ '^[A-Z0-9]{1,6}$'),
  name       text not null check (length(trim(name)) between 1 and 120),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (code)
);

create table public.options (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('piece', 'shelf', 'colour', 'shape', 'pearl')),
  label_en    text not null check (length(trim(label_en)) between 1 and 60),
  label_hi    text,
  label_te    text,
  icon        text,                       -- piece, shelf: picture shown to the cataloger
  hex         text check (hex ~ '^#[0-9a-fA-F]{6}$'),   -- colour
  prefix      text check (prefix ~ '^[A-Z]{1,3}$'),     -- shelf: first letters of the QR code
  next_number int not null default 1,     -- shelf: number the next new design gets
  sort        int not null default 100,
  active      boolean not null default true,
  unique (kind, label_en),
  unique (prefix),
  check ((kind = 'shelf') = (prefix is not null)),
  check ((kind = 'colour') = (hex is not null))
);

alter table public.vendors enable row level security;
alter table public.options enable row level security;
create policy vendors_read  on public.vendors for select to authenticated using ((select private.my_role()) is not null);
create policy vendors_add   on public.vendors for insert to authenticated with check ((select private.my_role()) is not null);
create policy vendors_edit  on public.vendors for update to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');
create policy options_read  on public.options for select to authenticated using ((select private.my_role()) is not null);
create policy options_add   on public.options for insert to authenticated with check ((select private.my_role()) = 'admin');
create policy options_edit  on public.options for update to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');
grant select, insert, update on public.vendors to authenticated;
grant select on public.options to authenticated;
grant insert (kind, label_en, label_hi, label_te, icon, hex, prefix, sort) on public.options to authenticated;
grant update (label_en, label_hi, label_te, icon, hex, sort, active) on public.options to authenticated;

-- ---------- photos ----------
create table public.photos (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null default auth.uid(),
  model      text not null,               -- which method made the fingerprint
  embedding  vector not null,
  created_at timestamptz not null default now()
);
alter table public.photos enable row level security;
create policy photos_read on public.photos for select to authenticated using ((select private.my_role()) is not null);
create policy photos_add  on public.photos for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.my_role()) is not null);
grant select, insert on public.photos to authenticated;

-- ---------- level 1: designs, level 2: types ----------
create table public.designs (
  id          bigint generated always as identity primary key,
  shelf_id    bigint not null references public.options (id),
  number      int not null,
  piece_id    bigint not null references public.options (id),
  next_letter int not null default 1,
  created_at  timestamptz not null default now(),
  unique (shelf_id, number)
);

create table public.types (
  id         bigint generated always as identity primary key,
  design_id  bigint not null references public.designs (id),
  code       text not null unique,        -- what the QR holds
  water      text not null check (water in ('fresh', 'salt')),
  pearl_id   bigint references public.options (id),
  colour_id  bigint not null references public.options (id),
  shape_id   bigint not null references public.options (id),
  size_mm    numeric(4, 1) not null check (size_mm > 0 and size_mm < 100),
  price      numeric(12, 2) check (price >= 0),
  live       boolean not null default false,
  created_at timestamptz not null default now(),
  constraint types_same unique nulls not distinct (design_id, water, pearl_id, colour_id, shape_id, size_mm)
);

-- Tags already stuck on pieces keep working after a piece is joined or renamed.
create table public.old_codes (
  code    text primary key,
  type_id bigint not null references public.types (id) on delete cascade
);
create index old_codes_type_idx on public.old_codes (type_id);

-- ---------- level 3: bags and entries ----------
create table public.bags (
  id         bigint generated always as identity primary key,
  vendor_id  bigint not null references public.vendors (id),
  water      text not null check (water in ('fresh', 'salt')),
  opened_by  text not null default auth.uid() references auth."user"(id),
  opened_at  timestamptz not null default now(),
  closed_at  timestamptz
);

create table public.entries (
  id          bigint generated always as identity primary key,
  client_ref  uuid not null unique,       -- a retried tap never adds twice
  bag_id      bigint not null references public.bags (id),
  type_id     bigint references public.types (id),
  photo_id    uuid not null references public.photos (id),
  qty         int not null check (qty between 1 and 10000),
  kind        text not null check (kind in ('same', 'new_type', 'new_design')),
  status      text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected')),
  created_by  text not null references auth."user"(id),
  created_at  timestamptz not null default now(),
  reviewed_by text references auth."user"(id),
  reviewed_at timestamptz
);
create index entries_type_idx on public.entries (type_id);
create index entries_photo_idx on public.entries (photo_id);
create index entries_waiting_idx on public.entries (created_at) where status = 'waiting';
create index entries_by_idx on public.entries (created_by, created_at);

-- Every change of stock is a row: approved entries in, sales out, corrections either way.
create table public.stock_moves (
  id         bigint generated always as identity primary key,
  type_id    bigint not null references public.types (id),
  qty        int not null check (qty <> 0),
  reason     text not null check (reason in ('entry', 'sale', 'return', 'correction')),
  entry_id   bigint unique references public.entries (id),
  bill_no    text,
  note       text,
  made_by    text,
  created_at timestamptz not null default now()
);
create index stock_moves_type_idx on public.stock_moves (type_id);

create table public.billing_keys (
  id           bigint generated always as identity primary key,
  name         text not null,
  key_hash     text not null unique,
  hint         text not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

do $$ declare t text; begin
  foreach t in array array['designs', 'types', 'old_codes', 'bags', 'entries', 'stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.my_role()) is not null)', t || '_read', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy bags_add on public.bags for insert to authenticated
  with check (opened_by = (select auth.uid()) and (select private.my_role()) is not null);
create policy bags_close on public.bags for update to authenticated
  using (opened_by = (select auth.uid())) with check (opened_by = (select auth.uid()) and (select private.my_role()) is not null);
grant insert (vendor_id, water), update (closed_at) on public.bags to authenticated;

alter table public.billing_keys enable row level security;
create policy billing_keys_read on public.billing_keys for select to authenticated using ((select private.my_role()) = 'admin');
grant select (id, name, hint, created_at, last_used_at, revoked_at) on public.billing_keys to authenticated;

-- ---------- one readable row per type ----------
create view public.catalogue with (security_invoker = true) as
select t.id, t.code, t.design_id, d.shelf_id, d.number, d.piece_id,
       s.label_en || ' ' || d.number as name,
       t.water, t.pearl_id, t.colour_id, t.shape_id, t.size_mm, t.price, t.live, t.created_at,
       coalesce((select sum(m.qty) from public.stock_moves m where m.type_id = t.id), 0)::int as stock,
       (select e.photo_id from public.entries e
         where e.type_id = t.id and e.status <> 'rejected' order by e.created_at limit 1) as photo_id,
       (select coalesce(array_agg(distinct v.code), '{}') from public.entries e
         join public.bags b on b.id = e.bag_id join public.vendors v on v.id = b.vendor_id
         where e.type_id = t.id and e.status = 'approved') as vendors
from public.types t
join public.designs d on d.id = t.design_id
join public.options s on s.id = d.shelf_id;
grant select on public.catalogue to authenticated;

-- ---------- helpers ----------
create function private.letters(n int) returns text language plpgsql immutable set search_path = '' as $$
declare r text := ''; begin
  while n > 0 loop r := chr(65 + (n - 1) % 26) || r; n := (n - 1) / 26; end loop;
  return r;
end $$;

create function private.new_design(p_shelf bigint, p_piece bigint) returns bigint
  language plpgsql security definer set search_path = '' as $$
declare n int; r bigint; begin
  update public.options set next_number = next_number + 1
    where id = p_shelf and kind = 'shelf' returning next_number - 1 into n;
  if n is null or not exists (select 1 from public.options where id = p_piece and kind = 'piece') then
    raise exception 'BAD_CHOICE' using errcode = 'P0001';
  end if;
  insert into public.designs (shelf_id, number, piece_id) values (p_shelf, n, p_piece) returning id into r;
  return r;
end $$;

create function private.next_code(p_design bigint) returns text
  language plpgsql security definer set search_path = '' as $$
declare l int; r text; begin
  update public.designs set next_letter = next_letter + 1 where id = p_design returning next_letter - 1 into l;
  select s.prefix || d.number || '-' || private.letters(l) into r
    from public.designs d join public.options s on s.id = d.shelf_id where d.id = p_design;
  return r;
end $$;

-- The type with exactly these facts under a design, made if it does not exist yet.
create function private.find_or_add_type(p_design bigint, p_water text, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric)
  returns table (type_id bigint, is_new boolean)
  language plpgsql security definer set search_path = '' as $$
declare r bigint; begin
  if not exists (select 1 from public.options where id = p_colour and kind = 'colour')
     or not exists (select 1 from public.options where id = p_shape and kind = 'shape')
     or (p_pearl is not null and not exists (select 1 from public.options where id = p_pearl and kind = 'pearl')) then
    raise exception 'BAD_CHOICE' using errcode = 'P0001';
  end if;
  perform 1 from public.designs where id = p_design for update;
  if not found then raise exception 'BAD_CHOICE' using errcode = 'P0001'; end if;
  select t.id into r from public.types t
    where t.design_id = p_design and t.water = p_water and t.pearl_id is not distinct from p_pearl
      and t.colour_id = p_colour and t.shape_id = p_shape and t.size_mm = p_size;
  if r is not null then return query select r, false; return; end if;
  insert into public.types (design_id, code, water, pearl_id, colour_id, shape_id, size_mm)
    values (p_design, private.next_code(p_design), p_water, p_pearl, p_colour, p_shape, p_size) returning id into r;
  return query select r, true;
end $$;

-- After an entry left a type: drop the type and design if nothing uses them any more.
create function private.tidy(p_type bigint, p_into bigint) returns void
  language plpgsql security definer set search_path = '' as $$
declare d bigint; c text; begin
  if p_type is null or p_type = p_into then return; end if;
  if exists (select 1 from public.entries where type_id = p_type and status <> 'rejected')
     or exists (select 1 from public.stock_moves where type_id = p_type) then return; end if;
  update public.entries set type_id = null where type_id = p_type;
  if p_into is not null then update public.old_codes set type_id = p_into where type_id = p_type; end if;
  delete from public.types where id = p_type returning design_id, code into d, c;
  if p_into is not null then insert into public.old_codes (code, type_id) values (c, p_into); end if;
  if not exists (select 1 from public.types where design_id = d) then delete from public.designs where id = d; end if;
end $$;

-- ---------- what the cataloger does ----------
create function public.add_piece(
  p_ref uuid, p_bag bigint, p_photo uuid, p_qty int,
  p_type bigint default null, p_design bigint default null,
  p_shelf bigint default null, p_piece bigint default null, p_pearl bigint default null,
  p_colour bigint default null, p_shape bigint default null, p_size numeric default null
) returns table (entry_id bigint, code text, name text)
  language plpgsql security definer set search_path = '' as $$
declare v_type bigint := p_type; v_kind text := 'same'; v_new boolean; v_entry bigint; v_water text; begin
  perform private.need('cataloger', 'approver', 'admin');
  select e.id, e.type_id into v_entry, v_type from public.entries e where e.client_ref = p_ref and e.created_by = (select auth.uid());
  if v_entry is null then
    v_type := p_type;
    select b.water into v_water from public.bags b where b.id = p_bag and b.opened_by = (select auth.uid());
    if v_water is null then raise exception 'NO_BAG' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.photos ph where ph.id = p_photo and ph.owner_id = (select auth.uid())) then
      raise exception 'NO_PHOTO' using errcode = 'P0001';
    end if;
    if v_type is null then
      v_kind := case when p_design is null then 'new_design' else 'new_type' end;
      select f.type_id, f.is_new into v_type, v_new from private.find_or_add_type(
        coalesce(p_design, private.new_design(p_shelf, p_piece)), v_water, p_pearl, p_colour, p_shape, p_size) f;
      if not v_new then v_kind := 'same'; end if;
    end if;
    insert into public.entries (client_ref, bag_id, type_id, photo_id, qty, kind, created_by)
      values (p_ref, p_bag, v_type, p_photo, p_qty, v_kind, (select auth.uid())) returning id into v_entry;
  end if;
  return query select v_entry, t.code, s.label_en || ' ' || d.number
    from public.types t join public.designs d on d.id = t.design_id join public.options s on s.id = d.shelf_id
    where t.id = v_type;
end $$;

-- ---------- what the approver does ----------
create function private.waiting(p_entry bigint) returns public.entries
  language plpgsql security definer set search_path = '' as $$
declare e public.entries; begin
  perform private.need('approver', 'admin');
  select * into e from public.entries where id = p_entry for update;
  if e.id is null or e.status <> 'waiting' then raise exception 'ALREADY_DONE' using errcode = 'P0001'; end if;
  return e;
end $$;

create function public.approve_entry(p_entry bigint, p_price numeric default null) returns void
  language plpgsql security definer set search_path = '' as $$
declare e public.entries := private.waiting(p_entry); begin
  update public.types set live = true, price = coalesce(p_price, price) where id = e.type_id;
  update public.entries set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now() where id = e.id;
  insert into public.stock_moves (type_id, qty, reason, entry_id, made_by) values (e.type_id, e.qty, 'entry', e.id, (select auth.uid()));
end $$;

create function public.reject_entry(p_entry bigint) returns void
  language plpgsql security definer set search_path = '' as $$
declare e public.entries := private.waiting(p_entry); begin
  update public.entries set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now() where id = e.id;
  perform private.tidy(e.type_id, null);
end $$;

-- Correct an entry, or join it to an older design (p_design). Codes on stuck tags keep working.
create function public.fix_entry(
  p_entry bigint, p_qty int, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric,
  p_design bigint default null, p_shelf bigint default null, p_piece bigint default null
) returns void language plpgsql security definer set search_path = '' as $$
declare e public.entries := private.waiting(p_entry); d public.designs; v_water text; v_target bigint; v_type bigint; v_new boolean; v_alone boolean; begin
  select t.water into v_water from public.types t where t.id = e.type_id;
  select x.* into d from public.designs x join public.types t on t.design_id = x.id where t.id = e.type_id;
  v_alone := not exists (select 1 from public.entries o join public.types t on t.id = o.type_id
                          where t.design_id = d.id and o.id <> e.id and o.status <> 'rejected');
  if p_design is not null then v_target := p_design;
  elsif coalesce(p_shelf, d.shelf_id) <> d.shelf_id then
    v_target := private.new_design(p_shelf, coalesce(p_piece, d.piece_id));
  elsif coalesce(p_piece, d.piece_id) <> d.piece_id then
    -- Only this entry uses the design: correct it in place. Otherwise it is another design.
    if v_alone then update public.designs set piece_id = p_piece where id = d.id; v_target := d.id;
    else v_target := private.new_design(d.shelf_id, p_piece); end if;
  else v_target := d.id; end if;
  select f.type_id, f.is_new into v_type, v_new from private.find_or_add_type(v_target, v_water, p_pearl, p_colour, p_shape, p_size) f;
  update public.entries set type_id = v_type, qty = p_qty,
    kind = case when not v_new and v_type <> e.type_id then 'same' when p_design is not null then 'new_type' else kind end
    where id = e.id;
  perform private.tidy(e.type_id, v_type);
end $$;

create function public.set_price(p_type bigint, p_price numeric) returns void
  language plpgsql security definer set search_path = '' as $$ begin
  perform private.need('approver', 'admin');
  update public.types set price = p_price where id = p_type;
end $$;

create function public.correct_stock(p_type bigint, p_new_stock int, p_note text) returns void
  language plpgsql security definer set search_path = '' as $$
declare v_now int; begin
  perform private.need('admin');
  perform 1 from public.types where id = p_type for update;
  if not found then raise exception 'BAD_CHOICE' using errcode = 'P0001'; end if;
  select coalesce(sum(qty), 0) into v_now from public.stock_moves where type_id = p_type;
  if v_now <> p_new_stock then
    insert into public.stock_moves (type_id, qty, reason, note, made_by)
      values (p_type, p_new_stock - v_now, 'correction', p_note, (select auth.uid()));
  end if;
end $$;

-- ---------- search ----------
create function public.find_code(p_code text) returns setof public.catalogue
  language sql stable set search_path = '' as $$
  select c.* from public.catalogue c
  where c.code = upper(trim(p_code))
     or c.id = (select o.type_id from public.old_codes o where o.code = upper(trim(p_code)))
$$;
grant execute on function public.find_code(text) to authenticated;

-- Closest designs to a photo: the best matching photo of each design, closest first.
create function public.match_photo(p_embedding text, p_model text, p_limit int default 3, p_skip_entry bigint default null)
  returns table (type_id bigint, design_id bigint, photo_id uuid, likeness double precision)
  language sql stable set search_path = 'public', 'extensions' as $$
  with near as (
    select t.id as type_id, t.design_id, e.photo_id, 1 - (p.embedding <=> p_embedding::vector) as likeness
    from public.photos p
    join public.entries e on e.photo_id = p.id and e.status <> 'rejected' and e.id is distinct from p_skip_entry
    join public.types t on t.id = e.type_id
    where p.model = p_model
  ), best as (
    select distinct on (n.design_id) n.* from near n order by n.design_id, n.likeness desc
  )
  select b.type_id, b.design_id, b.photo_id, b.likeness from best b order by b.likeness desc limit least(p_limit, 24)
$$;
grant execute on function public.match_photo(text, text, int, bigint) to authenticated;

-- The same search for a photo that is already saved (the approver's side-by-side view).
create function public.match_entry(p_entry bigint, p_limit int default 3)
  returns table (type_id bigint, design_id bigint, photo_id uuid, likeness double precision)
  language sql stable set search_path = 'public', 'extensions' as $$
  select m.* from public.entries e
  join public.photos p on p.id = e.photo_id
  join public.types own on own.id = e.type_id
  cross join lateral public.match_photo(p.embedding::text, p.model, p_limit + 1, e.id) m
  where e.id = p_entry and m.design_id <> own.design_id
  order by m.likeness desc limit p_limit
$$;
grant execute on function public.match_entry(bigint, int) to authenticated;

-- ---------- billing software (server only, never the browser) ----------
create function public.billing_item(p_code text) returns table
  (id bigint, code text, name text, piece text, water text, pearl text, colour text, shape text, size_mm numeric, price numeric, stock int, live boolean, photo_id uuid)
  language sql stable set search_path = '' as $$
  select c.id, c.code, c.name, pc.label_en, c.water, pl.label_en, co.label_en, sh.label_en, c.size_mm, c.price, c.stock, c.live, c.photo_id
  from public.find_code(p_code) c
  join public.options pc on pc.id = c.piece_id
  join public.options co on co.id = c.colour_id
  join public.options sh on sh.id = c.shape_id
  left join public.options pl on pl.id = c.pearl_id
$$;

create unique index stock_moves_bill_once on public.stock_moves (bill_no, type_id, reason) where bill_no is not null;

create function public.billing_move(p_code text, p_qty int, p_bill_no text, p_reason text, p_by text)
  returns table (code text, stock int, repeated boolean)
  language plpgsql security definer set search_path = '' as $$
declare v_type public.types; v_old int; v_repeat boolean := false; begin
  if p_reason not in ('sale', 'return') or p_qty is null or p_qty < 1 or coalesce(trim(p_bill_no), '') = '' then
    raise exception 'BAD_REQUEST' using errcode = 'P0001';
  end if;
  select t.* into v_type from public.types t where t.code = upper(trim(p_code))
    or t.id = (select o.type_id from public.old_codes o where o.code = upper(trim(p_code))) for update;
  if v_type.id is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not v_type.live then raise exception 'NOT_APPROVED' using errcode = 'P0001'; end if;
  select abs(m.qty) into v_old from public.stock_moves m where m.bill_no = p_bill_no and m.type_id = v_type.id and m.reason = p_reason;
  if v_old is null then
    insert into public.stock_moves (type_id, qty, reason, bill_no, made_by)
      values (v_type.id, case p_reason when 'sale' then -p_qty else p_qty end, p_reason, p_bill_no, p_by);
  elsif v_old <> p_qty then raise exception 'BILL_ALREADY_SENT' using errcode = 'P0001';
  else v_repeat := true; end if;
  return query select v_type.code, coalesce(sum(m.qty), 0)::int, v_repeat from public.stock_moves m where m.type_id = v_type.id;
end $$;

-- Functions the signed-in app may call. Each checks the caller's role itself.
grant execute on function
  public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric),
  public.approve_entry(bigint, numeric), public.reject_entry(bigint),
  public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint),
  public.set_price(bigint, numeric), public.correct_stock(bigint, int, text)
  to authenticated;
grant execute on function public.billing_item(text), public.billing_move(text, int, text, text, text), public.find_code(text) to service_role;
