-- Ensure PostgREST sees the site_settings_public view immediately.
notify pgrst, 'reload schema';
