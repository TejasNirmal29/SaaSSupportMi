import { useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { BugOutlined, CheckOutlined, EditOutlined, BulbOutlined, MessageOutlined, QuestionCircleOutlined, RightOutlined, SafetyCertificateOutlined, SendOutlined, StarFilled, StarOutlined } from "@ant-design/icons";
import { useSubmitSupportRequestMutation } from "@redux/api/settingsApi";
import Constants from "@constants";
import "./feedbackPage.css";

const types = [
  { value: "idea", label: "Share an idea", Icon: BulbOutlined },
  { value: "issue", label: "Report a problem", Icon: BugOutlined },
  { value: "general", label: "General feedback", Icon: MessageOutlined },
];
function Sparkles() {
  return <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z" />
    <path d="m20 2 .7 2.3L23 5l-2.3.7L20 8l-.7-2.3L17 5l2.3-.7L20 2Z" />
  </svg>;
}
const tips = [
  "Tell us which page or feature you used.",
  "For a problem, include the steps that led to it.",
  "Share what outcome you expected.",
];

export default function FeedbackPage() {
  const user = useSelector(state => state.auth.user);
  const [type, setType] = useState("idea"), [rating, setRating] = useState(0);
  const [subject, setSubject] = useState(""), [details, setDetails] = useState("");
  const [notice, setNotice] = useState(""), [error, setError] = useState("");
  const [submit, { isLoading }] = useSubmitSupportRequestMutation();

  async function onSubmit(event) {
    event.preventDefault();
    setError(""); setNotice("");
    if (subject.trim().length < 3 || details.trim().length < 10) {
      setError("Enter a subject of at least 3 characters and feedback of at least 10 characters.");
      return;
    }
    try {
      await submit({ kind: "feedback", feedbackType: type, rating: rating || null, subject: subject.trim(), details: details.trim() }).unwrap();
      setType("idea"); setRating(0); setSubject(""); setDetails("");
      setNotice("Thanks for sharing your feedback.");
    } catch (e) { setError(e?.messages?.[0] || "We couldn’t submit your feedback. Please try again."); }
  }

  function moveRating(event, value) {
    const direction = ["ArrowRight", "ArrowUp"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const next = ((value - 1 + direction + 5) % 5) + 1;
    setRating(next);
    event.currentTarget.parentElement.querySelectorAll('[role="radio"]')[next - 1]?.focus();
  }

  return <div className="feedback-page">
    <header className="feedback-page__header">
      <span className="feedback-page__badge"><Sparkles /> We’re listening</span>
      <h1>Feedback &amp; Reviews</h1>
      <p>Tell us what is working well or how we can make SupportMi better for your team.</p>
    </header>
    <div className="feedback-page__layout">
      <section className="feedback-page__form-card">
        <div className="feedback-page__form-heading">
          <span className="feedback-page__heading-icon"><EditOutlined aria-hidden="true" /></span>
          <div><h3>Share your feedback</h3><p>A little detail helps us understand what matters to you.</p></div>
        </div>
        <form className="feedback-page__form" onSubmit={onSubmit}>
          <fieldset>
            <legend>What would you like to share?</legend>
            <div className="feedback-page__types">{types.map(({ value, label, Icon }) =>
              <button key={value} type="button" aria-pressed={type === value} className={"feedback-page__type" + (type === value ? " is-selected" : "")} onClick={() => setType(value)}>
                <Icon aria-hidden="true" /><span>{label}</span>{type === value && <CheckOutlined className="feedback-page__check" aria-hidden="true" />}
              </button>
            )}</div>
          </fieldset>
          <fieldset>
            <legend>How would you rate your experience? <span className="feedback-page__optional">(optional)</span></legend>
            <div className="feedback-page__rating" role="radiogroup" aria-label="Rate your experience">
              {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" role="radio" aria-checked={rating === value}
                aria-label={value + (value === 1 ? " star" : " stars")} className={rating >= value ? "is-filled" : ""} tabIndex={value === (rating || 1) ? 0 : -1}
                onKeyDown={event => moveRating(event, value)} onClick={() => setRating(value)}>
                {rating >= value ? <StarFilled aria-hidden="true" /> : <StarOutlined aria-hidden="true" />}
              </button>)}
              <span>{rating ? rating + " out of 5" : "Select a rating"}</span>
            </div>
            {rating > 0 && <button type="button" className="feedback-page__clear" onClick={() => setRating(0)}>Clear rating</button>}
          </fieldset>
          <div className="feedback-page__field">
            <label htmlFor="feedback-subject">Subject</label>
            <input id="feedback-subject" name="subject" placeholder="A short summary" value={subject} onChange={e => setSubject(e.target.value)} required minLength={3} maxLength={160} />
          </div>
          <div className="feedback-page__field">
            <label htmlFor="feedback-details">Your feedback</label>
            <textarea id="feedback-details" name="details" placeholder="Share what happened, what you expected, or what would make your experience better…" value={details} onChange={e => setDetails(e.target.value)} required minLength={10} maxLength={5000} />
            <small>Please avoid including passwords or other sensitive information.</small>
          </div>
          {error && <div className="feedback-page__alert is-error" role="alert">{error}</div>}
          {notice && <div className="feedback-page__alert is-success" role="status">{notice}</div>}
          <div className="feedback-page__footer">
            <span><SafetyCertificateOutlined aria-hidden="true" /> Your feedback is used to improve SupportMi.</span>
            <button type="submit" disabled={isLoading}><SendOutlined aria-hidden="true" style={{ color: '#ffffff' }} /> {isLoading ? "Submitting…" : "Submit feedback"}</button>
          </div>
        </form>
      </section>
      <aside className="feedback-page__aside">
        <section className="feedback-page__guidance">
          <span className="feedback-page__guidance-icon"><Sparkles /></span>
          <h3>Your feedback moves us forward</h3>
          <p>Your ideas and comments help us make ticketing simpler for every team.</p>
          <ul>{tips.map(tip => <li key={tip}><CheckOutlined aria-hidden="true" /><span>{tip}</span></li>)}</ul>
        </section>
        <section className="feedback-page__help">
          <span className="feedback-page__help-icon"><QuestionCircleOutlined aria-hidden="true" /></span>
          <div><h3>Need help right now?</h3>
            <p>For account, access, or ticketing questions, explore our help guides or speak with an expert.</p>
            {user?.role !== "EMPLOYEE" && <Link className="feedback-page__guide-link" to={Constants.Paths.ADMIN_HELP_GUIDES}>Explore Help &amp; Guidelines <RightOutlined aria-hidden="true" /></Link>}
            <div className="feedback-page__quick-links"><Link to="?section=faq">FAQs</Link><span aria-hidden="true">•</span><Link to="?section=expert">Talk to an Expert</Link></div>
          </div>
        </section>
      </aside>
    </div>
  </div>;
}
