import { useEffect, useRef } from 'react'

// Pila de ventanas abiertas: solo la de más arriba responde a Esc y al Tab.
const pila = []

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Comportamiento común de las ventanas emergentes:
 * - Esc cierra la ventana.
 * - Tab no se escapa a la página de atrás.
 * - Al abrir, el foco entra a la ventana; al cerrar, vuelve a donde estaba.
 * - La página de atrás no se desplaza mientras la ventana está abierta.
 * Uso: const ref = useVentana(onClose); <div role="dialog" ref={ref} ...>
 */
export function useVentana(onClose, abierta = true) {
  const ref = useRef(null)
  const cerrarRef = useRef(onClose)
  cerrarRef.current = onClose

  useEffect(() => {
    const nodo = ref.current
    if (!abierta || !nodo) return
    const id = {}
    pila.push(id)
    const focoAnterior = document.activeElement
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    if (!nodo.hasAttribute('tabindex')) nodo.setAttribute('tabindex', '-1')
    nodo.focus({ preventScroll: true })

    function tecla(e) {
      if (pila[pila.length - 1] !== id) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        cerrarRef.current?.()
        return
      }
      if (e.key !== 'Tab') return
      const elementos = [...nodo.querySelectorAll(ENFOCABLES)].filter((el) => el.offsetParent !== null)
      if (elementos.length === 0) { e.preventDefault(); return }
      const primero = elementos[0]
      const ultimo = elementos[elementos.length - 1]
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === nodo)) {
        e.preventDefault(); ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault(); primero.focus()
      } else if (!nodo.contains(document.activeElement)) {
        e.preventDefault(); primero.focus()
      }
    }
    document.addEventListener('keydown', tecla)

    return () => {
      document.removeEventListener('keydown', tecla)
      const i = pila.indexOf(id)
      if (i >= 0) pila.splice(i, 1)
      if (pila.length === 0) document.body.style.overflow = overflowAnterior
      if (focoAnterior && typeof focoAnterior.focus === 'function' && document.contains(focoAnterior)) {
        focoAnterior.focus({ preventScroll: true })
      }
    }
  }, [abierta])

  return ref
}
