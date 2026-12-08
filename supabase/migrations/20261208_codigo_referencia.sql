-- Segundo código de una importación: el que nos brindan (ej. MK 26449), además del código propio.
--
-- Es opcional y puede repetirse. Las importaciones existentes quedan con el campo vacío.
-- No toca movimientos, stock ni triggers.
-- Requiere haber aplicado antes 20261029_anular_movimientos.sql.
-- Ejecutar ANTES de publicar la nueva versión de la app.

begin;

alter table public.importaciones add column if not exists codigo_referencia text;

-- El resumen es el mismo de antes, con la columna nueva al final
create or replace view public.importaciones_resumen as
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
    max(m.recibido_at) as ultima_recepcion,
    i.codigo_referencia
from public.importaciones i
left join public.movimientos m on m.importacion_id = i.id and m.anulado_at is null
group by i.id;

-- Avisa a la API que hay una columna nueva
notify pgrst, 'reload schema';

commit;
