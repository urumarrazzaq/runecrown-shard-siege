import React from 'react';
import type { RuneElement, SpecialType } from '../types/game';
import { ELEMENT_META } from '../data/campaign';

interface RuneIconProps {
  element: RuneElement;
  special?: SpecialType;
  size?: number;
  className?: string;
}

export const RuneIcon: React.FC<RuneIconProps> = ({
  element,
  special = 'none',
  size = 28,
  className = '',
}) => {
  const color = ELEMENT_META[element].color;

  return (
    <div className={`relative inline-flex items-center justify-center ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="drop-shadow-sm"
      >
        {element === 'ember' && (
          <>
            <path
              d="M16 3C16 3 24 10.5 24 18.2C24 23.4 20.4 28 16 28C11.6 28 8 23.4 8 18.2C8 14.5 10.2 11.1 12.2 9.1C12.2 11.7 13.7 13.2 14.8 13.8C14.1 10.2 16 3 16 3Z"
              fill={color}
              fillOpacity="0.24"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M16 14C16 14 19.5 17.4 19.5 20.6C19.5 22.8 17.9 24.5 16 24.5C14.1 24.5 12.5 22.8 12.5 20.6C12.5 17.4 16 14 16 14Z"
              fill={color}
            />
          </>
        )}

        {element === 'tide' && (
          <>
            <path
              d="M16 4L26 11V18.5C26 23.8 21.5 27.6 16 29C10.5 27.6 6 23.8 6 18.5V11L16 4Z"
              fill={color}
              fillOpacity="0.2"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M11 16.5C12.6 14.6 14.4 14.6 16 16.5C17.6 18.4 19.4 18.4 21 16.5"
              stroke={color}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M11 21C12.6 19.1 14.4 19.1 16 21C17.6 22.9 19.4 22.9 21 21"
              stroke={color}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </>
        )}

        {element === 'verdant' && (
          <>
            <path
              d="M25 6C15 6 7 12.5 7 22.5C7 24.2 7.5 25.5 8.5 26.5C18.5 26.5 25 20 25 6Z"
              fill={color}
              fillOpacity="0.22"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M9 24C12.5 19.5 16.5 15.5 22 11"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="16" cy="17" r="2.2" fill={color} />
          </>
        )}

        {element === 'solar' && (
          <>
            <polygon
              points="16,3 19.6,12.4 29,16 19.6,19.6 16,29 12.4,19.6 3,16 12.4,12.4"
              fill={color}
              fillOpacity="0.24"
              stroke={color}
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <circle cx="16" cy="16" r="4.2" fill={color} />
          </>
        )}

        {element === 'void' && (
          <>
            <path
              d="M20.8 6.2C14.8 6.8 10 11.9 10 18C10 23.2 13.7 27.6 18.7 28.6C12.1 28.4 6.8 23 6.8 16.4C6.8 10.1 11.6 4.9 17.8 4.4C18.9 4.3 19.9 5.1 20.8 6.2Z"
              fill={color}
              fillOpacity="0.28"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <polygon points="21,11 22.7,14.3 26,16 22.7,17.7 21,21 19.3,17.7 16,16 19.3,14.3" fill={color} />
          </>
        )}

        {special === 'row' && (
          <path
            d="M3 16H29M6 12.5L2.5 16L6 19.5M26 12.5L29.5 16L26 19.5"
            stroke="#F8FAFC"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {special === 'col' && (
          <path
            d="M16 3V29M12.5 6L16 2.5L19.5 6M12.5 26L16 29.5L19.5 26"
            stroke="#F8FAFC"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {special === 'nova' && (
          <circle
            cx="16"
            cy="16"
            r="11.5"
            stroke="#FDE68A"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
        )}

        {special === 'prism' && (
          <>
            <circle cx="16" cy="16" r="13" stroke="#FFFFFF" strokeWidth="2.2" />
            <circle cx="16" cy="16" r="6" fill="#FFFFFF" fillOpacity="0.85" />
          </>
        )}
      </svg>
    </div>
  );
};
