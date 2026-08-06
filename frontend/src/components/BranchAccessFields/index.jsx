import { Col, Form, Row, Select, Typography } from "antd";

const { Text, Title } = Typography;

/**
 * Branch Access block for Create / Edit User.
 * Fields: branchIds (multi), primaryBranchId (from assigned).
 */
export default function BranchAccessFields({
  form,
  options = [],
  title = "Branch Access",
}) {
  const syncPrimary = (ids = []) => {
    const primary = form.getFieldValue("primaryBranchId");
    if (primary && !ids.includes(primary)) {
      form.setFieldsValue({ primaryBranchId: ids[0] ?? undefined });
    } else if (!primary && ids.length) {
      form.setFieldsValue({ primaryBranchId: ids[0] });
    } else if (!ids.length) {
      form.setFieldsValue({ primaryBranchId: undefined });
    }
  };

  return (
    <>
      <Title level={5} style={{ marginBottom: 4 }}>
        {title}
      </Title>
      <Text
        type="secondary"
        style={{ display: "block", marginBottom: 16, fontSize: 13 }}
      >
        Assign the offices this person covers. Primary is used as their default
        on new tickets. Roles with “My branch tickets” can see tickets in any
        assigned branch.
      </Text>

      <Row gutter={[16, 0]}>
        <Col xs={24} md={14}>
          <Form.Item
            name="branchIds"
            label="Assigned branches"
            extra="Select one or more offices"
          >
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select branches"
              options={options}
              maxTagCount="responsive"
              onChange={syncPrimary}
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={10}>
          <Form.Item
            noStyle
            shouldUpdate={(prev, cur) => prev.branchIds !== cur.branchIds}
          >
            {() => {
              const assigned = form.getFieldValue("branchIds") ?? [];
              const primaryOptions = options.filter((o) =>
                assigned.includes(o.value),
              );
              return (
                <Form.Item
                  name="primaryBranchId"
                  label="Primary branch"
                  extra={
                    assigned.length
                      ? "Must be one of the assigned branches"
                      : "Assign branches first"
                  }
                  rules={
                    assigned.length
                      ? [
                          {
                            required: true,
                            message: "Select a primary branch",
                          },
                        ]
                      : []
                  }
                >
                  <Select
                    allowClear={!assigned.length}
                    showSearch
                    optionFilterProp="label"
                    placeholder={
                      assigned.length
                        ? "Select primary"
                        : "Assign branches first"
                    }
                    options={primaryOptions}
                    disabled={!assigned.length}
                  />
                </Form.Item>
              );
            }}
          </Form.Item>
        </Col>
      </Row>
    </>
  );
}
