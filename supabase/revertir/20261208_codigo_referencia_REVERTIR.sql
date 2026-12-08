-- Deshace 20261208_codigo_referencia.sql. Solo usar si hay que volver atrás.
-- Atención: se pierden los códigos de referencia guardados.
-- Antes hay que volver a publicar la versión anterior de la app: la nueva necesita esta columna.

begin;

-- Una vista no permite quitar columnas con "create or replace": se borra y se crea otra vez
drop view if exists public.importaciones_resumen;
create view public.importaciones_resumen as
select i.id,
    i.codigo,
    i.proveedor,
    i.fecha_llegada_estimada,
    i.created_at,
    count(m.id) as total_lineas,
    count(m.id) filter (where m.estado = 'confirmado') as lineas_confirmadas,
    coalesce(sum(m.cantidad), 0::bigint) as total_unidades,
    case
        when count(m.id) = 0 then 'sin_movimientos'
        when count(m.id) filter (where m.estado = 'confirmado') = 0 then 'en_transito'
        when count(m.id) filter (where m.estado = 'confirmado') = count(m.id) then 'confirmado'
        else 'parcial'
    end as estado,
    coalesce(sum(coalesce(m.cantidad_esperada, m.cantidad)), 0::bigint) as unidades_esperadas,
    max(m.recibido_at) as ultima_recepcion
from public.importaciones i
left join public.movimientos m on m.importacion_id = i.id and m.anulado_at is null
group by i.id;
grant select on public.importaciones_resumen to authenticated;

alter table public.importaciones drop column if exists codigo_referencia;

notify pgrst, 'reload schema';

commit;
