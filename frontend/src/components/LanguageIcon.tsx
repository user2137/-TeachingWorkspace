import React from 'react';
import { SupportedLanguage } from '@teaching-workspace/shared';

export const LanguageIcon: React.FC<{
  language: SupportedLanguage;
  className?: string;
}> = ({ language, className = 'h-4 w-4 shrink-0' }) => {
  switch (language) {
    case 'python':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#3776AB"
            d="M11.9 2C7.4 2 7.7 3.9 7.7 3.9v2h4.3v.6H6s-2.9-.3-2.9 4.2c0 4.5 2.5 4.3 2.5 4.3h1.5v-2.1s-.1-2.5 2.5-2.5h4.2s2.4 0 2.4-2.3V4.4S16.5 2 11.9 2zm-2.3 1.4a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"
          />
          <path
            fill="#FFD43B"
            d="M12.1 22c4.5 0 4.2-1.9 4.2-1.9v-2h-4.3v-.6h6s2.9.3 2.9-4.2c0-4.5-2.5-4.3-2.5-4.3h-1.5v2.1s.1 2.5-2.5 2.5h-4.2s-2.4 0-2.4 2.3v3.7S7.5 22 12.1 22zm2.3-1.4a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6z"
          />
        </svg>
      );
    case 'cpp':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#00599C"
            d="M12 2 3 7v10l9 5 9-5V7l-9-5zm0 15.2a5.2 5.2 0 1 1 4.5-7.8l-2.2 1.3a2.7 2.7 0 1 0 0 2.6l2.2 1.3A5.2 5.2 0 0 1 12 17.2zm4.8-4.5h-1v1h-.9v-1h-1v-.9h1v-1h.9v1h1v.9zm3.5 0h-1v1h-.9v-1h-1v-.9h1v-1h.9v1h1v.9z"
          />
        </svg>
      );
    case 'c':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#283593"
            d="M12 2 3 7v10l9 5 9-5V7l-9-5zm0 15.4a5.4 5.4 0 1 1 4.7-8.1l-2.3 1.3a2.8 2.8 0 1 0 0 2.8l2.3 1.3A5.4 5.4 0 0 1 12 17.4z"
          />
        </svg>
      );
    case 'java':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#EA2D2E"
            d="M9.5 17.2s-1 .6.7.8c2 .2 3.1.2 5.3-.2 0 0 .6.4 1.4.7-5 2.1-11.3-.1-7.4-1.3zm-.6-2.5s-1.1.8.6 1c2.2.2 4 .2 7-.4 0 0 .4.4 1 .6-5.9 1.7-12.5.1-8.6-1.2zm9.6 4.7s.8.6-.8 1.1c-3 .9-12.4 1.2-15 0-.9-.4.8-1 1.4-1.1.6-.1.9-.1.9-.1-1-.7-6.6 1.4-2.8 2 10.2 1.7 18.6-.7 16.3-1.9z"
          />
          <path
            fill="#5382A1"
            d="M13.5 11.4c1.2-1.4-.3-2.8-.3-2.8s2.9 1.5 1.6 3.4c-.1.1-.1.2-.2.3 0 0 1.3-.7 1.3-1.9 0 0-.2 1.6-2 2.5-.3.1-.4-.2-.4-1.5zm-1.9-5.9c.7.9-.2 2.2-1.1 3.1-1 1-.9 2 .4 3.1-.9-.9-.7-1.7-.1-2.5.7-.9 2.2-2.2.8-3.7z"
          />
        </svg>
      );
    case 'javascript':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#F7DF1E" />
          <path
            fill="#000000"
            d="M13.3 17.5c.4.7.9 1.2 1.8 1.2.8 0 1.3-.4 1.3-.9 0-.6-.5-.9-1.4-1.3l-.5-.2c-1.4-.6-2.3-1.3-2.3-2.9 0-1.4 1.1-2.5 2.8-2.5 1.2 0 2.1.4 2.7 1.5l-1.5.9c-.3-.6-.7-.8-1.2-.8-.6 0-.9.4-.9.8 0 .6.4.8 1.2 1.2l.5.2c1.6.7 2.6 1.4 2.6 3 0 1.7-1.4 2.7-3.2 2.7-1.8 0-2.9-.8-3.5-2l1.6-.9zm-5.9.1c.3.5.6 1 1.2 1 .6 0 1-.2 1-1.2v-6.4h1.9v6.5c0 2-1.2 2.9-2.9 2.9-1.5 0-2.4-.8-2.9-1.7l1.7-1.1z"
          />
        </svg>
      );
    case 'typescript':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#3178C6" />
          <path
            fill="#FFFFFF"
            d="M11.7 12.6H9.4v7.1H7.5v-7.1H5.2V11h6.5v1.6zm1.4 5.4c.5.4 1.2.7 2 .7.8 0 1.3-.4 1.3-.9 0-.6-.4-.8-1.5-1.3l-.5-.2c-1.4-.6-2.2-1.3-2.2-2.8 0-1.4 1.1-2.5 2.8-2.5 1.2 0 2 .4 2.6 1.2l-1.3 1c-.4-.5-.8-.7-1.3-.7-.6 0-.9.3-.9.8 0 .5.3.8 1.2 1.2l.5.2c1.6.7 2.5 1.4 2.5 2.9 0 1.7-1.4 2.7-3.2 2.7-1.5 0-2.6-.6-3.2-1.4l1.2-1.1z"
          />
        </svg>
      );
    case 'go':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="4" fill="#00ADD8" />
          <text
            x="12"
            y="15.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="9.5"
            fontWeight="bold"
            fontFamily="sans-serif"
          >
            Go
          </text>
        </svg>
      );
    case 'rust':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#DEA584" stroke="#000000" strokeWidth="1.5" />
          <text
            x="12"
            y="15.5"
            textAnchor="middle"
            fill="#000000"
            fontSize="10"
            fontWeight="bold"
            fontFamily="sans-serif"
          >
            Rs
          </text>
        </svg>
      );
    case 'html':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="2" fill="#E34F26" />
          <path
            fill="#FFFFFF"
            d="M12 6.5l2 3H9.8zm0 11l-2-3h4.2zM6.5 10h4l2 3H6.5zm11 4h-4l-2-3h4z"
          />
        </svg>
      );
    case 'css':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="2" fill="#1572B6" />
          <path
            fill="#FFFFFF"
            d="M8 7h8v10H8zM6 15h12v2H6zM4 9h16v2H4z"
          />
        </svg>
      );
    case 'php':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="2" fill="#777BB3" />
          <path
            fill="#FFFFFF"
            d="M12 6l2 3H10zM7 10h10v2H7zM7 14h10v2H7zM4 18h16v2H4z"
          />
        </svg>
      );
    case 'ruby':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#CC342D" />
          <text
            x="12"
            y="16"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="10"
            fontWeight="bold"
            fontFamily="sans-serif"
          >
            Rb
          </text>
        </svg>
      );
    case 'json':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="2" fill="#292929" />
          <path
            fill="#FFFFFF"
            d="M6 6h2v2H6zM6 10h2v2H6zM10 6h2v2h-2zM10 10h2v2h-2zM14 6h2v2h-2zM14 10h2v2h-2zM6 14h2v2H6zM10 14h2v2h-2zM14 14h2v2h-2z"
          />
        </svg>
      );
    case 'xml':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="2" fill="#0060AC" />
          <path
            fill="#FFFFFF"
            d="M12 6l2 3H10zM7 10h10v2H7zM7 14h10v2H7zM4 18h16v2H4z"
          />
        </svg>
      );
    case 'markdown':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="2" fill="#000000" />
          <path
            fill="#FFFFFF"
            d="M6 6h4v2H6zM6 10h4v2H6zM12 6h4v2h-4zM12 10h4v2h-4zM6 14h12v2H6zM6 18h12v2H6z"
          />
        </svg>
      );
  }
};
