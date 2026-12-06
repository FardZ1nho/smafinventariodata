-- Deshace 20261206_recepcion_parcial.sql. Solo usar si hay que volver atrás.
-- Las recepciones parciales ya hechas no se pierden: son movimientos normales.

begin;
drop function if exists public.recibir_parcial(uuid, integer);
notify pgrst, 'reload schema';
commit;
