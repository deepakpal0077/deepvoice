/* Deepvoice deployment config.
 *
 * LOCAL MODE (default): leave both values empty (""). Deepvoice runs on your PC with the
 * local server (node server.mjs), Windows voices + online neural catalog voices.
 *
 * CLOUD MODE (free hosting with GitHub Pages + Supabase): paste the two values from your
 * Supabase project (Project Settings → API) and follow DEPLOY.md.
 *   supabaseUrl     = "https://YOUR-PROJECT-REF.supabase.co"
 *   supabaseAnonKey = "eyJhbGciOi..."   (the public "anon / publishable" key)
 */
window.DEEPVOICE_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  ttsFunction: 'tts',
};
