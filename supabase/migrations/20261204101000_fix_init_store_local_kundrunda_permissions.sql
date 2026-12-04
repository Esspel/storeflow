-- Restore authenticated access to init_store_local_kundrunda
-- This function is called from the client for managers to initialize local kundrunda data
GRANT EXECUTE ON FUNCTION public.init_store_local_kundrunda(uuid) TO authenticated;