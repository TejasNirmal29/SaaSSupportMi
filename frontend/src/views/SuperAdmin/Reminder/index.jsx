import { useState } from "react";
import { Card, Input, Flex } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import AppLayout from "@layouts/index";
import PageShell from "@layouts/PageShell";
import { useGetRemindersQuery } from "@redux/api/reminderApi";
import ReminderTable from "@components/ReminderTable";

export default function AdminReminders() {
  const navigate = useNavigate();
  const [params, setParams] = useState({
    page: 1,
    limit: 15,
    search: "",
  });

  const { data, isFetching } = useGetRemindersQuery(params);

  const reminders = data?.data?.data || [];
 
  
  const meta = data?.data?.meta;

  const handleClick = (record) => {
    navigate(`/super-admin/tickets/${record.id}`);
  };

  return (
    <AppLayout>
      <PageShell
        title="SLA Alerts"
        subtitle="Tickets nearing or past their SLA deadline"
        backPath="/super-admin/home"
      >
        <Flex vertical gap={16}>
          <Card>
            <Flex justify="space-between">
          
              <Input
                prefix={<SearchOutlined />}
                placeholder="Search name / ticket / phone"
                onChange={(e) =>
                  setParams({
                    ...params,
                    search: e.target.value,
                    page: 1,
                  })
                }
                style={{ width: 300 }}
              />
            </Flex>
          </Card>

          <Card bodyStyle={{ padding: 0 }}>
            <ReminderTable
              data={reminders}
              loading={isFetching}
              meta={meta}
              params={params}
              setParams={setParams}
              onRowClick={handleClick}
            />
          </Card>
        </Flex>
      </PageShell>
    </AppLayout>
  );
}
