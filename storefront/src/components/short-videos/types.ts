export type ReactionType =
  | "love"
  | "haha"
  | "sad"
  | "wow"
  | "angry"
  | "thanks";

export type ShortVideo = {
  id: string;
  user_id: string;
  caption: string | null;
  video_path: string;
  thumbnail_path: string | null;
  status: "draft" | "published" | "removed";
  created_at: string;
  privacy: "public" | "private";
  allow_comments: boolean;
  allow_download: boolean;
  duration_seconds: number | null;
  music_path: string | null;
  video_settings: {
    filter?: string;
    speed?: number;
    rotation?: number;
    overlay_text?: string;
  } | null;
};

export type ShortVideoComment = {
  id: string;
  video_id: string;
  user_id: string;
  content: string;
  created_at: string;
};

export const OWL_REACTIONS: {
  type: ReactionType;
  label: string;
  image: string;
}[] = [
  { type: "love", label: "Love", image: "/owls/love.webp" },
  { type: "haha", label: "Funny", image: "/owls/funny.webp" },
  { type: "sad", label: "Sad", image: "/owls/sad.webp" },
  { type: "wow", label: "Wow", image: "/owls/wow.webp" },
  { type: "angry", label: "Angry", image: "/owls/angry.webp" },
  { type: "thanks", label: "Thanks", image: "/owls/thanks.webp" },
];
