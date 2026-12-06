-- Recepción parcial: si se pidieron 10 y llegan 8, los otros 2 quedan pendientes en la misma importación.
--
-- Cómo funciona recibir_parcial(id, cantidad), todo en una sola operación:
--   1. La línea en tránsito baja a la cantidad que llegó y se confirma. El stock lo suma el trigger que ya
--      existe (confirmar_entrada_transito), igual que en una recepción normal.
--   2. Se crea otra línea en tránsito con lo que falta (no suma stock hasta que se confirme).
--   3. Se comprueba que el stock del almacén subió exactamente lo recibido. Si no, se cancela todo.
--
-- No cambia tablas, triggers ni registros existentes: solo agrega una función.
-- Requiere haber aplicado antes 20261029_anular_movimientos.sql.

begin;

create or replace function public.recibir_parcial(p_movimiento_id uuid, p_cantidad integer)
returns void
language plpgsql
as $function$
declare
  v_usuario uuid := auth.uid();
  m public.movimientos%rowtype;
  v_antes numeric;
  v_despues numeric;
begin
  if v_usuario is null then
    raise exception 'SIN_SESION: inicia sesión para recibir mercadería.';
  end if;

  -- Bloquea la fila: dos personas no pueden recibir lo mismo a la vez
  select * into m from public.movimientos where id = p_movimiento_id for update;
  if not found then
    raise exception 'MOVIMIENTO_NO_EXISTE: el movimiento no existe.';
  end if;
  if m.anulado_at is not null then
    raise exception 'MOVIMIENTO_ANULADO: este movimiento está anulado.';
  end if;
  if m.tipo <> 'entrada' or m.estado <> 'en_transito' then
    raise exception 'YA_RECIBIDO: este producto ya fue recibido. Actualiza la página.';
  end if;
  if p_cantidad is null or p_cantidad < 1 or p_cantidad >= m.cantidad then
    raise exception 'CANTIDAD_INVALIDA: la cantidad que llegó debe ser menor que la pendiente (%).', m.cantidad;
  end if;

  select cantidad into v_antes from public.stock_almacen
  where producto_id = m.producto_id and almacen_id = m.almacen_id for update;

  -- 1. Lo que llegó. En dos pasos para que no se registre como "faltante cerrado"
  update public.movimientos set cantidad = p_cantidad where id = m.id;
  update public.movimientos set estado = 'confirmado' where id = m.id;

  -- 2. Lo que falta
  insert into public.movimientos
    (producto_id, tipo, estado, cantidad, almacen_id, importacion_id, fecha_llegada_estimada, motivo, nota, usuario_id)
  values
    (m.producto_id, 'entrada', 'en_transito', m.cantidad - p_cantidad, m.almacen_id, m.importacion_id,
     m.fecha_llegada_estimada, m.motivo, m.nota, v_usuario);

  -- 3. Comprobación
  select cantidad into v_despues from public.stock_almacen
  where producto_id = m.producto_id and almacen_id = m.almacen_id;
  if coalesce(v_despues, 0) - coalesce(v_antes, 0) <> p_cantidad then
    raise exception 'STOCK_NO_CUADRA: el stock no subió lo esperado. No se guardó nada.';
  end if;
end;
$function$;

revoke all on function public.recibir_parcial(uuid, integer) from public, anon;
grant execute on function public.recibir_parcial(uuid, integer) to authenticated;

-- Avisa a la API que hay una función nueva
notify pgrst, 'reload schema';

commit;
