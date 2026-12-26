// Invented icons for the sample data: plain shapes on a colour, none of them any real app's own.
// Each is drawn on a 64 by 64 tile with the clear margin round it that Mac icons have.
const c = (x, y, r, f = '#fff') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const b = (x, y, w, h, f = '#fff', rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"/>`;
const p = (d, f = '#fff') => `<path d="${d}" fill="${f}"/>`;
const l = (d, s = '#fff', w = 5) => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const DRAWN = {
  Finder: ['#2fb6c6', p('M12 20a4 4 0 0 1 4-4h10l5 6h17a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z') + b(12, 30, 40, 18, '#d7f6f8', 4)],
  Safari: ['#1d6fe0', c(32, 27, 12, '#ffd34d') + p('M0 38q8-7 16 0t16 0 16 0 16 0v26H0z', '#eaf4ff') + p('M0 49q8-6 16 0t16 0 16 0 16 0v15H0z', '#7db6ff')],
  Notes: ['#ffc83d', l('M16 21h32M16 33h32M16 45h18', '#5a3a00', 5)],
  Calendar: ['#f6efe2', [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => c(18 + (i % 3) * 14, 18 + Math.floor(i / 3) * 14, 4.6, i === 4 ? '#f2542d' : '#3b4a6b')).join('')],
  Mail: ['#f2662f', b(11, 18, 42, 29, '#fff', 5) + l('M14 22l18 14 18-14', '#f2662f', 4)],
  Reminders: ['#20a464', l('M15 33l11 11 23-24', '#fff', 7)],
  Pages: ['#ff8a1f', p('M17 11h21l10 10v32H17z') + p('M38 11l10 10H38z', '#ffc48a') + l('M24 32h17M24 41h17', '#ff8a1f', 3.5)],
  Numbers: ['#c2338f', b(13, 13, 17, 17) + b(34, 13, 17, 17, '#ff9ed9') + b(13, 34, 17, 17, '#ff9ed9') + b(34, 34, 17, 17)],
  Keynote: ['#4a45d6', b(11, 15, 42, 28, '#fff', 4) + p('M32 21a8 8 0 1 0 8 8h-8z', '#4a45d6') + l('M32 43v9', '#fff', 4)],
  Preview: ['#0d8f8c', p('M8 32q24-28 48 0-24 28-48 0z') + c(32, 32, 8, '#0b3f4a')],
  Messages: ['#8a4be8', p('M12 14h40v28H30L19 52V42h-7z') + c(25, 28, 3.4, '#8a4be8') + c(39, 28, 3.4, '#8a4be8')],
  FaceTime: ['#ff6b5e', c(32, 25, 10) + p('M12 54q0-17 20-17t20 17z')],
  Photos: ['#5cc3f2', c(45, 19, 7, '#fff3a6') + p('M0 52l20-24 14 16 9-10 21 22v8H0z', '#1f7a55') + p('M20 28l8 9-7 4-8-4z')],
  GarageBand: ['#a8501c', l('M18 13v38M32 13v38M46 13v38', '#f7c99b', 4) + b(12, 34, 12, 8) + b(26, 19, 12, 8) + b(40, 28, 12, 8)],
  iMovie: ['#6b2a78', b(10, 24, 44, 28, '#fff', 4) + p('M10 21l42-10 2 8-42 10z', '#f3a6ff') + p('M27 31l13 7-13 7z', '#6b2a78')],
  Music: ['#18b8a6', c(32, 32, 21, '#0c2f33') + c(32, 32, 8, '#ffcf5a') + c(32, 32, 2.4, '#0c2f33') + l('M19 27a14 14 0 0 1 8-8', '#5fd6c8', 2.5)],
  Podcasts: ['#f0a01e', c(32, 32, 6) + l('M21 43a16 16 0 0 1 0-22M43 43a16 16 0 0 0 0-22', '#fff', 4.5) + l('M13 50a26 26 0 0 1 0-36M51 50a26 26 0 0 0 0-36', '#ffe0a8', 4)],
  TV: ['#24324f', b(11, 15, 42, 28, '#63e0ff', 4) + l('M23 52l4-9M41 52l-4-9', '#fff', 4)],
  Chess: ['#3f7d3a', b(0, 0, 32, 32, '#58a052', 0) + b(32, 32, 32, 32, '#58a052', 0) + c(32, 21, 8) + p('M27 28h10l5 20H22z')],
  Books: ['#c65238', p('M32 19q-9-7-21-4v31q12-3 21 4z') + p('M32 19q9-7 21-4v31q-12-3-21 4z', '#ffd9c7')],
  Dictionary: ['#7a1f3d', l('M19 48L32 15l13 33M24 37h16', '#ffd8e2', 6)],
  News: ['#e8384f', b(12, 13, 40, 11) + b(12, 29, 18, 23, '#ffd0d6') + l('M36 31h15M36 40h15M36 49h9', '#fff', 4)],
  Maps: ['#8bcf4a', l('M-2 50q22-2 26-20T66 12', '#fff', 9) + p('M40 52q-13-15-13-23a13 13 0 0 1 26 0q0 8-13 23z', '#d63a2f') + c(40, 29, 5)],
  Weather: ['#3a8df0', c(24, 25, 11, '#ffd84a') + p('M20 48a9 9 0 0 1 2-18 13 13 0 0 1 24-1 10 10 0 0 1 0 19z')],
  Home: ['#ffae2b', p('M32 12L10 32h7v20h30V32h7z') + b(27, 37, 10, 15, '#ffae2b', 1)],
  Clock: ['#e9e4d8', c(32, 32, 22, '#1d1d24') + l('M32 18v14l10 7', '#ff9f43', 4.5)],
  Xcode: ['#1557b8', `<g transform="rotate(-38 32 32)">${b(6, 23, 52, 18, '#ffd76a', 3)}${l('M15 24v7M24 24v10M33 24v7M42 24v10M51 24v7', '#1557b8', 3)}</g>`],
  'App Store': ['#12b5e5', p('M15 25h34l3 28H12z') + l('M24 28v-6a8 8 0 0 1 16 0v6', '#0a6f94', 4)],
  Calculator: ['#4b5563', b(12, 12, 40, 12, '#c7f5d9') + [0, 1, 2, 3, 4, 5].map((i) => b(12 + (i % 3) * 14.5, 29 + Math.floor(i / 3) * 12.5, 11, 10, i === 5 ? '#ff8f1f' : '#fff', 3)).join('')],
  'Font Book': ['#f3ead7', l('M42 17q-13-6-14 9v24M20 31h17', '#27324d', 6.5)],
  'Image Capture': ['#53708f', c(32, 32, 20, '#dfeaf5') + c(32, 32, 12, '#22364d') + c(28, 27, 4, '#9fd0ff')],
  Passwords: ['#0f9d7a', c(23, 32, 11) + c(23, 32, 4.4, '#0f9d7a') + l('M34 32h18M46 32v8', '#fff', 6)],
  Shortcuts: ['#e23b8b', `<g transform="rotate(20 32 32)">${b(13, 13, 25, 25, '#ffb1d9', 6)}${b(26, 26, 25, 25, '#fff', 6)}</g>`],
  'System Settings': ['#6f7d92', c(32, 32, 14, '#fff') + l('M32 11v8M32 45v8M11 32h8M45 32h8M17 17l6 6M41 41l6 6M47 17l-6 6M23 41l-6 6', '#fff', 6) + c(32, 32, 6.5, '#6f7d92')],
  Terminal: ['#12241c', l('M15 20l13 12-13 12M34 45h15', '#4df08f', 6)],
  'Time Machine': ['#1f7f6b', l('M17 40a17 17 0 1 0-1-13M15 16l1 12 11-1', '#d9fff0', 5) + l('M32 23v10l7 4', '#d9fff0', 4)],
  'Voice Memos': ['#d92f3a', l('M12 28v8M20 21v22M28 12v40M36 24v16M44 17v30M52 28v8', '#fff', 4.5)],
  'Activity Monitor': ['#16261f', l('M8 34h11l6-17 11 32 7-20 4 5h9', '#38e07b', 4.5)],
  'Audio MIDI Setup': ['#9a86e8', b(11, 14, 42, 36, '#fff', 4) + l('M25 15v34M39 15v34', '#9a86e8', 2) + b(21, 14, 8, 20, '#2a2150') + b(35, 14, 8, 20, '#2a2150')],
  'ColorSync Utility': ['#f4f4f4', c(32, 24, 12, '#ff5a4f') + c(24, 38, 12, '#ffc12e') + c(40, 38, 12, '#2d9cff')],
  Console: ['#2b2320', l('M13 18h10M13 28h24M13 38h17M13 48h30', '#ffb340', 4.5)],
  'Digital Colour Meter': ['#f77fb3', p('M32 11q17 20 17 28a17 17 0 0 1-34 0q0-8 17-28z') + p('M15 39a17 17 0 0 0 34 0z', '#7d2cc9')],
  'Disk Utility': ['#8795a6', b(12, 14, 40, 36, '#f3f6f9', 6) + l('M18 40h16', '#8795a6', 4) + c(44, 40, 3.4, '#2fce6f')],
  Screenshot: ['#7651d9', l('M13 23V13h10M41 13h10v10M51 41v10H41M23 51H13V41', '#fff', 5) + c(32, 32, 7, '#ffd74a')],
  'System Information': ['#2f7de1', c(32, 18, 5) + l('M27 30h6v18M25 48h16', '#fff', 6)],
  Slack: ['#5b2a62', p('M32 10l19 11v22L32 54 13 43V21z', '#f4c95d') + p('M32 22l9 5v10l-9 5-9-5V27z', '#5b2a62')],
  Zoom: ['#3478f6', c(22, 25, 8) + c(43, 25, 8, '#b9d4ff') + p('M8 50q0-14 14-14t14 14z') + p('M36 50q0-14 8-14 13 0 13 14z', '#b9d4ff')],
  Signal: ['#2f56b0', p('M28 26h8l5 26H23z') + c(32, 19, 5, '#ffe27a') + l('M20 11a17 17 0 0 0 0 16M44 11a17 17 0 0 1 0 16', '#ffe27a', 4)],
  WhatsApp: ['#37b24d', c(23, 24, 5) + c(41, 24, 5) + l('M16 36q16 18 32 0', '#fff', 6)],
  Figma: ['#7d5cff', p('M32 10l14 22-9 16H27l-9-16z') + l('M32 14v17', '#7d5cff', 3) + c(32, 33, 4, '#7d5cff') + b(25, 50, 14, 5, '#ffd1f0')],
  Blender: ['#f27a1a', p('M32 11l19 10-19 11-19-11z') + p('M13 21l19 11v21L13 42z', '#ffd0a3') + p('M51 21L32 32v21l19-11z', '#a84a06')],
  'Affinity Designer 2': ['#1fa2d8', l('M14 46Q18 14 32 32T50 18', '#fff', 4.5) + b(9, 41, 10, 10, '#ffe066') + b(45, 13, 10, 10, '#ffe066')],
  Stellarium: ['#131c4a', l('M13 44l12-18 14 8 12-19', '#6f86ff', 2.5) + c(13, 44, 4) + c(25, 26, 5, '#ffe58a') + c(39, 34, 3.4) + c(51, 15, 4.6)],
  'Visual Studio Code': ['#1c4fd1', l('M25 14q-9 0-9 9 0 9-6 9 6 0 6 9 0 9 9 9M39 14q9 0 9 9 0 9 6 9-6 0-6 9 0 9-9 9', '#fff', 5)],
  Docker: ['#19b3c9', b(12, 35, 18, 16) + b(34, 35, 18, 16, '#c9f5fb') + b(23, 15, 18, 16, '#06606e')],
  TablePlus: ['#f5c518', b(11, 14, 42, 9, '#3b2c00') + b(11, 27, 42, 9) + b(11, 40, 42, 9)],
  OrbitView: ['#33164f', c(32, 32, 12, '#ff9d5c') + `<ellipse cx="32" cy="32" rx="25" ry="8" transform="rotate(-24 32 32)" fill="none" stroke="#f0d9ff" stroke-width="4"/>`],
  'Telescope Control Panel': ['#8c1c2b', c(32, 32, 19, '#ffe9d6') + c(32, 32, 12, '#23262e') + l('M32 6v13M32 45v13M6 32h13M45 32h13', '#ffe9d6', 4)],
};

export const draw = (name) => {
  const [ground, shapes] = DRAWN[name] || [];
  return ground ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="-8 -8 80 80"><clipPath id="t"><rect width="64" height="64" rx="15"/></clipPath><g clip-path="url(#t)"><rect width="64" height="64" fill="${ground}"/>${shapes}</g></svg>`)}` : '';
};
