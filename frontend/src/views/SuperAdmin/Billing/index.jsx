import { useEffect, useMemo, useState } from "react";
import { useDispatch } from "react-redux";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { CreditCardOutlined, ReloadOutlined } from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import Constants from "@constants";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import {
  useCancelBillingMutation,
  useGetBillingPlansQuery,
  useGetBillingQuery,
  useGetEnterpriseOffersQuery,
  useStartBillingCheckoutMutation,
  useVerifyBillingCheckoutMutation,
  useVerifyBillingPaymentMethodMutation,
  useRenewBillingMutation,
  useCancelRenewalBillingMutation,
  useChangeBillingPlanMutation,
  useVerifyBillingOperationMutation,
  useVerifyPlanChangePaymentMutation,
  useReconcilePlanChangeMutation,
  useAbortPlanChangeMutation,
  useCancelScheduledBillingPlanMutation,
} from "@redux/api/billingApi";
import {
  useGetPublicPlansQuery,
  useSubmitEnterpriseQuoteMutation,
} from "@redux/api/publicApi";
import { refreshSession } from "@redux/features/auth/slice";

const { Text, Title, Paragraph } = Typography;

function money(value, currency = "INR") {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "JPY" ? 0 : 2,
  }).format(value ?? 0);
}

function date(value) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;
}

async function loadRazorpayCheckout() {
  if (window.Razorpay) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () =>
      reject(new Error("Razorpay checkout could not be loaded."));
    document.body.appendChild(script);
  });
}

function getPlanFeatureRows(plan) {
  const storage =
    plan.storageMb == null
      ? "Custom secure storage"
      : `${plan.storageMb >= 1024 ? `${plan.storageMb / 1024} GB` : `${plan.storageMb} MB`} secure storage`;
  return [
    [
      `${plan.maxAgents == null ? "Unlimited" : `Up to ${plan.maxAgents}`} users`,
      true,
    ],
    [
      `${plan.maxOrgAdmins == null ? "Customized" : plan.maxOrgAdmins} super admins`,
      true,
    ],
    [
      `${plan.maxTicketsMonth == null ? "Unlimited" : plan.maxTicketsMonth} tickets per month`,
      true,
    ],
    [
      `${plan.maxContacts == null ? "Unlimited" : `Up to ${plan.maxContacts}`} customers`,
      true,
    ],
    [storage, true],
    ["Multi-branch management", plan.featureMultiBranch],
    ["Service ticketing", plan.featureTicketing],
    ["Technician assignment", plan.featureAssignAgents],
    [
      plan.code === "BASIC"
        ? "Basic reports"
        : plan.code === "ENTERPRISE"
          ? "Performance and smart reports"
          : "Performance and basic reports",
      plan.featureReports,
    ],
    ["Email notifications", plan.featureEmailNotifications],
    ["Role-based access", plan.featureRbac],
    ["MFA security", plan.featureMfa],
    ["Audit logs", plan.featureAuditLogs],
    ["SLA management", plan.featureSla],
    ["Live chat", plan.featureLiveChat],
  ];
}

export default function BillingPage() {
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();
  const notify = useNotifier();
  const {
    data: billingResponse,
    isLoading: loadingBilling,
    refetch,
  } = useGetBillingQuery();
  console.log("billingResponse", billingResponse);
  
  const { data: plansResponse, isLoading: loadingPlans } =
    useGetBillingPlansQuery();

  console.log("plansResponse", plansResponse);
  
  const { data: publicPlansResponse } = useGetPublicPlansQuery();
  const { data: enterpriseOfferResponse } = useGetEnterpriseOffersQuery();
  const [startCheckout, { isLoading: starting }] =
    useStartBillingCheckoutMutation();
  const [verifyCheckout] = useVerifyBillingCheckoutMutation();
  const [verifyPaymentMethod] = useVerifyBillingPaymentMethodMutation();
  const [cancelBilling, { isLoading: cancelling }] = useCancelBillingMutation();
  const [renewBilling, { isLoading: renewing }] = useRenewBillingMutation();
  const [cancelRenewalBilling, { isLoading: cancellingRenewal }] =
    useCancelRenewalBillingMutation();
  const [changePlan, { isLoading: changingPlan }] =
    useChangeBillingPlanMutation();
  const [verifyOperation] = useVerifyBillingOperationMutation();
  const [verifyPlanPayment] = useVerifyPlanChangePaymentMutation();
  const [reconcilePlanChange, { isLoading: reconcilingUpgrade }] =
    useReconcilePlanChangeMutation();
  const [abortPlanChange, { isLoading: abortingUpgrade }] =
    useAbortPlanChangeMutation();
  const [cancelScheduled, { isLoading: cancellingScheduled }] =
    useCancelScheduledBillingPlanMutation();
  const [submitEnterpriseQuote, { isLoading: submittingQuote }] =
    useSubmitEnterpriseQuoteMutation();
  const [selectedPlan, setSelectedPlan] = useState("");
  const [billingInterval, setBillingInterval] = useState("monthly");
  const requestedPlan = searchParams.get("plan");
  const requestedInterval = searchParams.get("interval");

  useEffect(() => {
    if (requestedInterval === "monthly" || requestedInterval === "yearly") {
      setBillingInterval(requestedInterval);
    }
    if (requestedPlan) setSelectedPlan(requestedPlan);
  }, [requestedInterval, requestedPlan]);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [renewConfirmOpen, setRenewConfirmOpen] = useState(false);
  const [cancelRenewConfirmOpen, setCancelRenewConfirmOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [checkoutReview, setCheckoutReview] = useState(null);
  const [switchToRenewal, setSwitchToRenewal] = useState(null);
  const [quoteForm] = Form.useForm();
  const billing = billingResponse?.data;
  const plans = useMemo(() => plansResponse?.data ?? [], [plansResponse]);
  const enterpriseOffers = useMemo(
    () => enterpriseOfferResponse?.data ?? [],
    [enterpriseOfferResponse],
  );
  const enterpriseCatalogPlan = useMemo(
    () => publicPlansResponse?.data?.find((plan) => plan.code === "ENTERPRISE"),
    [publicPlansResponse],
  );
  const current = billing?.subscription;
  const currency = current?.currency ?? "INR";
  const enterpriseCatalogPrice = enterpriseCatalogPlan?.prices?.find(
    (price) =>
      price.currency === currency && price.billingInterval === billingInterval,
  );
  const renewalOperation = billing?.operations?.find(
    (operation) => operation.operation === "renewal",
  );
  const renewalScheduled =
    renewalOperation?.status === "authorized" &&
    renewalOperation.startAt &&
    new Date(renewalOperation.startAt) > new Date();
  const renewalNeedsReconciliation =
    renewalOperation?.status === "reconciliation_required";
  const pendingUpgrade = billing?.operations?.find(
    (operation) =>
      operation.operation === "upgrade_now" &&
      [
        "pending",
        "payment_captured",
        "authorized",
        "reconciliation_required",
      ].includes(operation.status),
  );
  const scheduledPlanChange = billing?.operations?.find(
    (operation) =>
      operation.operation === "scheduled_plan_change" &&
      [
        "creating",
        "pending",
        "authorized",
        "payment_captured",
        "reconciliation_required",
      ].includes(operation.status),
  );
  const isActive =
    current &&
    ["active", "authenticated", "trialing", "pending", "halted"].includes(
      current.status,
    ) &&
    (!current.currentEnd || new Date(current.currentEnd) > new Date());
  const isCurrentTrial = Boolean(
    current?.trialEndsAt && new Date(current.trialEndsAt) > new Date(),
  );
  const isCancelledTrial =
    current?.status === "cancelled" &&
    current.trialEndsAt &&
    new Date(current.trialEndsAt) > new Date();
  const isCancelledBeforeFirstCycle =
    current?.status === "cancelled" &&
    current.currentStart &&
    new Date(current.currentStart) > new Date() &&
    current.currentEnd &&
    new Date(current.currentEnd) > new Date();
  const hasCurrentAccess = Boolean(
    isActive || isCancelledTrial || isCancelledBeforeFirstCycle,
  );
  // A subscription can remain in the database while its trial/access window
  // is transitioning. Keep it on the plan-change path so a Basic-trial
  // organization never gets sent through the new-subscription flow.
  const hasSubscription = Boolean(current);
  const isLocalBasicTrial = current?.razorpaySubscriptionId?.startsWith("trial_");
  const isLocalTrialEnded = isLocalBasicTrial && !isCurrentTrial;
  const isComplimentaryPlan = current?.paymentMethod === "complimentary" || !current?.razorpaySubscriptionId;
  const needsNewCheckout = isComplimentaryPlan || isLocalTrialEnded;
  const currentPlanSortOrder =
    current?.plan?.sortOrder ?? billing?.assignedPlan?.sortOrder;
  const currentPlanId = current?.plan?.id ?? billing?.assignedPlan?.id;
  const hasCurrentPlanRank = Number.isFinite(Number(currentPlanSortOrder));
  const upgradePlans = plans;
  const authenticatedFutureStart =
    current?.status === "authenticated" &&
    current.currentStart &&
    new Date(current.currentStart) > new Date();
  const accessEndDate = current?.trialEndsAt ?? current?.currentEnd;
  const daysUntilAccessEnds = accessEndDate
    ? Math.ceil((new Date(accessEndDate).getTime() - Date.now()) / 86400000)
    : null;
  const showUpgradeReminder =
    hasCurrentAccess &&
    daysUntilAccessEnds !== null &&
    daysUntilAccessEnds >= 0 &&
    daysUntilAccessEnds <= 10 &&
    !scheduledPlanChange &&
    !pendingUpgrade;

  const refreshPlanContext = async () => {
    await Promise.all([dispatch(refreshSession()), refetch()]);
  };

  const beginCheckout = async (plan) => {
    setSelectedPlan(plan.code);
    try {
      await loadRazorpayCheckout();
      const response = await startCheckout({
        planCode: plan.code,
        currency,
        billingInterval,
      }).unwrap();
      const checkout = response?.data;
      if (!checkout?.subscriptionId || !checkout?.keyId)
        throw new Error("Checkout details were incomplete.");
      const modal = new window.Razorpay({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: "SupportMi",
        description: `${money(checkout.plan.taxableAmount, checkout.plan.currency)} plan price${checkout.plan.taxRateBps ? ` + GST ${money(checkout.plan.taxAmount, checkout.plan.currency)}` : ""} = ${money(checkout.plan.grossAmount, checkout.plan.currency)} recurring / ${billingInterval === "yearly" ? "year" : "month"}${checkout.trialDays ? ` • ${checkout.trialDays}-day trial` : ""}. Razorpay may show a separate mandate verification amount.`,
        prefill: checkout.prefill,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            await verifyCheckout({
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySubscriptionId: payment.razorpay_subscription_id,
              razorpaySignature: payment.razorpay_signature,
            }).unwrap();
            notify("success", {
              message: "Subscription activated",
              description: `Your ${checkout.plan.name} plan is now linked to this workspace.`,
            });
            await refreshPlanContext();
          } catch (error) {
            notify("error", {
              message: "Could not confirm subscription",
              description: Helpers.errorHandler(error),
            });
          }
        },
        modal: { ondismiss: () => setSelectedPlan("") },
      });
      modal.on("payment.failed", (event) =>
        notify("error", {
          message: "Payment authorization failed",
          description: event?.error?.description || "Please retry checkout.",
        }),
      );
      modal.open();
    } catch (error) {
      setSelectedPlan("");
      notify("error", {
        message: "Could not start checkout",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const openReplacementAuthorization = (checkout) => {
    if (!checkout?.subscriptionId || !checkout?.keyId)
      throw new Error("Replacement authorization details were incomplete.");
    const subscriptionModal = new window.Razorpay({
      key: checkout.keyId,
      subscription_id: checkout.subscriptionId,
      name: "SupportMi",
      description: `${checkout.plan.name}: recurring billing of ${money(checkout.recurringGrossAmount, checkout.currency)} / ${checkout.billingInterval === "yearly" ? "year" : "month"} begins ${date(checkout.effectiveAt)}. Your ${checkout.fullTermCharge ? "full first-period payment" : "prorated payment"} is already captured; authorize the replacement mandate to finish the upgrade.`,
      prefill: checkout.prefill,
      theme: { color: "#701a40" },
      handler: async () => {
        try {
          const result = await reconcilePlanChange({
            operationId: checkout.operationId,
          }).unwrap();
          if (result?.data?.status !== "completed")
            throw new Error(
              "Razorpay is still confirming the replacement mandate. Check payment status from Billing.",
            );
          notify("success", {
            message: `Upgraded to ${result?.data?.planName ?? checkout.plan.name}`,
            description: `${money(checkout.amountToday, checkout.currency)} was collected today. ${checkout.plan.name} access starts now; recurring billing begins ${date(checkout.effectiveAt)}.`,
          });
          await refreshPlanContext();
        } catch (error) {
          notify("warning", {
            message: "Upgrade confirmation is pending",
            description: `Your ${checkout.fullTermCharge ? "full first-period payment" : "prorated payment"} is already captured. Refresh Billing and continue this same authorization; do not pay again. ${Helpers.errorHandler(error)}`,
          });
        } finally {
          setSelectedPlan("");
        }
      },
      modal: {
        ondismiss: () => {
          setSelectedPlan("");
          notify("info", {
            message: "Replacement authorization is still needed",
            description: `Your ${checkout.fullTermCharge ? "full first-period payment" : "prorated payment"} is captured. Resume this same upgrade from Billing to authorize the recurring plan; do not pay again.`,
          });
        },
      },
    });
    subscriptionModal.on("payment.failed", (event) =>
      notify("error", {
        message: "Replacement authorization failed",
        description:
          event?.error?.description ||
          `Your ${checkout.fullTermCharge ? "full first-period payment" : "prorated payment"} is captured. Resume this same upgrade from Billing to authorize the replacement mandate.`,
      }),
    );
    subscriptionModal.open();
  };

  const beginOperationCheckout = async (
    plan,
    mode = "renewal",
    operation = "plan-change",
    preparedCheckout = null,
  ) => {
    setSelectedPlan(plan?.code ?? operation);
    try {
      await loadRazorpayCheckout();
      const selectedCurrency = plan?.currency ?? currency;
      const selectedBillingInterval = plan?.billingInterval ?? billingInterval;
      const response = preparedCheckout
        ? null
        : operation === "renewal"
          ? await renewBilling().unwrap()
          : await changePlan({
              planCode: plan.code,
              currency: selectedCurrency,
              billingInterval: selectedBillingInterval,
              mode,
              ...(plan?.offerId ? { offerId: plan.offerId } : {}),
            }).unwrap();
      const checkout = preparedCheckout ?? response?.data;
      if (
        mode === "now" &&
        checkout?.singleCheckoutUpgrade &&
        checkout?.subscriptionId &&
        checkout?.keyId
      ) {
        if (operation === "plan-change" && !preparedCheckout) {
          setCheckoutReview({ checkout, plan, mode, operation });
          return;
        }
        const subscriptionModal = new window.Razorpay({
          key: checkout.keyId,
          subscription_id: checkout.subscriptionId,
          name: "SupportMi",
          description: `${checkout.plan.name} upgrade: ${money(checkout.baseAmountToday, checkout.currency)} base + ${money(checkout.taxAmountToday, checkout.currency)} GST = ${money(checkout.amountToday, checkout.currency)} ${checkout.fullTermCharge ? "for the first full plan period" : "prorated today"}. ${checkout.trialProration ? "The upgraded plan starts immediately after checkout; recurring billing begins when the trial ends." : `Access starts after checkout; recurring billing of ${money(checkout.recurringGrossAmount, checkout.currency)} begins ${date(checkout.effectiveAt)}.`}`,
          prefill: checkout.prefill,
          theme: { color: "#701a40" },
          handler: async (authorization) => {
            try {
              const verified = await verifyPlanPayment({
                operationId: checkout.operationId,
                razorpaySubscriptionId: authorization.razorpay_subscription_id,
                razorpaySubscriptionPaymentId:
                  authorization.razorpay_payment_id,
                razorpaySubscriptionSignature: authorization.razorpay_signature,
              }).unwrap();
              notify("success", {
                message: `Upgraded to ${verified?.data?.planName ?? checkout.plan.name}`,
                description: `${money(checkout.amountToday, checkout.currency)} was collected ${checkout.fullTermCharge ? "for the first full plan period" : "as the prorated charge"}. ${checkout.plan.name} access starts now; recurring billing of ${money(checkout.recurringGrossAmount, checkout.currency)} begins ${date(checkout.effectiveAt)}.`,
              });
              await refreshPlanContext();
            } catch (error) {
              try {
                const reconciled = await reconcilePlanChange({
                  operationId: checkout.operationId,
                }).unwrap();
                notify("success", {
                  message: `Upgraded to ${reconciled?.data?.planName ?? checkout.plan.name}`,
                  description: `Razorpay confirmed the upfront ${checkout.fullTermCharge ? "full-period charge" : "prorated charge"} and subscription authorization.`,
                });
                await refreshPlanContext();
              } catch (reconcileError) {
                notify("warning", {
                  message: "Upgrade confirmation is pending",
                  description: `Do not pay again. Refresh Billing and check payment status; Razorpay may still be confirming the upfront charge. ${Helpers.errorHandler(reconcileError || error)}`,
                });
              }
            }
          },
          modal: {
            ondismiss: () => {
              setSelectedPlan("");
              notify("info", {
                message: "Upgrade not completed",
                description:
                  "Your current plan remains unchanged until Razorpay confirms the upfront charge and subscription authorization.",
              });
            },
          },
        });
        subscriptionModal.on("payment.failed", (event) =>
          notify("error", {
            message: "Upgrade payment failed",
            description:
              event?.error?.description ||
              "Your current plan remains unchanged.",
          }),
        );
        subscriptionModal.open();
        return;
      }
      if (
        mode === "now" &&
        checkout?.singlePaymentUpgrade &&
        checkout?.orderId &&
        checkout?.keyId
      ) {
        if (operation === "plan-change" && !preparedCheckout) {
          setCheckoutReview({ checkout, plan, mode, operation });
          return;
        }
        if (checkout.paymentCaptured) {
          if (
            checkout.replacementAuthorizationRequired &&
            checkout.subscriptionId
          ) {
            openReplacementAuthorization({
              ...checkout,
              operationId: checkout.operationId,
              effectiveAt: checkout.effectiveAt ?? checkout.startAt,
              plan: checkout.plan ?? plan,
            });
            return;
          }
          const result = await reconcilePlanChange({
            operationId: checkout.operationId,
          }).unwrap();
          notify("success", {
            message: `Upgraded to ${result?.data?.planName ?? checkout.plan.name}`,
            description: `${money(result?.data?.amountPaid ?? checkout.amountToday, checkout.currency)} was collected today. Your authorized renewal now starts ${date(checkout.effectiveAt)} at ${money(checkout.recurringGrossAmount, checkout.currency)} per ${checkout.billingInterval === "yearly" ? "year" : "month"}.`,
          });
          await refreshPlanContext();
          return;
        }
        const orderModal = new window.Razorpay({
          key: checkout.keyId,
          order_id: checkout.orderId,
          name: "SupportMi",
          description: `${money(checkout.baseAmountToday, checkout.currency)} base + ${money(checkout.taxAmountToday, checkout.currency)} GST = ${money(checkout.amountToday, checkout.currency)} due today. Your existing authorized renewal will move to ${checkout.plan.name}; no second authorization checkout is needed.`,
          prefill: checkout.prefill,
          theme: { color: "#701a40" },
          handler: async (payment) => {
            try {
              const verified = await verifyPlanPayment({
                operationId: checkout.operationId,
                razorpayPaymentId: payment.razorpay_payment_id,
                razorpayOrderId: payment.razorpay_order_id,
                razorpaySignature: payment.razorpay_signature,
              }).unwrap();
              if (
                verified?.data?.replacementAuthorizationRequired &&
                verified?.data?.subscriptionId
              ) {
                openReplacementAuthorization({
                  ...checkout,
                  ...verified.data,
                  operationId: checkout.operationId,
                  plan: checkout.plan,
                  effectiveAt: verified.data.startAt ?? checkout.effectiveAt,
                });
                return;
              }
              notify("success", {
                message: `Upgraded to ${verified?.data?.planName ?? checkout.plan.name}`,
                description: `${money(verified?.data?.amountPaid ?? checkout.amountToday, checkout.currency)} was collected today. Your existing authorized renewal now starts ${date(checkout.effectiveAt)} at ${money(checkout.recurringGrossAmount, checkout.currency)} per ${checkout.billingInterval === "yearly" ? "year" : "month"}.`,
              });
              await refreshPlanContext();
            } catch (error) {
              try {
                const reconciled = await reconcilePlanChange({
                  operationId: checkout.operationId,
                }).unwrap();
                notify("success", {
                  message: `Upgraded to ${reconciled?.data?.planName ?? checkout.plan.name}`,
                  description:
                    "Razorpay confirmed the payment and updated your existing renewal.",
                });
                await refreshPlanContext();
              } catch (reconcileError) {
                notify("warning", {
                  message: "Payment confirmation is pending",
                  description: `Do not pay again. Refresh Billing and use Check payment status to finish this upgrade. ${Helpers.errorHandler(reconcileError || error)}`,
                });
              }
            }
          },
          modal: { ondismiss: () => setSelectedPlan("") },
        });
        orderModal.on("payment.failed", (event) =>
          notify("error", {
            message: "Upgrade payment failed",
            description:
              event?.error?.description ||
              "Your current plan and authorized renewal remain unchanged.",
          }),
        );
        orderModal.open();
        return;
      }
      if (mode === "now" && checkout?.inPlace) {
        notify("success", {
          message: `Upgraded to ${checkout.plan?.name ?? plan?.name ?? "your new plan"}`,
          description: `Razorpay updated your existing subscription and processed the prorated adjustment of ${money(checkout.amountToday, checkout.currency)}. Future billing is ${money(checkout.recurringGrossAmount, checkout.currency)} per ${checkout.billingInterval === "yearly" ? "year" : "month"}.`,
        });
        await refreshPlanContext();
        return;
      }
      if (
        mode === "now" &&
        checkout?.orderId &&
        checkout?.subscriptionId &&
        checkout?.keyId
      ) {
        if (operation === "plan-change" && !preparedCheckout) {
          setCheckoutReview({ checkout, plan, mode, operation });
          return;
        }
        if (checkout.paymentCaptured) {
          const subscriptionModal = new window.Razorpay({
            key: checkout.keyId,
            subscription_id: checkout.subscriptionId,
            name: "SupportMi",
            description: `${checkout.plan.name}: recurring plan ${money(checkout.recurringPrice, checkout.currency)}${checkout.recurringTax ? ` + GST ${money(checkout.recurringTax, checkout.currency)}` : ""} = ${money(checkout.recurringGrossAmount, checkout.currency)} / ${checkout.billingInterval === "yearly" ? "year" : "month"}. The prorated charge was already paid; authorize the replacement mandate to finish the upgrade.`,
            prefill: checkout.prefill,
            theme: { color: "#701a40" },
            handler: async () => {
              try {
                await reconcilePlanChange({
                  operationId: checkout.operationId,
                }).unwrap();
                notify("success", {
                  message: `Upgraded to ${checkout.plan.name}`,
                  description: `${money(checkout.amountToday, checkout.currency)} was collected today. Recurring billing begins ${date(checkout.effectiveAt)}.`,
                });
                await refreshPlanContext();
              } catch (error) {
                notify("error", {
                  message: "Upgrade confirmation is pending",
                  description: `The payment is captured. Refresh Billing and check payment status before authorizing another checkout. ${Helpers.errorHandler(error)}`,
                });
              }
            },
            modal: {
              ondismiss: () =>
                notify("warning", {
                  message: "Replacement authorization is incomplete",
                  description:
                    "Your prorated payment is already captured. Continue this same upgrade from Billing; do not pay the prorated charge again.",
                }),
            },
          });
          subscriptionModal.on("payment.failed", (event) =>
            notify("error", {
              message: "Replacement authorization failed",
              description:
                event?.error?.description ||
                "Your prorated payment is already captured. Resume this upgrade to authorize the replacement mandate.",
            }),
          );
          subscriptionModal.open();
          return;
        }
        const orderModal = new window.Razorpay({
          key: checkout.keyId,
          order_id: checkout.orderId,
          name: "SupportMi",
          description: `${money(checkout.baseAmountToday, checkout.currency)} base + ${money(checkout.taxAmountToday, checkout.currency)} tax = ${money(checkout.amountToday, checkout.currency)} ${checkout.fullTermCharge ? "for the first full plan period" : "as a prorated charge today"}`,
          prefill: checkout.prefill,
          theme: { color: "#701a40" },
          handler: (prorationPayment) => {
            const subscriptionModal = new window.Razorpay({
              key: checkout.keyId,
              subscription_id: checkout.subscriptionId,
              name: "SupportMi",
              description: `${checkout.plan.name}: plan price ${money(checkout.recurringPrice, checkout.currency)}${checkout.recurringTax ? ` + GST ${money(checkout.recurringTax, checkout.currency)}` : ""} = ${money(checkout.recurringGrossAmount, checkout.currency)} recurring / ${checkout.billingInterval === "yearly" ? "year" : "month"}, starting ${date(checkout.effectiveAt)}. Razorpay may show a separate mandate verification amount.`,
              prefill: checkout.prefill,
              theme: { color: "#701a40" },
              handler: async (authorization) => {
                try {
                  await verifyPlanPayment({
                    operationId: checkout.operationId,
                    razorpayPaymentId: prorationPayment.razorpay_payment_id,
                    razorpayOrderId: prorationPayment.razorpay_order_id,
                    razorpaySignature: prorationPayment.razorpay_signature,
                    razorpaySubscriptionId:
                      authorization.razorpay_subscription_id,
                    razorpaySubscriptionPaymentId:
                      authorization.razorpay_payment_id,
                    razorpaySubscriptionSignature:
                      authorization.razorpay_signature,
                  }).unwrap();
                  notify("success", {
                    message: `Upgraded to ${checkout.plan.name}`,
                    description: `${money(checkout.amountToday, checkout.currency)} was collected ${checkout.fullTermCharge ? "for the first full plan period" : "today"}. ${checkout.plan.name} access starts now; recurring billing of ${money(checkout.recurringGrossAmount, checkout.currency)} begins ${date(checkout.effectiveAt)}.`,
                  });
                  await refreshPlanContext();
                } catch (error) {
                  notify("error", {
                    message: "Upgrade confirmation is pending",
                    description: `The prorated payment may already be captured. Refresh Billing and reconcile before trying again. ${Helpers.errorHandler(error)}`,
                  });
                }
              },
              modal: {
                ondismiss: () =>
                  notify("warning", {
                    message:
                      "Replacement subscription authorization is incomplete",
                    description:
                      "The prorated payment may already be captured. Resume this same upgrade from Billing; do not start another payment.",
                  }),
              },
            });
            subscriptionModal.on("payment.failed", (event) =>
              notify("error", {
                message: "Replacement subscription authorization failed",
                description:
                  event?.error?.description ||
                  "Resume the same upgrade from Billing; the prorated charge may already be captured.",
              }),
            );
            subscriptionModal.open();
          },
          modal: { ondismiss: () => setSelectedPlan("") },
        });
        orderModal.on("payment.failed", (event) =>
          notify("error", {
            message: "Upgrade payment failed",
            description:
              event?.error?.description || "No plan changes were applied.",
          }),
        );
        orderModal.open();
        return;
      }
      if (checkout?.authorized) {
        notify("success", {
          message:
            operation === "renewal"
              ? "Renewal is already authorized"
              : mode === "now"
                ? `${checkout.plan?.name ?? plan?.name ?? "Plan"} upgrade confirmed`
                : "Plan change is already scheduled",
        });
        await refetch();
        return;
      }
      if (!checkout?.keyId)
        throw new Error("Checkout details were incomplete.");
      if (operation === "plan-change" && !preparedCheckout) {
        setCheckoutReview({ checkout, plan, mode, operation });
        return;
      }
      const orderCheckout = Boolean(checkout.orderId);
      const options = {
        key: checkout.keyId,
        ...(orderCheckout
          ? { order_id: checkout.orderId }
          : { subscription_id: checkout.subscriptionId }),
        name: "SupportMi",
        description: orderCheckout
          ? `${money(checkout.baseAmountToday ?? 0, checkout.currency)} base + ${money(checkout.taxAmountToday ?? 0, checkout.currency)} tax = ${money(checkout.amountToday ?? checkout.proratedAmount, checkout.currency)} due today; then ${money(checkout.recurringGrossAmount, checkout.currency)} incl. tax / ${checkout.billingInterval === "yearly" ? "year" : "month"}`
          : `${checkout.plan.name}: recurring charge ${money(checkout.plan.taxableAmount, checkout.currency)}${checkout.plan.taxRateBps ? ` + GST ${money(checkout.plan.taxAmount, checkout.currency)}` : ""} = ${money(checkout.plan.grossAmount, checkout.currency)} / ${checkout.billingInterval === "yearly" ? "year" : "month"}${checkout.startAt ? `, starting ${date(checkout.startAt)}` : ""}. No full plan charge is collected today; Razorpay may show only a separate mandate verification amount.`,
        prefill: checkout.prefill,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            const verified = orderCheckout
              ? await verifyPlanPayment({
                  operationId: checkout.operationId,
                  razorpayPaymentId: payment.razorpay_payment_id,
                  razorpayOrderId: payment.razorpay_order_id,
                  razorpaySignature: payment.razorpay_signature,
                }).unwrap()
              : await verifyOperation({
                  operationId: checkout.operationId,
                  razorpayPaymentId: payment.razorpay_payment_id,
                  razorpaySubscriptionId: payment.razorpay_subscription_id,
                  razorpaySignature: payment.razorpay_signature,
                }).unwrap();
            notify("success", {
              message:
                operation === "renewal"
                  ? "Renewal authorized"
                  : mode === "now"
                    ? "Plan upgraded"
                    : "Plan change scheduled",
              description:
                orderCheckout && verified?.data
                  ? `${money(verified.data.amountPaid, verified.data.currency)} was collected today. The recurring charge is ${money(verified.data.recurringGrossAmount, verified.data.currency)} per ${checkout.billingInterval === "yearly" ? "year" : "month"}.`
                  : undefined,
            });
            await refetch();
          } catch (error) {
            notify("error", {
              message: "Could not verify billing action",
              description: Helpers.errorHandler(error),
            });
          }
        },
        modal: {
          ondismiss: () => {
            setSelectedPlan("");
            if (operation === "plan-change") {
              notify("info", {
                message: "Plan change not scheduled yet",
                description:
                  "Razorpay checkout was closed before authorization. The change is still pending; continue checkout or cancel the change from Billing.",
              });
              void refetch();
            }
          },
        },
      };
      const modal = new window.Razorpay(options);
      modal.on("payment.failed", (event) =>
        notify("error", {
          message: "Payment authorization failed",
          description: event?.error?.description || "Please retry checkout.",
        }),
      );
      modal.open();
    } catch (error) {
      const details = Helpers.errorHandler(error);
      notify(/timeout/i.test(details) ? "warning" : "error", {
        message: /timeout/i.test(details)
          ? "Razorpay is taking longer than expected"
          : "Could not start billing action",
        description: /timeout/i.test(details)
          ? "The request timed out. Refresh Billing before retrying; Razorpay may still be creating the replacement authorization."
          : details,
      });
    } finally {
      setSelectedPlan("");
    }
  };

  const cancel = async () => {
    try {
      const response = await cancelBilling().unwrap();
      const cancellation = response?.data ?? response;
      const accessUntil = date(
        cancellation?.trialAccessUntil ??
          cancellation?.currentEnd ??
          current?.currentEnd ??
          current?.trialEndsAt,
      );
      notify(
        "success",
        cancellation?.cancelledDuringTrial
          ? {
              message: "Trial subscription cancelled",
              description: `The Razorpay mandate is cancelled now. Workspace access continues through ${accessUntil}; no subscription charge will start after the trial.`,
            }
          : cancellation?.cancelledBeforeFirstCycle
            ? {
                message: "Upcoming subscription cancelled",
                description: `The Razorpay mandate was cancelled before recurring billing started. Enterprise access continues through ${accessUntil ?? date(current?.currentStart)}. Any amount already collected for the first plan period is not automatically refunded.`,
              }
            : {
                message: "Auto-renewal cancelled",
                description: `Access continues through ${accessUntil ?? "the end of the current billing period"}. No further renewal will be collected.`,
              },
      );
      setCancelConfirmOpen(false);
      await refetch();
    } catch (error) {
      notify("error", {
        message: "Could not cancel subscription",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const cancelRenewal = async () => {
    try {
      const result = await cancelRenewalBilling().unwrap();
      const accessUntil = date(
        result?.data?.accessUntil ??
          current?.trialEndsAt ??
          current?.currentEnd,
      );
      setCancelRenewConfirmOpen(false);
      notify("success", {
        message: "Scheduled renewal cancelled",
        description: `Your current access continues through ${accessUntil ?? "the current period"}. No new recurring charge will start; you can renew again before then.`,
      });
      await refetch();
    } catch (error) {
      notify("error", {
        message: "Could not cancel renewal",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const updatePaymentMethod = async () => {
    try {
      await loadRazorpayCheckout();
      const checkout = new window.Razorpay({
        key: current?.keyId,
        subscription_id: current?.razorpaySubscriptionId,
        subscription_card_change: 1,
        name: "SupportMi",
        description: `Update payment method for ${current?.plan?.name ?? "your subscription"}`,
        prefill: current?.customer ?? undefined,
        theme: { color: "#701a40" },
        handler: async (payment) => {
          try {
            await verifyPaymentMethod({
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySubscriptionId: payment.razorpay_subscription_id,
              razorpaySignature: payment.razorpay_signature,
            }).unwrap();
            notify("success", { message: "Payment method updated" });
            await refetch();
          } catch (error) {
            notify("error", {
              message: "Could not verify payment method",
              description: Helpers.errorHandler(error),
            });
          }
        },
      });
      checkout.open();
    } catch (error) {
      notify("error", {
        message: "Could not open payment method update",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const openEnterpriseQuote = () => {
    quoteForm.setFieldsValue({
      organizationName: billing?.organizationName ?? "",
      contactName: current?.customer?.name ?? "",
      contactEmail: current?.customer?.email ?? "",
      phone: current?.customer?.phone ?? "",
      requestedUsers: 50,
      requestedAdmins: 5,
      expectedTicketsPerMonth: 1000,
      requestedStorageGb: 100,
    });
    setQuoteOpen(true);
  };

  const submitQuote = async (values) => {
    try {
      await submitEnterpriseQuote({
        ...values,
        billingInterval,
        currency,
      }).unwrap();
      setQuoteOpen(false);
      quoteForm.resetFields();
      notify("success", {
        message: "Enterprise quote requested",
        description:
          "The SupportMi team will contact you with custom pricing and limits.",
      });
    } catch (error) {
      notify("error", {
        message: "Could not request an Enterprise quote",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const cancelPlanChange = async () => {
    try {
      const result = await cancelScheduled().unwrap();
      if (result?.data?.sourceNeedsAuthorization) {
        notify("info", {
          message: "Scheduled replacement cancelled",
          description:
            "Your previous subscription has already been cancelled. Authorize a new subscription in Billing to keep a plan after its current access period ends.",
        });
      } else {
        notify("success", {
          message: "Scheduled plan change cancelled",
          description:
            "Your current subscription will continue through its existing billing period.",
        });
      }
      await refetch();
    } catch (error) {
      notify("error", {
        message: "Could not cancel scheduled change",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const reconcileUpgrade = async (operation) => {
    if (operation.abortRequested) {
      await abortUpgrade(operation);
      return;
    }
    try {
      const result = await reconcilePlanChange({
        operationId: operation.id,
      }).unwrap();
      if (result?.data?.status === "failed" && result?.data?.refunded) {
        notify("info", {
          message: "Upgrade was not applied; payment refunded",
          description:
            "Razorpay confirmed the refund. You can start the upgrade again from Billing.",
        });
      } else {
        notify("success", {
          message: `Upgrade to ${result?.data?.planName ?? operation.planName} confirmed`,
        });
      }
      await refreshPlanContext();
    } catch (error) {
      notify("info", {
        message: "Upgrade is not ready to reconcile",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const abortUpgrade = async (operation) => {
    try {
      const result = await abortPlanChange({
        operationId: operation.id,
      }).unwrap();
      if (result?.data?.status === "refund_pending") {
        notify("info", {
          message: "Upgrade cancelled; refund is processing",
          description:
            "Razorpay has not confirmed the proration refund yet. Refresh or retry reconciliation before starting another plan change.",
        });
      } else {
        notify("success", {
          message: "Upgrade checkout cancelled",
          description: result?.data?.singlePaymentUpgrade
            ? result?.data?.refunded
              ? "The payment was refunded. Your existing authorized renewal remains active."
              : "Your existing authorized renewal remains active; no captured payment needed a refund."
            : result?.data?.refunded
              ? "The replacement subscription was cancelled and the captured proration payment was refunded."
              : "The replacement subscription was cancelled. No captured proration payment needed a refund.",
        });
      }
      await refetch();
    } catch (error) {
      notify("error", {
        message: "Could not cancel upgrade checkout",
        description: Helpers.errorHandler(error),
      });
    }
  };

  const switchPendingUpgradeToRenewal = async () => {
    if (!switchToRenewal || !pendingUpgrade) return;
    try {
      const result = await abortPlanChange({
        operationId: pendingUpgrade.id,
      }).unwrap();
      if (result?.data?.status !== "cancelled") {
        notify("info", {
          message: "Upgrade cancellation is still processing",
          description:
            "The current plan renewal remains in place. Wait for the refund confirmation before scheduling a different plan change.",
        });
        await refetch();
        return;
      }
      const plan = switchToRenewal;
      setSwitchToRenewal(null);
      void beginOperationCheckout(plan, "renewal");
    } catch (error) {
      notify("error", {
        message: "Could not switch the upgrade timing",
        description: Helpers.errorHandler(error),
      });
      await refetch();
    }
  };

  return (
    <AppLayout>
      <PageShell
        title="Billing & subscription"
        subtitle="Manage your SupportMi plan and recurring payments"
        roleTag="Organization"
        backPath={Constants.Paths.ADMIN_SETTINGS}
      >
        <Space direction="vertical" size={20} style={{ width: "100%" }}>
          {showUpgradeReminder && (
            <Alert
              type="warning"
              showIcon
              message={`Upgrade your plan — ${daysUntilAccessEnds === 0 ? "your access period ends today" : `${daysUntilAccessEnds} day${daysUntilAccessEnds === 1 ? "" : "s"} remaining`}.`}
              description="Choose an upgrade below to keep your organization active and retain access to the required features."
              action={
                <Button
                  size="small"
                  onClick={() =>
                    document.getElementById("billing-plans")?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    })
                  }
                >
                  View plans
                </Button>
              }
            />
          )}
          <Card
            loading={loadingBilling}
            title={
              <Space>
                <CreditCardOutlined />
                <span>Current subscription</span>
              </Space>
            }
            extra={
              <Button icon={<ReloadOutlined />} onClick={() => refetch()}>
                Refresh
              </Button>
            }
          >
            {current ? (
              <>
                <Flex
                  justify="space-between"
                  align="center"
                  wrap="wrap"
                  gap={12}
                >
                  <div>
                    <Title level={4} style={{ margin: 0 }}>
                      {current.plan.name}
                    </Title>
                    <Text type="secondary">
                      Plan price{" "}
                      {money(
                        current.taxableAmount ?? current.price,
                        current.currency,
                      )}{" "}
                      /{" "}
                      {current.billingInterval === "yearly" ? "year" : "month"}{" "}
                      · GST excluded
                    </Text>
                    {current.taxRateBps > 0 && (
                      <>
                        <br />
                        <Text type="secondary">
                          GST {money(current.taxAmount, current.currency)} ·
                          recurring total{" "}
                          {money(current.grossAmount, current.currency)}
                        </Text>
                      </>
                    )}
                  </div>
                  <Space wrap>
                    <Tag
                      color={
                        renewalScheduled ||
                        current.status === "active" ||
                        current.status === "trialing" ||
                        current.status === "authenticated"
                          ? "green"
                          : "gold"
                      }
                    >
                      {renewalScheduled
                        ? "RENEWAL SCHEDULED"
                        : current.status === "authenticated"
                          ? "ACTIVE"
                          : current.status.replaceAll("_", " ").toUpperCase()}
                    </Tag>
                  </Space>
                </Flex>
                <Descriptions
                  size="small"
                  column={{ xs: 1, sm: 2 }}
                  style={{ marginTop: 16 }}
                >
                  {(renewalScheduled
                    ? (current.trialEndsAt ?? current.currentEnd)
                    : current.trialEndsAt) && (
                    <Descriptions.Item
                      label={
                        renewalScheduled
                          ? "Current access through"
                          : "Trial ends"
                      }
                    >
                      {date(
                        renewalScheduled
                          ? (current.trialEndsAt ?? current.currentEnd)
                          : current.trialEndsAt,
                      )}
                    </Descriptions.Item>
                  )}
                  {!renewalScheduled && current.currentEnd && (
                    <Descriptions.Item
                      label={
                        current.cancelAtCycleEnd || isCancelledBeforeFirstCycle
                          ? "Access until"
                          : "Next renewal"
                      }
                    >
                      {date(current.currentEnd)}
                    </Descriptions.Item>
                  )}
                  {renewalScheduled ? (
                    <Descriptions.Item label="Renewal starts">
                      {date(renewalOperation.startAt)}
                    </Descriptions.Item>
                  ) : (
                    <Descriptions.Item label="Cancellation">
                      {isCancelledTrial
                        ? `Cancelled · access through ${date(current.trialEndsAt)}`
                        : isCancelledBeforeFirstCycle
                          ? `Cancelled before billing · access through ${date(current.currentEnd)}`
                          : current.cancelAtCycleEnd
                            ? "Scheduled at period end"
                            : "Not scheduled"}
                    </Descriptions.Item>
                  )}
                  <Descriptions.Item label="Billing period">
                    {current.billingInterval} · {current.currency}
                  </Descriptions.Item>
                  {current.paymentMethod && (
                    <Descriptions.Item label="Payment method">
                      {current.paymentMethod}
                      {current.cardNetwork ? ` · ${current.cardNetwork}` : ""}
                      {current.cardLast4 ? ` ending ${current.cardLast4}` : ""}
                    </Descriptions.Item>
                  )}
                </Descriptions>
                {isCancelledTrial && !renewalScheduled && (
                  <Alert
                    type="info"
                    showIcon
                    message={`The Razorpay mandate is cancelled. Workspace access remains available through ${date(current.trialEndsAt)}; no subscription charge will start after the trial.`}
                  />
                )}
                {isCancelledBeforeFirstCycle && !renewalScheduled && (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="info"
                    showIcon
                    message={`The upcoming subscription was cancelled before recurring billing began. Enterprise access remains available through ${date(current.currentEnd)}.`}
                    description="No recurring charge will start. Any amount already collected for the first plan period is not automatically refunded."
                  />
                )}
                {current.status === "authenticated" && !renewalScheduled && (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="success"
                    showIcon
                    message={
                      authenticatedFutureStart
                        ? `${current.plan.name} is active. Recurring billing starts ${date(current.currentStart)}.`
                        : `${current.plan.name} is active${current.currentEnd ? ` · next billing date ${date(current.currentEnd)}` : ""}.`
                    }
                    description={
                      authenticatedFutureStart
                        ? `You can use your ${current.plan.name} features now. Your payment method is authorized, and recurring charges begin on the date above.`
                        : "Your payment method is authorized for recurring billing."
                    }
                  />
                )}
                {renewalOperation && renewalScheduled && (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="success"
                    showIcon
                    message={`${current.plan.name} renews ${date(renewalOperation.startAt)} at ${money(renewalOperation.amount, renewalOperation.currency)} / ${renewalOperation.billingInterval === "yearly" ? "year" : "month"}, including applicable GST. Access continues through ${date(current.trialEndsAt ?? current.currentEnd) ?? "the current period"}.`}
                  />
                )}
                {renewalOperation && renewalOperation.status === "pending" && (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="info"
                    showIcon
                    message="Renewal checkout is awaiting authorization."
                    description={`The renewal will start ${date(renewalOperation.startAt) ?? "after the current access period"}. Resume checkout below to finish authorization.`}
                  />
                )}
                {renewalNeedsReconciliation && (
                  <Alert
                    style={{ marginTop: 12 }}
                    type="warning"
                    showIcon
                    message="Renewal authorization needs reconciliation."
                    description="Contact SupportMi before starting another renewal checkout."
                  />
                )}
                {current.cancelAtCycleEnd && (
                  <Alert
                    type="info"
                    showIcon
                    message="Your plan remains available until the current period ends."
                  />
                )}
                {!isComplimentaryPlan && isActive &&
                  (!current.paymentMethod ||
                    current.paymentMethod === "card") && (
                    <Button
                      style={{ marginTop: 16, marginRight: 8 }}
                      onClick={updatePaymentMethod}
                    >
                      Update payment method
                    </Button>
                  )}
                {!isComplimentaryPlan && isActive &&
                  current.paymentMethod &&
                  current.paymentMethod !== "card" && (
                    <Alert
                      style={{ marginTop: 16 }}
                      type="info"
                      showIcon
                      message={`Razorpay cannot replace an existing ${current.paymentMethod} mandate in place.`}
                      description="Contact SupportMi before replacing it so your current subscription is not interrupted or duplicated."
                    />
                  )}
                {!isComplimentaryPlan && isActive &&
                  !current.cancelAtCycleEnd &&
                  !isCancelledTrial &&
                  !isCancelledBeforeFirstCycle && (
                  <Button
                    danger
                    style={{ marginTop: 16 }}
                    loading={cancelling}
                    onClick={() => setCancelConfirmOpen(true)}
                  >
                    {authenticatedFutureStart
                      ? "Cancel upcoming subscription"
                      : isCurrentTrial
                        ? "Cancel trial"
                        : "Cancel auto-renewal"}
                  </Button>
                )}
                {renewalScheduled && (
                  <Button
                    danger
                    style={{ marginTop: 16, marginLeft: 8 }}
                    loading={cancellingRenewal}
                    onClick={() => setCancelRenewConfirmOpen(true)}
                  >
                    Cancel renewal
                  </Button>
                )}
                {!isComplimentaryPlan && (current.cancelAtCycleEnd || !isActive) &&
                  !renewalScheduled &&
                  !renewalNeedsReconciliation && (
                    <Button
                      type="primary"
                      style={{
                        marginTop: 16,
                        marginLeft: 8,
                        background: "#701a40",
                      }}
                      loading={renewing}
                      onClick={() => setRenewConfirmOpen(true)}
                    >
                      {renewalOperation?.status === "pending"
                        ? "Resume renewal checkout"
                        : "Renew subscription"}
                    </Button>
                  )}
              </>
            ) : (
              <Alert
                type="info"
                showIcon
                message={`No online subscription is linked. Current assigned plan: ${billing?.assignedPlan?.name ?? "—"}.`}
                description="Choose a plan below to start Razorpay recurring billing. Existing manually provisioned workspaces remain available until a subscription is activated."
              />
            )}
          </Card>

          <div>
            {enterpriseOffers.length > 0 && (
              <>
                <Title level={4}>Your Enterprise offers</Title>
                <Space
                  direction="vertical"
                  style={{ width: "100%", marginBottom: 20 }}
                >
                  {enterpriseOffers.map((offer) => (
                    <Card key={offer.id} size="small">
                      <Flex
                        justify="space-between"
                        align="center"
                        gap={12}
                        wrap="wrap"
                      >
                        <div>
                          <Text strong>{offer.plan.name}</Text>{" "}
                          <Tag
                            color={
                              offer.status === "accepted" ? "blue" : "gold"
                            }
                          >
                            {offer.status}
                          </Tag>
                          <br />
                          <Text>
                            {money(offer.baseAmount, offer.currency)} base +{" "}
                            {money(offer.taxAmount, offer.currency)} tax ={" "}
                            {money(offer.grossAmount, offer.currency)} recurring
                            /{" "}
                            {offer.billingInterval === "yearly"
                              ? "year"
                              : "month"}
                          </Text>
                          <br />
                          <Text type="secondary">
                            Offer expires {date(offer.expiresAt)} · limits and
                            features activate after authorization and the
                            effective date.
                          </Text>
                          {offer.terms && (
                            <>
                              <br />
                              <Text type="secondary">{offer.terms}</Text>
                            </>
                          )}
                          <Divider style={{ margin: "8px 0" }} />
                          <Text strong>Included limits and features</Text>
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                              columnGap: 12,
                              rowGap: 4,
                            }}
                          >
                            {getPlanFeatureRows(offer.plan).map(
                              ([label, included]) => (
                                <Text
                                  key={label}
                                  type={included ? undefined : "secondary"}
                                >
                                  {included ? "✓" : "—"} {label}
                                </Text>
                              ),
                            )}
                          </div>
                        </div>
                        {hasCurrentAccess &&
                          new Date(offer.expiresAt) > new Date() && (
                            <Space wrap>
                              <Button
                                type="primary"
                                loading={
                                  changingPlan &&
                                  selectedPlan === offer.plan.code
                                }
                                onClick={() =>
                                  beginOperationCheckout(
                                    {
                                      ...offer.plan,
                                      offerId: offer.id,
                                      currency: offer.currency,
                                      billingInterval: offer.billingInterval,
                                    },
                                    "now",
                                  )
                                }
                                style={{ background: "#701a40" }}
                              >
                                Upgrade now
                              </Button>
                              <Button
                                loading={
                                  changingPlan &&
                                  selectedPlan === offer.plan.code
                                }
                                onClick={() =>
                                  beginOperationCheckout(
                                    {
                                      ...offer.plan,
                                      offerId: offer.id,
                                      currency: offer.currency,
                                      billingInterval: offer.billingInterval,
                                    },
                                    "renewal",
                                  )
                                }
                              >
                                At renewal
                              </Button>
                            </Space>
                          )}
                      </Flex>
                    </Card>
                  ))}
                </Space>
              </>
            )}
            <Flex
              justify="space-between"
              align="center"
              wrap="wrap"
              gap={12}
              style={{ marginBottom: 8 }}
            >
              <Title level={4} style={{ margin: 0 }}>
                Upgrade plan
              </Title>
              <Tabs
                activeKey={billingInterval}
                onChange={setBillingInterval}
                items={[
                  { key: "monthly", label: "Monthly" },
                  { key: "yearly", label: "Yearly" },
                ]}
              />
            </Flex>
            <Paragraph type="secondary">
              Compare plans and choose monthly or yearly billing. Prices exclude
              GST; applicable GST is calculated from your billing address and
              added at checkout.{" "}
              {billingInterval === "monthly"
                ? "Organizations receive one 30-day Basic trial during their first 30 days after creation."
                : "Yearly plans have no free trial; billing begins after authorization."}
            </Paragraph>
            <Row gutter={[16, 16]}>
              {loadingPlans ? (
                <Col span={24}>
                  <Card loading />
                </Col>
              ) : (
                upgradePlans.map((plan) => (
                  <Col xs={24} md={8} key={plan.id}>
          <Card id="billing-plans"
                      style={{
                        height: "100%",
                        borderRadius: 14,
                        borderColor:
                          billing?.assignedPlan?.id === plan.id
                            ? "#701a40"
                            : undefined,
                      }}
                    >
                      <Space
                        direction="vertical"
                        size={10}
                        style={{ width: "100%" }}
                      >
                        <Flex justify="space-between" align="center">
                          <Title level={4} style={{ margin: 0 }}>
                            {plan.name}
                          </Title>
                          {billing?.assignedPlan?.id === plan.id && (
                            <Tag color="purple">Assigned</Tag>
                          )}
                        </Flex>
                        {(() => {
                          const price = plan.prices?.find(
                            (item) =>
                              item.currency === currency &&
                              item.billingInterval === billingInterval,
                          );
                          return (
                            <>
                              <Title level={2} style={{ margin: 0 }}>
                                {price
                                  ? money(Number(price.amount), currency)
                                  : "Price unavailable"}
                                <Text
                                  type="secondary"
                                  style={{ fontSize: 14, fontWeight: 400 }}
                                >
                                  {" "}
                                  /{" "}
                                  {billingInterval === "yearly"
                                    ? "year"
                                    : "month"}
                                </Text>
                              </Title>
                              <Text type="secondary">
                                GST excluded · added at checkout
                              </Text>
                            </>
                          );
                        })()}
                        {billingInterval === "monthly" &&
                          plan.trialDays > 0 && (
                            <Text type="success">
                              {plan.trialDays}-day free trial
                            </Text>
                          )}
                        <Paragraph type="secondary" style={{ minHeight: 44 }}>
                          {plan.description}
                        </Paragraph>
                        <Text strong>Limits and included features</Text>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                            columnGap: 12,
                            rowGap: 4,
                          }}
                        >
                          {getPlanFeatureRows(plan).map(([label, included]) => (
                            <Text
                              key={label}
                              type={included ? undefined : "secondary"}
                            >
                              {included ? "✓" : "—"} {label}
                            </Text>
                          ))}
                        </div>
                        <Divider style={{ margin: "8px 0" }} />
                        {needsNewCheckout || !hasSubscription ? (
                          <Button
                            type="primary"
                            block
                            loading={starting && selectedPlan === plan.code}
                            disabled={
                              starting ||
                              !plan.prices?.some(
                                (item) =>
                                  item.currency === currency &&
                                  item.billingInterval === billingInterval,
                              )
                            }
                            onClick={() => beginCheckout(plan)}
                            style={{ background: "#701a40" }}
                          >
                            {billing?.assignedPlan?.id === plan.id
                              ? "Subscribe to assigned plan"
                              : `Choose ${plan.name}`}
                          </Button>
                        ) : plan.id !== current.plan?.id ? (
                          <Space direction="vertical" style={{ width: "100%" }}>
                            <Button
                              type="primary"
                              block
                              loading={
                                changingPlan && selectedPlan === plan.code
                              }
                              disabled={
                                changingPlan ||
                                Boolean(pendingUpgrade) ||
                                Boolean(scheduledPlanChange) ||
                                !plan.prices?.some(
                                  (item) =>
                                    item.currency === currency &&
                                    item.billingInterval === billingInterval,
                                )
                              }
                              onClick={() =>
                                beginOperationCheckout(
                                  plan,
                                  (isCurrentTrial || isLocalBasicTrial) && plan.sortOrder > (current.plan?.sortOrder ?? 0)
                                    ? "now"
                                    : "renewal",
                                )
                              }
                              style={{ background: "#701a40" }}
                            >
                              {(isCurrentTrial || isLocalBasicTrial) && plan.sortOrder > (current.plan?.sortOrder ?? 0)
                                ? "Upgrade now"
                                : plan.sortOrder < (current.plan?.sortOrder ?? 0)
                                  ? `Change to ${plan.name} at renewal`
                                  : "Upgrade at period end"}
                            </Button>
                            <Button
                              block
                              disabled={
                                changingPlan ||
                                Boolean(scheduledPlanChange) ||
                                !plan.prices?.some(
                                  (item) =>
                                    item.currency === currency &&
                                    item.billingInterval === billingInterval,
                                )
                              }
                              loading={
                                changingPlan && selectedPlan === plan.code
                              }
                              onClick={() =>
                                pendingUpgrade
                                  ? setSwitchToRenewal(plan)
                                  : beginOperationCheckout(plan, "renewal")
                              }
                            >
                              Change at renewal
                            </Button>
                          </Space>
                        ) : plan.id === current.plan?.id &&
                          billingInterval !== current.billingInterval ? (
                          scheduledPlanChange?.targetPlanId === plan.id &&
                          scheduledPlanChange.billingInterval ===
                            billingInterval ? (
                            <Alert
                              type={
                                scheduledPlanChange.status === "authorized"
                                  ? "success"
                                  : scheduledPlanChange.status ===
                                      "reconciliation_required"
                                    ? "warning"
                                    : "info"
                              }
                              showIcon
                              message={
                                scheduledPlanChange.status === "authorized"
                                  ? `${plan.name} ${billingInterval} plan scheduled for ${date(scheduledPlanChange.startAt) ?? "renewal"}.`
                                  : scheduledPlanChange.status === "creating"
                                    ? `Preparing the ${plan.name} ${billingInterval} change for ${date(scheduledPlanChange.startAt) ?? "renewal"}.`
                                    : scheduledPlanChange.status ===
                                        "reconciliation_required"
                                      ? `${plan.name} ${billingInterval} plan change needs payment reconciliation.`
                                      : `${plan.name} ${billingInterval} change checkout is open; authorize it to schedule the change.`
                              }
                            />
                          ) : (
                            <Button
                              block
                              type="primary"
                              style={{ background: "#701a40" }}
                              loading={
                                changingPlan && selectedPlan === plan.code
                              }
                              disabled={
                                changingPlan ||
                                Boolean(pendingUpgrade) ||
                                Boolean(scheduledPlanChange) ||
                                !plan.prices?.some(
                                  (item) =>
                                    item.currency === currency &&
                                    item.billingInterval === billingInterval,
                                )
                              }
                              onClick={() =>
                                beginOperationCheckout(
                                  { ...plan, currency, billingInterval },
                                  "renewal",
                                )
                              }
                            >
                              Change to{" "}
                              {billingInterval === "yearly"
                                ? "yearly"
                                : "monthly"}{" "}
                              at renewal
                            </Button>
                          )
                        ) : null}
                      </Space>
                    </Card>
                  </Col>
                ))
              )}
              <Col xs={24} md={8} key="enterprise-quote">
                <Card
                  style={{
                    height: "100%",
                    borderRadius: 14,
                    borderColor: "#701a40",
                  }}
                >
                  <Space
                    direction="vertical"
                    size={10}
                    style={{ width: "100%" }}
                  >
                    <Flex justify="space-between" align="center">
                      <Title level={4} style={{ margin: 0 }}>
                        Enterprise
                      </Title>
                      <Tag color="purple">Quote-based</Tag>
                    </Flex>
                    <Title level={2} style={{ margin: 0 }}>
                      {enterpriseCatalogPrice
                        ? `From ${money(Number(enterpriseCatalogPrice.amount), currency)}+`
                        : "Price pending"}
                      <Text
                        type="secondary"
                        style={{ fontSize: 14, fontWeight: 400 }}
                      >
                        {" "}
                        / {billingInterval === "yearly" ? "year" : "month"}
                      </Text>
                    </Title>
                    <Text type="secondary">
                      Starting base price · excludes GST · final terms by quote
                    </Text>
                    <Paragraph type="secondary" style={{ minHeight: 44 }}>
                      Get a tailored plan for larger teams, higher ticket
                      volumes, and storage requirements.
                    </Paragraph>
                    <Button
                      type="primary"
                      block
                      onClick={openEnterpriseQuote}
                      style={{ background: "#701a40" }}
                    >
                      Request an Enterprise quote
                    </Button>
                  </Space>
                </Card>
              </Col>
            </Row>
            {billing?.operations
              ?.filter(
                (operation) => operation.operation === "scheduled_plan_change",
              )
              .map((operation) => {
                const target = plans.find(
                  (plan) => plan.name === operation.planName,
                );
                const isPreparing = operation.status === "creating";
                const isAuthorized = operation.status === "authorized";
                const targetInterval =
                  operation.billingInterval === "yearly" ? "yearly" : "monthly";
                return (
                  <Card
                    key={operation.id}
                    size="small"
                    style={{ marginTop: 12 }}
                  >
                    <Flex
                      justify="space-between"
                      align="center"
                      wrap="wrap"
                      gap={10}
                    >
                      <Text strong>
                        {isPreparing
                          ? `Preparing ${operation.planName} ${targetInterval} at renewal`
                          : isAuthorized
                            ? `${operation.planName} ${targetInterval} starts ${date(operation.startAt) ?? "at renewal"}`
                            : `${operation.planName} ${targetInterval} plan-change checkout is open`}
                      </Text>
                      <Space wrap>
                        {isPreparing && (
                          <Button
                            size="small"
                            icon={<ReloadOutlined />}
                            onClick={() => refetch()}
                          >
                            Refresh status
                          </Button>
                        )}
                        {operation.status === "pending" && target && (
                          <Button
                            size="small"
                            onClick={() =>
                              void beginOperationCheckout(
                                {
                                  ...target,
                                  currency: operation.currency,
                                  billingInterval: operation.billingInterval,
                                },
                                "renewal",
                              )
                            }
                          >
                            Continue checkout
                          </Button>
                        )}
                        {["pending", "authorized"].includes(
                          operation.status,
                        ) && (
                          <Button
                            size="small"
                            danger
                            loading={cancellingScheduled}
                            onClick={cancelPlanChange}
                          >
                            Cancel change
                          </Button>
                        )}
                      </Space>
                    </Flex>
                    {isAuthorized && (
                      <Space
                        direction="vertical"
                        size={2}
                        style={{ marginTop: 8 }}
                      >
                        <Text>
                          Your current {current?.plan?.name}{" "}
                          {current?.billingInterval} plan stays in place until
                          this date.{" "}
                          {targetInterval[0].toUpperCase() +
                            targetInterval.slice(1)}{" "}
                          billing begins then.
                        </Text>
                        <Text type="secondary">
                          Next recurring price:{" "}
                          {money(operation.taxableAmount, operation.currency)}{" "}
                          base + GST{" "}
                          {money(operation.taxAmount, operation.currency)} ={" "}
                          {money(
                            operation.grossAmount ?? operation.amount,
                            operation.currency,
                          )}{" "}
                          / {targetInterval}.
                        </Text>
                      </Space>
                    )}
                  </Card>
                );
              })}
            {pendingUpgrade && (
              <Card size="small" style={{ marginTop: 12 }}>
                <Flex
                  justify="space-between"
                  align="center"
                  wrap="wrap"
                  gap={10}
                >
                  <Text strong>
                    {pendingUpgrade.status === "reconciliation_required"
                      ? `${pendingUpgrade.planName} upgrade needs attention`
                      : pendingUpgrade.paymentCaptured &&
                          pendingUpgrade.replacementAuthorizationRequired
                        ? `${pendingUpgrade.planName} ${pendingUpgrade.fullTermCharge ? "full-period payment" : "prorated payment"} received · authorization needed`
                        : `${pendingUpgrade.planName} upgrade checkout is open`}
                  </Text>
                  <Space wrap>
                    {pendingUpgrade.status === "reconciliation_required" ? (
                      <Button
                        size="small"
                        loading={reconcilingUpgrade}
                        onClick={() => reconcileUpgrade(pendingUpgrade)}
                      >
                        Check payment status
                      </Button>
                    ) : (
                      <Button
                        size="small"
                        onClick={() => {
                          const target = plans.find(
                            (plan) => plan.name === pendingUpgrade.planName,
                          );
                          if (target)
                            void beginOperationCheckout(
                              {
                                ...target,
                                currency: pendingUpgrade.currency,
                                billingInterval: pendingUpgrade.billingInterval,
                              },
                              "now",
                            );
                        }}
                      >
                        {pendingUpgrade.paymentCaptured &&
                        pendingUpgrade.replacementAuthorizationRequired
                          ? "Continue authorization"
                          : "Continue checkout"}
                      </Button>
                    )}
                    {!pendingUpgrade.abortRequested &&
                      (pendingUpgrade.orderId ||
                        pendingUpgrade.subscriptionId) && (
                        <Popconfirm
                          title="Cancel this upgrade?"
                          description={`Any captured ${pendingUpgrade.fullTermCharge ? "first-period payment" : "prorated payment"} will be refunded. Your existing plan renewal will remain in place.`}
                          okText="Cancel upgrade"
                          okButtonProps={{
                            danger: true,
                            loading: abortingUpgrade,
                          }}
                          onConfirm={() => abortUpgrade(pendingUpgrade)}
                        >
                          <Button size="small" danger loading={abortingUpgrade}>
                            Cancel upgrade
                          </Button>
                        </Popconfirm>
                      )}
                  </Space>
                </Flex>
              </Card>
            )}
          </div>
          <Modal
            title={
              checkoutReview?.checkout?.paymentCaptured
                ? "Finish upgrade authorization"
                : checkoutReview?.mode === "now"
                  ? "Review upgrade charge"
                  : "Review plan change"
            }
            open={Boolean(checkoutReview)}
            onCancel={() => setCheckoutReview(null)}
            onOk={() => {
              if (!checkoutReview) return;
              const review = checkoutReview;
              setCheckoutReview(null);
              void beginOperationCheckout(
                review.plan,
                review.mode,
                review.operation,
                review.checkout,
              );
            }}
            okText="Continue to Razorpay"
            cancelText="Back"
          >
            {checkoutReview &&
              (() => {
                const { checkout, mode } = checkoutReview;
                const immediate =
                  mode === "now" &&
                  Boolean(checkout.orderId || checkout.singleCheckoutUpgrade);
                const recurringBase = immediate
                  ? checkout.recurringPrice
                  : checkout.plan?.taxableAmount;
                const recurringTax = immediate
                  ? checkout.recurringTax
                  : checkout.plan?.taxAmount;
                const recurringTotal = immediate
                  ? checkout.recurringGrossAmount
                  : checkout.plan?.grossAmount;
                const intervalLabel =
                  checkout.billingInterval === "yearly" ? "year" : "month";
                const fullTermCharge = immediate && checkout.fullTermCharge;
                const trialProration = immediate && checkout.trialProration;
                return (
                  <>
                    <Paragraph>
                      Plan prices exclude GST. Applicable GST is added to the
                      checkout amount.
                    </Paragraph>
                    <Descriptions size="small" column={1}>
                      <Descriptions.Item label="Plan">
                        {checkout.plan?.name}
                      </Descriptions.Item>
                      {immediate &&
                        (checkout.paymentCaptured ? (
                          <Descriptions.Item
                            label={
                              fullTermCharge
                                ? "First full-period payment"
                                : "Prorated payment"
                            }
                          >
                            <Text strong>
                              Already paid ·{" "}
                              {money(checkout.amountToday, checkout.currency)}
                            </Text>
                          </Descriptions.Item>
                        ) : (
                          <>
                            <Descriptions.Item
                              label={
                                fullTermCharge
                                  ? "First full-period plan charge"
                                  : "Prorated plan charge today"
                              }
                            >
                              {money(
                                checkout.baseAmountToday,
                                checkout.currency,
                              )}{" "}
                              · GST excluded
                            </Descriptions.Item>
                            {Number(checkout.taxAmountToday) > 0 && (
                              <Descriptions.Item label="GST due today">
                                {money(
                                  checkout.taxAmountToday,
                                  checkout.currency,
                                )}
                              </Descriptions.Item>
                            )}
                            <Descriptions.Item label="Total due today">
                              <Text strong>
                                {money(checkout.amountToday, checkout.currency)}
                              </Text>
                            </Descriptions.Item>
                          </>
                        ))}
                      <Descriptions.Item
                        label={`Recurring plan price / ${intervalLabel}`}
                      >
                        {money(recurringBase, checkout.currency)} · GST excluded
                      </Descriptions.Item>
                      {Number(recurringTax) > 0 && (
                        <Descriptions.Item label="GST per billing period">
                          {money(recurringTax, checkout.currency)}
                        </Descriptions.Item>
                      )}
                      <Descriptions.Item
                        label={`Recurring total / ${intervalLabel}`}
                      >
                        <Text strong>
                          {money(recurringTotal, checkout.currency)}
                        </Text>
                      </Descriptions.Item>
                      <Descriptions.Item
                        label={
                          immediate
                            ? "Next recurring charge"
                            : "Plan change starts"
                        }
                      >
                        {date(checkout.effectiveAt ?? checkout.startAt) ??
                          "After the current access period"}
                      </Descriptions.Item>
                    </Descriptions>
                    <Text type="secondary">
                      {fullTermCharge
                        ? `${checkout.plan?.name} access starts after checkout. Today's payment covers one full ${intervalLabel} plan period; the next recurring charge begins on the date above.`
                        : trialProration
                          ? `Today's charge is prorated for the remaining Basic trial days. ${checkout.plan?.name} access starts immediately after successful checkout; regular ${intervalLabel} billing starts when the trial ends.`
                          : immediate
                            ? "The upfront prorated charge and recurring authorization are completed in one Razorpay checkout."
                            : "Plan changes scheduled at renewal start after your current access period."}{" "}
                      Razorpay may include a temporary mandate verification
                      amount in that same checkout.
                    </Text>
                  </>
                );
              })()}
          </Modal>
          <Modal
            title="Switch to At renewal?"
            open={Boolean(switchToRenewal)}
            onCancel={() => !abortingUpgrade && setSwitchToRenewal(null)}
            onOk={switchPendingUpgradeToRenewal}
            okText="Switch to At renewal"
            cancelText="Keep upgrade now"
            confirmLoading={abortingUpgrade || changingPlan}
          >
            <Paragraph>
              The open immediate upgrade checkout for{" "}
              {pendingUpgrade?.planName ?? switchToRenewal?.name} will be
              cancelled. Any captured{" "}
              {pendingUpgrade?.fullTermCharge
                ? "first-period payment"
                : "prorated payment"}{" "}
              will be refunded. Your existing plan renewal remains active until
              the new plan is authorized.
            </Paragraph>
          </Modal>
          <Modal
            title={
              authenticatedFutureStart
                ? "Cancel upcoming subscription?"
                : isCurrentTrial
                  ? "Cancel trial subscription?"
                  : "Cancel auto-renewal?"
            }
            open={cancelConfirmOpen}
            onCancel={() => !cancelling && setCancelConfirmOpen(false)}
            onOk={cancel}
            okText={
              authenticatedFutureStart
                ? "Cancel subscription"
                : "Confirm cancellation"
            }
            cancelText="Keep subscription"
            okButtonProps={{ danger: true }}
            confirmLoading={cancelling}
          >
            <Paragraph>
              {authenticatedFutureStart
                ? `The ${current?.plan?.name ?? "upcoming"} subscription has been authorized, but its first recurring billing cycle has not started. Razorpay will cancel the mandate immediately.`
                : isCurrentTrial
                  ? `Razorpay will cancel the payment mandate now. Your ${current?.plan?.name ?? "current"} plan access will remain available until the trial ends.`
                  : `Your ${current?.plan?.name ?? "current"} plan will not renew for another billing period.`}
            </Paragraph>
            <Card size="small" style={{ background: "#fafafa" }}>
              <Text strong>Access through: </Text>
              {date(
                authenticatedFutureStart
                  ? current?.currentStart
                  : (current?.trialEndsAt ?? current?.currentEnd),
              ) ?? "the end of the current billing period"}
              <Paragraph style={{ margin: "12px 0 0" }}>
                You and your team can keep using the plan until then.{" "}
                {authenticatedFutureStart
                  ? "The mandate will be cancelled before the first recurring charge starts."
                  : isCurrentTrial
                    ? "The subscription mandate will be cancelled now, so the trial will not convert into a paid subscription."
                    : "Razorpay will not collect the next recurring payment."}{" "}
                {authenticatedFutureStart
                  ? "Any amount already collected for this period is not automatically refunded."
                  : "Payments already collected for this period are not automatically refunded."}{" "}
                After access ends, the workspace will be locked until an
                organization admin authorizes another plan; the admin can still
                sign in to Billing.
              </Paragraph>
            </Card>
          </Modal>
          <Modal
            title={
              renewalOperation?.status === "pending"
                ? "Resume your renewal?"
                : "Renew your plan?"
            }
            open={renewConfirmOpen}
            onCancel={() => !renewing && setRenewConfirmOpen(false)}
            onOk={() => {
              setRenewConfirmOpen(false);
              void beginOperationCheckout(null, "renewal", "renewal");
            }}
            okText="Continue to Razorpay"
            cancelText="Keep cancellation"
            confirmLoading={renewing}
          >
            <Paragraph>
              Your current access remains available through{" "}
              {date(current?.trialEndsAt ?? current?.currentEnd) ??
                "the scheduled end date"}
              .
            </Paragraph>
            <Card size="small" style={{ background: "#fafafa" }}>
              <Descriptions size="small" column={1}>
                <Descriptions.Item label="Plan">
                  {current?.plan?.name ?? "Current plan"}
                </Descriptions.Item>
                <Descriptions.Item label="Plan price">
                  {money(
                    current?.taxableAmount ?? current?.price,
                    current?.currency,
                  )}{" "}
                  · GST excluded
                </Descriptions.Item>
                {Number(current?.taxRateBps) > 0 && (
                  <Descriptions.Item
                    label={`GST (${Number(current.taxRateBps) / 100}%)`}
                  >
                    {money(current.taxAmount, current.currency)}
                  </Descriptions.Item>
                )}
                <Descriptions.Item label="Recurring total">
                  {money(
                    current?.grossAmount ?? current?.price,
                    current?.currency,
                  )}{" "}
                  / {current?.billingInterval === "yearly" ? "year" : "month"}
                </Descriptions.Item>
                <Descriptions.Item label="Next billing begins">
                  {date(
                    renewalOperation?.startAt ??
                      current?.trialEndsAt ??
                      current?.currentEnd,
                  ) ?? "After your current access period"}
                </Descriptions.Item>
              </Descriptions>
              <Paragraph style={{ margin: "8px 0 0" }}>
                Razorpay will ask you to authorize a replacement subscription.
                Recurring billing starts on the date above; Razorpay may show a
                separate mandate verification amount.
              </Paragraph>
            </Card>
          </Modal>
          <Modal
            title="Cancel scheduled renewal?"
            open={cancelRenewConfirmOpen}
            onCancel={() =>
              !cancellingRenewal && setCancelRenewConfirmOpen(false)
            }
            onOk={cancelRenewal}
            okText="Cancel renewal"
            cancelText="Keep renewal"
            okButtonProps={{ danger: true }}
            confirmLoading={cancellingRenewal}
          >
            <Paragraph>
              The authorized renewal for{" "}
              {current?.plan?.name ?? "your current plan"} will be cancelled and
              its recurring charge will not start on{" "}
              {date(renewalOperation?.startAt)}.
            </Paragraph>
            <Paragraph>
              Your current workspace access remains available through{" "}
              {date(current?.trialEndsAt ?? current?.currentEnd) ??
                "the current access period"}
              . You can choose <Text strong>Renew subscription</Text> again
              before then if you change your mind.
            </Paragraph>
          </Modal>
          <Modal
            title="Request an Enterprise quote"
            open={quoteOpen}
            onCancel={() => setQuoteOpen(false)}
            footer={null}
            destroyOnClose
          >
            <Form form={quoteForm} layout="vertical" onFinish={submitQuote}>
              <Form.Item
                name="organizationName"
                label="Organization"
                rules={[{ required: true, min: 2, max: 120 }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="contactName"
                label="Contact name"
                rules={[{ required: true, min: 2, max: 120 }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="contactEmail"
                label="Work email"
                rules={[{ required: true, type: "email" }]}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name="phone"
                label="Mobile number"
                rules={[
                  {
                    required: true,
                    pattern: /^[6-9]\d{9}$/,
                    message: "Enter a valid 10-digit mobile number",
                  },
                ]}
              >
                <Input maxLength={10} />
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="requestedUsers"
                    label="Users"
                    rules={[{ required: true }]}
                  >
                    <InputNumber
                      min={1}
                      max={100000}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="requestedAdmins"
                    label="Super admins"
                    rules={[{ required: true }]}
                  >
                    <InputNumber
                      min={1}
                      max={10000}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="expectedTicketsPerMonth"
                    label="Tickets / month"
                    rules={[{ required: true }]}
                  >
                    <InputNumber
                      min={1}
                      max={10000000}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="requestedStorageGb"
                    label="Storage (GB)"
                    rules={[{ required: true }]}
                  >
                    <InputNumber
                      min={1}
                      max={1000000}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="requirements" label="Requirements">
                <Input.TextArea maxLength={2000} rows={3} />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                loading={submittingQuote}
                block
                style={{ background: "#701a40" }}
              >
                Send quote request
              </Button>
            </Form>
          </Modal>
          <div>
            <Title level={4}>Invoices & payment history</Title>
            {billing?.invoices?.length ? (
              <Space direction="vertical" style={{ width: "100%" }}>
                {billing.invoices.map((invoice) => (
                  <Card key={invoice.id} size="small">
                    <Flex justify="space-between" wrap="wrap" gap={12}>
                      <div>
                        <Text strong>
                          {invoice.description ||
                            invoice.invoiceNumber ||
                            "Subscription invoice"}
                        </Text>
                        <br />
                        <Text type="secondary">
                          {date(invoice.paidAt || invoice.issuedAt)} ·{" "}
                          {invoice.status}
                        </Text>
                        <br />
                        <Text type="secondary">
                          Base {money(invoice.taxableAmount, invoice.currency)}
                          {invoice.taxRateBps
                            ? ` · GST ${invoice.taxRateBps / 100}% ${money(invoice.taxAmount, invoice.currency)}${invoice.taxCollected ? " collected" : " not confirmed in Razorpay total"}`
                            : " · No GST amount recorded"}
                        </Text>
                      </div>
                      <Space>
                        {money(invoice.amount, invoice.currency)}
                        {invoice.shortUrl && (
                          <Button href={invoice.shortUrl} target="_blank">
                            View invoice
                          </Button>
                        )}
                      </Space>
                    </Flex>
                  </Card>
                ))}
              </Space>
            ) : (
              <Text type="secondary">
                Invoices will appear here after Razorpay generates them.
              </Text>
            )}
          </div>
        </Space>
      </PageShell>
    </AppLayout>
  );
}
