import { useState } from 'react';

interface CourtsideFullLogoProps {
  className?: string;
  alt?: string;
}

/**
 * Full "THE COURTSIDE" transparent cutout logo, blended seamlessly
 * onto the Midnight Court Navy header and Admin Login showcase.
 */
export function CourtsideFullLogo({
  className = 'h-10 w-auto',
  alt = 'The Courtside',
}: CourtsideFullLogoProps) {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return <TCLogoMark className={className} />;
  }

  return (
    <img
      src="/assets/aistudio/the_courtside_logo.png"
      alt={alt}
      onError={() => setImgError(true)}
      draggable={false}
      referrerPolicy="no-referrer"
      className={`${className} object-contain shrink-0 select-none drop-shadow-[0_2px_6px_rgba(3,21,46,0.55)]`}
    />
  );
}

interface TCLogoMarkProps {
  className?: string;
  label?: string;
}

/**
 * Compact slanted athletic "TC" emblem matching the exact navy, sky-blue,
 * lime-green, and white bevel aesthetic of The Courtside full logo.
 */
export function TCLogoMark({
  className = 'h-8 w-auto',
  label = 'The Courtside',
}: TCLogoMarkProps) {
  return (
    <svg
      viewBox="0 0 92 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      className={`${className} shrink-0 select-none drop-shadow-[0_2px_5px_rgba(3,21,46,0.5)]`}
    >
      <defs>
        <linearGradient id="tcLetterGrad" x1="0" y1="10" x2="0" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="56%" stopColor="#F8FBFF" />
          <stop offset="57%" stopColor="#DCE8F6" />
          <stop offset="100%" stopColor="#C8DCEF" />
        </linearGradient>
        <linearGradient id="tcLimeGrad" x1="12" y1="42" x2="78" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#84CC16" />
          <stop offset="55%" stopColor="#BEF264" />
          <stop offset="100%" stopColor="#A3E635" />
        </linearGradient>
      </defs>

      {/* Slanted athletic outer shield with electric sky-blue contour */}
      <path
        d="M8 15.5L81.5 6.5C84.2 6.2 86.4 8.5 85.9 11.2L81.5 34.8C81.1 36.8 79.7 38.4 77.8 39.1L45.4 51.3C44 51.8 42.4 51.8 41 51.3L10.2 41.8C7.9 41.1 6.5 38.8 6.9 36.4L10.3 18.2C10.5 16.8 11.6 15.7 13 15.5H8Z"
        fill="#041E42"
        stroke="#0EA5E9"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />

      {/* Inner navy bevel frame */}
      <path
        d="M12.5 17.5L80.2 9.4L76.6 33.4L43.5 46.6L11.6 37.5L12.5 17.5Z"
        fill="#052754"
        fillOpacity="0.65"
      />

      {/* Top lime speed accent */}
      <path
        d="M18 13.8L52 9.6L49.5 12.6L16.8 16.5L18 13.8Z"
        fill="#A3E635"
      />

      {/* Dynamic bottom lime pickleball swoosh */}
      <path
        d="M15.5 39.4C31.5 46.2 54.5 43.8 74.5 32.2C61 38.4 39.5 40.4 19.5 36.5L15.5 39.4Z"
        fill="url(#tcLimeGrad)"
      />

      {/* Bold slanted athletic "T" */}
      <path
        d="M17.2 15.8L45.8 12.2L44.4 19.5L34.3 20.8L31.1 36.7L22.5 37.7L25.7 21.8L15.8 23.1L17.2 15.8Z"
        fill="url(#tcLetterGrad)"
        stroke="#041E42"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* Bold slanted athletic "C" */}
      <path
        d="M73.2 10.4L53.4 12.9C48.5 13.5 45.2 16.7 44.3 21.3L42.8 29.1C41.8 34.4 45.2 37.8 50.6 37.1L69.4 34.7L70.8 27.6L54.1 29.7C52.1 30 51 28.9 51.4 27L52.4 22.1C52.8 20.2 54.2 19 56.2 18.7L71.8 16.8L73.2 10.4Z"
        fill="url(#tcLetterGrad)"
        stroke="#041E42"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* Mini lime pickleball accent nestled in the C opening */}
      <circle cx="71.2" cy="22.8" r="4.9" fill="#A3E635" stroke="#041E42" strokeWidth="1.6" />
      <circle cx="69.7" cy="21.5" r="0.9" fill="#041E42" />
      <circle cx="72.6" cy="21.8" r="0.9" fill="#041E42" />
      <circle cx="70.9" cy="24.4" r="0.9" fill="#041E42" />
    </svg>
  );
}
