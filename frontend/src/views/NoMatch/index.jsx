import { useEffect, useState } from "react";
import { Result, Button, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { HomeOutlined } from "@ant-design/icons";

const { Text } = Typography;

export default function NoMatch() {
  const navigate = useNavigate();
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    // Auto-redirect timer
    const timer = setInterval(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    if (countdown === 0) {
      navigate("/");
    }

    return () => clearInterval(timer);
  }, [countdown, navigate]);

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f0f2f5",
      }}
    >
      <Result
        status="404"
        title="404"
        subTitle="Sorry, the page you visited does not exist."
        extra={
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              alignItems: "center",
            }}
          >
            <Button
              type="primary"
              size="large"
              icon={<HomeOutlined />}
              onClick={() => navigate("/")}
              style={{
                background: "var(--primary)",
                borderColor: "var(--primary)",
                borderRadius: "8px",
                height: "45px",
                padding: "0 30px",
              }}
            >
              Back to Dashboard
            </Button>
            <Text type="secondary">
              Redirecting you home in <Text strong>{countdown}</Text> seconds...
            </Text>
          </div>
        }
      />
    </div>
  );
}
