"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Tab =
  | "rooms"
  | "messages"
  | "videos"
  | "reports"
  | "channels"
  | "posts";

type Room = {
  id: string;
  name: string | null;
  room_type: string;
  created_at: string;
};

type Message = {
  id: string;
  room_id: string;
  sender_id: string;
  content: string | null;
  message_type: string;
  media_name: string | null;
  deleted_at: string | null;
  created_at: string;
};

type Video = {
  id: string;
  user_id: string;
  caption: string | null;
  status: string;
  privacy: string;
  created_at: string;
};

type Report = {
  id: string;
  video_id: string;
  reporter_id: string;
  reason: string;
  details: string | null;
  created_at: string;
};

type Channel = {
  id: string;
  owner_id: string;
  title: string;
  username: string;
  description: string | null;
  visibility: string;
  status: string;
  created_at: string;
};

type Post = {
  id: string;
  channel_id: string;
  author_id: string;
  content: string | null;
  post_type: string;
  media_name: string | null;
  views_count: number;
  is_pinned: boolean;
  created_at: string;
};

type Member = {
  id: string;
  room_id: string;
  user_id: string;
  role: string;
  joined_at: string;
};

export default function AdminCommunityPage() {
  const [tab, setTab] = useState<Tab>("rooms");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedRoom, setSelectedRoom] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const [
      roomResult,
      messageResult,
      videoResult,
      reportResult,
      channelResult,
      postResult,
      memberResult,
    ] = await Promise.all([
      supabase
        .from("chat_rooms")
        .select("id,name,room_type,created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("chat_messages")
        .select(
          "id,room_id,sender_id,content,message_type,media_name,deleted_at,created_at"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("short_videos")
        .select("id,user_id,caption,status,privacy,created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("short_video_reports")
        .select("id,video_id,reporter_id,reason,details,created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("channels")
        .select(
          "id,owner_id,title,username,description,visibility,status,created_at"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("channel_posts")
        .select(
          "id,channel_id,author_id,content,post_type,media_name,views_count,is_pinned,created_at"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("chat_room_members")
        .select("id,room_id,user_id,role,joined_at")
        .order("joined_at", { ascending: false })
        .limit(200),
    ]);

    const firstError =
      roomResult.error ||
      messageResult.error ||
      videoResult.error ||
      reportResult.error ||
      channelResult.error ||
      postResult.error ||
      memberResult.error;

    if (firstError) {
      setError(firstError.message);
    } else {
      setRooms(roomResult.data || []);
      setMessages(messageResult.data || []);
      setVideos(videoResult.data || []);
      setReports(reportResult.data || []);
      setChannels(channelResult.data || []);
      setPosts(postResult.data || []);
      setMembers(memberResult.data || []);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function deleteMessage(id: string) {
    if (!confirm("ဒီ Message ကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("chat_messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function updateVideoStatus(id: string, status: string) {
    const { error } = await supabase
      .from("short_videos")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function deleteVideo(id: string) {
    if (!confirm("ဒီ Short Video ကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("short_videos")
      .delete()
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function updateChannelStatus(id: string, status: string) {
    const { error } = await supabase
      .from("channels")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function deleteReport(id: string) {
    if (!confirm("ဒီ Report ကို ဖယ်ရှားမှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("short_video_reports")
      .delete()
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function togglePostPin(post: Post) {
    const { error } = await supabase
      .from("channel_posts")
      .update({
        is_pinned: !post.is_pinned,
        updated_at: new Date().toISOString(),
      })
      .eq("id", post.id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function deletePost(id: string) {
    if (!confirm("ဒီ Channel Post ကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("channel_posts")
      .delete()
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "rooms", label: "Chat Rooms", count: rooms.length },
    { id: "messages", label: "Chat Messages", count: messages.length },
    { id: "videos", label: "Short Videos", count: videos.length },
    { id: "reports", label: "Reports", count: reports.length },
    { id: "channels", label: "Channels", count: channels.length },
    { id: "posts", label: "Channel Posts", count: posts.length },
  ];

  const card =
    "rounded-2xl border border-[#eadcc9] bg-white p-4 shadow-sm";
  const button =
    "rounded-xl border border-[#eadcc9] px-3 py-2 text-sm font-semibold text-[#791e30]";

  return (
    <main className="min-h-screen bg-[#f7f1e8] p-4 text-[#302326] sm:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#b99558]">
              PYINSARA ADMIN
            </p>
            <h1 className="text-2xl font-bold text-[#791e30]">
              Community Management
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Chat, Videos, Reports နှင့် Channels စီမံရန်
            </p>
          </div>
          <button onClick={() => void loadData()} className={button}>
            ပြန်လည်စစ်ဆေးရန်
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tabs.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-2xl border p-4 text-left ${
                tab === item.id
                  ? "border-[#791e30] bg-[#791e30] text-white"
                  : "border-[#eadcc9] bg-white text-[#302326]"
              }`}
            >
              <p className="text-sm">{item.label}</p>
              <p className="mt-1 text-2xl font-bold">{item.count}</p>
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className={card}>Loading Community Data...</div>
        ) : (
          <>
            {tab === "rooms" && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  Chat Rooms နှင့် Members
                </h2>
                {rooms.length === 0 ? (
                  <div className={card}>Chat Room မရှိသေးပါ။</div>
                ) : (
                  rooms.map((room) => (
                    <div key={room.id} className={card}>
                      <p className="font-bold">
                        {room.name || "အမည်မရှိ"}
                      </p>
                      <p className="text-sm text-gray-600">
                        Type: {room.room_type}
                      </p>
                      <p className="text-xs text-gray-500">
                        {new Date(room.created_at).toLocaleString()}
                      </p>
                      <button
                        className={`${button} mt-3`}
                        onClick={() =>
                          setSelectedRoom(
                            selectedRoom === room.id ? "" : room.id
                          )
                        }
                      >
                        {selectedRoom === room.id
                          ? "Members ပိတ်ရန်"
                          : "Members ကြည့်ရန်"}
                      </button>
                      {selectedRoom === room.id && (
                        <div className="mt-3 space-y-2">
                          {members
                            .filter((member) => member.room_id === room.id)
                            .map((member) => (
                              <div
                                key={member.id}
                                className="rounded-xl bg-[#f7f1e8] p-3 text-sm"
                              >
                                <p className="break-all">{member.user_id}</p>
                                <p className="text-gray-600">
                                  Role: {member.role}
                                </p>
                              </div>
                            ))}
                          {members.filter(
                            (member) => member.room_id === room.id
                          ).length === 0 && (
                            <p className="text-sm text-gray-500">
                              Member မရှိပါ သို့မဟုတ် စာရင်းထဲတွင် မပါသေးပါ။
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === "messages" && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  Chat Messages (နောက်ဆုံး ၁၀၀ ခု)
                </h2>
                {messages.length === 0 ? (
                  <div className={card}>Message မရှိသေးပါ။</div>
                ) : (
                  messages.map((message) => (
                    <div key={message.id} className={card}>
                      <p className="text-sm font-semibold">
                        {message.content ||
                          message.media_name ||
                          `[${message.message_type}]`}
                      </p>
                      <p className="mt-1 break-all text-xs text-gray-500">
                        Sender: {message.sender_id}
                      </p>
                      <p className="break-all text-xs text-gray-500">
                        Room: {message.room_id}
                      </p>
                      <p className="text-xs text-gray-500">
                        {new Date(message.created_at).toLocaleString()}
                      </p>
                      {message.deleted_at ? (
                        <p className="mt-2 text-sm text-red-600">
                          Deleted
                        </p>
                      ) : (
                        <button
                          className="mt-3 rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                          onClick={() => void deleteMessage(message.id)}
                        >
                          Message ဖျက်ရန်
                        </button>
                      )}
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === "videos" && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  Short Videos
                </h2>
                {videos.length === 0 ? (
                  <div className={card}>Video မရှိသေးပါ။</div>
                ) : (
                  videos.map((video) => (
                    <div key={video.id} className={card}>
                      <p className="font-semibold">
                        {video.caption || "Caption မရှိ"}
                      </p>
                      <p className="mt-1 break-all text-xs text-gray-500">
                        User: {video.user_id}
                      </p>
                      <p className="text-sm">
                        Status: <b>{video.status}</b> · {video.privacy}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          className={button}
                          onClick={() =>
                            void updateVideoStatus(video.id, "active")
                          }
                        >
                          Active
                        </button>
                        <button
                          className={button}
                          onClick={() =>
                            void updateVideoStatus(video.id, "hidden")
                          }
                        >
                          Hide
                        </button>
                        <button
                          className="rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                          onClick={() => void deleteVideo(video.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === "reports" && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  Video Reports
                </h2>
                {reports.length === 0 ? (
                  <div className={card}>Report မရှိသေးပါ။</div>
                ) : (
                  reports.map((report) => (
                    <div key={report.id} className={card}>
                      <p className="font-bold">{report.reason}</p>
                      <p className="mt-1 text-sm">
                        {report.details || "အသေးစိတ်မရှိ"}
                      </p>
                      <p className="mt-1 break-all text-xs text-gray-500">
                        Video: {report.video_id}
                      </p>
                      <p className="break-all text-xs text-gray-500">
                        Reporter: {report.reporter_id}
                      </p>
                      <button
                        className="mt-3 rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                        onClick={() => void deleteReport(report.id)}
                      >
                        Report ဖယ်ရှားရန်
                      </button>
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === "channels" && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  Channels
                </h2>
                {channels.length === 0 ? (
                  <div className={card}>Channel မရှိသေးပါ။</div>
                ) : (
                  channels.map((channel) => (
                    <div key={channel.id} className={card}>
                      <p className="font-bold text-[#791e30]">
                        {channel.title}
                      </p>
                      <p className="text-sm text-gray-600">
                        @{channel.username}
                      </p>
                      {channel.description && (
                        <p className="mt-2 text-sm">
                          {channel.description}
                        </p>
                      )}
                      <p className="mt-2 text-sm">
                        Visibility: {channel.visibility} · Status:{" "}
                        <b>{channel.status}</b>
                      </p>
                      <p className="mt-1 break-all text-xs text-gray-500">
                        Owner: {channel.owner_id}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          className={button}
                          onClick={() =>
                            void updateChannelStatus(channel.id, "active")
                          }
                        >
                          Active
                        </button>
                        <button
                          className={button}
                          onClick={() =>
                            void updateChannelStatus(channel.id, "suspended")
                          }
                        >
                          Suspend
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === "posts" && (
              <section className="space-y-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  Channel Posts
                </h2>
                {posts.length === 0 ? (
                  <div className={card}>Channel Post မရှိသေးပါ။</div>
                ) : (
                  posts.map((post) => (
                    <div key={post.id} className={card}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-[#791e30]">
                          {post.post_type}
                        </p>
                        {post.is_pinned && (
                          <span className="rounded-full bg-[#f7f1e8] px-3 py-1 text-xs font-semibold text-[#791e30]">
                            Pinned
                          </span>
                        )}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm">
                        {post.content || post.media_name || "စာသားမရှိ"}
                      </p>
                      <p className="mt-2 break-all text-xs text-gray-500">
                        Channel: {post.channel_id}
                      </p>
                      <p className="break-all text-xs text-gray-500">
                        Author: {post.author_id}
                      </p>
                      <p className="text-xs text-gray-500">
                        Views: {post.views_count} ·{" "}
                        {new Date(post.created_at).toLocaleString()}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          className={button}
                          onClick={() => void togglePostPin(post)}
                        >
                          {post.is_pinned ? "Unpin" : "Pin"}
                        </button>
                        <button
                          className="rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                          onClick={() => void deletePost(post.id)}
                        >
                          Delete Post
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
