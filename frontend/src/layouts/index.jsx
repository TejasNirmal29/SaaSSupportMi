import { Fragment } from "react";
import { Layout } from "antd";
import { QuestionCircleOutlined } from "@ant-design/icons";
import { useNavigate, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import AppHeader from "@components/Header";
import Constants from "@constants";

const AppLayout = ({ children, home = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state) => state.auth?.user);
  const showHelpButton =
    home &&
    user?.role === Constants.Role.ORG_ADMIN &&
    location.pathname !== Constants.Paths.ADMIN_HELP_GUIDES;

  return (
    <Fragment>
      <AppHeader />
      <Layout className={home ? "app-container app-container--home" : "app-container"}>
        {children}
      </Layout>
      {showHelpButton && (
        <button
          type="button"
          onClick={() => navigate(Constants.Paths.ADMIN_HELP_GUIDES)}
          style={{
            position: "fixed",
            bottom: 18,
            left: 18,
            zIndex: 90,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 14px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
            backdropFilter: "blur(8px)",
            transition: "all 0.18s ease",
            ...(home
              ? {
                  background: "rgba(255, 255, 255, 0.10)",
                  color: "rgba(255, 255, 255, 0.92)",
                  border: "1px solid rgba(255, 255, 255, 0.22)",
                }
              : {
                  background: "rgba(255, 255, 255, 0.94)",
                  color: "#701a40",
                  border: "1px solid rgba(112, 26, 64, 0.22)",
                  boxShadow: "0 4px 14px rgba(15, 23, 42, 0.08)",
                }),
          }}
        >
          <QuestionCircleOutlined style={{ fontSize: 15 }} />
          <span>Help &amp; Guidelines</span>
        </button>
      )}
    </Fragment>
  );
};

export default AppLayout;
