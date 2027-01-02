// A chave publishable foi criada para ser usada no navegador. As políticas RLS
// do banco limitam o acesso aos dados do usuário autenticado.
const supabaseClient = window.supabase.createClient(
  'https://bxujefzurtrnyjovxthl.supabase.co',
  'sb_publishable_owxI-coIRNxLOsIP2-AS9w_zcSKuMCb'
);
