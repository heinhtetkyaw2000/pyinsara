"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import * as tus from "tus-js-client";
import OwlReactionBar from "@/components/community/owl-reaction-bar";
import OwlLoader from "@/components/owl-loader";

// Force the browser to paint a video frame as the preview thumbnail:
// append a #t= media fragment (after any signed-URL query string) and
// seek slightly into the video once metadata loads. Without this,
// Android Chrome shows a grey/black poster until play is pressed.
function videoFrameSrc(url: string): string {
  if (!url) return url;
  const base = url.split("#")[0];
  return `${base}#t=0.5`;
}

function seekVideoFrame(event: { currentTarget: HTMLVideoElement }) {
  const video = event.currentTarget;
  try {
    if (video.currentTime < 0.1 && Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = Math.min(0.5, video.duration / 2);
    }
  } catch {
    // Seeking before enough data loads can throw on some browsers;
    // the #t= fragment alone still gives a first frame.
  }
}

type Channel = {
  id: string;
  title: string;
  username: string;
  description: string | null;
  avatar_path: string | null;
  visibility: string;
  owner_id: string;
};

type ChannelMember = {
  user_id: string;
  role: string;
  joined_at: string;
  status?: string | null;
};

type ChannelInvite = {
  id: string;
  invite_code: string;
  expires_at: string;
  max_uses: number;
  used_count: number;
  is_active: boolean;
  created_at: string;
};

type ChannelComment = {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
};

type Post = {
  id: string;
  channel_id: string;
  author_id: string;
  content: string | null;
  media_path: string | null;
  media_name: string | null;
  media_mime: string | null;
  is_pinned: boolean;
  is_edited: boolean;
  is_deleted: boolean;
  created_at: string;
  // Phase 3 column: present only after the Phase 3 SQL runs (select * above).
  scheduled_at?: string | null;
  media_url?: string | null;
};

type ChannelPoll = {
  id: string;
  channel_id: string;
  question: string;
  options: string[];
  created_by: string | null;
  created_at: string;
};

type PollVote = {
  poll_id: string;
  user_id: string;
  option_index: number;
};

type ChannelBan = {
  channel_id: string;
  user_id: string;
  banned_by: string | null;
  created_at: string;
};

export default function ChannelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const channelId = String(params.id);

  const [channel, setChannel] = useState<Channel | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [comments, setComments] = useState<Record<string, ChannelComment[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [userId, setUserId] = useState("");
  const [memberRole, setMemberRole] = useState("");
  const [channelMembers, setChannelMembers] = useState<ChannelMember[]>([]);
  const [channelInvites, setChannelInvites] = useState<ChannelInvite[]>([]);
  const [inviteHours, setInviteHours] = useState("72");
  const [inviteMaxUses, setInviteMaxUses] = useState("1");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [content, setContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadPercent, setUploadPercent] = useState(0);
  const [attachmentMenu, setAttachmentMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [commentsEnabled, setCommentsEnabled] = useState<boolean | null>(null);
  const [channelMuted, setChannelMuted] = useState<boolean | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  // Phase 3 state (all backed by tolerant queries; inactive pre-SQL).
  const [polls, setPolls] = useState<ChannelPoll[]>([]);
  const [pollsAvailable, setPollsAvailable] = useState<boolean | null>(null);
  const [pollVotes, setPollVotes] = useState<Record<string, PollVote[]>>({});
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", "", "", ""]);
  const [pollBusy, setPollBusy] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [albumFiles, setAlbumFiles] = useState<File[]>([]);
  const albumRef = useRef<HTMLInputElement>(null);
  const [bans, setBans] = useState<ChannelBan[]>([]);
  const [bannedSelf, setBannedSelf] = useState(false);
  // private / pending / banned ဖြစ်လျှင် အကြောင်းအရာများကို မဖတ်ဘဲ ပိတ်ထားသည်။
  const [gate, setGate] = useState<"" | "private" | "pending" | "banned">("");
  const [joinApproval, setJoinApproval] = useState<boolean | null>(null);
  const [memberStatus, setMemberStatus] = useState("");
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsReactions, setAnalyticsReactions] = useState<number | null>(null);
  const [analyticsViews, setAnalyticsViews] = useState<number | null>(null);
  const viewRecordedFor = useRef("");
  // Messenger-style long-press action menu (post / comment).
  const [menuTarget, setMenuTarget] = useState<
    { type: "post"; post: Post } | { type: "comment"; comment: ChannelComment } | null
  >(null);
  const menuOpenedAtRef = useRef(0);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!menuTarget) return;
    menuOpenedAtRef.current = Date.now();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuTarget(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuTarget]);

  function startLongPress(open: () => void) {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(open, 500);
  }
  function stopLongPress() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }
  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard unavailable; ignore */
    }
    setMenuTarget(null);
  }

  const galleryRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const documentRef = useRef<HTMLInputElement>(null);
  const hasLoadedOnce = useRef(false);

  const isOwner = !!channel && channel.owner_id === userId;
  const canPost =
    isOwner || memberRole === "owner" || memberRole === "admin";
  const isPending = memberStatus === "pending" && !canPost;

  const loadChannel = useCallback(async () => {
    if (!hasLoadedOnce.current) setLoading(true);
    setError("");

    const { data: auth } = await supabase.auth.getUser();
    const currentUserId = auth.user?.id || "";
    setUserId(currentUserId);

    if (!currentUserId) {
      setError("ချန်နယ် ကြည့်ရန် အကောင့်ဝင်ပါ။");
      setLoading(false);
      hasLoadedOnce.current = true;
      return;
    }

    const { data: channelData, error: channelError } = await supabase
      .from("py_community_channels")
      .select("id,title,username,description,avatar_path,visibility,owner_id")
      .eq("id", channelId)
      .eq("is_active", true)
      .maybeSingle();

    if (channelError || !channelData) {
      setError(channelError?.message || "ချန်နယ် ကို ရှာမတွေ့ပါ။");
      setChannel(null);
      setLoading(false);
      hasLoadedOnce.current = true;
      return;
    }

    const currentChannel = channelData as Channel;
    setChannel(currentChannel);

    const { data: membership } = await supabase
      .from("py_community_channel_members")
      .select("role")
      .eq("channel_id", channelId)
      .eq("user_id", currentUserId)
      .maybeSingle();

    setMemberRole(membership?.role || "");

    // Phase 1 columns may not exist in live DB yet: separate tolerant queries.
    try {
      const { data: settings, error: settingsError } = await supabase
        .from("py_community_channels")
        .select("comments_enabled")
        .eq("id", channelId)
        .maybeSingle();
      setCommentsEnabled(settingsError ? null : (settings?.comments_enabled ?? true));
    } catch {
      setCommentsEnabled(null);
    }
    try {
      const { data: muteRow, error: muteError } = await supabase
        .from("py_community_channel_members")
        .select("is_muted")
        .eq("channel_id", channelId)
        .eq("user_id", currentUserId)
        .maybeSingle();
      setChannelMuted(muteError || !muteRow ? null : !!muteRow.is_muted);
    } catch {
      setChannelMuted(null);
    }

    // Phase 3 tolerant loads: join approval, own member status, ban check,
    // polls + votes, ban list (owner/admin), record own view once.
    const ownerOrAdmin =
      currentChannel.owner_id === currentUserId ||
      membership?.role === "owner" ||
      membership?.role === "admin";
    try {
      const { data: ja, error: jaError } = await supabase
        .from("py_community_channels")
        .select("join_approval")
        .eq("id", channelId)
        .maybeSingle();
      setJoinApproval(jaError ? null : !!(ja as { join_approval?: boolean } | null)?.join_approval);
    } catch { setJoinApproval(null); }
    let memberStatusLocal = "";
    try {
      const { data: st, error: stError } = await supabase
        .from("py_community_channel_members")
        .select("status")
        .eq("channel_id", channelId)
        .eq("user_id", currentUserId)
        .maybeSingle();
      memberStatusLocal = stError ? "" : ((st as { status?: string } | null)?.status || "");
      setMemberStatus(memberStatusLocal);
    } catch { setMemberStatus(""); }
    let bannedLocal = false;
    try {
      const { data: banRow, error: banError } = await supabase
        .from("py_community_channel_bans")
        .select("user_id")
        .eq("channel_id", channelId)
        .eq("user_id", currentUserId)
        .maybeSingle();
      bannedLocal = !banError && !!banRow;
      setBannedSelf(bannedLocal);
    } catch { setBannedSelf(false); }

    // Gate: banned / pending / private non-member ဖြစ်လျှင် posts, comments,
    // polls, members အသေးစိတ်ကို လုံးဝ မဖတ်ဘဲ lock/pending/banned ပြသည်။
    // pending သည် အကြောင်းအရာ ကြည့်ခွင့်အတွက် joined မဟုတ်ပါ။
    const isOwnerLocal = currentChannel.owner_id === currentUserId;
    const joinedLocal =
      isOwnerLocal || (!!membership?.role && memberStatusLocal !== "pending");
    const gateLocal: "" | "private" | "pending" | "banned" =
      bannedLocal && !isOwnerLocal ? "banned"
      : memberStatusLocal === "pending" && !ownerOrAdmin ? "pending"
      : currentChannel.visibility === "private" && !joinedLocal ? "private"
      : "";
    setGate(gateLocal);
    if (gateLocal) {
      setPosts([]);
      setComments({});
      setPolls([]);
      setPollVotes({});
      setChannelMembers([]);
      setChannelInvites([]);
      setBans([]);
      setLoading(false);
      hasLoadedOnce.current = true;
      return;
    }
    try {
      const { data: pollRows, error: pollError } = await supabase
        .from("py_community_channel_polls")
        .select("id,channel_id,question,options,created_by,created_at")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (pollError) {
        setPollsAvailable(false);
        setPolls([]);
        setPollVotes({});
      } else {
        setPollsAvailable(true);
        const loadedPolls = ((pollRows || []) as ChannelPoll[]).map((poll) => ({
          ...poll,
          options: Array.isArray(poll.options) ? poll.options.map(String) : [],
        }));
        setPolls(loadedPolls);
        if (loadedPolls.length) {
          const { data: voteRows, error: voteError } = await supabase
            .from("py_community_poll_votes")
            .select("poll_id,user_id,option_index")
            .in("poll_id", loadedPolls.map((poll) => poll.id));
          const groupedVotes: Record<string, PollVote[]> = {};
          if (!voteError) {
            ((voteRows || []) as PollVote[]).forEach((vote) => {
              (groupedVotes[vote.poll_id] ||= []).push(vote);
            });
          }
          setPollVotes(groupedVotes);
        } else {
          setPollVotes({});
        }
      }
    } catch {
      setPollsAvailable(false);
      setPolls([]);
      setPollVotes({});
    }
    if (ownerOrAdmin) {
      try {
        const { data: banRows, error: banListError } = await supabase
          .from("py_community_channel_bans")
          .select("channel_id,user_id,banned_by,created_at")
          .eq("channel_id", channelId)
          .order("created_at", { ascending: false });
        setBans(banListError ? [] : ((banRows || []) as ChannelBan[]));
      } catch { setBans([]); }
    } else {
      setBans([]);
    }
    if (viewRecordedFor.current !== `${channelId}:${currentUserId}`) {
      viewRecordedFor.current = `${channelId}:${currentUserId}`;
      try {
        await supabase
          .from("py_community_channel_views")
          .upsert(
            { channel_id: channelId, user_id: currentUserId, viewed_at: new Date().toISOString() },
            { onConflict: "channel_id,user_id" }
          );
      } catch { /* views table may not exist yet */ }
    }

    const { data: memberRows, error: membersError } = await supabase
      .from("py_community_channel_members")
      .select("user_id,role,joined_at")
      .eq("channel_id", channelId)
      .order("joined_at", { ascending: true });

    if (membersError) {
      setChannelMembers([]);
      setError(`အဖွဲ့ဝင် စာရင်းဖတ်မရပါ။ ${membersError.message}`);
    } else {
      setChannelMembers((memberRows || []) as ChannelMember[]);
    }

    // Phase 3: merge member statuses tolerantly (column may not exist yet).
    try {
      const { data: statusRows, error: statusError } = await supabase
        .from("py_community_channel_members")
        .select("user_id,status")
        .eq("channel_id", channelId);
      if (!statusError && statusRows) {
        const statusByUser = new Map(
          (statusRows as { user_id: string; status?: string | null }[])
            .map((row) => [row.user_id, row.status || "active"])
        );
        setChannelMembers((old) =>
          old.map((member) => ({ ...member, status: statusByUser.get(member.user_id) || "active" }))
        );
      }
    } catch { /* status column may not exist yet */ }

    if (currentChannel.owner_id === currentUserId || membership?.role === "admin") {
      const { data: inviteRows, error: inviteError } = await supabase
        .from("py_community_channel_invites")
        .select("id,invite_code,expires_at,max_uses,used_count,is_active,created_at")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false });

      if (inviteError) {
        setChannelInvites([]);
        setError(`ဖိတ်ခေါ်စာရင်း ဖတ်မရပါ။ ${inviteError.message}`);
      } else {
        setChannelInvites((inviteRows || []) as ChannelInvite[]);
      }
    } else {
      setChannelInvites([]);
    }

    const { data: postData, error: postError } = await supabase
      .from("py_community_channel_posts")
      .select("*")
      .eq("channel_id", channelId)
      .eq("is_deleted", false)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false });

    if (postError) {
      setError(postError.message);
      setPosts([]);
      setLoading(false);
      hasLoadedOnce.current = true;
      return;
    }

    const rows = (postData || []) as Post[];
    // အနာဂတ် scheduled posts ကို owner/admin မဟုတ်လျှင် signed URL
    // မထုတ်မီကတည်းက ဖယ်ထားသည်။
    const visibleRows = ownerOrAdmin
      ? rows
      : rows.filter(
          (post) =>
            !post.scheduled_at ||
            new Date(post.scheduled_at).getTime() <= Date.now()
        );

    const postsWithMedia = await Promise.all(
      visibleRows.map(async (post) => {
        if (!post.media_path) return { ...post, media_url: null };

        const { data } = await supabase.storage
          .from("py-community-media")
          .createSignedUrl(post.media_path, 3600);

        return { ...post, media_url: data?.signedUrl || null };
      })
    );

    setPosts(postsWithMedia);

    // Phase 3 analytics counts (owner/admin only, tolerant).
    if (currentChannel.owner_id === currentUserId || membership?.role === "admin" || membership?.role === "owner") {
      try {
        if (rows.length) {
          const { count, error: reactionError } = await supabase
            .from("py_community_channel_reactions")
            .select("id", { count: "exact", head: true })
            .in("post_id", rows.map((post) => post.id));
          setAnalyticsReactions(reactionError ? null : (count ?? 0));
        } else {
          setAnalyticsReactions(0);
        }
      } catch { setAnalyticsReactions(null); }
      try {
        const { count, error: viewError } = await supabase
          .from("py_community_channel_views")
          .select("user_id", { count: "exact", head: true })
          .eq("channel_id", channelId);
        setAnalyticsViews(viewError ? null : (count ?? 0));
      } catch { setAnalyticsViews(null); }
    }

    if (visibleRows.length) {
      const { data: commentRows, error: commentError } = await supabase
        .from("py_community_channel_comments")
        .select("id,post_id,user_id,content,created_at")
        .in("post_id", visibleRows.map((post) => post.id))
        .order("created_at", { ascending: true });

      if (commentError) {
        setError(`မှတ်ချက် များဖတ်မရပါ။ ${commentError.message}`);
      } else {
        const grouped: Record<string, ChannelComment[]> = {};
        (commentRows || []).forEach((comment: ChannelComment) => {
          (grouped[comment.post_id] ||= []).push(comment);
        });
        setComments(grouped);
      }
    } else {
      setComments({});
    }

    setLoading(false);
    hasLoadedOnce.current = true;
  }, [channelId]);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadChannel(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadChannel]);

  useEffect(() => {
    void loadChannel();
  }, [loadChannel]);

  // Phase 3: draft autosave per channel (localStorage).
  useEffect(() => {
    try {
      const draft = window.localStorage.getItem(`py-channel-draft-${channelId}`);
      if (draft) setContent(draft);
    } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  useEffect(() => {
    try {
      if (content) {
        window.localStorage.setItem(`py-channel-draft-${channelId}`, content);
      } else {
        window.localStorage.removeItem(`py-channel-draft-${channelId}`);
      }
    } catch { /* storage unavailable */ }
  }, [content, channelId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!channelId) return;
    const channel = supabase
      .channel(`py-community-channel-detail-${channelId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "py_community_channel_posts",
        filter: `channel_id=eq.${channelId}`,
      }, () => { void loadChannel(); })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "py_community_channel_members",
        filter: `channel_id=eq.${channelId}`,
      }, () => { void loadChannel(); })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "py_community_channel_comments",
      }, () => { void loadChannel(); })
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [channelId, loadChannel]);

  async function subscribe() {
    if (!userId || busy || !channel) return;

    if (channel.visibility === "private" && !isOwner) {
      setError("သီးသန့်ချန်နယ်ဖြစ်သောကြောင့် တိုက်ရိုက် စာရင်းသွင်းမရပါ။");
      return;
    }

    setBusy(true);
    setError("");

    // Phase 3: banned users cannot rejoin (tolerant pre-SQL).
    try {
      const { data: banRow, error: banError } = await supabase
        .from("py_community_channel_bans")
        .select("user_id")
        .eq("channel_id", channel.id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!banError && banRow) {
        setBannedSelf(true);
        setError("သင်သည် ဒီ ချန်နယ် မှ ပိတ်ပင် ခံထားရသောကြောင့် ပြန်ဝင်မရပါ။");
        setBusy(false);
        return;
      }
    } catch { /* bans table may not exist yet */ }

    const baseRow = {
      channel_id: channel.id,
      user_id: userId,
      role: "subscriber",
    };
    // Phase 3: join approval -> pending status, retry without it pre-SQL.
    let joinError: { message: string } | null = null;
    if (joinApproval) {
      const pendingInsert = await supabase
        .from("py_community_channel_members")
        .insert({ ...baseRow, status: "pending" });
      if (pendingInsert.error) {
        const retry = await supabase
          .from("py_community_channel_members")
          .insert(baseRow);
        joinError = retry.error;
      }
    } else {
      const plainInsert = await supabase
        .from("py_community_channel_members")
        .insert(baseRow);
      joinError = plainInsert.error;
    }

    if (joinError) {
      setError(joinError.message);
    } else {
      await loadChannel();
    }

    setBusy(false);
  }

  async function unsubscribe() {
    if (!userId || busy || !channel || isOwner) return;

    setBusy(true);
    setError("");

    const { error: leaveError } = await supabase
      .from("py_community_channel_members")
      .delete()
      .eq("channel_id", channel.id)
      .eq("user_id", userId);

    if (leaveError) {
      setError(leaveError.message);
    } else {
      router.replace("/community/channels");
    }

    setBusy(false);
  }

  async function manageChannelAdmin(member: ChannelMember) {
    if (!isOwner || busy || !channel) return;

    const makeAdmin = member.role !== "admin";
    const message = makeAdmin
      ? "ဒီ အဖွဲ့ဝင် ကို ချန်နယ် စီမံသူ ခန့်မှာ သေချာပါသလား?"
      : "ဒီ စီမံသူ ကို စာရင်းသွင်းသူ အဖြစ် ပြန်ပြောင်းမှာ သေချာပါသလား?";

    if (!window.confirm(message)) return;

    setBusy(true);
    setError("");

    const { error: rpcError } = await supabase.rpc(
      "py_community_set_channel_admin",
      {
        p_channel_id: channel.id,
        p_user_id: member.user_id,
        p_make_admin: makeAdmin,
      }
    );

    if (rpcError) {
      setError(`စီမံသူ အခန်းကဏ္ဍ ပြောင်းမရပါ။ ${rpcError.message}`);
    } else {
      await loadChannel();
    }

    setBusy(false);
  }

  async function createChannelInvite() {
    if (!channel || inviteBusy || !(isOwner || memberRole === "admin")) return;

    const hours = Number(inviteHours);
    const maxUses = Number(inviteMaxUses);
    if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
      setError("ဖိတ်ခေါ်လင့်ခ် သက်တမ်းကို 1 မှ 720 နာရီအတွင်း ရွေးပါ။");
      return;
    }
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) {
      setError("အသုံးပြုခွင့်ကို 1 မှ 1000 အတွင်း ရွေးပါ။");
      return;
    }

    setInviteBusy(true);
    setError("");

    const { data, error: inviteError } = await supabase.rpc(
      "py_community_create_channel_invite",
      {
        p_channel_id: channel.id,
        p_expires_hours: hours,
        p_max_uses: maxUses,
      }
    );

    if (inviteError) {
      setError(`ဖိတ်ခေါ်လင့်ခ် ဖန်တီးမရပါ။ ${inviteError.message}`);
    } else {
      const result = Array.isArray(data) ? data[0] : data;
      const code = result?.invite_code;
      if (!code) {
        setError("ဖိတ်ခေါ်လင့်ခ် ဖန်တီးပြီးပါပြီ။ လင့်ခ်ကုဒ်ကို ပြန်မရရှိပါ။ စာမျက်နှာကို ပြန်ဖွင့်ပါ။");
      } else {
        const link = `${window.location.origin}/community/channels/invite/${code}`;
        try {
          await navigator.clipboard.writeText(link);
          window.alert("ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူပြီးပါပြီ။");
        } catch {
          window.prompt("ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူပါ။", link);
        }
        await loadChannel();
      }
    }

    setInviteBusy(false);
  }

  async function revokeChannelInvite(invite: ChannelInvite) {
    if (inviteBusy || !window.confirm("ဒီဖိတ်ခေါ်လင့်ခ်ကို ပိတ်သိမ်းမှာ သေချာပါသလား?")) return;

    setInviteBusy(true);
    setError("");

    const { error: revokeError } = await supabase.rpc(
      "py_community_revoke_channel_invite",
      { p_invite_id: invite.id }
    );

    if (revokeError) {
      setError(`ဖိတ်ခေါ်လင့်ခ် ပိတ်မရပါ။ ${revokeError.message}`);
    } else {
      await loadChannel();
    }

    setInviteBusy(false);
  }

  async function copyChannelInvite(invite: ChannelInvite) {
    const link = `${window.location.origin}/community/channels/invite/${invite.invite_code}`;
    try {
      await navigator.clipboard.writeText(link);
      window.alert("ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူပြီးပါပြီ။");
    } catch {
      window.prompt("ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူပါ။", link);
    }
  }

  async function removeChannelMember(member: ChannelMember) {
    if (!channel || busy || member.role === "owner") return;

    if (member.role === "admin" && !isOwner) {
      setError("စီမံသူ ကို ပိုင်ရှင် သာ ဖယ်ရှားနိုင်ပါတယ်။");
      return;
    }

    if (!window.confirm("ဒီ အဖွဲ့ဝင် ကို ချန်နယ် မှ ဖယ်ရှားမှာ သေချာပါသလား?")) {
      return;
    }

    setBusy(true);
    setError("");

    const { error: rpcError } = await supabase.rpc(
      "py_community_remove_channel_member",
      {
        p_channel_id: channel.id,
        p_user_id: member.user_id,
      }
    );

    if (rpcError) {
      setError(`အဖွဲ့ဝင် ဖယ်ရှားမရပါ။ ${rpcError.message}`);
    } else {
      await loadChannel();
    }

    setBusy(false);
  }

  // ---- Phase 3 actions -----------------------------------------------------
  async function createPoll() {
    if (!channel || !canPost || pollBusy) return;
    const question = pollQuestion.trim();
    const options = pollOptions.map((option) => option.trim()).filter(Boolean);
    if (!question) {
      setError("မဲပေးရန် မေးခွန်း ထည့်ပါ။");
      return;
    }
    if (options.length < 2) {
      setError("ရွေးချယ်စရာ အနည်းဆုံး 2 ခု ထည့်ပါ။");
      return;
    }
    setPollBusy(true);
    setError("");
    try {
      const { error: pollError } = await supabase
        .from("py_community_channel_polls")
        .insert({
          channel_id: channel.id,
          question,
          options,
          created_by: userId,
        });
      if (pollError) throw pollError;
      // Announce as a normal channel post (best effort, never blocks the poll).
      try {
        await supabase.from("py_community_channel_posts").insert({
          channel_id: channel.id,
          author_id: userId,
          content: `📊 မဲပေးရန် - ${question}`,
          media_path: null,
          media_name: null,
          media_mime: null,
        });
      } catch { /* announcement is optional */ }
      setPollQuestion("");
      setPollOptions(["", "", "", ""]);
      setShowPollForm(false);
      await loadChannel();
    } catch {
      setError("မဲပေးရန် ဖန်တီးမရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
    setPollBusy(false);
  }

  async function votePoll(poll: ChannelPoll, optionIndex: number) {
    if (!userId || pollBusy || isPending || !(isOwner || memberRole)) return;
    const mine = (pollVotes[poll.id] || []).find((vote) => vote.user_id === userId);
    setPollBusy(true);
    setError("");
    try {
      if (mine && mine.option_index === optionIndex) {
        const { error: deleteError } = await supabase
          .from("py_community_poll_votes")
          .delete()
          .eq("poll_id", poll.id)
          .eq("user_id", userId);
        if (deleteError) throw deleteError;
      } else {
        const { error: voteError } = await supabase
          .from("py_community_poll_votes")
          .upsert(
            { poll_id: poll.id, user_id: userId, option_index: optionIndex },
            { onConflict: "poll_id,user_id" }
          );
        if (voteError) throw voteError;
      }
      await loadChannel();
    } catch {
      setError("မဲပေးမရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
    setPollBusy(false);
  }

  async function banMember(member: ChannelMember) {
    if (!channel || busy || member.role === "owner") return;
    if (member.role === "admin" && !isOwner) {
      setError("စီမံသူ ကို ပိုင်ရှင် သာ ပိတ်ပင်နိုင်ပါတယ်။");
      return;
    }
    if (!window.confirm("ဒီ အဖွဲ့ဝင် ကို ပိတ်ပင်မှာ သေချာပါသလား? ချန်နယ် မှ ဖယ်ရှားပြီး ပြန်ဝင်ခွင့် ပိတ်ပါမည်။")) return;
    setBusy(true);
    setError("");
    let banSaved = true;
    try {
      const { error: banError } = await supabase
        .from("py_community_channel_bans")
        .upsert(
          { channel_id: channel.id, user_id: member.user_id, banned_by: userId },
          { onConflict: "channel_id,user_id" }
        );
      if (banError) banSaved = false;
    } catch { banSaved = false; }
    const { error: rpcError } = await supabase.rpc(
      "py_community_remove_channel_member",
      { p_channel_id: channel.id, p_user_id: member.user_id }
    );
    if (rpcError) {
      setError(`အဖွဲ့ဝင် ဖယ်ရှားမရပါ။ ${rpcError.message}`);
    } else {
      if (!banSaved) {
        setError("အဖွဲ့ဝင် ကို ဖယ်ရှားပြီးပါပြီ။ ပိတ်ပင်မှတ်တမ်း သိမ်းမရသေးပါ (ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ ပြန်ဝင်ခွင့် ပိတ်နိုင်ပါမည်)။");
      }
      await loadChannel();
    }
    setBusy(false);
  }

  async function unbanMember(ban: ChannelBan) {
    if (!channel || busy) return;
    if (!window.confirm("ဒီသူ၏ ပိတ်ပင် ကို ဖြုတ်မှာ သေချာပါသလား?")) return;
    setBusy(true);
    setError("");
    try {
      const { error: unbanError } = await supabase
        .from("py_community_channel_bans")
        .delete()
        .eq("channel_id", channel.id)
        .eq("user_id", ban.user_id);
      if (unbanError) throw unbanError;
      await loadChannel();
    } catch {
      setError("ပိတ်ပင်ဖြုတ်မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
    setBusy(false);
  }

  async function toggleJoinApproval() {
    if (!channel || busy || !canPost) return;
    const next = !(joinApproval ?? false);
    const previous = joinApproval;
    setJoinApproval(next);
    try {
      const { error: updateError } = await supabase
        .from("py_community_channels")
        .update({ join_approval: next })
        .eq("id", channel.id);
      if (updateError) throw updateError;
    } catch {
      setJoinApproval(previous);
      setError("ဝင်ခွင့်အတည်ပြုစနစ် ဖွင့်/ပိတ် မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function approveMember(member: ChannelMember) {
    if (!channel || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase
        .from("py_community_channel_members")
        .update({ status: "active" })
        .eq("channel_id", channel.id)
        .eq("user_id", member.user_id);
      if (updateError) throw updateError;
      await loadChannel();
    } catch {
      setError("အတည်ပြုမရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
    setBusy(false);
  }

  async function rejectMember(member: ChannelMember) {
    if (!channel || busy) return;
    if (!window.confirm("ဒီဝင်ခွင့်တောင်းဆိုမှုကို ငြင်းပယ်မှာ သေချာပါသလား?")) return;
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc(
      "py_community_remove_channel_member",
      { p_channel_id: channel.id, p_user_id: member.user_id }
    );
    if (rpcError) {
      // Fall back to a direct delete (may be allowed by RLS).
      const { error: deleteError } = await supabase
        .from("py_community_channel_members")
        .delete()
        .eq("channel_id", channel.id)
        .eq("user_id", member.user_id);
      if (deleteError) {
        setError(`ငြင်းပယ်မရပါ။ ${rpcError.message}`);
      } else {
        await loadChannel();
      }
    } else {
      await loadChannel();
    }
    setBusy(false);
  }

  function chooseAlbum(files: FileList | null) {
    setAttachmentMenu(false);
    if (!files || files.length === 0) return;
    const images = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (images.length !== files.length) {
      setError("ဓာတ်ပုံစု အတွက် ဓာတ်ပုံများကိုသာ ရွေးပါ။");
      return;
    }
    if (images.some((file) => file.size > 50 * 1024 * 1024)) {
      setError("ဓာတ်ပုံတစ်ပုံလျှင် 50MB ထက် မကျော်ရပါ။");
      return;
    }
    if (images.length > 10) {
      setError("ဓာတ်ပုံစု တစ်ကြိမ်လျှင် ဓာတ်ပုံ 10 ပုံအထိသာ တင်နိုင်ပါတယ်။");
      return;
    }
    setError("");
    clearSelectedFile();
    setAlbumFiles(images);
  }

  function clearSelectedFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setSelectedFile(null);
    setUploadPercent(0);
  }

  function chooseFile(file: File | null) {
    setAttachmentMenu(false);
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setError("");
    setAlbumFiles([]);
    setSelectedFile(file);
    setUploadPercent(0);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function shareLocation() {
    setAttachmentMenu(false);

    if (!navigator.geolocation) {
      setError("ဒီဖုန်း ဘရောက်ဆာ မှာ တည်နေရာ အသုံးမပြုနိုင်ပါ။");
      return;
    }

    setError("");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        setContent(
          `[[py-location]]${JSON.stringify({ latitude, longitude })}`
        );
      },
      (geoError) => {
        setError(
          geoError.code === 1
            ? "တည်နေရာ ခွင့်ပြုချက် မရပါ။ ဖုန်း ဆက်တင်မှ ခွင့်ပြုပေးပါ။"
            : "လက်ရှိ တည်နေရာ ကို ရယူမရပါ။ ထပ်ကြိုးစားပါ။"
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function shareContact() {
    setAttachmentMenu(false);
    const term = window.prompt("မျှဝေမည့်သူ၏ အမည် သို့မဟုတ် အသုံးပြုသူအမည် ကို ရှာပါ။");
    if (!term?.trim()) return;

    const query = term.trim();
    const [{ data: byUsername }, { data: byName }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username")
        .ilike("username", `%${query}%`).limit(10),
      supabase.from("profiles").select("id,full_name,username")
        .ilike("full_name", `%${query}%`).limit(10),
    ]);

    const matches = Array.from(
      new Map([...(byUsername || []), ...(byName || [])]
        .map((profile) => [profile.id, profile])).values()
    ).filter((profile) => profile.id !== userId);

    if (!matches.length) {
      setError("ရှာဖွေထားသော အဆက်အသွယ် ကို မတွေ့ပါ။");
      return;
    }

    const choices = matches.map((profile, index) =>
      `${index + 1}. ${profile.full_name || profile.username || "အမည်မရှိ"}${profile.username ? ` (@${profile.username})` : ""}`
    ).join("\n");

    const answer = window.prompt(`မျှဝေမည့် အဆက်အသွယ် နံပါတ်ကို ရွေးပါ။\n${choices}`);
    if (!answer) return;

    const index = Number(answer) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= matches.length) {
      setError("အဆက်အသွယ် နံပါတ် မှားယွင်းနေပါတယ်။");
      return;
    }

    const profile = matches[index];
    setContent(
      `[[py-contact]]${JSON.stringify({
        full_name: profile.full_name || "",
        username: profile.username || "",
      })}`
    );
  }

  async function shareArticle() {
    setAttachmentMenu(false);
    const rawUrl = window.prompt("မျှဝေမည့် ဆောင်းပါး / ဝဘ်ဆိုက် URL ထည့်ပါ။");
    if (!rawUrl?.trim()) return;

    let url: URL;
    try {
      url = new URL(rawUrl.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    } catch {
      setError("မှန်ကန်သော http သို့မဟုတ် https URL ထည့်ပါ။");
      return;
    }

    const title = window.prompt("ဆောင်းပါး ခေါင်းစဉ် (မထည့်လည်းရပါတယ်)") || url.hostname;
    setContent(
      `[[py-article]]${JSON.stringify({
        url: url.toString(),
        title: title.trim() || url.hostname,
      })}`
    );
  }

  async function uploadChannelFile(file: File) {
    if (!channel) throw new Error("ချန်နယ် မရှိပါ။");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const mediaPath = `${channel.id}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
    const mediaMime = file.type || "application/octet-stream";

    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      throw new Error("အကောင့်ဝင်ထားမှု မရှိပါ။ ပြန်ဝင်ပေးပါ။");
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) {
      throw new Error("စနစ်ဆက်တင် မပြည့်စုံပါ။");
    }

    await new Promise<void>((resolve, reject) => {
      const upload = new tus.Upload(file, {
        endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
        headers: {
          authorization: `Bearer ${sessionData.session!.access_token}`,
          apikey: supabaseKey,
          "x-upsert": "false",
        },
        metadata: {
          bucketName: "py-community-media",
          objectName: mediaPath,
          contentType: mediaMime,
          cacheControl: "3600",
        },
        chunkSize: 6 * 1024 * 1024,
        retryDelays: [0, 3000, 5000, 10000, 20000],
        removeFingerprintOnSuccess: true,
        onError(error) {
          reject(error);
        },
        onProgress(bytesUploaded, bytesTotal) {
          const percent = bytesTotal > 0
            ? Math.min(100, Math.round((bytesUploaded / bytesTotal) * 100))
            : 0;
          setUploadPercent(percent);
          setUploadStatus(`ဖိုင်တင်နေသည်... ${percent}%`);
        },
        onSuccess() {
          setUploadPercent(100);
          resolve();
        },
      });
      upload.start();
    });

    return { mediaPath, mediaName: file.name, mediaMime };
  }

  // Insert a channel post. Scheduled insert ကျရှုံးလျှင် unscheduled အဖြစ်
  // ပြန်မတင်ပါ (ချက်ချင်း ထုတ်ပြန်မိမည် စိုးသောကြောင့်) — error သာ ပြန်ပေးသည်။
  async function insertChannelPost(row: {
    content: string | null;
    media_path: string | null;
    media_name: string | null;
    media_mime: string | null;
  }, scheduledIso: string | null): Promise<{ error: string | null; scheduledApplied: boolean }> {
    if (!channel) return { error: "ချန်နယ် မရှိပါ။", scheduledApplied: false };
    const base = { channel_id: channel.id, author_id: userId, ...row };
    if (scheduledIso) {
      const scheduledInsert = await supabase
        .from("py_community_channel_posts")
        .insert({ ...base, scheduled_at: scheduledIso });
      return {
        error: scheduledInsert.error ? scheduledInsert.error.message : null,
        scheduledApplied: !scheduledInsert.error,
      };
    }
    const plainInsert = await supabase
      .from("py_community_channel_posts")
      .insert(base);
    return {
      error: plainInsert.error ? plainInsert.error.message : null,
      scheduledApplied: false,
    };
  }

  async function sendPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!channel || !canPost || sending) return;

    const message = content.trim();

    if (!message && !selectedFile && albumFiles.length === 0) {
      setError("စာသား သို့မဟုတ် ဖိုင်တစ်ခု ထည့်ပါ။");
      return;
    }

    let scheduledIso: string | null = null;
    if (scheduledAt) {
      const when = new Date(scheduledAt);
      if (Number.isNaN(when.getTime())) {
        setError("အချိန်သတ်မှတ်ချက် မှားယွင်းနေပါတယ်။");
        return;
      }
      if (when.getTime() <= Date.now()) {
        setError("အချိန်သတ်မှတ်ချက်သည် အနာဂတ်အချိန် ဖြစ်ရပါမည်။");
        return;
      }
      scheduledIso = when.toISOString();
    }

    setSending(true);
    setError("");
    let scheduledApplied = true;

    // Album: sequential image posts, caption on the first post only.
    if (albumFiles.length > 0) {
      for (let index = 0; index < albumFiles.length; index += 1) {
        const file = albumFiles[index];
        setUploadPercent(0);
        setUploadStatus(`ဓာတ်ပုံစု ဓာတ်ပုံ ${index + 1}/${albumFiles.length} တင်နေသည်...`);
        let uploaded: { mediaPath: string; mediaName: string; mediaMime: string };
        try {
          uploaded = await uploadChannelFile(file);
        } catch (uploadError) {
          setUploadStatus("");
          setUploadPercent(0);
          setError(
            `Album ဓာတ်ပုံ ${index + 1} Upload မအောင်မြင်ပါ။ ${
              uploadError instanceof Error ? uploadError.message : String(uploadError)
            }`
          );
          setSending(false);
          await loadChannel();
          return;
        }
        const result = await insertChannelPost({
          content: index === 0 ? (message || null) : null,
          media_path: uploaded.mediaPath,
          media_name: uploaded.mediaName,
          media_mime: uploaded.mediaMime,
        }, scheduledIso);
        if (scheduledIso && !result.scheduledApplied) scheduledApplied = false;
        if (result.error) {
          await supabase.storage.from("py-community-media").remove([uploaded.mediaPath]);
          setError(`ဓာတ်ပုံစု ပို့စ် တင်မရပါ။ ${result.error}`);
          setUploadStatus("");
          setSending(false);
          await loadChannel();
          return;
        }
      }
      setAlbumFiles([]);
      setContent("");
      setScheduledAt("");
      setUploadStatus("");
      setUploadPercent(0);
      setSending(false);
      if (scheduledIso && !scheduledApplied) {
        setError("ဓာတ်ပုံစု တင်ပြီးပါပြီ။ အချိန်သတ်မှတ်ချက် မသိမ်းရသေးပါ (ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်)။");
      }
      await loadChannel();
      return;
    }

    setUploadStatus(selectedFile ? "ဖိုင်တင်ရန် ပြင်ဆင်နေသည်..." : "ပို့စ် တင်နေသည်...");

    let mediaPath: string | null = null;
    let mediaName: string | null = null;
    let mediaMime: string | null = null;

    if (selectedFile) {
      setUploadPercent(0);
      setUploadStatus("ဖိုင်တင်နေသည်...");
      try {
        const uploaded = await uploadChannelFile(selectedFile);
        mediaPath = uploaded.mediaPath;
        mediaName = uploaded.mediaName;
        mediaMime = uploaded.mediaMime;
      } catch (uploadError) {
        setUploadStatus("");
        setUploadPercent(0);
        setError(
          `ဖိုင် Upload မအောင်မြင်ပါ။ ${
            uploadError instanceof Error ? uploadError.message : String(uploadError)
          }`
        );
        setSending(false);
        return;
      }
    }

    setUploadStatus("ချန်နယ် ပို့စ် သိမ်းဆည်းနေသည်...");
    const result = await insertChannelPost({
      content: message || null,
      media_path: mediaPath,
      media_name: mediaName,
      media_mime: mediaMime,
    }, scheduledIso);

    if (result.error) {
      if (mediaPath) {
        await supabase.storage.from("py-community-media").remove([mediaPath]);
      }
      setError(`ပို့စ် တင်မရပါ။ ${result.error}`);
      setUploadStatus("");
      setSending(false);
      return;
    }

    setContent("");
    clearSelectedFile();
    setScheduledAt("");
    setUploadStatus("");
    setSending(false);
    if (scheduledIso && !result.scheduledApplied) {
      setError("ပို့စ် တင်ပြီးပါပြီ။ အချိန်သတ်မှတ်ချက် မသိမ်းရသေးပါ (ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်)။");
    }
    await loadChannel();
  }

  async function deletePost(post: Post) {
    if (!channel || busy) return;

    const confirmed = window.confirm("ဒီ ပို့စ် ကို ဖျက်မှာ သေချာပါသလား?");
    if (!confirmed) return;

    setBusy(true);
    setError("");

    const { error: deleteError } = await supabase
      .from("py_community_channel_posts")
      .delete()
      .eq("id", post.id);

    if (deleteError) {
      setError(deleteError.message);
    } else {
      if (post.media_path) {
        await supabase.storage
          .from("py-community-media")
          .remove([post.media_path]);
      }
      await loadChannel();
    }

    setBusy(false);
  }

  async function editChannelDetails() {
    if (!isOwner || !channel || busy) return;

    const nextTitle = window.prompt("ချန်နယ် အမည်", channel.title);
    if (nextTitle === null) return;
    const cleanTitle = nextTitle.trim();
    if (!cleanTitle) {
      setError("ချန်နယ် အမည် မလွတ်ရပါ။");
      return;
    }

    const nextDescription = window.prompt(
      "ချန်နယ် အကြောင်းအရာ",
      channel.description || ""
    );
    if (nextDescription === null) return;

    const nextVisibility = window.confirm(
      "သီးသန့်ချန်နယ် ပြုလုပ်မလား?\nအတည်ပြုရန် = သီးသန့် / ပယ်ဖျက်ရန် = အများသုံး"
    ) ? "private" : "public";

    setBusy(true);
    setError("");
    const { error: updateError } = await supabase
      .from("py_community_channels")
      .update({
        title: cleanTitle,
        description: nextDescription.trim() || null,
        visibility: nextVisibility,
        updated_at: new Date().toISOString(),
      })
      .eq("id", channel.id)
      .eq("owner_id", userId);

    if (updateError) {
      setError(`ချန်နယ် အချက်အလက် ပြင်မရပါ။ ${updateError.message}`);
    } else {
      await loadChannel();
    }
    setBusy(false);
  }

  async function uploadChannelAvatar(file: File | null) {
    if (!file || !channel || avatarUploading) return;
    if (!file.type.startsWith("image/")) {
      setError("ဓာတ်ပုံဖိုင်ကိုသာ ရွေးပါ။");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("ဓာတ်ပုံ အရွယ်အစား 10MB ထက် မကျော်ရပါ။");
      return;
    }
    setAvatarUploading(true);
    setError("");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `channels/${channel.id}/avatar-${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("py-community-media")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      setError("ချန်နယ် ပုံ တင်မရပါ။ " + uploadError.message);
      setAvatarUploading(false);
      return;
    }
    // Existing UI renders avatar_path directly as an image src, so store a
    // long-lived signed URL in avatar_path.
    const { data: signed } = await supabase.storage
      .from("py-community-media")
      .createSignedUrl(path, 60 * 60 * 24 * 365);
    const { error: updateError } = await supabase
      .from("py_community_channels")
      .update({ avatar_path: signed?.signedUrl || path, updated_at: new Date().toISOString() })
      .eq("id", channel.id);
    if (updateError) {
      setError("ချန်နယ် ပုံ သိမ်းမရပါ။ " + updateError.message);
    } else {
      await loadChannel();
    }
    setAvatarUploading(false);
  }

  async function toggleChannelMute() {
    if (!channel || busy) return;
    const next = !(channelMuted ?? false);
    const previous = channelMuted;
    setChannelMuted(next);
    try {
      const { error: updateError } = await supabase
        .from("py_community_channel_members")
        .update({ is_muted: next })
        .eq("channel_id", channel.id)
        .eq("user_id", userId);
      if (updateError) throw updateError;
    } catch {
      setChannelMuted(previous);
      setError("ချန်နယ် အသံပိတ်/ဖွင့် မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function toggleCommentsEnabled() {
    if (!channel || busy || !canPost) return;
    const next = !(commentsEnabled ?? true);
    const previous = commentsEnabled;
    setCommentsEnabled(next);
    try {
      const { error: updateError } = await supabase
        .from("py_community_channels")
        .update({ comments_enabled: next })
        .eq("id", channel.id);
      if (updateError) throw updateError;
    } catch {
      setCommentsEnabled(previous);
      setError("မှတ်ချက် ဖွင့်/ပိတ် မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function deleteComment(comment: ChannelComment) {
    if (busy || !(comment.user_id === userId || canPost)) return;
    if (!window.confirm("ဒီ မှတ်ချက် ကို ဖျက်မှာ သေချာပါသလား?")) return;

    setBusy(true);
    setError("");
    const { error: deleteError } = await supabase
      .from("py_community_channel_comments")
      .delete()
      .eq("id", comment.id);

    if (deleteError) {
      setError(`မှတ်ချက် ဖျက်မရပါ။ ${deleteError.message}`);
    } else {
      await loadChannel();
    }
    setBusy(false);
  }

  async function addComment(postId: string) {
    const value = (commentDrafts[postId] || "").trim();
    if (!value || !userId || busy || commentsEnabled === false || isPending || bannedSelf) return;

    setBusy(true);
    setError("");
    const { error: commentError } = await supabase
      .from("py_community_channel_comments")
      .insert({ post_id: postId, user_id: userId, content: value });

    if (commentError) {
      setError(`မှတ်ချက် ပို့မရပါ။ ${commentError.message}`);
    } else {
      setCommentDrafts((old) => ({ ...old, [postId]: "" }));
      await loadChannel();
    }
    setBusy(false);
  }

  async function togglePinPost(post: Post) {
    if (!canPost || busy) return;
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase
      .from("py_community_channel_posts")
      .update({ is_pinned: !post.is_pinned })
      .eq("id", post.id)
      .eq("channel_id", channelId);
    if (updateError) setError(`ချိတ်မှု ပြောင်းမရပါ။ ${updateError.message}`);
    else await loadChannel();
    setBusy(false);
  }

  async function editPost(post: Post) {
    if (!(post.author_id === userId || canPost) || busy) return;
    const next = window.prompt("ပို့စ် စာသားကို ပြင်ဆင်ပါ။", post.content || "");
    if (next === null) return;
    if (!next.trim() && !post.media_path) {
      setError("စာသားမရှိလျှင် ပို့စ် ကို ဖျက်နိုင်ပါတယ်။");
      return;
    }
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase
      .from("py_community_channel_posts")
      .update({ content: next.trim() || null, is_edited: true })
      .eq("id", post.id);
    if (updateError) setError(`ပို့စ် ပြင်မရပါ။ ${updateError.message}`);
    else await loadChannel();
    setBusy(false);
  }

  function renderPostContent(post: Post) {
    const value = post.content || "";

    if (value.startsWith("[[py-location]]")) {
      try {
        const location = JSON.parse(value.slice("[[py-location]]".length));
        const url = `https://www.google.com/maps?q=${location.latitude},${location.longitude}`;
        return (
          <a href={url} target="_blank" rel="noreferrer"
            className="block rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm font-bold text-[#791e30]">
            📍 တည်နေရာကို ကြည့်ရန်
            <span className="mt-1 block text-xs font-normal text-[#927f70]">Google မြေပုံ ဖြင့် ဖွင့်ပါ</span>
          </a>
        );
      } catch { return null; }
    }

    if (value.startsWith("[[py-contact]]")) {
      try {
        const contact = JSON.parse(value.slice("[[py-contact]]".length));
        return (
          <div className="rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm text-[#791e30]">
            <p className="font-bold">👤 အဆက်အသွယ် မျှဝေထားသည်</p>
            <p className="mt-1 font-semibold">{contact.full_name || "အမည်မရှိ"}</p>
            {contact.username && <p className="text-xs text-[#927f70]">@{contact.username}</p>}
          </div>
        );
      } catch { return null; }
    }

    if (value.startsWith("[[py-article]]")) {
      try {
        const article = JSON.parse(value.slice("[[py-article]]".length));
        return (
          <a href={article.url} target="_blank" rel="noreferrer"
            className="block rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm text-[#791e30]">
            <p className="font-bold">📰 {article.title || "ဆောင်းပါး ဖွင့်ရန်"}</p>
            <p className="mt-1 break-all text-xs text-[#927f70]">{article.url}</p>
            <p className="mt-2 text-xs font-bold">ဖတ်ရှုရန် ↗</p>
          </a>
        );
      } catch { return null; }
    }

    return (
      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#302326]">
        {value}
      </p>
    );
  }

  function renderMedia(post: Post) {
    if (!post.media_path) return null;

    if (!post.media_url) {
      return (
        <p className="mt-2 text-xs text-[#927f70]">
          ပူးတွဲဖိုင်ကို ဖွင့်မရပါ။ Storage Policy ကို စစ်ဆေးပါ။
        </p>
      );
    }

    const mime = post.media_mime || "";

    if (mime.startsWith("image/")) {
      return (
        <a href={post.media_url} target="_blank" rel="noreferrer">
          <img
            src={post.media_url}
            alt={post.media_name || "ချန်နယ်ပုံ"}
            className="mt-3 max-h-[420px] w-full rounded-xl bg-[#f5eadb] object-contain"
          />
        </a>
      );
    }

    if (mime.startsWith("video/")) {
      return (
        <video
          controls
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={seekVideoFrame}
          onPlay={(event) => { event.currentTarget.muted = false; }}
          src={videoFrameSrc(post.media_url || "")}
          className="mt-3 max-h-[420px] w-full rounded-xl bg-black"
        />
      );
    }

    if (mime.startsWith("audio/")) {
      return (
        <audio controls src={post.media_url} className="mt-3 w-full" />
      );
    }

    return (
      <a
        href={post.media_url}
        target="_blank"
        rel="noreferrer"
        className="mt-3 flex items-center gap-3 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm font-bold text-[#791e30]"
      >
        <span className="text-2xl">📄</span>
        <span className="min-w-0 flex-1 truncate">
          {post.media_name || "ဖိုင်ဖွင့်ရန်"}
        </span>
        <span>↗</span>
      </a>
    );
  }

  const joined = isOwner || !!memberRole;
  // Phase 3: future scheduled posts are hidden from non owner/admin.
  const visiblePosts = posts.filter((post) => {
    if (!post.scheduled_at || canPost) return true;
    return new Date(post.scheduled_at).getTime() <= Date.now();
  });
  const pendingMembers = channelMembers.filter((member) => member.status === "pending");
  const activeMembers = channelMembers.filter((member) => member.status !== "pending");
  const totalComments = Object.values(comments).reduce((sum, list) => sum + list.length, 0);
  const joinedWithin = (days: number) =>
    channelMembers.filter((member) =>
      member.joined_at && Date.now() - new Date(member.joined_at).getTime() <= days * 24 * 60 * 60 * 1000
    ).length;

  return (
    <main className="min-h-screen bg-[#fffaf5] pb-8 text-[#302326]">
      <header className="sticky top-0 z-20 border-b border-[#eadcc5] bg-[#fffaf5]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <Link
            href="/community/channels"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#eadcc5] bg-white text-xl"
          >
            ←
          </Link>

          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#f5eadb] text-2xl">
            {channel?.avatar_path ? (
              <img
                src={channel.avatar_path}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              "📢"
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate font-black text-[#791e30]">
              {channel?.title || "ချန်နယ်"}
            </h1>
            <p className="truncate text-xs text-[#b99558]">
              {channel ? `@${channel.username}` : "ဆက်သွယ်ရေး ချန်နယ်"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadChannel()}
            className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-sm"
          >
            ↻
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[180px]" />
        ) : !channel ? (
          <div className="rounded-2xl bg-white p-6 text-center text-sm text-[#927f70]">
            ချန်နယ် ကို ဖွင့်မရပါ။
            <Link
              href="/community/channels"
              className="mt-3 block font-bold text-[#791e30]"
            >
              ချန်နယ် စာရင်းသို့ ပြန်သွားရန်
            </Link>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-[#eadcc5] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-black text-[#791e30]">
                    {channel.title}
                  </h2>
                  <p className="mt-1 text-xs text-[#b99558]">
                    @{channel.username} · {channel.visibility}
                  </p>
                </div>
                <span className="text-3xl">📢</span>
              </div>

              {channel.description && gate !== "private" && (
                <p className="mt-3 whitespace-pre-wrap text-sm text-[#6e5b50]">
                  {channel.description}
                </p>
              )}

              {!joined && !bannedSelf && channel.visibility === "public" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void subscribe()}
                  className="mt-4 w-full rounded-xl bg-[#791e30] py-3 text-sm font-bold text-[#f1d493] disabled:opacity-50"
                >
                  {busy ? "လုပ်ဆောင်နေသည်..." : "＋ စာရင်းသွင်းရန်"}
                </button>
              )}

              {joined && !isOwner && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void unsubscribe()}
                  className="mt-4 rounded-xl border border-[#eadcc5] px-4 py-2 text-xs font-bold text-[#927f70] disabled:opacity-50"
                >
                  {busy ? "..." : "ချန်နယ်မှထွက်ရန်"}
                </button>
              )}

              {isOwner && (
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#b99558]">
                    ချန်နယ် ပိုင်ရှင်
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void editChannelDetails()}
                    className="rounded-lg border border-[#eadcc5] px-3 py-2 text-xs font-bold text-[#791e30] disabled:opacity-50"
                  >
                    ⚙ ချန်နယ် ဆက်တင်
                  </button>
                </div>
              )}
            </div>

            {bannedSelf && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
                🚫 သင်သည် ဒီ Channel မှ ပိတ်ပင် (Ban) ခံထားရပါသည်။ ပြန်လည် Subscribe လုပ်မရပါ။
              </div>
            )}
            {isPending && (
              <div className="rounded-2xl border border-[#eadcc5] bg-[#fff6e8] p-4 text-sm font-bold text-[#791e30]">
                ⏳ ဝင်ခွင့်တောင်းဆိုထားပါသည်။ Channel Owner/Admin အတည်ပြုပြီးမှ ချန်နယ် အကြောင်းအရာများကို ကြည့်နိုင်ပါမည်။
              </div>
            )}

            {gate === "private" && (
              <div className="rounded-2xl border border-[#eadcc5] bg-white p-6 text-center">
                <div className="text-4xl">🔒</div>
                <p className="mt-3 font-bold text-[#791e30]">သီးသန့်ချန်နယ် ဖြစ်သည်</p>
                <p className="mt-1 text-sm text-[#927f70]">အဖွဲ့ဝင်များသာ အကြောင်းအရာများကို ကြည့်နိုင်ပါသည်။ ဖိတ်ခေါ်လင့်ခ်ဖြင့် ဝင်ပါ။</p>
              </div>
            )}

            {!gate && (<>
            {(polls.length > 0 || canPost) && (
              <section className="rounded-2xl border border-[#eadcc5] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-black text-[#791e30]">📊 မဲပေးရန်</h2>
                  {canPost && (
                    <button type="button" disabled={pollBusy} onClick={() => setShowPollForm((value) => !value)} className="rounded-lg border border-[#eadcc5] px-3 py-2 text-xs font-bold text-[#791e30] disabled:opacity-40">
                      {showPollForm ? "ပိတ်ရန်" : "＋ မဲအသစ်"}
                    </button>
                  )}
                </div>
                {canPost && pollsAvailable === false && (
                  <p className="mt-2 text-xs text-[#927f70]">မဲပေးစနစ် မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။</p>
                )}
                {canPost && showPollForm && (
                  <div className="mt-3 space-y-2 rounded-xl bg-[#fffaf5] p-3">
                    <input value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} maxLength={300} placeholder="မေးခွန်း ထည့်ပါ..." className="w-full rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-sm outline-none focus:border-[#b99558]" />
                    {pollOptions.map((option, index) => (
                      <input key={index} value={option} onChange={(event) => setPollOptions((old) => old.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} maxLength={120} placeholder={`ရွေးချယ်စရာ ${index + 1}${index < 2 ? " (လိုအပ်)" : " (မထည့်လည်းရ)"}`} className="w-full rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-sm outline-none focus:border-[#b99558]" />
                    ))}
                    <button type="button" disabled={pollBusy} onClick={() => void createPoll()} className="w-full rounded-xl bg-[#791e30] py-2.5 text-sm font-bold text-[#f1d493] disabled:opacity-50">
                      {pollBusy ? "ဖန်တီးနေသည်..." : "မဲပေးရန် ဖန်တီးမည်"}
                    </button>
                  </div>
                )}
                <div className="mt-3 space-y-3">
                  {polls.map((poll) => {
                    const votes = pollVotes[poll.id] || [];
                    const myVote = votes.find((vote) => vote.user_id === userId);
                    const canVote = joined && !isPending && !bannedSelf;
                    return (
                      <div key={poll.id} className="rounded-xl bg-[#fffaf5] p-3">
                        <p className="text-sm font-bold text-[#302326]">{poll.question}</p>
                        <p className="mt-1 text-[11px] text-[#927f70]">မဲစုစုပေါင်း {votes.length} မဲ{canVote ? " · ရွေးချယ်စရာကို နှိပ်၍ မဲပေးပါ (ထပ်နှိပ်လျှင် မဲဖြုတ်မည်)" : ""}</p>
                        <div className="mt-2 space-y-2">
                          {poll.options.map((option, index) => {
                            const count = votes.filter((vote) => vote.option_index === index).length;
                            const percent = votes.length ? Math.round((count / votes.length) * 100) : 0;
                            const mine = myVote?.option_index === index;
                            return (
                              <button key={index} type="button" disabled={!canVote || pollBusy} onClick={() => void votePoll(poll, index)} className={`relative block w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-sm disabled:opacity-70 ${mine ? "border-[#791e30] font-bold text-[#791e30]" : "border-[#eadcc5] text-[#302326]"}`}>
                                <span className="absolute inset-y-0 left-0 bg-[#f1d493]/50" style={{ width: `${percent}%` }} />
                                <span className="relative flex items-center justify-between gap-2">
                                  <span className="min-w-0 truncate">{mine ? "✓ " : ""}{option}</span>
                                  <span className="shrink-0 text-xs font-bold">{count} မဲ · {percent}%</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  {polls.length === 0 && (
                    <p className="py-2 text-center text-xs text-[#927f70]">မဲပေးရန် မရှိသေးပါ။</p>
                  )}
                </div>
              </section>
            )}

            <div className="flex flex-wrap gap-2">
              {canPost && (
                <>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      void uploadChannelAvatar(event.target.files?.[0] || null);
                      event.currentTarget.value = "";
                    }}
                  />
                  <button type="button" disabled={avatarUploading} onClick={() => avatarInputRef.current?.click()} className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-xs font-bold text-[#791e30] disabled:opacity-50">
                    {avatarUploading ? "ပုံတင်နေသည်..." : "🖼 ချန်နယ် ပုံ ပြောင်းရန်"}
                  </button>
                  <button type="button" disabled={busy} onClick={() => void toggleCommentsEnabled()} className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-xs font-bold text-[#791e30] disabled:opacity-50">
                    {commentsEnabled === false ? "💬 မှတ်ချက် ပြန်ဖွင့်ရန်" : "💬 မှတ်ချက် ပိတ်ရန်"}
                  </button>
                  <button type="button" disabled={busy} onClick={() => void toggleJoinApproval()} className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-xs font-bold text-[#791e30] disabled:opacity-50">
                    {joinApproval ? "✅ ဝင်ခွင့်အတည်ပြုစနစ် ဖွင့်ထားသည် · ပိတ်ရန်" : "🔑 ဝင်ခွင့်အတည်ပြုစနစ် ဖွင့်ရန်"}
                  </button>
                  <button type="button" onClick={() => setShowAnalytics((value) => !value)} className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-xs font-bold text-[#791e30]">
                    📈 စာရင်းအင်း {showAnalytics ? "ပိတ်ရန်" : "ကြည့်ရန်"}
                  </button>
                </>
              )}
              {!!memberRole && (
                <button type="button" disabled={busy} onClick={() => void toggleChannelMute()} className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-xs font-bold text-[#791e30] disabled:opacity-50">
                  {channelMuted ? "🔕 အသံပိတ်ထားသည် · ပြန်ဖွင့်ရန်" : "🔔 အသံပိတ်ရန်"}
                </button>
              )}
            </div>

            {canPost && showAnalytics && (
              <section className="rounded-2xl border border-[#eadcc5] bg-white p-4">
                <h2 className="font-black text-[#791e30]">📈 ချန်နယ် စာရင်းအင်း</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                  {[
                    ["👥 စာရင်းသွင်းသူ", String(activeMembers.length)],
                    ["📝 ပို့စ် စုစုပေါင်း", String(posts.length)],
                    ["🦉 တုံ့ပြန်မှု စုစုပေါင်း", analyticsReactions === null ? "—" : String(analyticsReactions)],
                    ["💬 မှတ်ချက် စုစုပေါင်း", String(totalComments)],
                    ["👀 ကြည့်ရှုသူ (ထူးခြား)", analyticsViews === null ? "— (SQL လိုအပ်)" : String(analyticsViews)],
                    ["⏳ အတည်ပြုရန်ကျန်", String(pendingMembers.length)],
                    ["📅 7 ရက်အတွင်း ဝင်သူ", String(joinedWithin(7))],
                    ["📅 30 ရက်အတွင်း ဝင်သူ", String(joinedWithin(30))],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-[#fffaf5] p-3">
                      <p className="text-lg font-black text-[#791e30]">{value}</p>
                      <p className="mt-1 text-[11px] font-bold text-[#927f70]">{label}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(isOwner || memberRole === "admin") && pendingMembers.length > 0 && (
              <section className="rounded-2xl border border-[#eadcc5] bg-white p-4">
                <h2 className="font-black text-[#791e30]">⏳ ဝင်ခွင့်တောင်းဆိုမှုများ ({pendingMembers.length})</h2>
                <div className="mt-3 space-y-2">
                  {pendingMembers.map((member) => (
                    <div key={member.user_id} className="flex items-center gap-2 rounded-xl bg-[#fffaf5] p-3">
                      <p className="min-w-0 flex-1 break-all text-xs font-bold text-[#302326]">{member.user_id}</p>
                      <button type="button" disabled={busy} onClick={() => void approveMember(member)} className="shrink-0 rounded-lg bg-[#791e30] px-3 py-2 text-[11px] font-bold text-[#f1d493] disabled:opacity-40">အတည်ပြု</button>
                      <button type="button" disabled={busy} onClick={() => void rejectMember(member)} className="shrink-0 rounded-lg px-2 py-2 text-[11px] font-bold text-red-600 disabled:opacity-40">ငြင်းပယ်</button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(isOwner || memberRole === "admin") && bans.length > 0 && (
              <section className="rounded-2xl border border-[#eadcc5] bg-white p-4">
                <h2 className="font-black text-[#791e30]">🚫 Ban ထားသူများ ({bans.length})</h2>
                <div className="mt-3 space-y-2">
                  {bans.map((ban) => (
                    <div key={ban.user_id} className="flex items-center gap-2 rounded-xl bg-[#fffaf5] p-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-all text-xs font-bold text-[#302326]">{ban.user_id}</p>
                        <p className="mt-1 text-[11px] text-[#927f70]">{new Date(ban.created_at).toLocaleString()}</p>
                      </div>
                      <button type="button" disabled={busy} onClick={() => void unbanMember(ban)} className="shrink-0 rounded-lg border border-[#eadcc5] px-3 py-2 text-[11px] font-bold text-[#791e30] disabled:opacity-40">ပိတ်ပင်ဖြုတ်</button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(isOwner || memberRole === "admin") && (
              <section className="rounded-2xl border border-[#eadcc5] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-black text-[#791e30]">
                    👥 ချန်နယ် အဖွဲ့ဝင်များ
                  </h2>
                  <span className="text-xs text-[#927f70]">
                    {channelMembers.length} ယောက်
                  </span>
                </div>

                <p className="mt-1 text-xs text-[#927f70]">
                  {isOwner
                    ? "ပိုင်ရှင် အနေဖြင့် စီမံသူ ခန့်ခြင်း၊ ဖြုတ်ခြင်းနှင့် အဖွဲ့ဝင် ဖယ်ရှားခြင်း ပြုလုပ်နိုင်ပါတယ်။"
                    : "စီမံသူ အနေဖြင့် စာရင်းသွင်းသူ များကိုသာ ဖယ်ရှားနိုင်ပါတယ်။"}
                </p>

                <div className="mt-3 space-y-2">
                  {channelMembers.map((member) => (
                    <div
                      key={member.user_id}
                      className="flex items-center gap-2 rounded-xl bg-[#fffaf5] p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-all text-xs font-bold text-[#302326]">
                          {member.user_id}
                        </p>
                        <p className="mt-1 text-[11px] font-bold text-[#b99558]">
                          {member.role === "owner"
                            ? "👑 ပိုင်ရှင်"
                            : member.role === "admin"
                              ? "🛡️ စီမံသူ"
                              : "👤 စာရင်းသွင်းသူ"}
                          {member.status === "pending" ? " · ⏳ အတည်ပြုရန်ကျန်" : ""}
                        </p>
                      </div>

                      {isOwner && member.role !== "owner" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void manageChannelAdmin(member)}
                          className="shrink-0 rounded-lg border border-[#eadcc5] px-2 py-2 text-[11px] font-bold text-[#791e30] disabled:opacity-40"
                        >
                          {member.role === "admin" ? "စီမံသူ ဖြုတ်" : "စီမံသူ ခန့်"}
                        </button>
                      )}

                      {member.role !== "owner" &&
                        (isOwner || (memberRole === "admin" && member.role === "subscriber")) && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void removeChannelMember(member)}
                              className="shrink-0 rounded-lg px-2 py-2 text-[11px] font-bold text-red-600 disabled:opacity-40"
                            >
                              ဖယ်ရှား
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void banMember(member)}
                              className="shrink-0 rounded-lg bg-red-50 px-2 py-2 text-[11px] font-bold text-red-700 disabled:opacity-40"
                            >
                              🚫 ပိတ်ပင်
                            </button>
                          </>
                        )}
                    </div>
                  ))}

                  {channelMembers.length === 0 && (
                    <p className="py-3 text-center text-xs text-[#927f70]">
                      အဖွဲ့ဝင် မရှိသေးပါ။
                    </p>
                  )}
                </div>
              </section>
            )}

            {(isOwner || memberRole === "admin") && channel.visibility === "private" && (
              <section className="rounded-2xl border border-[#eadcc5] bg-white p-4">
                <h2 className="font-black text-[#791e30]">🔐 သီးသန့် ချန်နယ် ဖိတ်ခေါ်မှု</h2>
                <p className="mt-1 text-xs text-[#927f70]">
                  ဒီလင့်ခ်ရှိသူများသာ Private Channel ထဲ ဝင်နိုင်ပါတယ်။ သက်တမ်းကုန်ခြင်းနှင့် အသုံးပြုခွင့် ပြည့်ခြင်းရှိပါက ဝင်မရတော့ပါ။
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="text-xs font-bold text-[#6e5b50]">
                    သက်တမ်း
                    <select
                      value={inviteHours}
                      onChange={(event) => setInviteHours(event.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-2 text-sm"
                    >
                      <option value="24">24 နာရီ</option>
                      <option value="72">3 ရက်</option>
                      <option value="168">7 ရက်</option>
                      <option value="336">14 ရက်</option>
                      <option value="720">30 ရက်</option>
                    </select>
                  </label>
                  <label className="text-xs font-bold text-[#6e5b50]">
                    အသုံးပြုခွင့်
                    <select
                      value={inviteMaxUses}
                      onChange={(event) => setInviteMaxUses(event.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-2 text-sm"
                    >
                      <option value="1">1 ယောက်</option>
                      <option value="5">5 ယောက်</option>
                      <option value="10">10 ယောက်</option>
                      <option value="25">25 ယောက်</option>
                      <option value="50">50 ယောက်</option>
                      <option value="100">100 ယောက်</option>
                      <option value="1000">1000 ယောက်</option>
                    </select>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={inviteBusy}
                  onClick={() => void createChannelInvite()}
                  className="mt-3 w-full rounded-xl bg-[#791e30] py-3 text-sm font-bold text-[#f1d493] disabled:opacity-50"
                >
                  {inviteBusy ? "လုပ်ဆောင်နေသည်..." : "＋ ဖိတ်ခေါ်လင့်ခ် ဖန်တီးပြီး ကူးယူမည်"}
                </button>

                <div className="mt-4 space-y-2">
                  <h3 className="text-xs font-black text-[#791e30]">
                    ဖိတ်ခေါ်လင့်ခ်များ ({channelInvites.length})
                  </h3>
                  {channelInvites.map((invite) => {
                    const expired = new Date(invite.expires_at).getTime() <= Date.now();
                    const full = invite.used_count >= invite.max_uses;
                    const active = invite.is_active && !expired && !full;
                    return (
                      <div key={invite.id} className="rounded-xl bg-[#fffaf5] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#302326]">
                            {active ? "🟢 အသုံးပြုနိုင်သည်" : "⚪ ပိတ်ထားသည် / သက်တမ်းကုန်"}
                          </span>
                          <span className="text-[11px] text-[#927f70]">
                            {invite.used_count}/{invite.max_uses} ယောက်
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#927f70]">
                          သက်တမ်းကုန်ချိန် - {new Date(invite.expires_at).toLocaleString()}
                        </p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            disabled={inviteBusy}
                            onClick={() => void copyChannelInvite(invite)}
                            className="flex-1 rounded-lg border border-[#eadcc5] px-2 py-2 text-xs font-bold text-[#791e30] disabled:opacity-40"
                          >
                            လင့်ခ် ကူးယူ
                          </button>
                          {invite.is_active && (
                            <button
                              type="button"
                              disabled={inviteBusy}
                              onClick={() => void revokeChannelInvite(invite)}
                              className="rounded-lg px-3 py-2 text-xs font-bold text-red-600 disabled:opacity-40"
                            >
                              ပိတ်သိမ်း
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {channelInvites.length === 0 && (
                    <p className="py-2 text-center text-xs text-[#927f70]">
                      ဖိတ်ခေါ်လင့်ခ် မရှိသေးပါ။
                    </p>
                  )}
                </div>
              </section>
            )}

            {canPost && (
              <form
                onSubmit={sendPost}
                className="rounded-2xl border border-[#eadcc5] bg-white p-3"
              >
                <textarea
                  rows={3}
                  maxLength={10000}
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  placeholder="ချန်နယ် မှာ ပို့စ် တင်ပါ..."
                  className="w-full resize-none rounded-xl bg-[#fffaf5] p-3 text-sm outline-none focus:ring-1 focus:ring-[#b99558]"
                />

                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0] || null);
                    event.currentTarget.value = "";
                  }}
                />

                <input
                  ref={videoRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0] || null);
                    event.currentTarget.value = "";
                  }}
                />

                <input
                  ref={documentRef}
                  type="file"
                  accept="application/pdf,audio/*"
                  className="hidden"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0] || null);
                    event.currentTarget.value = "";
                  }}
                />

                <input
                  ref={albumRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    chooseAlbum(event.target.files);
                    event.currentTarget.value = "";
                  }}
                />

                {albumFiles.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#791e30]">🖼️ Album · ဓာတ်ပုံ {albumFiles.length} ပုံ (တစ်ပုံချင်း Post အဖြစ် တင်ပါမည်)</p>
                      <button type="button" disabled={sending} onClick={() => setAlbumFiles([])} className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-red-700 disabled:opacity-40">✕ အားလုံးဖယ်</button>
                    </div>
                    <div className="mt-2 space-y-1">
                      {albumFiles.map((file, index) => (
                        <div key={`${file.name}-${index}`} className="flex items-center gap-2 text-xs text-[#6e5b50]">
                          <span className="min-w-0 flex-1 truncate">{index + 1}. {file.name}</span>
                          <span className="shrink-0">{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
                          <button type="button" disabled={sending} onClick={() => setAlbumFiles((old) => old.filter((_, itemIndex) => itemIndex !== index))} className="shrink-0 font-bold text-red-600 disabled:opacity-40">✕</button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <label className="mt-3 block text-xs font-bold text-[#6e5b50]">
                  🕐 အချိန်သတ်မှတ်၍ တင်ရန် (မထည့်လည်းရပါတယ်)
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(event) => setScheduledAt(event.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-2 text-sm font-normal outline-none focus:border-[#b99558]"
                  />
                  {scheduledAt && (
                    <span className="mt-1 block font-normal text-[#927f70]">
                      သတ်မှတ်ချိန်မရောက်မီ Subscriber များ မမြင်ရပါ။
                      <button type="button" onClick={() => setScheduledAt("")} className="ml-2 font-bold text-red-600">ဖျက်ရန်</button>
                    </span>
                  )}
                </label>

                {selectedFile && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-[#eadcc5] bg-[#fffaf5]">
                    <div className="flex items-center justify-between gap-2 bg-[#f5eadb] p-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#791e30]">
                          📎 {selectedFile.name}
                        </p>
                        <p className="mt-1 text-[11px] text-[#927f70]">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={clearSelectedFile}
                        className="shrink-0 rounded-lg px-3 py-2 text-sm font-bold text-red-700 disabled:opacity-40"
                      >
                        ✕ ဖယ်ရန်
                      </button>
                    </div>

                    {selectedFile.type.startsWith("image/") ? (
                      <img
                        src={previewUrl}
                        alt="တင်မည့်ပုံ ကြိုကြည့်ရန်"
                        className="max-h-[320px] w-full bg-white object-contain"
                      />
                    ) : selectedFile.type.startsWith("video/") ? (
                      <video
                        src={videoFrameSrc(previewUrl)}
                        controls
                        muted
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={seekVideoFrame}
          onPlay={(event) => { event.currentTarget.muted = false; }}
                        className="max-h-[320px] w-full bg-black"
                      />
                    ) : selectedFile.type.startsWith("audio/") ? (
                      <div className="p-3">
                        <p className="mb-2 text-xs font-bold text-[#791e30]">အသံဖိုင် ကြိုကြည့်ရန်</p>
                        <audio src={previewUrl} controls className="w-full" />
                      </div>
                    ) : selectedFile.type === "application/pdf" ? (
                      <iframe
                        src={previewUrl}
                        title="PDF ကြိုကြည့်ရန်"
                        className="h-64 w-full bg-white"
                      />
                    ) : (
                      <div className="p-5 text-center text-3xl">📄</div>
                    )}
                  </div>
                )}

                {uploadStatus && (
        <div className="mt-3 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#791e30]">{uploadStatus}</p>
            {(selectedFile || albumFiles.length > 0) && (
              <span className="shrink-0 text-sm font-black tabular-nums text-[#791e30]">
                {uploadPercent}%
              </span>
            )}
          </div>

          <div className="mt-3 flex items-center justify-center gap-2">
            {["love", "funny", "wow", "sad", "angry", "thanks"].map((owl) => (
              <img
                key={owl}
                src={`/owls/${owl}.webp`}
                alt=""
                className="h-7 w-7 animate-pulse object-contain"
              />
            ))}
          </div>

          <div
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#eadcc5]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadPercent}
          >
            <div
              className="h-full rounded-full bg-[#b99558] transition-[width] duration-200 ease-out"
              style={{ width: `${uploadPercent}%` }}
            />
          </div>
        </div>
      )}

                {attachmentMenu && (
                  <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-2">
                    <button type="button" onClick={() => galleryRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      🖼️ ဓာတ်ပုံပြခန်း
                    </button>
                    <button type="button" onClick={() => albumRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      🖼️ Album (ပုံများ)
                    </button>
                    <button type="button" onClick={() => videoRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      🎬 ဗီဒီယို
                    </button>
                    <button type="button" onClick={() => documentRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      📎 ဖိုင်
                    </button>
                    <button type="button" onClick={() => void shareLocation()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      📍 တည်နေရာ
                    </button>
                    <button type="button" onClick={() => void shareContact()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      👤 အဆက်အသွယ်
                    </button>
                    <button type="button" onClick={() => void shareArticle()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      📰 ဆောင်းပါး
                    </button>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setAttachmentMenu((value) => !value)}
                    className="rounded-xl border border-[#eadcc5] px-4 py-2 text-sm font-bold text-[#791e30]"
                  >
                    ＋ Attach
                  </button>

                  <button
                    type="submit"
                    disabled={sending}
                    className="rounded-xl bg-[#791e30] px-5 py-2.5 text-sm font-bold text-[#f1d493] disabled:opacity-50"
                  >
                    {sending ? (uploadStatus || "တင်နေသည်...") : "ပို့စ် တင်မည်"}
                  </button>
                </div>
              </form>
            )}

            <div className="flex items-center justify-between">
              <h2 className="font-black text-[#791e30]">ချန်နယ် ပို့စ်များ</h2>
              <span className="text-xs text-[#927f70]">
                {visiblePosts.length} Posts
              </span>
            </div>

            {visiblePosts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#d9c6a6] bg-white p-8 text-center">
                <div className="text-4xl">📝</div>
                <p className="mt-2 text-sm font-bold text-[#791e30]">
                  ပို့စ် မရှိသေးပါ
                </p>
                <p className="mt-1 text-xs text-[#927f70]">
                  ပထမဆုံး ပို့စ် ကို ဒီနေရာမှာ တင်နိုင်ပါတယ်။
                </p>
              </div>
            ) : (
              visiblePosts.map((post) => (
                <article
                  key={post.id}
                  className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm"
                  onPointerDown={(event) => {
                    if ((event.target as HTMLElement).closest("button,input,textarea,a,video,select")) return;
                    startLongPress(() => setMenuTarget({ type: "post", post }));
                  }}
                  onPointerUp={stopLongPress}
                  onPointerLeave={stopLongPress}
                  onPointerCancel={stopLongPress}
                  onContextMenu={(event) => {
                    if ((event.target as HTMLElement).closest("input,textarea")) return;
                    event.preventDefault();
                    setMenuTarget({ type: "post", post });
                  }}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#b99558]">
                      {post.is_pinned ? "📌 ချိတ်ထားသည် · " : ""}
                      {new Date(post.created_at).toLocaleString()}
                      {post.is_edited ? " · ပြင်ထားသည်" : ""}
                      {post.scheduled_at && new Date(post.scheduled_at).getTime() > Date.now() && (
                        <span className="ml-1 rounded-md bg-[#f1d493]/60 px-1.5 py-0.5 text-[10px] font-black text-[#791e30]">
                          🕐 အချိန်သတ်မှတ်ထား · {new Date(post.scheduled_at).toLocaleString()}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-label="ပို့စ် လုပ်ဆောင်ချက်များ"
                      title="လုပ်ဆောင်ချက်များ"
                      onClick={() => setMenuTarget({ type: "post", post })}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-black leading-none text-[#791e30] transition hover:bg-[#fff3df] active:bg-[#f7e7c8]"
                    >
                      ⋯
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      {post.content && renderPostContent(post)}
                      {renderMedia(post)}
                    </div>
                    {userId && (
                      <OwlReactionBar
                        targetId={post.id}
                        targetType="channel"
                        userId={userId}
                      />
                    )}
                  </div>

                  <div className="mt-4 border-t border-[#f0e5d8] pt-3">
                    <p className="mb-2 text-xs font-bold text-[#791e30]">
                      မှတ်ချက်များ ({(comments[post.id] || []).length})
                    </p>
                    {(comments[post.id] || []).map((comment) => (
                      <div
                        key={comment.id}
                        className="mb-2 flex items-start gap-2 rounded-xl bg-[#fffaf5] px-3 py-2"
                        onPointerDown={(event) => {
                          if ((event.target as HTMLElement).closest("button,input,textarea,a")) return;
                          startLongPress(() => setMenuTarget({ type: "comment", comment }));
                        }}
                        onPointerUp={stopLongPress}
                        onPointerLeave={stopLongPress}
                        onPointerCancel={stopLongPress}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setMenuTarget({ type: "comment", comment });
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-bold text-[#b99558]">
                            {comment.user_id === userId ? "သင်" : "အဖွဲ့ဝင်"}
                            {" · "}{new Date(comment.created_at).toLocaleString()}
                          </p>
                          <p className="whitespace-pre-wrap break-words text-sm text-[#302326]">
                            {comment.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="မှတ်ချက် လုပ်ဆောင်ချက်များ"
                          title="လုပ်ဆောင်ချက်များ"
                          onClick={() => setMenuTarget({ type: "comment", comment })}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-black leading-none text-[#791e30] transition hover:bg-[#fff3df] active:bg-[#f7e7c8]"
                        >
                          ⋯
                        </button>
                      </div>
                    ))}
                    {joined && commentsEnabled === false && (
                      <p className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-center text-xs text-stone-500">
                        ဒီ Channel မှာ မှတ်ချက်ရေးခွင့် ပိတ်ထားသည်။
                      </p>
                    )}
                    {joined && !isPending && !bannedSelf && commentsEnabled !== false && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void addComment(post.id);
                        }}
                        className="mt-2 flex items-center gap-2"
                      >
                        <input
                          value={commentDrafts[post.id] || ""}
                          onChange={(event) => setCommentDrafts((old) => ({
                            ...old,
                            [post.id]: event.target.value,
                          }))}
                          maxLength={2000}
                          placeholder="မှတ်ချက်ရေးပါ..."
                          className="min-w-0 flex-1 rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-sm outline-none focus:border-[#b99558]"
                        />
                        <button
                          type="submit"
                          disabled={busy || !(commentDrafts[post.id] || "").trim()}
                          className="rounded-xl bg-[#791e30] px-3 py-2 text-xs font-bold text-[#f1d493] disabled:opacity-40"
                        >
                          ပို့မယ်
                        </button>
                      </form>
                    )}
                  </div>
                </article>
              ))
            )}
            </>)}
          </>
        )}
      </section>

      {menuTarget && (() => {
        const rowClass =
          "flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold text-[#fff7ea] transition hover:bg-white/10 active:bg-white/15 disabled:opacity-50";
        const iconClass = "w-6 shrink-0 text-center text-base leading-none";
        const post = menuTarget.type === "post" ? menuTarget.post : null;
        const comment = menuTarget.type === "comment" ? menuTarget.comment : null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={post ? "ပို့စ် လုပ်ဆောင်ချက်များ" : "မှတ်ချက် လုပ်ဆောင်ချက်များ"}
            className="fixed inset-0 z-[85] flex items-center justify-center overflow-hidden bg-black/55 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))] backdrop-blur-[2px]"
            onClickCapture={(event) => {
              if (Date.now() - menuOpenedAtRef.current < 400) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onClick={() => setMenuTarget(null)}
            onContextMenu={(event) => event.preventDefault()}
          >
            <div
              className="flex max-h-full w-full max-w-[320px] flex-col items-start gap-3 overflow-y-auto overflow-x-hidden py-1"
              onClick={(event) => event.stopPropagation()}
            >
              {post && userId && (
                <OwlReactionBar
                  targetId={post.id}
                  targetType="channel"
                  userId={userId}
                  variant="overlay"
                  onReacted={() => setMenuTarget(null)}
                />
              )}
              <div
                role="menu"
                aria-label={post ? "ပို့စ် လုပ်ဆောင်ချက်များ" : "မှတ်ချက် လုပ်ဆောင်ချက်များ"}
                className="w-[260px] max-w-full shrink-0 overflow-hidden rounded-2xl bg-[#2b2126]/95 py-1.5 shadow-[0_16px_44px_rgba(0,0,0,0.5)] ring-1 ring-white/10 backdrop-blur"
              >
                {post?.content && (
                  <button type="button" role="menuitem" onClick={() => void copyText(post.content || "")} className={rowClass}>
                    <span className={iconClass}>⧉</span>
                    ကော်ပီကူးရန်
                  </button>
                )}
                {comment && (
                  <button type="button" role="menuitem" onClick={() => void copyText(comment.content)} className={rowClass}>
                    <span className={iconClass}>⧉</span>
                    ကော်ပီကူးရန်
                  </button>
                )}
                {post && canPost && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => { setMenuTarget(null); void togglePinPost(post); }}
                    className={rowClass}
                  >
                    <span className={iconClass}>📌</span>
                    {post.is_pinned ? "ချိတ်ဖြုတ်ရန်" : "ချိတ်ရန်"}
                  </button>
                )}
                {post && (post.author_id === userId || canPost) && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => { setMenuTarget(null); void editPost(post); }}
                    className={rowClass}
                  >
                    <span className={iconClass}>✎</span>
                    ပြင်ရန်
                  </button>
                )}
                {post && (post.author_id === userId || canPost) && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => { setMenuTarget(null); void deletePost(post); }}
                    className={`${rowClass} text-red-400`}
                  >
                    <span className={iconClass}>🗑</span>
                    ဖျက်ရန်
                  </button>
                )}
                {comment && (comment.user_id === userId || canPost) && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => { setMenuTarget(null); void deleteComment(comment); }}
                    className={`${rowClass} text-red-400`}
                  >
                    <span className={iconClass}>🗑</span>
                    ဖျက်ရန်
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </main>
  );
}
