-- D-28. Instalar esta migración no ejecuta una limpieza.
begin;
create table private.cleanup_files (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  unique(bucket,path),
  check (path ~ '^(orders|expenses|products)/[a-f0-9-]{36}/[a-f0-9-]{36}\.webp$' and
    (bucket,split_part(path,'/',1)) in (('order-references','orders'),
      ('expense-receipts','expenses'),('catalog-images','products')))
);
alter table private.cleanup_files enable row level security;
revoke all on private.cleanup_files from public,anon,authenticated,service_role;

-- Solo se procesan rutas comerciales de SIGCA, nunca la carpeta de marca.
create view private.commercial_files with (security_invoker=true) as
 select o.bucket_id as bucket,o.name as path from storage.objects o
 where (o.bucket_id,split_part(o.name,'/',1)) in (('order-references','orders'),
    ('expense-receipts','expenses'),('catalog-images','products'))
 and o.name ~ '^(orders|expenses|products)/[a-f0-9-]{36}/[a-f0-9-]{36}\.webp$'
 and not exists(select 1 from public.settings where logo_path=o.name);
revoke all on private.commercial_files from public,anon,authenticated,service_role;

create function private.commercial_maintenance(actor uuid,operation text,expected text,ack uuid[])
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='4s' as $$
declare
  -- Orden de dependencias. No se admite ningún nombre enviado por el cliente.
  targets constant text[] := array[
    'shipment_requests','shipment_finances','shipments',
    'work_pauses','work_session_rates','work_session_requests','work_sessions',
    'inventory_adjustment_cost_evidence','inventory_movement_attribution_corrections',
    'inventory_valuations','inventory_balances','inventory_movement_costs','inventory_movements',
    'inventory_receipt_expenses','inventory_receipt_items','inventory_receipts',
    'expense_files','expenses','manual_income','payments','order_files','order_items',
    'orders','order_counters','clients','product_images','product_materials','products',
    'product_categories','material_costs','materials','expense_categories'
  ];
  guards constant jsonb := '{
    "work_pauses":"work_pause_integrity","work_session_rates":"work_rate_immutable",
    "work_session_requests":"work_request_immutable","work_sessions":"work_session_immutable",
    "expenses":"expense_guard","manual_income":"manual_income_guard",
    "inventory_adjustment_cost_evidence":"inventory_adjustment_cost_evidence_immutable",
    "inventory_movement_attribution_corrections":"inventory_movement_attribution_corrections_immutable",
    "inventory_movement_costs":"inventory_movement_costs_immutable",
    "inventory_movements":"inventory_movements_immutable",
    "inventory_receipt_expenses":"inventory_receipt_expenses_immutable",
    "inventory_receipt_items":"inventory_receipt_items_immutable",
    "inventory_receipts":"inventory_receipts_immutable"
  }';
  seeds constant text[] := array['Materiales','Empaques','Impresiones','Envíos','Herramientas','Publicidad','Comisiones bancarias','Otros'];
  t text; n bigint; part text; stamp text:=''; revision text; counts jsonb:='{}';
  pending integer; batch jsonb; keep_categories uuid[];
begin
  if actor is null then
    -- Solo el propietario por conexión directa. PostgREST usa authenticator.
    if session_user <> 'postgres' or current_setting('role') not in ('none','postgres') then
      raise exception 'Acceso restringido' using errcode='42501';
    end if;
  else
    perform 1 from public.profiles where id=actor and status='active' and role='admin' for share;
    if not found then raise exception 'Acceso restringido' using errcode='42501'; end if;
  end if;
  if operation='files' then
    -- Confirmar únicamente objetos ya ausentes de Storage. No se acepta una ruta.
    delete from private.cleanup_files f where f.id=any(ack)
      and not exists(select 1 from storage.objects o where o.name=f.path and o.bucket_id=f.bucket);
    select coalesce(jsonb_agg(b),'[]'::jsonb) into batch from
      (select id,bucket,path from private.cleanup_files order by id limit 100) b;
    return batch;
  end if;
  if operation is null or operation not in ('preview','reset') then
    raise exception 'Operación inválida' using errcode='22023';
  end if;
  if operation='reset' then
    lock table private.cleanup_files in exclusive mode;
    foreach t in array targets loop
      execute format('lock table public.%I in access exclusive mode',t);
    end loop;
    lock table public.audit_log in share row exclusive mode;
  end if;
  select count(*) into pending from private.cleanup_files;
  select coalesce(array_agg(id),'{}') into keep_categories from public.expense_categories
   where name=any(seeds) and description is null and expense_categories.revision=1 and is_active;
  -- Detectar incluso ediciones sin cambio en el número de filas.
  foreach t in array targets loop
    execute format('select count(*),coalesce(string_agg(ctid::text||''/''||xmin::text,'','' order by ctid),'''') from public.%I',t)
      into n,part;
    stamp:=stamp||t||':'||encode(sha256(convert_to(part,'UTF8')),'hex');
    if t='expense_categories' then n:=n-cardinality(keep_categories); end if;
    counts:=counts||jsonb_build_object(t,n);
  end loop;
  select count(*),coalesce(string_agg(id::text,',' order by id),'') into n,part
    from public.audit_log where entity_type=any(targets)
      and not (entity_type='expense_categories' and entity_id=any(keep_categories) and action='expense_categories.insert');
  counts:=counts||jsonb_build_object('history',n);
  stamp:=stamp||part||coalesce((select max(created_at)::text from public.audit_log where action='maintenance.commercial_reset'),'');
  select count(*),coalesce(string_agg(path,',' order by path),'') into n,part from private.commercial_files;
  counts:=counts||jsonb_build_object('files',n);
  revision:=encode(sha256(convert_to(stamp||':'||part,'UTF8')),'hex');
  if operation='preview' then
    return jsonb_build_object('counts',counts,'revision',revision,'pending',pending);
  end if;
  if expected is distinct from revision or pending<>0 then
    raise exception 'Revisa el resumen actualizado' using errcode='PT409';
  end if;
  insert into private.cleanup_files(bucket,path) select bucket,path from private.commercial_files;
  if (select count(*) from private.cleanup_files)<>n then
    raise exception 'Cambiaron los archivos' using errcode='PT409';
  end if;
  -- Eliminar primero las dependencias. El enlace circular de entrega se
  -- desvincula solo dentro de esta misma transacción, sin tocar ninguna FK.
  foreach t in array targets loop
    if t='order_items' then
      update public.orders set delivery_item_id=null where delivery_item_id is not null;
    end if;
    if guards ? t then
      execute format('alter table public.%I disable trigger %I',t,guards->>t);
    end if;
    if t='expense_categories' then
      delete from public.expense_categories where not (id=any(keep_categories));
    else
      execute format('delete from public.%I',t);
    end if;
    if guards ? t then
      execute format('alter table public.%I enable trigger %I',t,guards->>t);
    end if;
  end loop;
  delete from public.audit_log where entity_type=any(targets)
    and not (entity_type='expense_categories' and entity_id=any(keep_categories) and action='expense_categories.insert');
  insert into public.expense_categories(name) select label from unnest(seeds) label
    where not exists(select 1 from public.expense_categories c where c.name=label);
  insert into public.audit_log(user_id,action,entity_type,metadata)
    values(actor,'maintenance.commercial_reset','maintenance',
      jsonb_build_object('origin',case when actor is null then 'database_owner' else 'settings' end,'counts',counts));
  return jsonb_build_object('done',true,'pending',n);
end $$;

create function public.commercial_maintenance(actor uuid,operation text,expected text default null,ack uuid[] default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if actor is null then raise exception 'Acceso restringido' using errcode='42501'; end if;
  return private.commercial_maintenance(actor,operation,expected,ack);
end $$;
revoke all on function private.commercial_maintenance(uuid,text,text,uuid[]),
  public.commercial_maintenance(uuid,text,text,uuid[]) from public,anon,authenticated,service_role;
grant execute on function private.commercial_maintenance(uuid,text,text,uuid[]),
  public.commercial_maintenance(uuid,text,text,uuid[]) to service_role;
commit;
