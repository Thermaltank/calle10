begin;
drop function if exists public.place_order(text,text,text,text,text,double precision,double precision,jsonb);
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

create or replace function public.place_order(p_name text,p_phone text,p_method text,p_delivery_address jsonb,p_items jsonb)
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


alter table public.store_settings
 add column if not exists instagram text not null default '' check(instagram='' or instagram ~ '^[A-Za-z0-9_.]{1,30}$'),
 add column if not exists facebook text not null default '' check(facebook='' or facebook ~ '^[A-Za-z0-9_.-]{1,80}$');

revoke insert,update,delete,truncate,references,trigger on public.admins,public.products,public.variants,public.orders,public.order_items from anon,authenticated;
commit;
