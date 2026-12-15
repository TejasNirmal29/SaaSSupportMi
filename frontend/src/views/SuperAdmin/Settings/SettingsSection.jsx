import MfaSettings from "./MfaSettings";
import DeviceSessions from "./DeviceSessions";
import { FaqPage, VideosPage } from "./HelpLibrary";
import ExpertPage from "./ExpertPage";
import FeedbackPage from "./FeedbackPage";

export default function SettingsSection({ section }) {
  if (section === "mfa") return <MfaSettings />;
  if (section === "feedback") return <FeedbackPage />;
  if (section === "devices") return <DeviceSessions />;
  if (section === "faq") return <FaqPage />;
  if (section === "videos") return <VideosPage />;
  if (section === "expert") return <ExpertPage />;
  return null;
}
