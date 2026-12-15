import { completeMfaIfNeeded } from "@helpers/completeMfaLogin";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams, Navigate } from "react-router-dom";
import { Form, Input, Button, Flex, Typography } from "antd";
import {
  UserOutlined,
  LockOutlined,
  EyeInvisibleOutlined,
  EyeTwoTone,
  BankOutlined,
} from "@ant-design/icons";
import Constant from "@constants";
import {
  AuthPage,
  AuthHeader,
  AuthFooter,
  AuthLinkText,
  authInputProps,
} from "@components/AuthLoginLayout";
import { loginAsOrgMember } from "@redux/features/auth/slice";
import { useNotifier } from "@components/NotificationProvider";
import Helpers from "@helpers/common";
import { homePathForRole } from "@helpers/permissions";
import {
  normalizeSlug,
  normalizeSlugInput,
  SLUG_PATTERN,
  SLUG_HINT,
} from "@helpers/orgSlug";

const { Text } = Typography;

const LAST_ORG_SLUG_KEY = "supportmi.lastOrgSlug";

function rememberSlug(slug) {
  try {
    if (slug) localStorage.setItem(LAST_ORG_SLUG_KEY, slug);
  } catch {
    /* ignore */
  }
}

function readRememberedSlug() {
  try {
    return normalizeSlug(localStorage.getItem(LAST_ORG_SLUG_KEY) || "");
  } catch {
    return "";
  }
}

/**
 * Organization login — same pattern as CRMMI:
 * slug (optional when locked from URL) + email + password on one screen.
 */
export default function OrgLogin() {
  const [form] = Form.useForm();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const notify = useNotifier();
  const { orgSlug: routeOrgSlug } = useParams();
  const { loading, token, user } = useSelector((state) => state.auth);

  const querySlug = new URLSearchParams(window.location.search).get("org");
  const slugFromRoute = normalizeSlug(routeOrgSlug);
  const slugLocked = Boolean(slugFromRoute);
  const [initialSlug] = useState(() => slugFromRoute || readRememberedSlug());

  useEffect(() => {
    if (token && user?.role) {
      navigate(homePathForRole(user.role), { replace: true });
    }
  }, [token, user, navigate]);

  useEffect(() => {
    if (slugLocked && slugFromRoute) {
      form.setFieldsValue({ orgSlug: slugFromRoute });
    }
  }, [slugLocked, slugFromRoute, form]);

  // Legacy ?org=demo → canonical /auth/org/demo
  if (!routeOrgSlug && querySlug) {
    return <Navigate to={Constant.orgLoginPath(querySlug)} replace />;
  }

  const onFinish = async (values) => {
    const orgSlug = normalizeSlug(values.orgSlug ?? slugFromRoute);
    if (!orgSlug) {
      notify("error", {
        message: "Login Failed",
        description: "Organization slug is required",
      });
      return;
    }

    try {
      let res = await dispatch(
        loginAsOrgMember({
          email: values.email.trim().toLowerCase(),
          password: values.password,
          orgSlug,
        }),
      ).unwrap();
      res = await completeMfaIfNeeded(res, dispatch);

      rememberSlug(orgSlug);
      notify("success", {
        message: "Welcome Back",
        description: res.data?.greeting || "Login successful",
      });
      navigate(homePathForRole(res.data?.user?.role));
    } catch (err) {
      notify("error", {
        message: "Login Failed",
        description: Helpers.errorHandler(err),
      });
    }
  };

  const subtitle = slugLocked ? (
    <>
      Signing in to organization <strong>{slugFromRoute}</strong>
    </>
  ) : (
    <>Sign in with your organization credentials</>
  );

  return (
    <AuthPage maxWidth={400}>
      <AuthHeader title="Organization Login" subtitle={subtitle} />

      <Form
        form={form}
        layout="vertical"
        onFinish={onFinish}
        requiredMark={false}
        autoComplete="on"
        initialValues={initialSlug ? { orgSlug: initialSlug } : undefined}
      >
        {!slugLocked && (
          <Form.Item
            name="orgSlug"
            extra={SLUG_HINT}
            rules={[
              { required: true, message: "Organization slug is required" },
              {
                pattern: SLUG_PATTERN,
                message: SLUG_HINT,
              },
            ]}
            getValueFromEvent={(e) => normalizeSlugInput(e.target.value)}
          >
            <Input
              {...authInputProps}
              id="orgSlug"
              aria-label="Organization slug"
              prefix={<BankOutlined />}
              placeholder="e.g. acme-support"
              autoComplete="organization"
              autoFocus
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
            />
          </Form.Item>
        )}

        {slugLocked && (
          <>
            <Form.Item name="orgSlug" hidden>
              <Input />
            </Form.Item>
            <Text
              type="secondary"
              style={{ display: "block", marginBottom: 16, fontSize: 13 }}
            >
              Organization: <strong>{slugFromRoute}</strong>
            </Text>
          </>
        )}

        <Form.Item
          name="email"
          rules={[
            { required: true, message: "Email is required" },
            { type: "email", message: "Enter a valid email" },
          ]}
        >
          <Input
            {...authInputProps}
            prefix={<UserOutlined />}
            placeholder="Work Email"
            autoComplete="username"
            autoFocus={slugLocked}
          />
        </Form.Item>

        <Form.Item
          name="password"
          rules={[{ required: true, message: "Password is required" }]}
        >
          <Input.Password
            {...authInputProps}
            prefix={<LockOutlined />}
            placeholder="Password"
            autoComplete="current-password"
            iconRender={(visible) =>
              visible ? (
                <EyeTwoTone twoToneColor="var(--primary)" />
              ) : (
                <EyeInvisibleOutlined />
              )
            }
          />
        </Form.Item>

        <Flex justify="end" style={{ marginTop: -8, marginBottom: 12 }}>
          <Button
            type="link"
            size="small"
            style={{ padding: 0 }}
            onClick={() => navigate(Constant.AuthPaths.FORGOT_PASSWORD)}
          >
            Forgot password?
          </Button>
        </Flex>

        <Button type="primary" htmlType="submit" block loading={loading}>
          Sign In
        </Button>

        <Flex justify="center" style={{ marginTop: 16 }}>
          <AuthLinkText>
            Super Admin?{" "}
            <Button
              type="link"
              style={{ padding: 0 }}
              onClick={() => navigate(Constant.AuthPaths.PLATFORM_LOGIN)}
            >
              Login here
            </Button>
          </AuthLinkText>
        </Flex>

        {slugLocked && (
          <Flex justify="center" style={{ marginTop: 4 }}>
            <AuthLinkText>
              <Button
                type="link"
                style={{ padding: 0 }}
                onClick={() => navigate(Constant.AuthPaths.ORG_LOGIN)}
              >
                Different organization
              </Button>
            </AuthLinkText>
          </Flex>
        )}
      </Form>

      <AuthFooter />
    </AuthPage>
  );
}
