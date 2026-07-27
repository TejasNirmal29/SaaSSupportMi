import Constants from "@constants";
import dayjs from "dayjs";
import { toUserMessage } from "@helpers/apiErrors";

class CommonHelpers {
  /** User-facing API error text (delegates to toUserMessage). */
  static errorHandler = (err) => toUserMessage(err);

  static hasRole = (user, role) => {
    const validRoles = Object.values(Constants.Role);

    if (!validRoles.includes(role)) {
      if (import.meta.env.DEV) {
        console.warn(
          `Role "${role}" is not defined in Constants.Role. Valid roles are: ${validRoles.join(", ")}`,
        );
      }
    }
    return user?.role === role;
  };

  static formatDate = (date) => {
    return dayjs(date).format("DD-MMM-YYYY");
  };
}

export default CommonHelpers;
