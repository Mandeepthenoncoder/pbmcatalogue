-- The number written on the piece's card, such as 250/350, goes into the QR after our code: "B3-A 250/350".
alter table public.types   add column item_no text check (item_no ~ '^[A-Za-z0-9][A-Za-z0-9/.+-]{0,19}$');
alter table public.entries add column item_no text check (item_no ~ '^[A-Za-z0-9][A-Za-z0-9/.+-]{0,19}$');

create or replace view public.catalogue with (security_invoker = true) as
select t.id, t.code, t.design_id, d.shelf_id, d.number, d.piece_id,
       s.label_en || ' ' || d.number as name,
       t.water, t.pearl_id, t.colour_id, t.shape_id, t.size_mm, t.price, t.live, t.created_at,
       coalesce((select sum(m.qty) from public.stock_moves m where m.type_id = t.id), 0)::int as stock,
       (select e.photo_id from public.entries e
         where e.type_id = t.id and e.status <> 'rejected' order by e.created_at limit 1) as photo_id,
       (select coalesce(array_agg(distinct v.code), '{}') from public.entries e
         join public.bags b on b.id = e.bag_id join public.vendors v on v.id = b.vendor_id
         where e.type_id = t.id and e.status = 'approved') as vendors,
       t.item_no
from public.types t
join public.designs d on d.id = t.design_id
join public.options s on s.id = d.shelf_id;

-- Scanners send the whole QR text, so everything after the first space is ignored.
create or replace function public.find_code(p_code text) returns setof public.catalogue
  language sql stable set search_path = '' as $$
  select c.* from public.catalogue c
  where c.code = split_part(upper(trim(p_code)), ' ', 1)
     or c.id = (select o.type_id from public.old_codes o where o.code = split_part(upper(trim(p_code)), ' ', 1))
$$;

create or replace function public.billing_move(p_code text, p_qty int, p_bill_no text, p_reason text, p_by text)
  returns table (code text, stock int, repeated boolean)
  language plpgsql security definer set search_path = '' as $$
declare v_type public.types; v_old int; v_repeat boolean := false; begin
  if p_reason not in ('sale', 'return') or p_qty is null or p_qty < 1 or coalesce(trim(p_bill_no), '') = '' then
    raise exception 'BAD_REQUEST' using errcode = 'P0001';
  end if;
  select t.* into v_type from public.types t where t.code = split_part(upper(trim(p_code)), ' ', 1)
    or t.id = (select o.type_id from public.old_codes o where o.code = split_part(upper(trim(p_code)), ' ', 1)) for update;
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

drop function public.billing_item(text);
create function public.billing_item(p_code text) returns table
  (id bigint, code text, name text, piece text, water text, pearl text, colour text, shape text, size_mm numeric, price numeric, stock int, live boolean, photo_id uuid, item_no text)
  language sql stable set search_path = '' as $$
  select c.id, c.code, c.name, pc.label_en, c.water, pl.label_en, co.label_en, sh.label_en, c.size_mm, c.price, c.stock, c.live, c.photo_id, c.item_no
  from public.find_code(p_code) c
  join public.options pc on pc.id = c.piece_id
  join public.options co on co.id = c.colour_id
  join public.options sh on sh.id = c.shape_id
  left join public.options pl on pl.id = c.pearl_id
$$;
grant execute on function public.billing_item(text) to service_role;

drop function public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric);
create function public.add_piece(
  p_ref uuid, p_bag bigint, p_photo uuid, p_qty int,
  p_type bigint default null, p_design bigint default null,
  p_shelf bigint default null, p_piece bigint default null, p_pearl bigint default null,
  p_colour bigint default null, p_shape bigint default null, p_size numeric default null, p_item_no text default null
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
    insert into public.entries (client_ref, bag_id, type_id, photo_id, qty, kind, item_no, created_by)
      values (p_ref, p_bag, v_type, p_photo, p_qty, v_kind, nullif(trim(p_item_no), ''), (select auth.uid())) returning id into v_entry;
    -- Until someone approves the type, or while it has no number, the tag shows this one.
    update public.types t set item_no = nullif(trim(p_item_no), '')
      where t.id = v_type and nullif(trim(p_item_no), '') is not null and (t.item_no is null or not t.live);
  end if;
  return query select v_entry, t.code, s.label_en || ' ' || d.number
    from public.types t join public.designs d on d.id = t.design_id join public.options s on s.id = d.shelf_id
    where t.id = v_type;
end $$;

create or replace function public.approve_entry(p_entry bigint, p_price numeric default null) returns void
  language plpgsql security definer set search_path = '' as $$
declare e public.entries := private.waiting(p_entry); begin
  update public.types set live = true, price = coalesce(p_price, price), item_no = coalesce(e.item_no, item_no) where id = e.type_id;
  update public.entries set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now() where id = e.id;
  insert into public.stock_moves (type_id, qty, reason, entry_id, made_by) values (e.type_id, e.qty, 'entry', e.id, (select auth.uid()));
end $$;

drop function public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint);
create function public.fix_entry(
  p_entry bigint, p_qty int, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric,
  p_design bigint default null, p_shelf bigint default null, p_piece bigint default null, p_item_no text default null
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
  update public.entries set type_id = v_type, qty = p_qty, item_no = nullif(trim(p_item_no), ''),
    kind = case when not v_new and v_type <> e.type_id then 'same' when p_design is not null then 'new_type' else kind end
    where id = e.id;
  update public.types t set item_no = nullif(trim(p_item_no), '') where t.id = v_type and not t.live;
  perform private.tidy(e.type_id, v_type);
end $$;

create function public.set_item_no(p_type bigint, p_item_no text) returns void
  language plpgsql security definer set search_path = '' as $$ begin
  perform private.need('approver', 'admin');
  update public.types set item_no = nullif(trim(p_item_no), '') where id = p_type;
end $$;

grant execute on function
  public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric, text),
  public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint, text),
  public.set_item_no(bigint, text) to authenticated;

-- A design family can belong to some pieces only, so a ring never offers "2 line".
alter table public.options add column piece_ids bigint[];
grant insert (piece_ids), update (piece_ids) on public.options to authenticated;

-- ---------- real lists, from the menus and product names on pearlsbymangatrai.com ----------
create function private.was(k text, old text, new text) returns void language sql set search_path = '' as
  $$ update public.options set label_en = new, label_hi = null, label_te = null where kind = k and label_en = old $$;
select private.was('piece', 'Tops', 'Earrings'), private.was('piece', '1 row mala', 'Necklace'),
       private.was('pearl', 'JCP', 'Akoya (JCP)'), private.was('pearl', 'BTP', 'Tahitian (BTP)'),
       private.was('colour', 'Peach', 'Pink / Peach');
drop function private.was(text, text, text);

-- First samples that the website does not use: removed, or only hidden if a piece already has them.
create temporary table gone on commit drop as select id, kind from public.options
  where (kind, label_en) in (('piece','2 row mala'), ('piece','3 row mala'), ('piece','Locket set'), ('piece','Chain'), ('piece','Mangalsutra'), ('shelf','Peacock'), ('colour','Pink'));
update public.options set active = false where id in (select id from gone);
delete from public.options o where o.id in (select id from gone)
  and not exists (select 1 from public.designs d where o.id in (d.piece_id, d.shelf_id))
  and not exists (select 1 from public.types t where o.id = t.colour_id);

insert into public.options (kind, label_en, icon, sort) values
  ('piece', 'Set', 'set', 0), ('piece', 'Pendant', 'locket', 0), ('piece', 'Brooch', 'brooch', 0), ('piece', 'Gem stones', 'gem', 0), ('piece', 'Combo', 'combo', 0);
insert into public.options (kind, label_en, hex, sort) values ('colour', 'Multi-color', '#c9a7d8', 0);
insert into public.options (kind, label_en, sort) values
  ('shape', 'Oval', 0), ('shape', 'Drop', 0), ('shape', 'Baroque', 0), ('shape', 'Rice', 0), ('shape', 'Half round', 0), ('shape', 'Coin', 0), ('shape', 'Seed', 0);
insert into public.options (kind, label_en, icon, prefix, sort) values
  ('shelf', 'Stud', 'tops', 'S', 0), ('shelf', 'Bali', 'bali', 'BA', 0), ('shelf', 'Chand', 'chand', 'CH', 0), ('shelf', 'Jhumka', 'jhumka', 'J', 0),
  ('shelf', 'Heart', 'heart', 'H', 0), ('shelf', 'Bow', 'bow', 'BW', 0), ('shelf', 'Star', 'star', 'ST', 0),
  ('shelf', '1 line', 'mala1', 'NA', 0), ('shelf', '2 line', 'mala2', 'NB', 0), ('shelf', '3 line', 'mala3', 'NC', 0), ('shelf', '5 line', 'mala3', 'NE', 0),
  ('shelf', 'Choker', 'choker', 'CK', 0), ('shelf', 'Rani haar', 'rani', 'RH', 0), ('shelf', 'Chain', 'chain', 'CN', 0), ('shelf', 'Beaded', 'bracelet', 'BD', 0),
  ('shelf', 'Pendant style', 'locket', 'PS', 0), ('shelf', 'Tangled', 'tangled', 'TG', 0), ('shelf', 'Wire', 'bangle', 'W', 0), ('shelf', 'Charms', 'charms', 'CM', 0), ('shelf', 'Stone work', 'gem', 'G', 0);

-- Most common first.
update public.options o set sort = x.n * 10 from (
  select k, label, row_number() over (partition by k order by i) as n from unnest(
    array['piece','piece','piece','piece','piece','piece','piece','piece','piece','piece','piece',
          'colour','colour','colour','colour','colour','colour','colour',
          'shape','shape','shape','shape','shape','shape','shape','shape','shape','shape',
          'shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf','shelf'],
    array['Earrings','Necklace','Set','Bracelet','Ring','Bangle','Pendant','Cufflinks','Brooch','Gem stones','Combo',
          'White','Pink / Peach','Lavender','Golden','Grey','Black','Multi-color',
          'Round','Button','Oval','Drop','Baroque','Coin','Half round','Rice','Seed','Kanki',
          'Stud','Drop','Flower','Plain','Stone work','Bali','Chand','Heart','Butterfly','Leaf','Jhumka','Bow','Star','1 line','2 line','3 line','5 line','Choker','Rani haar','Pendant style','Beaded','Chain','Tangled','Wire','Charms','Other']
  ) with ordinality as u(k, label, i)) x where o.kind = x.k and o.label_en = x.label;

update public.options o set piece_ids = (select array_agg(p.id) from public.options p where p.kind = 'piece' and p.label_en = any (x.pieces))
from (values
  ('Stud', array['Earrings','Cufflinks']), ('Bali', array['Earrings']), ('Chand', array['Earrings']), ('Jhumka', array['Earrings']),
  ('Drop', array['Earrings','Pendant','Set']), ('Heart', array['Earrings','Ring','Pendant']), ('Bow', array['Earrings','Ring','Brooch']), ('Star', array['Earrings','Ring','Pendant']),
  ('Butterfly', array['Earrings','Ring','Pendant','Brooch','Set']), ('Leaf', array['Earrings','Ring','Brooch']),
  ('Flower', array['Earrings','Ring','Pendant','Brooch','Set','Bracelet']),
  ('1 line', array['Necklace','Set','Bracelet','Bangle','Gem stones']), ('2 line', array['Necklace','Set','Bracelet','Bangle','Gem stones']),
  ('3 line', array['Necklace','Set','Bracelet','Bangle','Gem stones']), ('5 line', array['Necklace','Set','Bracelet','Gem stones']),
  ('Choker', array['Necklace','Set']), ('Rani haar', array['Necklace','Set']), ('Chain', array['Necklace','Set','Bracelet']), ('Beaded', array['Necklace','Set','Bracelet','Gem stones']),
  ('Pendant style', array['Necklace','Set']), ('Tangled', array['Necklace','Set']), ('Wire', array['Necklace','Set','Bracelet']), ('Charms', array['Necklace','Set','Bracelet'])
) as x(label, pieces) where o.kind = 'shelf' and o.label_en = x.label;
