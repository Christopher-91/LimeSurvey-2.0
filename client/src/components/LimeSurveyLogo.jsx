import React, { useId } from 'react';

/**
 * LimeSurvey emblem mark (leaf & segmented ring) extracted from the official SVG geometry
 * and shaded in cohesive purple-indigo tones matching the modern portal.
 */
export const LimeSurveyLogo = ({ size = 32, className = '', style = {} }) => {
  const height = Math.round((size * 45) / 42);
  const uid = useId().replace(/:/g, '');
  const gradId = `ls-emblem-grad-${uid}`;

  return (
    <svg
      width={size}
      height={height}
      viewBox="-1 -1 42 45"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="50%" stopColor="#6d28d9" />
          <stop offset="100%" stopColor="#4c1d95" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradId})`}
        d="M13.73,4.182A12.121,12.121,0,0,1,17.6,4.9,21.992,21.992,0,0,1,21.179,6.52a30.9,30.9,0,0,1,3.28,2.117c.522.388,1.033.783,1.535,1.2.253.206.5.419.744.637.123.107.245.218.368.328l.182.174.2.186-3.636.008.324-.38.3-.336c.2-.222.4-.435.609-.649q.617-.629,1.258-1.218c.427-.392.87-.771,1.313-1.139.225-.182.451-.364.676-.542l.34-.269.348-.257c.926-.692,1.887-1.329,2.876-1.927s2.01-1.131,3.05-1.626A31.172,31.172,0,0,1,41.466.586a26.76,26.76,0,0,1,3.4-.518A19.7,19.7,0,0,1,48.318.06c-.483.332-.973.613-1.452.914-.237.15-.479.3-.72.435-.119.071-.237.142-.356.218l-.356.218c-.946.57-1.867,1.147-2.785,1.709-1.828,1.139-3.6,2.283-5.337,3.462S33.882,9.4,32.225,10.65c-.411.316-.827.625-1.234.949s-.811.641-1.215.961-.8.653-1.187.981c-.194.166-.388.328-.578.491l-.522.459-2.2,1.935L23.85,14.5c-.028-.04-.079-.1-.123-.15l-.138-.166-.281-.336-.574-.676q-.582-.676-1.175-1.349c-.791-.894-1.594-1.784-2.421-2.658s-1.666-1.737-2.552-2.571A28.914,28.914,0,0,0,13.73,4.182Z"
        transform="translate(-8.298 0.012)"
      />
      <g transform="translate(0 11.509)">
        <path
          fill={`url(#${gradId})`}
          d="M20.07,83.38a10.653,10.653,0,0,1-9.538-5.93L4.19,80.18A17.538,17.538,0,0,0,26.372,89.1l-2.726-6.342A10.614,10.614,0,0,1,20.07,83.38Z"
          transform="translate(-2.532 -58.314)"
        />
        <path
          fill={`url(#${gradId})`}
          d="M6.9,43.5a10.65,10.65,0,0,1,5.135-9.1L7.572,29.08a17.536,17.536,0,0,0-6.5,20.457l6.353-2.73A10.618,10.618,0,0,1,6.9,43.5Z"
          transform="translate(0 -29.08)"
        />
        <path
          fill={`url(#${gradId})`}
          d="M61.974,30.21l-5.954,4.4a10.741,10.741,0,0,1,4.728,4.51l6.35-2.73A17.66,17.66,0,0,0,61.974,30.21Z"
          transform="translate(-33.858 -29.763)"
        />
        <path
          fill={`url(#${gradId})`}
          d="M69.459,55.749a17.422,17.422,0,0,0-1.215-6.409l-6.338,2.726A10.641,10.641,0,0,1,56.89,65.156L59.62,71.5A17.558,17.558,0,0,0,69.459,55.749Z"
          transform="translate(-34.384 -41.325)"
        />
      </g>
    </svg>
  );
};
