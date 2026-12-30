/* Conexión con Supabase. Si se deja vacío, la web funciona en modo de
   demostración: cuentas inventadas que se borran al recargar y que no protegen nada.

   Aquí solo van la dirección del proyecto y su clave PÚBLICA («publishable»,
   empieza por sb_publishable_, o la antigua «anon public»).
   La secreta (sb_secret_… o «service_role») no se pone nunca en una web. */
window.CARS_CONFIG = {
  supabaseUrl: 'https://zkbtsqqutnmmbvjeoznc.supabase.co',
  supabaseKey: 'sb_publishable_a8-mn0bBQmJE5hyNNSzEYw_2RtKNgE-'
};
