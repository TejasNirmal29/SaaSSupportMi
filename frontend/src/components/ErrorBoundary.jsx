import { Component } from "react";
import { Button, Result } from "antd";

/**
 * Catches render errors so the SPA does not go blank.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error("[ErrorBoundary]", error, info);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false });
    window.location.assign("/");
  };

  render() {
    if (this.state.hasError) {
      return (
        <Result
          status="error"
          title="Something went wrong"
          subTitle="An unexpected error occurred. You can return home and try again."
          extra={
            <Button type="primary" onClick={this.handleReset}>
              Go home
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}
