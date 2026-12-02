export type SupabaseEnvironmentName = "local" | "cloud";

export type SupabasePublicConfig = {
  environment: SupabaseEnvironmentName;
  url: string;
  anonKey: string;
};

export type SupabaseServerConfig = SupabasePublicConfig & {
  serviceRoleKey: string;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

export function getSupabaseEnvironmentName(): SupabaseEnvironmentName {
  const value = process.env.SUPABASE_ENV;
  if (value !== "local" && value !== "cloud") {
    throw new Error("SUPABASE_ENV must be explicitly set to local or cloud.");
  }
  return value;
}

/**
 * Server-only environment selection. Local and Cloud credentials never fall
 * back to one another, and no service-role key is included here.
 */
export function getSupabasePublicConfig(): SupabasePublicConfig {
  const environment = getSupabaseEnvironmentName();
  if (environment === "local") {
    return {
      environment,
      url: required("LOCAL_SUPABASE_URL"),
      anonKey: required("LOCAL_SUPABASE_ANON_KEY"),
    };
  }
  return {
    environment,
    url: required("CLOUD_SUPABASE_URL"),
    anonKey: required("CLOUD_SUPABASE_ANON_KEY"),
  };
}

/**
 * Server-only service-role configuration. Callers must never import this from
 * browser code, log the result, or send it to a model.
 */
export function getSupabaseServerConfig(): SupabaseServerConfig {
  if (typeof window !== "undefined") {
    throw new Error("Supabase server configuration is server-only.");
  }
  const publicConfig = getSupabasePublicConfig();
  const serviceRoleKey = publicConfig.environment === "local"
    ? required("LOCAL_SUPABASE_SERVICE_ROLE_KEY")
    : required("CLOUD_SUPABASE_SERVICE_ROLE_KEY");
  return { ...publicConfig, serviceRoleKey };
}
