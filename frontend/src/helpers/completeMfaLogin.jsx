import { useState } from "react";
import { Button, Input, Modal, QRCode, Radio, Space, Typography, message } from "antd";
import https from "@services/https";
import { completeLogin, refreshSession } from "@redux/features/auth/slice";

export function showBackupCodes(codes) {
  return new Promise(resolve => {
    Modal.info({ title: "Save your MFA backup codes", width: 480, maskClosable: false, closable: false,
      content: <div>
        <Typography.Paragraph>Each code works once. Store these somewhere safe. They will not be shown again.</Typography.Paragraph>
        <div style={{ display: "grid", gap: 6, overflowWrap: "anywhere" }}>{codes.map(c => <Typography.Text code key={c}>{c}</Typography.Text>)}</div>
      </div>, okText: "I saved these codes", onOk: resolve });
  });
}

function VerificationInput({ onChange, onLost }) {
  const [backup, setBackup] = useState(false);
  const [value, setValue] = useState("");
  return <Space direction="vertical" style={{ width: "100%" }}>
    <Radio.Group value={backup} onChange={e => { setBackup(e.target.value); setValue(""); onChange("", e.target.value); }}>
      <Radio value={false}>Authenticator</Radio><Radio value={true}>Backup code</Radio>
    </Radio.Group>
    <Input autoFocus value={value} autoComplete="one-time-code" aria-label={backup ? "Backup code" : "Authenticator code"}
      placeholder={backup ? "Enter a saved backup code" : "Six-digit code"} maxLength={64}
      onChange={e => { const v = backup ? e.target.value : e.target.value.replace(/\D/g, "").slice(0, 6); setValue(v); onChange(v, backup); }} />
    {onLost && <Button type="link" onClick={onLost}>Lost authenticator?</Button>}
  </Space>;
}

async function reenroll(challenge) {
  const setup = (await https.post("/auth/security/mfa-recovery/enroll", { challenge })).data;
  return new Promise((resolve, reject) => {
    let code = "";
    Modal.confirm({ title: "Enroll a new authenticator", width: 450, maskClosable: false,
      content: <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text>Scan with your authenticator app. Manual key</Typography.Text>
        <div style={{ background: "white", padding: 12, width: "fit-content" }}><QRCode value={setup.uri} bordered={false} /></div>
        <Typography.Text code>{setup.secret}</Typography.Text>
        <Input aria-label="Authenticator code" inputMode="numeric" maxLength={6} placeholder="Six-digit code" onChange={e => { code = e.target.value; }} />
      </Space>, okText: "Verify and enroll", onCancel: () => reject(new Error("Enrollment cancelled")),
      onOk: async () => {
        if (!/^\d{6}$/.test(code)) { message.error("Enter a six-digit code."); throw Error("Invalid code"); }
        try {
          const result = await https.post("/auth/security/mfa-recovery/enroll", { challenge, code, setupId: setup.setupId });
          await showBackupCodes(result.data.backupCodes);
          resolve(result);
        } catch (e) { message.error(e.messages?.[0] || "Enrollment failed"); throw e; }
      } });
  });
}

export async function completeMfaIfNeeded(response, dispatch, allowRecovery = true) {
  if (response.data?.mfaEnrollmentRequired) {
    const result = await reenroll(response.data.challenge);
    dispatch(completeLogin(result.data));
    await dispatch(refreshSession());
    return result;
  }
  if (!response.data?.mfaRequired) return response;
  return new Promise((resolve, reject) => {
    let code = "", backup = false, dialog;
    const lost = async () => {
      try {
        await https.post("/auth/security/mfa-recovery/request", { challenge: response.data.challenge });
        message.success("Recovery requested. Contact your organization system administrator to verify your identity.");
        dialog.destroy(); reject(new Error("Recovery requested"));
      } catch (e) { message.error(e.messages?.[0] || "Recovery request unavailable. Contact support."); }
    };
    dialog = Modal.confirm({ title: "Verify your sign-in", content: <VerificationInput
      onChange={(v, b) => { code = v; backup = b; }} onLost={allowRecovery ? lost : undefined} />,
      okText: "Verify", onCancel: () => reject(new Error("Verification cancelled")),
      onOk: async () => {
        if (!code || (!backup && !/^\d{6}$/.test(code))) { message.error("Enter a valid code."); throw Error("Invalid code"); }
        try {
          const result = await https.post("/auth/security/verify", { challenge: response.data.challenge,
            ...(backup ? { backupCode: code } : { code }) });
          dispatch(completeLogin(result.data));
          await dispatch(refreshSession());
          resolve(result);
        } catch (e) { message.error(e.messages?.[0] || "Verification failed"); throw e; }
      } });
  });
}
