begin;
drop function public.place_order(text,text,text,text,double precision,double precision,jsonb);
drop index public.one_active_order_per_phone;
update public.orders set status='vencido' where status in ('pendiente','confirmado') and expires_at<=now();
create unique index one_active_order_per_account on public.orders(user_id) where status in ('pendiente','confirmado');

create function public.place_order(p_name text,p_phone text,p_method text,p_address text,p_reference text,p_lat double precision,p_lng double precision,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 buyer uuid:=auth.uid(); purchase public.orders%rowtype;
 item record; item_price integer; item_name text; in_stock integer; reserved bigint;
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
  if p_method='domicilio' and (nullif(trim(p_address),'') is null or length(p_address)>250 or length(coalesce(p_reference,''))>250) then raise exception 'Escribe la direccion y el barrio de entrega.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 40 then raise exception 'Revisa el carrito.'; end if;
  for item in select id,size,sum(qty) as qty,min(qty) as min_qty from jsonb_to_recordset(p_items) as x(id uuid,size text,qty integer) group by id,size order by id,size loop
   if item.qty is null or item.min_qty<1 or item.qty>50 then raise exception 'Cantidad inválida.'; end if;
   select p.price,p.name,v.stock into item_price,item_name,in_stock from public.products p join public.variants v on v.product_id=p.id where p.id=item.id and v.size=item.size and p.active for update of v;
   if not found then raise exception 'Un producto o talla ya no está disponible.'; end if;
   select coalesce(sum(i.qty),0) into reserved from public.order_items i join public.orders o on o.id=i.order_id where i.product_id=item.id and i.size=item.size and o.status in ('pendiente','confirmado');
   if in_stock-reserved<item.qty then raise exception 'No hay suficientes unidades de % talla %.',item_name,item.size; end if;
   total:=total+item_price::bigint*item.qty;
   line_items:=line_items||jsonb_build_array(jsonb_build_object('product_id',item.id,'name',item_name,'price',item_price,'size',item.size,'qty',item.qty));
  end loop;
  insert into public.orders(user_id,phone,name,method,address,reference,lat,lng,subtotal)
  values(buyer,p_phone,trim(p_name),p_method,case when p_method='domicilio' then trim(p_address) end,case when p_method='domicilio' then p_reference end,case when p_method='domicilio' then p_lat end,case when p_method='domicilio' then p_lng end,total)
  returning * into purchase;
  insert into public.order_items(order_id,product_id,name,price,size,qty)
  select purchase.id,product_id,name,price,size,qty from jsonb_to_recordset(line_items) as x(product_id uuid,name text,price integer,size text,qty integer);
 else
  select jsonb_agg(to_jsonb(i)) into line_items from public.order_items i where order_id=purchase.id;
 end if;
 return jsonb_build_object('id',purchase.id,'method',purchase.method,'address',purchase.address,'subtotal',purchase.subtotal,'existing',reused,'items',line_items);
end;
$$;
revoke all on function public.place_order(text,text,text,text,text,double precision,double precision,jsonb) from public;
grant execute on function public.place_order(text,text,text,text,text,double precision,double precision,jsonb) to authenticated;
commit;

