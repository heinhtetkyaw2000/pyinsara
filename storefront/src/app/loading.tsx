export default function Loading() {
  return (
    <main
      className="flex min-h-[55vh] items-center justify-center px-4"
      aria-live="polite"
      aria-label="Page loading"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="relative flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 animate-spin rounded-full border-4 border-[#eadcc5] border-t-[#b99558]" />
          <img
            src="/owls/love.webp"
            alt="Pyinsara Owl"
            className="h-12 w-12 object-contain"
          />
        </div>
        <p className="text-sm font-bold text-[#791e30]">
          ခဏလေး စောင့်ပေးပါ...
        </p>
        <p className="text-xs text-[#927f70]">
          Pyinsara ဖွင့်နေသည်
        </p>
      </div>
    </main>
  );
}
