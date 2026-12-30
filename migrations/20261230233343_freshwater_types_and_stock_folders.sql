-- Pearl types belong to one water: Ordinary, Special and Deluxe are freshwater, Akoya and the others saltwater.
alter table public.options add column water text check (water in ('fresh', 'salt'));
update public.options set water = 'salt' where kind = 'pearl';
alter table public.options add constraint options_pearl_water check ((kind = 'pearl') = (water is not null));
grant insert (water) on public.options to authenticated;
insert into public.options (kind, label_en, water, sort) values
  ('pearl', 'Ordinary (ORD)', 'fresh', 1), ('pearl', 'Special (SPL)', 'fresh', 2), ('pearl', 'Deluxe (DLX)', 'fresh', 3);

create or replace function private.find_or_add_type(p_design bigint, p_water text, p_pearl bigint, p_colour bigint, p_shape bigint, p_size numeric, p_size_to numeric)
  returns table (type_id bigint, is_new boolean)
  language plpgsql security definer set search_path = '' as $$
declare r bigint; begin
  if not exists (select 1 from public.options where id = p_colour and kind = 'colour')
     or not exists (select 1 from public.options where id = p_shape and kind = 'shape')
     or (p_pearl is not null and not exists (select 1 from public.options where id = p_pearl and kind = 'pearl' and water = p_water)) then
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

-- Pieces saved before the freshwater types existed can be given one.
create function public.set_pearl(p_type bigint, p_pearl bigint) returns void
  language plpgsql security definer set search_path = '' as $$ begin
  perform private.need('approver', 'admin');
  if not exists (select 1 from public.types t join public.options o on o.kind = 'pearl' and o.water = t.water
                 where t.id = p_type and o.id = p_pearl) then
    raise exception 'BAD_CHOICE' using errcode = 'P0001';
  end if;
  update public.types set pearl_id = p_pearl where id = p_type;
end $$;
grant execute on function public.set_pearl(bigint, bigint) to authenticated;

-- What each stock folder holds, for all vendors or one.
create function public.stock_folders(p_vendor text default null)
  returns table (water text, pearl_id bigint, designs int, pieces int, photo_id uuid)
  language sql stable set search_path = '' as $$
  select c.water, c.pearl_id, count(distinct c.design_id)::int, sum(c.stock)::int,
         (array_agg(c.photo_id order by c.id desc) filter (where c.photo_id is not null))[1]
  from public.catalogue c where c.live and (p_vendor is null or p_vendor = any (c.vendors))
  group by c.water, c.pearl_id
$$;
grant execute on function public.stock_folders(text) to authenticated;

-- Everything a vendor ever sent that was approved.
create function public.vendor_sent(p_vendor text) returns table (pieces int, bags int, last_at timestamptz)
  language sql stable set search_path = '' as $$
  select coalesce(sum(e.qty), 0)::int, count(distinct b.id)::int, max(e.created_at)
  from public.entries e join public.bags b on b.id = e.bag_id join public.vendors v on v.id = b.vendor_id
  where v.code = p_vendor and e.status = 'approved'
$$;
grant execute on function public.vendor_sent(text) to authenticated;
