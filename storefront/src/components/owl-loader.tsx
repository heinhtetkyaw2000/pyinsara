type OwlLoaderProps = {
  className?: string;
};

export default function OwlLoader({ className = "" }: OwlLoaderProps) {
  return (
    <div
      className={`grid min-h-[45vh] place-items-center ${className}`}
      role="status"
      aria-label="Loading"
      aria-live="polite"
    >
      <img
        src="/owls/love.webp"
        alt=""
        aria-hidden="true"
        className="h-16 w-16 animate-pulse object-contain"
      />
    </div>
  );
}
