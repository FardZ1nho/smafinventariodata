// Identificador único creado en el navegador. Si se corta la conexión al guardar y se reintenta con los
// mismos identificadores, la base rechaza los repetidos (código 23505) en vez de registrar dos veces.
export function nuevoId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  // Sin https (por ejemplo, al probar desde el celular en la red local) randomUUID no existe
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export const yaRegistrado = (error) => error?.code === '23505'
