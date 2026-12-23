import type { CSSProperties, ReactNode } from 'react';
import type { ArtworkId } from '../types';

interface ArtworkProps {
  variant: ArtworkId;
  className?: string;
  playing?: boolean;
  style?: CSSProperties;
}

/**
 * Original editorial illustrations, drawn in code. No external images, no licensing
 * headaches, and every scene can gently animate while its audio is playing.
 */
export function Artwork({ variant, className = '', playing = false, style }: ArtworkProps) {
  return (
    <div
      className={`artwork ${playing ? 'artwork--playing' : ''} ${className}`}
      style={style}
      aria-hidden="true"
    >
      <svg viewBox="0 0 480 320" preserveAspectRatio="xMidYMid slice" role="presentation">
        {renderScene(variant)}
      </svg>
    </div>
  );
}

function Stars({ count = 14, color = '#F8E7B8' }: { count?: number; color?: string }) {
  const positions = [
    [42, 46, 1.7], [92, 92, 1.2], [150, 36, 1.4], [220, 68, 1.1], [286, 40, 1.8], [342, 82, 1.2],
    [398, 38, 1.5], [438, 104, 1.1], [62, 142, 1.1], [184, 122, 1.4], [246, 158, 1.2], [424, 160, 1.7],
    [116, 62, 1.1], [310, 128, 1.3],
  ];
  return (
    <g fill={color}>
      {positions.slice(0, count).map(([x, y, r], index) => (
        <circle key={index} cx={x} cy={y} r={r} opacity={0.55 + (index % 3) * 0.15} className={index % 4 === 0 ? 'art-blink' : undefined} />
      ))}
    </g>
  );
}

function Plant({ x = 0, y = 0, scale = 1, leaf = '#2F5A42', pot = '#B85F3F' }: { x?: number; y?: number; scale?: number; leaf?: string; pot?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="art-sway">
        <path d="M28 82 C10 54 4 32 8 12 C26 24 36 48 34 78 Z" fill={leaf} />
        <path d="M36 84 C38 50 52 24 74 10 C78 36 66 64 44 88 Z" fill={leaf} opacity="0.86" />
        <path d="M32 86 C20 62 22 38 32 20 C42 42 42 64 38 86 Z" fill={leaf} opacity="0.68" />
      </g>
      <path d="M14 84 H52 L46 116 H20 Z" fill={pot} />
      <rect x="11" y="80" width="44" height="9" rx="4.5" fill={pot} />
    </g>
  );
}

function Cup({ x = 0, y = 0, color = '#FFF7E6', coffee = '#6B3E24', steam = true, scale = 1 }: { x?: number; y?: number; color?: string; coffee?: string; steam?: boolean; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {steam && (
        <>
          <path className="art-steam" d="M22 10 C14 0 28 -8 22 -20" fill="none" stroke="#FFF7E6" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
          <path className="art-steam art-steam--b" d="M38 8 C30 -2 44 -12 38 -24" fill="none" stroke="#FFF7E6" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
        </>
      )}
      <path d="M6 18 H52 V42 C52 56 42 64 29 64 C16 64 6 56 6 42 Z" fill={color} />
      <ellipse cx="29" cy="18" rx="23" ry="7" fill={coffee} />
      <path d="M52 26 C68 24 72 48 52 50" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="29" cy="67" rx="30" ry="5" fill="rgba(0,0,0,.14)" />
    </g>
  );
}

function Leaf({ x = 0, y = 0, rotate = 0, color = '#2F5A42', scale = 1 }: { x?: number; y?: number; rotate?: number; color?: string; scale?: number }) {
  return (
    <path
      d="M0 0 C14 -22 38 -26 58 -10 C44 12 18 16 0 0 Z"
      fill={color}
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}
    />
  );
}

function Bird({ x = 0, y = 0, color = '#254237', scale = 1 }: { x?: number; y?: number; color?: string; scale?: number }) {
  return (
    <path
      d="M0 8 C8 0 14 0 20 6 C26 0 32 0 40 8"
      fill="none"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      transform={`translate(${x} ${y}) scale(${scale})`}
    />
  );
}

function Cloud({ x = 0, y = 0, color = '#FFF7E6', opacity = 0.8, scale = 1 }: { x?: number; y?: number; color?: string; opacity?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill={color} opacity={opacity} className="art-float art-float--slow">
      <ellipse cx="0" cy="0" rx="38" ry="16" />
      <ellipse cx="30" cy="-8" rx="26" ry="18" />
      <ellipse cx="-28" cy="-2" rx="24" ry="13" />
    </g>
  );
}

function renderScene(variant: ArtworkId): ReactNode {
  switch (variant) {
    case 'cafe':
      return (
        <>
          <rect width="480" height="320" fill="#D9A35B" />
          <rect x="0" y="0" width="480" height="190" fill="#E4B56E" />
          <circle cx="390" cy="64" r="58" fill="#F6D58E" className="art-sun" opacity="0.95" />
          <path d="M50 320 V130 C50 52 116 8 184 8 C252 8 318 52 318 130 V320 Z" fill="#F8E9CB" />
          <path d="M50 320 V130 C50 52 116 8 184 8 C252 8 318 52 318 130 V320 Z" fill="none" stroke="#7A4B2A" strokeWidth="9" />
          <path d="M184 8 V320 M50 158 H318" stroke="#7A4B2A" strokeWidth="6" opacity="0.7" />
          <circle cx="118" cy="78" r="32" fill="#EBC16C" opacity="0.8" />
          <path d="M64 320 C74 250 96 230 132 230 C170 230 188 256 198 320 Z" fill="#3E6A4E" opacity="0.9" />
          <path d="M88 236 C72 200 80 172 98 154 C112 182 112 208 100 236 Z" fill="#2F5A42" />
          <path d="M134 232 C138 198 154 178 178 168 C180 194 164 218 140 238 Z" fill="#2F5A42" opacity="0.85" />
          <rect x="0" y="252" width="480" height="68" fill="#6C4228" />
          <rect x="0" y="252" width="480" height="12" fill="#8A5837" />
          <Cup x={270} y={208} scale={1.25} />
          <path d="M330 236 C380 222 408 218 442 222" stroke="#F3DDAF" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.5" />
          <g className="art-sway">
            <path d="M404 234 C390 200 394 164 416 142 C436 170 436 204 422 236 Z" fill="#2F5A42" />
            <path d="M414 236 C430 208 452 196 472 196 C468 222 448 242 420 244 Z" fill="#3E6A4E" />
          </g>
          <rect x="396" y="232" width="44" height="52" rx="10" fill="#B85F3F" />
          <path d="M368 92 H412 M390 70 V114" stroke="#F6E6C5" strokeWidth="4" opacity="0.5" />
        </>
      );
    case 'train':
      return (
        <>
          <rect width="480" height="320" fill="#102F2D" />
          <rect x="0" y="0" width="480" height="86" fill="#173B37" />
          <rect x="40" y="34" width="400" height="232" rx="28" fill="#0D2826" />
          <rect x="58" y="52" width="364" height="184" rx="22" fill="#2D6A63" />
          <rect x="58" y="52" width="364" height="184" rx="22" fill="none" stroke="#E9DAB8" strokeWidth="8" />
          <path d="M58 154 C120 120 172 150 228 132 C286 112 338 142 422 118 V236 H58 Z" fill="#1F524B" />
          <path d="M58 190 C132 164 184 188 244 170 C310 150 364 180 422 162 V236 H58 Z" fill="#173F3B" />
          <Stars count={10} />
          <circle cx="344" cy="104" r="30" fill="#F6D88C" className="art-sun" />
          <circle cx="357" cy="96" r="27" fill="#2D6A63" />
          <g fill="#F2C06B">
            <circle cx="108" cy="208" r="4" /><circle cx="146" cy="200" r="3" /><circle cx="184" cy="212" r="4" />
            <circle cx="270" cy="204" r="3" /><circle cx="310" cy="212" r="4" /><circle cx="360" cy="198" r="3" />
          </g>
          <rect x="58" y="218" width="364" height="18" fill="#3D3428" />
          <rect x="0" y="286" width="480" height="34" fill="#241C14" />
          <path d="M0 286 C90 268 170 274 246 282 C330 290 404 274 480 280 V320 H0 Z" fill="#3A2A1D" />
          <rect x="190" y="258" width="102" height="12" rx="6" fill="#6D4A31" />
          <Cup x={212} y={224} color="#F8EDD7" scale={0.85} />
          <path d="M62 52 L62 32 M418 52 L418 32" stroke="#E9DAB8" strokeWidth="5" strokeLinecap="round" />
          <circle cx="62" cy="28" r="7" fill="#F2C06B" className="art-blink" />
          <circle cx="418" cy="28" r="7" fill="#F2C06B" className="art-blink" />
          <path d="M34 52 V250" stroke="#E9DAB8" strokeWidth="4" opacity="0.25" />
        </>
      );
    case 'market':
      return (
        <>
          <rect width="480" height="320" fill="#F2C768" />
          <circle cx="76" cy="72" r="44" fill="#F7DFA3" opacity="0.9" className="art-sun" />
          <path d="M0 0 H480 V84 C446 72 426 96 392 84 C358 72 340 98 306 86 C272 74 252 98 218 86 C184 74 166 100 132 88 C98 76 78 100 44 88 C28 82 14 84 0 88 Z" fill="#E45F39" />
          <path d="M0 0 H480 V36 C440 26 420 50 382 38 C344 26 326 52 290 40 C254 28 232 52 198 40 C164 28 144 54 108 42 C72 30 54 52 22 42 C12 38 6 38 0 40 Z" fill="#F8EED8" opacity="0.92" />
          <rect x="0" y="84" width="480" height="12" fill="#B84E2F" />
          <rect x="42" y="160" width="150" height="110" rx="10" fill="#8D5C3B" />
          <rect x="42" y="160" width="150" height="18" rx="9" fill="#6E4429" />
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <circle cx={68 + i * 25} cy={152 - (i % 2) * 6} r="17" fill={i % 2 ? '#F4D264' : '#E45F39'} />
              <path d={`M${68 + i * 25} ${136 - (i % 2) * 6} q4 -10 12 -12`} fill="none" stroke="#3E6A4E" strokeWidth="4" strokeLinecap="round" />
            </g>
          ))}
          <rect x="214" y="176" width="112" height="96" rx="10" fill="#A66B42" />
          <rect x="214" y="176" width="112" height="16" rx="8" fill="#7E4E2F" />
          {[0, 1, 2, 3].map((i) => (
            <circle key={i} cx={238 + i * 22} cy={166} r="14" fill={i % 2 ? '#7DA56C' : '#F0B24B'} />
          ))}
          <path d="M350 168 C354 128 376 104 398 96 C404 128 390 158 364 174 Z" fill="#3E6A4E" />
          <path d="M356 172 C376 146 406 140 432 146 C420 174 394 188 364 184 Z" fill="#2F5A42" />
          <rect x="348" y="172" width="84" height="94" rx="12" fill="#E9D9B7" />
          <rect x="348" y="172" width="84" height="18" rx="9" fill="#C8B48C" />
          <circle cx="370" cy="222" r="13" fill="#E45F39" /><circle cx="400" cy="222" r="13" fill="#F4D264" />
          <path d="M360 250 C376 238 396 238 418 250" stroke="#6E4429" strokeWidth="5" strokeLinecap="round" fill="none" />
          <path d="M0 300 C90 282 160 294 240 290 C320 286 400 300 480 288 V320 H0 Z" fill="#D8A344" />
          <path d="M0 300 C90 282 160 294 240 290 C320 286 400 300 480 288" fill="none" stroke="#B88430" strokeWidth="4" opacity="0.6" />
        </>
      );
    case 'rain':
      return (
        <>
          <rect width="480" height="320" fill="#6F8B99" />
          <rect width="480" height="150" fill="#7F9CA9" />
          <circle cx="96" cy="64" r="56" fill="#F1D698" opacity="0.28" className="art-sun" />
          <g fill="#E8DCC2" opacity="0.35">
            <rect x="30" y="70" width="70" height="150" rx="6" />
            <rect x="116" y="36" width="92" height="190" rx="6" />
            <rect x="330" y="54" width="110" height="160" rx="6" />
          </g>
          <g fill="#F5E5AF" opacity="0.7">
            <rect x="44" y="88" width="12" height="18" rx="2" /><rect x="72" y="126" width="12" height="18" rx="2" />
            <rect x="134" y="64" width="14" height="20" rx="2" /><rect x="172" y="106" width="14" height="20" rx="2" />
            <rect x="350" y="82" width="14" height="20" rx="2" /><rect x="398" y="126" width="14" height="20" rx="2" />
          </g>
          <rect x="0" y="244" width="480" height="76" fill="#425F69" />
          <path d="M0 252 C100 236 170 250 250 248 C330 246 410 258 480 246 V276 C400 286 330 270 250 276 C170 282 90 266 0 280 Z" fill="#31505A" opacity="0.7" />
          <ellipse cx="238" cy="286" rx="120" ry="10" fill="#A7C6CA" opacity="0.3" />
          <rect x="292" y="108" width="8" height="150" fill="#243C45" />
          <path d="M296 110 C296 86 330 86 330 110 Z" fill="#F3D58A" className="art-sun" />
          <path d="M320 100 C360 100 372 124 372 156" stroke="#F3D58A" strokeWidth="4" opacity="0.22" fill="none" />
          <g>
            <path d="M180 236 C174 196 196 166 232 164 C268 162 292 190 288 230 C264 244 214 248 180 236 Z" fill="#E45F39" />
            <path d="M232 164 C234 146 242 136 254 130" stroke="#E45F39" strokeWidth="7" strokeLinecap="round" fill="none" />
            <path d="M204 232 C206 254 222 272 244 276 L246 292 M268 228 C270 252 264 274 250 290" stroke="#243C45" strokeWidth="9" strokeLinecap="round" fill="none" />
            <circle cx="238" cy="204" r="23" fill="#E7C3A1" />
            <path d="M214 202 C214 178 252 174 262 196 C252 190 228 192 214 202 Z" fill="#3B2B22" />
          </g>
          <g className="art-rain" stroke="#D7EBEF" strokeWidth="2" strokeLinecap="round" opacity="0.55">
            <line x1="42" y1="20" x2="34" y2="58" /><line x1="96" y1="8" x2="88" y2="46" /><line x1="148" y1="28" x2="140" y2="66" />
            <line x1="196" y1="10" x2="188" y2="48" /><line x1="252" y1="24" x2="244" y2="62" /><line x1="316" y1="16" x2="308" y2="54" />
            <line x1="368" y1="30" x2="360" y2="68" /><line x1="424" y1="14" x2="416" y2="52" /><line x1="458" y1="80" x2="450" y2="118" />
            <line x1="70" y1="156" x2="62" y2="194" /><line x1="142" y1="168" x2="134" y2="206" /><line x1="410" y1="176" x2="402" y2="214" />
          </g>
        </>
      );
    case 'studio':
      return (
        <>
          <rect width="480" height="320" fill="#745585" />
          <circle cx="386" cy="74" r="84" fill="#926B9E" opacity="0.55" />
          <circle cx="386" cy="74" r="52" fill="#D6B4C4" opacity="0.35" />
          <Stars count={9} color="#F8E7C8" />
          <path d="M86 250 C86 200 130 170 190 170 C250 170 294 200 294 250" fill="none" stroke="#E9B88F" strokeWidth="5" opacity="0.35" />
          <path d="M60 262 C60 188 118 144 190 144 C262 144 320 188 320 262" fill="none" stroke="#E9B88F" strokeWidth="4" opacity="0.24" />
          <path d="M36 274 C36 174 112 118 190 118 C268 118 344 174 344 274" fill="none" stroke="#E9B88F" strokeWidth="3" opacity="0.16" />
          <rect x="176" y="76" width="38" height="122" rx="19" fill="#F1E4C6" />
          <rect x="176" y="76" width="38" height="122" rx="19" fill="none" stroke="#C7AD7F" strokeWidth="3" opacity="0.6" />
          {[96, 116, 136, 156].map((y) => (
            <line key={y} x1="188" y1={y} x2="202" y2={y} stroke="#B99765" strokeWidth="2" opacity="0.6" />
          ))}
          <path d="M166 136 C160 170 164 202 176 220 M224 136 C230 170 226 202 214 220" fill="none" stroke="#E9B88F" strokeWidth="5" opacity="0.8" />
          <rect x="194" y="194" width="2" height="52" fill="#D4BC8D" />
          <path d="M152 252 C160 228 178 218 196 218 C214 218 232 228 240 252 L246 300 H146 Z" fill="#E9D5AF" />
          <rect x="146" y="290" width="100" height="18" rx="9" fill="#C7AD7F" />
          <path d="M160 264 H232" stroke="#B99765" strokeWidth="4" strokeLinecap="round" />
          <g className="art-float">
            <circle cx="92" cy="94" r="18" fill="#E45F39" /><circle cx="92" cy="94" r="8" fill="#F6D88C" />
            <path d="M92 112 V128 M72 94 H60 M112 94 H124" stroke="#F6D88C" strokeWidth="4" strokeLinecap="round" />
          </g>
          <g fill="#F3D58A" opacity="0.8">
            <circle cx="398" cy="206" r="5" className="art-blink" /><circle cx="428" cy="152" r="3" className="art-blink" /><circle cx="372" cy="252" r="4" className="art-blink" />
          </g>
          <path d="M0 304 C110 288 190 304 280 298 C360 292 420 302 480 294 V320 H0 Z" fill="#5A3F6A" />
        </>
      );
    case 'city':
      return (
        <>
          <rect width="480" height="320" fill="#F1B58F" />
          <circle cx="356" cy="86" r="58" fill="#F8D992" className="art-sun" />
          <Cloud x={102} y={72} color="#FBEFD9" opacity={0.75} scale={0.8} />
          <Cloud x={430} y={130} color="#FBEFD9" opacity={0.5} scale={0.55} />
          <Bird x={222} y={62} color="#6A4D3A" /><Bird x={258} y={48} color="#6A4D3A" scale={0.7} />
          <g fill="#244E3F">
            <rect x="40" y="150" width="66" height="170" /><rect x="114" y="110" width="56" height="210" />
            <rect x="306" y="142" width="74" height="178" /><rect x="390" y="96" width="50" height="224" />
          </g>
          <g fill="#E45F39">
            <rect x="176" y="162" width="62" height="158" /><rect x="246" y="128" width="54" height="192" />
          </g>
          <g fill="#F5D68C">
            <rect x="56" y="170" width="11" height="16" rx="2" /><rect x="80" y="170" width="11" height="16" rx="2" />
            <rect x="56" y="202" width="11" height="16" rx="2" /><rect x="80" y="202" width="11" height="16" rx="2" />
            <rect x="128" y="132" width="11" height="15" rx="2" /><rect x="150" y="132" width="11" height="15" rx="2" />
            <rect x="128" y="162" width="11" height="15" rx="2" /><rect x="150" y="162" width="11" height="15" rx="2" />
            <rect x="128" y="192" width="11" height="15" rx="2" /><rect x="150" y="192" width="11" height="15" rx="2" />
            <rect x="192" y="182" width="12" height="16" rx="2" /><rect x="214" y="182" width="12" height="16" rx="2" />
            <rect x="192" y="214" width="12" height="16" rx="2" /><rect x="214" y="214" width="12" height="16" rx="2" />
            <rect x="262" y="148" width="12" height="16" rx="2" /><rect x="282" y="148" width="12" height="16" rx="2" />
            <rect x="262" y="180" width="12" height="16" rx="2" /><rect x="282" y="180" width="12" height="16" rx="2" />
            <rect x="324" y="164" width="12" height="16" rx="2" /><rect x="350" y="164" width="12" height="16" rx="2" />
            <rect x="324" y="198" width="12" height="16" rx="2" /><rect x="350" y="198" width="12" height="16" rx="2" />
            <rect x="404" y="120" width="10" height="14" rx="2" /><rect x="424" y="120" width="10" height="14" rx="2" />
            <rect x="404" y="150" width="10" height="14" rx="2" /><rect x="424" y="150" width="10" height="14" rx="2" />
          </g>
          <path d="M0 292 C100 278 190 292 270 288 C350 284 420 294 480 286 V320 H0 Z" fill="#D28F69" />
          <rect x="0" y="302" width="480" height="18" fill="#173F2E" opacity="0.85" />
          <g className="art-sway" transform="translate(0 0)">
            <path d="M30 292 C30 268 34 250 42 238 C48 252 52 270 50 292 Z" fill="#244E3F" />
            <path d="M36 292 C48 270 66 260 82 260 C78 280 64 292 48 296 Z" fill="#2F5A42" />
          </g>
        </>
      );
    case 'ocean':
      return (
        <>
          <rect width="480" height="320" fill="#8FC1C4" />
          <rect width="480" height="150" fill="#A7D0D1" />
          <circle cx="356" cy="86" r="52" fill="#F6D68A" className="art-sun" />
          <Cloud x={104} y={66} color="#F8F0DD" opacity={0.8} scale={0.9} />
          <Cloud x={276} y={42} color="#F8F0DD" opacity={0.5} scale={0.55} />
          <Bird x={180} y={86} color="#3E6467" /><Bird x={216} y={72} color="#3E6467" scale={0.7} />
          <path d="M0 170 C90 150 160 164 240 160 C330 156 400 174 480 154 V320 H0 Z" fill="#3F8C94" />
          <path d="M0 202 C100 178 170 200 250 190 C330 180 410 204 480 184 V320 H0 Z" fill="#2E747E" />
          <path d="M0 246 C90 222 170 244 250 232 C340 218 410 244 480 226 V320 H0 Z" fill="#215E69" />
          <g fill="none" stroke="#F8F1DD" strokeWidth="3" strokeLinecap="round" opacity="0.5">
            <path d="M28 204 C60 194 86 196 112 204" /><path d="M340 218 C372 208 402 210 430 218" />
            <path d="M100 262 C134 252 162 254 190 262" /><path d="M302 276 C334 266 366 268 392 276" />
          </g>
          <g className="art-float">
            <path d="M250 172 V238" stroke="#3D2C20" strokeWidth="5" strokeLinecap="round" />
            <path d="M252 170 L318 226 H252 Z" fill="#F8F0DD" />
            <path d="M248 180 L196 226 H248 Z" fill="#E9B76A" />
            <path d="M196 238 H326 L306 256 H214 Z" fill="#6B4328" />
          </g>
          <path d="M0 294 C110 274 190 292 270 286 C350 280 430 296 480 286 V320 H0 Z" fill="#174A53" />
        </>
      );
    case 'garden':
      return (
        <>
          <rect width="480" height="320" fill="#DCE6C8" />
          <rect width="480" height="130" fill="#EBE9CD" />
          <circle cx="372" cy="66" r="46" fill="#F6D58E" opacity="0.9" className="art-sun" />
          <path d="M90 320 V136 C90 70 140 30 204 30 C268 30 318 70 318 136 V320 Z" fill="#F8EFD8" />
          <path d="M90 320 V136 C90 70 140 30 204 30 C268 30 318 70 318 136 V320 Z" fill="none" stroke="#7C9A78" strokeWidth="7" />
          <g className="art-sway">
            <path d="M102 146 C78 122 74 90 84 62 C108 84 118 116 112 148 Z" fill="#3E6B4B" />
            <path d="M120 150 C118 112 132 82 154 64 C162 96 148 128 128 152 Z" fill="#2F5A42" />
            <path d="M302 148 C322 118 346 106 370 108 C362 136 340 156 312 160 Z" fill="#3E6B4B" />
            <path d="M288 148 C288 114 304 88 326 74 C332 104 318 130 298 152 Z" fill="#2F5A42" />
          </g>
          <g>
            <circle cx="128" cy="204" r="20" fill="#E45F39" /><circle cx="128" cy="204" r="8" fill="#F6D88C" />
            <circle cx="158" cy="234" r="15" fill="#F1C35D" /><circle cx="158" cy="234" r="6" fill="#E45F39" />
            <circle cx="284" cy="206" r="18" fill="#F1C35D" /><circle cx="284" cy="206" r="7" fill="#E45F39" />
            <circle cx="308" cy="246" r="14" fill="#E45F39" /><circle cx="308" cy="246" r="6" fill="#F6D88C" />
            <path d="M128 224 V258 M158 248 V276 M284 224 V260 M308 260 V286" stroke="#3E6B4B" strokeWidth="4" strokeLinecap="round" />
            <Leaf x={120} y={244} rotate={160} color="#3E6B4B" scale={0.45} />
            <Leaf x={288} y={244} rotate={20} color="#3E6B4B" scale={0.45} />
          </g>
          <path d="M0 290 C110 266 180 282 240 280 C300 278 380 290 480 272 V320 H0 Z" fill="#A8BE92" />
          <path d="M190 320 C202 282 250 266 292 282 C310 290 320 304 322 320 Z" fill="#F0E2C3" />
          <g fill="#F4D98E"><circle cx="246" cy="292" r="3" /><circle cx="270" cy="304" r="2.4" /><circle cx="224" cy="308" r="2.2" /></g>
          <g className="art-float">
            <path d="M350 176 C340 160 344 144 358 138 C362 152 364 166 356 178 Z" fill="#E45F39" />
            <path d="M358 178 C366 162 380 154 392 154 C388 168 376 178 360 182 Z" fill="#F1C35D" />
            <path d="M354 176 L352 188" stroke="#4A4A3A" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        </>
      );
    case 'moon':
      return (
        <>
          <rect width="480" height="320" fill="#1C2B43" />
          <rect width="480" height="140" fill="#22354F" />
          <Stars count={14} />
          <g className="art-float art-float--slow">
            <circle cx="350" cy="92" r="54" fill="#F6D88C" />
            <circle cx="374" cy="78" r="46" fill="#1C2B43" />
          </g>
          <Cloud x={130} y={98} color="#536985" opacity={0.38} scale={1} />
          <Cloud x={420} y={136} color="#536985" opacity={0.25} scale={0.7} />
          <path d="M0 222 L76 194 L128 214 L188 170 L252 214 L310 198 L366 218 L430 188 L480 214 V320 H0 Z" fill="#132237" />
          <g fill="#2C3E59">
            <path d="M40 226 L92 204 L144 226 V320 H40 Z" />
            <path d="M158 220 L214 196 L270 220 V320 H158 Z" />
            <path d="M288 226 L338 208 L390 226 V320 H288 Z" />
            <path d="M406 220 L444 206 L480 218 V320 H406 Z" />
          </g>
          <g fill="#2C3E59">
            <rect x="104" y="196" width="12" height="26" /><rect x="204" y="184" width="12" height="24" />
          </g>
          <g fill="#F2C06B">
            <rect x="66" y="244" width="13" height="17" rx="2" /><rect x="94" y="244" width="13" height="17" rx="2" />
            <rect x="66" y="278" width="13" height="17" rx="2" /><rect x="94" y="278" width="13" height="17" rx="2" />
            <rect x="184" y="244" width="13" height="17" rx="2" /><rect x="212" y="244" width="13" height="17" rx="2" />
            <rect x="184" y="278" width="13" height="17" rx="2" /><rect x="212" y="278" width="13" height="17" rx="2" />
            <rect x="316" y="252" width="12" height="15" rx="2" /><rect x="344" y="252" width="12" height="15" rx="2" />
            <rect x="424" y="248" width="12" height="15" rx="2" /><rect x="452" y="248" width="12" height="15" rx="2" />
          </g>
          <g fill="#0E1B2E">
            <path d="M240 320 V292 H250 V320 Z" /><path d="M230 296 C230 282 260 282 260 296 Z" fill="#0E1B2E" />
          </g>
          <path d="M0 300 C100 288 170 300 240 298 C320 296 400 304 480 294 V320 H0 Z" fill="#0D192B" />
          <g opacity="0.7">
            <path d="M320 284 C322 270 332 262 342 258" stroke="#F6D88C" strokeWidth="2" fill="none" strokeLinecap="round" />
            <circle cx="342" cy="258" r="2.5" fill="#F6D88C" />
          </g>
        </>
      );
    case 'books':
      return (
        <>
          <rect width="480" height="320" fill="#E7D2AE" />
          <rect width="480" height="176" fill="#EEDDBE" />
          <circle cx="84" cy="72" r="48" fill="#F8E4B0" opacity="0.8" className="art-sun" />
          <rect x="270" y="34" width="144" height="154" rx="14" fill="#F8EDD6" stroke="#B99363" strokeWidth="7" />
          <path d="M342 34 V188 M270 108 H414" stroke="#B99363" strokeWidth="5" opacity="0.7" />
          <path d="M286 60 C304 50 318 50 332 58" stroke="#D7BE96" strokeWidth="3" fill="none" opacity="0.8" />
          <rect x="0" y="238" width="480" height="82" fill="#C79B66" />
          <rect x="0" y="238" width="480" height="10" fill="#A97E4D" />
          <g>
            <rect x="58" y="244" width="190" height="26" rx="6" fill="#E45F39" transform="rotate(-2 58 244)" />
            <rect x="72" y="220" width="164" height="24" rx="6" fill="#3E6B4B" transform="rotate(2 72 220)" />
            <rect x="60" y="198" width="176" height="22" rx="6" fill="#F1C35D" transform="rotate(-1 60 198)" />
            <rect x="84" y="178" width="144" height="20" rx="5" fill="#F7EEDB" transform="rotate(1 84 178)" />
            <path d="M84 244 H232 M98 220 H224 M86 198 H222 M102 178 H214" stroke="#F8EFD9" strokeWidth="3" opacity="0.6" />
          </g>
          <g>
            <path d="M322 208 C310 188 312 166 324 152 C338 170 340 190 332 210 Z" fill="#3E6B4B" />
            <path d="M334 208 C340 182 358 166 376 164 C376 186 360 204 340 214 Z" fill="#2F5A42" />
            <path d="M330 208 C320 188 324 170 334 160" stroke="#2F5A42" strokeWidth="3" fill="none" />
            <rect x="312" y="204" width="62" height="38" rx="10" fill="#B85F3F" />
          </g>
          <Cup x={232} y={148} color="#FBF3E4" scale={0.85} />
          <path d="M430 232 C424 210 430 192 444 182 C452 198 452 216 444 234 Z" fill="#3E6B4B" />
          <rect x="424" y="232" width="34" height="44" rx="8" fill="#D9B985" />
          <path d="M412 70 C424 60 440 58 454 64" stroke="#B99363" strokeWidth="3" fill="none" opacity="0.6" />
        </>
      );
    case 'tea':
      return (
        <>
          <rect width="480" height="320" fill="#B5C7A3" />
          <rect width="480" height="190" fill="#C3D0B0" />
          <path d="M48 320 V110 C48 54 98 22 156 22 C214 22 264 54 264 110 V320 Z" fill="#F4ECD8" />
          <path d="M48 320 V110 C48 54 98 22 156 22 C214 22 264 54 264 110 V320 Z" fill="none" stroke="#5A4430" strokeWidth="8" />
          <path d="M156 22 V320 M48 136 H264" stroke="#5A4430" strokeWidth="6" opacity="0.7" />
          <g fill="#3E6B4B" opacity="0.85" className="art-sway">
            <path d="M86 310 C82 240 86 200 102 172 C108 208 108 252 98 310 Z" />
            <path d="M110 310 C116 250 132 218 152 202 C148 244 134 282 118 310 Z" />
            <path d="M220 310 C220 254 228 220 242 196 C244 234 238 276 230 310 Z" />
            <Leaf x={104} y={210} rotate={-24} color="#3E6B4B" scale={0.55} />
            <Leaf x={228} y={232} rotate={196} color="#2F5A42" scale={0.5} />
          </g>
          <circle cx="392" cy="68" r="48" fill="#F4D58C" className="art-sun" opacity="0.9" />
          <path d="M0 250 H480 V320 H0 Z" fill="#7D5537" />
          <rect x="0" y="250" width="480" height="14" fill="#9C6C46" />
          <path d="M300 250 C316 226 350 226 366 250 Z" fill="#EAD7B4" />
          <ellipse cx="333" cy="252" rx="44" ry="10" fill="#5A4430" opacity="0.35" />
          <g className="art-float">
            <path d="M324 228 C324 208 342 198 358 198 C376 198 392 210 392 228 C392 244 376 252 358 252 C340 252 324 244 324 228 Z" fill="#5A4430" />
            <path d="M392 216 C414 210 426 232 402 240" fill="none" stroke="#5A4430" strokeWidth="7" strokeLinecap="round" />
            <path d="M344 198 C342 184 350 174 360 168 C362 182 358 192 350 200 Z" fill="#3E6B4B" />
            <path d="M354 196 C366 184 380 182 392 186 C384 198 370 204 356 202 Z" fill="#3E6B4B" opacity="0.8" />
            <circle cx="359" cy="198" r="5" fill="#F4D58C" />
          </g>
          <g className="art-steam" fill="none" stroke="#F8F1E2" strokeWidth="3" strokeLinecap="round" opacity="0.65">
            <path d="M338 182 C328 170 346 162 338 148" /><path d="M356 182 C346 168 364 160 356 146" />
          </g>
          <Cup x={178} y={224} color="#F7EEDB" coffee="#B77D3E" scale={0.7} />
          <Cup x={250} y={232} color="#F7EEDB" coffee="#B77D3E" scale={0.62} />
          <g fill="#F8F1E2" opacity="0.8">
            <circle cx="300" cy="62" r="4" /><circle cx="342" cy="96" r="3" /><circle cx="410" cy="110" r="4" />
          </g>
          <path d="M330 0 V34 M320 16 H340" stroke="#7D5537" strokeWidth="4" strokeLinecap="round" />
          <path d="M0 296 C110 280 190 294 280 290 C370 286 430 298 480 288 V320 H0 Z" fill="#5F3F28" />
        </>
      );
    case 'mountain':
      return (
        <>
          <rect width="480" height="320" fill="#C5DBD5" />
          <rect width="480" height="150" fill="#D5E5DD" />
          <circle cx="374" cy="78" r="50" fill="#F6D68A" className="art-sun" />
          <Cloud x={110} y={78} color="#FBF6E9" opacity={0.85} scale={1.05} />
          <Cloud x={282} y={50} color="#FBF6E9" opacity={0.55} scale={0.65} />
          <Bird x={190} y={82} color="#41645B" /><Bird x={226} y={66} color="#41645B" scale={0.7} />
          <path d="M0 262 L92 154 L154 212 L238 108 L330 226 L396 166 L480 242 V320 H0 Z" fill="#7DA392" />
          <path d="M238 108 L286 172 L262 166 L244 186 L220 160 Z" fill="#F4EEDC" opacity="0.9" />
          <path d="M92 154 L122 188 L104 182 L90 198 L74 178 Z" fill="#F4EEDC" opacity="0.75" />
          <path d="M0 280 L112 212 L204 258 L300 196 L390 250 L480 222 V320 H0 Z" fill="#4B7664" />
          <path d="M0 300 C100 276 180 296 260 288 C340 280 410 300 480 284 V320 H0 Z" fill="#2F5A47" />
          <path d="M0 300 C110 286 190 304 270 296 C350 288 420 302 480 294" fill="none" stroke="#E6D8B8" strokeWidth="4" opacity="0.5" />
          <g>
            <circle cx="236" cy="244" r="12" fill="#E7C3A1" />
            <path d="M222 242 C222 226 250 224 254 242 Z" fill="#E45F39" />
            <path d="M228 256 L222 286 M246 256 L254 286" stroke="#2F3E36" strokeWidth="7" strokeLinecap="round" />
            <path d="M226 268 L200 262" stroke="#E45F39" strokeWidth="5" strokeLinecap="round" />
            <rect x="190" y="254" width="14" height="24" rx="4" fill="#F1C35D" transform="rotate(-14 190 254)" />
            <path d="M254 268 L278 274" stroke="#2F3E36" strokeWidth="5" strokeLinecap="round" />
          </g>
          <g className="art-sway" transform="translate(0 0)">
            <path d="M420 292 C420 264 430 242 446 228 C450 252 448 276 440 296 Z" fill="#1F4434" />
            <path d="M432 292 C444 266 464 252 480 250 V296 Z" fill="#2F5A47" />
          </g>
        </>
      );
    default:
      return <rect width="480" height="320" fill="#D9A35B" />;
  }
}
