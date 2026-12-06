// Bloques grises con la forma de una lista mientras llegan los datos.
export default function Cargando({ filas = 5, tarjetas = 0 }) {
  return (
    <div role="status" aria-label="Cargando" className="animate-pulse">
      {tarjetas > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-8">
          {Array.from({ length: tarjetas }).map((_, i) => (
            <div key={i} className="bg-white border border-line rounded-lg p-4">
              <div className="h-3 w-16 bg-stone-100 rounded mb-3" />
              <div className="h-6 w-12 bg-stone-100 rounded" />
            </div>
          ))}
        </div>
      )}
      {filas > 0 && (
        <div className="bg-white border border-line rounded-lg divide-y divide-line">
          {Array.from({ length: filas }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <div className="w-10 h-10 rounded-md bg-stone-100 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 bg-stone-100 rounded" style={{ width: `${55 - (i % 3) * 12}%` }} />
                <div className="h-2.5 w-1/4 bg-stone-100 rounded" />
              </div>
              <div className="h-3 w-12 bg-stone-100 rounded" />
            </div>
          ))}
        </div>
      )}
      <span className="sr-only">Cargando...</span>
    </div>
  )
}
