/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  readonly VITE_APP_BASE_PATH: string
  readonly VITE_APP_NAME: string
  readonly VITE_DEFAULT_LOCALE: string
  readonly VITE_DEMO_MODE: string
  readonly VITE_CAPTCHA_SITE_KEY: string
  readonly VITE_HONEY_LABEL_ENABLED: string
}
