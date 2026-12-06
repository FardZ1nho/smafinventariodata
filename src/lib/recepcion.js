import { supabase } from './supabaseClient'

// Los errores del servidor vienen como "CODIGO: mensaje"
export function traducirError(mensaje) {
  if (mensaje.includes('STOCK_INSUFICIENTE')) {
    return 'No se puede: el stock de ese almacén quedaría negativo (por ejemplo, las unidades ya salieron).'
  }
  const separador = mensaje.indexOf(': ')
  return /^[A-Z_]+:/.test(mensaje) ? mensaje.slice(separador + 2) : mensaje
}

// Recibe una parte de una línea en tránsito y deja el resto pendiente en la misma importación.
// Devuelve un mensaje de error, o null si salió bien.
export async function recibirParcial(movimientoId, cantidad) {
  const { error } = await supabase.rpc('recibir_parcial', { p_movimiento_id: movimientoId, p_cantidad: cantidad })
  if (!error) return null
  if (error.code === 'PGRST202') {
    return 'Falta activar esta opción en Supabase (archivo 20261206_recepcion_parcial.sql). No se cambió nada.'
  }
  return traducirError(error.message)
}
