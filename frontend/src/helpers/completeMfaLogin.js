import { createElement } from "react";
import { Input, Modal, message } from "antd";
import https from "@services/https";
import { completeLogin } from "@redux/features/auth/slice";

export async function completeMfaIfNeeded(response, dispatch) {
  if (!response.data?.mfaRequired) return response;
  return new Promise((resolve, reject) => {
    let code = "";
    Modal.confirm({
      title: "Verify authenticator code",
      content: createElement(Input, { autoFocus: true, maxLength: 6, placeholder: "6-digit code", onChange: e => { code = e.target.value.trim(); } }),
      okText: "Verify",
      onCancel: () => reject(new Error("Verification cancelled")),
      onOk: async () => {
        try {
          const result = await https.post("/auth/security/verify", { challenge: response.data.challenge, code });
          dispatch(completeLogin(result.data));
          resolve(result);
        } catch (error) {
          message.error(error.messages?.[0] || "Verification failed");
          throw error;
        }
      },
    });
  });
}
