import { memo, type ReactElement } from 'react'

// Набор фигур Cburnett (Colin M. L. Burnett), как на Lichess. Лицензия GPLv2+ / CC BY-SA 3.0.

const PAWN =
  'M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z'
const KNIGHT_BODY = 'M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21'
const KNIGHT_HEAD =
  'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3'
const KNIGHT_FACE =
  'M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z'
const BISHOP =
  'M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2zM15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2zM25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z'
const BISHOP_CROSS = 'M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5'
const QUEEN_BASE =
  'M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z'
const KING_HEAD = 'M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5'
const KING_BODY =
  'M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z'
const KING_BANDS = 'M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0'
const LIGHT = '#ececec'

const shapes: Record<string, ReactElement> = {
  wP: <path fill="#fff" d={PAWN} />,
  bP: <path fill="#000" d={PAWN} />,
  wN: (
    <>
      <path fill="#fff" d={KNIGHT_BODY} />
      <path fill="#fff" d={KNIGHT_HEAD} />
      <path fill="#000" d={KNIGHT_FACE} />
    </>
  ),
  bN: (
    <>
      <path fill="#000" d={KNIGHT_BODY} />
      <path fill="#000" d={KNIGHT_HEAD} />
      <path fill={LIGHT} stroke={LIGHT} d={KNIGHT_FACE} />
      <path
        fill={LIGHT}
        stroke="none"
        d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z"
      />
    </>
  ),
  wB: (
    <>
      <path fill="#fff" strokeLinecap="butt" d={BISHOP} />
      <path strokeLinejoin="miter" d={BISHOP_CROSS} />
    </>
  ),
  bB: (
    <>
      <path fill="#000" strokeLinecap="butt" d={BISHOP} />
      <path stroke={LIGHT} strokeLinejoin="miter" d={BISHOP_CROSS} />
    </>
  ),
  wR: (
    <>
      <path
        fill="#fff"
        strokeLinecap="butt"
        d="M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5"
      />
      <path fill="#fff" d="M34 14l-3 3H14l-3-3" />
      <path fill="#fff" strokeLinecap="butt" strokeLinejoin="miter" d="M31 17v12.5H14V17" />
      <path fill="#fff" d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
      <path strokeLinejoin="miter" d="M11 14h23" />
    </>
  ),
  bR: (
    <>
      <path
        fill="#000"
        strokeLinecap="butt"
        d="M9 39h27v-3H9v3zm3.5-7l1.5-2.5h17l1.5 2.5h-20zm-.5 4v-4h21v4H12z"
      />
      <path fill="#000" strokeLinecap="butt" strokeLinejoin="miter" d="M14 29.5v-13h17v13H14z" />
      <path
        fill="#000"
        strokeLinecap="butt"
        d="M14 16.5L11 14h23l-3 2.5H14zM11 14V9h4v2h5V9h5v2h5V9h4v5H11z"
      />
      <path
        stroke={LIGHT}
        strokeLinejoin="miter"
        strokeWidth={1}
        d="M12 35.5h21M13 31.5h19M14 29.5h17M14 16.5h17M11 14h23"
      />
    </>
  ),
  wQ: (
    <>
      <path
        fill="#fff"
        d="M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zm16.5-4.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0z"
      />
      <path
        fill="#fff"
        strokeLinecap="butt"
        d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z"
      />
      <path fill="#fff" strokeLinecap="butt" d={QUEEN_BASE} />
      <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" />
    </>
  ),
  bQ: (
    <>
      <g fill="#000" stroke="none">
        <circle cx="6" cy="12" r="2.75" />
        <circle cx="14" cy="9" r="2.75" />
        <circle cx="22.5" cy="8" r="2.75" />
        <circle cx="31" cy="9" r="2.75" />
        <circle cx="39" cy="12" r="2.75" />
      </g>
      <path
        fill="#000"
        strokeLinecap="butt"
        d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"
      />
      <path fill="#000" strokeLinecap="butt" d={QUEEN_BASE} />
      <path strokeLinecap="butt" d="M11 38.5a35 35 1 0 0 23 0" />
      <path
        stroke={LIGHT}
        d="M11 29a35 35 1 0 1 23 0M12.5 31.5h20M11.5 34.5a35 35 1 0 0 22 0M10.5 37.5a35 35 1 0 0 24 0"
      />
    </>
  ),
  wK: (
    <>
      <path strokeLinejoin="miter" d="M22.5 11.63V6M20 8h5" />
      <path fill="#fff" strokeLinecap="butt" strokeLinejoin="miter" d={KING_HEAD} />
      <path fill="#fff" d={KING_BODY} />
      <path d={KING_BANDS} />
    </>
  ),
  bK: (
    <>
      <path strokeLinejoin="miter" d="M22.5 11.63V6M20 8h5" />
      <path fill="#000" strokeLinecap="butt" strokeLinejoin="miter" d={KING_HEAD} />
      <path fill="#000" d={KING_BODY} />
      <path
        stroke={LIGHT}
        d={`M32 29.5s8.5-4 6.03-9.65C34.15 14 25 18 22.5 24.5l.01 2.1-.01-2.1C20 18 9.906 14 6.997 19.85c-2.497 5.65 4.853 9 4.853 9${KING_BANDS}`}
      />
    </>
  ),
}

export const Piece = memo(function Piece({ code }: { code: string }) {
  return (
    <svg
      viewBox="1.1 1.1 42.8 42.8"
      className="pointer-events-none block size-full"
      fill="none"
      fillRule="evenodd"
      stroke="#000"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {shapes[code]}
    </svg>
  )
})
