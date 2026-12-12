// Elite Spaces mark: a bold handwritten (cursive) "E", black on a yellow rounded square. Plain SVG.
export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" focusable="false">
      <rect width="34" height="34" rx="10" fill="#fde047" />
      <g transform="translate(-1 1.8)">
        <path
          fill="none"
          stroke="#0b0b0b"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M21.2 9.2C21.9 8 21 6.8 19.2 6.8C15.6 6.8 13.6 9.2 14.4 11.6C15 13.4 17 14.5 19 14.6C15.4 14.6 12 16.4 12.2 19.8C12.4 23 15.6 24.4 19 24C22.6 23.6 24.8 21.6 25.8 19.2"
        />
        <circle cx="21.6" cy="9" r="1.68" fill="#0b0b0b" />
      </g>
    </svg>
  );
}
