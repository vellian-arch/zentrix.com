import React, { useEffect, useMemo, useState } from "react";
import { useMarketplace } from "../context/MarketplaceContext";
import WorkspaceShell from "../components/WorkspaceShell";
import type { PublicFreelancerProfile } from "../shared/types";

type Tab = "matching" | "interviews" | "community";
type Interview = {
  id: string; applicationId: string; jobTitle: string; freelancerId: string;
  freelancerName: string; organizerId: string; organizerName: string;
  scheduledAt: string; durationMinutes: number; meetingUrl?: string; notes?: string;
  status: "PROPOSED" | "ACCEPTED" | "DECLINED" | "CANCELLED"; createdAt: string;
};
type CommunityComment = { id: string; authorName: string; authorRole: string; body: string; createdAt: string };
type CommunityPost = {
  id: string; authorName: string; authorRole: string; body: string; tags: string[];
  createdAt: string; comments: CommunityComment[]; likesCount: number; likedByMe: boolean;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init, credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", ...(init?.headers as Record<string, string> | undefined) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.message === "string" ? payload.message : "Request failed");
  return payload as T;
}

function scoreMatch(profile: PublicFreelancerProfile, skills: string[]) {
  const profileSkills = new Set(profile.skills.map((skill) => skill.name.trim().toLowerCase()));
  const required = [...new Set(skills.map((skill) => skill.trim().toLowerCase()).filter(Boolean))];
  const overlap = required.filter((skill) => profileSkills.has(skill)).length;
  const skillScore = required.length ? (overlap / required.length) * 70 : 35;
  const verifiedScore = profile.identityVerified ? 10 : 0;
  const availabilityScore = profile.availability === "AVAILABLE" ? 15 : profile.availability === "LIMITED" ? 8 : 0;
  const experienceScore = Math.min(5, profile.skills.reduce((max, skill) => Math.max(max, skill.yearsExperience), 0) / 2);
  return { score: Math.min(100, Math.round(skillScore + verifiedScore + availabilityScore + experienceScore)), overlap, required: required.length };
}

export default function NetworkHub() {
  const { data, refresh } = useMarketplace();
  const user = data?.currentUser;
  const role = user?.role;
  const hiring = role === "COMPANY" || role === "INDIVIDUAL_CLIENT" || role === "ADMIN";
  const [tab, setTab] = useState<Tab>(hiring ? "matching" : "interviews");
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [postBody, setPostBody] = useState("");
  const [postTags, setPostTags] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [schedule, setSchedule] = useState({ applicationId: "", date: "", time: "10:00", durationMinutes: "30", meetingUrl: "", notes: "" });

  const applications = data?.applications ?? [];
  const profiles = data?.publicFreelancerProfiles ?? {};
  const jobs = data?.jobs ?? [];
  const myJobs = jobs.filter((job) => role === "ADMIN" ||
    (role === "INDIVIDUAL_CLIENT" ? job.clientUserId === user?.id :
      role === "COMPANY" ? job.organizationId === user?.organizationId : false));
  const myApplications = applications.filter((application) => myJobs.some((job) => job.id === application.jobId));
  const matchResults = useMemo(() => myJobs.flatMap((job) => {
    const candidates = Object.values(profiles).map((profile) => ({ profile, ...scoreMatch(profile, job.requiredSkills ?? []) }))
      .filter((candidate) => candidate.profile.availability !== "BOOKED")
      .sort((a, b) => b.score - a.score);
    return candidates.slice(0, 8).map((candidate) => ({ job, ...candidate }));
  }), [myJobs, profiles]);

  async function refreshNetwork() {
    const [interviewResult, postResult] = await Promise.all([
      request<{ interviews: Interview[] }>("/api/network/interviews"),
      request<{ posts: CommunityPost[] }>("/api/community/posts"),
    ]);
    setInterviews(interviewResult.interviews);
    setPosts(postResult.posts);
  }

  useEffect(() => { void refreshNetwork().catch((err) => setError(err.message)); }, []);

  async function createInterview(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const scheduledAt = new Date(`${schedule.date}T${schedule.time}:00`).toISOString();
      await request("/api/network/interviews", { method: "POST", body: JSON.stringify({
        applicationId: schedule.applicationId, scheduledAt,
        durationMinutes: Number(schedule.durationMinutes), meetingUrl: schedule.meetingUrl, notes: schedule.notes,
      }) });
      setSchedule({ applicationId: "", date: "", time: "10:00", durationMinutes: "30", meetingUrl: "", notes: "" });
      setNotice("Interview invitation sent inside ZENTRIX."); await refresh(); await refreshNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not schedule interview"); }
    finally { setBusy(false); }
  }

  async function updateInterview(interviewId: string, status: "ACCEPTED" | "DECLINED" | "CANCELLED") {
    setBusy(true); setError(""); setNotice("");
    try {
      await request(`/api/network/interviews/${encodeURIComponent(interviewId)}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(`Interview ${status.toLowerCase()}.`); await refreshNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update interview"); }
    finally { setBusy(false); }
  }

  async function publishPost(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/community/posts", { method: "POST", body: JSON.stringify({
        body: postBody, tags: postTags.split(",").map((tag) => tag.trim()).filter(Boolean),
      }) });
      setPostBody(""); setPostTags(""); setNotice("Your community post is live."); await refreshNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not publish post"); }
    finally { setBusy(false); }
  }

  async function addComment(postId: string) {
    const body = commentDrafts[postId] ?? ""; if (!body.trim()) return;
    setBusy(true); setError("");
    try {
      await request(`/api/community/posts/${encodeURIComponent(postId)}/comments`, { method: "POST", body: JSON.stringify({ body }) });
      setCommentDrafts((current) => ({ ...current, [postId]: "" })); await refreshNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not add comment"); }
    finally { setBusy(false); }
  }

  async function toggleLike(postId: string) {
    try {
      await request(`/api/community/posts/${encodeURIComponent(postId)}/like`, { method: "POST" }); await refreshNetwork();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update appreciation"); }
  }

  const navItems = [
    ...(hiring ? [{ label: "Talent Matching", to: "#matching", active: tab === "matching", onClick: () => setTab("matching") }] : []),
    { label: "Interviews", to: "#interviews", active: tab === "interviews", onClick: () => setTab("interviews") },
    { label: "Developer Community", to: "#community", active: tab === "community", onClick: () => setTab("community") },
  ];

  return (
    <WorkspaceShell workspace={role === "ADMIN" ? "Admin" : role === "COMPANY" ? "Company" : role === "INDIVIDUAL_CLIENT" ? "Individual Client" : "Freelancer"}
      breadcrumb="ZENTRIX Network" navItems={navItems}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#6757C8]">ZENTRIX NETWORK</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2459]">Connect. Collaborate. Grow.</h1>
          <p className="mt-2 text-sm text-[#59617F]">Discover relevant talent, coordinate interviews and share knowledge with the developer community.</p>
        </div>
        {notice && <div role="status" className="rounded-xl border border-[#DCE5F5] bg-white p-3 text-sm text-[#1C2459]">{notice}</div>}
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        <div className="flex flex-wrap gap-2">
          {navItems.map((item) => <button key={item.label} onClick={item.onClick} className={`rounded-lg px-4 py-2 text-sm font-semibold ${item.active ? "bg-[#1C2459] text-white" : "border border-[#DCE5F5] bg-white text-[#59617F]"}`}>{item.label}</button>)}
        </div>

        {tab === "matching" && hiring && <section className="space-y-4">
          <h2 className="text-lg font-bold text-[#1C2459]">Recommended talent for your projects</h2>
          {matchResults.length === 0 && <p className="rounded-xl border border-[#DCE5F5] bg-white p-5 text-sm text-[#59617F]">Talent recommendations will appear as freelancer profiles become available. Publish a project with required skills to improve matching.</p>}
          {matchResults.map(({ job, profile, score, overlap, required }) => <article key={job.id + profile.userId} className="rounded-xl border border-[#DCE5F5] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-semibold text-[#6757C8]">{job.title}</p><h3 className="mt-1 font-bold text-[#1C2459]">{profile.headline || "Technology professional"}</h3><p className="mt-1 text-xs text-[#59617F]">{profile.location || "Location not specified"} · {profile.availability.toLowerCase()}</p></div>
              <div className="rounded-lg bg-[#F4F7FF] px-3 py-2 text-right"><p className="text-xl font-bold text-[#1C2459]">{score}%</p><p className="text-[10px] text-[#59617F]">skills fit</p></div>
            </div>
            <p className="mt-3 text-sm text-[#59617F]">{profile.bio}</p>
            <p className="mt-2 text-xs text-[#59617F]">{overlap} of {required} required skills matched · {profile.skills.length} listed skills {profile.identityVerified ? "· identity verified" : ""}</p>
            <div className="mt-3 flex flex-wrap gap-2">{profile.skills.slice(0, 8).map((skill) => <span key={skill.id} className="rounded-full bg-[#F4F7FF] px-2.5 py-1 text-xs text-[#1C2459]">{skill.name}</span>)}</div>
            <div className="mt-4 flex flex-wrap gap-3">{profile.githubHandle && <a className="text-xs font-semibold text-[#6757C8] hover:underline" href={`https://github.com/${encodeURIComponent(profile.githubHandle)}`} target="_blank" rel="noreferrer">GitHub profile</a>}{profile.websiteUrl && <a className="text-xs font-semibold text-[#6757C8] hover:underline" href={profile.websiteUrl} target="_blank" rel="noreferrer">Portfolio website</a>}</div>
          </article>)}
        </section>}

        {tab === "interviews" && <section className="space-y-4">
          {(role === "COMPANY" || role === "INDIVIDUAL_CLIENT") && <form onSubmit={createInterview} className="space-y-3 rounded-xl border border-[#DCE5F5] bg-white p-5">
            <h2 className="font-bold text-[#1C2459]">Schedule an interview</h2>
            <select required value={schedule.applicationId} onChange={(e) => setSchedule({ ...schedule, applicationId: e.target.value })} className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm">
              <option value="">Choose a shortlisted applicant</option>
              {myApplications.filter((application) => ["SHORTLISTED", "INTERVIEW"].includes(application.status)).map((application) => <option key={application.id} value={application.id}>{application.freelancerName} · {application.jobTitle}</option>)}
            </select>
            <div className="grid gap-3 sm:grid-cols-3">
              <input required type="date" min={new Date().toISOString().slice(0, 10)} value={schedule.date} onChange={(e) => setSchedule({ ...schedule, date: e.target.value })} className="rounded-lg border border-[#DCE5F5] p-3 text-sm" />
              <input required type="time" value={schedule.time} onChange={(e) => setSchedule({ ...schedule, time: e.target.value })} className="rounded-lg border border-[#DCE5F5] p-3 text-sm" />
              <select value={schedule.durationMinutes} onChange={(e) => setSchedule({ ...schedule, durationMinutes: e.target.value })} className="rounded-lg border border-[#DCE5F5] p-3 text-sm"><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select>
            </div>
            <input type="url" placeholder="Meeting link (optional)" value={schedule.meetingUrl} onChange={(e) => setSchedule({ ...schedule, meetingUrl: e.target.value })} className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm" />
            <textarea placeholder="Interview agenda or notes (optional)" value={schedule.notes} onChange={(e) => setSchedule({ ...schedule, notes: e.target.value })} className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm" rows={2} />
            <button disabled={busy || !schedule.applicationId || !schedule.date} className="rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Send interview invitation</button>
          </form>}
          <h2 className="text-lg font-bold text-[#1C2459]">Your interviews</h2>
          {interviews.length === 0 && <p className="rounded-xl border border-[#DCE5F5] bg-white p-5 text-sm text-[#59617F]">No interviews scheduled yet.</p>}
          {interviews.map((interview) => <article key={interview.id} className="rounded-xl border border-[#DCE5F5] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-[#1C2459]">{interview.jobTitle}</h3><p className="mt-1 text-sm text-[#59617F]">{hiring ? interview.freelancerName : interview.organizerName}</p><p className="mt-2 text-sm text-[#59617F]">{new Date(interview.scheduledAt).toLocaleString()} · {interview.durationMinutes} minutes</p></div><span className="rounded-full bg-[#F4F7FF] px-3 py-1 text-xs font-semibold text-[#1C2459]">{interview.status}</span></div>
            {interview.notes && <p className="mt-3 text-sm text-[#59617F]">{interview.notes}</p>}
            {interview.meetingUrl && <a href={interview.meetingUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-[#6757C8] hover:underline">Open meeting link</a>}
            {interview.status === "PROPOSED" && interview.freelancerId === user?.id && <div className="mt-4 flex gap-2"><button disabled={busy} onClick={() => void updateInterview(interview.id, "ACCEPTED")} className="rounded-lg bg-[#1C2459] px-3 py-2 text-xs font-semibold text-white">Accept</button><button disabled={busy} onClick={() => void updateInterview(interview.id, "DECLINED")} className="rounded-lg border border-[#DCE5F5] px-3 py-2 text-xs font-semibold text-[#59617F]">Decline</button></div>}
            {hiring && ["PROPOSED", "ACCEPTED"].includes(interview.status) && <button disabled={busy} onClick={() => void updateInterview(interview.id, "CANCELLED")} className="mt-4 text-xs font-semibold text-red-600 hover:underline">Cancel interview</button>}
          </article>)}
        </section>}

        {tab === "community" && <section className="space-y-4">
          <form onSubmit={publishPost} className="space-y-3 rounded-xl border border-[#DCE5F5] bg-white p-5">
            <h2 className="font-bold text-[#1C2459]">Share with the developer community</h2>
            <textarea required minLength={3} maxLength={2000} value={postBody} onChange={(e) => setPostBody(e.target.value)} placeholder="Share a technical insight, ask a question, or showcase something you built..." className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm" rows={4} />
            <input value={postTags} onChange={(e) => setPostTags(e.target.value)} placeholder="Topics, separated by commas (e.g. React, AI, Security)" className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm" />
            <button disabled={busy || postBody.trim().length < 3} className="rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Publish post</button>
          </form>
          {posts.length === 0 && <p className="rounded-xl border border-[#DCE5F5] bg-white p-5 text-sm text-[#59617F]">Be the first to start a discussion.</p>}
          {posts.map((post) => <article key={post.id} className="space-y-3 rounded-xl border border-[#DCE5F5] bg-white p-5">
            <div><p className="font-bold text-[#1C2459]">{post.authorName} <span className="font-normal text-[#59617F]">· {post.authorRole.replaceAll("_", " ").toLowerCase()}</span></p><p className="text-xs text-[#59617F]">{new Date(post.createdAt).toLocaleString()}</p></div>
            <p className="whitespace-pre-wrap text-sm leading-6 text-[#303958]">{post.body}</p>
            <div className="flex flex-wrap gap-2">{post.tags.map((tag) => <span key={tag} className="rounded-full bg-[#F4F7FF] px-2.5 py-1 text-xs text-[#6757C8]">#{tag}</span>)}</div>
            <div className="flex items-center gap-4 border-t border-[#DCE5F5] pt-3"><button onClick={() => void toggleLike(post.id)} className="text-xs font-semibold text-[#6757C8] hover:underline">{post.likedByMe ? "You appreciate" : "Appreciate"} · {post.likesCount}</button><span className="text-xs text-[#59617F]">{post.comments.length} comments</span></div>
            <div className="space-y-2">{post.comments.map((comment) => <div key={comment.id} className="rounded-lg bg-[#F4F7FF] p-3"><p className="text-xs font-bold text-[#1C2459]">{comment.authorName}</p><p className="mt-1 text-sm text-[#59617F]">{comment.body}</p></div>)}</div>
            {user && <div className="flex gap-2"><input value={commentDrafts[post.id] ?? ""} onChange={(e) => setCommentDrafts((current) => ({ ...current, [post.id]: e.target.value }))} placeholder="Add a thoughtful comment..." className="min-w-0 flex-1 rounded-lg border border-[#DCE5F5] p-2.5 text-sm" /><button disabled={busy || !(commentDrafts[post.id] ?? "").trim()} onClick={() => void addComment(post.id)} className="rounded-lg bg-[#1C2459] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Comment</button></div>}
          </article>)}
        </section>}
      </div>
    </WorkspaceShell>
  );
}
