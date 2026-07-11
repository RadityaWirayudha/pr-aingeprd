"use client";

import { useState } from "react";
import { useUser } from "@clerk/nextjs";
import ChatPanel from "@/components/ChatPanel";
import PrdPanel from "@/components/PrdPanel";
import BlurOverlay from "@/components/BlurOverlay";
import ConfirmCard from "@/components/ConfirmCard";
import { supabase } from "@/lib/supabase";

interface Choices {
  question: string;
  options: string[];
  allowCustom: boolean;
}

interface Summary {
  title: string;
  description: string;
  targetUser: string;
  mainFeatures: string[];
  readyToGenerate: boolean;
}

interface PrdData {
  title: string;
  sections: { heading: string; content: string }[];
}

const SESSION_KEY = "aingeprd_session_id";

function getOrCreateSessionId(): string {
  try {
    const stored = localStorage.getItem(SESSION_KEY);
    if (stored) return stored;
  } catch {}
  const id = crypto.randomUUID();
  try {
    localStorage.setItem(SESSION_KEY, id);
  } catch {}
  return id;
}

export default function ChatPage() {
  const { user } = useUser();
  const [sessionId] = useState(() => getOrCreateSessionId());
  const [isBlurred, setIsBlurred] = useState(false);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [prd, setPrd] = useState<PrdData | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);

  const handleShowChoices = (newChoices: Choices) => {
    setChoices(newChoices);
    setIsBlurred(true);
  };

  const handleSelectChoice = (value: string) => {
    setChoices(null);
    setIsBlurred(false);
    setPendingMessage(value);
  };

  const handleShowSummary = (newSummary: Summary) => {
    setSummary(newSummary);
  };

  const handleGeneratePrd = async (prdData: PrdData) => {
    setPrd(prdData);
    setSummary(null);

    if (user) {
      await supabase.from("aingeprd_tasks").insert({
        user_id: user.id,
        title: prdData.title,
        content: prdData,
        status: "completed",
      });
    }
  };

  return (
    <div className="flex h-screen">
      <div className="flex-1 min-w-0 border-r border-zinc-800 relative">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-zinc-800">
          <div className="w-3 h-3 rounded-full bg-green-500" />
          <span className="text-sm font-medium text-zinc-300">ROOM CHATBOT</span>
        </div>

        <div className="relative h-[calc(100%-52px)]">
          <ChatPanel
            userId={user?.id ?? null}
            sessionId={sessionId}
            onPrdGenerated={handleGeneratePrd}
            onShowChoices={handleShowChoices}
            onShowSummary={handleShowSummary}
            isBlurred={isBlurred}
            pendingMessage={pendingMessage}
            onMessageSent={() => setPendingMessage(null)}
          />

          {choices && (
            <BlurOverlay
              choices={choices}
              onSelect={handleSelectChoice}
              onClose={() => {
                setChoices(null);
                setIsBlurred(false);
              }}
            />
          )}

          {summary && (
            <div className="absolute bottom-0 left-0 right-0 z-40">
              <ConfirmCard
                summary={summary}
                onGenerate={() => {
                  const prdData: PrdData = {
                    title: summary.title,
                    sections: [
                      {
                        heading: "Overview",
                        content: `**Deskripsi:** ${summary.description}\n\n**Target User:** ${summary.targetUser}`,
                      },
                      {
                        heading: "Fitur-fitur Utama",
                        content: summary.mainFeatures
                          .map((f) => `- ${f}`)
                          .join("\n"),
                      },
                      {
                        heading: "Requirements",
                        content: `- **Platform:** Web / Mobile (belum ditentukan)\n- **Tech Stack:** Belum ditentukan (akan diperjelas setelah diskusi lebih lanjut)\n- **Browser Support:** Chrome, Firefox, Safari, Edge (latest 2 versions)\n- **Dependencies:** Akan ditentukan berdasarkan tech stack yang dipilih`,
                      },
                      {
                        heading: "Alur Aplikasi",
                        content: `1. User membuka aplikasi\n2. User melakukan registrasi / login\n3. User mengakses dashboard utama\n4. User memilih fitur yang ingin digunakan\n5. User melakukan aksi pada fitur tersebut\n6. Sistem memproses dan menampilkan hasil\n7. User dapat logout atau menggunakan fitur lainnya`,
                      },
                      {
                        heading: "Design / Frontend",
                        content: `- **Color Scheme:** Belum ditentukan\n- **Typography:** Belum ditentukan\n- **Layout:** Responsive design, mobile-first\n- **Components:** Navbar, Sidebar, Cards, Forms, Modals\n- **UI Framework:** Akan ditentukan (Tailwind / Bootstrap / lainnya)`,
                      },
                      {
                        heading: "Database Schema",
                        content: `**Tabel: users**\n| Kolom | Tipe | Keterangan |\n|-------|------|------------|\n| id | UUID | Primary Key |\n| email | TEXT | Unique, Not Null |\n| created_at | TIMESTAMP | Default now() |\n\n**Tabel: [akan ditentukan berdasarkan fitur]**\n| Kolom | Tipe | Keterangan |\n|-------|------|------------|\n| id | UUID | Primary Key |\n| user_id | UUID | Foreign Key -> users.id |\n| created_at | TIMESTAMP | Default now() |`,
                      },
                    ],
                  };
                  handleGeneratePrd(prdData);
                }}
                onDismiss={() => setSummary(null)}
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 bg-zinc-950">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-zinc-800">
          <div className="w-3 h-3 rounded-full bg-violet-500" />
          <span className="text-sm font-medium text-zinc-300">LIVE PRD OUTPUT</span>
        </div>

        <div className="h-[calc(100%-52px)]">
          <PrdPanel prd={prd} />
        </div>
      </div>
    </div>
  );
}
