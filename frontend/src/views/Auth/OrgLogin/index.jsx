import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Form, Input, Button, Flex, Space } from "antd";
import { UserOutlined, LockOutlined, EyeInvisibleOutlined, EyeTwoTone } from "@ant-design/icons";
import { AuthPage, AuthHeader, AuthFooter, authInputProps } from "@components/AuthLoginLayout";
import { loginAsOrgMember, completeLogin } from "@redux/features/auth/slice";
import { useNotifier } from "@components/NotificationProvider";
import { completeMfaIfNeeded } from "@helpers/completeMfaLogin";
import { homePathForRole } from "@helpers/permissions";
import { normalizeSlug } from "@helpers/orgSlug";
import https from "@services/https";
import Constants from "@constants";
import Helpers from "@helpers/common";

export default function OrgLogin() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const notify = useNotifier();
  const { orgSlug } = useParams();
  const { loading, token, user } = useSelector(state => state.auth);
  const [selection, setSelection] = useState(null);
  const [selecting, setSelecting] = useState(false);
  useEffect(() => {
    if (token && user?.role) navigate(homePathForRole(user.role), { replace: true });
  }, [token, user, navigate]);

  const querySlug = new URLSearchParams(window.location.search).get("org");
  if (!orgSlug && querySlug) return <Navigate to={Constants.orgLoginPath(querySlug)} replace />;

  async function finish(response) {
    const completed = await completeMfaIfNeeded(response, dispatch);
    if (completed.data?.token) dispatch(completeLogin(completed.data));
    navigate(homePathForRole(completed.data?.user?.role), { replace: true });
  }
  function report(error) {
    if (error?.message === "Recovery requested" || error?.message === "Verification cancelled" || error?.message === "Enrollment cancelled") return;
    notify("error", { message: "Login Failed", description: Helpers.errorHandler(error) });
  }
  async function onFinish(values) {
    try {
      const payload = { email: values.email.trim().toLowerCase(), password: values.password };
      if (orgSlug) payload.orgSlug = normalizeSlug(orgSlug);
      const response = await dispatch(loginAsOrgMember(payload)).unwrap();
      if (response.data?.organizationSelectionRequired) {
        setSelection(response.data);
        return;
      }
      await finish(response);
    } catch (error) { report(error); }
  }
  async function selectOrganization(userId) {
    setSelecting(true);
    try {
      const response = await https.post("/auth/org/select", { challenge: selection.challenge, userId });
      setSelection(null);
      await finish(response);
    } catch (error) {
      setSelection(null);
      report(error);
    } finally { setSelecting(false); }
  }

  if (selection) return (
    <AuthPage maxWidth={400}>
      <AuthHeader title="Select your organization" subtitle="Choose where you want to sign in." />
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        {selection.organizations.map(org => (
          <Button key={org.userId} block size="large" disabled={selecting} onClick={() => selectOrganization(org.userId)}
            style={{ height: "auto", minHeight: 48, whiteSpace: "normal", textAlign: "left" }}>
            {org.name} — {org.role}
          </Button>
        ))}
        <Button type="link" block disabled={selecting} onClick={() => setSelection(null)}>Back to sign in</Button>
      </Space>
      <AuthFooter />
    </AuthPage>
  );

  return (
    <AuthPage maxWidth={400}>
      <AuthHeader title="Sign in" subtitle="Sign in to your SupportMi account" />
      <Form layout="vertical" onFinish={onFinish} requiredMark={false} autoComplete="on">
        <Form.Item name="email" rules={[{ required: true, message: "Email is required" }, { type: "email", message: "Enter a valid email" }]}>
          <Input {...authInputProps} prefix={<UserOutlined />} placeholder="Email" aria-label="Email" autoComplete="username" autoFocus />
        </Form.Item>
        <Form.Item name="password" rules={[{ required: true, message: "Password is required" }]}>
          <Input.Password {...authInputProps} prefix={<LockOutlined />} placeholder="Password" aria-label="Password"
            autoComplete="current-password" iconRender={visible => visible ? <EyeTwoTone twoToneColor="var(--primary)" /> : <EyeInvisibleOutlined />} />
        </Form.Item>
        <Flex justify="end" style={{ marginTop: -8, marginBottom: 12 }}>
          <Button type="link" size="small" style={{ padding: 0 }} onClick={() => navigate(Constants.AuthPaths.FORGOT_PASSWORD)}>Forgot password?</Button>
        </Flex>
        <Button type="primary" htmlType="submit" block loading={loading}>Sign In</Button>
      </Form>
      <AuthFooter />
    </AuthPage>
  );
}
