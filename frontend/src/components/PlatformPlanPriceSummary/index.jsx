import { Alert, Button, Card, Descriptions, Spin, Typography } from "antd";
import { useGetPlanPricePreviewQuery } from "@redux/api/platformApi";
import { formatPlanAmount } from "@helpers/platformPlanPricing";

export function renderPlatformPlanOption({ data }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "4px 0", whiteSpace: "normal" }}>
    <Typography.Text strong>{data.label}</Typography.Text>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{data.priceDescription}</Typography.Text>
  </div>;
}

export default function PlatformPlanPriceSummary({ planCode, billingInterval, currency, country }) {
  const { currentData, isFetching, isError, refetch } = useGetPlanPricePreviewQuery({
    planCode, billingInterval, currency, country,
  });
  const period = billingInterval === "yearly" ? "year" : "month";
  if (isFetching || (!currentData && !isError)) return <Spin size="small" />;
  if (isError || !currentData?.data) return <Alert type="error" showIcon
    message="Price summary could not be loaded"
    action={<Button size="small" onClick={refetch}>Retry</Button>} />;
  const price = currentData.data;
  const money = (amount) => formatPlanAmount(amount, currency);
  return (
    <Card size="small" title="Price summary">
      <Descriptions size="small" column={1}>
        <Descriptions.Item label={`Base price / ${period}`}>{money(price.taxableAmount)}</Descriptions.Item>
        <Descriptions.Item label={price.taxJurisdiction === "IN" ? `GST (${price.taxRateBps / 100}%)` : "Applicable tax"}>{money(price.taxAmount)}</Descriptions.Item>
        <Descriptions.Item label="Total"><Typography.Text strong>{money(price.grossAmount)} / {period}</Typography.Text></Descriptions.Item>
      </Descriptions>
      {country === "UNKNOWN" && <Typography.Text type="warning">Billing country is not set. Confirm it before collecting payment.</Typography.Text>}
    </Card>
  );
}
