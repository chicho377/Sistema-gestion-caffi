-- D-27. Previsión de entrega comercial. El envío real conserva su propio ciclo.
begin;

alter table public.order_items add column size_cm numeric
  check (size_cm>0 and size_cm<'Infinity'::numeric);

alter table public.orders
  add column order_name text check (order_name = btrim(order_name) and length(order_name) between 1 and 120),
  add column quoted_delivery_type text check (quoted_delivery_type in ('pickup','personal_delivery','shipping')),
  add column delivery_item_id uuid,
  add constraint order_delivery_line foreign key (id, delivery_item_id)
    references public.order_items(order_id, id);

create or replace view public.quote_items_read with (security_invoker=true) as
 select id,order_id,product_id,product_sku_snapshot,product_name_snapshot,description_snapshot,quantity,
 unit_price::text,discount_amount::text,line_total::text,customization,notes,is_active,created_at,updated_at,
 size_cm::text, exists (select 1 from public.orders o where o.id=i.order_id and o.delivery_item_id=i.id) as is_delivery
 from public.order_items i;

create or replace view public.quotes_read with (security_invoker=true) as
 select id,client_id,client_snapshot,order_date,requested_delivery_date,production_status,currency,
 subtotal::text,discount_amount::text,total::text,order_number,confirmed_at,delivered_at,notes,revision,
 created_by,updated_by,cancelled_by,cancelled_at,cancel_reason,created_at,updated_at,
 number_year,number_sequence,deposit_percentage_applied::text,deposit_required_amount::text,commercial_revision,zero_total_reason,
 order_name,quoted_delivery_type,delivery_item_id
 from public.orders;

-- También protege escrituras de clientes anteriores. Verificar al final de la
-- transacción, una vez guardados tanto las líneas como el encabezado.
create function private.check_order_delivery() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.orders;
begin
  select * into strict o from public.orders where id=new.id;
  if o.delivery_item_id is not null then
    if not exists (select 1 from public.order_items i
        where i.order_id=o.id and i.id=o.delivery_item_id
          and i.product_id is null and i.product_name_snapshot='Entrega'
          and i.quantity=1 and i.discount_amount=0 and i.unit_price>0 and i.size_cm is null
          and (not i.is_active or o.quoted_delivery_type in ('shipping','personal_delivery'))) then
      raise exception 'Revisa el cobro de entrega.' using errcode='22023';
    end if;
    if o.confirmed_at is not null and not exists (select 1 from public.order_items i
        where i.order_id=o.id and i.id<>o.delivery_item_id and i.is_active) then
      raise exception 'Agrega una pieza además de la entrega.' using errcode='22023';
    end if;
  end if;
  return null;
end $$;
revoke all on function private.check_order_delivery() from public, anon, authenticated, service_role;
create constraint trigger order_delivery_consistency after insert or update on public.orders
  deferrable initially deferred for each row when (new.delivery_item_id is not null)
  execute function private.check_order_delivery();

-- Un solo control de revisión y de importes, incluso al añadir o quitar el
-- cobro. audit_catalog captura before/after también para los tres campos nuevos.
create function private.save_daily_order(target uuid, expected_revision integer, payload jsonb, operation text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  o public.orders;
  label text := nullif(btrim(payload->>'order_name'),'');
  mode text := payload->>'quoted_delivery_type';
  fee uuid := (payload->>'delivery_item_id')::uuid;
  commercial jsonb := payload - array['order_name','quoted_delivery_type','delivery_item_id'];
  line jsonb;
  cm numeric;
begin
  perform 1 from public.profiles where id=auth.uid() and status='active' for share;
  if not found then raise exception 'Acceso denegado.' using errcode='42501'; end if;
  if target is null or expected_revision is null or jsonb_typeof(payload) is distinct from 'object'
      or jsonb_typeof(payload->'order_name') not in ('string','null') or length(label)>120 then
    raise exception 'Revisa los datos del pedido.' using errcode='22023';
  end if;
  select * into o from public.orders where id=target for update;
  if coalesce(o.revision,0)<>expected_revision then
    raise exception 'El pedido cambió. Recarga antes de guardar.' using errcode='PT409';
  end if;
  if o.delivery_item_id is distinct from fee and
      (o.delivery_item_id is not null or exists (select 1 from public.order_items where id=fee)) then
    raise exception 'Conserva la línea original de entrega.' using errcode='22023';
  end if;
  if jsonb_typeof(payload->'items') is distinct from 'array' then
    raise exception 'Revisa las piezas.' using errcode='22023';
  end if;
  -- Las operaciones comerciales originales conservan su contrato estricto.
  -- Una medida omitida se conserva. NULL explícito quita la medida.
  commercial := jsonb_set(commercial,'{items}',coalesce((
    select jsonb_agg(value - 'size_cm' order by ordinality)
    from jsonb_array_elements(payload->'items') with ordinality
  ),'[]'::jsonb));
  if operation='save_quote' then
    if mode is null or mode not in ('pickup','personal_delivery','shipping') then
      raise exception 'Elige cómo se entregará el pedido.' using errcode='22023';
    end if;
    perform private.save_quote(target,expected_revision,commercial);
  elsif operation='amend_order' then
    if mode is distinct from o.quoted_delivery_type then
      raise exception 'La modalidad cotizada ya fue confirmada.' using errcode='22023';
    end if;
    perform private.amend_order(target,expected_revision,commercial);
  else
    raise exception 'Operación no disponible.' using errcode='22023';
  end if;
  for line in select value from jsonb_array_elements(payload->'items') where value ? 'size_cm' loop
    if (line->>'size_cm') is not null and
       (length(line->>'size_cm')>100 or (line->>'size_cm') !~ '^[0-9]+([.][0-9]+)?$') then
      raise exception 'Tamaño en centímetros inválido.' using errcode='22023';
    end if;
    cm := (line->>'size_cm')::numeric;
    if cm<=0 or nullif(line->>'id','') is null then
      raise exception 'Revisa el tamaño de la pieza.' using errcode='22023';
    end if;
    update public.order_items set size_cm=cm
      where order_id=target and id=(line->>'id')::uuid and size_cm is distinct from cm;
    if found and o.production_status='delivered' then
      raise exception 'La medida de una pieza entregada se conserva.' using errcode='42501';
    end if;
  end loop;
  update public.orders set order_name=label, quoted_delivery_type=mode, delivery_item_id=fee
    where id=target and (order_name,quoted_delivery_type,delivery_item_id) is distinct from (label,mode,fee);
  return target;
end $$;
create function public.save_daily_order(target uuid, expected_revision integer, payload jsonb, operation text)
returns uuid language sql security invoker set search_path='' as $$
  select private.save_daily_order(target,expected_revision,payload,operation)
$$;
revoke all on function private.save_daily_order(uuid,integer,jsonb,text), public.save_daily_order(uuid,integer,jsonb,text)
  from public,anon,authenticated,service_role;
grant execute on function private.save_daily_order(uuid,integer,jsonb,text), public.save_daily_order(uuid,integer,jsonb,text)
  to authenticated;

commit;
