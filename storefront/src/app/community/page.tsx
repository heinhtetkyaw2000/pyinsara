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
      <header className="sticky top-0 z-[100] border-b border-[#B99558]/50 bg-[#171316] px-2 pt-3 shadow-lg">
        <h1 className="mb-3 text-center text-xl font-extrabold text-[#E2C17D]">
          Pyinsara Community
        </h1>

        <nav className="mx-auto grid w-full max-w-2xl grid-cols-3 gap-2 pb-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
              className={`flex min-h-12 items-center justify-center gap-1 rounded-xl border-b-[3px] px-1 py-3 text-[11px] font-extrabold transition sm:text-sm ${
                activeTab === tab.id
                  ? "border-[#E2C17D] bg-[#861D2B] text-white"
                  : "border-transparent bg-white/10 text-white/70"
              }`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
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
