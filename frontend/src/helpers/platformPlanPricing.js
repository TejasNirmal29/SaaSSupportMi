export const isPlatformCustomPlan = (plan) => plan?.code?.toUpperCase() === "CUSTOMIZE";
export const requiresPlatformManagement = (plan) => isPlatformCustomPlan(plan) || plan?.isPublic === false;

export function planPriceFor(plan, currency, interval) {
  return (plan?.prices ?? []).find(
    (price) => price.currency === currency && price.billingInterval === interval,
  );
}

export function hasPlatformPlanPrice(plan, currency, interval) {
  if (isPlatformCustomPlan(plan)) return true;
  const price = planPriceFor(plan, currency, interval);
  return Boolean(price && Number(price.amount) > 0);
}

export function formatPlanAmount(amount, currency) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency, maximumFractionDigits: currency === "JPY" ? 0 : 2,
  }).format(Number(amount));
}

export function platformPlanOptions(plans, { currency = "INR", interval = "monthly", currentCode } = {}) {
  return plans
    .filter((plan) => plan.isActive !== false &&
      (plan.isPublic !== false || isPlatformCustomPlan(plan) || plan.code === currentCode))
    .map((plan) => {
      if (isPlatformCustomPlan(plan)) return { value: plan.code, label: `${plan.name} (${plan.code}) · Platform managed` };
      const price = planPriceFor(plan, currency, interval);
      const prices = ["monthly", "yearly"].map((period) => {
        const entry = planPriceFor(plan, currency, period);
        return entry && Number(entry.amount) > 0
          ? `${formatPlanAmount(entry.amount, currency)} / ${period === "yearly" ? "year" : "month"}`
          : null;
      }).filter(Boolean);
      return {
        value: plan.code,
        label: `${plan.name} (${plan.code}) · ${prices.join(" · ") || `No ${currency} prices`}`,
        disabled: !price || Number(price.amount) <= 0,
      };
    });
}

export function platformProvisioningOptions(plans, currency, currentCode) {
  return platformPlanOptions(plans, { currency, currentCode }).map((option) => {
    const plan = plans.find((entry) => entry.code === option.value);
    const available = ["monthly", "yearly"].some((period) => hasPlatformPlanPrice(plan, currency, period));
    const priceDescription = isPlatformCustomPlan(plan) ? "Custom validity · No checkout" : ["monthly", "yearly"]
      .map((period) => {
        const price = planPriceFor(plan, currency, period);
        return `${period === "monthly" ? "Monthly" : "Yearly"} ${price && Number(price.amount) > 0
          ? formatPlanAmount(price.amount, currency) : "unavailable"}`;
      }).join(" · ");
    return { value: option.value, label: plan.name, priceDescription,
      disabled: !available || (plan.isPublic === false && !isPlatformCustomPlan(plan)) };
  });
}

export function availablePlanPeriods(plan, currency) {
  return ["monthly", "yearly"].filter((period) => hasPlatformPlanPrice(plan, currency, period));
}

export function platformPeriodOptions(plan, currency) {
  return ["monthly", "yearly"].map((period) => {
    const price = planPriceFor(plan, currency, period);
    const duration = period === "monthly" ? "Monthly · 1 month" : "Yearly · 12 months";
    return { value: period, disabled: !hasPlatformPlanPrice(plan, currency, period),
      label: price && Number(price.amount) > 0 ? `${duration} · ${formatPlanAmount(price.amount, currency)}` : duration };
  });
}
