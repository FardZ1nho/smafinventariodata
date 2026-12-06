import { supabase } from './supabaseClient'
import { traerTodo } from './reportes'

// Trae todo lo que movió el stock de un producto simple: sus movimientos y las salidas de los kits que lo usan
// (vender un kit descuenta sus piezas sin crear un movimiento por pieza).
export async function cargarKardex(productoId) {
  const { data: recetas, error } = await supabase
    .from('producto_componentes').select('kit_id, cantidad').eq('componente_id', productoId)
  if (error) throw error
  const piezasPorKit = Object.fromEntries((recetas ?? []).map((r) => [r.kit_id, r.cantidad]))
  const ids = [productoId, ...Object.keys(piezasPorKit)]

  const [movimientos, stock] = await Promise.all([
    traerTodo(() => supabase
      .from('movimientos')
      .select('*, productos(nombre), almacenes:almacen_id(nombre), origen:almacen_origen_id(nombre), destino:almacen_destino_id(nombre), importaciones(codigo)')
      .in('producto_id', ids)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })),
    traerTodo(() => supabase.from('stock_almacen').select('almacen_id, cantidad, almacenes(nombre)').eq('producto_id', productoId).order('almacen_id')),
  ])
  return { productoId, piezasPorKit, movimientos, stock }
}

// Calcula el saldo después de cada movimiento, de todos los almacenes (almacenId vacío) o de uno.
// Se parte del stock actual y se va hacia atrás: así el último saldo siempre coincide con el stock real,
// y lo que no se explica con movimientos aparece como saldo inicial.
export function calcularKardex({ productoId, piezasPorKit, movimientos, stock }, almacenId = '') {
  const stockActual = stock
    .filter((s) => !almacenId || s.almacen_id === almacenId)
    .reduce((suma, s) => suma + s.cantidad, 0)

  function efecto(m) {
    if (m.anulado_at) return 0
    const unidades = m.producto_id === productoId ? m.cantidad : m.cantidad * piezasPorKit[m.producto_id]
    const en = (id) => !almacenId || id === almacenId
    if (m.tipo === 'entrada') return en(m.almacen_id) ? unidades : 0
    if (m.tipo === 'salida') return en(m.almacen_id) ? -unidades : 0
    return (en(m.almacen_destino_id) ? unidades : 0) - (en(m.almacen_origen_id) ? unidades : 0)
  }
  const participa = (m) => !almacenId || [m.almacen_id, m.almacen_origen_id, m.almacen_destino_id].includes(almacenId)
  // Una importación suma stock cuando se recibe, no cuando se registra
  const fecha = (m) => (m.tipo === 'entrada' && m.recibido_at) || m.created_at

  let saldo = stockActual
  const filas = movimientos
    .filter((m) => m.estado !== 'en_transito' && participa(m))
    .sort((a, b) => new Date(fecha(b)) - new Date(fecha(a)))
    .map((m) => {
      const cambio = efecto(m)
      const fila = { movimiento: m, fecha: fecha(m), cambio, saldo, porKit: m.producto_id !== productoId }
      saldo -= cambio
      return fila
    })
  return { filas, stockActual, saldoInicial: saldo }
}
