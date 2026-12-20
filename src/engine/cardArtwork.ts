import type { RewardCardTier } from '../types';

export interface ArtworkLayer {
  d: string;
  opacity?: number;
  isStroke?: boolean;
  strokeWidth?: number;
  lineCap?: 'round' | 'butt' | 'square';
  dash?: number[];
  tint?: 'accent' | 'light' | 'shadow';
}

export interface TierCardArtwork {
  viewBoxW: number;
  viewBoxH: number;
  /** Decorative stadium / floodlight / crease vector layers */
  backdropLayers: ArtworkLayer[];
  /** Main athletic batsman silhouette (smooth Bezier contours) */
  playerLayers: ArtworkLayer[];
  /** Willow bat & dynamic ball trajectory */
  actionLayers: ArtworkLayer[];
  ballPos: { cx: number; cy: number; r: number };
}

// Common stadium bowl, floodlights, popping crease & 3 stumps (viewBox 280 x 180)
const STADIUM_COMMON_BACKDROP: ArtworkLayer[] = [
  // Distant stadium tier rim arc
  {
    d: 'M 14 114 Q 140 74 266 114',
    isStroke: true,
    strokeWidth: 1.4,
    opacity: 0.22,
    tint: 'accent',
  },
  {
    d: 'M 28 122 Q 140 90 252 122',
    isStroke: true,
    strokeWidth: 1,
    opacity: 0.14,
    tint: 'light',
  },
  // Left & Right floodlight beams
  {
    d: 'M 38 14 L 108 152 L 56 152 Z',
    opacity: 0.045,
    tint: 'light',
  },
  {
    d: 'M 242 14 L 224 152 L 172 152 Z',
    opacity: 0.045,
    tint: 'light',
  },
  // Perspective pitch apron & popping crease oval
  {
    d: 'M 24 154 L 256 154',
    isStroke: true,
    strokeWidth: 1.5,
    opacity: 0.34,
    tint: 'light',
  },
  {
    d: 'M 64 164 L 216 164',
    isStroke: true,
    strokeWidth: 1,
    opacity: 0.18,
    tint: 'accent',
  },
];

// Upright stumps on viewer's left (behind right-handed batter)
const STUMPS_LEFT: ArtworkLayer[] = [
  { d: 'M 72 120 L 72 154 M 77 120 L 77 154 M 82 120 L 82 154', isStroke: true, strokeWidth: 2, lineCap: 'round', opacity: 0.52, tint: 'light' },
  { d: 'M 71 119 L 83 119', isStroke: true, strokeWidth: 2.2, lineCap: 'round', opacity: 0.65, tint: 'accent' },
];

// Upright stumps on viewer's right (iconic victory salute backdrop)
const STUMPS_RIGHT: ArtworkLayer[] = [
  { d: 'M 196 121 L 196 154 M 201 121 L 201 154 M 206 121 L 206 154', isStroke: true, strokeWidth: 2, lineCap: 'round', opacity: 0.52, tint: 'light' },
  { d: 'M 195 120 L 207 120', isStroke: true, strokeWidth: 2.2, lineCap: 'round', opacity: 0.65, tint: 'accent' },
];

/**
 * 1. BRONZE — "Boundary Striker" (Classical Leaning Cover Drive)
 * Striding forward on front pad, head steady over front knee, crisp bat face through the ball.
 */
const BRONZE_ART: TierCardArtwork = {
  viewBoxW: 280,
  viewBoxH: 180,
  backdropLayers: [...STADIUM_COMMON_BACKDROP, ...STUMPS_LEFT],
  playerLayers: [
    // Cricket Helmet (domed shell + brim + grille contour)
    {
      d: 'M 148 39 C 155 39 160 44 160 51 C 160 56 156 60 150 61 L 143 60 C 139 58 137 53 138 48 C 139 42 143 39 148 39 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    // Helmet visor peak pointing toward cover
    {
      d: 'M 157 47 L 166 49 L 157 52 Z',
      opacity: 0.96,
      tint: 'light',
    },
    // Athletic leaning torso + back shoulder + rear hip
    {
      d: 'M 136 62 C 142 60 152 62 155 68 C 157 77 152 94 146 104 L 126 102 C 127 88 129 73 136 62 Z',
      opacity: 0.95,
      tint: 'accent',
    },
    // Front leg & quilted batting pad (bending deep into the stride)
    {
      d: 'M 138 100 L 156 100 C 164 114 169 124 170 132 C 170 140 166 149 164 154 L 153 154 C 155 145 156 136 154 127 L 139 112 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    // Front boot grounded on crease
    {
      d: 'M 153 150 L 173 152 L 174 156 L 152 156 Z',
      opacity: 0.96,
      tint: 'light',
    },
    // Trailing back leg + pad + spiked toe pivot
    {
      d: 'M 127 100 L 139 102 L 123 128 L 114 150 L 105 154 L 99 152 L 107 142 L 115 122 Z',
      opacity: 0.86,
      tint: 'accent',
    },
    // Connected lead & bottom arms driving forward to gloved grip
    {
      d: 'M 149 65 C 158 74 165 86 168 97 L 159 101 C 154 91 149 82 142 74 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    {
      d: 'M 133 65 C 142 75 152 87 162 96 L 157 103 C 146 95 135 84 128 73 Z',
      opacity: 0.88,
      tint: 'accent',
    },
    // Padded batting gloves gripping handle
    {
      d: 'M 158 93 C 164 92 170 95 170 100 C 170 105 163 107 157 104 Z',
      opacity: 0.98,
      tint: 'light',
    },
  ],
  actionLayers: [
    // Tapered willow bat handle -> full blade sweeping through ball
    {
      d: 'M 164 99 L 178 112 L 182 108 L 168 95 Z',
      opacity: 0.98,
      tint: 'light',
    },
    {
      d: 'M 179 106 L 210 135 C 212 138 210 142 206 143 C 202 143 199 141 196 138 L 171 113 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Sweeping boundary drive trajectory
    {
      d: 'M 205 132 Q 234 114 256 76',
      isStroke: true,
      strokeWidth: 1.8,
      lineCap: 'round',
      dash: [4, 4],
      opacity: 0.65,
      tint: 'light',
    },
  ],
  ballPos: { cx: 258, cy: 73, r: 4.4 },
};

/**
 * 2. SILVER — "The Chase Master" (Whipped Wristy Pull / Flick Follow-Through)
 * Coiled hips pivoted open, high elbow & crisp bat arc tearing across mid-wicket.
 */
const SILVER_ART: TierCardArtwork = {
  viewBoxW: 280,
  viewBoxH: 180,
  backdropLayers: [...STADIUM_COMMON_BACKDROP, ...STUMPS_RIGHT],
  playerLayers: [
    // Helmet facing shot path cleanly
    {
      d: 'M 134 37 C 141 37 146 42 146 49 C 146 55 141 59 134 59 C 128 59 124 54 124 48 C 124 41 128 37 134 37 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    // Peak facing left-forward
    {
      d: 'M 126 45 L 117 47 L 125 50 Z',
      opacity: 0.96,
      tint: 'light',
    },
    // Athletic coiled upper body in mid-twist
    {
      d: 'M 124 61 C 134 58 145 60 150 67 L 146 102 L 124 102 C 121 88 120 74 124 61 Z',
      opacity: 0.95,
      tint: 'accent',
    },
    // Planted front leg + pad (left leg braced straighter)
    {
      d: 'M 124 100 L 136 101 L 129 128 L 124 152 L 113 152 L 117 125 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    {
      d: 'M 106 151 L 126 151 L 126 155 L 105 155 Z',
      opacity: 0.96,
      tint: 'light',
    },
    // Flexed back leg + pad taking weight on crease
    {
      d: 'M 135 100 L 147 100 L 157 124 L 160 151 L 149 152 L 145 127 Z',
      opacity: 0.92,
      tint: 'accent',
    },
    {
      d: 'M 148 150 L 166 151 L 166 155 L 148 155 Z',
      opacity: 0.92,
      tint: 'light',
    },
    // Connected arms whipping across shoulders to high left glove position
    {
      d: 'M 124 63 C 114 68 106 74 98 76 L 99 84 C 109 82 119 77 127 72 Z',
      opacity: 0.95,
      tint: 'accent',
    },
    {
      d: 'M 146 65 C 134 74 118 79 102 79 L 101 87 C 120 88 139 82 150 72 Z',
      opacity: 0.9,
      tint: 'accent',
    },
    // Batting gloves locked at handle
    {
      d: 'M 94 74 C 100 72 106 76 105 83 C 103 87 96 87 93 83 Z',
      opacity: 0.98,
      tint: 'light',
    },
  ],
  actionLayers: [
    // Bat sweeping horizontally behind lead shoulder from pull finish
    {
      d: 'M 95 79 L 76 72 L 78 67 L 97 74 Z',
      opacity: 0.98,
      tint: 'light',
    },
    {
      d: 'M 78 68 L 36 53 C 33 52 31 55 32 59 C 33 63 36 65 40 66 L 75 76 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Flat bullet trajectory out toward square leg
    {
      d: 'M 90 66 Q 58 46 24 34',
      isStroke: true,
      strokeWidth: 1.8,
      lineCap: 'round',
      dash: [4, 4],
      opacity: 0.7,
      tint: 'light',
    },
  ],
  ballPos: { cx: 22, cy: 33, r: 4.5 },
};

/**
 * 3. GOLD — "The Master Blaster" (Soaring Lofted Straight Drive Follow-Through)
 * Full high classical follow-through arc launching the ball deep into the night stands.
 */
const GOLD_ART: TierCardArtwork = {
  viewBoxW: 280,
  viewBoxH: 180,
  backdropLayers: [...STADIUM_COMMON_BACKDROP, ...STUMPS_LEFT],
  playerLayers: [
    // Helmet tilted slightly upward watching ball soar
    {
      d: 'M 136 39 C 143 39 148 44 148 51 C 148 57 143 61 136 61 C 130 61 126 56 126 50 C 126 43 130 39 136 39 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Visor tilted slightly upward toward long-on sky
    {
      d: 'M 145 45 L 155 43 L 147 50 Z',
      opacity: 0.98,
      tint: 'light',
    },
    // Tall chest-opened follow-through torso
    {
      d: 'M 125 63 C 134 61 144 63 148 69 C 149 81 145 94 142 105 L 122 103 C 122 90 122 76 125 63 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    // Front leg striding with balanced batting pad
    {
      d: 'M 134 102 L 145 103 L 159 127 L 161 151 L 150 152 L 147 129 Z',
      opacity: 0.97,
      tint: 'accent',
    },
    {
      d: 'M 149 150 L 168 151 L 169 155 L 149 155 Z',
      opacity: 0.98,
      tint: 'light',
    },
    // Braced rear leg + pad lifting cleanly on rear toe
    {
      d: 'M 122 102 L 134 103 L 118 128 L 107 149 L 97 151 L 105 126 Z',
      opacity: 0.9,
      tint: 'accent',
    },
    {
      d: 'M 97 148 L 113 151 L 112 155 L 95 154 Z',
      opacity: 0.92,
      tint: 'light',
    },
    // Both arms extended upward/left in smooth high follow-through arc
    {
      d: 'M 126 65 C 117 55 109 44 104 34 L 111 30 C 117 41 124 51 132 60 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    {
      d: 'M 145 67 C 134 55 122 43 111 32 L 105 37 C 116 49 128 60 139 71 Z',
      opacity: 0.92,
      tint: 'accent',
    },
    // Dual gloved hands high overhead
    {
      d: 'M 101 28 C 107 26 113 29 113 35 C 112 39 105 40 101 37 Z',
      opacity: 0.98,
      tint: 'light',
    },
  ],
  actionLayers: [
    // Classic high-finish bat handle + tapered willow blade arcing back behind shoulder
    {
      d: 'M 104 32 L 89 23 L 86 28 L 101 37 Z',
      opacity: 0.98,
      tint: 'light',
    },
    {
      d: 'M 90 22 L 50 11 C 46 10 44 14 45 18 C 46 21 49 23 53 25 L 86 30 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Soaring sixer trajectory clearing the stands
    {
      d: 'M 152 38 Q 186 12 246 26',
      isStroke: true,
      strokeWidth: 2,
      lineCap: 'round',
      dash: [4, 4],
      opacity: 0.78,
      tint: 'light',
    },
  ],
  ballPos: { cx: 250, cy: 27, r: 4.8 },
};

/**
 * 4. ICON — "The Invincible" (Victory Bat Salute to the Pavilion)
 * Standing tall at the crease under floodlight crown, helmet lifted, willow raised high!
 */
const ICON_ART: TierCardArtwork = {
  viewBoxW: 280,
  viewBoxH: 180,
  backdropLayers: [
    ...STADIUM_COMMON_BACKDROP,
    ...STUMPS_RIGHT,
    // Subtle heroic crest ring behind the Icon silhouette
    {
      d: 'M 96 102 A 44 44 0 1 1 184 102',
      isStroke: true,
      strokeWidth: 1.4,
      opacity: 0.3,
      dash: [3, 4],
      tint: 'light',
    },
  ],
  playerLayers: [
    // Upright proud helmeted head
    {
      d: 'M 140 44 C 147 44 152 49 152 56 C 152 62 147 66 140 66 C 133 66 128 62 128 56 C 128 49 133 44 140 44 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Helmet peak tilted slightly right
    {
      d: 'M 148 51 L 158 51 L 150 56 Z',
      opacity: 0.98,
      tint: 'light',
    },
    // Tall broad chest & waist standing squared at crease
    {
      d: 'M 124 70 C 132 67 148 67 156 70 L 151 108 L 129 108 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Left standing leg + batting pad
    {
      d: 'M 128 107 L 140 107 L 138 152 L 125 152 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    {
      d: 'M 120 151 L 139 151 L 139 155 L 120 155 Z',
      opacity: 0.98,
      tint: 'light',
    },
    // Right standing leg + batting pad
    {
      d: 'M 141 107 L 152 107 L 157 152 L 144 152 Z',
      opacity: 0.96,
      tint: 'accent',
    },
    {
      d: 'M 143 151 L 163 151 L 163 155 L 143 155 Z',
      opacity: 0.98,
      tint: 'light',
    },
    // Left arm raised gripping gloved helmet/hand salute or resting cleanly on hip
    {
      d: 'M 125 71 C 114 82 114 96 125 107 L 131 103 C 122 95 123 85 130 78 Z',
      opacity: 0.94,
      tint: 'accent',
    },
    // Right arm thrust triumphantly skyward hoisting the willow bat
    {
      d: 'M 154 70 C 161 58 164 46 164 36 L 155 36 C 155 46 151 56 146 66 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // High salute batting glove
    {
      d: 'M 154 31 C 159 29 166 32 165 38 C 164 42 156 42 154 38 Z',
      opacity: 0.98,
      tint: 'light',
    },
  ],
  actionLayers: [
    // Raised willow handle + vertical blade pointing to sky
    {
      d: 'M 158 32 L 160 19 L 165 20 L 163 33 Z',
      opacity: 0.98,
      tint: 'light',
    },
    {
      d: 'M 157 21 L 160 3 C 161 1 169 1 170 4 L 167 22 Z',
      opacity: 0.98,
      tint: 'accent',
    },
    // Crown shimmer arc above raised bat
    {
      d: 'M 126 14 Q 163 2 204 20',
      isStroke: true,
      strokeWidth: 1.8,
      lineCap: 'round',
      dash: [3, 4],
      opacity: 0.72,
      tint: 'light',
    },
  ],
  ballPos: { cx: 209, cy: 23, r: 4.5 },
};

export const ARTWORK_BY_TIER: Record<RewardCardTier, TierCardArtwork> = {
  bronze: BRONZE_ART,
  silver: SILVER_ART,
  gold: GOLD_ART,
  icon: ICON_ART,
};
