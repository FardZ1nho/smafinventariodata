// Montos en soles con separador de miles: S/ 125,430.50
export function soles(valor) {
  return `S/ ${Number(valor || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const plural = (n) => `${n} día${n === 1 ? '' : 's'}`

// Cuánto falta para una fecha de llegada (AAAA-MM-DD): { texto, urgente }, o null si no hay fecha
export function tiempoDeLlegada(fecha) {
  if (!fecha) return null
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const dias = Math.round((new Date(`${fecha}T00:00:00`) - hoy) / 86400000)
  const texto = dias < 0 ? `atrasada ${plural(-dias)}` : dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${plural(dias)}`
  return { texto, urgente: dias <= 3 }
}
