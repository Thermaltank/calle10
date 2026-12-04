begin;
create table public.admins (user_id uuid primary key references auth.users on delete cascade);
create table public.products (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 120),
 category text not null check(category in ('Ropa','Tenis')), price integer not null check(price>0),
 image text not null, active boolean not null default true
);
create table public.variants (
 product_id uuid references public.products on delete cascade, size text check(length(trim(size)) between 1 and 24),
 stock integer not null check(stock>=0), primary key(product_id,size)
);
create table public.orders (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users,
 phone text not null, name text not null, method text not null check(method in ('domicilio','recogida')),
 address text, reference text,
 subtotal bigint not null check(subtotal>0), shipping_cost integer check(shipping_cost>=0),
 status text not null default 'pendiente' check(status in ('pendiente','confirmado','vendido','cancelado','vencido')),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '24 hours'
);
create unique index one_active_order_per_account on public.orders(user_id) where status in ('pendiente','confirmado');
create table public.order_items (
 order_id uuid references public.orders on delete cascade, product_id uuid not null, size text not null,
 name text not null, price integer not null, qty integer not null check(qty>0),
 primary key(order_id,product_id,size)
);
alter table public.admins enable row level security;
alter table public.products enable row level security;
alter table public.variants enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
create or replace function public.is_admin_member() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.admins where user_id=auth.uid());
$$;
revoke all on function public.is_admin_member() from public,anon,authenticated;
grant execute on function public.is_admin_member() to authenticated;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal'='aal2',false) and public.is_admin_member();
$$;
revoke all on function public.is_admin() from public,anon,authenticated;
grant execute on function public.is_admin() to anon,authenticated;

create policy "Catalog products" on public.products for select using(active or (select public.is_admin()));
create policy "Catalog variants" on public.variants for select using(exists(select 1 from public.products where id=product_id));
create policy "Manage products" on public.products for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy "Manage variants" on public.variants for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy "Read orders" on public.orders for select to authenticated using(user_id=(select auth.uid()) or (select public.is_admin()));
create policy "Read order items" on public.order_items for select to authenticated using(exists(select 1 from public.orders where id=order_id));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp','image/avif']);
create policy "Admin uploads product images" on storage.objects for insert to authenticated with check(bucket_id='product-images' and (select public.is_admin()));
create policy "Admin reads product images" on storage.objects for select to authenticated using(bucket_id='product-images' and (select public.is_admin()));
create policy "Admin deletes product images" on storage.objects for delete to authenticated using(bucket_id='product-images' and (select public.is_admin()));

create function public.place_order(p_name text,p_phone text,p_method text,p_delivery_address jsonb,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 buyer uuid:=auth.uid(); purchase public.orders%rowtype;
 item record; item_price integer; item_name text; in_stock integer; reserved bigint;
 delivery_address text; delivery_reference text;
 total bigint:=0; line_items jsonb:='[]'::jsonb; reused boolean;
begin
 if not exists(select 1 from auth.identities where user_id=buyer and provider='google') then raise exception 'Inicia sesión con Google para confirmar el pedido.'; end if;
 perform pg_advisory_xact_lock(101012026);
 update public.orders set status='vencido' where status in ('pendiente','confirmado') and expires_at<=now();
 select * into purchase from public.orders where user_id=buyer and status in ('pendiente','confirmado');
 reused:=found;
 if not reused then
  if p_phone is null or p_phone !~ '^\+573[0-9]{9}$' then raise exception 'Ingresa un celular colombiano válido.'; end if;
  if nullif(trim(p_name),'') is null or length(p_name)>120 or p_method is null or p_method not in ('domicilio','recogida') then raise exception 'Revisa los datos del pedido.'; end if;
  if p_method='domicilio' then
   if jsonb_typeof(p_delivery_address) is distinct from 'object'
    or nullif(trim(p_delivery_address->>'street'),'') is null
    or nullif(trim(p_delivery_address->>'neighborhood'),'') is null
    or nullif(trim(p_delivery_address->>'city'),'') is null
    or nullif(trim(p_delivery_address->>'department'),'') is null
    or length(p_delivery_address->>'street')>120 or length(p_delivery_address->>'unit')>60
    or length(p_delivery_address->>'neighborhood')>80 or length(p_delivery_address->>'city')>80
    or length(p_delivery_address->>'department')>80 or length(p_delivery_address->>'reference')>250
   then raise exception 'Completa la direccion de entrega con los campos requeridos.'; end if;
   delivery_address:=concat_ws(', ',trim(p_delivery_address->>'street'),nullif(trim(p_delivery_address->>'unit'),''),trim(p_delivery_address->>'neighborhood'),trim(p_delivery_address->>'city'),trim(p_delivery_address->>'department'));
   delivery_reference:=nullif(trim(p_delivery_address->>'reference'),'');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Revisa el carrito.'; end if;
  if jsonb_array_length(p_items) not between 1 and 40 then raise exception 'Revisa el carrito.'; end if;
  for item in select id,size,sum(qty) as qty,min(qty) as min_qty from jsonb_to_recordset(p_items) as x(id uuid,size text,qty integer) group by id,size order by id,size loop
   if item.qty is null or item.min_qty<1 or item.qty>50 then raise exception 'Cantidad inválida.'; end if;
   select p.price,p.name,v.stock into item_price,item_name,in_stock from public.products p join public.variants v on v.product_id=p.id where p.id=item.id and v.size=item.size and p.active for update of v;
   if not found then raise exception 'Un producto o talla ya no está disponible.'; end if;
   select coalesce(sum(i.qty),0) into reserved from public.order_items i join public.orders o on o.id=i.order_id where i.product_id=item.id and i.size=item.size and o.status in ('pendiente','confirmado');
   if in_stock-reserved<item.qty then raise exception 'No hay suficientes unidades de % talla %.',item_name,item.size; end if;
   total:=total+item_price::bigint*item.qty;
   line_items:=line_items||jsonb_build_array(jsonb_build_object('product_id',item.id,'name',item_name,'price',item_price,'size',item.size,'qty',item.qty));
  end loop;
  insert into public.orders(user_id,phone,name,method,address,reference,subtotal)
  values(buyer,p_phone,trim(p_name),p_method,delivery_address,delivery_reference,total)
  returning * into purchase;
  insert into public.order_items(order_id,product_id,name,price,size,qty)
  select purchase.id,product_id,name,price,size,qty from jsonb_to_recordset(line_items) as x(product_id uuid,name text,price integer,size text,qty integer);
 else
  select jsonb_agg(to_jsonb(i)) into line_items from public.order_items i where order_id=purchase.id;
 end if;
 return jsonb_build_object('id',purchase.id,'method',purchase.method,'address',purchase.address,'subtotal',purchase.subtotal,'existing',reused,'items',line_items);
end;
$$;
revoke all on function public.place_order(text,text,text,jsonb,jsonb) from public;
grant execute on function public.place_order(text,text,text,jsonb,jsonb) to authenticated;


create function public.update_order(p_id uuid,p_status text,p_shipping integer)
returns void language plpgsql security definer set search_path='' as $$
declare purchase public.orders%rowtype; item public.order_items%rowtype;
begin
 if not public.is_admin() then raise exception 'Acceso restringido.'; end if;
 if p_status is null or p_status not in ('pendiente','confirmado','vendido','cancelado') or p_shipping<0 then raise exception 'Datos inválidos.'; end if;
 perform pg_advisory_xact_lock(101012026);
 update public.orders set status='vencido' where status in ('pendiente','confirmado') and expires_at<=now();
 select * into purchase from public.orders where id=p_id for update;
 if not found or purchase.status not in ('pendiente','confirmado') then raise exception 'El pedido ya está cerrado o vencido.'; end if;
 if p_status='vendido' then
  if purchase.method='domicilio' and p_shipping is null then raise exception 'Confirma el costo de domicilio.'; end if;
  for item in select * from public.order_items where order_id=p_id loop
   update public.variants set stock=stock-item.qty where product_id=item.product_id and size=item.size and stock>=item.qty;
   if not found then raise exception 'Stock insuficiente para cerrar la venta.'; end if;
  end loop;
 end if;
 update public.orders set status=p_status,shipping_cost=case when method='recogida' then 0 else p_shipping end where id=p_id;
end;
$$;
revoke all on function public.update_order(uuid,text,integer) from public;
grant execute on function public.update_order(uuid,text,integer) to authenticated;
create function public.save_product(p_id uuid,p_name text,p_category text,p_price integer,p_image text,p_active boolean,p_variants jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare product uuid:=coalesce(p_id,gen_random_uuid());
begin
 if not public.is_admin() then raise exception 'Acceso restringido.'; end if;
 if jsonb_typeof(p_variants) is distinct from 'array' or jsonb_array_length(p_variants) not between 1 and 80 then raise exception 'Agrega las tallas del producto.'; end if;
 if (select count(distinct size) from jsonb_to_recordset(p_variants) as x(size text,stock integer))<>jsonb_array_length(p_variants) then raise exception 'Las tallas deben ser únicas.'; end if;
 perform pg_advisory_xact_lock(101012026);
 if exists(
  select 1 from public.order_items i join public.orders o on o.id=i.order_id
  left join jsonb_to_recordset(p_variants) as x(size text,stock integer) on x.size=i.size
  where i.product_id=product and o.status in ('pendiente','confirmado') and o.expires_at>now()
  group by i.size,x.stock having sum(i.qty)>coalesce(x.stock,0)
 ) then raise exception 'Conserva las unidades que están reservadas para pedidos activos.'; end if;
 insert into public.products(id,name,category,price,image,active) values(product,trim(p_name),p_category,p_price,p_image,p_active)
 on conflict(id) do update set name=excluded.name,category=excluded.category,price=excluded.price,image=excluded.image,active=excluded.active;
 delete from public.variants where product_id=product;
 insert into public.variants(product_id,size,stock)
 select product,size,stock from jsonb_to_recordset(p_variants) as x(size text,stock integer);
 return product;
end;
$$;
revoke all on function public.save_product(uuid,text,text,integer,text,boolean,jsonb) from public;
grant execute on function public.save_product(uuid,text,text,integer,text,boolean,jsonb) to authenticated;
drop policy "Manage products" on public.products;
drop policy "Manage variants" on public.variants;

create function public.catalog()
returns table(id uuid,name text,category text,price integer,image text,variants jsonb)
language sql stable security definer set search_path='' as $$
 select p.id,p.name,p.category,p.price,p.image,coalesce((
  select jsonb_agg(jsonb_build_object('size',v.size,'stock',greatest(0,v.stock-coalesce((
   select sum(i.qty) from public.order_items i join public.orders o on o.id=i.order_id
   where i.product_id=v.product_id and i.size=v.size and o.status in ('pendiente','confirmado') and o.expires_at>now()
  ),0))) order by v.size) from public.variants v where v.product_id=p.id
 ),'[]'::jsonb) from public.products p where p.active order by p.name;
$$;
revoke all on function public.catalog() from public;
grant execute on function public.catalog() to anon,authenticated;
grant select on public.products, public.variants to authenticated;
grant select on public.orders, public.order_items to authenticated;
revoke all on public.admins from anon, authenticated;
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
create table if not exists public.store_settings (
 id boolean primary key default true check(id),
 name text not null check(length(trim(name)) between 1 and 60),
 city text not null check(length(trim(city)) between 1 and 80),
 intro text not null default '' check(length(intro)<=250),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^573[0-9]{9}$'),
 pickup text not null default '' check(length(pickup)<=500),
 delivery_note text not null default '' check(length(delivery_note)<=500)
);
alter table public.store_settings enable row level security;
drop policy if exists "Public store settings" on public.store_settings;
create policy "Public store settings" on public.store_settings for select to anon,authenticated using(true);
drop policy if exists "Admin edits store settings" on public.store_settings;
create policy "Admin edits store settings" on public.store_settings for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
revoke all on public.store_settings from anon,authenticated;
grant select on public.store_settings to anon,authenticated;
grant insert,update on public.store_settings to authenticated;
alter table public.store_settings
 add column if not exists instagram text not null default '' check(instagram='' or instagram ~ '^[A-Za-z0-9_.]{1,30}$'),
 add column if not exists facebook text not null default '' check(facebook='' or facebook ~ '^[A-Za-z0-9_.-]{1,80}$');

revoke insert,update,delete,truncate,references,trigger on public.admins,public.products,public.variants,public.orders,public.order_items from anon,authenticated;
commit;
