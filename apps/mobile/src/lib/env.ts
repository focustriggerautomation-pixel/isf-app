/** Build-time environment (EXPO_PUBLIC_* values are inlined by Metro). */
const env = process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production' : 'development';

export const appEnv = {
  name: env,
  isProduction: env === 'production',
  /** Project URL, e.g. https://<ref>.supabase.co (or http://<LAN IP>:54321 for `supabase start`). */
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  /** The public anon (publishable) key. It grants nothing beyond what RLS allows. */
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  /** Public web copy of the privacy policy (the Play Console URL); without it only the in-app policy is shown. */
  privacyPolicyUrl: process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL || null,
} as const;
