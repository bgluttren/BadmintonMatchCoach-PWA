import React from 'react';
import { motion } from 'motion/react';

export type HelpGestureKind =
  | 'tap'
  | 'drag'
  | 'holdPause'
  | 'swipeLeft'
  | 'swipeRight';

interface HelpGestureVisualProps {
  kind: HelpGestureKind;
  replayKey?: number;
}

const COURT_LINES = (
  <g stroke="#F8FAFC" strokeOpacity={0.48} fill="none" strokeLinecap="round">
    {/* Outer playable boundary */}
    <rect x="10" y="9" width="112" height="56" rx="1.5" strokeWidth="1.2" fill="#072D24" />
    {/* Singles sidelines */}
    <line x1="10" y1="14" x2="122" y2="14" strokeWidth="0.7" strokeOpacity={0.35} />
    <line x1="10" y1="60" x2="122" y2="60" strokeWidth="0.7" strokeOpacity={0.35} />
    {/* Doubles back service lines */}
    <line x1="16" y1="9" x2="16" y2="65" strokeWidth="0.7" strokeOpacity={0.32} />
    <line x1="116" y1="9" x2="116" y2="65" strokeWidth="0.7" strokeOpacity={0.32} />
    {/* Short service lines */}
    <line x1="50" y1="9" x2="50" y2="65" strokeWidth="0.85" />
    <line x1="82" y1="9" x2="82" y2="65" strokeWidth="0.85" />
    {/* Center lines */}
    <line x1="10" y1="37" x2="50" y2="37" strokeWidth="0.85" />
    <line x1="82" y1="37" x2="122" y2="37" strokeWidth="0.85" />
    {/* Net */}
    <line
      x1="66"
      y1="6.5"
      x2="66"
      y2="67.5"
      stroke="#F8FAFC"
      strokeOpacity={0.85}
      strokeWidth="1.4"
      strokeDasharray="2.5 2.5"
    />
  </g>
);

const TAP_POINTS = [
  { x: 28, y: 46, hit: 0.04 },
  { x: 96, y: 24, hit: 0.22 },
  { x: 42, y: 20, hit: 0.4 },
  { x: 110, y: 49, hit: 0.58 },
  { x: 24, y: 22, hit: 0.76 },
] as const;

const TapAnimation: React.FC = () => {
  const duration = 5.0;
  return (
    <g>
      {/* Connecting shot lines */}
      {TAP_POINTS.slice(0, -1).map((from, i) => {
        const to = TAP_POINTS[i + 1];
        const lineStart = from.hit + 0.04;
        const lineEnd = to.hit;
        return (
          <motion.line
            key={`line-${i}`}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="#7DD3FC"
            strokeWidth="1.6"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{
              pathLength: [0, 0, 1, 1, 0],
              opacity: [0, 0, 0.85, 0.85, 0],
            }}
            transition={{
              duration,
              times: [0, lineStart, lineEnd, 0.9, 1],
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        );
      })}

      {/* Shot dots + expanding tap ripples */}
      {TAP_POINTS.map((pt, i) => (
        <g key={`pt-${i}`} transform={`translate(${pt.x} ${pt.y})`}>
          <motion.circle
            r="3.8"
            fill={i === TAP_POINTS.length - 1 ? '#F59E0B' : '#34D399'}
            stroke="#051A15"
            strokeWidth="1"
            animate={{
              scale: [0, 0, 1.2, 1, 1, 0],
              opacity: [0, 0, 1, 1, 1, 0],
            }}
            transition={{
              duration,
              times: [0, Math.max(0.01, pt.hit - 0.01), pt.hit + 0.03, pt.hit + 0.08, 0.9, 1],
              repeat: Infinity,
            }}
          />
          <motion.circle
            r="3.8"
            fill="none"
            stroke={i === TAP_POINTS.length - 1 ? '#FDE68A' : '#A7F3D0'}
            strokeWidth="1.5"
            animate={{
              scale: [1, 1, 3, 3],
              opacity: [0, 0.95, 0, 0],
            }}
            transition={{
              duration,
              times: [0, pt.hit, pt.hit + 0.13, 1],
              repeat: Infinity,
              ease: 'easeOut',
            }}
          />
        </g>
      ))}

      {/* Touch puck hopping from tap to tap */}
      <motion.g
        animate={{
          x: [
            TAP_POINTS[0].x,
            TAP_POINTS[0].x,
            TAP_POINTS[1].x,
            TAP_POINTS[1].x,
            TAP_POINTS[2].x,
            TAP_POINTS[2].x,
            TAP_POINTS[3].x,
            TAP_POINTS[3].x,
            TAP_POINTS[4].x,
            TAP_POINTS[4].x,
          ],
          y: [
            TAP_POINTS[0].y,
            TAP_POINTS[0].y,
            TAP_POINTS[1].y,
            TAP_POINTS[1].y,
            TAP_POINTS[2].y,
            TAP_POINTS[2].y,
            TAP_POINTS[3].y,
            TAP_POINTS[3].y,
            TAP_POINTS[4].y,
            TAP_POINTS[4].y,
          ],
          scale: [0.85, 1.05, 0.85, 1.05, 0.85, 1.05, 0.85, 1.05, 0.85, 1.05],
          opacity: [0, 1, 0.55, 1, 0.55, 1, 0.55, 1, 0.55, 0],
        }}
        transition={{
          duration,
          times: [0.0, 0.05, 0.15, 0.23, 0.33, 0.41, 0.51, 0.59, 0.69, 0.84],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      >
        <circle r="5.5" fill="rgba(255,255,255,0.22)" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle r="2" fill="#FFFFFF" />
      </motion.g>
    </g>
  );
};

const DRAG_PRIOR_POINTS = [
  { x: 26, y: 42 },
  { x: 84, y: 42 },
  { x: 40, y: 19 },
] as const;

const DragAnimation: React.FC = () => {
  const duration = 4.2;
  const lastPrior = DRAG_PRIOR_POINTS[DRAG_PRIOR_POINTS.length - 1];
  return (
    <g>
      {/* Prior rally shot lines */}
      {DRAG_PRIOR_POINTS.slice(0, -1).map((from, i) => {
        const to = DRAG_PRIOR_POINTS[i + 1];
        return (
          <line
            key={`drag-prior-line-${i}`}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="#7DD3FC"
            strokeOpacity={0.55}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        );
      })}

      {/* Prior rally shot dots */}
      {DRAG_PRIOR_POINTS.map((pt, i) => (
        <circle
          key={`drag-prior-dot-${i}`}
          cx={pt.x}
          cy={pt.y}
          r="3.2"
          fill="#34D399"
          fillOpacity={0.85}
          stroke="#051A15"
          strokeWidth="0.9"
        />
      ))}

      {/* Dynamic line from last prior shot to dragged final dot */}
      <motion.line
        x1={lastPrior.x}
        y1={lastPrior.y}
        stroke="#7DD3FC"
        strokeWidth="1.8"
        strokeLinecap="round"
        animate={{
          x2: [86, 86, 114, 114, 86],
          y2: [33, 33, 16, 16, 33],
          opacity: [0.9, 0.9, 0.95, 0.95, 0.25],
        }}
        transition={{
          duration,
          times: [0, 0.28, 0.58, 0.9, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Hold ring at initial last shot position */}
      <g transform="translate(86 33) rotate(-90)">
        <motion.circle
          r="9.5"
          fill="none"
          stroke="#FBBF24"
          strokeWidth="1.8"
          strokeLinecap="round"
          animate={{
            pathLength: [0, 1, 1, 0],
            opacity: [0, 0.95, 0, 0],
          }}
          transition={{
            duration,
            times: [0.06, 0.27, 0.34, 1],
            repeat: Infinity,
            ease: 'linear',
          }}
        />
      </g>

      {/* Target ring at dropped position */}
      <g transform="translate(114 16)">
        <motion.circle
          r="7.5"
          fill="none"
          stroke="#FBBF24"
          strokeWidth="1.3"
          strokeDasharray="2.2 2"
          animate={{
            opacity: [0, 0, 0.9, 0.9, 0],
            scale: [0.7, 0.7, 1.05, 1, 0.8],
          }}
          transition={{
            duration,
            times: [0, 0.52, 0.62, 0.88, 1],
            repeat: Infinity,
          }}
        />
      </g>

      {/* Last shot dot (moves when dragged) */}
      <motion.circle
        r="4.2"
        fill="#F59E0B"
        stroke="#FEF3C7"
        strokeWidth="1.2"
        animate={{
          x: [86, 86, 114, 114, 86],
          y: [33, 33, 16, 16, 33],
          scale: [1, 1.25, 1.25, 1, 1],
        }}
        transition={{
          duration,
          times: [0, 0.28, 0.58, 0.9, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Touch puck */}
      <motion.g
        animate={{
          x: [86, 86, 114, 114, 114],
          y: [33, 33, 16, 16, 16],
          opacity: [0, 1, 1, 0, 0],
          scale: [0.9, 1.05, 1.05, 1.2, 0.85],
        }}
        transition={{
          duration,
          times: [0.02, 0.28, 0.58, 0.66, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      >
        <circle r="6" fill="rgba(255,255,255,0.22)" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle r="2.2" fill="#FFFFFF" />
      </motion.g>

      {/* Mini stylized result bar (IN / OUT / LET / FAULT colors) pops on release */}
      <motion.g
        animate={{
          opacity: [0, 0, 1, 1, 0],
          y: [8, 8, 0, 0, 4],
        }}
        transition={{
          duration,
          times: [0, 0.6, 0.68, 0.9, 0.98],
          repeat: Infinity,
          ease: 'easeOut',
        }}
      >
        <rect
          x="36"
          y="48"
          width="60"
          height="16"
          rx="4"
          fill="#0B241E"
          stroke="#34D399"
          strokeWidth="0.9"
          strokeOpacity={0.75}
        />
        <rect x="40" y="52" width="11" height="8" rx="2" fill="#10B981" />
        <rect x="54" y="52" width="11" height="8" rx="2" fill="#F43F5E" />
        <rect x="68" y="52" width="11" height="8" rx="2" fill="#F59E0B" />
        <rect x="82" y="52" width="11" height="8" rx="2" fill="#38BDF8" />
      </motion.g>
    </g>
  );
};

const HoldPauseAnimation: React.FC = () => {
  const duration = 3.4;
  return (
    <g>
      {/* Radial hold progress ring on right court */}
      <g transform="translate(93 37) rotate(-90)">
        <motion.circle
          r="11"
          fill="none"
          stroke="#22D3EE"
          strokeWidth="2.2"
          strokeLinecap="round"
          animate={{
            pathLength: [0, 1, 1, 0],
            opacity: [0, 1, 0.4, 0],
          }}
          transition={{
            duration,
            times: [0.08, 0.54, 0.64, 0.72],
            repeat: Infinity,
            ease: 'linear',
          }}
        />
      </g>

      {/* Touch puck holding steadily */}
      <g transform="translate(93 37)">
        <motion.g
          animate={{
            scale: [0.85, 1.05, 1.05, 0.85],
            opacity: [0, 1, 1, 0],
          }}
          transition={{
            duration,
            times: [0.02, 0.14, 0.56, 0.68],
            repeat: Infinity,
          }}
        >
          <circle r="6" fill="rgba(255,255,255,0.2)" stroke="#FFFFFF" strokeWidth="1.2" />
          <circle r="2.2" fill="#FFFFFF" />
        </motion.g>
      </g>

      {/* Pause icon modal badge pops gently in center */}
      <g transform="translate(66 37)">
        <motion.g
          animate={{
            opacity: [0, 0, 1, 1, 0],
            scale: [0.75, 0.75, 1.05, 1, 0.85],
          }}
          transition={{
            duration,
            times: [0, 0.54, 0.64, 0.88, 1],
            repeat: Infinity,
            ease: 'easeOut',
          }}
        >
          <rect
            x="-16"
            y="-16"
            width="32"
            height="32"
            rx="8"
            fill="#0B241E"
            stroke="#22D3EE"
            strokeWidth="1.4"
          />
          <rect x="-6.5" y="-8" width="4.5" height="16" rx="1.5" fill="#67E8F9" />
          <rect x="2" y="-8" width="4.5" height="16" rx="1.5" fill="#67E8F9" />
        </motion.g>
      </g>
    </g>
  );
};

const SwipeLeftAnimation: React.FC = () => {
  const duration = 3.2;
  return (
    <g>
      {/* Shot 1 stays solid */}
      <circle cx="34" cy="40" r="3.8" fill="#34D399" stroke="#051A15" strokeWidth="1" />

      {/* Connecting line retracts on undo */}
      <motion.line
        x1="34"
        y1="40"
        x2="96"
        y2="25"
        stroke="#7DD3FC"
        strokeWidth="1.8"
        strokeLinecap="round"
        animate={{
          pathLength: [1, 1, 0, 0, 1],
          opacity: [0.9, 0.9, 0, 0, 0.85],
        }}
        transition={{
          duration,
          times: [0, 0.3, 0.58, 0.86, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Undone ghost outline */}
      <circle
        cx="96"
        cy="25"
        r="3.8"
        fill="none"
        stroke="#94A3B8"
        strokeWidth="1"
        strokeDasharray="2 1.8"
        strokeOpacity={0.65}
      />

      {/* Shot 2 fades out when swiped left */}
      <g transform="translate(96 25)">
        <motion.circle
          r="4"
          fill="#F59E0B"
          stroke="#FEF3C7"
          strokeWidth="1"
          animate={{
            opacity: [1, 1, 0, 0, 1],
            scale: [1, 1, 0.65, 0.65, 1],
          }}
          transition={{
            duration,
            times: [0, 0.3, 0.54, 0.86, 1],
            repeat: Infinity,
          }}
        />
      </g>

      {/* Swipe trail line right -> left */}
      <motion.line
        x1="98"
        y1="47"
        x2="34"
        y2="47"
        stroke="#A7F3D0"
        strokeWidth="2.2"
        strokeLinecap="round"
        animate={{
          pathLength: [0, 0, 1, 1, 0],
          opacity: [0, 0, 0.85, 0, 0],
        }}
        transition={{
          duration,
          times: [0, 0.14, 0.52, 0.72, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />
      <motion.polyline
        points="40,42.5 33,47 40,51.5"
        fill="none"
        stroke="#A7F3D0"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          opacity: [0, 0, 1, 0, 0],
        }}
        transition={{
          duration,
          times: [0, 0.36, 0.52, 0.72, 1],
          repeat: Infinity,
        }}
      />

      {/* Touch puck sweeping left */}
      <motion.g
        animate={{
          x: [98, 98, 34, 34],
          y: [47, 47, 47, 47],
          opacity: [0, 1, 1, 0],
        }}
        transition={{
          duration,
          times: [0.04, 0.14, 0.52, 0.66],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      >
        <circle r="5.5" fill="rgba(255,255,255,0.22)" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle r="2" fill="#FFFFFF" />
      </motion.g>
    </g>
  );
};

const SwipeRightAnimation: React.FC = () => {
  const duration = 3.2;
  return (
    <g>
      {/* Shot 1 solid */}
      <circle cx="34" cy="40" r="3.8" fill="#34D399" stroke="#051A15" strokeWidth="1" />

      {/* Ghost outline where shot 2 will return */}
      <circle
        cx="96"
        cy="25"
        r="3.8"
        fill="none"
        stroke="#94A3B8"
        strokeWidth="1"
        strokeDasharray="2 1.8"
        strokeOpacity={0.65}
      />

      {/* Connecting line draws back on redo */}
      <motion.line
        x1="34"
        y1="40"
        x2="96"
        y2="25"
        stroke="#7DD3FC"
        strokeWidth="1.8"
        strokeLinecap="round"
        animate={{
          pathLength: [0, 0, 1, 1, 0],
          opacity: [0, 0, 0.9, 0.9, 0],
        }}
        transition={{
          duration,
          times: [0, 0.24, 0.56, 0.86, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* Shot 2 returns solid */}
      <g transform="translate(96 25)">
        <motion.circle
          r="4"
          fill="#34D399"
          stroke="#A7F3D0"
          strokeWidth="1"
          animate={{
            opacity: [0, 0, 1, 1, 0],
            scale: [0.6, 0.6, 1.2, 1, 0.7],
          }}
          transition={{
            duration,
            times: [0, 0.42, 0.58, 0.86, 1],
            repeat: Infinity,
          }}
        />
      </g>

      {/* Swipe trail line left -> right */}
      <motion.line
        x1="34"
        y1="47"
        x2="98"
        y2="47"
        stroke="#A7F3D0"
        strokeWidth="2.2"
        strokeLinecap="round"
        animate={{
          pathLength: [0, 0, 1, 1, 0],
          opacity: [0, 0, 0.85, 0, 0],
        }}
        transition={{
          duration,
          times: [0, 0.14, 0.52, 0.72, 1],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />
      <motion.polyline
        points="92,42.5 99,47 92,51.5"
        fill="none"
        stroke="#A7F3D0"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          opacity: [0, 0, 1, 0, 0],
        }}
        transition={{
          duration,
          times: [0, 0.36, 0.52, 0.72, 1],
          repeat: Infinity,
        }}
      />

      {/* Touch puck sweeping right */}
      <motion.g
        animate={{
          x: [34, 34, 98, 98],
          y: [47, 47, 47, 47],
          opacity: [0, 1, 1, 0],
        }}
        transition={{
          duration,
          times: [0.04, 0.14, 0.52, 0.66],
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      >
        <circle r="5.5" fill="rgba(255,255,255,0.22)" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle r="2" fill="#FFFFFF" />
      </motion.g>
    </g>
  );
};

export const HelpGestureVisual: React.FC<HelpGestureVisualProps> = ({
  kind,
  replayKey = 0,
}) => {
  return (
    <div
      className="relative h-[68px] w-[120px] shrink-0 overflow-hidden rounded-xl border border-emerald-800/80 bg-[#051A15] shadow-inner sm:h-[74px] sm:w-[132px]"
      aria-hidden="true"
    >
      <svg
        key={replayKey}
        viewBox="0 0 132 74"
        className="h-full w-full"
        role="presentation"
      >
        {COURT_LINES}
        {kind === 'tap' && <TapAnimation />}
        {kind === 'drag' && <DragAnimation />}
        {kind === 'holdPause' && <HoldPauseAnimation />}
        {kind === 'swipeLeft' && <SwipeLeftAnimation />}
        {kind === 'swipeRight' && <SwipeRightAnimation />}
      </svg>
    </div>
  );
};
