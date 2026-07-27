import { Flex } from "antd";
import Constant from "@constants";

const { LOGO_MAIN, LOGO_ALT } = Constant;

export default function Logo({ size = "medium", onClick, className = "" }) {
  const sizeConfig = {
    small: { height: "28px" },
    medium: { height: "36px" },
    large: { height: "48px" },
  };
  const config = sizeConfig[size] || sizeConfig.medium;

  return (
    <Flex
      align="center"
      className={`app-logo ${className}`.trim()}
      style={{ cursor: onClick ? "pointer" : "default" }}
      onClick={onClick}
    >
      <img
        src={LOGO_MAIN}
        alt={LOGO_ALT}
        loading="eager"
        decoding="async"
        className="app-logo__img"
        style={{
          height: config.height,
          width: "auto",
          maxWidth: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />
    </Flex>
  );
}
