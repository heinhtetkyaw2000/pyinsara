"use client";

import {
  useEffect,
  useRef,
  useState,
  FormEvent,
  ChangeEvent,
} from "react";
import { supabase } from "@/lib/supabase";

type Reaction =
  | "love"
  | "funny"
  | "sad"
  | "wow"
  | "angry"
  | "thanks";

type MediaItem = {
  id: string;
  post_id: string;
  media_path: string;
  media_type: string;
  url: string;
};

type CommentItem = {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  author: string;
};

type Post = {
  id: string;
  user_id: string;
  content: string;
  media_type: string | null;
  media_path: string | null;
  created_at: string;
  author: string;
  avatar: string | null;
  media: MediaItem[];
  myReaction: Reaction | null;
  reactionCounts: Record<Reaction, number>;
  comments: CommentItem[];
  shareCount: number;
  repostCount: number;
  saved: boolean;
  savedFolderId: string | null;
};

type Person = {
  id: string;
  full_name: string;
  avatar_path: string | null;
  bio?: string | null;
  avatarUrl?: string;
  following?: boolean;
};

type SavedFolder = {
  id: string;
  name: string;
  is_default?: boolean;
};

type ViewTab =
  | "feed"
  | "posts"
  | "saved"
  | "reposts"
  | "recent";

const reactionOptions: {
  id: Reaction;
  label: string;
  emoji: string;
}[] = [
  { id: "love", label: "ချစ်တယ်", emoji: "❤️" },
  { id: "funny", label: "ရယ်ရတယ်", emoji: "😂" },
  { id: "sad", label: "ဝမ်းနည်း", emoji: "😢" },
  { id: "wow", label: "အံ့ဩ", emoji: "😮" },
  { id: "angry", label: "စိတ်ဆိုး", emoji: "😡" },
  { id: "thanks", label: "ကျေးဇူး", emoji: "🙏" },
];

const emptyCounts = (): Record<Reaction, number> => ({
  love: 0,
  funny: 0,
  sad: 0,
  wow: 0,
  angry: 0,
  thanks: 0,
});

function initial(name: string) {
  return name?.trim()?.charAt(0) || "P";
}

function dateLabel(value: string) {
  return new Date(value).toLocaleString("my-MM", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function avatarUrl(path: string | null) {
  if (!path) return "";
  if (path.startsWith("http")) return path;

  return supabase.storage
    .from("social-media")
    .getPublicUrl(path).data.publicUrl;
}

export default function SocialPage() {
  const [user, setUser] = useState<any>(null);
  const [profileName, setProfileName] = useState("အသုံးပြုသူ");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [content, setContent] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);

  const [search, setSearch] = useState("");
  const [searchFilter, setSearchFilter] = useState<
    "all" | "posts" | "people"
  >("all");
  const [activeTab, setActiveTab] = useState<ViewTab>("feed");

  const [openReaction, setOpenReaction] = useState<string | null>(null);
  const [commentInputs, setCommentInputs] = useState<
    Record<string, string>
  >({});
  const [showComments, setShowComments] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [folders, setFolders] = useState<SavedFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [folderPost, setFolderPost] = useState<string | null>(null);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const [profileView, setProfileView] = useState<string | null>(null);
  const [profilePosts, setProfilePosts] = useState<Post[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;

    async function start() {
      const { data, error: authError } =
        await supabase.auth.getUser();

      if (!active) return;

      if (authError || !data.user) {
        setUser(null);
        setLoading(false);
        return;
      }

      setUser(data.user);

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name,avatar_path")
        .eq("id", data.user.id)
        .maybeSingle();

      if (!active) return;

      if (profile?.full_name) {
        setProfileName(profile.full_name);
      }

      if (profile?.avatar_path) {
        setProfileAvatar(avatarUrl(profile.avatar_path));
      }

      await Promise.all([
        loadPosts(data.user.id),
        loadFolders(data.user.id),
        loadRecent(data.user.id),
      ]);
    }

    start();

    const { data: listener } =
      supabase.auth.onAuthStateChange(() => {
        start();
      });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const urls = selectedFiles.map((file) =>
      URL.createObjectURL(file)
    );

    setPreviews(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [selectedFiles]);

  async function loadFolders(userId: string) {
    const { data, error: folderError } = await supabase
      .from("social_saved_folders")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });

    if (folderError) {
      setError(folderError.message);
      return;
    }

    setFolders((data || []) as SavedFolder[]);
  }

  async function loadRecent(userId: string) {
    const { data } = await supabase
      .from("social_recently_viewed")
      .select("post_id")
      .eq("user_id", userId)
      .order("viewed_at", { ascending: false })
      .limit(50);

    setRecentIds((data || []).map((item: any) => item.post_id));
  }

  async function loadPosts(userId: string) {
    setLoading(true);
    setError("");

    try {
      const { data: postRows, error: postError } =
        await supabase
          .from("social_posts")
          .select(
            "id,user_id,content,media_type,media_path,created_at"
          )
          .order("created_at", { ascending: false })
          .limit(50);

      if (postError) throw postError;

      const rows = postRows || [];

      if (!rows.length) {
        setPosts([]);
        setLoading(false);
        return;
      }

      const ids = rows.map((p: any) => p.id);
      const userIds = [
        ...new Set(rows.map((p: any) => p.user_id)),
      ];

      const [
        profilesResult,
        mediaResult,
        likesResult,
        commentsResult,
        sharesResult,
        repostsResult,
        savedResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("id,full_name,avatar_path")
          .in("id", userIds),

        supabase
          .from("social_post_media")
          .select("*")
          .in("post_id", ids)
          .order("sort_order"),

        supabase
          .from("social_likes")
          .select("post_id,user_id,reaction_type")
          .in("post_id", ids),

        supabase
          .from("social_comments")
          .select("*")
          .in("post_id", ids)
          .order("created_at"),

        supabase
          .from("social_shares")
          .select("post_id")
          .in("post_id", ids),

        supabase
          .from("social_reposts")
          .select("post_id,user_id")
          .in("post_id", ids),

        supabase
          .from("social_saved_posts")
          .select("post_id,folder_id")
          .eq("user_id", userId)
          .in("post_id", ids),
      ]);

      if (mediaResult.error) throw mediaResult.error;
      if (likesResult.error) throw likesResult.error;
      if (commentsResult.error) throw commentsResult.error;

      const profiles = profilesResult.data || [];
      const mediaRows = mediaResult.data || [];
      const likes = likesResult.data || [];
      const commentRows = commentsResult.data || [];
      const shares = sharesResult.data || [];
      const reposts = repostsResult.data || [];
      const savedRows = savedResult.data || [];

      const signedMedia = await Promise.all(
        mediaRows.map(async (item: any) => {
          const { data } = await supabase.storage
            .from("social-media")
            .createSignedUrl(item.media_path, 3600);

          return {
            ...item,
            url: data?.signedUrl || "",
          };
        })
      );

      const result: Post[] = rows.map((p: any) => {
        const profile = profiles.find(
          (x: any) => x.id === p.user_id
        );

        const postMedia = signedMedia.filter(
          (m: any) => m.post_id === p.id
        );

        const counts = emptyCounts();

        likes
          .filter((like: any) => like.post_id === p.id)
          .forEach((like: any) => {
            if (like.reaction_type in counts) {
              counts[like.reaction_type as Reaction]++;
            }
          });

        const myLike = likes.find(
          (like: any) =>
            like.post_id === p.id &&
            like.user_id === userId
        );

        const postComments = commentRows
          .filter((c: any) => c.post_id === p.id)
          .map((c: any) => {
            const authorProfile = profiles.find(
              (x: any) => x.id === c.user_id
            );

            return {
              ...c,
              author:
                authorProfile?.full_name || "အသုံးပြုသူ",
            };
          });

        return {
          ...p,
          author: profile?.full_name || "အသုံးပြုသူ",
          avatar: profile?.avatar_path || null,
          media: postMedia,
          myReaction: myLike?.reaction_type || null,
          reactionCounts: counts,
          comments: postComments,
          shareCount: shares.filter(
            (s: any) => s.post_id === p.id
          ).length,
          repostCount: reposts.filter(
            (r: any) => r.post_id === p.id
          ).length,
          saved: savedRows.some(
            (s: any) => s.post_id === p.id
          ),
          savedFolderId:
            savedRows.find((s: any) => s.post_id === p.id)?.folder_id || null,
        };
      });

      setPosts(result);
    } catch (err: any) {
      setError(
        err.message || "Post များဖတ်ရာတွင် အမှားရှိနေပါသည်။"
      );
    } finally {
      setLoading(false);
    }
  }

  function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const all = [...selectedFiles, ...files];
    const images = all.filter((f) => f.type.startsWith("image/"));
    const others = all.filter(
      (f) =>
        f.type.startsWith("video/") ||
        f.type.startsWith("audio/")
    );

    if (images.length && others.length) {
      setError("ပုံနှင့် Video/Audio ကို Post တစ်ခုတည်းတွင် မရောပါနှင့်။");
      e.target.value = "";
      return;
    }

    if (images.length > 10 || others.length > 1) {
      setError("ပုံ ၁၀ ပုံ သို့မဟုတ် Video/Audio တစ်ဖိုင်သာ ရွေးပါ။");
      e.target.value = "";
      return;
    }

    if (all.some(
      (f) =>
        !f.type.startsWith("image/") &&
        !f.type.startsWith("video/") &&
        !f.type.startsWith("audio/")
    )) {
      setError("ပုံ၊ Video၊ Audio ဖိုင်များကိုသာ ရွေးပါ။");
      e.target.value = "";
      return;
    }

    setError("");
    setSelectedFiles(all);
    e.target.value = "";
  }

  async function createPost(e: FormEvent) {
    e.preventDefault();
    if (!user || posting) return;

    if (!content.trim() && !selectedFiles.length) {
      setError("စာသား သို့မဟုတ် မီဒီယာတစ်ခုခု ထည့်ပါ။");
      return;
    }

    setPosting(true);
    setError("");

    let postId: string | null = null;
    const uploaded: string[] = [];

    try {
      const first = selectedFiles[0];
      const mediaType = first
        ? first.type.startsWith("image/")
          ? "image"
          : first.type.startsWith("video/")
            ? "video"
            : "audio"
        : null;

      const { data: post, error: insertError } = await supabase
        .from("social_posts")
        .insert({
          user_id: user.id,
          content: content.trim(),
          media_type: mediaType,
          media_path: null,
          visibility: "public",
        })
        .select("id")
        .single();

      if (insertError) throw insertError;
      postId = post.id;

      if (selectedFiles.length) {
        const mediaRows = [];

        for (let i = 0; i < selectedFiles.length; i++) {
          const file = selectedFiles[i];
          const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const path = `${user.id}/${postId}/${Date.now()}-${i}-${safeName}`;

          const { error: uploadError } = await supabase.storage
            .from("social-media")
            .upload(path, file, {
              cacheControl: "3600",
              upsert: false,
              contentType: file.type,
            });

          if (uploadError) throw uploadError;
          uploaded.push(path);

          mediaRows.push({
            post_id: postId,
            user_id: user.id,
            media_path: path,
            media_type: mediaType,
            sort_order: i,
          });
        }

        const { error: mediaError } = await supabase
          .from("social_post_media")
          .insert(mediaRows);

        if (mediaError) throw mediaError;

        const { error: updateError } = await supabase
          .from("social_posts")
          .update({
            media_path: uploaded[0],
            media_type: mediaType,
          })
          .eq("id", postId)
          .eq("user_id", user.id);

        if (updateError) throw updateError;
      }

      setContent("");
      setSelectedFiles([]);
      if (fileInput.current) fileInput.current.value = "";
      await loadPosts(user.id);
    } catch (err: any) {
      if (uploaded.length) {
        await supabase.storage.from("social-media").remove(uploaded);
      }
      if (postId) {
        await supabase.from("social_posts").delete().eq("id", postId);
      }
      setError(err.message || "Post တင်၍ မရပါ။");
    } finally {
      setPosting(false);
    }
  }

  async function selectReaction(post: Post, reaction: Reaction) {
    if (!user || busy) return;
    setBusy(post.id);

    try {
      if (post.myReaction === reaction) {
        const { error } = await supabase
          .from("social_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", user.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("social_likes")
          .upsert(
            {
              post_id: post.id,
              user_id: user.id,
              reaction_type: reaction,
            },
            { onConflict: "post_id,user_id" }
          );

        if (error) throw error;
      }

      setOpenReaction(null);
      await loadPosts(user.id);
    } catch (err: any) {
      setError(`Reaction မလုပ်နိုင်ပါ: ${err.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function addComment(post: Post) {
    if (!user || busy) return;
    const value = (commentInputs[post.id] || "").trim();
    if (!value) return;

    setBusy(post.id);

    try {
      const { error } = await supabase
        .from("social_comments")
        .insert({
          post_id: post.id,
          user_id: user.id,
          content: value,
        });

      if (error) throw error;

      setCommentInputs((old) => ({ ...old, [post.id]: "" }));
      await loadPosts(user.id);
      setShowComments(post.id);
    } catch (err: any) {
      setError(`Comment မတင်နိုင်ပါ: ${err.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function deleteComment(comment: CommentItem) {
    if (!user || comment.user_id !== user.id) return;

    const { error } = await supabase
      .from("social_comments")
      .delete()
      .eq("id", comment.id)
      .eq("user_id", user.id);

    if (error) {
      setError(error.message);
      return;
    }

    await loadPosts(user.id);
  }

  async function deletePost(post: Post) {
    if (!user || post.user_id !== user.id) return;
    if (!window.confirm("ဒီ Post ကို ဖျက်မှာ သေချာပါသလား။")) return;

    try {
      const paths = post.media.map((m) => m.media_path).filter(Boolean);

      if (paths.length) {
        const { error: storageError } = await supabase.storage
          .from("social-media")
          .remove(paths);

        if (storageError) throw storageError;
      }

      const { error } = await supabase
        .from("social_posts")
        .delete()
        .eq("id", post.id)
        .eq("user_id", user.id);

      if (error) throw error;
      await loadPosts(user.id);
    } catch (err: any) {
      setError(`Post ဖျက်၍မရပါ: ${err.message}`);
    }
  }

  async function sharePost(post: Post) {
    if (!user) return;

    const url = `${window.location.origin}/social?post=${post.id}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Pyinsara Social",
          text: post.content || "Pyinsara မှ Post တစ်ခု",
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        alert("Post Link ကို Copy ကူးပြီးပါပြီ။");
      }

      const { error } = await supabase
        .from("social_shares")
        .upsert(
          { post_id: post.id, user_id: user.id },
          { onConflict: "post_id,user_id" }
        );

      if (error) throw error;
      await loadPosts(user.id);
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setError(`Share မအောင်မြင်ပါ: ${err.message}`);
      }
    }
  }

  async function copyPost(post: Post) {
    try {
      await navigator.clipboard.writeText(post.content || "");
      alert("Post စာသားကို Copy ကူးပြီးပါပြီ။");
    } catch {
      setError("စာသား Copy မကူးနိုင်ပါ။");
    }
  }

  async function savePost(post: Post, folderId: string) {
    if (!user) return;

    try {
      const { error } = await supabase
        .from("social_saved_posts")
        .upsert(
          {
            user_id: user.id,
            post_id: post.id,
            folder_id: folderId,
          },
          { onConflict: "user_id,post_id" }
        );

      if (error) throw error;

      setFolderPost(null);
      await loadPosts(user.id);
      alert("Saved Posts ထဲ သိမ်းပြီးပါပြီ။");
    } catch (err: any) {
      setError(`သိမ်း၍မရပါ: ${err.message}`);
    }
  }

  async function removeSavedPost(post: Post) {
    if (!user) return;

    const { error } = await supabase
      .from("social_saved_posts")
      .delete()
      .eq("user_id", user.id)
      .eq("post_id", post.id);

    if (error) {
      setError(error.message);
      return;
    }

    await loadPosts(user.id);
  }

  async function createFolder() {
    const name = newFolderName.trim();
    if (!user || !name) return;

    const { error } = await supabase
      .from("social_saved_folders")
      .insert({ user_id: user.id, name });

    if (error) {
      setError(error.message);
      return;
    }

    setNewFolderName("");
    setShowNewFolder(false);
    await loadFolders(user.id);
  }

  async function renameFolder(folder: SavedFolder) {
    const name = window.prompt("Folder အမည်အသစ်", folder.name);
    if (!name?.trim() || !user) return;

    const { error } = await supabase
      .from("social_saved_folders")
      .update({ name: name.trim() })
      .eq("id", folder.id)
      .eq("user_id", user.id);

    if (error) {
      setError(error.message);
      return;
    }

    await loadFolders(user.id);
  }

  async function deleteFolder(folder: SavedFolder) {
    if (!user || folder.is_default) return;
    if (!window.confirm(`"${folder.name}" Folder ကို ဖျက်မှာလား။`)) return;

    const { error } = await supabase
      .from("social_saved_folders")
      .delete()
      .eq("id", folder.id)
      .eq("user_id", user.id);

    if (error) {
      setError(error.message);
      return;
    }

    setSelectedFolder(null);
    await loadFolders(user.id);
    await loadPosts(user.id);
  }

  async function repost(post: Post) {
    if (!user) return;

    try {
      const { error } = await supabase
        .from("social_reposts")
        .upsert(
          { user_id: user.id, post_id: post.id },
          { onConflict: "user_id,post_id" }
        );

      if (error) throw error;
      await loadPosts(user.id);
      alert("Repost ပြုလုပ်ပြီးပါပြီ။");
    } catch (err: any) {
      setError(`Repost မလုပ်နိုင်ပါ: ${err.message}`);
    }
  }

  async function removeRepost(post: Post) {
    if (!user) return;

    const { error } = await supabase
      .from("social_reposts")
      .delete()
      .eq("user_id", user.id)
      .eq("post_id", post.id);

    if (error) {
      setError(error.message);
      return;
    }

    await loadPosts(user.id);
  }

  async function viewPost(post: Post) {
    if (!user) return;

    await supabase
      .from("social_recently_viewed")
      .upsert(
        {
          user_id: user.id,
          post_id: post.id,
          viewed_at: new Date().toISOString(),
        },
        { onConflict: "user_id,post_id" }
      );

    await loadRecent(user.id);
  }

  async function searchPeople() {
    if (!user || !search.trim()) {
      setPeople([]);
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name,avatar_path,bio")
      .neq("id", user.id)
      .ilike("full_name", `%${search.trim()}%`)
      .limit(20);

    if (error) {
      setError(error.message);
      return;
    }

    const ids = (data || []).map((p: any) => p.id);

    const { data: follows } = await supabase
      .from("social_follows")
      .select("following_id")
      .eq("follower_id", user.id)
      .in("following_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);

    const followingIds = new Set(
      (follows || []).map((f: any) => f.following_id)
    );

    setPeople(
      (data || []).map((p: any) => ({
        ...p,
        avatarUrl: avatarUrl(p.avatar_path),
        following: followingIds.has(p.id),
      }))
    );
  }

  async function toggleFollow(person: Person) {
    if (!user) return;

    if (person.following) {
      const { error } = await supabase
        .from("social_follows")
        .delete()
        .eq("follower_id", user.id)
        .eq("following_id", person.id);

      if (error) {
        setError(error.message);
        return;
      }
    } else {
      const { error } = await supabase
        .from("social_follows")
        .insert({
          follower_id: user.id,
          following_id: person.id,
        });

      if (error) {
        setError(error.message);
        return;
      }
    }

    setPeople((old) =>
      old.map((p) =>
        p.id === person.id
          ? { ...p, following: !person.following }
          : p
      )
    );
  }

  async function openProfile(personId: string) {
    setProfileView(personId);

    const { data } = await supabase
      .from("social_posts")
      .select("id,user_id,content,media_type,media_path,created_at")
      .eq("user_id", personId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (!data?.length) {
      setProfilePosts([]);
      return;
    }

    const mediaRows = await supabase
      .from("social_post_media")
      .select("*")
      .in("post_id", data.map((p: any) => p.id))
      .order("sort_order");

    const signed = await Promise.all(
      (mediaRows.data || []).map(async (m: any) => {
        const { data: file } = await supabase.storage
          .from("social-media")
          .createSignedUrl(m.media_path, 3600);

        return { ...m, url: file?.signedUrl || "" };
      })
    );

    setProfilePosts(
      data.map((p: any) => ({
        ...p,
        author: "အသုံးပြုသူ",
        avatar: null,
        media: signed.filter((m: any) => m.post_id === p.id),
        myReaction: null,
        reactionCounts: emptyCounts(),
        comments: [],
        shareCount: 0,
        repostCount: 0,
        saved: false,
        savedFolderId: null,
      }))
    );
  }

  async function downloadMedia(media: MediaItem) {
    if (!media.url) return;

    try {
      const response = await fetch(media.url);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = media.media_path.split("/").pop() || "pyinsara-media";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(media.url, "_blank");
    }
  }

  async function signIn() {
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
  }

  useEffect(() => {
    if (!search.trim() || !user) {
      setPeople([]);
      return;
    }

    const timer = window.setTimeout(() => {
      searchPeople();
    }, 350);

    return () => window.clearTimeout(timer);
  }, [search, user]);

  const filteredPosts = posts.filter((post) => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      post.content?.toLowerCase().includes(term) ||
      post.author?.toLowerCase().includes(term)
    );
  });

  const displayedPosts = (() => {
    if (activeTab === "posts") {
      return posts.filter((p) => p.user_id === user?.id);
    }
    if (activeTab === "saved") {
      return posts.filter((p) => {
        if (!p.saved) return false;
        if (!selectedFolder) return true;
        return p.savedFolderId === selectedFolder;
      });
    }
    if (activeTab === "reposts") {
      return posts.filter((p) =>
        p.user_id !== user?.id && p.repostCount > 0
      );
    }
    if (activeTab === "recent") {
      return recentIds
        .map((id) => posts.find((p) => p.id === id))
        .filter((p): p is Post => Boolean(p));
    }
    return filteredPosts;
  })();

  if (loading) {
    return (
      <main className="min-h-screen bg-[#171315] text-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-3">🦉</div>
          <p className="text-[#C5A15E]">Pyinsara Social ဖွင့်နေပါသည်...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-[#171315] text-white flex items-center justify-center p-5">
        <section className="w-full max-w-md rounded-3xl border border-[#C5A15E]/30 bg-[#292324] p-8 text-center shadow-2xl">
          <img
            src="/pyinsara-logo.jpg"
            alt="Pyinsara"
            className="mx-auto mb-5 h-20 w-20 rounded-2xl object-contain"
          />
          <h1 className="text-3xl font-black text-[#C5A15E]">
            Pyinsara Social
          </h1>
          <p className="mt-3 text-gray-300">
            မိတ်ဆွေများနှင့် မျှဝေ၊ ဆက်သွယ်၊ ပျော်ရွှင်လိုက်ပါ။
          </p>
          <button
            onClick={signIn}
            className="mt-7 w-full rounded-xl bg-[#791E30] py-3 font-bold text-white"
          >
            အကောင့်ဝင်ရန်
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#171315] pb-24 text-white">
      <div className="mx-auto max-w-3xl px-3 sm:px-5">

        {/* Header */}
        <header className="sticky top-0 z-30 -mx-3 flex items-center justify-between border-b border-[#C5A15E]/20 bg-[#171315]/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:px-5">
          <div className="flex items-center gap-3">
            <img
              src="/pyinsara-logo.jpg"
              alt="Pyinsara Logo"
              className="h-11 w-11 rounded-xl border border-[#C5A15E]/50 bg-white object-contain"
            />
            <div>
              <h1 className="text-xl font-black tracking-wide text-[#D7B56D]">
                Pyinsara Social
              </h1>
              <p className="text-[10px] tracking-widest text-gray-400">
                CONNECT · SHARE · INSPIRE
              </p>
            </div>
          </div>

          <button
            onClick={() => openProfile(user.id)}
            className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-[#C5A15E]"
            title="ကျွန်ုပ်၏ Profile"
          >
            {profileAvatar ? (
              <img src={profileAvatar} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="font-bold text-[#D7B56D]">
                {initial(profileName)}
              </span>
            )}
          </button>
        </header>

        {/* Search */}
        <section className="mt-4 rounded-2xl border border-[#C5A15E]/20 bg-[#292324] p-3">
          <div className="relative flex items-center rounded-xl border border-[#B99558]/50 bg-[#171315] px-3">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Post နှင့် အသုံးပြုသူ ရှာရန်..."
        className="w-full bg-transparent py-3 pl-1 pr-16 text-sm text-white outline-none placeholder:text-gray-500"
      />
      {search && (
        <button type="button" onClick={() => setSearch("")} className="absolute right-10 text-gray-400" aria-label="Clear search">
          ✕
        </button>
      )}
      <span className="absolute right-3 text-lg text-[#C5A15E]">🔍</span>
    </div>

          <div className="mt-3 flex gap-2">
            {[
              ["all", "အားလုံး"],
              ["posts", "Posts"],
              ["people", "People"],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => setSearchFilter(value as any)}
                className={`rounded-full px-4 py-2 text-xs font-bold ${
                  searchFilter === value
                    ? "bg-[#8A263B] text-white"
                    : "bg-[#171315] text-gray-400"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Profile view */}
        {profileView ? (
          <section className="mt-4">
            <button
              onClick={() => setProfileView(null)}
              className="mb-4 rounded-full border border-[#C5A15E]/40 px-4 py-2 text-sm text-[#D7B56D]"
            >
              ← နောက်သို့
            </button>

            <div className="rounded-2xl border border-[#C5A15E]/20 bg-[#292324] p-5 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#C5A15E] bg-[#171315] text-2xl text-[#D7B56D]">
                {initial(profileName)}
              </div>
              <h2 className="mt-3 font-bold text-[#D7B56D]">
                {profileView === user.id ? profileName : "အသုံးပြုသူ Profile"}
              </h2>
              <p className="mt-1 text-xs text-gray-400">Pyinsara Social Member</p>
            </div>

            <h3 className="mb-3 mt-5 font-bold text-[#D7B56D]">
              Posts
            </h3>

            {profilePosts.length === 0 ? (
              <p className="rounded-xl bg-[#292324] p-5 text-center text-sm text-gray-400">
                Post မရှိသေးပါ။
              </p>
            ) : (
              profilePosts.map((post) => (
                <article
                  key={post.id}
                  className="mb-4 rounded-2xl border border-[#C5A15E]/20 bg-[#292324] p-4"
                >
                  <p className="whitespace-pre-wrap text-sm">{post.content}</p>
                  {post.media.map((m) => (
                    <div key={m.id} className="mt-3">
                      {m.media_type === "image" ? (
                        <img src={m.url} alt="" className="max-h-96 w-full rounded-xl object-contain" />
                      ) : m.media_type === "video" ? (
                        <video src={m.url} controls className="w-full rounded-xl" />
                      ) : (
                        <audio src={m.url} controls className="w-full" />
                      )}
                    </div>
                  ))}
                </article>
              ))
            )}
          </section>
        ) : (
          <>
            {/* Search results: People */}
            {search.trim() && searchFilter !== "posts" && (
              <section className="mt-4">
                <h2 className="mb-3 font-bold text-[#D7B56D]">People</h2>
                {people.map((person) => (
                  <div
                    key={person.id}
                    className="mb-2 flex items-center justify-between rounded-xl border border-[#C5A15E]/20 bg-[#292324] p-3"
                  >
                    <button
                      onClick={() => openProfile(person.id)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#171315] text-[#D7B56D]">
                        {person.avatarUrl ? (
                          <img src={person.avatarUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          initial(person.full_name)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">
                          {person.full_name || "Pyinsara User"}
                        </p>
                        <p className="truncate text-xs text-gray-400">
                          {person.bio || "Pyinsara Social Member"}
                        </p>
                      </div>
                    </button>

                    <button
                      onClick={() => toggleFollow(person)}
                      className={`ml-2 rounded-full px-4 py-2 text-xs font-bold ${
                        person.following
                          ? "border border-[#C5A15E] text-[#D7B56D]"
                          : "bg-[#8A263B] text-white"
                      }`}
                    >
                      {person.following ? "Following" : "Follow"}
                    </button>
                  </div>
                ))}
                {people.length === 0 && (
                  <p className="rounded-xl bg-[#292324] p-4 text-center text-xs text-gray-400">
                    ရှာတွေ့သောသူ မရှိသေးပါ။
                  </p>
                )}
              </section>
            )}

            {/* Composer */}
            {!search.trim() && (
              <form
                onSubmit={createPost}
                className="mt-4 rounded-2xl border border-[#C5A15E]/25 bg-[#292324] p-4 shadow-lg"
              >
                <div className="mb-3 flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#171315] font-bold text-[#D7B56D]">
                    {initial(profileName)}
                  </div>
                  <div>
                    <p className="text-sm font-bold">{profileName || "ကျွန်ုပ်"}</p>
                    <p className="text-[11px] text-gray-400">Public Post</p>
                  </div>
                </div>

                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="သင့်အတွေးအမြင်၊ ဓာတ်ပုံ၊ Video များ မျှဝေပါ..."
                  rows={3}
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#171315] p-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#C5A15E]/60"
                />

                {previews.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {previews.map((src, index) => {
                      const file = selectedFiles[index];
                      return (
                        <div key={src} className="relative overflow-hidden rounded-xl bg-black">
                          {file?.type.startsWith("image/") ? (
                            <img src={src} alt="" className="h-36 w-full object-cover" />
                          ) : file?.type.startsWith("video/") ? (
                            <video src={src} controls className="h-36 w-full object-contain" />
                          ) : (
                            <div className="p-3">
                              <p className="mb-2 text-xs text-[#D7B56D]">Audio Preview</p>
                              <audio src={src} controls className="w-full" />
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedFiles((old) => old.filter((_, i) => i !== index))
                            }
                            className="absolute right-2 top-2 rounded-full bg-black/80 px-2 py-1 text-xs"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*,video/*,audio/*"
                  multiple
                  onChange={handleFiles}
                  className="hidden"
                />

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="rounded-full border border-[#C5A15E]/40 px-4 py-2 text-xs font-bold text-[#D7B56D]"
                  >
                    ＋ Photo / Video / Audio
                  </button>
                  <button
                    type="submit"
                    disabled={posting}
                    className="rounded-full bg-[#8A263B] px-6 py-2 text-sm font-bold disabled:opacity-50"
                  >
                    {posting ? "တင်နေသည်..." : "Post တင်မည်"}
                  </button>
                </div>
              </form>
            )}

            {/* Saved folders */}
            {activeTab === "saved" && (
              <section className="mt-4 rounded-2xl border border-[#C5A15E]/20 bg-[#292324] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-bold text-[#D7B56D]">📁 Saved Folders</h2>
                  <button
                    onClick={() => setShowNewFolder(!showNewFolder)}
                    className="rounded-full bg-[#8A263B] px-3 py-2 text-xs font-bold"
                  >
                    ＋ Folder
                  </button>
                </div>

                {showNewFolder && (
                  <div className="mb-3 flex gap-2">
                    <input
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder အမည်"
                      className="min-w-0 flex-1 rounded-lg bg-[#171315] px-3 py-2 text-sm outline-none"
                    />
                    <button
                      onClick={createFolder}
                      className="rounded-lg bg-[#8A263B] px-4 text-xs font-bold"
                    >
                      သိမ်းမည်
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setSelectedFolder(null)}
                    className={`rounded-full px-3 py-2 text-xs ${
                      !selectedFolder ? "bg-[#8A263B]" : "bg-[#171315] text-gray-300"
                    }`}
                  >
                    အားလုံး
                  </button>
                  {folders.map((folder) => (
                    <div key={folder.id} className="flex items-center gap-1">
                      <button
                        onClick={() => setSelectedFolder(folder.id)}
                        className={`rounded-full px-3 py-2 text-xs ${
                          selectedFolder === folder.id
                            ? "bg-[#8A263B]"
                            : "bg-[#171315] text-gray-300"
                        }`}
                      >
                        {folder.name}
                      </button>
                      <button
                        onClick={() => renameFolder(folder)}
                        className="text-xs text-[#D7B56D]"
                        title="အမည်ပြောင်းရန်"
                      >
                        ✎
                      </button>
                      {!folder.is_default && (
                        <button
                          onClick={() => deleteFolder(folder)}
                          className="text-xs text-red-300"
                          title="ဖျက်ရန်"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Main tabs */}
            <nav className="mt-4 grid grid-cols-5 gap-1 rounded-xl border border-[#C5A15E]/20 bg-[#292324] p-1">
              {[
                ["feed", "Feed"],
                ["posts", "My Posts"],
                ["saved", "Saved"],
                ["reposts", "Reposts"],
                ["recent", "Recent"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setActiveTab(value as ViewTab)}
                  className={`rounded-lg px-1 py-3 text-[10px] font-bold sm:text-xs ${
                    activeTab === value
                      ? "bg-[#8A263B] text-white"
                      : "text-gray-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>

            {/* Posts */}
            <section className="mt-4 space-y-4">
              {displayedPosts.length === 0 ? (
                <div className="rounded-2xl border border-[#C5A15E]/20 bg-[#292324] p-8 text-center">
                  <div className="mb-3 text-4xl">🦉</div>
                  <p className="text-sm text-gray-400">
                    ဒီနေရာမှာ ပြသရန် Post မရှိသေးပါ။
                  </p>
                </div>
              ) : (
                displayedPosts.map((post) => (
                  <article
                    key={post.id}
                    onClick={() => viewPost(post)}
                    className="rounded-2xl border border-[#C5A15E]/20 bg-[#292324] p-4 shadow-lg"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openProfile(post.user_id);
                        }}
                        className="flex min-w-0 items-center gap-3 text-left"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#C5A15E]/50 bg-[#171315] font-bold text-[#D7B56D]">
                          {post.avatar ? (
                            <img src={post.avatar} alt="" className="h-full w-full object-cover" />
                          ) : (
                            initial(post.author)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">
                            {post.author || "Pyinsara User"}
                          </p>
                          <p className="text-[10px] text-gray-500">
                            {dateLabel(post.created_at)}
                          </p>
                        </div>
                      </button>

                      {post.user_id === user.id && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deletePost(post);
                          }}
                          className="rounded-full px-2 py-1 text-xs text-red-300"
                        >
                          ဖျက်ရန်
                        </button>
                      )}
                    </div>

                    {post.content && (
                      <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-gray-100">
                        {post.content}
                      </p>
                    )}

                    {post.media.map((media) => (
                      <div
                        key={media.id}
                        className="mt-3 overflow-hidden rounded-xl bg-black"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {media.media_type === "image" ? (
                          <img
                            src={media.url}
                            alt=""
                            className="max-h-[520px] w-full object-contain"
                          />
                        ) : media.media_type === "video" ? (
                          <video
                            src={media.url}
                            controls
                            playsInline
                            className="max-h-[520px] w-full"
                          />
                        ) : (
                          <div className="p-4">
                            <p className="mb-2 text-xs text-[#D7B56D]">🎵 Audio</p>
                            <audio src={media.url} controls className="w-full" />
                          </div>
                        )}
                        <div className="flex justify-end p-2">
                          <button
                            onClick={() => downloadMedia(media)}
                            className="rounded-full border border-[#C5A15E]/40 px-3 py-2 text-xs text-[#D7B56D]"
                          >
                            ↓ Download
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 text-xs text-gray-400">
                      <span>
                        {Object.values(post.reactionCounts || {}).reduce(
                          (a: number, b: any) => a + Number(b || 0),
                          0
                        )}{" "}
                        Reactions
                      </span>
                      <span>{post.comments.length} Comments</span>
                      <span>{post.shareCount} Shares
</span>
<span>{post.repostCount || 0} Reposts</span>
</div>

<div className="mt-3 grid grid-cols-4 gap-1">
  <div className="relative">
    <button
      onClick={(e) => {
        e.stopPropagation();
        setOpenReaction(openReaction === post.id ? null : post.id);
      }}
      className="w-full rounded-lg py-2 text-xs font-bold text-[#D7B56D]"
    >
      {post.myReaction || "♡"} React
    </button>

    {openReaction === post.id && (
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-11 left-0 z-20 flex gap-1 rounded-full border border-[#C5A15E]/30 bg-[#171315] p-2 shadow-xl"
      >
        {reactionOptions.map((reaction: any) => (
          <button
            key={reaction.value || reaction.type}
            onClick={() =>
              selectReaction(post, reaction.value || reaction.type)
            }
            className="rounded-full p-1 text-xl hover:bg-white/10"
            title={reaction.label}
          >
            {reaction.emoji}
          </button>
        ))}
      </div>
    )}
  </div>

  <button
    onClick={(e) => {
      e.stopPropagation();
      setShowComments(showComments === post.id ? null : post.id);
    }}
    className="rounded-lg py-2 text-xs text-gray-300"
  >
    Comment
  </button>

  <button
    onClick={(e) => {
      e.stopPropagation();
      repost(post);
    }}
    className="rounded-lg py-2 text-xs text-gray-300"
  >
    Repost
  </button>

  <button
    onClick={(e) => {
      e.stopPropagation();
      sharePost(post);
    }}
    className="rounded-lg py-2 text-xs text-gray-300"
  >
    Share
  </button>
</div>

<div className="mt-2 flex flex-wrap gap-2">
  <button
    onClick={(e) => {
      e.stopPropagation();
      setFolderPost(folderPost === post.id ? null : post.id);
    }}
    className="rounded-full border border-[#C5A15E]/30 px-3 py-2 text-xs text-[#D7B56D]"
  >
    ☆ {post.saved ? "Move / Save" : "Save Post"}
  </button>

  {post.saved && (
    <button
      onClick={(e) => {
        e.stopPropagation();
        removeSavedPost(post);
      }}
      className="rounded-full border border-red-400/30 px-3 py-2 text-xs text-red-300"
    >
      Remove Saved
    </button>
  )}

  <button
    onClick={(e) => {
      e.stopPropagation();
      copyPost(post);
    }}
    className="rounded-full border border-white/10 px-3 py-2 text-xs text-gray-300"
  >
    Copy Text
  </button>
</div>                    {folderPost === post.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-3 rounded-xl border border-[#C5A15E]/30 bg-[#171315] p-3"
                      >
                        <p className="mb-2 text-xs font-bold text-[#D7B56D]">
                          သိမ်းမည့် Folder ရွေးပါ
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {folders.map((folder) => (
                            <button
                              key={folder.id}
                              onClick={() => savePost(post, folder.id)}
                              className="rounded-full bg-[#8A263B] px-3 py-2 text-xs"
                            >
                              {folder.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {showComments === post.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-4 border-t border-white/10 pt-3"
                      >
                        <div className="space-y-3">
                          {post.comments.map((comment) => (
                            <div key={comment.id} className="rounded-xl bg-[#171315] p-3">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[#D7B56D]">
                                    {comment.author || "Pyinsara User"}
                                  </p>
                                  <p className="mt-1 whitespace-pre-wrap text-sm text-gray-200">
                                    {comment.content}
                                  </p>
                                </div>
                                {comment.user_id === user.id && (
                                  <button
                                    onClick={() => deleteComment(comment)}
                                    className="text-xs text-red-300"
                                  >
                                    ဖျက်
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 flex gap-2">
                          <input
                            value={commentInputs[post.id] || ""}
                            onChange={(e) =>
                              setCommentInputs((old) => ({
                                ...old,
                                [post.id]: e.target.value,
                              }))
                            }
                            placeholder="Comment ရေးပါ..."
                            className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#171315] px-4 py-2 text-sm outline-none"
                          />
                          <button
                            onClick={() => addComment(post)}
                            disabled={busy === post.id}
                            className="rounded-full bg-[#8A263B] px-4 text-xs font-bold"
                          >
                            ပို့မည်
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                ))
              )}
            </section>
          </>
        )}        {error && (
          <div className="fixed bottom-24 left-3 right-3 z-50 mx-auto max-w-3xl rounded-xl border border-red-400/30 bg-[#4A1824] p-3 text-sm text-red-100 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <p>{error}</p>
              <button onClick={() => setError("")}>✕</button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

