// Dizajn tokeni: boje za svijetlu i tamnu temu, radijusi i veličine. Jedan font (sistemski).
// Vrijednosti su usklađene sa screenshotovima u reference/screenshots/my_design.

export interface Palette {
  bg: string;
  surface: string;
  surfaceHigh: string;
  border: string;
  separator: string;
  text: string;
  textSecondary: string;
  accent: string;
  accentText: string;
  success: string;
  danger: string;
  avatar: string;
  icon: string;
  overlay: string;
  bubble: string;
  bubbleText: string;
  warningBg: string;
  warningText: string;
}

export const palettes: Record<'light' | 'dark', Palette> = {
  dark: {
    bg: '#000000',
    surface: '#1C1C1E',
    surfaceHigh: '#2C2C2E',
    border: '#3A3A3C',
    separator: '#2C2C2E',
    text: '#FFFFFF',
    textSecondary: '#8E8E93',
    accent: '#3D7BF7',
    accentText: '#FFFFFF',
    success: '#30D158',
    danger: '#FF453A',
    avatar: '#2BB58A',
    icon: '#E5E5EA',
    overlay: 'rgba(0, 0, 0, 0.55)',
    bubble: '#2C2C2E',
    bubbleText: '#FFFFFF',
    warningBg: '#3A2E12',
    warningText: '#FFD28A',
  },
  light: {
    bg: '#FFFFFF',
    surface: '#F2F2F7',
    surfaceHigh: '#E5E5EA',
    border: '#D1D1D6',
    separator: '#E5E5EA',
    text: '#000000',
    textSecondary: '#6E6E73',
    accent: '#2F6BFF',
    accentText: '#FFFFFF',
    success: '#34C759',
    danger: '#FF3B30',
    avatar: '#2BB58A',
    icon: '#1C1C1E',
    overlay: 'rgba(0, 0, 0, 0.3)',
    bubble: '#F2F2F7',
    bubbleText: '#000000',
    warningBg: '#FFF3DC',
    warningText: '#8A4B00',
  },
};

export const Radius = {
  card: 18,
  pill: 999,
  input: 24,
  button: 14,
} as const;

export const Type = {
  title: 17,
  body: 16,
  small: 13,
  large: 20,
} as const;

export const Layout = {
  drawerWidthRatio: 0.86,
  iconButton: 44,
  rowHeight: 50,
} as const;
