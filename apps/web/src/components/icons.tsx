import type { ReactNode } from "react";

function Svg({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function IconPanel({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </Svg>
  );
}

export function IconBox({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M3.5 8 12 4l8.5 4L12 12 3.5 8Z" />
      <path d="M3.5 8v8L12 20l8.5-4V8" />
      <path d="M12 12v8" />
    </Svg>
  );
}

export function IconTag({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M4 12.5V5.5A1.5 1.5 0 0 1 5.5 4H12l8 8-7.5 7.5-8-7Z" />
      <circle cx="8.5" cy="8.5" r="1" />
    </Svg>
  );
}

export function IconPlate({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="3.5" />
    </Svg>
  );
}

export function IconCalendar({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M8 3.5v4M16 3.5v4M4 10h16" />
    </Svg>
  );
}

export function IconLayers({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="m12 4 8 4-8 4-8-4 8-4Z" />
      <path d="m4 12 8 4 8-4" />
      <path d="m4 16 8 4 8-4" />
    </Svg>
  );
}

export function IconTruck({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M3.5 7.5h10v8h-10z" />
      <path d="M13.5 10.5h4l3 3v2h-7z" />
      <circle cx="7.5" cy="17.5" r="1.4" />
      <circle cx="17" cy="17.5" r="1.4" />
    </Svg>
  );
}

export function IconRoute({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <circle cx="6" cy="6" r="2" />
      <circle cx="18" cy="18" r="2" />
      <path d="M8 7c6 0 4 10 8 10" />
    </Svg>
  );
}

export function IconSwap({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M7 7h11M15 4l3 3-3 3" />
      <path d="M17 17H6M9 14l-3 3 3 3" />
    </Svg>
  );
}

export function IconChart({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M4 19h16" />
      <path d="M7 16v-4M12 16V8M17 16v-6" />
    </Svg>
  );
}

export function IconUser({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="8" r="3" />
      <path d="M5.5 19c1.2-3 3.4-4.5 6.5-4.5s5.3 1.5 6.5 4.5" />
    </Svg>
  );
}

export function IconShield({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M12 3.5 19 6.5v5.2c0 4-2.8 6.8-7 8.3-4.2-1.5-7-4.3-7-8.3V6.5l7-3Z" />
    </Svg>
  );
}

export function IconBuilding({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M5 20V6.5L12 4l7 2.5V20" />
      <path d="M9 20v-4h6v4M9 9h.01M12 9h.01M15 9h.01M9 12.5h.01M12 12.5h.01M15 12.5h.01" />
    </Svg>
  );
}

export function IconMenu({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  );
}

export function IconCoin({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <ellipse cx="12" cy="7" rx="7" ry="3" />
      <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7" />
      <path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
    </Svg>
  );
}

export function IconAlert({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M12 4.5 20 19H4L12 4.5Z" />
      <path d="M12 10v4" />
      <path d="M12 16.5h.01" />
    </Svg>
  );
}
