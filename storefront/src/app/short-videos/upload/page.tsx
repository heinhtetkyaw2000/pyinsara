import Link from "next/link";
import ShortVideoUploadForm from "@/components/short-videos/upload-form";

export default function ShortVideoUploadPage() {
  return (
    <main className="min-h-screen bg-[#171316] px-4 py-6 text-white">
      <div className="mx-auto max-w-lg">
        <Link
          href="/short-videos"
          className="text-sm text-white/60"
        >
          ← Short Videos
        </Link>

        <h1 className="mt-6 text-2xl font-bold">
          Video အသစ်တင်မည်
        </h1>

        <p className="mb-6 mt-2 text-sm text-white/60">
          သင့် Video ကို Pyinsara Community မှာ မျှဝေပါ။
        </p>

        <ShortVideoUploadForm />
      </div>
    </main>
  );
}
