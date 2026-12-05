// Ikona za fiksiranje razgovora (pribadača), kao na slici 41: obris ili puna varijanta za prikvačen razgovor.
import Svg, { Path } from 'react-native-svg';

interface Props {
  size?: number;
  color: string;
  filled?: boolean;
}

export function PinIcon({ size = 22, color, filled = false }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {/* Glava pribadače */}
      <Path
        d="M8.5 3.5H15.5Q16.5 3.5 16.5 4.5V8L19.5 13H4.5L7.5 8V4.5Q7.5 3.5 8.5 3.5Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      {/* Igla */}
      <Path d="M12 13V21" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}
