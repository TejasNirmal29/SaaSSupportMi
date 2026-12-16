import { Flex, Grid } from "antd";
import PageHeader from "@components/ui/PageHeader";

const { useBreakpoint } = Grid;

export default function PageShell({
  title,
  subtitle,
  backPath,
  roleTag,
  children,
  extra,
  bounded = false,
}) {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const isTablet = screens.md && !screens.lg;

  return (
    <Flex
      vertical
      className="full-height-with-header"
      style={{ background: "var(--background)", minHeight: 0,
        ...(bounded ? { height: "calc(100dvh - var(--header-height))", overflow: "hidden" } : {}) }}
    >
      <PageHeader
        title={title}
        subtitle={subtitle}
        roleTag={roleTag}
        backPath={backPath}
        extra={extra}
      />

      <Flex
        vertical
        style={{
          flex: 1,
          padding: isMobile
            ? "16px 16px"
            : isTablet
              ? "24px 28px"
              : "32px 40px",
          width: "100%",
          maxWidth: "var(--max-width)",
          margin: "0 auto",
          minHeight: 0,
          overflowY: bounded ? "hidden" : "auto",
          boxSizing: "border-box",
        }}
      >
        {children}
      </Flex>
    </Flex>
  );
}
