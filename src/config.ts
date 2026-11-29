/**
 * Runtime configuration.
 *
 * The private preview can never take live payments. Live Stripe keys are refused at
 * start-up, and there is no switch in this file or in the environment that turns the
 * build into an order-taking site. Enabling live sales is a separate release decision
 * that needs a reviewed code change (see docs/launch-decisions.md).
 */
import { randomBytes } from "node:crypto";

export type PaymentMode = "simulator" | "stripe_test";

export interface AppConfig {
  port: number;
  host: string;
  baseUrl: string;
  previewPassword: string;
  previewPasswordGenerated: boolean;
  sessionSecret: string;
  dataFile: string | null;
  paymentMode: PaymentMode;
  stripe: { secretKey: string; publishableKey: string; webhookSecret: string | null } | null;
  simulatorSecret: string;
  opsEnabled: boolean;
}

export class ConfigError extends Error {}

function refuseLive(name: string, value: string | undefined) {
  if (!value) return;
  if (/^(sk|rk|pk)_live_/.test(value)) {
    throw new ConfigError(
      `${name} looks like a LIVE Stripe key. The private preview refuses live keys. ` +
        `Use a test-mode key (sk_test_/pk_test_) or leave it empty to run the simulator.`,
    );
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = Number(env.PORT ?? 3000);
  const host = env.HOST ?? "127.0.0.1";

  refuseLive("STRIPE_SECRET_KEY", env.STRIPE_SECRET_KEY);
  refuseLive("STRIPE_PUBLISHABLE_KEY", env.STRIPE_PUBLISHABLE_KEY);

  const sk = env.STRIPE_SECRET_KEY?.trim();
  const pk = env.STRIPE_PUBLISHABLE_KEY?.trim();
  let stripe: AppConfig["stripe"] = null;
  if (sk || pk) {
    if (!sk?.startsWith("sk_test_") || !pk?.startsWith("pk_test_")) {
      throw new ConfigError(
        "Stripe needs BOTH STRIPE_SECRET_KEY (sk_test_…) and STRIPE_PUBLISHABLE_KEY (pk_test_…). " +
          "Remove both to use the built-in payment simulator.",
      );
    }
    const wh = env.STRIPE_WEBHOOK_SECRET?.trim() || null;
    if (wh && !wh.startsWith("whsec_")) throw new ConfigError("STRIPE_WEBHOOK_SECRET must start with whsec_.");
    stripe = { secretKey: sk, publishableKey: pk, webhookSecret: wh };
  }

  let previewPassword = env.PREVIEW_PASSWORD?.trim() ?? "";
  let previewPasswordGenerated = false;
  if (!previewPassword) {
    previewPassword = randomBytes(6).toString("base64url");
    previewPasswordGenerated = true;
  }

  return {
    port,
    host,
    baseUrl: (env.PUBLIC_BASE_URL ?? `http://localhost:${port}`).replace(/\/$/, ""),
    previewPassword,
    previewPasswordGenerated,
    sessionSecret: env.SESSION_SECRET?.trim() || randomBytes(32).toString("hex"),
    dataFile: env.DATA_FILE === "memory" ? null : (env.DATA_FILE ?? "data/preview-db.json"),
    paymentMode: stripe ? "stripe_test" : "simulator",
    stripe,
    simulatorSecret: randomBytes(32).toString("hex"),
    opsEnabled: env.OPS_ENABLED !== "false",
  };
}
