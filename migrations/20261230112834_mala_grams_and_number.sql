-- A mala's tag has three lines: grams, code, no. Each mala is weighed, so an entry of 3 malas holds 3 weights.
alter table public.entries add column grams numeric(8, 2)[] check (0 < all (grams));
alter table public.entries add column tag_no text check (tag_no ~ '^[A-Za-z0-9][A-Za-z0-9/.+-]{0,19}$');

alter table public.options add column weighed boolean not null default false;
grant insert (weighed) on public.options to authenticated;
update public.options set weighed = true, label_en = 'Mala / Necklace' where kind = 'piece' and label_en = 'Necklace';

drop function public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric, text, numeric);
create function public.add_piece(
  p_ref uuid, p_bag bigint, p_photo uuid, p_qty int,
  p_type bigint default null, p_design bigint default null,
  p_shelf bigint default null, p_piece bigint default null, p_pearl bigint default null,
  p_colour bigint default null, p_shape bigint default null, p_size numeric default null, p_item_no text default null, p_size_to numeric default null,
  p_grams numeric[] default null, p_tag_no text default null
) returns table (entry_id bigint, code text, name text)
  language plpgsql security definer set search_path = '' as $$
declare v_type bigint := p_type; v_kind text := 'same'; v_new boolean; v_entry bigint; v_water text; begin
  perform private.need('cataloger', 'approver', 'admin');
  if p_grams is not null and cardinality(p_grams) <> p_qty then raise exception 'BAD_GRAMS' using errcode = 'P0001'; end if;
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
    insert into public.entries (client_ref, bag_id, type_id, photo_id, qty, kind, item_no, grams, tag_no, created_by)
      values (p_ref, p_bag, v_type, p_photo, p_qty, v_kind, nullif(trim(p_item_no), ''), p_grams, nullif(trim(p_tag_no), ''), (select auth.uid())) returning id into v_entry;
    -- Until someone approves the type, or while it has no number, the tag shows this one.
    update public.types t set item_no = nullif(trim(p_item_no), '')
      where t.id = v_type and nullif(trim(p_item_no), '') is not null and (t.item_no is null or not t.live);
  end if;
  return query select v_entry, t.code, s.label_en || ' ' || d.number
    from public.types t join public.designs d on d.id = t.design_id join public.options s on s.id = d.shelf_id
    where t.id = v_type;
end $$;

drop function public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint, text, numeric);
create function public.fix_entry(
  p_entry bigint, p_qty int, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric,
  p_design bigint default null, p_shelf bigint default null, p_piece bigint default null, p_item_no text default null, p_size_to numeric default null,
  p_grams numeric[] default null, p_tag_no text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare e public.entries := private.waiting(p_entry); d public.designs; v_water text; v_target bigint; v_type bigint; v_new boolean; v_alone boolean; begin
  if p_grams is not null and cardinality(p_grams) <> p_qty then raise exception 'BAD_GRAMS' using errcode = 'P0001'; end if;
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
    grams = p_grams, tag_no = nullif(trim(p_tag_no), ''),
    kind = case when not v_new and v_type <> e.type_id then 'same' when p_design is not null then 'new_type' else kind end
    where id = e.id;
  update public.types t set item_no = nullif(trim(p_item_no), '') where t.id = v_type and not t.live;
  perform private.tidy(e.type_id, v_type);
end $$;

grant execute on function public.add_piece(uuid, bigint, uuid, int, bigint, bigint, bigint, bigint, bigint, bigint, bigint, numeric, text, numeric, numeric[], text), public.fix_entry(bigint, int, bigint, bigint, bigint, numeric, bigint, bigint, bigint, text, numeric, numeric[], text) to authenticated;
