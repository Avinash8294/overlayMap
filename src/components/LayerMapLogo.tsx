interface LayerMapLogoProps {
  size?: number;
}

export function LayerMapLogo({ size = 32 }: LayerMapLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#1B5E20" />
      {/* Bottom folded map layer */}
      <path
        d="M12 42L32 52L52 42L44 38L32 44L20 38L12 42Z"
        fill="#A5D6A7"
        fillOpacity="0.9"
      />
      {/* Middle translucent overlay layer */}
      <path
        d="M12 32L32 42L52 32L32 22L12 32Z"
        fill="#FFFFFF"
        fillOpacity="0.88"
      />
      {/* Top map pin / corner layer */}
      <path
        d="M12 22L32 32L52 22L32 12L12 22Z"
        fill="#FFB300"
      />
      {/* Center location pin accent */}
      <circle cx="32" cy="22" r="4.5" fill="#1B5E20" />
    </svg>
  );
}
