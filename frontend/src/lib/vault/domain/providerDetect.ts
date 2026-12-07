import type { ApiKeyEnvironment } from "./types";

/** Local, offline guess of an API key's provider from its well-known prefix. Order matters. */
const RULES: Array<{ re: RegExp; provider: string; env?: ApiKeyEnvironment; envVar: string }> = [
  { re: /^sk-ant-/, provider: "Anthropic", envVar: "ANTHROPIC_API_KEY" },
  { re: /^sk-(proj-|svcacct-)?[A-Za-z0-9_-]{20,}/, provider: "OpenAI", envVar: "OPENAI_API_KEY" },
  { re: /^(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/, provider: "GitHub", envVar: "GITHUB_TOKEN" },
  { re: /^github_pat_/, provider: "GitHub", envVar: "GITHUB_TOKEN" },
  { re: /^glpat-/, provider: "GitLab", envVar: "GITLAB_TOKEN" },
  { re: /^(AKIA|ASIA)[A-Z0-9]{16}$/, provider: "AWS", envVar: "AWS_ACCESS_KEY_ID" },
  { re: /^AIza[0-9A-Za-z_-]{35}$/, provider: "Google Cloud", envVar: "GOOGLE_API_KEY" },
  { re: /^sk_live_/, provider: "Stripe", env: "prod", envVar: "STRIPE_SECRET_KEY" },
  { re: /^sk_test_/, provider: "Stripe", env: "dev", envVar: "STRIPE_SECRET_KEY" },
  { re: /^rk_live_/, provider: "Stripe", env: "prod", envVar: "STRIPE_RESTRICTED_KEY" },
  { re: /^xox[bpas]-/, provider: "Slack", envVar: "SLACK_TOKEN" },
  { re: /^hf_[A-Za-z0-9]{30,}/, provider: "Hugging Face", envVar: "HF_TOKEN" },
  { re: /^SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/, provider: "SendGrid", envVar: "SENDGRID_API_KEY" },
  { re: /^re_[A-Za-z0-9]{20,}/, provider: "Resend", envVar: "RESEND_API_KEY" },
  { re: /^sbp_[a-f0-9]{40}/, provider: "Supabase", envVar: "SUPABASE_ACCESS_TOKEN" },
  { re: /^vercel_[A-Za-z0-9]{20,}/, provider: "Vercel", envVar: "VERCEL_TOKEN" },
  { re: /^npm_[A-Za-z0-9]{36}$/, provider: "npm", envVar: "NPM_TOKEN" },
  { re: /^gsk_[A-Za-z0-9]{40,}/, provider: "Groq", envVar: "GROQ_API_KEY" },
  { re: /^[0-9]{8,10}:[A-Za-z0-9_-]{35}$/, provider: "Telegram Bot", envVar: "TELEGRAM_BOT_TOKEN" },
];

export interface ProviderGuess {
  provider: string;
  environment?: ApiKeyEnvironment;
  envVarName: string;
}

export function detectProvider(secret: string): ProviderGuess | null {
  const value = secret.trim();
  for (const rule of RULES) {
    if (rule.re.test(value)) {
      return { provider: rule.provider, environment: rule.env, envVarName: rule.envVar };
    }
  }
  return null;
}

/** Shell/.env-safe variable name: A–Z, 0–9, underscore, not starting with a digit. */
export function sanitizeEnvVarName(name: string): string {
  const cleaned = name.toUpperCase().replace(/[^A-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned || "API_KEY";
}
