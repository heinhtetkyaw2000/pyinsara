"use client";

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";

const STORAGE_KEY = "pyinsara-community-owl-sound";

export default function OwlNotificationListener() {
  useEffect(() => {
    let active = true;
    let userId = "";
    let audio: HTMLAudioElement | null = null;
    let unlocked = false;
    let notificationChannel: ReturnType<typeof supabase.channel> | null = null;

    const unlockAudio = () => {
      if (unlocked) return;
      unlocked = true;
      if (!audio) audio = new Audio("/sounds/owl-notification.mp3");
      audio.load();
    };

    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });

    async function subscribe() {
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user) return;
      userId = data.user.id;

      notificationChannel = supabase
        .channel(`py-community-notifications-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "py_community_notifications",
            filter: `recipient_id=eq.${userId}`,
          },
          (payload) => {
            const notification = payload.new as {
              actor_id?: string | null;
              recipient_id?: string;
            };
            if (
              !active ||
              notification.recipient_id !== userId ||
              notification.actor_id === userId ||
              window.localStorage.getItem(STORAGE_KEY) === "off"
            ) return;

            if (!audio) audio = new Audio("/sounds/owl-notification.mp3");
            audio.currentTime = 0;
            void audio.play().catch(() => {
              // Browsers require a user gesture before playing audio.
            });
          }
        )
        .subscribe();
    }

    void subscribe();

    return () => {
      active = false;
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      if (notificationChannel) void supabase.removeChannel(notificationChannel);
    };
  }, []);

  return null;
}
