export function LoadingScreen() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[#07080a] text-[#f3ede1]" role="status">
      <p className="font-display text-2xl motion-safe:animate-pulse">Staub wird verteilt …</p>
    </div>
  );
}
