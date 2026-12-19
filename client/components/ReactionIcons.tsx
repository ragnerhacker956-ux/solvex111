import React, { useId } from 'react';
import type { ReactionType } from '../types/solvex';

interface ReactionIconProps {
  type: ReactionType;
  size?: number;
  className?: string;
}

export const ReactionIcon: React.FC<ReactionIconProps> = ({ type, size = 34, className = '' }) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const baseProps = {
    width: size,
    height: size,
    viewBox: '0 0 48 48',
    className: `sx-rx-svg sx-rx-svg--${type} ${className}`.trim(),
    'aria-hidden': true as const,
    focusable: false as const,
  };

  switch (type) {
    case 'like':
      return (
        <svg {...baseProps}>
          <defs>
            <radialGradient id={`${uid}-bg`} cx="50%" cy="45%" r="52%">
              <stop offset="0%" stopColor="#1d090c" />
              <stop offset="72%" stopColor="#080a0f" />
              <stop offset="100%" stopColor="#2c070a" />
            </radialGradient>
            <linearGradient id={`${uid}-ring`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ff4d4d" />
              <stop offset="50%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#ff1f3a" />
            </linearGradient>
            <linearGradient id={`${uid}-s-top`} x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="65%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
            <linearGradient id={`${uid}-s-bot`} x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#ff3b3b" />
              <stop offset="60%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>
          </defs>
          <circle cx="24" cy="24" r="21" fill={`url(#${uid}-bg)`} stroke={`url(#${uid}-ring)`} strokeWidth="2.8" />
          <circle cx="24" cy="24" r="18" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
          <path
            d="M24 10 L35.2 16.5 L35.2 21.8 L24 15.2 L16.2 19.7 L26.2 25.5 L20.8 28.6 L12.8 23.9 L12.8 16.5 Z"
            fill={`url(#${uid}-s-top)`}
          />
          <path
            d="M24 38 L12.8 31.5 L12.8 26.2 L24 32.8 L31.8 28.3 L21.8 22.5 L27.2 19.4 L35.2 24.1 L35.2 31.5 Z"
            fill={`url(#${uid}-s-bot)`}
          />
        </svg>
      );

    case 'love':
      return (
        <svg {...baseProps}>
          <defs>
            <radialGradient id={`${uid}-heart`} cx="35%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#ff7070" />
              <stop offset="32%" stopColor="#ef1e2d" />
              <stop offset="78%" stopColor="#c40818" />
              <stop offset="100%" stopColor="#7f040f" />
            </radialGradient>
            <linearGradient id={`${uid}-shine`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.68)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
          </defs>
          <path
            d="M24 41.2 C23.3 41.2 6.8 30.8 6.8 17.8 C6.8 11.4 11.8 7 17.4 7 C20.8 7 23.1 8.8 24 10.6 C24.9 8.8 27.2 7 30.6 7 C36.2 7 41.2 11.4 41.2 17.8 C41.2 30.8 24.7 41.2 24 41.2 Z"
            fill={`url(#${uid}-heart)`}
          />
          <ellipse cx="16.2" cy="14.2" rx="5.2" ry="3.1" transform="rotate(-32 16.2 14.2)" fill={`url(#${uid}-shine)`} />
          <ellipse cx="32.2" cy="13.5" rx="3.4" ry="1.8" transform="rotate(24 32.2 13.5)" fill="rgba(255,255,255,0.34)" />
        </svg>
      );

    case 'fire':
      return (
        <svg {...baseProps}>
          <defs>
            <linearGradient id={`${uid}-outer`} x1="50%" y1="100%" x2="50%" y2="0%">
              <stop offset="0%" stopColor="#b91c1c" />
              <stop offset="38%" stopColor="#ef4444" />
              <stop offset="76%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#facc15" />
            </linearGradient>
            <linearGradient id={`${uid}-mid`} x1="50%" y1="100%" x2="50%" y2="0%">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="55%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#fef08a" />
            </linearGradient>
            <radialGradient id={`${uid}-core`} cx="50%" cy="72%" r="55%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path
            d="M25.5 5.2 C26.8 11.4 31.8 14.8 34.4 20.6 C35.2 18.8 35.6 16.8 35.3 14.8 C38.8 18.6 40.4 23.6 39.2 29.4 C37.8 36.2 31.8 41.8 24 41.8 C16.2 41.8 10 36.4 9 29.2 C8.2 23.4 10.6 17.8 14.8 14.2 C14.5 16.6 15.1 18.6 16.4 20.2 C16.2 14.2 19.8 8.8 25.5 5.2 Z"
            fill={`url(#${uid}-outer)`}
          />
          <path
            d="M24.2 15.6 C27.8 20.4 32.8 24 31.8 31.4 C31 36.8 27.6 39.8 24 39.8 C19.8 39.8 16.6 36.4 16.4 31.4 C16.2 26.8 18.8 23.4 20.6 21.8 C20.4 23.4 21.1 24.5 22.1 25 C21.8 21.6 22.6 18.4 24.2 15.6 Z"
            fill={`url(#${uid}-mid)`}
          />
          <ellipse cx="24" cy="34.2" rx="5.2" ry="6.2" fill={`url(#${uid}-core)`} />
        </svg>
      );

    case 'hack':
      return (
        <svg {...baseProps}>
          <defs>
            <linearGradient id={`${uid}-hood`} x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="50%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id={`${uid}-laptop`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#475569" />
              <stop offset="100%" stopColor="#1e293b" />
            </linearGradient>
            <linearGradient id={`${uid}-rim`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#ef4444" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.65" />
            </linearGradient>
          </defs>
          {/* Shoulders */}
          <path
            d="M8.5 38 C9.5 29.8 14.8 26 24 26 C33.2 26 38.5 29.8 39.5 38 Z"
            fill={`url(#${uid}-hood)`}
            stroke="rgba(148,163,184,0.3)"
            strokeWidth="1"
          />
          {/* Hood */}
          <path
            d="M24 6.5 C16.4 6.5 11.4 12.6 11.4 20.6 C11.4 24.4 12.6 27.6 15.2 29.4 L32.8 29.4 C35.4 27.6 36.6 24.4 36.6 20.6 C36.6 12.6 31.6 6.5 24 6.5 Z"
            fill={`url(#${uid}-hood)`}
            stroke="rgba(226,232,240,0.35)"
            strokeWidth="1"
          />
          {/* Shadow inside hood */}
          <path
            d="M24 11.2 C18.8 11.2 15.4 15.4 15.4 21.4 C15.4 25.2 18.2 28.4 24 28.4 C29.8 28.4 32.6 25.2 32.6 21.4 C32.6 15.4 29.2 11.2 24 11.2 Z"
            fill="#020305"
          />
          {/* Glowing red hacker eyes */}
          <path d="M18.1 20.4 L22.2 21.6 L18.7 22.3 Z" fill="#ff2d2d" />
          <path d="M29.9 20.4 L25.8 21.6 L29.3 22.3 Z" fill="#ff2d2d" />
          <circle cx="20" cy="21.4" r="1.4" fill="#ff6b6b" opacity="0.6" />
          <circle cx="28" cy="21.4" r="1.4" fill="#ff6b6b" opacity="0.6" />
          {/* Laptop */}
          <rect x="13" y="29" width="22" height="11.5" rx="1.8" fill={`url(#${uid}-laptop)`} stroke="#94a3b8" strokeWidth="1" />
          <line x1="8" y1="41" x2="40" y2="41" stroke={`url(#${uid}-rim)`} strokeWidth="2.4" strokeLinecap="round" />
          <rect x="21.4" y="34" width="5.2" height="1.2" rx="0.6" fill="rgba(226,232,240,0.45)" />
        </svg>
      );

    case 'rocket':
      return (
        <svg {...baseProps}>
          <defs>
            <linearGradient id={`${uid}-body`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
            <linearGradient id={`${uid}-nose`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ff4d4d" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>
            <linearGradient id={`${uid}-flame`} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="45%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
            <radialGradient id={`${uid}-win`} cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#93c5fd" />
              <stop offset="65%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#0f172a" />
            </radialGradient>
          </defs>
          {/* Exhaust flame */}
          <path
            d="M14.5 29.8 C9.2 31.8 6.4 36.8 6.6 41.4 C11.2 41.6 16.2 38.8 18.2 33.5 Z"
            fill={`url(#${uid}-flame)`}
          />
          <path
            d="M15.2 30.8 C12.4 32.2 10.6 35 10.8 37.2 C13 37.4 15.8 35.6 17.2 32.8 Z"
            fill="#fef9c3"
          />
          {/* Fins */}
          <path d="M19 20.5 L11.5 22 L10.2 29.2 L16.2 27.6 Z" fill={`url(#${uid}-nose)`} />
          <path d="M27.5 29 L26 36.5 L18.8 37.8 L20.4 31.8 Z" fill={`url(#${uid}-nose)`} />
          {/* Rocket body */}
          <path
            d="M39.8 8.2 C33.5 8 25.4 11.4 19.6 17.2 L14.4 25.8 L22.2 33.6 L30.8 28.4 C36.6 22.6 40 14.5 39.8 8.2 Z"
            fill={`url(#${uid}-body)`}
          />
          {/* Red nose tip */}
          <path
            d="M39.8 8.2 C36.6 8.1 32.6 9.3 29.2 11.2 L36.8 18.8 C38.7 15.4 39.9 11.4 39.8 8.2 Z"
            fill={`url(#${uid}-nose)`}
          />
          {/* Window */}
          <circle cx="27.2" cy="20.8" r="4.3" fill={`url(#${uid}-win)`} stroke="#dc2626" strokeWidth="1.6" />
          {/* Collar */}
          <path d="M16.2 23.6 L24.4 31.8 L22.2 33.6 L14.4 25.8 Z" fill="#1e293b" />
        </svg>
      );

    case 'learn':
      return (
        <svg {...baseProps}>
          <defs>
            <radialGradient id={`${uid}-glow`} cx="50%" cy="42%" r="52%">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.58" />
              <stop offset="55%" stopColor="#2563eb" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-bulb`} cx="45%" cy="32%" r="64%">
              <stop offset="0%" stopColor="#eff6ff" />
              <stop offset="40%" stopColor="#93c5fd" />
              <stop offset="78%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </radialGradient>
            <linearGradient id={`${uid}-base`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#64748b" />
              <stop offset="50%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          <circle cx="24" cy="20" r="19" fill={`url(#${uid}-glow)`} />
          <path
            d="M24 6.5 C16.6 6.5 11.2 12 11.2 19 C11.2 24 14 27.6 16.4 30.2 C17.4 31.3 18 32.8 18 34.2 L30 34.2 C30 32.8 30.6 31.3 31.6 30.2 C34 27.6 36.8 24 36.8 19 C36.8 12 31.4 6.5 24 6.5 Z"
            fill={`url(#${uid}-bulb)`}
            stroke="#bae6fd"
            strokeWidth="1.2"
          />
          {/* Code symbol </> */}
          <path
            d="M19.8 16.2 L16.2 19.6 L19.8 23 M28.2 16.2 L31.8 19.6 L28.2 23 M25.4 15.2 L22.6 24"
            fill="none"
            stroke="#0b1220"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Specular shine */}
          <ellipse cx="18.2" cy="12.2" rx="3.2" ry="1.8" transform="rotate(-35 18.2 12.2)" fill="rgba(255,255,255,0.72)" />
          {/* Screw base */}
          <rect x="17.8" y="34.2" width="12.4" height="2.6" rx="1.2" fill={`url(#${uid}-base)`} />
          <rect x="18.6" y="37.4" width="10.8" height="2.4" rx="1.1" fill={`url(#${uid}-base)`} />
          <path d="M20.8 40.4 L27.2 40.4 C26.6 42.2 25.4 43 24 43 C22.6 43 21.4 42.2 20.8 40.4 Z" fill="#64748b" />
        </svg>
      );

    case 'haha':
      return (
        <svg {...baseProps}>
          <defs>
            <radialGradient id={`${uid}-face`} cx="36%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor="#e2e8f0" />
              <stop offset="86%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#64748b" />
            </radialGradient>
            <linearGradient id={`${uid}-mouth`} x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="60%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#020617" />
            </linearGradient>
          </defs>
          <circle cx="24" cy="24" r="18.5" fill={`url(#${uid}-face)`} stroke="#cbd5e1" strokeWidth="1" />
          {/* Squeezed >< laughing eyes */}
          <path
            d="M12.5 16.5 L18.5 19.6 L12.5 22.8"
            fill="none"
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M35.5 16.5 L29.5 19.6 L35.5 22.8"
            fill="none"
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle rosy cheeks */}
          <ellipse cx="12.2" cy="25.5" rx="3.1" ry="1.7" fill="rgba(239,68,68,0.28)" />
          <ellipse cx="35.8" cy="25.5" rx="3.1" ry="1.7" fill="rgba(239,68,68,0.28)" />
          {/* Laughing open mouth */}
          <path
            d="M12.2 25.4 C12.2 24.4 13 24 14.2 24 L33.8 24 C35 24 35.8 24.4 35.8 25.4 C35.8 33.4 30.6 38.4 24 38.4 C17.4 38.4 12.2 33.4 12.2 25.4 Z"
            fill={`url(#${uid}-mouth)`}
          />
          {/* Teeth */}
          <path d="M13.6 24.6 L34.4 24.6 C34.1 26.8 33.2 27.6 31.8 27.6 L16.2 27.6 C14.8 27.6 13.9 26.8 13.6 24.6 Z" fill="#f8fafc" />
          {/* Red tongue */}
          <path d="M17.2 34.8 C18.8 31.2 21.2 29.8 24 29.8 C26.8 29.8 29.2 31.2 30.8 34.8 C28.8 36.8 26.6 37.8 24 37.8 C21.4 37.8 19.2 36.8 17.2 34.8 Z" fill="#ef4444" />
        </svg>
      );

    case 'wow':
      return (
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.78)), lineHeight: 1 }} aria-hidden="true">
          😮
        </span>
      );

    case 'sad':
      return (
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.78)), lineHeight: 1 }} aria-hidden="true">
          ⚠️
        </span>
      );

    case 'angry':
      return (
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.78)), lineHeight: 1 }} aria-hidden="true">
          🛡️
        </span>
      );
  }
};
