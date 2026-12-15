import https from "@services/https";
import { useEffect } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import authSlice from "@redux/features/auth/slice";
import Loading from "@components/Loading";
import { Flex } from "antd";
import Wrapper from "@components/Wrapper";

function Logout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const AuthActions = authSlice.actions;

  useEffect(() => {
    // Start revocation while the bearer token is still available.
    void https.post("/auth/security/logout").catch(() => {}).finally(() => dispatch(AuthActions.logout()));
    const timeout = setTimeout(() => {
      navigate("/auth/login", { replace: true });
    }, 1500);
    return () => clearTimeout(timeout);
  }, [dispatch, AuthActions, navigate]);

  return (
    <Flex
      align="center"
      justify="center"
      style={{ height: "100dvh", width: "100vw" }}
    >
      <Wrapper style={{ width: "fit-content", textAlign: "center" }}>
        <Loading />
        <br />
        See you again, Bye!
      </Wrapper>
    </Flex>
  );
}

export default Logout;
