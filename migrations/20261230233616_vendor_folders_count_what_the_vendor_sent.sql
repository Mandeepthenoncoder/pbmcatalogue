-- With a vendor chosen, "pieces" is what that vendor sent, not the whole stock of the same designs.
create or replace function public.stock_folders(p_vendor text default null)
  returns table (water text, pearl_id bigint, designs int, pieces int, photo_id uuid)
  language sql stable set search_path = '' as $$
  with sent as (
    select e.type_id, sum(e.qty) as qty
    from public.entries e join public.bags b on b.id = e.bag_id join public.vendors v on v.id = b.vendor_id
    where v.code = p_vendor and e.status = 'approved' group by e.type_id
  )
  select c.water, c.pearl_id, count(distinct c.design_id)::int,
         sum(case when p_vendor is null then c.stock else s.qty end)::int,
         (array_agg(c.photo_id order by c.id desc) filter (where c.photo_id is not null))[1]
  from public.catalogue c left join sent s on s.type_id = c.id
  where c.live and (p_vendor is null or s.type_id is not null)
  group by c.water, c.pearl_id
$$;
