"use client";

import { useState } from "react";
import ChannelsPage from "@/app/channels/page";
import ChatPage from "@/app/chat/page";

type Tab = "channels" | "chat";

export default function CommunityPage() {
  const [activeTab, setActiveTab] = useState<Tab>("channels");

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: "chat", label: "Chat", icon: "💬" },
    { id: "channels", label: "Channels", icon: "▣" },
  ];

  return (
    <main className="min-h-screen bg-[#171316] text-[#F7F1E8]">
      <header className="sticky top-0 z-[100] border-b border-[#B99558]/50 bg-[#171316] px-2 pt-3 shadow-lg">
        <h1 className="mb-3 text-center text-xl font-extrabold text-[#E2C17D]">
          Pyinsara Community
        </h1>

        <nav className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-2 pb-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border-b-[3px] px-2 py-3 text-sm font-extrabold transition ${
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
        {activeTab === "chat" && <ChatPage />}
        {activeTab === "channels" && <ChannelsPage />}
      </section>
    </main>
  );
}
