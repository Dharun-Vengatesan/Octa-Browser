import React from 'react';

interface OctaLogoProps {
  size?: number;
  className?: string;
}

export const OctaLogo: React.FC<OctaLogoProps> = ({ size = 24, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <polygon
      points="11,2 21,2 30,11 30,21 21,30 11,30 2,21 2,11"
      stroke="currentColor"
      strokeWidth="2.1"
      className="text-octa-accent"
      fill="rgba(56, 189, 248, 0.08)"
    />
    <polygon
      points="13,8 19,8 24,13 24,19 19,24 13,24 8,19 8,13"
      stroke="currentColor"
      strokeWidth="1.6"
      className="text-octa-teal"
    />
    <circle cx="16" cy="16" r="2.6" fill="currentColor" className="text-octa-accent" />
  </svg>
);
