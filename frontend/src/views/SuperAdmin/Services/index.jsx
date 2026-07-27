// src/pages/super-admin/catalog/CatalogPage.jsx
import { lazy, Suspense, useState } from "react";
import { Tabs, Spin } from "antd";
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
    label: <span>Product Categories</span>,
    children: <ProductCategoriesTab />,
  },
  {
    key: "issueTypes",
    label: <span>Issue Types</span>,
    children: (
      <LazyTab>
        <IssueTypesTab />
      </LazyTab>
    ),
  },
  {
    key: "jobTypes",
    label: <span>Job Types</span>,
    children: (
      <LazyTab>
        <JobTypesTab />
      </LazyTab>
    ),
  },
  {
    key: "customerCategories",
    label: <span>Customer Categories</span>,
    children: (
      <LazyTab>
        <CustomerCategoriesTab />
      </LazyTab>
    ),
  },
  {
    key: "customerTypes",
    label: <span>Customer Types</span>,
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
        subtitle="Manage product categories, issue types, job types, and customer categories"
        backPath="/super-admin/settings"
      >
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          type="line"
          size="middle"
          items={TAB_ITEMS}
          destroyInactiveTabPane={false}
          style={{
            background: "#fff",
            borderRadius: 12,
            padding: "0 16px 16px",
          }}
          tabBarStyle={{ marginBottom: 20, paddingTop: 4 }}
        />
      </PageShell>
    </AppLayout>
  );
}
