-- Remove default public RPC execution and explicitly restore the functions
-- required by authenticated RLS policies and controlled admin workflows.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

GRANT EXECUTE ON FUNCTION public.try_uuid(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owns_property(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_representative(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_property(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_property_private(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_property_published(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_property_contact(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, public.app_role, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_moderate_property(uuid, public.property_status, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_review_property_authorization(uuid, public.authorization_status, text) TO authenticated, service_role;
