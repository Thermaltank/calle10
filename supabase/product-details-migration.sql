begin;

alter table public.products
 add column if not exists description text not null default '' check(length(description)<=1600),
 add column if not exists material text not null default '' check(length(material)<=250),
 add column if not exists care text not null default '' check(length(care)<=500);

create or replace function public.catalog_with_details()
returns table(id uuid,name text,category text,price integer,image text,variants jsonb,description text,material text,care text)
language sql stable security definer set search_path='' as $$
 select c.id,c.name,c.category,c.price,c.image,c.variants,p.description,p.material,p.care
 from public.catalog() c join public.products p on p.id=c.id where p.active order by c.name;
$$;
revoke all on function public.catalog_with_details() from public;
grant execute on function public.catalog_with_details() to anon,authenticated;

create or replace function public.save_detailed_product(p_id uuid,p_name text,p_category text,p_price integer,p_image text,p_active boolean,p_variants jsonb,p_description text,p_material text,p_care text)
returns uuid language plpgsql security definer set search_path='' as $$
declare product uuid;
begin
 if not public.is_admin() then raise exception 'Acceso restringido.'; end if;
 product:=public.save_product(p_id,p_name,p_category,p_price,p_image,p_active,p_variants);
 update public.products set
  description=coalesce(trim(p_description),''),
  material=coalesce(trim(p_material),''),
  care=coalesce(trim(p_care),'')
 where id=product;
 return product;
end;
$$;
revoke all on function public.save_detailed_product(uuid,text,text,integer,text,boolean,jsonb,text,text,text) from public;
grant execute on function public.save_detailed_product(uuid,text,text,integer,text,boolean,jsonb,text,text,text) to authenticated;
commit;
