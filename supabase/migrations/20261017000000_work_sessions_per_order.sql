begin;

-- D-27. Build both guarantees while the stronger D-24 index is still in place.
-- No changes to existing sessions, pauses, rates or audit evidence.
create unique index work_sessions_one_running
  on public.work_sessions(user_id) where status='running';
create unique index work_sessions_one_open_per_order
  on public.work_sessions(user_id,order_id) where status in ('running','paused');
drop index public.work_sessions_one_open restrict;

-- A NULL upper bound is unbounded, including on an open pause. Subtraction
-- removes that whole tail for paused sessions. Keep full timestamp precision
-- even for sessions whose final FLOOR(worked seconds) would be zero.
create function private.work_segments(public.work_sessions) returns tstzmultirange
language sql stable security invoker set search_path='' as $$
  select tstzmultirange(tstzrange(($1).started_at,($1).finished_at,'[)'))
       - coalesce(range_agg(tstzrange(p.paused_at,p.resumed_at,'[)')), '{}'::tstzmultirange)
  from public.work_pauses p where p.work_session_id=($1).id
$$;
revoke all on function private.work_segments(public.work_sessions)
  from public,anon,authenticated,service_role;

-- Invoked by the RPC and the deferred session/pause integrity triggers.
create or replace function private.work_validate(sid uuid) returns void
language plpgsql set search_path='' as $$
declare
  s public.work_sessions;
  o public.orders;
  opened integer;
  now_at timestamptz:=clock_timestamp();
  worked tstzmultirange;
begin
  select * into s from public.work_sessions where id=sid;
  if not found then raise exception 'Sesión inexistente' using errcode='22023'; end if;
  select * into o from public.orders where id=s.order_id;
  if o.confirmed_at is null or s.started_at<o.confirmed_at or s.started_at>now_at or s.finished_at>now_at
     or (o.production_status='delivered' and (s.finished_at is null or s.finished_at>o.delivered_at))
     or (o.production_status='cancelled' and (s.finished_at is null or s.finished_at>o.cancelled_at)) then
    raise exception 'Cronología de sesión incompatible con el pedido' using errcode='22023';
  end if;
  if s.order_item_id is not null and not exists (
    select 1 from public.order_items where id=s.order_item_id and order_id=s.order_id
  ) then
    raise exception 'La línea no pertenece al pedido' using errcode='22023';
  end if;
  if s.status<>'finished' and o.production_status<>'in_production' then
    raise exception 'Sesión abierta fuera de producción' using errcode='PT409';
  end if;

  select count(*) into opened from public.work_pauses where work_session_id=s.id and resumed_at is null;
  if (s.status='paused' and opened<>1) or (s.status<>'paused' and opened<>0) then
    raise exception 'Estado y pausa incompatibles' using errcode='22023';
  end if;
  if exists (
    select 1 from public.work_pauses p where p.work_session_id=s.id and
      (p.paused_at<s.started_at or p.paused_at>coalesce(s.finished_at,now_at)
       or p.resumed_at>coalesce(s.finished_at,now_at))
  ) or exists (
    select 1 from public.work_pauses a join public.work_pauses b
      on a.work_session_id=b.work_session_id and a.id<b.id
    where a.work_session_id=s.id
      and tstzrange(a.paused_at,a.resumed_at,'[)') && tstzrange(b.paused_at,b.resumed_at,'[)')
  ) then
    raise exception 'Pausas fuera de intervalo o solapadas' using errcode='22023';
  end if;

  -- Check the exact worked segments on BOTH sides. The gross interval is
  -- only a prefilter, allowing work on another order throughout a pause.
  worked := private.work_segments(s);
  if exists (
    select 1 from public.work_sessions w
    where w.user_id=s.user_id and w.id<>s.id
      and (s.finished_at is null or w.started_at<s.finished_at)
      and (w.finished_at is null or w.finished_at>s.started_at)
      and private.work_segments(w) && worked
  ) then
    raise exception 'Existe una sesión solapada del trabajador' using errcode='PT409';
  end if;
  if not exists(select 1 from public.work_session_rates where work_session_id=s.id) then
    raise exception 'Falta snapshot de tarifa' using errcode='22023';
  end if;
  if s.status='finished' and s.worked_seconds is distinct from private.work_seconds(s.id,s.finished_at) then
    raise exception 'Duración inconsistente' using errcode='22023';
  end if;
end $$;

-- Keep the existing RPC contract, permissions, rate capture, audit, idempotency
-- and lock order. Only start/resume conflict detection changes in D-27.
create or replace function private.work_operate(request_id uuid,operation text,target uuid,expected_revision bigint,payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.profiles;s public.work_sessions;prior public.work_sessions;o public.orders;req public.work_session_requests;
 worker uuid;ord uuid;oid uuid;t timestamptz;rate numeric;why text;finger text;before_data jsonb;after_data jsonb;p jsonb;
begin
 if request_id is null or target is null or operation is null or operation not in ('start','pause','resume','finish','historical','correct')
 or payload is null or jsonb_typeof(payload)<>'object' then raise exception 'Solicitud inválida' using errcode='22023';end if;
 if operation in ('start','historical') then worker:=case when operation='start' then auth.uid() else (payload->>'user_id')::uuid end;
 else select * into prior from public.work_sessions where id=target;worker:=prior.user_id;end if;
 -- All profile locks precede order locks, including the inactive worker of an Admin intervention.
 perform 1 from public.profiles where id in (auth.uid(),worker) order by id for share;
 select * into actor from public.profiles where id=auth.uid() and status='active';
 if not found then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 if worker is null or not exists(select 1 from public.profiles where id=worker) then raise exception 'Trabajador inexistente' using errcode='22023';end if;
 if (operation in ('historical','correct') or worker<>actor.id) and actor.role<>'admin' then raise exception 'Operación exclusiva de Administración' using errcode='42501';end if;
 if worker<>actor.id and operation not in ('pause','finish','historical','correct') then raise exception 'Solo puedes operar tu propio cronómetro' using errcode='42501';end if;
 if operation in ('start','resume') and not exists(select 1 from public.profiles where id=worker and status='active') then raise exception 'Trabajador inactivo' using errcode='42501';end if;
 if (operation='start' and payload-array['order_id','order_item_id','activity']<>'{}'::jsonb)
 or (operation in ('pause','resume','finish') and payload-array['reason']<>'{}'::jsonb)
 or (operation='historical' and payload-array['order_id','order_item_id','user_id','activity','started_at','finished_at','pauses','hourly_rate','reason']<>'{}'::jsonb)
 or (operation='correct' and payload-array['order_id','order_item_id','activity','started_at','finished_at','pauses','reason']<>'{}'::jsonb) then raise exception 'Campos no permitidos' using errcode='22023';end if;
 why:=nullif(trim(payload->>'reason'),'');
 if operation in ('historical','correct') or worker<>actor.id then why:=private.order_reason(why);end if;
 finger:=md5(jsonb_build_object('operation',operation,'target',target,'revision',expected_revision,'payload',payload)::text);
 perform pg_advisory_xact_lock(hashtextextended('work-request:'||request_id::text,0));
 select * into req from public.work_session_requests where id=request_id;
 if found then
 if req.actor_id<>actor.id or req.fingerprint<>finger then raise exception 'UUID utilizado para otra solicitud' using errcode='PT409';end if;
 return req.work_session_id;end if;
 -- D-27: serialize across orders, including manual history and corrections, before reading
 -- conflicts. The order and session locks below also protect order transitions and revisions.
 perform pg_advisory_xact_lock(hashtextextended('work-worker:'||worker::text,0));
 ord:=case when operation in ('start','historical') then (payload->>'order_id')::uuid else coalesce((payload->>'order_id')::uuid,prior.order_id) end;
 if ord is null then raise exception 'Pedido obligatorio' using errcode='22023';end if;
 for oid in select distinct x from unnest(array[ord,prior.order_id]) x where x is not null order by x loop
 select * into o from public.orders where id=oid for update;
 if not found then raise exception 'Pedido inexistente' using errcode='22023';end if;
 end loop;
 select * into o from public.orders where id=ord;
 if operation not in ('start','historical') then
 select * into s from public.work_sessions where id=target for update;
 if not found or s.revision is distinct from expected_revision or s.order_id is distinct from prior.order_id then raise exception 'La sesión cambió; recarga antes de continuar' using errcode='PT409';end if;
 perform 1 from public.work_pauses where work_session_id=target order by id for update;
 before_data:=jsonb_build_object('session',to_jsonb(s),'pauses',(select coalesce(jsonb_agg(to_jsonb(w) order by w.paused_at,w.id),'[]') from public.work_pauses w where work_session_id=target));
 elsif exists(select 1 from public.work_sessions where id=target) then raise exception 'Sesión ya registrada' using errcode='PT409';end if;
 if operation='start' then
 select hourly_rate into rate from public.settings where singleton for share;
 if rate is null or rate<=0 then raise exception 'Configura una tarifa válida antes de iniciar' using errcode='22023';end if;
 end if;
 t:=clock_timestamp();
 if operation in ('start','resume') and o.production_status<>'in_production' then raise exception 'Solo se inicia o reanuda en producción' using errcode='PT409';end if;
 -- These checks return PT409 for ordinary conflicts. The partial indexes enforce
 -- both limits even when two clients try to start or resume the same worker.
 if operation='start' and exists (
   select 1 from public.work_sessions where user_id=worker and order_id=ord
   and status in ('running','paused')
 ) then
   raise exception 'Ya tienes una sesión abierta en este pedido' using errcode='PT409';
 end if;
 if operation in ('start','resume') and exists (
   select 1 from public.work_sessions where user_id=worker and status='running' and id<>target
 ) then
   raise exception 'Pausa o finaliza el otro cronómetro antes de continuar' using errcode='PT409';
 end if;
 if operation in ('start','historical') then
 if operation='historical' then
 if coalesce(payload->>'hourly_rate','')!~'^[0-9]+([.][0-9]{1,2})?$' then raise exception 'Tarifa histórica inválida' using errcode='22023';end if;
 rate:=(payload->>'hourly_rate')::numeric;if rate<=0 then raise exception 'Tarifa histórica inválida' using errcode='22023';end if;end if;
 insert into public.work_sessions(id,order_id,order_item_id,user_id,activity,status,started_at,finished_at,worked_seconds,source,created_by,updated_by)
 values(target,ord,(payload->>'order_item_id')::uuid,worker,nullif(trim(payload->>'activity'),''),case when operation='start' then 'running' else 'finished' end,
 case when operation='start' then t else (payload->>'started_at')::timestamptz end,case when operation='historical' then (payload->>'finished_at')::timestamptz end,
 case when operation='historical' then 0 end,case when operation='start' then 'timer' else 'historical' end,actor.id,actor.id);
 insert into public.work_session_rates(work_session_id,hourly_rate_applied,source,captured_by) values(target,rate,case when operation='start' then 'settings' else 'historical' end,actor.id);
 elsif operation='pause' then
 if s.status<>'running' then raise exception 'La sesión no está corriendo' using errcode='PT409';end if;
 insert into public.work_pauses(work_session_id,paused_at) values(target,t);
 update public.work_sessions set status='paused' where id=target;
 elsif operation='resume' then
 if s.status<>'paused' then raise exception 'La sesión no está pausada' using errcode='PT409';end if;
 update public.work_pauses set resumed_at=t where work_session_id=target and resumed_at is null;
 update public.work_sessions set status='running' where id=target;
 elsif operation='finish' then
 if s.status='finished' then raise exception 'La sesión ya finalizó' using errcode='PT409';end if;
 update public.work_pauses set resumed_at=t where work_session_id=target and resumed_at is null;
 update public.work_sessions set status='finished',finished_at=t,worked_seconds=private.work_seconds(target,t) where id=target;
 elsif operation='correct' then
 if s.status<>'finished' then raise exception 'Solo se corrige una sesión terminada' using errcode='PT409';end if;
 update public.work_sessions set order_id=ord,
 order_item_id=case when payload?'order_item_id' then (payload->>'order_item_id')::uuid else order_item_id end,
 activity=case when payload?'activity' then nullif(trim(payload->>'activity'),'') else activity end,
 started_at=case when payload?'started_at' then (payload->>'started_at')::timestamptz else started_at end,
 finished_at=case when payload?'finished_at' then (payload->>'finished_at')::timestamptz else finished_at end where id=target;
 end if;
 if operation in ('historical','correct') and payload?'pauses' then
 if jsonb_typeof(payload->'pauses')<>'array' then raise exception 'Pausas inválidas' using errcode='22023';end if;
 -- D-24 explicitly permits replacing pause intervals; the full prior set is retained in audit.
 if operation='correct' then delete from public.work_pauses where work_session_id=target;end if;
 for p in select value from jsonb_array_elements(payload->'pauses') loop
 if jsonb_typeof(p)<>'object' or p-array['paused_at','resumed_at']<>'{}'::jsonb or p->>'paused_at' is null or p->>'resumed_at' is null then raise exception 'Pausa histórica incompleta' using errcode='22023';end if;
 insert into public.work_pauses(work_session_id,paused_at,resumed_at) values(target,(p->>'paused_at')::timestamptz,(p->>'resumed_at')::timestamptz);
 end loop;end if;
 if operation in ('historical','correct') then update public.work_sessions set worked_seconds=private.work_seconds(target,t) where id=target;end if;
 if operation not in ('start','historical') then update public.work_sessions set revision=revision+1,updated_at=t,updated_by=actor.id where id=target;end if;
 perform private.work_validate(target);
 select * into s from public.work_sessions where id=target;
 after_data:=jsonb_build_object('session',to_jsonb(s),'pauses',(select coalesce(jsonb_agg(to_jsonb(w) order by w.paused_at,w.id),'[]') from public.work_pauses w where work_session_id=target));
 insert into public.work_session_requests(id,actor_id,work_session_id,operation,fingerprint,resulting_revision) values(request_id,actor.id,target,operation,finger,s.revision);
 insert into public.audit_log(user_id,action,entity_type,entity_id,reason,metadata)
 values(actor.id,'work_session.'||case when operation='finish' and worker<>actor.id then 'admin_finished' else operation end,'work_sessions',target,why,jsonb_build_object('before',before_data,'after',after_data));
 return target;
end $$;

commit;
