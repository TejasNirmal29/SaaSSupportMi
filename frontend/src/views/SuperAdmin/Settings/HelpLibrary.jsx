import { useMemo, useState } from "react";
import { Alert, Button, Card, Collapse, Empty, Input, Spin, Typography } from "antd";
import { ExportOutlined, PlayCircleFilled, QuestionCircleOutlined, SearchOutlined, YoutubeOutlined } from "@ant-design/icons";
import { useGetSupportResourcesQuery, useGetSupportVideosQuery } from "@redux/api/settingsApi";
import "./settingsDetails.css";

const faq = [
  ["Getting started", "How do I sign in to SupportMi?", "Open the organization sign-in page and enter your organization details and account credentials. Contact your administrator if you do not know your organization name."],
  ["Getting started", "Why can’t I see a page or action?", "Your available pages depend on your role, permissions, branch access and your organization’s plan. Ask an organization administrator to review your access."],
  ["Tickets", "How do I create a ticket?", "Open New Ticket, enter the customer and issue details, choose the appropriate category and priority, and submit the ticket. Required fields are shown on the form."],
  ["Tickets", "How do I track a ticket?", "Open Tickets and search or filter the list. Select a ticket to review its status, activity and available actions."],
  ["Tickets", "How do I handle an SLA alert?", "Open SLA Alerts to review tickets approaching or exceeding their targets. Check the ticket details and coordinate with the assigned team."],
  ["Teams & branches", "How do I add a team member?", "Open Teams or your organization’s team settings and use the available add-member action. Assign the appropriate role and branch. An administrator can help if you lack permission."],
  ["Teams & branches", "How do I change ticket categories?", "Open Settings, then My organization and Ticket categories. Administrators with the required permissions can manage the categories used for tickets."],
  ["Account & security", "How do I change my password?", "Open Settings, then Security & connections and Change password. Follow the prompts to confirm your current password and choose a new one."],
  ["Account & security", "How do I enable MFA?", "Open Settings, then Security & connections and MFA authentication. Set up your authenticator and verify the six-digit code."],
  ["Account & security", "How do I sign out another device?", "Open Settings, then Security & connections and Devices & Sessions. Sign out the device you no longer use, or choose Log out all devices and confirm your identity."],
  ["Reports & billing", "Where can I review reports?", "Open Reports to review the available ticket and team reporting views. Access depends on your role and plan."],
  ["Reports & billing", "Where can I manage my subscription?", "Open Settings, then My organization and Billing & subscription. An authorized organization administrator can review plan and payment options."],
];

export function FaqPage() {
  const query = useGetSupportResourcesQuery();
  const [search, setSearch] = useState(""), [category, setCategory] = useState("All questions");
  const items = useMemo(() => [
    ...faq.map(([category, title, content], index) => ({ id: "built-in-" + index, category, title, content })),
    ...(Array.isArray(query.data?.data) ? query.data.data.filter(x => x.kind === "faq").map(x => ({ ...x, category: "More questions" })) : []),
  ], [query.data]);
  const categories = ["All questions", ...new Set(items.map(x => x.category))];
  const q = search.trim().toLowerCase();
  const visible = items.filter(x => (category === "All questions" || x.category === category) && (!q || (x.title + " " + x.content + " " + x.category).toLowerCase().includes(q)));
  return <Card className="settings-hub__panel settings-details" bordered={false}>
    <div className="settings-details__banner"><span className="settings-details__icon"><QuestionCircleOutlined /></span>
      <div><Typography.Title level={4}>Frequently Asked Questions</Typography.Title><Typography.Text type="secondary">Answers for common SupportMi tasks and account questions.</Typography.Text></div>
    </div>
    <Input prefix={<SearchOutlined />} placeholder="Search FAQs" aria-label="Search FAQs" value={search} allowClear onChange={e => setSearch(e.target.value)} />
    <div className="settings-details__chips">{categories.map(c => <Button key={c} type={category === c ? "primary" : "default"} shape="round" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</Button>)}</div>
    {query.isLoading && <Spin />}
    {query.isError && <Alert type="warning" message="Additional questions could not be loaded." action={<Button onClick={query.refetch}>Retry</Button>} />}
    {visible.length ? <Collapse className="settings-details__faq" items={visible.map(x => ({ key: x.id, label: x.title, children: <Typography.Paragraph>{x.content}</Typography.Paragraph> }))} />
      : <Empty description="No matching questions. Try another search or topic." />}
  </Card>;
}

export function VideosPage() {
  const query = useGetSupportVideosQuery();
  const resources = useGetSupportResourcesQuery();
  const [search, setSearch] = useState("");
  const data = query.data?.data;
  const videos = Array.isArray(data?.videos) ? data.videos : [];
  const visible = videos.filter(x => x.title.toLowerCase().includes(search.trim().toLowerCase()));
  const additional = (Array.isArray(resources.data?.data) ? resources.data.data : [])
    .filter(x => x.kind === "video" && /^https:\/\/(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[A-Za-z0-9_-]{11}([&?].*)?$/.test(x.content))
    .filter(x => x.title.toLowerCase().includes(search.trim().toLowerCase()));
  return <Card className="settings-hub__panel settings-details" bordered={false}>
    <div className="settings-details__banner">
      <span className="settings-details__icon"><YoutubeOutlined /></span>
      <div className="settings-details__grow"><Typography.Title level={4}>SupportMi video guides</Typography.Title><Typography.Text type="secondary">Watch walkthroughs and product guides from Racca Infotech.</Typography.Text></div>
      {data?.playlistUrl && <Button href={data.playlistUrl} target="_blank" rel="noopener noreferrer" icon={<ExportOutlined />}>View playlist</Button>}
    </div>
    {query.isLoading && <Spin />}
    {query.isError && <Alert type="error" showIcon message="Could not load video guides." action={<Button onClick={query.refetch}>Retry</Button>} />}
    {data && <>
      <div className="settings-details__filters"><Input prefix={<SearchOutlined />} placeholder="Search video guides by topic or module" aria-label="Search video guides" allowClear value={search} onChange={e => setSearch(e.target.value)} />
        <Typography.Text type="secondary">Showing {visible.length} of {videos.length} videos</Typography.Text></div>
      {visible.length ? <div className="settings-details__videos">{visible.map(v => <a key={v.id} className="settings-details__video" href={"https://www.youtube.com/watch?v=" + v.id} target="_blank" rel="noopener noreferrer" aria-label={"Watch " + v.title + " on YouTube"}>
        <div className="settings-details__thumbnail"><img src={v.thumbnail || "https://i.ytimg.com/vi/" + v.id + "/hqdefault.jpg"} alt="" loading="lazy" />
          <PlayCircleFilled className="settings-details__play" />{v.duration && <span className="settings-details__duration">{v.duration}</span>}</div>
        <div className="settings-details__video-copy"><Typography.Text strong>{v.title}</Typography.Text>
          {v.publishedAt && <div className="settings-details__muted">{new Date(v.publishedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</div>}</div>
      </a>)}</div> : <Empty description={search ? "No videos match your search." : "No videos available."} />}
      {data.source === "snapshot" && <Typography.Paragraph type="secondary" className="settings-details__note">This library uses the saved playlist listing. Open the playlist for the latest videos.</Typography.Paragraph>}
      {additional.length > 0 && <section className="settings-details__additional">
        <Typography.Title level={5}>Additional video guides</Typography.Title>
        {additional.map(x => <p key={x.id}><Typography.Link href={x.content} target="_blank" rel="noopener noreferrer">{x.title} <ExportOutlined /></Typography.Link></p>)}
      </section>}
    </>}
  </Card>;
}
