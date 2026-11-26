// src/pages/super-admin/catalog/CatalogPage.jsx
import { lazy, Suspense, useState } from "react";
import { Tabs, Spin } from "antd";
import {
  AppstoreOutlined,
  BugOutlined,
  ToolOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";

// Tab 1 — eager (visible on first render, no lazy penalty)
import ProductCategoriesTab from "./tabs/ProductCategoriesTab";

// Tabs 2–4 — lazy: each is its own file now, clean default export
const IssueTypesTab = lazy(() => import("./tabs/IssueTypesTab"));
const JobTypesTab = lazy(() => import("./tabs/JobTypesTab"));
const CustomerCategoriesTab = lazy(
  () => import("./tabs/CustomerCategoriesTab"),
);
const CustomerTypesTab = lazy(() => import("./tabs/CustomerTypesTab"));

function LazyTab({ children }) {
  return (
    <Suspense
      fallback={
        <div style={{ padding: "60px 0", textAlign: "center" }}>
          <Spin size="default" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

const TAB_ITEMS = [
  {
    key: "productCategories",
    label: <span><AppstoreOutlined /> Product Categories</span>,
    children: <ProductCategoriesTab />,
  },
  {
    key: "issueTypes",
    label: <span><BugOutlined /> Issue Types</span>,
    children: (
      <LazyTab>
        <IssueTypesTab />
      </LazyTab>
    ),
  },
  {
    key: "jobTypes",
    label: <span><ToolOutlined /> Job Types</span>,
    children: (
      <LazyTab>
        <JobTypesTab />
      </LazyTab>
    ),
  },
  {
    key: "customerCategories",
    label: <span><TeamOutlined /> Customer Categories</span>,
    children: (
      <LazyTab>
        <CustomerCategoriesTab />
      </LazyTab>
    ),
  },
  {
    key: "customerTypes",
    label: <span><UserOutlined /> Customer Types</span>,
    children: (
      <LazyTab>
        <CustomerTypesTab />
      </LazyTab>
    ),
  },
];

export default function CatalogPage() {
  const [activeTab, setActiveTab] = useState("productCategories");

  return (
    <AppLayout>
      <PageShell
        title="Service Catalog"
        subtitle="Manage product categories, issue types, job types, customer categories, and customer types."
        backPath="/super-admin/settings"
      >
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          type="card"
          size="large"
          tabBarGutter={8}
          items={TAB_ITEMS}
          destroyInactiveTabPane={false}
          style={{
            background: "#fff",
            borderRadius: 12,
            padding: "0 16px 16px",
          }}
          tabBarStyle={{
            marginBottom: 20,
            padding: 8,
            paddingBottom: 0,
            borderRadius: 12,
            background: "#f8fafc",
          }}
        />
      </PageShell>
    </AppLayout>
  );
}
