import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(readFileSync(join(__dirname, "..", "data", "pricing.json"), "utf8"));

export const DATASET_VERSION = DATA.datasetVersion;
export const TRANSACTIONAL_PROVIDERS = DATA.transactionalProviders;
export const MARKETING_PROVIDERS = DATA.marketingProviders;
export const SUBSTACK_MODEL = DATA.substackModel;

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Compare transactional / API email sending costs across Amazon SES, Resend,
 * Brevo, Twilio SendGrid, Mailgun, and Postmark by monthly send volume.
 */
export function compareTransactionalEmail({
  monthlyEmails = 100000,
  includeDedicatedIp = false,
  providers,
}) {
  const emails = Math.max(1000, Math.round(Number(monthlyEmails) || 100000));
  const pool =
    Array.isArray(providers) && providers.length > 0
      ? TRANSACTIONAL_PROVIDERS.filter((p) => providers.includes(p.slug))
      : TRANSACTIONAL_PROVIDERS;

  if (pool.length === 0) {
    throw new Error(
      `No matching transactional providers. Supported: ${TRANSACTIONAL_PROVIDERS.map((p) => p.slug).join(", ")}`
    );
  }

  const rows = pool
    .map((p) => {
      let baseUsd = 0;
      let planLabel = p.model;
      if (p.slug === "amazon-ses") {
        baseUsd = round2((emails / 1000) * p.ratePer1000EmailsUsd);
        planLabel = "$0.10 / 1,000 emails";
      } else {
        const sorted = [...p.tiers].sort((a, b) => a.emails - b.emails);
        const match = sorted.find((t) => t.emails >= emails);
        if (match) {
          baseUsd = match.monthlyUsd;
          planLabel = match.note;
        } else {
          const top = sorted[sorted.length - 1];
          const extra = emails - top.emails;
          baseUsd = round2(top.monthlyUsd + (extra / 1000) * p.ratePer1000EmailsUsd);
          planLabel = `${(top.emails / 1000).toLocaleString("en-US")}k tier + $${p.ratePer1000EmailsUsd.toFixed(2)}/1k overage`;
        }
      }

      const dedicatedIpUsd = includeDedicatedIp
        ? p.slug === "sendgrid" && emails >= 300000
          ? 0
          : p.dedicatedIpMonthlyUsd
        : 0;
      const monthlyUsd = round2(baseUsd + dedicatedIpUsd);
      return {
        slug: p.slug,
        name: p.name,
        baseMonthlyUsd: round2(baseUsd),
        dedicatedIpUsd: round2(dedicatedIpUsd),
        monthlyUsd,
        annualUsd: round2(monthlyUsd * 12),
        effectivePer1000Usd: round2(monthlyUsd / (emails / 1000)),
        logRetentionDays: p.logRetentionDays,
        planLabel,
        freeTierNote: p.freeTierNote,
        bestFor: p.bestFor,
      };
    })
    .sort((a, b) => a.monthlyUsd - b.monthlyUsd);

  const lowest = rows[0]?.monthlyUsd ?? 0;
  return {
    datasetVersion: DATASET_VERSION,
    monthlyEmails: emails,
    includeDedicatedIp: Boolean(includeDedicatedIp),
    rankings: rows.map((r, i) => ({
      rank: i + 1,
      ...r,
      annualDeltaVsLowestUsd: round2((r.monthlyUsd - lowest) * 12),
    })),
    sourceUrl: "https://mailbillchart.com/calculators",
  };
}

function tierPrice(tier, level, cycle) {
  if (level === "entry") {
    return cycle === "annual" ? tier.entryAnnualMonthlyUsd : tier.entryMonthlyUsd;
  }
  return cycle === "annual" ? tier.proAnnualMonthlyUsd : tier.proMonthlyUsd;
}

function tierCap(tier, level) {
  return level === "entry" ? tier.entryEmailCap : tier.proEmailCap;
}

export function calculateMarketingProviderBill(provider, input) {
  const activeSubs = Math.max(100, Math.round(Number(input.subscribers) || 10000));
  const campaigns = Math.max(1, Math.min(60, Number(input.campaignsPerMonth) || 4));
  const monthlyEmails = Math.round(activeSubs * campaigns);
  const smsCount = Math.max(0, Math.round(Number(input.smsPerMonth) || 0));
  const unsubRatio = Math.max(0, Math.min(500, Number(input.unsubscribedPct) || 0)) / 100;
  const billingCycle = input.billingCycle === "monthly" ? "monthly" : "annual";
  let effectiveLevel = input.planLevel === "pro" ? "pro" : "entry";

  const inflatesForUnsubs = provider.unsubscribedContactRule === "billed" && unsubRatio > 0;
  const effectiveContacts = inflatesForUnsubs
    ? Math.round(activeSubs * (1 + unsubRatio))
    : activeSubs;

  // Send-volume tiered model (Brevo)
  if (provider.pricingModel === "send_volume_tiered" && provider.sendVolumeTiers?.length) {
    const sortedVols = [...provider.sendVolumeTiers].sort((a, b) => a.monthlyEmails - b.monthlyEmails);
    const applyDiscount = (usd) =>
      billingCycle === "annual"
        ? round2(usd * (1 - provider.annualDiscountPct / 100))
        : usd;

    const matchStarter =
      effectiveLevel === "entry"
        ? sortedVols.find(
            (v) =>
              v.starterMonthlyUsd !== null &&
              v.monthlyEmails >= monthlyEmails &&
              (v.maxContactsStarter ?? 0) >= activeSubs
          )
        : null;
    const matchStandard =
      sortedVols.find((v) => v.monthlyEmails >= monthlyEmails && v.maxContactsStandard >= activeSubs) ||
      sortedVols[sortedVols.length - 1];

    if (activeSubs > matchStandard.maxContactsStandard) {
      return {
        slug: provider.slug,
        name: provider.name,
        available: false,
        unavailableReason: `Requires custom Enterprise quote above ${matchStandard.maxContactsStandard.toLocaleString("en-US")} contacts`,
        matchedPlanName: "Enterprise (Custom Quote)",
        effectiveBillableContacts: activeSubs,
        monthlyEmailsRequested: monthlyEmails,
        totalMonthlyUsd: 0,
        totalAnnualUsd: 0,
        unsubscribedTaxTriggered: false,
        trapAlert: `Self-serve cap ends at ${matchStandard.maxContactsStandard.toLocaleString("en-US")} contacts`,
      };
    }

    const useStandard = effectiveLevel === "pro" || !matchStarter;
    const picked = useStandard ? matchStandard : matchStarter;
    const rawMonthly = useStandard
      ? picked.standardMonthlyUsd
      : (picked.starterMonthlyUsd ?? picked.standardMonthlyUsd);
    const overMaxEmails = monthlyEmails > picked.monthlyEmails;
    const overageUsd = overMaxEmails ? round2(((monthlyEmails - picked.monthlyEmails) / 1000) * 1.5) : 0;
    const smsMonthlyUsd =
      smsCount > 0 && provider.smsAddon?.perSmsUsUsd ? round2(smsCount * provider.smsAddon.perSmsUsUsd) : 0;
    const baseMonthlyUsd = applyDiscount(rawMonthly);
    const totalMonthlyUsd = round2(baseMonthlyUsd + overageUsd + smsMonthlyUsd);

    return {
      slug: provider.slug,
      name: provider.name,
      available: true,
      unavailableReason: null,
      matchedPlanName: `${useStandard ? provider.proPlanName : provider.entryPlanName} (${(picked.monthlyEmails / 1000).toLocaleString("en-US")}k emails)`,
      effectiveBillableContacts: activeSubs,
      monthlyEmailsRequested: monthlyEmails,
      baseMonthlyUsd,
      overageUsd,
      smsMonthlyUsd,
      totalMonthlyUsd,
      totalAnnualUsd: round2(totalMonthlyUsd * 12),
      unsubscribedTaxTriggered: false,
      trapAlert: overMaxEmails ? `Exceeds ${(picked.monthlyEmails / 1000).toLocaleString("en-US")}k send bucket` : null,
    };
  }

  // Standard contact-tiered / flat-rate model
  const baseBracketTier =
    provider.tiers.find((t) => t.bracket >= activeSubs) || provider.tiers[provider.tiers.length - 1];
  const uninflatedPrice = tierPrice(baseBracketTier, effectiveLevel, billingCycle);

  if (smsCount > 0 && provider.smsAddon?.available && provider.smsAddon?.requiresProTier && effectiveLevel === "entry") {
    effectiveLevel = "pro";
  }

  let matchedTier =
    provider.tiers.find((t) => t.bracket >= effectiveContacts) ||
    provider.tiers[provider.tiers.length - 1];
  let priceForTier = tierPrice(matchedTier, effectiveLevel, billingCycle);
  if (priceForTier === null && effectiveLevel === "entry") {
    const proFallback = tierPrice(matchedTier, "pro", billingCycle);
    if (proFallback !== null) {
      effectiveLevel = "pro";
      priceForTier = proFallback;
    }
  }

  const exceedsSelfServe =
    provider.pricingModel !== "flat_rate" && effectiveContacts > matchedTier.bracket;
  if (priceForTier === null || exceedsSelfServe) {
    return {
      slug: provider.slug,
      name: provider.name,
      available: false,
      unavailableReason: `Requires custom Enterprise quote above ${matchedTier.bracket.toLocaleString("en-US")} contacts`,
      matchedPlanName: "Enterprise (Custom Quote)",
      effectiveBillableContacts: effectiveContacts,
      monthlyEmailsRequested: monthlyEmails,
      totalMonthlyUsd: 0,
      totalAnnualUsd: 0,
      unsubscribedTaxTriggered: inflatesForUnsubs,
      trapAlert: `Self-serve cap ends at ${matchedTier.bracket.toLocaleString("en-US")} contacts`,
    };
  }

  let emailCap = tierCap(matchedTier, effectiveLevel);
  let overageUsd = 0;
  let trapAlert = null;

  if (emailCap !== null && monthlyEmails > emailCap) {
    if (provider.overagePolicy?.type === "auto_upgrade") {
      const higher = provider.tiers.find((t) => {
        const cap = tierCap(t, effectiveLevel);
        const p = tierPrice(t, effectiveLevel, billingCycle);
        return p !== null && (cap === null || cap >= monthlyEmails);
      });
      if (higher && higher.bracket > matchedTier.bracket) {
        matchedTier = higher;
        priceForTier = tierPrice(matchedTier, effectiveLevel, billingCycle) ?? priceForTier;
        emailCap = tierCap(matchedTier, effectiveLevel);
        trapAlert = `Auto-upgraded tier for ${(monthlyEmails / 1000).toLocaleString("en-US")}k sends/mo`;
      }
    } else if (
      provider.overagePolicy?.type === "per_1000" &&
      provider.overagePolicy?.overagePer1000Usd !== null
    ) {
      overageUsd = round2(((monthlyEmails - emailCap) / 1000) * provider.overagePolicy.overagePer1000Usd);
      trapAlert = `+$${overageUsd.toFixed(0)}/mo send overage fee`;
    }
  }

  let smsMonthlyUsd = 0;
  if (smsCount > 0 && provider.smsAddon?.available && provider.smsAddon?.perSmsUsUsd) {
    const includedSms = effectiveLevel === "pro" ? provider.smsAddon.includedMonthlySmsOnPro : 0;
    smsMonthlyUsd = round2(Math.max(0, smsCount - includedSms) * provider.smsAddon.perSmsUsUsd);
  }

  const totalMonthlyUsd = round2(priceForTier + overageUsd + smsMonthlyUsd);
  const unsubscribedTaxTriggered =
    inflatesForUnsubs && uninflatedPrice !== null && priceForTier > uninflatedPrice;
  if (unsubscribedTaxTriggered && !trapAlert) {
    trapAlert = `Billed unsubscribed contacts pushed tier to ${matchedTier.bracket.toLocaleString("en-US")}`;
  }

  return {
    slug: provider.slug,
    name: provider.name,
    available: true,
    unavailableReason: null,
    matchedPlanName: effectiveLevel === "pro" ? provider.proPlanName : provider.entryPlanName,
    matchedBracket: matchedTier.bracket,
    effectiveBillableContacts: effectiveContacts,
    monthlyEmailsRequested: monthlyEmails,
    baseMonthlyUsd: round2(priceForTier),
    overageUsd,
    smsMonthlyUsd,
    totalMonthlyUsd,
    totalAnnualUsd: round2(totalMonthlyUsd * 12),
    unsubscribedTaxTriggered,
    trapAlert,
  };
}

export function compareEmailMarketing({
  subscribers = 10000,
  campaignsPerMonth = 4,
  billingCycle = "annual",
  planLevel = "entry",
  unsubscribedPct = 20,
  smsPerMonth = 0,
}) {
  const input = { subscribers, campaignsPerMonth, billingCycle, planLevel, unsubscribedPct, smsPerMonth };
  const all = MARKETING_PROVIDERS.map((p) => calculateMarketingProviderBill(p, input));
  const available = all.filter((r) => r.available).sort((a, b) => a.totalMonthlyUsd - b.totalMonthlyUsd);
  const unavailable = all.filter((r) => !r.available);

  return {
    datasetVersion: DATASET_VERSION,
    input,
    rankings: available.map((r, i) => ({ rank: i + 1, ...r })),
    enterpriseOnly: unavailable,
    sourceUrl: "https://mailbillchart.com/",
  };
}

export function calculateNewsletterMonetization({
  totalSubscribers = 15000,
  paidSubscribers = 300,
  monthlySubPriceUsd = 10,
  annualBilling = true,
}) {
  const paidSubs = Math.max(0, Math.round(Number(paidSubscribers) || 0));
  const price = Math.max(1, Number(monthlySubPriceUsd) || 10);
  const grossMrrUsd = round2(paidSubs * price);

  const stripePct = SUBSTACK_MODEL.stripeFeePct + SUBSTACK_MODEL.stripeRecurringPct;
  const stripeFee = paidSubs > 0 ? round2(grossMrrUsd * stripePct + paidSubs * SUBSTACK_MODEL.stripeFixedUsd) : 0;

  const billingCycle = annualBilling ? "annual" : "monthly";
  const getSaas = (slug, fallback) => {
    const p = MARKETING_PROVIDERS.find((x) => x.slug === slug);
    if (!p) return fallback;
    const b = calculateMarketingProviderBill(p, {
      subscribers: totalSubscribers,
      campaignsPerMonth: 4,
      billingCycle,
      planLevel: "entry",
      unsubscribedPct: 0,
      smsPerMonth: 0,
    });
    return b.available ? b.totalMonthlyUsd : fallback;
  };

  const substackPlatformFee = round2(grossMrrUsd * SUBSTACK_MODEL.platformFeePct);
  const substackTotal = round2(substackPlatformFee + stripeFee);
  const beehiivSaas = getSaas("beehiiv", 49);
  const beehiivTotal = round2(beehiivSaas + stripeFee);
  const kitSaas = getSaas("kit", 33);
  const kitFee = paidSubs > 0 ? round2(grossMrrUsd * 0.035 + paidSubs * 0.3) : 0;
  const kitTotal = round2(kitSaas + kitFee);
  const systemeSaas = getSaas("systeme-io", 17);
  const systemeTotal = round2(systemeSaas + stripeFee);

  const platforms = [
    { slug: "substack", name: "Substack (10% Cut)", saasMonthlyUsd: 0, totalMonthlyCostUsd: substackTotal, creatorNetMonthlyUsd: round2(Math.max(0, grossMrrUsd - substackTotal)) },
    { slug: "beehiiv", name: "Beehiiv (0% Cut)", saasMonthlyUsd: beehiivSaas, totalMonthlyCostUsd: beehiivTotal, creatorNetMonthlyUsd: round2(Math.max(0, grossMrrUsd - beehiivTotal)) },
    { slug: "kit", name: "Kit Creator (Kit Commerce)", saasMonthlyUsd: kitSaas, totalMonthlyCostUsd: kitTotal, creatorNetMonthlyUsd: round2(Math.max(0, grossMrrUsd - kitTotal)) },
    { slug: "systeme-io", name: "Systeme.io (0% Cut)", saasMonthlyUsd: systemeSaas, totalMonthlyCostUsd: systemeTotal, creatorNetMonthlyUsd: round2(Math.max(0, grossMrrUsd - systemeTotal)) },
  ].sort((a, b) => a.totalMonthlyCostUsd - b.totalMonthlyCostUsd);

  return {
    datasetVersion: DATASET_VERSION,
    grossMrrUsd,
    substackBreakEvenMrrBeehiivUsd: round2(beehiivSaas / 0.1),
    substackBreakEvenMrrKitUsd: round2(kitSaas / 0.1),
    platforms,
    sourceUrl: "https://mailbillchart.com/calculators",
  };
}

export function listEmailProviders() {
  return {
    datasetVersion: DATASET_VERSION,
    transactionalCount: TRANSACTIONAL_PROVIDERS.length,
    marketingCount: MARKETING_PROVIDERS.length,
    transactionalProviders: TRANSACTIONAL_PROVIDERS.map((p) => ({
      slug: p.slug,
      name: p.name,
      model: p.model,
      baseMonthlyUsd: p.baseMonthlyUsd,
      ratePer1000EmailsUsd: p.ratePer1000EmailsUsd,
      dedicatedIpMonthlyUsd: p.dedicatedIpMonthlyUsd,
      freeTierNote: p.freeTierNote,
    })),
    marketingProviders: MARKETING_PROVIDERS.map((p) => ({
      slug: p.slug,
      name: p.name,
      pricingModel: p.pricingModel,
      unsubscribedContactRule: p.unsubscribedContactRule,
      entryPlanName: p.entryPlanName,
      proPlanName: p.proPlanName,
    })),
    sourceUrl: "https://mailbillchart.com/providers",
  };
}
