"use client";

import { useState } from "react";
import ShortVideosPage from "@/app/short-videos/page";
import ChannelsPage from "@/app/channels/page";
import ChatPage from "@/app/chat/page";

type Tab = "videos" | "channels" | "chat";

export default function CommunityPage() {
  const [activeTab, setActiveTab] = useState<Tab>("videos");

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: "videos", label: "Short Videos", icon: "▶" },
    { id: "channels", label: "Channels", icon: "▣" },
    { id: "chat", label: "Chat", icon: "💬" },
  ];

  return (
    <main className="min-h-screen bg-[#171316] text-[#F7F1E8]">
      <header className="sticky top-0 z-40 border-b border-[#B99558]/40 bg-[#171316]/95 px-3 pt-4 backdrop-blur">
        <h1 className="mb-4 text-center text-xl font-extrabold text-[#E2C17D]">
          Pyinsara Community
        </h1>

        <nav className="mx-auto grid max-w-2xl grid-cols-3 gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-t-xl border-b-2 px-1 py-3 text-xs font-bold transition sm:text-sm ${
                activeTab === tab.id
                  ? "border-[#E2C17D] bg-[#861D2B] text-white"
                  : "border-transparent bg-white/5 text-white/60"
              }`}
            >
              <span className="mr-1">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <section>
        {activeTab === "videos" && <ShortVideosPage />}
        {activeTab === "channels" && <ChannelsPage />}
        {activeTab === "chat" && <ChatPage />}
      </section>
    </main>
  );
}
