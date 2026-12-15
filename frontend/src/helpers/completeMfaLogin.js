import { createElement } from "react";
import { Input, Modal, message } from "antd";
import https from "@services/https";
import { completeLogin, refreshSession } from "@redux/features/auth/slice";

export async function completeMfaIfNeeded(response, dispatch) {
  if (!response.data?.mfaRequired) return response;
  return new Promise((resolve, reject) => {
    let code = "";
    Modal.confirm({
      title: "Verify authenticator code",
      content: createElement(Input, {
        autoFocus: true, maxLength: 6, inputMode: "numeric", autoComplete: "one-time-code",
        placeholder: "6-digit code", "aria-label": "Authenticator code",
        onChange: e => { code = e.target.value.replace(/\D/g, "").slice(0, 6); },
      }),
      okText: "Verify",
      onCancel: () => { code = ""; reject(new Error("Verification cancelled")); },
      onOk: async () => {
        if (!/^\d{6}$/.test(code)) {
          message.error("Enter a six-digit authenticator code.");
          throw new Error("Invalid code format");
        }
        try {
          const result = await https.post("/auth/security/verify", { challenge: response.data.challenge, code });
          code = "";
          dispatch(completeLogin(result.data));
          await dispatch(refreshSession());
          resolve(result);
        } catch (error) {
          message.error(error.messages?.[0] || "Verification failed");
          throw error;
        }
      },
    });
  });
}
