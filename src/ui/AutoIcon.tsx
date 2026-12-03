/** Marca visual do Auto — monograma A geométrico (não chatbot genérico). */
export function AutoIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      {/* Base — trilho */}
      <path
        d="M4 19.5h16"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="square"
        opacity="0.35"
      />
      {/* A */}
      <path
        d="M7.2 17.5 12 5.5l4.8 12"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
      <path
        d="M9.15 12.6h5.7"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="square"
      />
      {/* Ponto live */}
      <circle cx="18.6" cy="6.2" r="1.55" fill="rgb(var(--pine))" />
    </svg>
  );
}
