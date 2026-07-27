import { Spin } from "antd";

function Loading({ ...rest }) {
  return <Spin spinning {...rest} />;
}

export default Loading;
