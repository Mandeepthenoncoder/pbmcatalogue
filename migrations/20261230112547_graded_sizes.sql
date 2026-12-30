-- Malas are one size (6 mm) or graded: pearls growing from the ends to the middle (3 to 8 mm).
alter table public.types add column size_to numeric(4, 1) check (size_to > size_mm and size_to < 100);
alter table public.types drop constraint types_same;
alter table public.types add constraint types_same unique nulls not distinct (design_id, water, pearl_id, colour_id, shape_id, size_mm, size_to);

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
       t.item_no, t.size_to
from public.types t
join public.designs d on d.id = t.design_id
join public.options s on s.id = d.shelf_id;

drop function private.find_or_add_type(bigint, text, bigint, bigint, bigint, numeric);
create function private.find_or_add_type(p_design bigint, p_water text, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric, p_size_to numeric)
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
      and t.colour_id = p_colour and t.shape_id = p_shape and t.size_mm = p_size and t.size_to is not distinct from p_size_to;
  if r is not null then return query select r, false; return; end if;
  insert into public.types (design_id, code, water, pearl_id, colour_id, shape_id, size_mm, size_to)
    values (p_design, private.next_code(p_design), p_water, p_pearl, p_colour, p_shape, p_size, p_size_to) returning id into r;
  return query select r, true;
end $$;

drop function public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric, text);
create function public.add_piece(
  p_ref uuid, p_bag bigint, p_photo uuid, p_qty int,
  p_type bigint default null, p_design bigint default null,
  p_shelf bigint default null, p_piece bigint default null, p_pearl bigint default null,
  p_colour bigint default null, p_shape bigint default null, p_size numeric default null, p_item_no text default null, p_size_to numeric default null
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
        coalesce(p_design, private.new_design(p_shelf, p_piece)), v_water, p_pearl, p_colour, p_shape, p_size, p_size_to) f;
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

drop function public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint, text);
create function public.fix_entry(
  p_entry bigint, p_qty int, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric,
  p_design bigint default null, p_shelf bigint default null, p_piece bigint default null, p_item_no text default null, p_size_to numeric default null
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
  select f.type_id, f.is_new into v_type, v_new from private.find_or_add_type(v_target, v_water, p_pearl, p_colour, p_shape, p_size, p_size_to) f;
  update public.entries set type_id = v_type, qty = p_qty, item_no = nullif(trim(p_item_no), ''),
    kind = case when not v_new and v_type <> e.type_id then 'same' when p_design is not null then 'new_type' else kind end
    where id = e.id;
  update public.types t set item_no = nullif(trim(p_item_no), '') where t.id = v_type and not t.live;
  perform private.tidy(e.type_id, v_type);
end $$;

grant execute on function
  public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric, text, numeric),
  public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint, text, numeric) to authenticated;

drop function public.billing_item(text);
create function public.billing_item(p_code text) returns table
  (id bigint, code text, name text, piece text, water text, pearl text, colour text, shape text, size_mm numeric, price numeric, stock int, live boolean, photo_id uuid, item_no text, size_to_mm numeric)
  language sql stable set search_path = '' as $$
  select c.id, c.code, c.name, pc.label_en, c.water, pl.label_en, co.label_en, sh.label_en, c.size_mm, c.price, c.stock, c.live, c.photo_id, c.item_no, c.size_to
  from public.find_code(p_code) c
  join public.options pc on pc.id = c.piece_id
  join public.options co on co.id = c.colour_id
  join public.options sh on sh.id = c.shape_id
  left join public.options pl on pl.id = c.pearl_id
$$;
grant execute on function public.billing_item(text) to service_role;

-- Only strung pieces are asked "one size or graded". New pieces the admin adds are asked too.
alter table public.options add column graded boolean not null default true;
update public.options set graded = false where kind = 'piece' and label_en in ('Earrings', 'Ring', 'Pendant', 'Cufflinks', 'Brooch');
