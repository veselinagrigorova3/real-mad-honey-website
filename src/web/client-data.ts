/** Data embedded in each page for the browser scripts (no secrets, no personal data). */
import type { PaymentMode } from "../config.js";
import { t } from "../content/i18n/index.js";
import { path, paths } from "../content/routes.js";
import { delivery as deliveryCfg, product } from "../content/site.js";
import type { Locale } from "../content/types.js";

export function clientStrings(locale: Locale) {
  const d = t(locale);
  return {
    order: {
      dest: d.order.dest,
      expressHeading: d.order.expressHeading,
      walletButton: d.order.walletButton,
      expressUnavailable: d.order.expressUnavailable,
      expressPickupNote: d.order.expressPickupNote("{0}"),
      walletCommitment: d.order.walletCommitment("{0}"),
      pointsCountOne: d.order.pointsCount(1),
      pointsCountMany: d.order.pointsCount(7).replace("7", "{0}"),
      noPoints: d.order.noPoints,
      submit: d.order.submit,
      submitWorking: d.order.submitWorking,
      requote: d.order.requote,
      restore: d.order.restore("{0}"),
      restoreLink: d.order.restoreLink,
      errorSummary: d.order.errorSummary,
      payWallet: d.order.pay.wallet,
      total: d.order.total,
    },
    wallet: d.wallet,
    challenge: d.challenge,
    errors: d.errors,
    confirm: { timing: d.confirm.timing("{0}", "{1}"), retry: d.confirm.retry, otherMethod: d.confirm.otherMethod },
    preview: { simulator: d.preview.simulator, stripeTest: d.preview.stripeTest },
    consent: { saved: d.consent.saved },
    trade: { done: d.trade.done, doneNext: d.trade.doneNext, copied: d.trade.copied, replyDetailEmail: d.trade.replyDetailEmail, replyDetailPhone: d.trade.replyDetailPhone },
    batch: { empty: d.batch.empty },
  };
}
export type ClientStrings = ReturnType<typeof clientStrings>;

export function boot(locale: Locale, paymentMode: PaymentMode, stripePk: string | null, extra: Record<string, unknown> = {}) {
  return {
    locale,
    intl: t(locale).meta.intl,
    paymentMode,
    stripePk,
    item: product.itemPriceCents,
    fees: deliveryCfg.feesCents,
    codFee: deliveryCfg.codFeeCents,
    paths: { home: path(locale, "home"), checkout: path(locale, "checkout"), alt: paths[locale === "bg" ? "en" : "bg"] },
    s: clientStrings(locale),
    ...extra,
  };
}
export type Boot = ReturnType<typeof boot> & { attemptId?: string };
