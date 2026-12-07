-- Prevent the SECURITY DEFINER helper from being called as a public RPC.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
