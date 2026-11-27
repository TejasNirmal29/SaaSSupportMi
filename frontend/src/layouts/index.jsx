import { Fragment } from "react";
import { Layout } from "antd";
import AppHeader from "@components/Header";

const AppLayout = ({ children, home = false }) => {
  return (
    <Fragment>
      <AppHeader />
      <Layout className={home ? "app-container app-container--home" : "app-container"}>
        {children}
      </Layout>
    </Fragment>
  );
};

export default AppLayout;
