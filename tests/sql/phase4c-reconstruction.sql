-- D-27: reconstruct worked gaps independently of private.work_segments. Include
-- open timers for overlap checks, with no trailing work after an open pause.
with pauses as (
 select * from public.work_pauses where resumed_at is null or resumed_at>paused_at
), gaps as (
 select s.id,s.user_id,
   lag(p.resumed_at,1,s.started_at) over(partition by s.id order by p.paused_at,p.id) as worked_from,
   p.paused_at as worked_to
 from public.work_sessions s join pauses p on p.work_session_id=s.id
 union all
 select s.id,s.user_id,coalesce(max(p.resumed_at),s.started_at),s.finished_at
 from public.work_sessions s left join pauses p on p.work_session_id=s.id
 where s.status<>'paused' group by s.id
), reconstructed as (
 select s.id,s.worked_seconds,
 floor(sum(extract(epoch from g.worked_to-g.worked_from)))::bigint as independent_seconds
 from public.work_sessions s join gaps g on g.id=s.id where s.status='finished' group by s.id
)
select count(*) as finished_sessions,count(*) filter(where worked_seconds<>independent_seconds) as mismatches,
 (select count(*) from public.work_sessions where status<>'finished') as open_sessions,
 (select count(*) from public.work_sessions s where not exists(select 1 from public.work_session_rates r where r.work_session_id=s.id)) as missing_rates,
 (select count(distinct (a.id,b.id)) from gaps a join gaps b on a.user_id=b.user_id and a.id<b.id
   where tstzrange(a.worked_from,a.worked_to,'[)') && tstzrange(b.worked_from,b.worked_to,'[)')) as overlaps
 from reconstructed;
